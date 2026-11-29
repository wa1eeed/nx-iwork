// Durable execution policy for autonomous tasks (Master Vision §10–11), built on
// the existing Postgres task infra — no external queue/Redis.
//
//   • Atomic claiming + fencing already live in task.ts (conditional updateMany).
//   • THIS module adds: error classification, retry-with-exponential-backoff,
//     dead-letter handling, and cooperative cancellation.
//   • Recovery of tasks interrupted by a crash/restart lives in
//     scheduler.ts `runReapStuckTasks`, which reuses this policy.
//
// Side effects remain idempotent through lib/runtime/idempotency.ts, so a retry
// never double-creates a record/charge. Step-level checkpointing (resume mid-task)
// is deferred (see docs/DURABLE_EXECUTION.md) — recovery is at the attempt boundary.

import { db } from '@/lib/db';

export type TaskErrorType = 'API_LIMIT' | 'PERMISSION' | 'VALIDATION' | 'TIMEOUT' | 'PROVIDER_ERROR' | 'OTHER';

// Terminal errors never retry — retrying can't fix a permission/validation fault.
const TERMINAL: TaskErrorType[] = ['PERMISSION', 'VALIDATION'];

export function classifyError(err: unknown): { errorType: TaskErrorType; retryable: boolean } {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  let errorType: TaskErrorType = 'PROVIDER_ERROR';
  if (/permission|forbidden|unauthor|not allowed/.test(msg)) errorType = 'PERMISSION';
  else if (/valid|schema|parse|required|malformed/.test(msg)) errorType = 'VALIDATION';
  else if (/rate.?limit|quota|\b429\b|overload/.test(msg)) errorType = 'API_LIMIT';
  else if (/timeout|timed out|abort|etimedout|econnreset/.test(msg)) errorType = 'TIMEOUT';
  return { errorType, retryable: !TERMINAL.includes(errorType) };
}

// Exponential backoff: 30s, 2m, 8m, … capped at 30m. `attempt` is 1-based.
export function backoffMs(attempt: number): number {
  const base = 30_000;
  return Math.min(30 * 60_000, base * Math.pow(4, Math.max(0, attempt - 1)));
}

export interface FailureInput {
  taskId: string;
  companyId: string;
  agentId: string;
  taskTitle: string;
  attemptNumber: number;
  maxAttempts: number;
  error: unknown;
}

export interface FailureOutcome {
  outcome: 'retry' | 'dead_letter';
  errorType: TaskErrorType;
  nextAttemptAt?: Date;
}

// Apply the retry policy to an execution failure. Records the attempt outcome,
// then either re-queues with backoff (retryable + attempts remain) or dead-letters
// the task (terminal error or attempts exhausted). dueAt is the backoff gate that
// runDueTasks already honours, so the next attempt fires only after the delay.
export async function handleTaskFailure(input: FailureInput): Promise<FailureOutcome> {
  const message = (input.error instanceof Error ? input.error.message : String(input.error)).slice(0, 500);
  const { errorType, retryable } = classifyError(input.error);
  const willRetry = retryable && input.attemptNumber < input.maxAttempts;
  const endedAt = new Date();

  await db.taskAttempt.updateMany({
    where: { taskId: input.taskId, attemptNumber: input.attemptNumber },
    data: { status: 'FAILED', endedAt, errorReason: message, errorType, retryable },
  });

  if (willRetry) {
    const delay = backoffMs(input.attemptNumber);
    const nextAttemptAt = new Date(endedAt.getTime() + delay);
    await db.task.update({
      where: { id: input.taskId },
      data: { status: 'PENDING', progress: 0, startedAt: null, dueAt: nextAttemptAt, lastError: message },
    });
    await db.timelineEvent
      .create({
        data: {
          companyId: input.companyId,
          agentId: input.agentId,
          type: 'SYSTEM_ALERT',
          title: `إعادة محاولة مهمة بعد فشل مؤقت: ${input.taskTitle}`,
          description: `المحاولة ${input.attemptNumber}/${input.maxAttempts} (${errorType}) — سيُعاد التنفيذ بعد ~${Math.round(delay / 1000)}ث. السبب: ${message}`,
        },
      })
      .catch(() => {});
    return { outcome: 'retry', errorType, nextAttemptAt };
  }

  // Dead-letter: terminal error, or out of attempts.
  await db.$transaction([
    db.task.update({ where: { id: input.taskId }, data: { status: 'FAILED', notes: message, lastError: message } }),
    db.agent.update({ where: { id: input.agentId }, data: { tasksFailed: { increment: 1 } } }),
    db.timelineEvent.create({
      data: {
        companyId: input.companyId,
        agentId: input.agentId,
        type: 'TASK_FAILED',
        title: `فشلت مهمة ${input.taskTitle}`,
        description: `${retryable ? `بعد ${input.attemptNumber} محاولة/محاولات` : `خطأ غير قابل للإعادة (${errorType})`}: ${message}`,
      },
    }),
  ]);
  return { outcome: 'dead_letter', errorType };
}

export type CancelState = 'cancelled' | 'cancel_requested' | 'already_terminal' | 'not_found';

// Cooperative cancellation. A non-running task is cancelled immediately; a WORKING
// task gets cancelRequested=true and the runner finalizes it CANCELLED before
// committing its result — so a half-done run is never recorded as DONE.
export async function cancelTask(taskId: string, companyId: string): Promise<CancelState> {
  const task = await db.task.findFirst({ where: { id: taskId, companyId }, select: { status: true } });
  if (!task) return 'not_found';
  if (task.status === 'DONE' || task.status === 'FAILED' || task.status === 'CANCELLED') return 'already_terminal';
  if (task.status === 'WORKING') {
    await db.task.update({ where: { id: taskId }, data: { cancelRequested: true } });
    return 'cancel_requested';
  }
  await db.task.update({
    where: { id: taskId },
    data: { status: 'CANCELLED', cancelRequested: true, notes: 'أُلغيت بطلب المالك.' },
  });
  return 'cancelled';
}

// The runner calls this right before committing a result, so an in-flight task the
// owner cancelled is finalized as CANCELLED instead of DONE.
export async function isCancelRequested(taskId: string): Promise<boolean> {
  const t = await db.task.findUnique({ where: { id: taskId }, select: { cancelRequested: true } });
  return t?.cancelRequested ?? false;
}
