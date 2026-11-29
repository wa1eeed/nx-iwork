// Multi-agent collaboration primitives (Master Vision §16/§17): safe task
// delegation and escalation up the supervisor hierarchy. Built on the existing
// DB delegation mechanism (delegate_to_agent creates a task for a colleague) — no
// workflow-graph framework "just because". The guards here enforce the two §16
// safety rules: prevent CIRCULAR delegation and unbounded chains.

import { db } from '@/lib/db';

export const MAX_DELEGATION_DEPTH = 5;

export interface DelegationGuard {
  allowed: boolean;
  reason?: 'cycle' | 'too_deep';
  chain: string[]; // the chain to stamp on the new task (prior chain + self)
}

// `chain` is the delegation lineage carried on the current task (the agents who
// delegated to reach here, oldest-first). `selfId` is the agent delegating now,
// `targetId` the colleague it wants to hand to. A target already in the lineage
// (self included) would form a cycle; a lineage at the depth cap is refused.
export function checkDelegation(chain: string[], selfId: string, targetId: string): DelegationGuard {
  const lineage = [...chain, selfId];
  if (targetId === selfId || chain.includes(targetId)) {
    return { allowed: false, reason: 'cycle', chain: lineage };
  }
  if (lineage.length >= MAX_DELEGATION_DEPTH) {
    return { allowed: false, reason: 'too_deep', chain: lineage };
  }
  return { allowed: true, chain: lineage };
}

// Read the delegation lineage carried on a task (empty for a non-delegated or
// chat-originated turn).
export async function getDelegationChain(taskId: string | undefined): Promise<string[]> {
  if (!taskId) return [];
  const task = await db.task.findUnique({ where: { id: taskId }, select: { triggerSource: true } });
  const src = task?.triggerSource as { delegationChain?: unknown } | null;
  const chain = src?.delegationChain;
  return Array.isArray(chain) ? chain.filter((x): x is string => typeof x === 'string') : [];
}

export type EscalationOutcome =
  | { ok: true; target: 'manager'; managerName: string; taskId: string }
  | { ok: true; target: 'owner'; approvalId: string }
  | { ok: false; reason: 'self_only' };

// Escalate the current work up the chain: to the agent's supervisor
// (Agent.parentId) as a task, or — when it has no manager — to the owner as an
// approval. Always tied to the escalating agent's current task (not free chatter,
// per §17). Never escalates to self.
export async function escalateToManager(params: {
  companyId: string;
  agentId: string;
  taskId?: string;
  reason: string;
  context?: string;
}): Promise<EscalationOutcome> {
  const { companyId, agentId, taskId } = params;
  const reason = params.reason.trim().slice(0, 500);

  const me = await db.agent.findFirst({
    where: { id: agentId, companyId },
    select: { name: true, parentId: true },
  });
  const manager = me?.parentId
    ? await db.agent.findFirst({
        where: { id: me.parentId, companyId, status: { notIn: ['ARCHIVED', 'PAUSED'] } },
        select: { id: true, name: true },
      })
    : null;

  if (manager) {
    if (manager.id === agentId) return { ok: false, reason: 'self_only' };
    const task = await db.task.create({
      data: {
        companyId,
        agentId: manager.id,
        kind: 'AGENT_TASK',
        title: `تصعيد من ${me?.name ?? 'زميل'}: ${reason.slice(0, 160)}`,
        description: `صعّد إليك ${me?.name ?? 'أحد موظفيك'} الأمر التالي:\n${reason}${params.context ? `\n\nسياق: ${params.context}` : ''}`,
        triggerType: 'AGENT_TOOL',
        triggerSource: { escalatedByAgentId: agentId, fromTaskId: taskId ?? null },
        priority: 'HIGH',
      },
      select: { id: true },
    });
    await db.timelineEvent
      .create({ data: { companyId, agentId, type: 'AGENT_HANDOFF', title: `تصعيد إلى ${manager.name}`, description: reason.slice(0, 140) } })
      .catch(() => {});
    return { ok: true, target: 'manager', managerName: manager.name, taskId: task.id };
  }

  // No manager → escalate to the owner as an approval (a decision that needs them).
  const approval = await db.approval.create({
    data: {
      companyId,
      agentId,
      decision: `تصعيد من ${me?.name ?? 'موظف'}: ${reason}`,
      context: params.context ?? null,
      options: ['acknowledge', 'resolve'],
      status: 'PENDING',
    },
    select: { id: true },
  });
  await db.timelineEvent
    .create({ data: { companyId, agentId, type: 'DECISION_NEEDED', title: 'تصعيد إلى صاحب العمل', description: reason.slice(0, 140) } })
    .catch(() => {});
  return { ok: true, target: 'owner', approvalId: approval.id };
}
