// The CUSTOM runtime — a faithful, compressed reproduction of the repo's
// lib/agent/core.ts runToolLoop, re-expressed against the AgentRuntime port.
//
// It demonstrates that BZNSS's real loop already satisfies the port, and it
// adds the two deterministic gates the study flags as missing today:
//   - BudgetGuard.check()  BEFORE the first provider call      (enforced)
//   - PolicyGate.authorize() BEFORE each side-effecting tool    (enforced)
// plus an in-loop retry that mirrors lib/ai/retry.ts withAiRetry (recovery).

import type {
  AgentRunInput,
  AgentRunResult,
  AgentRuntime,
  AiMessage,
  ProviderResolver,
  ToolRegistry,
  MemoryStore,
  UsageMeter,
  BudgetGuard,
  PolicyGate,
  ApprovalGate,
  ActivitySink,
} from "./ports";
import { TransientProviderError } from "./mock-providers";

const MAX_TOOL_ROUNDS = 5;

async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!(err instanceof TransientProviderError)) throw err;
      // full-jitter backoff analog (no real sleep in the mock)
    }
  }
  throw lastErr;
}

export class CustomAgentRuntime implements AgentRuntime {
  readonly kind = "custom";

  async run(
    input: AgentRunInput,
    deps: {
      providers: ProviderResolver;
      tools: ToolRegistry;
      memory: MemoryStore;
      meter: UsageMeter;
      budget: BudgetGuard;
      policy: PolicyGate;
      approvals: ApprovalGate;
      activity: ActivitySink;
    },
  ): Promise<AgentRunResult> {
    const { agent } = input;
    const ctx = { companyId: agent.companyId, agentId: agent.id };

    // (10) budget / tenant preflight — before any spend.
    const budget = deps.budget.check(ctx);
    if (!budget.ok) return { ok: false, reason: budget.reason };

    const provider = deps.providers.resolve({
      companyId: agent.companyId,
      agentId: agent.id,
      providerId: agent.providerId,
    });

    // (8) memory recall injected into the system prompt.
    const recalled = await deps.memory.recall(ctx, input.userMessage);
    const system =
      recalled.length > 0
        ? `${agent.system}\n\n## ذاكرة ذات صلة\n${recalled.map((m) => `- ${m}`).join("\n")}`
        : agent.system;

    const tools = deps.tools.toolsFor(ctx, agent.permissions);
    const messages: AiMessage[] = [{ role: "user", content: input.userMessage }];

    deps.activity.emit({
      actorType: "AGENT",
      actorId: agent.id,
      action: "run.start",
      summary: `agent ${agent.id} on ${provider.id}`,
      companyId: agent.companyId,
      at: Date.now(),
    });

    let reply = "";
    let structured: unknown;
    let rounds = 0;

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      rounds = round + 1;
      // (2/3) provider call, (12) recovery via retry on transient errors.
      const completion = await withRetry(() =>
        provider.complete({
          system,
          messages,
          model: agent.model,
          temperature: agent.temperature,
          maxTokens: agent.maxTokens,
          tools,
          responseSchema: input.responseSchema,
        }),
      );

      // (9) usage metering — the real token numbers the provider reported.
      await deps.meter.charge(ctx, completion.usage);

      if (!completion.needsTools || completion.toolCalls.length === 0) {
        reply = completion.text.trim();
        structured = completion.structured;
        break;
      }

      messages.push({
        role: "assistant",
        content: completion.text,
        toolCalls: completion.toolCalls,
      });

      for (const call of completion.toolCalls) {
        const tool = tools.find((t) => t.name === call.name);
        // (10) hard permission gate: the model can only call a handed tool.
        if (!tool) {
          messages.push({
            role: "tool",
            toolCallId: call.id,
            name: call.name,
            content: JSON.stringify({ ok: false, error: "tool_not_granted" }),
          });
          continue;
        }

        // (10) deterministic policy gate BEFORE a side-effecting tool runs.
        const decision = deps.policy.authorize(ctx, tool, call.args);
        if (decision.effect === "deny") {
          deps.activity.emit({
            actorType: "SYSTEM",
            action: "policy.deny",
            summary: `${call.name}: ${decision.reason}`,
            companyId: agent.companyId,
            toolName: call.name,
            decision: "deny",
            at: Date.now(),
          });
          messages.push({
            role: "tool",
            toolCallId: call.id,
            name: call.name,
            content: JSON.stringify({ ok: false, error: `denied: ${decision.reason}` }),
          });
          continue;
        }
        if (decision.effect === "needs_approval") {
          const { approvalId } = await deps.approvals.request(ctx, decision.reason);
          deps.activity.emit({
            actorType: "SYSTEM",
            action: "approval.request",
            summary: `${call.name}: ${decision.reason}`,
            companyId: agent.companyId,
            toolName: call.name,
            decision: "needs_approval",
            at: Date.now(),
          });
          if (!deps.approvals.isApproved(approvalId)) {
            messages.push({
              role: "tool",
              toolCallId: call.id,
              name: call.name,
              content: JSON.stringify({ ok: false, error: "awaiting_approval" }),
            });
            continue;
          }
        }

        // (4/5) execute the business tool through the single chokepoint.
        const result = await deps.tools.execute(call.name, call.args, ctx);
        deps.activity.emit({
          actorType: "AGENT",
          actorId: agent.id,
          action: "tool.exec",
          summary: `${call.name} -> ${result.slice(0, 60)}`,
          companyId: agent.companyId,
          toolName: call.name,
          at: Date.now(),
        });
        messages.push({ role: "tool", toolCallId: call.id, name: call.name, content: result });
      }
    }

    // (7) store the execution result + (8) persist a memory.
    await deps.memory.save(ctx, `أكمل الوكيل مهمة: ${input.userMessage}`, 5);
    deps.activity.emit({
      actorType: "AGENT",
      actorId: agent.id,
      action: "run.done",
      summary: reply.slice(0, 80),
      companyId: agent.companyId,
      at: Date.now(),
    });

    const usage = deps.meter.total();
    return {
      ok: true,
      reply,
      structured,
      tokensUsed: usage.inputTokens + usage.outputTokens,
      rounds,
    };
  }
}
