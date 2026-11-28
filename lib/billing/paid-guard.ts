// ============================================================================
// Paid-call billing guard  —  BZNSS 2.0 (mandatory financial enforcement, §28/§34)
// ----------------------------------------------------------------------------
// A paid platform provider (anthropic/openai/google on the platform key) may run
// ONLY with a complete billing context: a DOCUMENTED price AND a budget account
// with headroom. Otherwise this FAILS CLOSED — the caller must refuse the run,
// never call the provider unmetered. The actual atomic reservation + settlement
// happen in meteredComplete; this guarantees the context exists up front and
// hands back the MeterConfig to use.
// ============================================================================

import { db } from "@/lib/db";
import { loadModelPrice } from "./pricing-catalog";
import type { MeterConfig } from "./metered-complete";

export type PaidBillingResult =
  | { ok: true; meter: MeterConfig }
  | { ok: false; reason: "no_price" | "no_budget" | "budget_exhausted" };

export async function requirePaidBilling(input: {
  companyId: string;
  agentId?: string;
  runId?: string;
  taskId?: string;
  module?: string;
  providerId: string;
  model: string;
  scope?: string; // defaults to the tenant scope
}): Promise<PaidBillingResult> {
  // 1) Verified pricing — no documented price → refuse (never guess a cost).
  const price = await loadModelPrice(input.providerId, input.model);
  if (!price) return { ok: false, reason: "no_price" };

  // 2) Budget account with headroom (the atomic reserve happens later).
  const scope = input.scope ?? `tenant:${input.companyId}`;
  const acct = await db.budgetAccount.findUnique({
    where: { scope },
    select: { limitMicros: true, reservedMicros: true, settledMicros: true },
  });
  if (!acct) return { ok: false, reason: "no_budget" };
  if (acct.reservedMicros + acct.settledMicros >= acct.limitMicros) {
    return { ok: false, reason: "budget_exhausted" };
  }

  return {
    ok: true,
    meter: {
      scope,
      ctx: {
        companyId: input.companyId,
        agentId: input.agentId,
        runId: input.runId,
        taskId: input.taskId,
        module: input.module,
        provider: input.providerId,
        model: input.model,
      },
    },
  };
}
