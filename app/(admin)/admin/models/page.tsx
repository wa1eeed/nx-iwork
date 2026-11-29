import { db } from '@/lib/db';
import { ModelsManager, type ModelRow } from '@/components/admin/models-manager';
import { connectedProviders } from '@/lib/ai/provider-credentials';
import { listModelPrices } from '@/lib/billing/pricing-catalog';
import { fromMicros } from '@/lib/runtime/pricing';

export const dynamic = 'force-dynamic';

// Platform AI model registry (BZNSS 2.0 §4/§7). Shows every model grouped by
// vendor, whether that vendor has a live key (ProviderCredential/env), and the
// catalog price for each — so the owner sees, in one place, which models can
// actually run and at what cost. No code change to add a newly released model.
export default async function AdminModelsPage() {
  const [rows, priceRows, connected] = await Promise.all([
    db.aiModel.findMany({
      orderBy: [{ provider: 'asc' }, { sortOrder: 'asc' }, { label: 'asc' }],
      select: { id: true, provider: true, modelId: true, label: true, tier: true, enabled: true, isDefault: true },
    }),
    listModelPrices(), // ordered provider, model, effectiveFrom desc → first per key is latest
    connectedProviders(),
  ]);

  // Latest catalog price per (provider, model).
  const priceMap = new Map<string, { inputPerM: number; outputPerM: number; currency: string }>();
  for (const p of priceRows) {
    const k = `${p.provider}/${p.model}`;
    if (!priceMap.has(k)) {
      priceMap.set(k, { inputPerM: fromMicros(p.inputMicrosPer1M), outputPerM: fromMicros(p.outputMicrosPer1M), currency: p.currency });
    }
  }

  const models: ModelRow[] = rows.map((r) => ({
    ...r,
    price: priceMap.get(`${r.provider}/${r.modelId}`) ?? null,
  }));

  return <ModelsManager models={models} connected={[...connected]} />;
}
