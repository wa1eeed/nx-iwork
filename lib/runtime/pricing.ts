// ============================================================================
// Early Financial Foundation — Pricing & Budget core  —  BZNSS 2.0 PR-FIN (§28/§29)
// ----------------------------------------------------------------------------
// The permanent, non-throwaway base the full Credits/Billing/FinOps system grows
// from. It is PURE + deterministic (no DB, no float money): all money is integer
// MICROS (1 currency unit = 1_000_000 micros) so accounting never drifts. Model
// prices are DATA (versioned, admin-managed by the Super Admin Pricing Center) —
// never hardcoded in business logic, and model names/prices are NOT invented here.
//
// It computes, for every model call:
//   • the REFERENCE provider cost (always, even when a promo credit covers it),
//   • the retail charge (reference × markup, or an explicit retail price),
//   • the gross margin,
// and enforces per-run / per-experiment / per-tenant / per-agent budgets with a
// conservative pre-estimate (reserve) then an actual settle. Reservation/settlement
// PERSISTENCE is the DB ledger (separate, DB-backed); this module is the math + policy.
// External-service "exactly-once" is never assumed here.
// ============================================================================

export const MICROS_PER_UNIT = 1_000_000;
export type Micros = number; // integer micro-currency units

export function toMicros(units: number): Micros {
  return Math.round(units * MICROS_PER_UNIT);
}
export function fromMicros(micros: Micros): number {
  return micros / MICROS_PER_UNIT;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
}

/** A versioned reference price for one provider model. Managed as DATA. Prices
 *  are expressed in MICROS of `currency` per 1,000,000 tokens. */
export interface ModelPrice {
  provider: string;
  model: string;
  currency: string; // ISO code, e.g. "USD" | "SAR"
  inputMicrosPer1M: Micros;
  outputMicrosPer1M: Micros;
  cachedInputMicrosPer1M?: Micros;
  /** Retail markup multiplier over reference cost (e.g. 1.5 = +50%). Optional —
   *  a Pricing Center may instead set explicit retail prices later. */
  retailMarkup?: number;
  pricingVersion: string;
  effectiveFrom: number; // epoch ms; the catalog picks the latest ≤ now
}

export interface CostBreakdown {
  provider: string;
  model: string;
  currency: string;
  pricingVersion: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  /** Reference (provider) cost — always computed, even under promo credit. */
  referenceCostMicros: Micros;
  /** What the customer is charged (reference × markup). */
  retailChargeMicros: Micros;
  /** retail − reference. */
  grossMarginMicros: Micros;
}

/** Compute the reference + retail cost of one model call, integer-safe. */
export function computeCost(usage: TokenUsage, price: ModelPrice): CostBreakdown {
  const cached = usage.cachedInputTokens ?? 0;
  const freshInput = Math.max(0, usage.inputTokens - cached);
  const per1M = (tokens: number, microsPer1M: Micros) =>
    Math.round((tokens * microsPer1M) / 1_000_000);

  const reference =
    per1M(freshInput, price.inputMicrosPer1M) +
    per1M(cached, price.cachedInputMicrosPer1M ?? price.inputMicrosPer1M) +
    per1M(usage.outputTokens, price.outputMicrosPer1M);

  const markup = price.retailMarkup ?? 1;
  const retail = Math.round(reference * markup);

  return {
    provider: price.provider,
    model: price.model,
    currency: price.currency,
    pricingVersion: price.pricingVersion,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cachedInputTokens: cached,
    referenceCostMicros: reference,
    retailChargeMicros: retail,
    grossMarginMicros: retail - reference,
  };
}

/** Versioned catalog: the latest price effective at a given time per (provider,model). */
export class PricingCatalog {
  constructor(private entries: ModelPrice[]) {}
  resolve(provider: string, model: string, at: number = Date.now()): ModelPrice | undefined {
    return this.entries
      .filter((e) => e.provider === provider && e.model === model && e.effectiveFrom <= at)
      .sort((a, b) => b.effectiveFrom - a.effectiveFrom)[0];
  }
}

// ---- Budget guard (pure policy) --------------------------------------------

export type BudgetScope = "run" | "experiment" | "tenant" | "agent";

export interface BudgetLimits {
  /** Remaining allowance per scope, in MICROS. Omit a scope = unlimited. */
  run?: Micros;
  experiment?: Micros;
  tenant?: Micros;
  agent?: Micros;
}

export type BudgetDecision =
  | { ok: true }
  | { ok: false; scope: BudgetScope; remaining: Micros; needed: Micros };

/** Conservative pre-check BEFORE a (possibly paid) call: deny if the estimated
 *  retail charge would exceed ANY applicable remaining budget. */
export function checkBudget(estimatedMicros: Micros, limits: BudgetLimits): BudgetDecision {
  const scopes: BudgetScope[] = ["run", "experiment", "tenant", "agent"];
  for (const scope of scopes) {
    const remaining = limits[scope];
    if (remaining != null && estimatedMicros > remaining) {
      return { ok: false, scope, remaining, needed: estimatedMicros };
    }
  }
  return { ok: true };
}

/** Amount to RESERVE before execution (conservative estimate) and to SETTLE
 *  after (actual). Persistence of the reservation/settlement is the DB ledger;
 *  this returns the numbers the ledger records. Never negative. */
export function reservation(estimatedMicros: Micros): Micros {
  return Math.max(0, Math.round(estimatedMicros));
}
export function settlement(reservedMicros: Micros, actualMicros: Micros): { settleMicros: Micros; refundMicros: Micros; extraMicros: Micros } {
  const actual = Math.max(0, Math.round(actualMicros));
  return {
    settleMicros: actual,
    refundMicros: Math.max(0, reservedMicros - actual), // reserved too much → refund
    extraMicros: Math.max(0, actual - reservedMicros), // actual exceeded → charge extra
  };
}
