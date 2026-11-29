'use server';

// Owner management of goals (Goal Engine). Company-scoped via the
// impersonation-safe getUserCompany. Progress is recomputed on metric/task
// changes; reviewGoals (cron) handles deadline/achievement transitions.

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { GoalStatus } from '@prisma/client';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserCompany } from '@/lib/companies';
import { computeProgress, getGoalRollup } from '@/lib/goals/engine';

export type GoalResult =
  | { ok: true; id?: string }
  | { ok: false; error: 'no_company' | 'validation' | 'not_found' | 'bad_agent' | 'generic' };

async function ctx(): Promise<{ companyId: string; userId: string } | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  const companyId = await getUserCompany(session.user.id);
  return companyId ? { companyId, userId: session.user.id } : null;
}

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  successCriteria: z.string().trim().max(2000).optional().nullable(),
  ownerAgentId: z.string().trim().optional().nullable(),
  metricLabel: z.string().trim().max(80).optional().nullable(),
  targetValue: z.coerce.number().finite().optional().nullable(),
  unit: z.string().trim().max(24).optional().nullable(),
  deadline: z.string().trim().optional().nullable(),
  budgetMicros: z.coerce.number().int().nonnegative().optional().nullable(),
});
export type CreateGoalInput = z.input<typeof createSchema>;

export async function createGoal(raw: CreateGoalInput): Promise<GoalResult> {
  const c = await ctx();
  if (!c) return { ok: false, error: 'no_company' };
  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'validation' };
  const d = parsed.data;

  if (d.ownerAgentId) {
    const agent = await db.agent.findFirst({ where: { id: d.ownerAgentId, companyId: c.companyId }, select: { id: true } });
    if (!agent) return { ok: false, error: 'bad_agent' };
  }
  try {
    const goal = await db.goal.create({
      data: {
        companyId: c.companyId,
        ownerAgentId: d.ownerAgentId || null,
        title: d.title,
        description: d.description || null,
        successCriteria: d.successCriteria || null,
        metricLabel: d.metricLabel || null,
        targetValue: d.targetValue ?? null,
        unit: d.unit || null,
        deadline: d.deadline ? new Date(d.deadline) : null,
        budgetMicros: d.budgetMicros ?? null,
        createdByUserId: c.userId,
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    revalidatePath('/goals');
    return { ok: true, id: goal.id };
  } catch (err) {
    console.error('createGoal failed', err);
    return { ok: false, error: 'generic' };
  }
}

// Recompute + persist progress from the current metric + task completion, and
// auto-achieve when the criterion is met.
async function recompute(goalId: string, companyId: string): Promise<void> {
  const goal = await db.goal.findFirst({ where: { id: goalId, companyId }, select: { targetValue: true, currentValue: true, status: true } });
  if (!goal || goal.status !== 'ACTIVE') return;
  const roll = await getGoalRollup(goalId, companyId);
  const { progress, achieved } = computeProgress(goal.targetValue, goal.currentValue, roll.doneTasks, roll.totalTasks);
  await db.goal.update({
    where: { id: goalId },
    data: achieved && (roll.totalTasks > 0 || goal.targetValue != null)
      ? { status: 'ACHIEVED', progress: 100, achievedAt: new Date() }
      : { progress },
  });
}

export async function updateGoalMetric(id: string, currentValue: number): Promise<GoalResult> {
  const c = await ctx();
  if (!c) return { ok: false, error: 'no_company' };
  const res = await db.goal.updateMany({ where: { id, companyId: c.companyId }, data: { currentValue } });
  if (res.count === 0) return { ok: false, error: 'not_found' };
  await recompute(id, c.companyId);
  revalidatePath('/goals');
  return { ok: true, id };
}

export async function setGoalStatus(id: string, status: GoalStatus): Promise<GoalResult> {
  const c = await ctx();
  if (!c) return { ok: false, error: 'no_company' };
  const data: { status: GoalStatus; achievedAt?: Date | null; progress?: number } = { status };
  if (status === 'ACHIEVED') { data.achievedAt = new Date(); data.progress = 100; }
  if (status === 'ACTIVE') { data.achievedAt = null; }
  const res = await db.goal.updateMany({ where: { id, companyId: c.companyId }, data });
  if (res.count === 0) return { ok: false, error: 'not_found' };
  revalidatePath('/goals');
  return { ok: true, id };
}

export async function deleteGoal(id: string): Promise<GoalResult> {
  const c = await ctx();
  if (!c) return { ok: false, error: 'no_company' };
  const res = await db.goal.deleteMany({ where: { id, companyId: c.companyId } });
  if (res.count === 0) return { ok: false, error: 'not_found' };
  revalidatePath('/goals');
  return { ok: true, id };
}

const taskSchema = z.object({
  goalId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  agentId: z.string().trim().min(1),
});

// Decompose a goal into a task: create a task assigned to an agent, linked to the
// goal (so its completion + spend roll up).
export async function addTaskToGoal(raw: z.input<typeof taskSchema>): Promise<GoalResult> {
  const c = await ctx();
  if (!c) return { ok: false, error: 'no_company' };
  const parsed = taskSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'validation' };
  const d = parsed.data;

  const [goal, agent] = await Promise.all([
    db.goal.findFirst({ where: { id: d.goalId, companyId: c.companyId }, select: { id: true } }),
    db.agent.findFirst({ where: { id: d.agentId, companyId: c.companyId }, select: { id: true } }),
  ]);
  if (!goal) return { ok: false, error: 'not_found' };
  if (!agent) return { ok: false, error: 'bad_agent' };

  try {
    await db.task.create({
      data: {
        companyId: c.companyId,
        agentId: d.agentId,
        goalId: d.goalId,
        kind: 'AGENT_TASK',
        title: d.title,
        description: d.description || d.title,
        triggerType: 'TASK_ASSIGNMENT',
        status: 'PENDING',
      },
    });
    await recompute(d.goalId, c.companyId); // a new (not-done) task lowers % progress
    revalidatePath('/goals');
    return { ok: true, id: d.goalId };
  } catch (err) {
    console.error('addTaskToGoal failed', err);
    return { ok: false, error: 'generic' };
  }
}
