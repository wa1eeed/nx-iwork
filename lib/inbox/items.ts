// Agent Inbox — one place for everything that needs the owner's attention, pulled
// from real runtime state: agent approval requests (Approval), pending hires
// (JobProposal), and deliverables awaiting review (AgentOutput READY). Each item
// is actionable (links to where it is resolved). Company-scoped, read-only.

import { db } from '@/lib/db';

export type InboxKind = 'approval' | 'hire' | 'deliverable';

export interface InboxItem {
  id: string;
  kind: InboxKind;
  title: string;
  subtitle: string | null;
  agentName: string | null;
  at: string; // ISO
  href: string;
}

export interface Inbox {
  items: InboxItem[];
  counts: { approvals: number; hires: number; deliverables: number; total: number };
}

export async function getInbox(companyId: string): Promise<Inbox> {
  const [approvals, proposals, deliverables] = await Promise.all([
    db.approval.findMany({
      where: { companyId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, decision: true, context: true, createdAt: true, agent: { select: { name: true } } },
    }),
    db.jobProposal.findMany({
      where: { companyId, status: 'DRAFT' },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, name: true, role: true, createdAt: true },
    }),
    db.agentOutput.findMany({
      where: { companyId, status: 'READY' },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, title: true, createdAt: true, agent: { select: { name: true } } },
    }),
  ]);

  const items: InboxItem[] = [
    ...approvals.map((a) => ({
      id: `approval:${a.id}`,
      kind: 'approval' as const,
      title: a.decision,
      subtitle: a.context,
      agentName: a.agent?.name ?? null,
      at: a.createdAt.toISOString(),
      href: '/approvals',
    })),
    ...proposals.map((p) => ({
      id: `hire:${p.id}`,
      kind: 'hire' as const,
      title: `${p.name} — ${p.role}`,
      subtitle: null,
      agentName: null,
      at: p.createdAt.toISOString(),
      href: '/hire',
    })),
    ...deliverables.map((d) => ({
      id: `deliverable:${d.id}`,
      kind: 'deliverable' as const,
      title: d.title,
      subtitle: null,
      agentName: d.agent?.name ?? null,
      at: d.createdAt.toISOString(),
      href: '/outputs',
    })),
  ].sort((x, y) => (x.at < y.at ? 1 : -1));

  return {
    items,
    counts: { approvals: approvals.length, hires: proposals.length, deliverables: deliverables.length, total: items.length },
  };
}
