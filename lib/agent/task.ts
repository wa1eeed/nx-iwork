// Task execution engine: an agent performs a real task (not just chat).
//
// Lifecycle: PENDING/WORKING -> run the shared tool-loop with the task as the
// instruction -> DONE or FAILED, with a TaskAttempt row, a TimelineEvent, and
// agent stats updated. Invoked manually now ("run now") and by the scheduler
// later — same engine either way.

import { db } from '@/lib/db';
import { getProviderForModel } from '@/lib/ai';
import type { AiMessage } from '@/lib/ai';
import { checkTokenBudget, chargeTokens } from '@/lib/billing/tokens';
import { checkAgentBudget, chargeAgentTokens } from '@/lib/billing/agent-tokens';
import { buildSystemPrompt, resolveGuardrails } from './prompt';
import { loadAgentWithContext, runToolLoop, agentModelId, skillPromptBlock, skillToolIds } from './core';
import { getMcpToolsForCompany } from '@/lib/mcp/registry';
import { recallMemoryBlock, rememberWork } from './memory';
import { handleTaskFailure, isCancelRequested } from './durable';
import { getToolsForAgent } from './tools';
import { requirePaidBilling } from '@/lib/billing/paid-guard';
import type { MeterConfig } from '@/lib/billing/metered-complete';

export type RunTaskResult =
  | { ok: true; result: string; tokensUsed: number }
  | {
      ok: false;
      reason:
        | 'task_not_found'
        | 'no_agent'
        | 'no_key'
        | 'no_settings'
        | 'decrypt_failed'
        | 'vertex_not_configured'
        | 'billing_limit'
        | 'billing_blocked'
        | 'already_running'
        | 'retry_scheduled'
        | 'cancelled'
        | 'provider_error';
      message?: string;
    };

// Frames the task for the agent: it's executing an assigned job, and should end
// with a concise report of what it did.
function buildTaskInstruction(title: string, description: string): string {
  return [
    'لديك المهمة التالية لتنفيذها الآن. استخدم أدواتك عند الحاجة (الكتالوج، الـ CRM، إنشاء المهام).',
    `العنوان: ${title}`,
    description && description !== title ? `التفاصيل: ${description}` : '',
    'نفّذ المهمة، ثم اكتب تقريراً موجزاً بما أنجزته.',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function runAgentTask(
  taskId: string,
  companyId: string
): Promise<RunTaskResult> {
  const task = await db.task.findFirst({
    where: { id: taskId, companyId },
    select: { id: true, agentId: true, title: true, description: true, status: true, maxAttempts: true },
  });
  if (!task) return { ok: false, reason: 'task_not_found' };
  if (!task.agentId) return { ok: false, reason: 'no_agent' };

  const agent = await loadAgentWithContext(task.agentId, companyId);
  if (!agent) return { ok: false, reason: 'no_agent' };

  // A registry model pinned to this agent chooses its own vendor; otherwise the
  // company's default provider (managed Vertex / BYOK) runs the tier.
  const providerResult = await getProviderForModel(companyId, agent.aiModel);
  if (!providerResult.ok) return { ok: false, reason: providerResult.reason };

  // Mandatory financial enforcement: a PAID platform provider runs ONLY with a
  // documented price + a budget account (fail-closed otherwise — never an unmetered
  // paid call). The atomic reservation/settlement happens in the metered loop.
  const modelId = agentModelId(agent.aiModel, providerResult.provider.id);
  let meter: MeterConfig | undefined;
  if (providerResult.paid) {
    const billing = await requirePaidBilling({
      companyId,
      agentId: agent.id,
      taskId,
      providerId: providerResult.providerId ?? providerResult.provider.id,
      model: modelId ?? agent.model,
    });
    if (!billing.ok) return { ok: false, reason: 'billing_blocked', message: billing.reason };
    meter = billing.meter;
  }

  // Managed mode: refuse before spending if the token bank is empty.
  const budget = await checkTokenBudget(companyId);
  if (!budget.ok) return { ok: false, reason: budget.reason };
  const agentBudget = await checkAgentBudget(agent.id);
  if (!agentBudget.ok) return { ok: false, reason: 'billing_limit' };

  // Atomically CLAIM the task before doing any work. Two runners (the standalone
  // scheduler + the /api/cron/run endpoint, or overlapping ticks) can both reach
  // here for the same PENDING task; the conditional updateMany lets exactly one
  // win. A task already WORKING is being run by someone else → bail. Re-runnable
  // terminal states (PENDING/FAILED/BLOCKED/DONE) are still claimable so "run
  // now" and retries work; mid-approval/review/cancelled tasks are not force-run.
  const startedAt = new Date();
  const claim = await db.task.updateMany({
    where: { id: taskId, companyId, status: { in: ['PENDING', 'FAILED', 'BLOCKED', 'DONE'] } },
    data: { status: 'WORKING', startedAt, progress: 10 },
  });
  if (claim.count === 0) return { ok: false, reason: 'already_running' };

  const attemptNumber =
    (await db.taskAttempt.count({ where: { taskId } })) + 1;
  await db.taskAttempt.create({
    data: {
      taskId,
      agentId: agent.id,
      companyId,
      attemptNumber,
      status: 'RUNNING',
      startedAt,
    },
  });

  let system = buildSystemPrompt({
    agent,
    company: agent.company,
    dna: agent.company.companyDNA,
    settings: agent.company.settings,
    guardrails: resolveGuardrails(agent, agent.company), // per-agent overrides fall back to company
    audience: 'internal', // autonomous task on the business's behalf, not a customer chat
  });
  const memoryBlock = await recallMemoryBlock(
    agent.id,
    companyId,
    `${task.title}\n${task.description}`
  );
  if (memoryBlock) system += `\n\n${memoryBlock}`;
  const skillBlock = skillPromptBlock(agent.skills);
  if (skillBlock) system += `\n\n${skillBlock}`;

  const messages: AiMessage[] = [
    { role: 'user', content: buildTaskInstruction(task.title, task.description) },
  ];

  try {
    const taskPerms = agent.permissions.length
      ? Array.from(new Set([...agent.permissions, ...skillToolIds(agent.skills)]))
      : agent.permissions;
    const baseTools = getToolsForAgent({ ...agent.company, hasObjects: agent.company._count.objectTypes > 0 }, taskPerms);
    const wantsMcp = agent.permissions.length === 0 || agent.permissions.includes('use_mcp');
    const { reply, tokensUsed } = await runToolLoop({
      provider: providerResult.provider,
      system,
      messages,
      tier: agent.model,
      model: modelId,
      temperature: agent.temperature,
      maxTokens: agent.maxTokens,
      tools: wantsMcp ? [...baseTools, ...(await getMcpToolsForCompany(companyId))] : baseTools,
      ctx: { companyId, agentId: agent.id, taskId },
      surface: 'TASK' as const, // autonomous/scheduled/delegated task (REQ-POL-02b)
      meter, // set only for paid platform providers → metered path (reserve→settle)
    });

    const endedAt = new Date();

    // Cooperative cancellation: if the owner cancelled while this was running,
    // finalize as CANCELLED instead of DONE — the in-flight result is discarded so
    // a cancelled run is never recorded as completed.
    if (await isCancelRequested(taskId)) {
      await db.$transaction([
        db.task.update({ where: { id: taskId }, data: { status: 'CANCELLED', progress: 0, notes: 'أُلغيت أثناء التنفيذ.' } }),
        db.taskAttempt.updateMany({ where: { taskId, attemptNumber }, data: { status: 'CANCELLED', endedAt, tokensUsed } }),
      ]);
      await chargeTokens(companyId, tokensUsed);
      await chargeAgentTokens(agent.id, tokensUsed);
      return { ok: false, reason: 'cancelled' };
    }

    await db.$transaction([
      db.task.update({
        where: { id: taskId },
        data: {
          status: 'DONE',
          result: reply,
          progress: 100,
          completedAt: endedAt,
          tokensUsed: { increment: tokensUsed },
        },
      }),
      db.taskAttempt.updateMany({
        where: { taskId, attemptNumber },
        data: { status: 'SUCCEEDED', endedAt, tokensUsed },
      }),
      db.agent.update({
        where: { id: agent.id },
        data: {
          tasksCompleted: { increment: 1 },
          totalTokensUsed: { increment: tokensUsed },
        },
      }),
      db.timelineEvent.create({
        data: {
          companyId,
          agentId: agent.id,
          type: 'TASK_COMPLETED',
          title: `أنجز ${agent.name} مهمة: ${task.title}`,
        },
      }),
    ]);

    // Managed mode: bill the token bank (no-op in BYOK).
    const remaining = await chargeTokens(companyId, tokensUsed);
    await chargeAgentTokens(agent.id, tokensUsed);
    console.log(`[token-guard] task | tenant=${companyId} | agent=${agent.id} | used=${tokensUsed} | remaining=${remaining ?? 'BYOK'}`);

    // Learning from work: distil an EPISODIC memory of this finished task so the
    // agent recalls the experience next time (model conclusion → unverified; this
    // only writes a memory row, never changes permissions/policies/budget).
    await rememberWork({
      agentId: agent.id,
      companyId,
      title: task.title,
      outcome: reply,
      taskId,
      importance: 5,
    });

    return { ok: true, result: reply, tokensUsed };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown';
    console.error('runAgentTask failed', { taskId, companyId, err });

    // Durable retry policy: re-queue with exponential backoff while retryable and
    // attempts remain, else dead-letter (FAILED). Records the attempt outcome and
    // emits the right timeline event.
    const result = await handleTaskFailure({
      taskId,
      companyId,
      agentId: agent.id,
      taskTitle: task.title,
      attemptNumber,
      maxAttempts: task.maxAttempts,
      error: err,
    });

    return {
      ok: false,
      reason: result.outcome === 'retry' ? 'retry_scheduled' : 'provider_error',
      message,
    };
  }
}
