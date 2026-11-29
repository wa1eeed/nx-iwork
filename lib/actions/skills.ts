'use server';

import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserCompany } from '@/lib/companies';
import { TOOL_LABELS } from '@/lib/agent/tool-labels';

type Result = { ok: true; id?: string } | { ok: false; error: string };

async function companyId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ? getUserCompany(session.user.id) : null;
}

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'skill'
  );
}

async function uniqueKey(cid: string, name: string, excludeId?: string): Promise<string> {
  const base = slug(name);
  const taken = new Set(
    (
      await db.skill.findMany({
        where: { companyId: cid, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
        select: { key: true },
      })
    ).map((s) => s.key)
  );
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i++) if (!taken.has(`${base}_${i}`)) return `${base}_${i}`;
  return `${base}_${Date.now()}`;
}

// Keep only tool ids we recognise (built-in catalogue), so a skill can't grant an
// unknown tool. MCP tools are granted separately via the agent's use_mcp permission.
function cleanTools(tools: string[] | undefined): string[] {
  return Array.from(new Set((tools ?? []).filter((t) => TOOL_LABELS[t])));
}

export interface SkillProcedure {
  title: string;
  detail?: string;
}

export interface SkillInput {
  name: string;
  description?: string | null;
  instructions?: string | null;
  icon?: string | null;
  tools: string[];
  agentIds: string[];
  procedures?: SkillProcedure[];
  expectedOutput?: string | null;
  validationRules?: string | null;
}

// Keep only well-formed procedure steps (a title is required; detail optional).
function cleanProcedures(steps: SkillProcedure[] | undefined): SkillProcedure[] {
  return (steps ?? [])
    .map((s) => ({ title: (s.title ?? '').trim(), detail: (s.detail ?? '').trim() || undefined }))
    .filter((s) => s.title.length > 0)
    .slice(0, 20);
}

// Reconcile which agents carry this skill (validated against the tenant).
async function setSkillAgents(cid: string, skillId: string, agentIds: string[]): Promise<void> {
  const valid = agentIds.length
    ? (await db.agent.findMany({ where: { id: { in: agentIds }, companyId: cid }, select: { id: true } })).map((a) => a.id)
    : [];
  await db.$transaction([
    db.agentSkill.deleteMany({ where: { skillId } }),
    ...(valid.length ? [db.agentSkill.createMany({ data: valid.map((agentId) => ({ agentId, skillId })) })] : []),
  ]);
}

export async function createSkill(input: SkillInput): Promise<Result> {
  const cid = await companyId();
  if (!cid) return { ok: false, error: 'unauthorized' };
  const name = input.name?.trim();
  if (!name) return { ok: false, error: 'name_required' };
  const description = input.description?.trim() || '—';

  const created = await db.skill.create({
    data: {
      companyId: cid,
      key: await uniqueKey(cid, name),
      name,
      nameEn: name,
      description,
      descriptionEn: description,
      icon: input.icon?.trim() || 'sparkle',
      promptTemplate: input.instructions?.trim() || null,
      tools: cleanTools(input.tools),
      procedures: cleanProcedures(input.procedures) as unknown as Prisma.InputJsonValue,
      expectedOutput: input.expectedOutput?.trim() || null,
      validationRules: input.validationRules?.trim() || null,
    },
    select: { id: true },
  });
  await setSkillAgents(cid, created.id, input.agentIds ?? []);
  revalidatePath('/skills');
  return { ok: true, id: created.id };
}

export async function updateSkill(id: string, input: SkillInput): Promise<Result> {
  const cid = await companyId();
  if (!cid) return { ok: false, error: 'unauthorized' };
  const existing = await db.skill.findFirst({ where: { id, companyId: cid }, select: { id: true } });
  if (!existing) return { ok: false, error: 'not_found' };
  const name = input.name?.trim();
  if (!name) return { ok: false, error: 'name_required' };
  const description = input.description?.trim() || '—';

  await db.skill.update({
    where: { id },
    data: {
      name,
      nameEn: name,
      description,
      descriptionEn: description,
      icon: input.icon?.trim() || 'sparkle',
      promptTemplate: input.instructions?.trim() || null,
      tools: cleanTools(input.tools),
      procedures: cleanProcedures(input.procedures) as unknown as Prisma.InputJsonValue,
      expectedOutput: input.expectedOutput?.trim() || null,
      validationRules: input.validationRules?.trim() || null,
      version: { increment: 1 }, // each edit is a new version
    },
  });
  await setSkillAgents(cid, id, input.agentIds ?? []);
  revalidatePath('/skills');
  return { ok: true, id };
}

export async function deleteSkill(id: string): Promise<Result> {
  const cid = await companyId();
  if (!cid) return { ok: false, error: 'unauthorized' };
  const existing = await db.skill.findFirst({ where: { id, companyId: cid }, select: { id: true } });
  if (!existing) return { ok: false, error: 'not_found' };
  await db.skill.delete({ where: { id } });
  revalidatePath('/skills');
  return { ok: true };
}
