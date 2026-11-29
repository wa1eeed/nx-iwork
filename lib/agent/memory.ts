// Agent memory — the semantic/episodic layer (the "what it remembers" axis;
// Company Brain is "what it knows"). One extensible store (AgentMemory) with a
// typed taxonomy carried in `metadata` (no per-kind table, per the memory design):
//
//   kind      EPISODIC (did/decided) · SEMANTIC (facts about its work) ·
//             PROCEDURAL (how-to) · RESEARCH (prior research + sources) · FACT
//   source    where it came from (AGENT_WORK, OWNER, RESEARCH, CONVERSATION, …)
//   verified  true only for confirmed facts; model conclusions stay false
//   provenance { taskId?, outputId?, sources?, byAgentId? }
//
// saveMemory embeds a fact and stores it (deduped); recallMemories finds the most
// relevant for the query by vector similarity, else importance. Everything
// degrades gracefully when embeddings aren't configured. Learning from work NEVER
// changes permissions/policies/budget — it only writes memory rows.

import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { getEmbedding, toVectorLiteral, isEmbeddingsConfigured } from '@/lib/ai/embeddings';

export type MemoryKind = 'EPISODIC' | 'SEMANTIC' | 'PROCEDURAL' | 'RESEARCH' | 'FACT';

export interface MemoryProvenance {
  taskId?: string;
  outputId?: string;
  byAgentId?: string;
  sources?: { url: string; title?: string | null }[];
  [k: string]: unknown;
}

export interface SaveMemoryInput {
  agentId: string;
  companyId: string;
  summary: string;
  importance?: number; // 1-10
  category?: string; // topic: 'customer' | 'product' | 'decision' | 'learning' | ...
  kind?: MemoryKind; // taxonomy (default FACT)
  source?: string; // provenance source label
  verified?: boolean; // confirmed fact vs model conclusion (default false)
  provenance?: MemoryProvenance;
  expiresAt?: Date | null;
}

// Skip writing a memory that duplicates a recent identical one (same agent, same
// summary in the last ~200 rows) — part of the lifecycle (dedup on creation).
async function isDuplicate(agentId: string, companyId: string, summary: string): Promise<boolean> {
  const existing = await db.agentMemory.findFirst({
    where: { agentId, companyId, summary },
    select: { id: true },
  });
  return !!existing;
}

export async function saveMemory(input: SaveMemoryInput): Promise<void> {
  const { agentId, companyId, summary } = input;
  if (!summary.trim()) return;
  if (await isDuplicate(agentId, companyId, summary)) return;

  const importance = Math.min(10, Math.max(1, input.importance ?? 5));
  const category = input.category ?? null;
  const metadata = {
    kind: input.kind ?? 'FACT',
    source: input.source ?? null,
    verified: input.verified ?? false,
    ...(input.provenance ? { provenance: input.provenance } : {}),
  };
  const metaJson = JSON.stringify(metadata);
  const expiresAt = input.expiresAt ?? null;
  const id = randomUUID();

  const vec = await getEmbedding(summary);

  if (vec) {
    const literal = toVectorLiteral(vec);
    await db.$executeRaw`
      INSERT INTO "AgentMemory" ("id", "agentId", "companyId", "summary", "embedding", "importance", "category", "metadata", "expiresAt", "createdAt")
      VALUES (${id}, ${agentId}, ${companyId}, ${summary}, ${literal}::vector, ${importance}, ${category}, ${metaJson}::jsonb, ${expiresAt}, now())
    `;
  } else {
    await db.$executeRaw`
      INSERT INTO "AgentMemory" ("id", "agentId", "companyId", "summary", "importance", "category", "metadata", "expiresAt", "createdAt")
      VALUES (${id}, ${agentId}, ${companyId}, ${summary}, ${importance}, ${category}, ${metaJson}::jsonb, ${expiresAt}, now())
    `;
  }
}

export interface RecalledMemory {
  summary: string;
  importance: number;
  category: string | null;
  metadata: unknown;
}

function metaKind(m: unknown): { kind?: string; verified?: boolean; provenance?: MemoryProvenance } {
  if (m && typeof m === 'object') return m as { kind?: string; verified?: boolean; provenance?: MemoryProvenance };
  return {};
}

// Most relevant memories for `query`. With embeddings: cosine nearest neighbours
// (skipping expired rows). Without: most important + recent. Expired memories
// (past expiresAt) are never recalled.
export async function recallMemories(
  agentId: string,
  companyId: string,
  query: string,
  limit = 5
): Promise<RecalledMemory[]> {
  if (isEmbeddingsConfigured()) {
    const vec = await getEmbedding(query);
    if (vec) {
      const literal = toVectorLiteral(vec);
      return db.$queryRaw<RecalledMemory[]>`
        SELECT "summary", "importance", "category", "metadata"
        FROM "AgentMemory"
        WHERE "agentId" = ${agentId}
          AND "companyId" = ${companyId}
          AND "embedding" IS NOT NULL
          AND ("expiresAt" IS NULL OR "expiresAt" > now())
        ORDER BY "embedding" <=> ${literal}::vector
        LIMIT ${limit}
      `;
    }
  }

  // Fallback: importance-ranked recent memories (non-expired).
  const rows = await db.agentMemory.findMany({
    where: { agentId, companyId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    orderBy: [{ importance: 'desc' }, { createdAt: 'desc' }],
    take: limit,
    select: { summary: true, importance: true, category: true, metadata: true },
  });
  return rows;
}

// Formats recalled memories as a system-prompt block (empty when none). Research
// memories are labeled and carry their sources, so the agent can say "already
// researched X" and cite — instead of re-presenting old findings as new.
export async function recallMemoryBlock(
  agentId: string,
  companyId: string,
  query: string
): Promise<string> {
  // Cheap gate: most agents have zero saved memories — skip the embedding round-trip.
  const count = await db.agentMemory.count({ where: { agentId, companyId } });
  if (count === 0) return '';
  const memories = await recallMemories(agentId, companyId, query, 5);
  if (memories.length === 0) return '';

  const lines = memories.map((m) => {
    const meta = metaKind(m.metadata);
    const kind = meta.kind;
    const tag =
      kind === 'RESEARCH' ? '🔎 بحث سابق' :
      kind === 'EPISODIC' ? '🗂️ سابقة عمل' :
      kind === 'PROCEDURAL' ? '🛠️ إجراء' :
      meta.verified === false ? '◦ غير مؤكّد' : '•';
    const src = meta.provenance?.sources?.length
      ? ` (مصادر: ${meta.provenance.sources.slice(0, 3).map((s) => s.url).join('، ')})`
      : '';
    return `${tag} ${m.summary}${src}`;
  });

  return [
    'ذاكرتك (خبرات وحقائق سبق أن حفظتها — استند إليها ولا تُعد شرح ما تعرفه مسبقاً):',
    ...lines,
    'ما وُسم «بحث سابق» يعني أنك بحثته من قبل: راجعه واستند إليه بدل تكرار البحث أو تقديم نتائجه القديمة كأنها جديدة. ما وُسم «غير مؤكّد» لا تقدّمه كحقيقة قاطعة.',
  ].join('\n');
}

// Convenience: distill an EPISODIC memory of a finished unit of work. The outcome
// is a model conclusion → verified:false. Best-effort; never throws into callers.
export async function rememberWork(input: {
  agentId: string;
  companyId: string;
  title: string;
  outcome: string;
  taskId?: string;
  importance?: number;
}): Promise<void> {
  try {
    const summary = `أنجزتُ: «${input.title}». الخلاصة: ${input.outcome.slice(0, 500)}`;
    await saveMemory({
      agentId: input.agentId,
      companyId: input.companyId,
      summary,
      importance: input.importance ?? 5,
      category: 'learning',
      kind: 'EPISODIC',
      source: 'AGENT_WORK',
      verified: false,
      provenance: input.taskId ? { taskId: input.taskId } : undefined,
    });
  } catch (err) {
    console.error('rememberWork failed', err);
  }
}

// Convenience: remember a research report as RESEARCH memory (with its sources),
// so future turns recall "already researched X" and can cite. Best-effort.
export async function rememberResearch(input: {
  agentId: string;
  companyId: string;
  title: string;
  summary: string;
  outputId?: string;
  sources?: { url: string; title?: string | null }[];
}): Promise<void> {
  try {
    await saveMemory({
      agentId: input.agentId,
      companyId: input.companyId,
      summary: `بحثٌ سابق: «${input.title}». ${input.summary.slice(0, 400)}`,
      importance: 6,
      category: 'research',
      kind: 'RESEARCH',
      source: 'RESEARCH',
      verified: false,
      provenance: { outputId: input.outputId, sources: input.sources },
    });
  } catch (err) {
    console.error('rememberResearch failed', err);
  }
}
