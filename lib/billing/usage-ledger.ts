// ============================================================================
// Persistent Usage Ledger + Atomic Budget Reservation  —  BZNSS 2.0 PR-FIN-02
// ----------------------------------------------------------------------------
// Required BEFORE any paid model call (owner directive). A spendable BudgetAccount
// per scope is reserved against ATOMICALLY (a single conditional SQL UPDATE, so
// concurrent calls can never exceed the limit — this backs the ≤ $5 live cap),
// then settled with the ACTUAL usage→cost after the call. Every call is recorded
// in the auditable UsageEvent ledger with reference + retail cost (computed from
// the documented, versioned pricing catalog — never a guess). Money is integer
// micros; failed calls release the reservation.
//
// Internal consistency uses DB transactions. We do NOT claim exactly-once for the
// external provider itself — we record the computed cost and reconcile.
// ============================================================================

import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { computeCost, type TokenUsage, type ModelPrice, type Micros } from "@/lib/runtime/pricing";
import { loadModelPrice } from "./pricing-catalog";

/** Create/raise a budget account for a scope (e.g. the experiment cap). */
export async function ensureBudget(scope: string, limitMicros: Micros, currency = "USD"): Promise<void> {
  await db.budgetAccount.upsert({
    where: { scope },
    create: { scope, limitMicros, currency },
    update: { limitMicros },
  });
}

export interface ReserveResult {
  ok: boolean;
  reason?: "over_budget" | "no_account";
}

/** ATOMIC reservation: a single conditional UPDATE. ok only if
 *  reserved+settled+amount ≤ limit. Concurrency-safe (the DB serializes it). */
export async function reserveBudget(scope: string, amountMicros: Micros): Promise<ReserveResult> {
  const amt = Math.max(0, Math.round(amountMicros));
  const n = await db.$executeRaw`
    UPDATE "BudgetAccount"
       SET "reservedMicros" = "reservedMicros" + ${amt}, "updatedAt" = NOW()
     WHERE "scope" = ${scope}
       AND "reservedMicros" + "settledMicros" + ${amt} <= "limitMicros"`;
  if (n === 1) return { ok: true };
  const exists = await db.budgetAccount.findUnique({ where: { scope }, select: { id: true } });
  return { ok: false, reason: exists ? "over_budget" : "no_account" };
}

/** Move a reservation to settled (actual cost). Atomic; never negative reserved. */
export async function settleBudget(scope: string, reservedMicros: Micros, actualMicros: Micros): Promise<void> {
  const r = Math.max(0, Math.round(reservedMicros));
  const a = Math.max(0, Math.round(actualMicros));
  await db.$executeRaw`
    UPDATE "BudgetAccount"
       SET "reservedMicros" = GREATEST("reservedMicros" - ${r}, 0),
           "settledMicros" = "settledMicros" + ${a}, "updatedAt" = NOW()
     WHERE "scope" = ${scope}`;
}

/** Release a reservation (call failed) without settling any spend. */
export async function releaseBudget(scope: string, amountMicros: Micros): Promise<void> {
  const amt = Math.max(0, Math.round(amountMicros));
  await db.$executeRaw`
    UPDATE "BudgetAccount"
       SET "reservedMicros" = GREATEST("reservedMicros" - ${amt}, 0), "updatedAt" = NOW()
     WHERE "scope" = ${scope}`;
}

export interface UsageContext {
  companyId: string;
  agentId?: string;
  runId?: string;
  taskId?: string;
  module?: string;
  provider: string;
  model: string;
  idempotencyKey?: string;
}

/** Record a usage event. Idempotent on idempotencyKey (a duplicate is ignored,
 *  so a retry never double-charges the ledger). */
export async function recordUsage(
  ctx: UsageContext,
  fields: {
    status: "RESERVED" | "SETTLED" | "RELEASED";
    inputTokens?: number;
    outputTokens?: number;
    cachedTokens?: number;
    estimatedMicros?: Micros;
    referenceCostMicros?: Micros;
    retailMicros?: Micros;
    currency?: string;
    pricingVersion?: string;
  },
): Promise<void> {
  try {
    await db.usageEvent.create({
      data: {
        companyId: ctx.companyId,
        agentId: ctx.agentId ?? null,
        runId: ctx.runId ?? null,
        taskId: ctx.taskId ?? null,
        provider: ctx.provider,
        model: ctx.model,
        module: ctx.module ?? null,
        idempotencyKey: ctx.idempotencyKey ?? null,
        status: fields.status,
        inputTokens: fields.inputTokens ?? 0,
        outputTokens: fields.outputTokens ?? 0,
        cachedTokens: fields.cachedTokens ?? 0,
        estimatedMicros: fields.estimatedMicros ?? 0,
        referenceCostMicros: fields.referenceCostMicros ?? 0,
        retailMicros: fields.retailMicros ?? 0,
        currency: fields.currency ?? "USD",
        pricingVersion: fields.pricingVersion ?? null,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return; // dup → already recorded
    throw err;
  }
}

/** Cost of a call from the documented catalog. null when no price is on file
 *  (caller must then refuse a paid call rather than guess). */
export async function costOf(
  provider: string,
  model: string,
  usage: TokenUsage,
): Promise<{ price: ModelPrice; referenceMicros: Micros; retailMicros: Micros } | null> {
  const price = await loadModelPrice(provider, model);
  if (!price) return null;
  const c = computeCost(usage, price);
  return { price, referenceMicros: c.referenceCostMicros, retailMicros: c.retailChargeMicros };
}
