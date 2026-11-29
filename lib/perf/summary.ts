// Performance & FinOps — real employee performance and cost, aggregated from the
// data the runtime already produces: verified actions (ActivityEvent), delivered
// outputs (AgentOutput), completed/failed tasks (Agent counters), and metered
// spend (UsageEvent). No vanity metrics — every number has a source row. Company-
// scoped, read-only.

import { db } from '@/lib/db';

export interface EmployeePerf {
  id: string;
  name: string;
  nameEn: string | null;
  department: string | null;
  status: string;
  verifiedActions: number;
  deliverables: number;
  tasksCompleted: number;
  tasksFailed: number;
  spendMicros: number;
}

export interface PerformanceSummary {
  company: {
    employees: number;
    verifiedActions: number;
    deliverables: number;
    tasksCompleted: number;
    spendThisMonthMicros: number;
    spendTotalMicros: number;
    budgetLimitMicros: number | null;
    budgetRemainingMicros: number | null;
    currency: string;
  };
  employees: EmployeePerf[];
}

export async function getPerformanceSummary(companyId: string): Promise<PerformanceSummary> {
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [agents, spendByAgent, verifiedByActor, deliverablesByAgent, budget, monthAgg] = await Promise.all([
    db.agent.findMany({
      where: { companyId, status: { not: 'ARCHIVED' } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, nameEn: true, status: true, tasksCompleted: true, tasksFailed: true, department: { select: { name: true } } },
    }),
    db.usageEvent.groupBy({ by: ['agentId'], where: { companyId, status: 'SETTLED' }, _sum: { retailMicros: true } }),
    db.activityEvent.groupBy({ by: ['actorId'], where: { companyId, source: 'GATEWAY', decision: 'verified' }, _count: { _all: true } }),
    db.agentOutput.groupBy({ by: ['agentId'], where: { companyId }, _count: { _all: true } }),
    db.budgetAccount.findUnique({ where: { scope: `tenant:${companyId}` }, select: { limitMicros: true, reservedMicros: true, settledMicros: true, currency: true } }),
    db.usageEvent.aggregate({ where: { companyId, status: 'SETTLED', createdAt: { gte: monthStart } }, _sum: { retailMicros: true } }),
  ]);

  const spendMap = new Map(spendByAgent.map((r) => [r.agentId, r._sum.retailMicros ?? 0]));
  const verifiedMap = new Map(verifiedByActor.map((r) => [r.actorId, r._count._all]));
  const deliverablesMap = new Map(deliverablesByAgent.map((r) => [r.agentId, r._count._all]));

  const employees: EmployeePerf[] = agents
    .map((a) => ({
      id: a.id,
      name: a.name,
      nameEn: a.nameEn,
      department: a.department?.name ?? null,
      status: a.status,
      verifiedActions: verifiedMap.get(a.id) ?? 0,
      deliverables: deliverablesMap.get(a.id) ?? 0,
      tasksCompleted: a.tasksCompleted,
      tasksFailed: a.tasksFailed,
      spendMicros: spendMap.get(a.id) ?? 0,
    }))
    .sort((x, y) => y.spendMicros - x.spendMicros || y.verifiedActions - x.verifiedActions);

  const spendTotalMicros = employees.reduce((s, e) => s + e.spendMicros, 0);

  return {
    company: {
      employees: employees.length,
      verifiedActions: employees.reduce((s, e) => s + e.verifiedActions, 0),
      deliverables: employees.reduce((s, e) => s + e.deliverables, 0),
      tasksCompleted: employees.reduce((s, e) => s + e.tasksCompleted, 0),
      spendThisMonthMicros: monthAgg._sum.retailMicros ?? 0,
      spendTotalMicros,
      budgetLimitMicros: budget?.limitMicros ?? null,
      budgetRemainingMicros: budget ? Math.max(0, budget.limitMicros - budget.reservedMicros - budget.settledMicros) : null,
      currency: budget?.currency ?? 'USD',
    },
    employees,
  };
}
