'use server';

// Owner-facing Company Brain management. Thin server actions over the
// lib/knowledge ingestion choke point, company-scoped via the impersonation-safe
// getUserCompany. Agents propose; the owner curates here.

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { getUserCompany } from '@/lib/companies';
import {
  createKnowledge,
  setKnowledgeVerification,
  supersedeKnowledge,
  archiveKnowledge,
  deleteKnowledge,
} from '@/lib/knowledge/ingest';

export type BrainResult =
  | { ok: true; id?: string }
  | { ok: false; error: 'no_company' | 'validation' | 'not_found' | 'generic' };

async function ctx(): Promise<{ companyId: string; userId: string } | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  const companyId = await getUserCompany(session.user.id);
  if (!companyId) return null;
  return { companyId, userId: session.user.id };
}

const createSchema = z.object({
  title: z.string().trim().min(1).max(300),
  content: z.string().trim().min(1).max(8000),
  scope: z.enum(['TENANT', 'DEPARTMENT', 'AGENT']).default('TENANT'),
  departmentId: z.string().trim().min(1).optional().nullable(),
  category: z.string().trim().max(60).optional().nullable(),
  classification: z.enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL']).default('INTERNAL'),
  validUntil: z.string().trim().optional().nullable(),
});
export type CreateKnowledgeInputUI = z.input<typeof createSchema>;

export async function addKnowledge(raw: CreateKnowledgeInputUI): Promise<BrainResult> {
  const c = await ctx();
  if (!c) return { ok: false, error: 'no_company' };
  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'validation' };
  const d = parsed.data;
  try {
    const { id } = await createKnowledge({
      companyId: c.companyId,
      title: d.title,
      content: d.content,
      scope: d.scope,
      departmentId: d.scope === 'DEPARTMENT' ? d.departmentId ?? null : null,
      category: d.category ?? null,
      source: 'OWNER_MANUAL',
      classification: d.classification,
      verification: 'OWNER_APPROVED', // owner-authored knowledge is authoritative
      createdByUserId: c.userId,
      validUntil: d.validUntil ? new Date(d.validUntil) : null,
    });
    revalidatePath('/knowledge');
    return { ok: true, id };
  } catch (err) {
    console.error('addKnowledge failed', err);
    return { ok: false, error: 'generic' };
  }
}

export async function approveKnowledge(id: string): Promise<BrainResult> {
  const c = await ctx();
  if (!c) return { ok: false, error: 'no_company' };
  const ok = await setKnowledgeVerification(id, c.companyId, 'OWNER_APPROVED');
  if (!ok) return { ok: false, error: 'not_found' };
  revalidatePath('/knowledge');
  return { ok: true, id };
}

export async function rejectKnowledge(id: string): Promise<BrainResult> {
  const c = await ctx();
  if (!c) return { ok: false, error: 'no_company' };
  const ok = await setKnowledgeVerification(id, c.companyId, 'REJECTED');
  if (!ok) return { ok: false, error: 'not_found' };
  revalidatePath('/knowledge');
  return { ok: true, id };
}

const editSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1).max(300).optional(),
  content: z.string().trim().min(1).max(8000).optional(),
  classification: z.enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL']).optional(),
  validUntil: z.string().trim().optional().nullable(),
});

// Editing creates a NEW version that supersedes the old — history is preserved.
export async function reviseKnowledge(raw: z.input<typeof editSchema>): Promise<BrainResult> {
  const c = await ctx();
  if (!c) return { ok: false, error: 'no_company' };
  const parsed = editSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'validation' };
  const d = parsed.data;
  try {
    const created = await supersedeKnowledge(d.id, c.companyId, {
      title: d.title,
      content: d.content,
      classification: d.classification,
      validUntil: d.validUntil === undefined ? undefined : d.validUntil ? new Date(d.validUntil) : null,
    });
    if (!created) return { ok: false, error: 'not_found' };
    revalidatePath('/knowledge');
    return { ok: true, id: created.id };
  } catch (err) {
    console.error('reviseKnowledge failed', err);
    return { ok: false, error: 'generic' };
  }
}

export async function archiveKnowledgeItem(id: string): Promise<BrainResult> {
  const c = await ctx();
  if (!c) return { ok: false, error: 'no_company' };
  const ok = await archiveKnowledge(id, c.companyId);
  if (!ok) return { ok: false, error: 'not_found' };
  revalidatePath('/knowledge');
  return { ok: true, id };
}

export async function deleteKnowledgeItem(id: string): Promise<BrainResult> {
  const c = await ctx();
  if (!c) return { ok: false, error: 'no_company' };
  const ok = await deleteKnowledge(id, c.companyId);
  if (!ok) return { ok: false, error: 'not_found' };
  revalidatePath('/knowledge');
  return { ok: true, id };
}
