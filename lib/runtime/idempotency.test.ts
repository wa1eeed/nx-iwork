// PR-C logic tests with an in-memory store that simulates the unique-constraint
// semantics. The REAL atomic claim / crash recovery is validated against Postgres
// via the prismaIdemStore when the test DB is up (scripts/test-db.sh).

import { describe, it, expect, vi } from "vitest";
import {
  runIdempotent,
  deriveIdempotencyKey,
  fingerprintOperation,
  type IdemStore,
  type ExistingClaim,
} from "./idempotency";

class FakeStore implements IdemStore {
  recs = new Map<string, { status: "CLAIMED" | "COMPLETED" | "FAILED"; fingerprint: string; resultJson: string | null }>();
  private k(c: string, key: string) {
    return `${c}|${key}`;
  }
  async claim(companyId: string, key: string, fingerprint: string): Promise<"claimed" | ExistingClaim> {
    const id = this.k(companyId, key);
    const ex = this.recs.get(id);
    if (!ex || ex.status === "FAILED") {
      this.recs.set(id, { status: "CLAIMED", fingerprint, resultJson: null });
      return "claimed";
    }
    return { status: ex.status, fingerprint: ex.fingerprint, resultJson: ex.resultJson };
  }
  async complete(companyId: string, key: string, resultJson: string) {
    const ex = this.recs.get(this.k(companyId, key));
    if (ex) {
      ex.status = "COMPLETED";
      ex.resultJson = resultJson;
    }
  }
  async fail(companyId: string, key: string) {
    const ex = this.recs.get(this.k(companyId, key));
    if (ex) ex.status = "FAILED";
  }
}

const base = { companyId: "co_1", operation: "create_lead", fingerprint: "fpA" };

describe("idempotency — derivation", () => {
  it("key is stable and tenant-scoped; different tenant → different key", () => {
    const a = deriveIdempotencyKey({ companyId: "co_1", operation: "op", keySeed: "s" });
    const b = deriveIdempotencyKey({ companyId: "co_2", operation: "op", keySeed: "s" });
    expect(a).toBe(deriveIdempotencyKey({ companyId: "co_1", operation: "op", keySeed: "s" }));
    expect(a).not.toBe(b);
  });
  it("fingerprint is canonical (key order independent)", () => {
    expect(fingerprintOperation("op", { a: 1, b: 2 })).toBe(fingerprintOperation("op", { b: 2, a: 1 }));
    expect(fingerprintOperation("op", { a: 1 })).not.toBe(fingerprintOperation("op", { a: 2 }));
  });
});

describe("idempotency — execution semantics", () => {
  it("(1) first execution runs the side-effect once", async () => {
    const store = new FakeStore();
    const exec = vi.fn(async () => "R1");
    const r = await runIdempotent(store, base, exec);
    expect(r).toEqual({ outcome: "executed", result: "R1" });
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it("(2,9) identical retry is deduped and replays the stored result, no re-run", async () => {
    const store = new FakeStore();
    const exec = vi.fn(async () => "R1");
    await runIdempotent(store, base, exec);
    const again = await runIdempotent(store, base, exec);
    expect(again).toEqual({ outcome: "deduped", result: "R1" });
    expect(exec).toHaveBeenCalledTimes(1); // side-effect NOT repeated
  });

  it("(3) a concurrent duplicate (claim in-flight) does not run the side-effect", async () => {
    const store = new FakeStore();
    const key = deriveIdempotencyKey({ companyId: base.companyId, operation: base.operation, keySeed: base.fingerprint });
    await store.claim(base.companyId, key, base.fingerprint); // first call claimed, still running
    const exec = vi.fn(async () => "R2");
    const r = await runIdempotent(store, base, exec);
    expect(r).toEqual({ outcome: "in_progress" });
    expect(exec).not.toHaveBeenCalled();
  });

  it("(4) reusing a stable key with different params is a conflict", async () => {
    const store = new FakeStore();
    const exec = vi.fn(async () => "R1");
    await runIdempotent(store, { companyId: "co_1", operation: "refund", fingerprint: "fpA", keySeed: "appr-1" }, exec);
    const r = await runIdempotent(store, { companyId: "co_1", operation: "refund", fingerprint: "fpB", keySeed: "appr-1" }, exec);
    expect(r.outcome).toBe("conflict_key_reused");
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it("(5,7) a failed attempt is reclaimable on retry (recovery)", async () => {
    const store = new FakeStore();
    const bad = vi.fn(async () => {
      throw new Error("boom");
    });
    const first = await runIdempotent(store, base, bad);
    expect(first.outcome).toBe("failed");
    const good = vi.fn(async () => "R3");
    const retry = await runIdempotent(store, base, good);
    expect(retry).toEqual({ outcome: "executed", result: "R3" });
    expect(good).toHaveBeenCalledTimes(1);
  });

  it("(8) different tenants never share a claim", async () => {
    const store = new FakeStore();
    const e1 = vi.fn(async () => "T1");
    const e2 = vi.fn(async () => "T2");
    const a = await runIdempotent(store, { ...base, companyId: "co_1" }, e1);
    const b = await runIdempotent(store, { ...base, companyId: "co_2" }, e2);
    expect(a.outcome).toBe("executed");
    expect(b.outcome).toBe("executed");
    expect(e1).toHaveBeenCalledTimes(1);
    expect(e2).toHaveBeenCalledTimes(1);
  });
});
