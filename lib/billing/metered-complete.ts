// ============================================================================
// Metered model call — budget reservation BEFORE the (paid) call  (PR-FIN-02 wiring)
// ----------------------------------------------------------------------------
// The model-call layer the owner requires paid calls to go through:
//   1) refuse if there is no DOCUMENTED price (never guess a cost),
//   2) ATOMICALLY reserve a conservative estimate against the budget (deny if it
//      would exceed the cap — this is enforced BEFORE the provider is called),
//   3) call the provider,
//   4) settle the ACTUAL usage→cost and record an auditable UsageEvent,
//   5) release the reservation on failure.
// Pure orchestration over the ledger ports → unit-testable without a DB.
// ============================================================================

import type { AiProvider, AiCompletion, AiCompletionRequest } from "@/lib/ai/types";
import { costOf, reserveBudget, settleBudget, releaseBudget, recordUsage, type UsageContext } from "./usage-ledger";

export interface MeterConfig {
  scope: string; // budget account scope, e.g. 'experiment:live-claude'
  ctx: UsageContext; // companyId/agent/run/provider/model (+ idempotencyKey)
  estimateOutputTokens?: number; // default: req.maxTokens
}

export type MeteredResult =
  | { ok: true; completion: AiCompletion }
  | { ok: false; reason: "no_price" | "over_budget" | "provider_error"; error?: string };

function estimateInputTokens(req: AiCompletionRequest): number {
  const chars =
    (req.system?.length ?? 0) +
    req.messages.reduce((s, m) => s + (typeof m.content === "string" ? m.content.length : 0), 0);
  return Math.ceil(chars / 4); // rough; the conservative reservation absorbs variance
}

export async function meteredComplete(
  provider: AiProvider,
  req: AiCompletionRequest,
  meter: MeterConfig,
): Promise<MeteredResult> {
  const estUsage = { inputTokens: estimateInputTokens(req), outputTokens: meter.estimateOutputTokens ?? req.maxTokens ?? 1024 };
  const est = await costOf(meter.ctx.provider, meter.ctx.model, estUsage);
  if (!est) return { ok: false, reason: "no_price" }; // refuse a paid call with no documented price

  const reserved = est.retailMicros;
  const r = await reserveBudget(meter.scope, reserved);
  if (!r.ok) return { ok: false, reason: "over_budget" }; // enforced BEFORE calling the provider

  try {
    const completion = await provider.complete(req);
    const actual = await costOf(meter.ctx.provider, meter.ctx.model, {
      inputTokens: completion.usage.inputTokens,
      outputTokens: completion.usage.outputTokens,
    });
    const actualMicros = actual?.retailMicros ?? reserved;
    await settleBudget(meter.scope, reserved, actualMicros);
    await recordUsage(meter.ctx, {
      status: "SETTLED",
      inputTokens: completion.usage.inputTokens,
      outputTokens: completion.usage.outputTokens,
      estimatedMicros: reserved,
      referenceCostMicros: actual?.referenceMicros ?? 0,
      retailMicros: actualMicros,
      currency: est.price.currency,
      pricingVersion: est.price.pricingVersion,
    });
    return { ok: true, completion };
  } catch (err) {
    await releaseBudget(meter.scope, reserved);
    await recordUsage(meter.ctx, { status: "RELEASED", estimatedMicros: reserved });
    return { ok: false, reason: "provider_error", error: (err as Error).message };
  }
}
