// ============================================================================
// Tool-policy adapter  —  BZNSS 2.0 REQ-POL-02b
// ----------------------------------------------------------------------------
// Binds the pure Policy Gate (lib/runtime/policy-gate.ts) to REAL server-side
// data, and is invoked at the single tool-dispatch chokepoint (core.ts, both the
// streaming and non-streaming tool loops) so EVERY agent execution path — agent
// chat, public agents, scheduled tasks, Studio, conductor, delegated tasks, MCP,
// event-driven — is subject to the same deterministic enforcement before a tool's
// side-effects run. The model cannot influence the decision: all inputs below are
// resolved from the DB (agent/company/guardrails/budget), never from tool args.
//
// Transition policy (safe, non-breaking):
//   • hard DENY (tenant/permission/entitlement/surface/token) is enforced now;
//   • NEEDS_APPROVAL (sensitive action / spend cap / message review) BLOCKS the
//     operation (fail-closed) — it does NOT silently pass through. This only
//     triggers where the company/agent guardrail is enabled (default off), so
//     existing legitimate flows on default settings are unaffected. The
//     approval-resume binding (so an owner-approved op completes on re-run) is the
//     immediate follow-up; until then sensitive ops under an ENABLED guardrail are
//     held pending that binding — the safe side.
// ============================================================================

import { db } from "@/lib/db";
import { authorize, type PolicyDecision, type PolicyRequest, type SideEffectClass, type Surface } from "@/lib/runtime/policy-gate";
import { resolveGuardrails } from "./prompt";
import { getToolsForAgent, type CompanyModules, type ToolContext } from "./tools";
import { checkTokenBudget } from "@/lib/billing/tokens";
import { checkAgentBudget } from "@/lib/billing/agent-tokens";
import { isMcpTool } from "@/lib/mcp/registry";

export type { Surface } from "@/lib/runtime/policy-gate";

// Side-effect classification of each built-in tool (the seed of the richer Tool
// Registry in §13). Unknown built-ins default to the most conservative class.
interface ToolMeta {
  sideEffect: SideEffectClass;
  sensitive?: boolean;
  customerMessage?: boolean;
}
const TOOL_META: Record<string, ToolMeta> = {
  // reads
  search_catalog: { sideEffect: "read" },
  search_faq: { sideEffect: "read" },
  check_availability: { sideEffect: "read" },
  list_open_slots: { sideEffect: "read" },
  list_bookings: { sideEffect: "read" },
  find_customer: { sideEffect: "read" },
  list_customers: { sideEffect: "read" },
  list_outputs: { sideEffect: "read" },
  list_object_types: { sideEffect: "read" },
  query_records: { sideEffect: "read" },
  // Governed web research — read-only to tenant data; SSRF + egress limits live
  // in the implementation (web-research.ts), and fetched content is untrusted.
  web_search: { sideEffect: "read" },
  web_fetch: { sideEffect: "read" },
  list_agents: { sideEffect: "read" },
  request_approval: { sideEffect: "none" },
  // writes
  create_lead: { sideEffect: "write" },
  update_lead: { sideEffect: "write" },
  create_task: { sideEffect: "write" },
  update_task_status: { sideEffect: "write" },
  create_booking: { sideEffect: "write" },
  update_booking: { sideEffect: "write" },
  create_order: { sideEffect: "write" },
  create_record: { sideEffect: "write" },
  update_record: { sideEffect: "write" },
  create_output: { sideEffect: "write" },
  save_research_report: { sideEffect: "write" },
  save_memory: { sideEffect: "write" },
  // Reading the Company Brain is a read; proposing knowledge is a non-sensitive
  // write (stored UNVERIFIED, so it changes nothing authoritative until approved).
  search_knowledge: { sideEffect: "read" },
  propose_knowledge: { sideEffect: "write" },
  delegate_to_agent: { sideEffect: "write" },
  // Escalation creates a task/approval for a manager/owner — a non-sensitive write.
  escalate_to_manager: { sideEffect: "write" },
  // Drafting a Job Proposal is NOT sensitive — it has no real side effect; the
  // owner's explicit approval on /hire is the actual gate before any hire.
  propose_hire: { sideEffect: "write" },
  // sensitive / privileged (approval-gated when the guardrail is enabled)
  set_booking_staff: { sideEffect: "write", sensitive: true },
  create_agent: { sideEffect: "write", sensitive: true },
  configure_agent: { sideEffect: "write", sensitive: true },
};

function toolMeta(name: string): ToolMeta {
  if (isMcpTool(name)) return { sideEffect: "external" };
  return TOOL_META[name] ?? { sideEffect: "write", sensitive: true }; // unknown → conservative
}

// Public accessor — the single authority for a tool's side-effect + sensitivity
// classification. The Tool Registry reads this (it does not re-declare it), so
// there is one source of truth for policy classification.
export type { ToolMeta };
export function classifyTool(name: string): ToolMeta {
  return toolMeta(name);
}

// Which side-effect classes a surface may perform at all (a coarse backstop on
// top of the existing name-based allow-lists like PUBLIC_ALLOWLIST).
function allowedSideEffects(surface: Surface | undefined): SideEffectClass[] {
  switch (surface) {
    case "PUBLIC_WIDGET":
      return ["none", "read", "write", "message"]; // never money/external on the public widget
    case "DASHBOARD":
    case "TASK":
    case "STUDIO":
    case "DELEGATION":
    case "MCP":
      return ["none", "read", "write", "money", "message", "external"];
    default:
      return ["none", "read"]; // unknown surface → fail-closed for writes
  }
}

/** Resolve the full policy context from trusted server-side sources. Returns null
 *  when the (agent, tenant) cannot be established → the caller fails closed. */
async function resolvePolicyRequest(
  name: string,
  ctx: ToolContext,
  surface: Surface | undefined,
): Promise<PolicyRequest | null> {
  const agent = await db.agent.findFirst({
    where: { id: ctx.agentId, companyId: ctx.companyId },
    select: {
      permissions: true,
      status: true,
      requireApprovalForSensitive: true,
      requireMessageReview: true,
      spendApprovalCapSar: true,
      company: {
        select: {
          hasEcommerce: true,
          hasServices: true,
          hasBookings: true,
          requireApprovalForSensitive: true,
          requireMessageReview: true,
          spendApprovalCapEnabled: true,
          spendApprovalCapSar: true,
          _count: { select: { objectTypes: true } },
        },
      },
    },
  });
  if (!agent || !agent.company) return null; // fail-closed: no trusted context

  const c = agent.company;
  const modules: CompanyModules = {
    hasEcommerce: c.hasEcommerce,
    hasServices: c.hasServices,
    hasBookings: c.hasBookings,
    hasObjects: c._count.objectTypes > 0,
  };

  // The permitted set = the tools actually offered to this agent (module ∩
  // allow-list, companions, privileged-if-named). MCP tools are offered via the
  // registry, so admit them when the agent holds use_mcp (or the legacy all).
  const offered = new Set(getToolsForAgent(modules, agent.permissions).map((t) => t.name));
  if (isMcpTool(name) && (agent.permissions.length === 0 || agent.permissions.includes("use_mcp"))) {
    offered.add(name);
  }

  const guardrails = resolveGuardrails(
    {
      requireApprovalForSensitive: agent.requireApprovalForSensitive,
      requireMessageReview: agent.requireMessageReview,
      spendApprovalCapSar: agent.spendApprovalCapSar,
    },
    {
      requireApprovalForSensitive: c.requireApprovalForSensitive,
      requireMessageReview: c.requireMessageReview,
      spendApprovalCapEnabled: c.spendApprovalCapEnabled,
      spendApprovalCapSar: c.spendApprovalCapSar,
    },
  );

  // Budget signals (managed mode). estimatedTokens 0 here — per-model token spend
  // is metered at the run level; this only blocks when the bank is already empty.
  const [companyBudget, agentBudget] = await Promise.all([
    checkTokenBudget(ctx.companyId),
    checkAgentBudget(ctx.agentId),
  ]);

  const meta = toolMeta(name);
  return {
    actor: {
      tenantId: ctx.companyId,
      agentId: ctx.agentId,
      revoked: agent.status === "ARCHIVED",
      expiresAt: null,
    },
    target: {
      toolName: name,
      sideEffect: meta.sideEffect,
      sensitive: meta.sensitive,
      customerMessage: meta.customerMessage,
      estimatedTokens: 0,
    },
    surface: surface ?? ("TASK" as Surface),
    context: {
      permittedTools: Array.from(offered),
      entitled: true, // offered ⇒ entitled (module+plan gating folded into `offered`)
      allowedSideEffects: allowedSideEffects(surface),
      tokenRemaining: { company: companyBudget.ok ? 1 : 0, agent: agentBudget.ok ? 1 : 0 },
      perActionCapSar: null,
      requireApprovalForSensitive: guardrails.requireApprovalForSensitive,
      requireMessageReview: guardrails.requireMessageReview,
      spendApprovalCapSar: guardrails.spendApprovalCapEnabled ? guardrails.spendApprovalCapSar : null,
    },
  };
}

/** The decision for one tool call. Called at the dispatch chokepoint BEFORE the
 *  tool runs. Fail-closed on unresolved context. */
export async function guardToolExecution(
  name: string,
  _args: Record<string, unknown>,
  ctx: ToolContext,
  surface: Surface | undefined,
): Promise<PolicyDecision> {
  const req = await resolvePolicyRequest(name, ctx, surface);
  if (!req) {
    return { effect: "deny", code: "DENY_NO_TENANT", reason: "security context unavailable (fail-closed)" };
  }
  return authorize(req);
}

/** The tool-result string returned to the model when the gate blocks a call —
 *  the side-effect does NOT run. Shaped like other tool failures. */
export function policyBlockResult(decision: PolicyDecision): string {
  const msg =
    decision.effect === "needs_approval"
      ? "هذا الإجراء يتطلب موافقة المالك ولم يُنفَّذ. استخدم request_approval إذا كان مناسبًا."
      : `العملية مرفوضة بموجب السياسة: ${decision.reason}`;
  return JSON.stringify({ ok: false, error: msg, policy: decision.code, effect: decision.effect });
}
