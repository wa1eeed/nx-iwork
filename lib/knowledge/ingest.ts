// Company Brain ingestion + lifecycle. The one place KnowledgeItem rows are
// created, versioned, verified, and retired — so provenance and the
// "unverified can't silently become fact" rule are enforced in a single choke
// point, used by both owner server actions and agent tools.
//
// Embeddings are best-effort: a row is always stored; when embeddings are
// configured the vector is filled (raw UPDATE, since the column is an Unsupported
// pgvector type). Keyword retrieval works regardless.

import { randomUUID } from 'node:crypto';
import type {
  KnowledgeScope,
  KnowledgeSource,
  KnowledgeClassification,
  KnowledgeVerification,
} from '@prisma/client';
import { db } from '@/lib/db';
import { getEmbedding, toVectorLiteral } from '@/lib/ai/embeddings';

export interface CreateKnowledgeInput {
  companyId: string;
  title: string;
  content: string;
  scope?: KnowledgeScope;
  departmentId?: string | null;
  agentId?: string | null;
  category?: string | null;
  source?: KnowledgeSource;
  sourceRef?: string | null;
  provenance?: Record<string, unknown> | null;
  classification?: KnowledgeClassification;
  verification?: KnowledgeVerification;
  createdByUserId?: string | null;
  createdByAgentId?: string | null;
  validUntil?: Date | null;
  version?: number;
}

// Sources an AGENT may author — always forced to UNVERIFIED, never authoritative
// until an owner approves. Nothing an agent (or web content) produces can enter
// the brain as an approved corporate fact on its own.
const AGENT_SOURCES: KnowledgeSource[] = ['AGENT_INFERENCE', 'EXTERNAL_RESEARCH', 'AGENT_OUTPUT'];

async function embedBestEffort(title: string, content: string): Promise<number[] | null> {
  try {
    return await getEmbedding(`${title}\n\n${content}`);
  } catch {
    return null;
  }
}

export async function createKnowledge(input: CreateKnowledgeInput): Promise<{ id: string }> {
  const source = input.source ?? 'OWNER_MANUAL';
  // Governance: agent-authored knowledge can never be created pre-approved.
  const verification: KnowledgeVerification = AGENT_SOURCES.includes(source)
    ? 'UNVERIFIED'
    : input.verification ?? 'OWNER_APPROVED';

  const scope: KnowledgeScope = input.scope ?? (input.agentId ? 'AGENT' : input.departmentId ? 'DEPARTMENT' : 'TENANT');

  const id = randomUUID();
  await db.knowledgeItem.create({
    data: {
      id,
      companyId: input.companyId,
      title: input.title.trim().slice(0, 300),
      content: input.content.trim(),
      scope,
      departmentId: input.departmentId ?? null,
      agentId: input.agentId ?? null,
      category: input.category ?? null,
      source,
      sourceRef: input.sourceRef ?? null,
      provenance: (input.provenance as object) ?? undefined,
      classification: input.classification ?? 'INTERNAL',
      verification,
      status: 'ACTIVE',
      version: input.version ?? 1,
      createdByUserId: input.createdByUserId ?? null,
      createdByAgentId: input.createdByAgentId ?? null,
      validUntil: input.validUntil ?? null,
    },
  });

  const vec = await embedBestEffort(input.title, input.content);
  if (vec) {
    await db.$executeRaw`UPDATE "KnowledgeItem" SET "embedding" = ${toVectorLiteral(vec)}::vector WHERE "id" = ${id}`;
  }
  return { id };
}

// Replace an item with a new version: the new row supersedes the old (old kept
// for provenance, status → SUPERSEDED). Conflicting old facts are never blindly
// overwritten — both versions and their validity survive.
export async function supersedeKnowledge(
  prevId: string,
  companyId: string,
  patch: { title?: string; content?: string; classification?: KnowledgeClassification; validUntil?: Date | null },
): Promise<{ id: string } | null> {
  const prev = await db.knowledgeItem.findFirst({ where: { id: prevId, companyId } });
  if (!prev) return null;

  const created = await createKnowledge({
    companyId,
    title: patch.title ?? prev.title,
    content: patch.content ?? prev.content,
    scope: prev.scope,
    departmentId: prev.departmentId,
    agentId: prev.agentId,
    category: prev.category,
    source: prev.source,
    sourceRef: prev.sourceRef,
    provenance: (prev.provenance as Record<string, unknown> | null) ?? null,
    classification: patch.classification ?? prev.classification,
    verification: prev.verification, // a new version keeps the prior authority
    createdByUserId: prev.createdByUserId,
    validUntil: patch.validUntil !== undefined ? patch.validUntil : prev.validUntil,
    version: prev.version + 1,
  });

  await db.knowledgeItem.update({
    where: { id: prevId },
    data: { status: 'SUPERSEDED', supersededById: created.id },
  });
  return created;
}

export async function setKnowledgeVerification(
  id: string,
  companyId: string,
  verification: KnowledgeVerification,
): Promise<boolean> {
  const res = await db.knowledgeItem.updateMany({ where: { id, companyId }, data: { verification } });
  return res.count > 0;
}

export async function archiveKnowledge(id: string, companyId: string): Promise<boolean> {
  const res = await db.knowledgeItem.updateMany({ where: { id, companyId }, data: { status: 'ARCHIVED' } });
  return res.count > 0;
}

export async function deleteKnowledge(id: string, companyId: string): Promise<boolean> {
  const res = await db.knowledgeItem.deleteMany({ where: { id, companyId } });
  return res.count > 0;
}
