// ============================================================================
// Deterministic Policy Gate  —  BZNSS 2.0 Priority-Zero PR-A (§19, §5.A)
// ----------------------------------------------------------------------------
// A pure, deterministic authorization decision that runs BEFORE any tool or
// sensitive operation executes, on EVERY execution path (dashboard chat, public
// agents, Studio, scheduled tasks, MCP, delegation). It is the enforced boundary
// that replaces today's prompt-only spend/approval guardrails.
//
// DESIGN PRINCIPLES (from the Master Vision):
//   - The LLM can NEVER override the gate's result. The gate is called by the
//     runtime, not by the model; a model "asking" for approval is irrelevant to
//     whether approval is REQUIRED.
//   - Sensitive / over-budget operations require approval BY POLICY, regardless
//     of whether the model requested it.
//   - This module is PURE (no DB, no I/O): the caller resolves the facts
//     (permissions, entitlements, budgets) via its own ports and passes them in.
//     That keeps the gate unit-testable in isolation and impossible to bypass by
//     forgetting a data source — the Tool Gateway is the single caller.
//
// This file is intentionally dependency-free so it is verifiable without the DB.
// Wiring it into executeTool is a separate, later PR (seams before features).
// ============================================================================

/** Stable reason codes — logged to the audit trail; never localized in logic. */
export type PolicyCode =
  | "ALLOW"
  | "DENY_NO_TENANT"
  | "DENY_TOOL_NOT_PERMITTED"
  | "DENY_CAPABILITY_NOT_GRANTED"
  | "DENY_ENTITLEMENT"
  | "DENY_SURFACE_FORBIDDEN"
  | "DENY_TOKEN_BUDGET"
  | "DENY_MONEY_BUDGET"
  | "DENY_PER_ACTION_CAP"
  | "DENY_REVOKED_OR_EXPIRED"
  | "NEEDS_APPROVAL_SENSITIVE"
  | "NEEDS_APPROVAL_SPEND_CAP"
  | "NEEDS_APPROVAL_MESSAGE_REVIEW";

export type PolicyEffect = "allow" | "deny" | "needs_approval";

export interface PolicyDecision {
  effect: PolicyEffect;
  code: PolicyCode;
  /** Human-readable, for audit + owner UI. Not used for control flow. */
  reason: string;
  /** For needs_approval: what kind of approval, to bind the Approval record. */
  approvalKind?: "SENSITIVE" | "SPEND_CAP" | "MESSAGE_REVIEW";
}

/** Classifies a tool's real-world effect, used for surface + approval rules. */
export type SideEffectClass =
  | "none" // pure read, no persistence
  | "read" // reads tenant data
  | "write" // creates/updates business records
  | "money" // moves money / discounts / refunds / spend
  | "message" // sends an outbound message to a customer/external party
  | "external"; // calls an external/MCP side-effecting tool

export type Surface = "DASHBOARD" | "PUBLIC_WIDGET" | "TASK" | "STUDIO" | "MCP" | "DELEGATION";

export type AutonomyLevel = "L0" | "L1" | "L2" | "L3" | "L4";

export interface PolicyActor {
  tenantId: string | null | undefined;
  agentId: string;
  /** Lifecycle guards. */
  revoked?: boolean;
  expiresAt?: number | null; // epoch ms
  autonomy?: AutonomyLevel;
}

export interface PolicyTarget {
  toolName: string;
  sideEffect: SideEffectClass;
  /** Estimated cost of running this operation (conservative). */
  estimatedTokens?: number;
  estimatedCostSar?: number;
  /** A sensitive/irreversible action per the tool registry. */
  sensitive?: boolean;
  /** True when this operation sends a customer-facing message. */
  customerMessage?: boolean;
}

export interface PolicyContext {
  now?: number; // injectable clock for tests; defaults to Date.now()
  /** Agent's tool allow-list (empty = legacy "all module tools"). */
  permittedTools: string[];
  /** Capabilities the tool requires that the agent must hold (optional). */
  grantedCapabilities?: string[];
  requiredCapability?: string;
  /** Plan entitlement check: is this tool/module allowed by the tenant's plan? */
  entitled: boolean;
  /** Which side-effect classes this surface may perform at all. */
  allowedSideEffects: SideEffectClass[];
  /** Budgets — remaining amounts, resolved by the caller. */
  tokenRemaining: { company: number; agent: number };
  moneyRemainingSar?: { tenant: number; agent?: number };
  perActionCapSar?: number | null;
  /** Approval policy (company ∪ per-agent overrides), resolved by the caller. */
  requireApprovalForSensitive: boolean;
  requireMessageReview: boolean;
  /** Spend at/above this needs approval (null/undefined = disabled). */
  spendApprovalCapSar?: number | null;
}

export interface PolicyRequest {
  actor: PolicyActor;
  target: PolicyTarget;
  surface: Surface;
  context: PolicyContext;
}

function deny(code: PolicyCode, reason: string): PolicyDecision {
  return { effect: "deny", code, reason };
}
function needsApproval(
  code: PolicyCode,
  reason: string,
  approvalKind: NonNullable<PolicyDecision["approvalKind"]>,
): PolicyDecision {
  return { effect: "needs_approval", code, reason, approvalKind };
}
const ALLOW: PolicyDecision = { effect: "allow", code: "ALLOW", reason: "permitted" };

/**
 * The single authorization decision. Evaluation order is significant: hard
 * DENY checks run before NEEDS_APPROVAL, so a forbidden action is never merely
 * "pending approval". Returns the FIRST blocking outcome, else ALLOW.
 */
export function authorize(req: PolicyRequest): PolicyDecision {
  const { actor, target, surface, context: c } = req;
  const now = c.now ?? Date.now();

  // 1) Tenant access — no tenant context => hard deny (defense against a path
  //    that forgot to resolve the tenant; the gate must never run tenant-less).
  if (!actor.tenantId) return deny("DENY_NO_TENANT", "missing tenant context");

  // 1b) Lifecycle — revoked or expired agents cannot act.
  if (actor.revoked) return deny("DENY_REVOKED_OR_EXPIRED", "agent revoked");
  if (actor.expiresAt != null && now >= actor.expiresAt)
    return deny("DENY_REVOKED_OR_EXPIRED", "agent expired");

  // 2) Agent permissions — the hard allow-list gate (empty = legacy all-tools).
  const permitted =
    c.permittedTools.length === 0 || c.permittedTools.includes(target.toolName);
  if (!permitted)
    return deny("DENY_TOOL_NOT_PERMITTED", `tool ${target.toolName} not in allow-list`);

  // 2b) Capability requirement (when the tool declares one).
  if (c.requiredCapability) {
    const held = (c.grantedCapabilities ?? []).includes(c.requiredCapability);
    if (!held)
      return deny("DENY_CAPABILITY_NOT_GRANTED", `capability ${c.requiredCapability} not granted`);
  }

  // 3) Entitlements — the tenant's plan must allow this tool/module.
  if (!c.entitled)
    return deny("DENY_ENTITLEMENT", `plan does not include ${target.toolName}`);

  // 4) Surface capability — e.g. the public widget may not perform money/message/
  //    write side-effects even if the agent technically holds the tool.
  if (!c.allowedSideEffects.includes(target.sideEffect))
    return deny(
      "DENY_SURFACE_FORBIDDEN",
      `surface ${surface} forbids side-effect ${target.sideEffect}`,
    );

  // 5) Token budget — conservative pre-check (company bank AND agent ceiling).
  const estTokens = target.estimatedTokens ?? 0;
  if (c.tokenRemaining.company <= 0 || c.tokenRemaining.company < estTokens)
    return deny("DENY_TOKEN_BUDGET", "company token bank exhausted");
  if (c.tokenRemaining.agent <= 0 || c.tokenRemaining.agent < estTokens)
    return deny("DENY_TOKEN_BUDGET", "agent token ceiling reached");

  // 6) Monetary budget — hard caps for money-moving operations.
  if (target.sideEffect === "money") {
    const cost = target.estimatedCostSar ?? 0;
    const money = c.moneyRemainingSar;
    if (money && cost > money.tenant)
      return deny("DENY_MONEY_BUDGET", "tenant monetary budget exceeded");
    if (money && money.agent != null && cost > money.agent)
      return deny("DENY_MONEY_BUDGET", "agent monetary budget exceeded");
    if (c.perActionCapSar != null && cost > c.perActionCapSar)
      return deny("DENY_PER_ACTION_CAP", `spend ${cost} exceeds per-action cap ${c.perActionCapSar}`);
  }

  // 7) Approval requirements — BY POLICY, independent of what the model asked.
  //    (a) spend at/above the approval cap.
  if (
    target.sideEffect === "money" &&
    c.spendApprovalCapSar != null &&
    (target.estimatedCostSar ?? 0) >= c.spendApprovalCapSar
  ) {
    return needsApproval(
      "NEEDS_APPROVAL_SPEND_CAP",
      `spend ${target.estimatedCostSar} ≥ approval cap ${c.spendApprovalCapSar}`,
      "SPEND_CAP",
    );
  }
  //    (b) sensitive/irreversible action under the sensitive-approval policy.
  if (target.sensitive && c.requireApprovalForSensitive) {
    return needsApproval(
      "NEEDS_APPROVAL_SENSITIVE",
      `sensitive action ${target.toolName} requires approval`,
      "SENSITIVE",
    );
  }
  //    (c) customer-facing message under message-review policy.
  if (target.customerMessage && c.requireMessageReview) {
    return needsApproval(
      "NEEDS_APPROVAL_MESSAGE_REVIEW",
      "customer-facing message requires review",
      "MESSAGE_REVIEW",
    );
  }

  return ALLOW;
}

/** Convenience: true only for a clean allow (for terse call sites). */
export function isAllowed(d: PolicyDecision): boolean {
  return d.effect === "allow";
}
