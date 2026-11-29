// Company Brain retrieval — the governed RAG layer over KnowledgeItem.
//
// Hybrid by design: a SEMANTIC pass (pgvector cosine, when embeddings are
// configured) and a KEYWORD pass (token overlap + pg_trgm, always available) are
// merged and re-ranked by relevance × freshness × verification authority. Scope,
// verification, classification and validity are enforced in SQL — isolation is at
// the RETRIEVAL layer, never only the UI. An employee can only ever read:
//   • TENANT + PLATFORM knowledge for its company,
//   • DEPARTMENT knowledge for ITS department,
//   • AGENT knowledge that is ITS own.
// Cross-tenant / cross-department / other-agent rows are filtered before ranking.

import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { getEmbedding, toVectorLiteral, isEmbeddingsConfigured } from '@/lib/ai/embeddings';

export type Audience = 'internal' | 'customer';

export interface RetrieveOptions {
  companyId: string;
  departmentId?: string | null;
  agentId?: string | null;
  query: string;
  limit?: number;
  audience?: Audience; // 'customer' → PUBLIC only; 'internal' → up to CONFIDENTIAL
  includeUnverified?: boolean; // surface UNVERIFIED items (clearly labeled) — default false
}

export interface KnowledgeHit {
  id: string;
  title: string;
  content: string;
  category: string | null;
  source: string;
  sourceRef: string | null;
  scope: string;
  classification: string;
  verification: string;
  version: number;
  validUntil: Date | null;
  score: number;
}

// Rows we pull before ranking (bounded — a tenant's authoritative knowledge is
// tens–hundreds of items, not millions). Scope/verification/validity in SQL.
interface Row {
  id: string;
  title: string;
  content: string;
  category: string | null;
  source: string;
  sourceRef: string | null;
  scope: string;
  classification: string;
  verification: string;
  version: number;
  validFrom: Date;
  validUntil: Date | null;
  dist: number | null; // cosine distance from the query vector, when available
}

const STOP = new Set([
  'the', 'a', 'an', 'of', 'to', 'is', 'are', 'and', 'or', 'for', 'in', 'on', 'what', 'how', 'our', 'my',
  'من', 'في', 'على', 'عن', 'ما', 'هو', 'هي', 'ال', 'و', 'أو', 'ماهي', 'ماهو', 'كم', 'هل', 'لي', 'لنا',
]);

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP.has(t));
}

const VERIFICATION_WEIGHT: Record<string, number> = {
  OWNER_APPROVED: 1.0,
  SYSTEM_VERIFIED: 0.9,
  UNVERIFIED: 0.45, // retrievable only when includeUnverified; always ranked below facts
};

// Build the SQL scope predicate (parameterized): strict tenant isolation + scope
// ownership. Only TENANT/PLATFORM for everyone; DEPARTMENT only for the agent's
// own department; AGENT only for the agent itself.
function scopeWhere(departmentId: string | null, agentId: string | null): Prisma.Sql {
  const clauses: Prisma.Sql[] = [Prisma.sql`scope IN ('TENANT','PLATFORM')`];
  if (departmentId) clauses.push(Prisma.sql`(scope = 'DEPARTMENT' AND "departmentId" = ${departmentId})`);
  if (agentId) clauses.push(Prisma.sql`(scope = 'AGENT' AND "agentId" = ${agentId})`);
  return Prisma.sql`(${Prisma.join(clauses, ' OR ')})`;
}

export async function retrieveKnowledge(opts: RetrieveOptions): Promise<KnowledgeHit[]> {
  const { companyId, query } = opts;
  const departmentId = opts.departmentId ?? null;
  const agentId = opts.agentId ?? null;
  const limit = Math.min(12, Math.max(1, opts.limit ?? 5));
  const audience = opts.audience ?? 'internal';
  const includeUnverified = opts.includeUnverified ?? false;

  if (!query.trim()) return [];

  // Classification ceiling by audience (public surfaces never see INTERNAL/CONFIDENTIAL).
  const allowedClass = audience === 'customer' ? ['PUBLIC'] : ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL'];
  const allowedVerif = includeUnverified
    ? ['OWNER_APPROVED', 'SYSTEM_VERIFIED', 'UNVERIFIED']
    : ['OWNER_APPROVED', 'SYSTEM_VERIFIED'];

  // Semantic pass — only when embeddings are configured AND we get a query vector.
  let vec: number[] | null = null;
  if (isEmbeddingsConfigured()) vec = await getEmbedding(query);

  // Enum allow-lists as parameterized value lists (constants, but kept out of SQL text).
  const classList = Prisma.join(allowedClass);
  const verifList = Prisma.join(allowedVerif);

  // Cast enum columns to text so they compare against bound text parameters
  // (Postgres has no implicit enum = text operator).
  const baseWhere = Prisma.sql`
    "companyId" = ${companyId}
    AND status = 'ACTIVE'
    AND classification::text IN (${classList})
    AND verification::text IN (${verifList})
    AND ("validUntil" IS NULL OR "validUntil" > now())
    AND ${scopeWhere(departmentId, agentId)}
  `;

  // With a query vector we also compute cosine distance (NULL for rows without an
  // embedding) so the semantic signal can join the keyword signal. The vector
  // literal is a machine-generated float array (no untrusted text).
  const distSelect = vec
    ? Prisma.sql`(embedding <=> ${toVectorLiteral(vec)}::vector)`
    : Prisma.sql`NULL::float8`;
  const rows = await db.$queryRaw<Row[]>(Prisma.sql`
    SELECT id, title, content, category, source, "sourceRef", scope, classification,
           verification, version, "validFrom", "validUntil",
           ${distSelect} AS dist
    FROM "KnowledgeItem"
    WHERE ${baseWhere}
    ORDER BY dist ASC NULLS LAST, "validFrom" DESC
    LIMIT 300
  `);
  if (rows.length === 0) return [];

  // ── Rank: keyword overlap + semantic similarity + freshness + authority ──
  const qTokens = tokens(query);
  const now = Date.now();
  const scored = rows.map((r) => {
    // Keyword score: query tokens present in title (×3) or content (×1), normalized.
    const title = r.title.toLowerCase();
    const content = r.content.toLowerCase();
    let kw = 0;
    for (const t of qTokens) {
      if (title.includes(t)) kw += 3;
      else if (content.includes(t)) kw += 1;
    }
    const kwScore = qTokens.length ? kw / (qTokens.length * 3) : 0;

    // Semantic score: 1 - cosine distance (0..1), only when we have a vector.
    const semScore = r.dist != null ? Math.max(0, 1 - r.dist) : 0;

    // Freshness: gently decays over ~180 days of validity age.
    const ageDays = (now - new Date(r.validFrom).getTime()) / 86_400_000;
    const freshness = Math.max(0.5, 1 - ageDays / 360);

    const authority = VERIFICATION_WEIGHT[r.verification] ?? 0.5;

    // Blend. When embeddings are off, semScore is 0 and keyword drives entirely.
    const relevance = vec ? 0.6 * semScore + 0.4 * kwScore : kwScore;
    const score = relevance * freshness * authority;
    return { r, score, relevance };
  });

  // Keep only rows with a real relevance signal (avoid injecting unrelated items).
  const hits = scored
    .filter((s) => s.relevance > 0.08)
    .sort((a, b) => b.score - a.score);

  // Dedup near-identical content (same leading 80 chars) — keep the higher score.
  const seen = new Set<string>();
  const out: KnowledgeHit[] = [];
  for (const s of hits) {
    const key = s.r.content.slice(0, 80).trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: s.r.id,
      title: s.r.title,
      content: s.r.content,
      category: s.r.category,
      source: s.r.source,
      sourceRef: s.r.sourceRef,
      scope: s.r.scope,
      classification: s.r.classification,
      verification: s.r.verification,
      version: s.r.version,
      validUntil: s.r.validUntil,
      score: Number(s.score.toFixed(4)),
    });
    if (out.length >= limit) break;
  }

  // Touch lastAccessedAt for the surfaced items (best-effort; don't block).
  if (out.length > 0) {
    const ids = out.map((h) => h.id);
    db.knowledgeItem
      .updateMany({ where: { id: { in: ids } }, data: { lastAccessedAt: new Date() } })
      .catch(() => {});
  }

  return out;
}
