// Persistent pricing catalog (BZNSS 2.0 PR-FIN-02). Loads the latest effective,
// versioned ModelPrice for a (provider, model) from the DB and maps it to the
// pure pricing math in lib/runtime/pricing.ts. Prices are DATA (admin-managed),
// never hardcoded; a missing price returns null so the caller can refuse a paid
// call rather than guess a cost.

import { db } from "@/lib/db";
import type { ModelPrice as PriceMath } from "@/lib/runtime/pricing";

export async function loadModelPrice(
  provider: string,
  model: string,
  at: Date = new Date(),
): Promise<PriceMath | null> {
  const row = await db.modelPrice.findFirst({
    where: { provider, model, effectiveFrom: { lte: at } },
    orderBy: { effectiveFrom: "desc" },
  });
  if (!row) return null;
  return {
    provider: row.provider,
    model: row.model,
    currency: row.currency,
    inputMicrosPer1M: row.inputMicrosPer1M,
    outputMicrosPer1M: row.outputMicrosPer1M,
    cachedInputMicrosPer1M: row.cachedInputMicrosPer1M ?? undefined,
    retailMarkup: row.retailMarkupBps != null ? row.retailMarkupBps / 10_000 : undefined,
    pricingVersion: row.pricingVersion,
    effectiveFrom: row.effectiveFrom.getTime(),
  };
}

/** Admin: add a new (immutable) price version. */
export async function addModelPrice(input: {
  provider: string;
  model: string;
  currency?: string;
  inputMicrosPer1M: number;
  outputMicrosPer1M: number;
  cachedInputMicrosPer1M?: number | null;
  retailMarkupBps?: number | null;
  pricingVersion: string;
  source?: string | null;
  effectiveFrom?: Date;
}): Promise<void> {
  await db.modelPrice.create({
    data: {
      provider: input.provider,
      model: input.model,
      currency: input.currency ?? "USD",
      inputMicrosPer1M: input.inputMicrosPer1M,
      outputMicrosPer1M: input.outputMicrosPer1M,
      cachedInputMicrosPer1M: input.cachedInputMicrosPer1M ?? null,
      retailMarkupBps: input.retailMarkupBps ?? null,
      pricingVersion: input.pricingVersion,
      source: input.source ?? null,
      effectiveFrom: input.effectiveFrom ?? new Date(),
    },
  });
}

export async function listModelPrices() {
  return db.modelPrice.findMany({ orderBy: [{ provider: "asc" }, { model: "asc" }, { effectiveFrom: "desc" }] });
}
