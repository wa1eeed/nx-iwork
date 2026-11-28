// PR-C — REAL Postgres validation of DB-backed idempotency (BZNSS 2.0 §11 / owner §2).
// Gated on TEST_DATABASE_URL: SKIPPED without it, RUN against the isolated test DB
// created by scripts/test-db.sh. Proves the ATOMIC CLAIM happens before the side-
// effect (unique-constraint race), concurrency dedups, crashes recover, tenants are
// isolated, fingerprint conflicts are detected, and persisted results replay.
//
//   bash scripts/test-db.sh up && bash scripts/test-db.sh test

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { PrismaClient } from "@prisma/client";
import { prismaIdemStore, runIdempotent } from "./idempotency";

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

run("PR-C idempotency on real Postgres", () => {
  // Instantiated lazily in beforeAll — describe.skip still evaluates this body, so
  // creating the client at top level (with url undefined) would throw at collection.
  let db: PrismaClient;
  const CO = "test-co-idem";
  const CO2 = "test-co-idem-2";
  const op = "create_lead";
  const fp = "fp-A";
  const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

  beforeAll(async () => {
    db = new PrismaClient({ datasources: { db: { url } } });
    await db.idempotencyRecord.deleteMany({ where: { companyId: { in: [CO, CO2] } } });
  });
  afterAll(async () => {
    await db.idempotencyRecord.deleteMany({ where: { companyId: { in: [CO, CO2] } } });
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.idempotencyRecord.deleteMany({ where: { companyId: { in: [CO, CO2] } } });
  });

  it("first execution runs once and persists COMPLETED", async () => {
    let n = 0;
    const r = await runIdempotent(prismaIdemStore(db), { companyId: CO, operation: op, fingerprint: fp }, async () => {
      n++;
      return JSON.stringify({ ok: true, data: { id: "x" } });
    });
    expect(r.outcome).toBe("executed");
    expect(n).toBe(1);
  });

  it("duplicate replays the stored result without re-running the side-effect", async () => {
    let n = 0;
    const exec = async () => {
      n++;
      return `R${n}`;
    };
    await runIdempotent(prismaIdemStore(db), { companyId: CO, operation: op, fingerprint: fp }, exec);
    const again = await runIdempotent(prismaIdemStore(db), { companyId: CO, operation: op, fingerprint: fp }, exec);
    expect(again).toEqual({ outcome: "deduped", result: "R1" });
    expect(n).toBe(1);
  });

  it("CONCURRENT duplicates: the atomic claim lets exactly one side-effect run", async () => {
    let n = 0;
    const exec = async () => {
      n++;
      await delay(50); // hold the claim so the race is real
      return "R";
    };
    const [a, b] = await Promise.all([
      runIdempotent(prismaIdemStore(db), { companyId: CO, operation: op, fingerprint: fp }, exec),
      runIdempotent(prismaIdemStore(db), { companyId: CO, operation: op, fingerprint: fp }, exec),
    ]);
    expect(n).toBe(1); // side-effect ran exactly once despite two concurrent callers
    const outcomes = [a.outcome, b.outcome].sort();
    expect(outcomes).toContain("executed");
    expect(outcomes.some((o) => o === "in_progress" || o === "deduped")).toBe(true);
  });

  it("crash BEFORE business write → FAILED, then retry executes (recovery)", async () => {
    const bad = async () => {
      throw new Error("crash before write");
    };
    const first = await runIdempotent(prismaIdemStore(db), { companyId: CO, operation: op, fingerprint: fp }, bad);
    expect(first.outcome).toBe("failed");
    let n = 0;
    const retry = await runIdempotent(prismaIdemStore(db), { companyId: CO, operation: op, fingerprint: fp }, async () => {
      n++;
      return "OK";
    });
    expect(retry).toEqual({ outcome: "executed", result: "OK" });
    expect(n).toBe(1);
  });

  it("CRASH AFTER WRITE, before result persist: stuck CLAIMED → needs_reconciliation, NOT re-run", async () => {
    // Simulate a worker that died mid-flight leaving a CLAIMED row (the side-effect
    // may already have committed). This must NOT be blindly re-executed.
    await runIdempotent(prismaIdemStore(db), { companyId: CO, operation: op, fingerprint: fp }, async () => {
      throw new Error("stop");
    });
    await db.idempotencyRecord.updateMany({ where: { companyId: CO }, data: { status: "CLAIMED" } });
    // A store whose clock is far ahead sees the CLAIMED row as stale.
    const future = () => Date.now() + 10 * 60 * 1000;
    let n = 0;
    const r = await runIdempotent(prismaIdemStore(db, future), { companyId: CO, operation: op, fingerprint: fp }, async () => {
      n++;
      return "SHOULD_NOT_RUN";
    });
    expect(r.outcome).toBe("needs_reconciliation");
    expect(n).toBe(0); // no double side-effect
  });

  it("tenant isolation: same key under different tenants both execute", async () => {
    let n = 0;
    const exec = async () => {
      n++;
      return "T";
    };
    const a = await runIdempotent(prismaIdemStore(db), { companyId: CO, operation: op, fingerprint: fp }, exec);
    const b = await runIdempotent(prismaIdemStore(db), { companyId: CO2, operation: op, fingerprint: fp }, exec);
    expect(a.outcome).toBe("executed");
    expect(b.outcome).toBe("executed");
    expect(n).toBe(2);
  });

  it("stable explicit key reused with different params → conflict", async () => {
    const exec = async () => "R";
    await runIdempotent(prismaIdemStore(db), { companyId: CO, operation: "refund", fingerprint: "fpA", keySeed: "appr-1" }, exec);
    const r = await runIdempotent(prismaIdemStore(db), { companyId: CO, operation: "refund", fingerprint: "fpB", keySeed: "appr-1" }, exec);
    expect(r.outcome).toBe("conflict_key_reused");
  });
});
