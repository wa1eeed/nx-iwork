import { getLocale } from 'next-intl/server';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { dashboardCompanyIdOrRedirect } from '@/lib/companies';
import { getGoalRollup } from '@/lib/goals/engine';
import { GoalsManager, type GoalRow } from '@/components/dashboard/goals-manager';

// Operations & Goals — outcomes the workforce commits to, decomposed into tasks,
// with progress (metric or task-completion), deadline, and spend vs budget.
export const dynamic = 'force-dynamic';

export default async function GoalsPage() {
  const session = await auth();
  const companyId = await dashboardCompanyIdOrRedirect(session);
  const en = (await getLocale()) === 'en';

  const [goals, agents] = await Promise.all([
    db.goal.findMany({
      where: { companyId },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 100,
      select: {
        id: true, title: true, description: true, successCriteria: true, status: true, progress: true,
        metricLabel: true, targetValue: true, currentValue: true, unit: true, deadline: true, budgetMicros: true,
        ownerAgent: { select: { name: true } },
        tasks: { select: { id: true, title: true, status: true }, orderBy: { createdAt: 'asc' }, take: 25 },
      },
    }),
    db.agent.findMany({ where: { companyId, status: { not: 'ARCHIVED' } }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ]);

  const rollups = await Promise.all(goals.map((g) => getGoalRollup(g.id, companyId)));

  const rows: GoalRow[] = goals.map((g, i) => ({
    id: g.id,
    title: g.title,
    description: g.description,
    successCriteria: g.successCriteria,
    status: g.status,
    progress: g.progress,
    metricLabel: g.metricLabel,
    targetValue: g.targetValue,
    currentValue: g.currentValue,
    unit: g.unit,
    deadline: g.deadline?.toISOString() ?? null,
    budgetMicros: g.budgetMicros,
    spendMicros: rollups[i].spendMicros,
    ownerName: g.ownerAgent?.name ?? null,
    tasks: g.tasks.map((t) => ({ id: t.id, title: t.title, status: t.status })),
  }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">{en ? 'Goals' : 'الأهداف'}</h1>
        <p className="text-sm text-muted-foreground">
          {en
            ? 'Outcomes your workforce commits to — decomposed into tasks, tracked by metric or completion, watched against the deadline.'
            : 'نتائج يلتزم بها فريقك — تتفكّك إلى مهام، وتُقاس بمؤشّر أو بالإنجاز، وتُراقَب مقابل الموعد النهائي.'}
        </p>
      </div>
      <GoalsManager goals={rows} agents={agents} />
    </div>
  );
}
