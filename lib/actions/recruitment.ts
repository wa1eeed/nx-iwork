'use server';

// Dynamic recruitment (§5) — the owner reviews a Job Proposal the HR agent (the
// Maestro) drafted, then approves or rejects it. Approval creates the real
// employee through the EXISTING hire gateway (hrAgent.onboardAndDeployAgent),
// places it under the right department + manager, pins it to a connected
// provider's model so it can actually run, and honors the proposed budget + KPIs.

import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserCompany } from '@/lib/companies';
import { hrAgent } from '@/lib/agent/hr-agent';
import { EntitlementError } from '@/lib/entitlements/engine';
import { resolveRunnableModelId } from '@/lib/ai';

type Result = { ok: true; agentId?: string } | { ok: false; error: string };

export interface ProposalRow {
  id: string;
  name: string;
  role: string;
  departmentName: string;
  managerName: string | null;
  jobDescription: string;
  responsibilities: string[];
  skills: string[];
  tools: string[];
  integrations: string[];
  autonomy: string;
  model: string;
  budgetTokens: number | null;
  kpis: { metric: string; target: string }[];
  customerFacing: boolean;
  status: string;
  createdAgentId: string | null;
  createdAt: string;
}

async function requireOwner() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const companyId = await getUserCompany(userId);
  if (!companyId) return null;
  return { userId, companyId };
}

export async function getProposals(): Promise<ProposalRow[]> {
  const who = await requireOwner();
  if (!who) return [];
  const rows = await db.jobProposal.findMany({
    where: { companyId: who.companyId },
    orderBy: [{ createdAt: 'desc' }],
    take: 50,
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    role: r.role,
    departmentName: r.departmentName,
    managerName: r.managerName,
    jobDescription: r.jobDescription,
    responsibilities: r.responsibilities,
    skills: r.skills,
    tools: r.tools,
    integrations: r.integrations,
    autonomy: r.autonomy,
    model: r.model,
    budgetTokens: r.budgetTokens,
    kpis: Array.isArray(r.kpis) ? (r.kpis as { metric: string; target: string }[]) : [],
    customerFacing: r.customerFacing,
    status: r.status,
    createdAgentId: r.createdAgentId,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function approveProposal(id: string): Promise<Result> {
  const who = await requireOwner();
  if (!who) return { ok: false, error: 'unauthorized' };
  const p = await db.jobProposal.findFirst({ where: { id, companyId: who.companyId } });
  if (!p) return { ok: false, error: 'not_found' };
  if (p.status !== 'DRAFT') return { ok: false, error: 'already_decided' };

  // Department: find by name (ar/en), else create it.
  let dept =
    (await db.department.findFirst({ where: { companyId: who.companyId, name: { equals: p.departmentName, mode: 'insensitive' } }, select: { id: true } })) ??
    (await db.department.findFirst({ where: { companyId: who.companyId, nameEn: { equals: p.departmentName, mode: 'insensitive' } }, select: { id: true } }));
  if (!dept) {
    dept = await db.department.create({
      data: { companyId: who.companyId, name: p.departmentName, nameEn: p.departmentName, icon: 'briefcase', color: '#64748b', landingVisible: false },
      select: { id: true },
    });
  }

  // Direct manager (optional) → resolve to an agent; else reports to the owner.
  let parentId: string | null = null;
  if (p.managerName) {
    const mgr = await db.agent.findFirst({
      where: {
        companyId: who.companyId,
        status: { not: 'ARCHIVED' },
        OR: [{ name: { contains: p.managerName, mode: 'insensitive' } }, { nameEn: { contains: p.managerName, mode: 'insensitive' } }, { role: { contains: p.managerName, mode: 'insensitive' } }],
      },
      select: { id: true },
    });
    parentId = mgr?.id ?? null;
  }

  // Pin a concrete model from a CONNECTED provider (preferring the proposed tier,
  // else any enabled connected model) so the new hire can actually run instead of
  // falling back to the managed default (which may be unconfigured).
  const aiModelId = await resolveRunnableModelId(who.companyId, p.model);

  let agentId: string;
  try {
    agentId = await hrAgent.onboardAndDeployAgent(who.companyId, {
      source: 'custom',
      departmentId: dept.id,
      parentId,
      name: p.name,
      role: p.role,
      jobDescription: p.jobDescription,
      permissions: p.tools,
      archetype: p.customerFacing ? 'front_desk' : 'operations',
      autonomy: p.autonomy,
      model: p.model,
      aiModelId,
      force: true, // the owner explicitly approved — don't block on overlap
    });
  } catch (err) {
    if (err instanceof EntitlementError && err.kind === 'seat_limit') {
      return { ok: false, error: `بلغت شركتك حدّ باقتك من الموظفين (${err.detail.current}/${err.detail.limit}). رقِّ باقتك لإضافة المزيد.` };
    }
    console.error('approveProposal hire failed', { id, err });
    return { ok: false, error: err instanceof Error ? err.message.slice(0, 160) : 'hire_failed' };
  }

  // Honor the proposed budget + KPIs on the created employee.
  const data: Prisma.AgentUpdateManyMutationInput = {};
  if (p.budgetTokens != null) data.tokenLimit = p.budgetTokens;
  if (p.kpis != null) data.kpis = p.kpis as Prisma.InputJsonValue;
  if (Object.keys(data).length) await db.agent.updateMany({ where: { id: agentId, companyId: who.companyId }, data });

  await db.jobProposal.update({
    where: { id },
    data: { status: 'HIRED', createdAgentId: agentId, decidedByUserId: who.userId, decidedAt: new Date() },
  });
  revalidatePath('/hire');
  return { ok: true, agentId };
}

export async function rejectProposal(id: string): Promise<Result> {
  const who = await requireOwner();
  if (!who) return { ok: false, error: 'unauthorized' };
  const p = await db.jobProposal.findFirst({ where: { id, companyId: who.companyId }, select: { id: true, status: true } });
  if (!p) return { ok: false, error: 'not_found' };
  if (p.status !== 'DRAFT') return { ok: false, error: 'already_decided' };
  await db.jobProposal.update({ where: { id }, data: { status: 'REJECTED', decidedByUserId: who.userId, decidedAt: new Date() } });
  revalidatePath('/hire');
  return { ok: true };
}
