// ============================================================================
// Database-backed Idempotency  —  BZNSS 2.0 PR-C (§11)
// ----------------------------------------------------------------------------
// Prevents a side-effecting operation from running twice due to retries, worker
// crashes, resumes, or concurrent duplicate requests. NOT an in-process cache —
// state lives in the IdempotencyRecord table, so it survives restarts and is
// shared across workers. The atomic claim is a DB UNIQUE constraint
// (@@unique([companyId, key])): the first caller inserts a CLAIMED row; a
// concurrent duplicate hits the unique violation and reuses the stored outcome.
//
// The idempotency KEY is derived SERVER-SIDE from (tenant + operation + request
// fingerprint) — the model cannot choose a key that bypasses dedup. Internal DB
// effects are made consistent with the result record via the caller's own
// transaction; for EXTERNAL services we do not claim exactly-once (reconcile /
// mark uncertain instead).
// ============================================================================

import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";

export type ClaimStatus = "CLAIMED" | "COMPLETED" | "FAILED";

export interface ExistingClaim {
  status: ClaimStatus;
  fingerprint: string;
  resultJson?: string | null;
  /** True when a CLAIMED row is older than the stale threshold — i.e. a worker
   *  likely crashed mid-flight. Such a claim is NOT auto-re-run (the side-effect
   *  may already have committed); it needs reconciliation. */
  stale?: boolean;
}

/** Storage port — the real impl is Prisma; tests use an in-memory fake that
 *  simulates the unique-constraint race. */
export interface IdemStore {
  /** Atomically claim the key, or return the existing record if already present.
   *  A FAILED or stale CLAIMED record is reclaimable (returns "claimed"). */
  claim(companyId: string, key: string, fingerprint: string): Promise<"claimed" | ExistingClaim>;
  complete(companyId: string, key: string, resultJson: string): Promise<void>;
  fail(companyId: string, key: string): Promise<void>;
}

/** Stable, tenant-scoped, server-derived key. Never the model's choice alone.
 *  `keySeed` is normally the request fingerprint (identical retries dedupe; different
 *  params → different key). A caller may pass a STABLE explicit seed instead (e.g. an
 *  approvalId for resume), so that reusing it with different params is detected as a
 *  conflict against the stored fingerprint rather than silently running again. */
export function deriveIdempotencyKey(input: { companyId: string; operation: string; keySeed: string }): string {
  return createHash("sha256").update(`${input.companyId}\u0000${input.operation}\u0000${input.keySeed}`).digest("hex");
}

/** Stable fingerprint of the operation + its canonical args (+ optional version). */
export function fingerprintOperation(operation: string, args: unknown, version = "1"): string {
  return createHash("sha256").update(`${operation}\u0000${version}\u0000${canonical(args)}`).digest("hex");
}
function canonical(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
}

export type IdemOutcome =
  | { outcome: "executed"; result: string }
  | { outcome: "deduped"; result: string } // replayed; side-effect NOT re-run
  | { outcome: "in_progress" } // a concurrent duplicate is still running
  | { outcome: "needs_reconciliation"; reason: string } // crashed mid-flight; effect uncertain — do NOT blindly re-run
  | { outcome: "conflict_key_reused"; reason: string } // same key, different params
  | { outcome: "failed"; reason: string };

/**
 * Run `exec` at most once per (tenant, operation, fingerprint). On a duplicate it
 * replays the stored result without re-running the side-effect.
 */
export async function runIdempotent(
  store: IdemStore,
  input: { companyId: string; operation: string; fingerprint: string; keySeed?: string },
  exec: () => Promise<string>,
): Promise<IdemOutcome> {
  const key = deriveIdempotencyKey({ companyId: input.companyId, operation: input.operation, keySeed: input.keySeed ?? input.fingerprint });
  const claim = await store.claim(input.companyId, key, input.fingerprint);

  if (claim !== "claimed") {
    if (claim.fingerprint !== input.fingerprint) {
      return { outcome: "conflict_key_reused", reason: "idempotency key reused with different parameters" };
    }
    if (claim.status === "COMPLETED") return { outcome: "deduped", result: claim.resultJson ?? "" };
    if (claim.status === "CLAIMED") {
      // A stale CLAIMED = a worker crashed mid-flight AFTER possibly committing the
      // side-effect but before persisting the result. Re-running could double the
      // effect, so (without a shared transaction) we DO NOT re-run — we require
      // reconciliation. A fresh CLAIMED is simply a concurrent duplicate in flight.
      return claim.stale
        ? { outcome: "needs_reconciliation", reason: "stale claim — effect uncertain, needs reconciliation" }
        : { outcome: "in_progress" };
    }
    return { outcome: "failed", reason: "prior attempt failed" };
  }

  // We won the claim → run the side-effect exactly once.
  try {
    const result = await exec();
    await store.complete(input.companyId, key, result);
    return { outcome: "executed", result };
  } catch (err) {
    await store.fail(input.companyId, key);
    return { outcome: "failed", reason: (err as Error).message };
  }
}

/** Map an idempotency outcome to the tool-result string the model sees. Executed
 *  and deduped both yield the (verified) business result; everything else is a
 *  non-success the model must not report as done. */
export function idemOutcomeToContent(o: IdemOutcome): string {
  switch (o.outcome) {
    case "executed":
    case "deduped":
      return o.result;
    case "in_progress":
      return JSON.stringify({ ok: false, error: "عملية مماثلة قيد التنفيذ؛ لم تُعَد.", idempotency: "in_progress" });
    case "needs_reconciliation":
      return JSON.stringify({ ok: false, error: o.reason, idempotency: "needs_reconciliation" });
    case "conflict_key_reused":
      return JSON.stringify({ ok: false, error: o.reason, idempotency: "conflict" });
    case "failed":
      return JSON.stringify({ ok: false, error: o.reason, idempotency: "failed" });
  }
}

// ---- Prisma-backed store ----------------------------------------------------

const STALE_CLAIM_MS = 5 * 60 * 1000; // a CLAIMED row older than this is reclaimable (crash recovery)

type PrismaIdemClient = {
  idempotencyRecord: {
    create(args: { data: { companyId: string; key: string; fingerprint: string; status: string } }): Promise<unknown>;
    findUnique(args: { where: { companyId_key: { companyId: string; key: string } } }): Promise<
      { status: string; fingerprint: string; resultJson: string | null; updatedAt: Date } | null
    >;
    update(args: { where: { companyId_key: { companyId: string; key: string } }; data: Record<string, unknown> }): Promise<unknown>;
    delete(args: { where: { companyId_key: { companyId: string; key: string } } }): Promise<unknown>;
  };
};

export function prismaIdemStore(db: PrismaIdemClient, now: () => number = Date.now): IdemStore {
  const whereKey = (companyId: string, key: string) => ({ companyId_key: { companyId, key } });
  return {
    async claim(companyId, key, fingerprint) {
      try {
        await db.idempotencyRecord.create({ data: { companyId, key, fingerprint, status: "CLAIMED" } });
        return "claimed";
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;
        const existing = await db.idempotencyRecord.findUnique({ where: whereKey(companyId, key) });
        if (!existing) return "claimed"; // row vanished between create and read → treat as winnable
        if (existing.status === "FAILED") {
          // A prior attempt threw before completing. We caught it and recorded
          // FAILED, so it is safe to re-claim and retry (transient-failure path).
          await db.idempotencyRecord.update({
            where: whereKey(companyId, key),
            data: { status: "CLAIMED", fingerprint, resultJson: null },
          });
          return "claimed";
        }
        // CLAIMED: report staleness so the caller can decide (fresh = concurrent
        // in-flight → in_progress; stale = crashed mid-flight → needs reconciliation,
        // NOT a blind re-run, because the side-effect may already have committed).
        const stale = existing.status === "CLAIMED" && now() - existing.updatedAt.getTime() > STALE_CLAIM_MS;
        return { status: existing.status as ClaimStatus, fingerprint: existing.fingerprint, resultJson: existing.resultJson, stale };
      }
    },
    async complete(companyId, key, resultJson) {
      await db.idempotencyRecord.update({ where: whereKey(companyId, key), data: { status: "COMPLETED", resultJson } });
    },
    async fail(companyId, key) {
      await db.idempotencyRecord.update({ where: whereKey(companyId, key), data: { status: "FAILED" } });
    },
  };
}
