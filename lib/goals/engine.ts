// Goal Engine (Master Vision §16). A goal is an outcome decomposed into tasks.
// Progress rolls up from a measurable metric (current→target) when set, else from
// task completion. `reviewGoals` runs on the cron tick: it recomputes progress,
// advances status to ACHIEVED / MISSED, and emits a "deadline approaching" event
// once — no LLM runs here, so an idle heartbeat costs nothing.

import { db } from '@/lib/db';

// Open tasks still counting toward a goal's completion (mirror of the scheduler).
const DONE_STATUSES = ['DONE'];
const DEADLINE_SOON_MS = 48 * 3_600_000; // warn within 48h

export function computeProgress(
  targetValue: number | null,
  currentValue: number,
  doneTasks: number,
  totalTasks: number,
): { progress: number; achieved: boolean; metricDriven: boolean } {
  const metricDriven = targetValue != null && targetValue > 0;
  if (metricDriven) {
    const pct = Math.round(Math.min(100, Math.max(0, (currentValue / (targetValue as number)) * 100)));
    return { progress: pct, achieved: currentValue >= (targetValue as number), metricDriven: true };
  }
  if (totalTasks > 0) {
    const pct = Math.round((doneTasks / totalTasks) * 100);
    return { progress: pct, achieved: doneTasks === totalTasks, metricDriven: false };
  }
  return { progress: 0, achieved: false, metricDriven: false };
}

export interface GoalRollup {
  totalTasks: number;
  doneTasks: number;
  failedTasks: number;
  spendMicros: number;
}

// Task completion + settled spend attributable to a goal (its tasks' UsageEvents).
export async function getGoalRollup(goalId: string, companyId: string): Promise<GoalRollup> {
  const tasks = await db.task.findMany({ where: { goalId, companyId }, select: { id: true, status: true } });
  const taskIds = tasks.map((t) => t.id);
  const doneTasks = tasks.filter((t) => DONE_STATUSES.includes(t.status)).length;
  const failedTasks = tasks.filter((t) => t.status === 'FAILED').length;
  let spendMicros = 0;
  if (taskIds.length) {
    const agg = await db.usageEvent.aggregate({
      where: { companyId, taskId: { in: taskIds }, status: 'SETTLED' },
      _sum: { retailMicros: true },
    });
    spendMicros = agg._sum.retailMicros ?? 0;
  }
  return { totalTasks: tasks.length, doneTasks, failedTasks, spendMicros };
}

export interface ReviewSummary {
  reviewed: number;
  achieved: number;
  missed: number;
  notified: number;
}

export async function reviewGoals(now: Date = new Date(), companyId?: string): Promise<ReviewSummary> {
  const goals = await db.goal.findMany({
    where: { status: 'ACTIVE', ...(companyId ? { companyId } : {}) },
    select: {
      id: true, companyId: true, ownerAgentId: true, title: true, targetValue: true,
      currentValue: true, deadline: true, progress: true, deadlineNotifiedAt: true,
    },
    take: 200,
  });
  if (goals.length === 0) return { reviewed: 0, achieved: 0, missed: 0, notified: 0 };

  // One grouped query for the task completion of all reviewed goals.
  const ids = goals.map((g) => g.id);
  const grouped = await db.task.groupBy({
    by: ['goalId', 'status'],
    where: { goalId: { in: ids } },
    _count: { _all: true },
  });
  const counts = new Map<string, { total: number; done: number }>();
  for (const row of grouped) {
    if (!row.goalId) continue;
    const c = counts.get(row.goalId) ?? { total: 0, done: 0 };
    c.total += row._count._all;
    if (DONE_STATUSES.includes(row.status)) c.done += row._count._all;
    counts.set(row.goalId, c);
  }

  let achieved = 0, missed = 0, notified = 0;
  for (const g of goals) {
    const c = counts.get(g.id) ?? { total: 0, done: 0 };
    const { progress, achieved: isAchieved } = computeProgress(g.targetValue, g.currentValue, c.done, c.total);

    if (isAchieved && (c.total > 0 || g.targetValue != null)) {
      await db.goal.update({ where: { id: g.id }, data: { status: 'ACHIEVED', progress: 100, achievedAt: now } });
      await emitGoalEvent(g.companyId, g.ownerAgentId, `تحقّق الهدف: ${g.title}`, 'بلغ الهدف معيار نجاحه.');
      achieved += 1;
      continue;
    }
    if (g.deadline && g.deadline < now) {
      await db.goal.update({ where: { id: g.id }, data: { status: 'MISSED', progress } });
      await emitGoalEvent(g.companyId, g.ownerAgentId, `فات موعد الهدف: ${g.title}`, `انقضى الموعد والتقدّم ${progress}%.`);
      missed += 1;
      continue;
    }
    // Still active — persist progress; warn once when the deadline is near.
    const data: { progress: number; deadlineNotifiedAt?: Date } = { progress };
    const soon = g.deadline && !g.deadlineNotifiedAt && g.deadline.getTime() - now.getTime() <= DEADLINE_SOON_MS && g.deadline >= now;
    if (soon) {
      data.deadlineNotifiedAt = now;
      await emitGoalEvent(g.companyId, g.ownerAgentId, `اقترب موعد الهدف: ${g.title}`, `التقدّم ${progress}% والموعد خلال أقل من 48 ساعة.`);
      notified += 1;
    }
    if (progress !== g.progress || data.deadlineNotifiedAt) {
      await db.goal.update({ where: { id: g.id }, data });
    }
  }
  return { reviewed: goals.length, achieved, missed, notified };
}

async function emitGoalEvent(companyId: string, agentId: string | null, title: string, description: string): Promise<void> {
  await db.timelineEvent
    .create({ data: { companyId, agentId, type: 'SYSTEM_ALERT', title, description } })
    .catch(() => {});
}
