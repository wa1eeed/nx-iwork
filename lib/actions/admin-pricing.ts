'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireSuperAdmin } from '@/lib/admin';
import { addModelPrice, listModelPrices } from '@/lib/billing/pricing-catalog';
import { toMicros, fromMicros } from '@/lib/runtime/pricing';

type Result = { ok: true } | { ok: false; error: string };

// Prices are entered in CURRENCY UNITS per 1,000,000 tokens (e.g. 2 = $2/1M).
const schema = z.object({
  provider: z.enum(['anthropic', 'openai', 'google', 'vertex']),
  model: z.string().trim().min(1).max(120),
  currency: z.string().trim().min(1).max(8),
  inputPerM: z.number().nonnegative(),
  outputPerM: z.number().nonnegative(),
  cachedInputPerM: z.number().nonnegative().optional(),
  retailMarkup: z.number().positive(), // multiplier over reference (e.g. 1.5)
  pricingVersion: z.string().trim().min(1).max(60),
  source: z.string().trim().max(500).optional(),
});

// Add a NEW (immutable) price version — never edits an existing row; the catalog
// picks the latest effective. Records provenance (source) + audit.
export async function addPrice(input: unknown): Promise<Result> {
  const admin = await requireSuperAdmin();
  if (!admin.ok) return { ok: false, error: 'forbidden' };
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: 'invalid' };
  const d = p.data;
  await addModelPrice({
    provider: d.provider,
    model: d.model,
    currency: d.currency,
    inputMicrosPer1M: toMicros(d.inputPerM),
    outputMicrosPer1M: toMicros(d.outputPerM),
    cachedInputMicrosPer1M: d.cachedInputPerM != null ? toMicros(d.cachedInputPerM) : null,
    retailMarkupBps: Math.round(d.retailMarkup * 10_000),
    pricingVersion: d.pricingVersion,
    source: d.source ?? null,
  });
  await db.auditLog.create({
    data: {
      userId: admin.userId,
      action: 'pricing.added',
      entityType: 'ModelPrice',
      entityId: `${d.provider}/${d.model}`,
      metadata: { pricingVersion: d.pricingVersion, inputPerM: d.inputPerM, outputPerM: d.outputPerM, currency: d.currency },
    },
  });
  revalidatePath('/admin/pricing');
  return { ok: true };
}

export interface PriceRow {
  id: string;
  provider: string;
  model: string;
  currency: string;
  inputPerM: number;
  outputPerM: number;
  cachedInputPerM: number | null;
  retailMarkup: number;
  pricingVersion: string;
  source: string | null;
  effectiveFrom: string;
}

export async function getPrices(): Promise<PriceRow[]> {
  const admin = await requireSuperAdmin();
  if (!admin.ok) return [];
  const rows = await listModelPrices();
  return rows.map((r) => ({
    id: r.id,
    provider: r.provider,
    model: r.model,
    currency: r.currency,
    inputPerM: fromMicros(r.inputMicrosPer1M),
    outputPerM: fromMicros(r.outputMicrosPer1M),
    cachedInputPerM: r.cachedInputMicrosPer1M != null ? fromMicros(r.cachedInputMicrosPer1M) : null,
    retailMarkup: r.retailMarkupBps != null ? r.retailMarkupBps / 10_000 : 1,
    pricingVersion: r.pricingVersion,
    source: r.source,
    effectiveFrom: r.effectiveFrom.toISOString().slice(0, 10),
  }));
}
