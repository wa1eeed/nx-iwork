// Shared builder for the Command Center's live snapshot — used by the server
// page (initial render, no flash) and the polling API route (live updates).
// Company-scoped; read-only; no PII beyond agent/department names.

import { db } from '@/lib/db';

export type AgentStatusLite = 'ONBOARDING' | 'ONLINE' | 'WORKING' | 'PAUSED' | 'OFFLINE' | 'ARCHIVED';

export interface CommandAgent {
  id: string;
  name: string;
  nameEn: string | null;
  initial: string;
  role: string;
  roleEn: string | null;
  status: AgentStatusLite;
  scope: 'customer' | 'internal';
  isConductor: boolean;
  department: string | null;
  tasksCompleted: number;
  activity: string | null;
  activityAt: string | null;
}

export interface CommandActivity {
  id: string;
  type: string;
  title: string;
  agentId: string | null;
  agentName: string | null;
  at: string;
}

export interface ExecSummary {
  deliverablesAwaiting: number; // AgentOutput READY (awaiting owner review)
  jobProposalsPending: number; // JobProposal DRAFT (hires awaiting approval)
  verifiedActions7d: number; // GATEWAY ActivityEvents verified in the last 7 days
  openTasks: number; // tasks not done/failed/cancelled
  spendMicros: number; // settled AI/search spend this month
  budgetRemainingMicros: number | null;
  budgetLimitMicros: number | null;
  currency: string;
}

export interface CommandState {
  conductorId: string | null;
  stats: { total: number; online: number; working: number; paused: number };
  pendingApprovals: number;
  exec: ExecSummary;
  agents: CommandAgent[];
  activity: CommandActivity[];
}

export async function getCommandState(companyId: string): Promise<CommandState> {
  const [agents, events, pendingApprovals] = await Promise.all([
    db.agent.findMany({
      where: { companyId, status: { not: 'ARCHIVED' } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true, name: true, nameEn: true, initial: true, role: true, roleEn: true,
        status: true, surface: true, archetype: true, tasksCompleted: true,
        department: { select: { name: true } },
      },
    }),
    db.timelineEvent.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
      take: 24,
      select: {
        id: true, type: true, title: true, createdAt: true,
        agentId: true, agent: { select: { name: true } },
      },
    }),
    db.approval.count({ where: { companyId, status: 'PENDING' } }),
  ]);

  // Executive summary — real operational data (no vanity metrics).
  const since7d = new Date(Date.now() - 7 * 86_400_000);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [deliverablesAwaiting, jobProposalsPending, verifiedActions7d, openTasks, usageAgg, budget] = await Promise.all([
    db.agentOutput.count({ where: { companyId, status: 'READY' } }),
    db.jobProposal.count({ where: { companyId, status: 'DRAFT' } }),
    db.activityEvent.count({ where: { companyId, source: 'GATEWAY', decision: 'verified', occurredAt: { gte: since7d } } }),
    db.task.count({ where: { companyId, status: { in: ['PENDING', 'WORKING', 'PENDING_REVIEW', 'BLOCKED'] } } }),
    db.usageEvent.aggregate({ where: { companyId, status: 'SETTLED', createdAt: { gte: monthStart } }, _sum: { retailMicros: true } }),
    db.budgetAccount.findUnique({ where: { scope: `tenant:${companyId}` }, select: { limitMicros: true, reservedMicros: true, settledMicros: true, currency: true } }),
  ]);
  const exec: ExecSummary = {
    deliverablesAwaiting,
    jobProposalsPending,
    verifiedActions7d,
    openTasks,
    spendMicros: usageAgg._sum.retailMicros ?? 0,
    budgetRemainingMicros: budget ? Math.max(0, budget.limitMicros - budget.reservedMicros - budget.settledMicros) : null,
    budgetLimitMicros: budget?.limitMicros ?? null,
    currency: budget?.currency ?? 'USD',
  };

  // Latest event per agent → "what this agent is doing right now".
  const latestByAgent = new Map<string, { title: string; at: string }>();
  for (const e of events) {
    if (e.agentId && !latestByAgent.has(e.agentId)) {
      latestByAgent.set(e.agentId, { title: e.title, at: e.createdAt.toISOString() });
    }
  }

  const conductor = agents.find((a) => a.archetype === 'conductor') ?? null;

  return {
    conductorId: conductor?.id ?? null,
    stats: {
      total: agents.length,
      online: agents.filter((a) => a.status === 'ONLINE').length,
      working: agents.filter((a) => a.status === 'WORKING').length,
      paused: agents.filter((a) => a.status === 'PAUSED' || a.status === 'OFFLINE').length,
    },
    pendingApprovals,
    exec,
    agents: agents.map((a) => {
      const act = latestByAgent.get(a.id) ?? null;
      return {
        id: a.id,
        name: a.name,
        nameEn: a.nameEn,
        initial: a.initial,
        role: a.role,
        roleEn: a.roleEn,
        status: a.status as AgentStatusLite,
        scope: a.surface === 'CUSTOMER_FACING' ? 'customer' : 'internal',
        isConductor: a.archetype === 'conductor',
        department: a.department?.name ?? null,
        tasksCompleted: a.tasksCompleted,
        activity: act?.title ?? null,
        activityAt: act?.at ?? null,
      };
    }),
    activity: events.slice(0, 12).map((e) => ({
      id: e.id,
      type: e.type,
      title: e.title,
      agentId: e.agentId,
      agentName: e.agent?.name ?? null,
      at: e.createdAt.toISOString(),
    })),
  };
}
