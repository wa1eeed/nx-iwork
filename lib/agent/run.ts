// Agent chat turn. Loads the agent's working-memory history, runs the shared
// tool-loop, and persists the human message + final reply. The "how an agent
// thinks" logic lives in lib/agent/core.ts (shared with task execution).

import { db } from '@/lib/db';
import { getProviderForModel } from '@/lib/ai';
import type { AiMessage } from '@/lib/ai';
import { checkTokenBudget, chargeTokens } from '@/lib/billing/tokens';
import { checkAgentBudget, chargeAgentTokens } from '@/lib/billing/agent-tokens';
import { buildSystemPrompt, resolveGuardrails } from './prompt';
import { loadAgentWithContext, runToolLoop, runToolLoopStream, agentModelId, skillPromptBlock, skillToolIds } from './core';
import { getMcpToolsForCompany } from '@/lib/mcp/registry';
import { recallMemoryBlock } from './memory';
import { recallKnowledgeContext } from '@/lib/knowledge/context';
import { getToolsForAgent } from './tools';
import { requirePaidBilling } from '@/lib/billing/paid-guard';
import type { MeterConfig } from '@/lib/billing/metered-complete';

// How many recent messages form the agent's "working memory". Kept small to
// bound token cost; older context will come from episodic/semantic memory.
const WORKING_MEMORY_LIMIT = 20;

export interface ChatTiming {
  firstTokenMs: number;
  totalMs: number;
  preflightMs: number;
  model: string;
  tools: number;
  toolsOffered: number;
}

export type RunAgentResult =
  | { ok: true; reply: string; tokensUsed: number; meta?: ChatTiming }
  | {
      ok: false;
      reason:
        | 'agent_not_found'
        | 'no_key'
        | 'no_settings'
        | 'decrypt_failed'
        | 'vertex_not_configured'
        | 'billing_limit'
        | 'billing_blocked'
        | 'provider_error';
      message?: string;
    };

export interface RunAgentChatInput {
  agentId: string;
  companyId: string;
  /** The new message from the human. */
  userMessage: string;
  /** Author of the message (business owner/member), if any. */
  userId?: string;
}

export async function runAgentChat(
  input: RunAgentChatInput,
  opts?: { onDelta?: (delta: string) => void }
): Promise<RunAgentResult> {
  const { agentId, companyId, userMessage, userId } = input;
  const t0 = Date.now(); // diagnostic timing (see the [chat-timing] log below)

  const agent = await loadAgentWithContext(agentId, companyId);
  if (!agent) return { ok: false, reason: 'agent_not_found' };

  // Everything else the turn needs is independent → run it in ONE parallel round
  // instead of ~5 serial round-trips to the remote DB + the memory embedding call.
  // That serial pre-flight was a big chunk of the "slow to reply" latency.
  const [providerResult, budget, agentBudget, history, memoryBlock, knowledge] = await Promise.all([
    // A registry model pinned to this agent chooses its own vendor; otherwise the
    // company's default provider (managed Vertex / BYOK) runs the tier.
    getProviderForModel(companyId, agent.aiModel),
    checkTokenBudget(companyId),
    checkAgentBudget(agentId),
    // Working memory: last N messages for this agent, oldest-first for the model.
    db.chatMessage.findMany({
      where: { agentId, companyId },
      orderBy: { createdAt: 'desc' },
      take: WORKING_MEMORY_LIMIT,
      select: { role: true, content: true },
    }),
    // Relevant long-term memories for this turn (empty when none/disabled).
    recallMemoryBlock(agentId, companyId, userMessage),
    // Relevant Company Brain knowledge for this turn (scoped to the agent's
    // department; empty when the company has no knowledge or nothing matches).
    recallKnowledgeContext({
      companyId,
      departmentId: agent.departmentId,
      agentId,
      query: userMessage,
      audience: 'internal',
    }),
  ]);
  if (!providerResult.ok) return { ok: false, reason: providerResult.reason };
  if (!budget.ok) return { ok: false, reason: budget.reason };
  if (!agentBudget.ok) return { ok: false, reason: 'billing_limit' };

  // Mandatory financial enforcement for a PAID platform provider (fail-closed).
  let meter: MeterConfig | undefined;
  if (providerResult.paid) {
    const paidModel = agentModelId(agent.aiModel, providerResult.provider.id) ?? agent.model;
    const billing = await requirePaidBilling({
      companyId,
      agentId,
      providerId: providerResult.providerId ?? providerResult.provider.id,
      model: paidModel,
    });
    if (!billing.ok) return { ok: false, reason: 'billing_blocked', message: billing.reason };
    meter = billing.meter;
  }

  const messages: AiMessage[] = history
    .reverse()
    .filter((m) => m.role === 'USER' || m.role === 'AGENT')
    .map((m) =>
      m.role === 'AGENT'
        ? { role: 'assistant', content: m.content }
        : { role: 'user', content: m.content }
    );
  messages.push({ role: 'user', content: userMessage });

  let system = buildSystemPrompt({
    agent,
    company: agent.company,
    dna: agent.company.companyDNA,
    settings: agent.company.settings,
    guardrails: resolveGuardrails(agent, agent.company), // per-agent overrides fall back to company
    audience: 'internal', // dashboard chat: the owner is talking, not a customer
  });

  // Inject relevant long-term memories for this turn (recalled in the batch above).
  if (memoryBlock) system += `\n\n${memoryBlock}`;

  // Inject the relevant Company Brain knowledge (scoped, source-referenced).
  if (knowledge.block) system += `\n\n${knowledge.block}`;

  // Inject the instructions from any skills attached to this agent.
  const skillBlock = skillPromptBlock(agent.skills);
  if (skillBlock) system += `\n\n${skillBlock}`;

  // Dashboard chat: the interlocutor is the OWNER/admin, so the agent should be
  // able to READ the whole operation and run schedule ops to answer business
  // questions and act on instructions — even if its customer-facing scope is
  // narrower. These are the internal-only tools we never expose on the public
  // widget (list_bookings/set_booking_staff carry PII / are owner actions).
  // Module gates in getToolsForAgent still apply; empty perms already mean "all".
  let perms = agent.permissions;
  if (perms.length > 0) {
    const internal = ['find_customer', 'list_customers', 'search_catalog', 'search_faq', 'search_knowledge', 'propose_knowledge', 'create_task', 'update_task_status', 'save_memory', 'create_output', 'list_outputs', 'delegate_to_agent', 'escalate_to_manager'];
    if (agent.company.hasBookings) {
      internal.push('list_bookings', 'list_open_slots', 'check_availability', 'create_booking', 'update_booking', 'set_booking_staff');
    }
    // Skills also expand a scoped agent's allow-list with the tools they grant.
    perms = Array.from(new Set([...perms, ...internal, ...skillToolIds(agent.skills)]));
  }

  let reply: string;
  let tokensUsed: number;
  // Diagnostics, hoisted so the timing line prints on BOTH success and error.
  const modelId = agentModelId(agent.aiModel, providerResult.provider.id) ?? agent.model;
  let firstTokenAt = 0;
  let toolCount = 0;
  let toolsOffered = 0;
  let preflightMs = Date.now() - t0;
  const logTiming = (status: string) =>
    console.log(
      `[chat-timing] agent=${agentId} status=${status} model=${providerResult.provider.id}/${modelId} ` +
        `preflight=${preflightMs}ms toolsOffered=${toolsOffered} tools=${toolCount} ` +
        `firstToken=${firstTokenAt ? firstTokenAt - t0 : -1}ms total=${Date.now() - t0}ms`
    );
  try {
    const baseTools = getToolsForAgent({ ...agent.company, hasObjects: agent.company._count.objectTypes > 0 }, perms);
    // Agents with MCP access (empty allow-list = all tools, or an explicit
    // `use_mcp` grant) also receive the company's registered third-party MCP tools.
    const wantsMcp = agent.permissions.length === 0 || agent.permissions.includes('use_mcp');
    const tools = wantsMcp ? [...baseTools, ...(await getMcpToolsForCompany(companyId))] : baseTools;
    toolsOffered = tools.length;
    preflightMs = Date.now() - t0;
    console.log(`[chat] agent=${agentId} calling ${providerResult.provider.id}/${modelId} (preflight=${preflightMs}ms toolsOffered=${toolsOffered})`);

    const loopArgs = {
      provider: providerResult.provider,
      system,
      messages,
      tier: agent.model,
      model: agentModelId(agent.aiModel, providerResult.provider.id),
      temperature: agent.temperature,
      maxTokens: agent.maxTokens,
      tools,
      thinkingBudget: 0, // interactive dashboard chat → no thinking, snappy first token
      ctx: { companyId, agentId },
      surface: 'DASHBOARD' as const, // owner dashboard chat (REQ-POL-02b)
      meter, // set only for paid platform providers → metered path
      onToolResult: () => {
        toolCount += 1;
      },
    };
    const onDelta = opts?.onDelta;
    const timedDelta = onDelta
      ? (d: string) => {
          if (!firstTokenAt) firstTokenAt = Date.now();
          onDelta(d);
        }
      : undefined;
    // Streaming is not metered yet, so a PAID provider is forced through the
    // non-streaming metered loop (owner: temporarily block unmetered streaming).
    ({ reply, tokensUsed } = timedDelta && !meter
      ? await runToolLoopStream(loopArgs, timedDelta)
      : await runToolLoop(loopArgs));
    logTiming('ok');
  } catch (err) {
    logTiming('error');
    console.error('Agent provider error', { agentId, companyId, err });
    return {
      ok: false,
      reason: 'provider_error',
      message: err instanceof Error ? err.message : 'unknown',
    };
  }

  // Persist the turn (only the human message + final reply land in working
  // memory; intermediate tool chatter stays out of history) and update stats.
  await db.$transaction([
    db.chatMessage.create({
      data: { companyId, agentId, role: 'USER', content: userMessage, userId },
    }),
    db.chatMessage.create({
      data: {
        companyId,
        agentId,
        role: 'AGENT',
        content: reply,
        tokensUsed,
        model: providerResult.provider.id,
      },
    }),
    db.agent.update({
      where: { id: agentId },
      data: { totalTokensUsed: { increment: tokensUsed } },
    }),
  ]);

  // Managed mode: bill the token bank for this turn (no-op in BYOK).
  const remaining = await chargeTokens(companyId, tokensUsed);
  await chargeAgentTokens(agentId, tokensUsed);
  console.log(`[token-guard] dashboard-chat | tenant=${companyId} | used=${tokensUsed} | remaining=${remaining ?? 'BYOK'}`);

  return {
    ok: true,
    reply,
    tokensUsed,
    meta: {
      firstTokenMs: firstTokenAt ? firstTokenAt - t0 : -1,
      totalMs: Date.now() - t0,
      preflightMs,
      model: `${providerResult.provider.id}/${modelId}`,
      tools: toolCount,
      toolsOffered,
    },
  };
}
