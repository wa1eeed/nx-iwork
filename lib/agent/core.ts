// Shared agent-loop core, used by both chat (lib/agent/run.ts) and task
// execution (lib/agent/task.ts). Keeping the loading + tool-loop here means the
// "how an agent thinks" logic lives in one place; callers only differ in how
// they source the prompt and persist the outcome.

import { db } from '@/lib/db';
import type { AiMessage, AiProvider, AiTool, AiCompletion } from '@/lib/ai';
import { meteredComplete, type MeterConfig } from '@/lib/billing/metered-complete';
import { executeTool, type ToolContext } from './tools';
import { guardToolExecution, policyBlockResult, type Surface } from './tool-policy';
import { verifyToolExecution } from './tool-verification';
import { emitAgentActivity } from './activity';
import { runIdempotent, prismaIdemStore, fingerprintOperation, idemOutcomeToContent } from '@/lib/runtime/idempotency';

// Safety cap on tool round-trips per turn — a confused model can't loop forever.
export const MAX_TOOL_ROUNDS = 5;

// Side-effecting write tools get DB-backed idempotency (REQ-POL-02b/PR-C): a
// retried / resumed / concurrent duplicate replays the stored result instead of
// re-running the side-effect. The fingerprint (tool + canonical args) is derived
// server-side, so the model cannot bypass dedup.
const IDEMPOTENT_TOOLS = new Set([
  'create_lead', 'create_task', 'create_record', 'create_agent',
  'create_booking', 'create_order', 'create_output',
  'update_lead', 'update_booking', 'update_record', 'update_task_status',
]);

// One allowed tool's execution. For writes it is wrapped in runIdempotent, whose
// ATOMIC CLAIM happens BEFORE executeTool (the side-effect) — a duplicate never
// executes — then evidence-based verify. The SINGLE place a business tool runs.
async function executeVerified(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<string> {
  const runVerified = async () => {
    const v = await verifyToolExecution(name, await executeTool(name, args, ctx), ctx);
    // Observability: log the employee's WRITE to the Activity hub with its
    // verification state + evidence id (fail-safe; reads are skipped inside).
    await emitAgentActivity({ ctx, tool: name, state: v.state, evidenceId: v.evidenceId });
    return v.content;
  };
  if (!IDEMPOTENT_TOOLS.has(name)) return runVerified();
  const outcome = await runIdempotent(
    prismaIdemStore(db),
    { companyId: ctx.companyId, operation: name, fingerprint: fingerprintOperation(name, args) },
    runVerified,
  );
  return idemOutcomeToContent(outcome);
}

// Pulls the agent plus the company context the system prompt needs. findFirst
// with companyId enforces tenant isolation.
export function loadAgentWithContext(agentId: string, companyId: string) {
  return db.agent.findFirst({
    where: { id: agentId, companyId },
    include: {
      company: {
        select: {
          name: true,
          nameEn: true,
          brandVoice: true,
          industry: true,
          hasEcommerce: true,
          hasServices: true,
          hasBookings: true,
          // Guardrails — injected into the agent's system prompt so governance
          // (approval-required, spend cap, message review) is actually enforced.
          requireApprovalForSensitive: true,
          requireMessageReview: true,
          spendApprovalCapEnabled: true,
          spendApprovalCapSar: true,
          companyDNA: {
            select: { aboutUs: true, policies: true, tone: true, targetAudience: true },
          },
          settings: { select: { primaryLanguage: true, timezone: true } },
          // Drives the Business Objects tool gate: agents only get the generic
          // record tools when the owner has actually defined a data type.
          _count: { select: { objectTypes: true } },
        },
      },
      // The concrete model the owner picked (registry). Null → tier fallback.
      aiModel: { select: { modelId: true, provider: true, enabled: true } },
      // Attached skills: their instructions are injected into the system prompt
      // and their tools are granted to the agent.
      skills: { select: { skill: { select: { name: true, promptTemplate: true, tools: true, procedures: true, expectedOutput: true, validationRules: true } } } },
    },
  });
}

// A structured skill compiled into a "how to do the work" block (Skills Engine,
// Master Vision §13): instructions + ordered procedures + expected output +
// validation rules — not just a prompt line. Knowledge the skill relies on is
// injected separately by the Context Engine; the skill's tools are granted via
// skillToolIds. Empty when the agent has no usable skills.
interface SkillShape {
  name: string;
  promptTemplate: string | null;
  procedures?: unknown; // Json: [{ title, detail }]
  expectedOutput?: string | null;
  validationRules?: string | null;
}

export function skillPromptBlock(skills: { skill: SkillShape }[]): string {
  const blocks = skills
    .map(({ skill: s }) => {
      const parts: string[] = [];
      if (s.promptTemplate?.trim()) parts.push(s.promptTemplate.trim());
      const steps = Array.isArray(s.procedures) ? (s.procedures as { title?: string; detail?: string }[]) : [];
      if (steps.length > 0) {
        const lines = steps
          .map((p, i) => {
            const title = (p?.title ?? '').toString().trim();
            const detail = (p?.detail ?? '').toString().trim();
            if (!title && !detail) return '';
            return `${i + 1}. ${title}${detail ? ` — ${detail}` : ''}`;
          })
          .filter(Boolean);
        if (lines.length) parts.push(`الخطوات (اتبعها بالترتيب):\n${lines.join('\n')}`);
      }
      if (s.expectedOutput?.trim()) parts.push(`المخرج المتوقّع:\n${s.expectedOutput.trim()}`);
      if (s.validationRules?.trim()) parts.push(`قواعد التحقّق (تأكّد منها قبل إنهاء العمل):\n${s.validationRules.trim()}`);
      if (parts.length === 0) return '';
      return `### مهارة: ${s.name}\n${parts.join('\n')}`;
    })
    .filter(Boolean);
  if (blocks.length === 0) return '';
  return `## مهاراتك (طبّق المناسب منها للمهمة — اتبع خطواتها، التزم مخرجها المتوقّع، وتحقّق من قواعدها قبل الإنهاء):\n${blocks.join('\n\n')}`;
}

// The union of tool ids granted by an agent's attached skills.
export function skillToolIds(skills: { skill: { tools: string[] } }[]): string[] {
  return Array.from(new Set(skills.flatMap((s) => s.skill.tools ?? [])));
}

// Resolve the concrete model id to send the provider: the agent's registry model
// when it's enabled AND belongs to the active provider, otherwise undefined so
// the provider maps the capability tier to its own default id (backward compat).
export function agentModelId(
  aiModel: { modelId: string; provider: string; enabled: boolean } | null | undefined,
  activeProvider: string,
): string | undefined {
  return aiModel && aiModel.enabled && aiModel.provider === activeProvider ? aiModel.modelId : undefined;
}

export interface ToolLoopArgs {
  provider: AiProvider;
  system: string;
  messages: AiMessage[]; // mutated in place with tool turns
  tier: 'HAIKU' | 'SONNET' | 'OPUS';
  /** Concrete registry model id; falls back to the tier map when undefined. */
  model?: string;
  temperature: number;
  maxTokens: number;
  /** The tools to offer — already filtered to the company's enabled modules. */
  tools: AiTool[];
  ctx: ToolContext;
  /** Execution surface — drives the central Policy Gate (REQ-POL-02b). Each
   *  caller sets it (dashboard/public/task/studio); undefined fails closed for
   *  writes. The model never supplies this. */
  surface?: Surface;
  /** When set, every model call goes through the metered path: a conservative
   *  budget RESERVATION is taken BEFORE the (paid) provider call and settled with
   *  the actual usage→cost after (PR-FIN-02). Unset = unmetered (managed token
   *  bank path / tests), unchanged. Only the non-streaming loop is metered. */
  meter?: MeterConfig;
  /** Gemini 2.5 thinking budget (0 = off, for snappy interactive chat). */
  thinkingBudget?: number;
  /** Optional trace hook: called after each tool runs (used by the sandbox). */
  onToolResult?: (t: { name: string; args: Record<string, unknown>; result: string }) => void;
  /**
   * Stream ONLY the final answer's text, never the model's inter-round narration
   * (the "let me check availability…" preambles it emits before/between tool
   * calls). On the customer widget those leak internal mechanics; suppressing
   * them at the stream layer guarantees a clean single reply regardless of how
   * chatty the model is. The persisted reply is already the final round only, so
   * this just makes the streamed text match it. Dashboard/owner chat leaves it
   * off (unchanged token-by-token streaming).
   */
  streamFinalOnly?: boolean;
}

export interface ToolLoopResult {
  reply: string;
  tokensUsed: number;
}

// Runs the provider in a tool-use loop until it produces a final answer (or the
// round cap is hit). Throws on provider error; callers map that to their own
// failure shape.
export async function runToolLoop(args: ToolLoopArgs): Promise<ToolLoopResult> {
  const { provider, system, messages, tier, model, temperature, maxTokens, tools, ctx, thinkingBudget, onToolResult, surface, meter } = args;
  let reply = '';
  let tokensUsed = 0;

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const request = { system, messages, tier, model, temperature, maxTokens, tools, thinkingBudget };
    let completion: AiCompletion;
    if (meter) {
      // Budget reservation happens BEFORE the paid call; a distinct per-round key
      // keeps each model call's charge independent while staying idempotent.
      const m = await meteredComplete(provider, request, {
        ...meter,
        ctx: { ...meter.ctx, idempotencyKey: `${meter.ctx.idempotencyKey ?? 'run'}:${round}` },
      });
      if (!m.ok) {
        reply =
          m.reason === 'over_budget'
            ? 'توقّف التنفيذ: تم بلوغ حدّ الميزانية المعتمد.'
            : m.reason === 'no_price'
              ? 'توقّف التنفيذ: لا يوجد تسعير مُوثّق لهذا النموذج.'
              : 'تعذّر إكمال الطلب (خطأ المزوّد).';
        break;
      }
      completion = m.completion;
    } else {
      completion = await provider.complete(request);
    }
    tokensUsed += completion.usage.inputTokens + completion.usage.outputTokens;

    if (!completion.needsTools || completion.toolCalls.length === 0) {
      reply = completion.text.trim();
      break;
    }

    messages.push({
      role: 'assistant',
      content: completion.text,
      toolCalls: completion.toolCalls,
    });
    for (const call of completion.toolCalls) {
      // Unified path: Policy Gate → idempotency atomic-claim → execute (side-effect)
      // → verify → settle. The claim precedes any side-effect; the model cannot bypass it.
      const decision = await guardToolExecution(call.name, call.args, ctx, surface);
      const result =
        decision.effect === 'allow'
          ? await executeVerified(call.name, call.args, ctx)
          : policyBlockResult(decision);
      onToolResult?.({ name: call.name, args: call.args, result });
      messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: result });
    }

    if (round === MAX_TOOL_ROUNDS) {
      reply =
        completion.text.trim() ||
        'تعذّر إكمال الطلب بالكامل الآن. حوّلني لزميل بشري إن احتجت.';
    }
  }

  return { reply, tokensUsed };
}

// Streaming variant: identical tool loop, but the final answer's text is emitted
// to `onDelta` token-by-token as the provider generates it. Falls back to the
// non-streaming loop for providers without completeStream.
export async function runToolLoopStream(
  args: ToolLoopArgs,
  onDelta: (delta: string) => void
): Promise<ToolLoopResult> {
  const { provider, system, messages, tier, model, temperature, maxTokens, tools, ctx, thinkingBudget, streamFinalOnly, surface } = args;
  if (!provider.completeStream) {
    const r = await runToolLoop(args);
    onDelta(r.reply);
    return r;
  }

  let reply = '';
  let tokensUsed = 0;

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const gen = provider.completeStream({ system, messages, tier, model, temperature, maxTokens, tools, thinkingBudget });
    let roundText = '';
    let next = await gen.next();
    while (!next.done) {
      roundText += next.value;
      // In streamFinalOnly mode a round's text is buffered, not streamed, until we
      // know it's the final one — so inter-round tool-call narration never reaches
      // the client. Otherwise stream token-by-token as it generates.
      if (!streamFinalOnly) onDelta(next.value);
      next = await gen.next();
    }
    const completion = next.value;
    tokensUsed += completion.usage.inputTokens + completion.usage.outputTokens;

    if (!completion.needsTools || completion.toolCalls.length === 0) {
      reply = (completion.text || roundText).trim();
      // Final answer of a suppressed stream: emit it once, now that it's known
      // to be the customer-facing reply (no tool calls followed).
      if (streamFinalOnly && reply) onDelta(reply);
      break;
    }

    messages.push({
      role: 'assistant',
      content: completion.text,
      toolCalls: completion.toolCalls,
    });
    for (const call of completion.toolCalls) {
      // Unified path: Policy Gate → idempotency atomic-claim → execute → verify → settle.
      const decision = await guardToolExecution(call.name, call.args, ctx, surface);
      const result =
        decision.effect === 'allow'
          ? await executeVerified(call.name, call.args, ctx)
          : policyBlockResult(decision);
      messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: result });
    }

    if (round === MAX_TOOL_ROUNDS) {
      reply =
        (completion.text || roundText).trim() ||
        'تعذّر إكمال الطلب بالكامل الآن. حوّلني لزميل بشري إن احتجت.';
      if (streamFinalOnly && reply) onDelta(reply);
    }
  }

  return { reply, tokensUsed };
}
