// ============================================================================
// The AgentRuntime PORT + the BZNSS-owned ports it depends on.
//
// This is the heart of the ADR recommendation: a *minimal* interface that any
// runtime implementation (the existing custom loop, Mastra, OpenAI Agents SDK,
// Claude Agent SDK, ...) can satisfy — while BZNSS keeps ownership of tools,
// memory, metering, budget, policy, approvals and the activity log by INJECTING
// them as ports. No framework becomes the source of truth; it only drives the
// think→act loop.
//
// Mirrors the real seams in the repo:
//   - ProviderResolver  <- lib/ai/index.ts getProviderForCompany / per-agent pin
//   - LlmProvider       <- lib/ai/types.ts  AiProvider (complete/completeStream)
//   - ToolRegistry      <- lib/agent/tools.ts getToolsForAgent + executeTool
//   - MemoryStore       <- lib/agent/memory.ts recall/save (pgvector)
//   - UsageMeter        <- lib/billing/tokens.ts + agent-tokens.ts (charge)
//   - BudgetGuard       <- lib/billing/* checkTokenBudget / checkAgentBudget
//   - PolicyGate        <- getToolsForAgent gate + (NEW) deterministic spend/approval
//   - ApprovalGate      <- Approval model + request_approval + resolveApproval
//   - ActivitySink      <- TimelineEvent / ActivityEvent
// ============================================================================

// ---- Provider layer (identical in spirit to lib/ai/types.ts) ---------------

export type AiRole = "user" | "assistant";

export interface AiToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type AiMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: AiToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export interface AiTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  /** Optional JSON-Schema for a structured final answer (gap #1 in the study). */
  outputSchema?: Record<string, unknown>;
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AiCompletion {
  text: string;
  toolCalls: AiToolCall[];
  needsTools: boolean;
  usage: AiUsage;
  model: string;
  /** Present only when the request carried a structured-output schema. */
  structured?: unknown;
}

export interface AiCompletionRequest {
  system: string;
  messages: AiMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  tools?: AiTool[];
  /** When set, the provider must return a JSON object matching this schema. */
  responseSchema?: Record<string, unknown>;
}

/** The existing `AiProvider` seam. Frameworks plug in here, not above here. */
export interface LlmProvider {
  readonly id: string;
  complete(req: AiCompletionRequest): Promise<AiCompletion>;
}

export interface ProviderResolver {
  /** Resolve the provider for a (tenant, agent) — mirrors getProviderForModel. */
  resolve(ctx: { companyId: string; agentId: string; providerId: string }): LlmProvider;
}

// ---- BZNSS-owned ports (NEVER surrendered to a framework) -------------------

export interface ToolContext {
  companyId: string;
  agentId: string;
}

export interface ToolRegistry {
  /** The allow-listed tools this agent may call (getToolsForAgent gate). */
  toolsFor(ctx: ToolContext, permissions: string[]): AiTool[];
  /** Single dispatch chokepoint (executeTool). Returns a short JSON string. */
  execute(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<string>;
}

export interface MemoryStore {
  recall(ctx: ToolContext, query: string): Promise<string[]>;
  save(ctx: ToolContext, summary: string, importance: number): Promise<void>;
}

export interface UsageMeter {
  charge(ctx: ToolContext, usage: AiUsage): Promise<void>;
  total(): AiUsage;
}

export interface BudgetGuard {
  /** Throw / return !ok before a spend (checkTokenBudget + checkAgentBudget). */
  check(ctx: ToolContext): { ok: true } | { ok: false; reason: string };
}

export type PolicyDecision =
  | { effect: "allow" }
  | { effect: "deny"; reason: string }
  | { effect: "needs_approval"; reason: string };

export interface PolicyGate {
  /** Deterministic pre-execution check — the enforcement the study flags as
   *  currently prompt-only. Runs BEFORE a side-effecting tool executes. */
  authorize(
    ctx: ToolContext,
    tool: AiTool,
    args: Record<string, unknown>,
  ): PolicyDecision;
}

export interface ApprovalGate {
  request(ctx: ToolContext, decision: string): Promise<{ approvalId: string }>;
  /** For the PoC: a synchronous resolver stands in for the human + follow-up task. */
  isApproved(approvalId: string): boolean;
}

export type ActorType = "HUMAN" | "AGENT" | "SYSTEM";

export interface ActivityEvent {
  actorType: ActorType;
  actorId?: string;
  action: string;
  summary: string;
  companyId?: string;
  toolName?: string;
  decision?: string;
  at: number;
}

export interface ActivitySink {
  emit(e: ActivityEvent): void;
  all(): ActivityEvent[];
}

// ---- The runtime port itself ------------------------------------------------

export interface AgentRecord {
  id: string;
  companyId: string;
  providerId: string;
  model?: string;
  system: string;
  permissions: string[];
  temperature: number;
  maxTokens: number;
}

export interface AgentRunInput {
  agent: AgentRecord;
  userMessage: string;
  /** When present, the runtime must coerce the final answer to this schema. */
  responseSchema?: Record<string, unknown>;
}

export type AgentRunResult =
  | {
      ok: true;
      reply: string;
      structured?: unknown;
      tokensUsed: number;
      rounds: number;
    }
  | { ok: false; reason: string };

/**
 * The single seam a framework must satisfy. Everything a framework would want
 * to "own" (tools, memory, metering, policy, approvals, activity) is passed in
 * as a port, so swapping the runtime never moves the source of truth.
 */
export interface AgentRuntime {
  readonly kind: string; // "custom" | "mastra" | "openai-agents" | "claude-agent-sdk"
  run(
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
  ): Promise<AgentRunResult>;
}
