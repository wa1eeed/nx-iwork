// Super-Admin: platform-wide Company Brain / embeddings health. Read-only,
// aggregate across all tenants (super-admin scope). Reuses the existing embedding
// config (lib/ai/embeddings.ts) — no duplicate provider system. Real numbers only.

import { db } from '@/lib/db';
import { isEmbeddingsConfigured, EMBEDDING_DIMS } from '@/lib/ai/embeddings';

export interface KnowledgeStats {
  embeddings: {
    configured: boolean;
    provider: string;
    model: string;
    dimensions: number;
  };
  knowledge: {
    total: number;
    indexed: number; // with an embedding (semantically searchable)
    byVerification: Record<string, number>;
    byStatus: Record<string, number>;
    tenantsWithKnowledge: number;
  };
  memory: {
    total: number;
    indexed: number;
  };
  topTenants: { companyId: string; name: string; items: number }[];
}

function tally<T extends string>(rows: ({ _count: { _all: number } } & Record<T, string>)[], field: T): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[r[field]] = r._count._all;
  return out;
}

export async function getKnowledgeStats(): Promise<KnowledgeStats> {
  const [
    knowledgeTotal,
    indexedKnowledgeRow,
    byVerification,
    byStatus,
    tenantsWithKnowledge,
    memoryTotal,
    indexedMemoryRow,
    topTenantsRaw,
  ] = await Promise.all([
    db.knowledgeItem.count(),
    db.$queryRaw<{ c: bigint }[]>`SELECT count(*)::bigint AS c FROM "KnowledgeItem" WHERE "embedding" IS NOT NULL`,
    db.knowledgeItem.groupBy({ by: ['verification'], _count: { _all: true } }),
    db.knowledgeItem.groupBy({ by: ['status'], _count: { _all: true } }),
    db.knowledgeItem.findMany({ distinct: ['companyId'], select: { companyId: true } }),
    db.agentMemory.count(),
    db.$queryRaw<{ c: bigint }[]>`SELECT count(*)::bigint AS c FROM "AgentMemory" WHERE "embedding" IS NOT NULL`,
    db.knowledgeItem.groupBy({ by: ['companyId'], _count: { _all: true }, orderBy: { _count: { companyId: 'desc' } }, take: 8 }),
  ]);

  const companyIds = topTenantsRaw.map((t) => t.companyId);
  const companies = companyIds.length
    ? await db.company.findMany({ where: { id: { in: companyIds } }, select: { id: true, name: true } })
    : [];
  const nameById = new Map(companies.map((c) => [c.id, c.name]));

  return {
    embeddings: {
      configured: isEmbeddingsConfigured(),
      provider: 'Google Vertex AI',
      model: process.env.VERTEX_EMBEDDINGS_MODEL ?? 'gemini-embedding-001',
      dimensions: EMBEDDING_DIMS,
    },
    knowledge: {
      total: knowledgeTotal,
      indexed: Number(indexedKnowledgeRow[0]?.c ?? 0),
      byVerification: tally(byVerification, 'verification'),
      byStatus: tally(byStatus, 'status'),
      tenantsWithKnowledge: tenantsWithKnowledge.length,
    },
    memory: {
      total: memoryTotal,
      indexed: Number(indexedMemoryRow[0]?.c ?? 0),
    },
    topTenants: topTenantsRaw.map((t) => ({
      companyId: t.companyId,
      name: nameById.get(t.companyId) ?? t.companyId,
      items: t._count._all,
    })),
  };
}
