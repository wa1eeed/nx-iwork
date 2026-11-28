// ============================================================================
// Tool Gateway  —  BZNSS 2.0 Priority-Zero (§9/§13/§18/§19)  — PR-A integration layer
// ----------------------------------------------------------------------------
// The single enforced pipeline every agent operation passes through, on EVERY
// execution path (agent chat, public agents, scheduled tasks, Studio, conductor,
// HR agent, MCP, delegated tasks, event-driven, future goal-driven). It makes the
// deterministic Policy Gate (policy-gate.ts) IMPOSSIBLE to bypass and proves the
// security properties the owner requires (§3 of the continuation directive):
//
//   • an operation is DENIED before its side-effects run,
//   • the model cannot bypass the policy decision,
//   • the model cannot forge an approval,
//   • an approval is bound to the operation + its params + version (fingerprint),
//   • permissions AND budget are RE-CHECKED at execution / on resume,
//   • FAIL-CLOSED when required security context is missing,
//   • budget cannot be bypassed under concurrency (atomic reservation),
//   • side-effecting work is idempotent (no double effect on retry).
//
// PURE + dependency-free: every effectful concern (context resolution, approval,
// budget reservation, the tool itself, verification, metering, audit, idempotency
// store) is an INJECTED PORT. That is what makes the enforcement centrally
// testable and is the seam the real executeTool adapter will call. Wiring the real
// executeTool + Prisma-backed ports is a thin follow-up that needs the DB.
// ============================================================================

import { authorize, type PolicyDecision, type PolicyRequest, type PolicyContext } from "./policy-gate";

export interface GatewayPorts {
  /** Resolve the full security context from real data. Returning null/undefined
   *  means the security context could not be established → FAIL CLOSED. */
  resolveContext(req: PolicyRequest): PolicyContext | null | undefined;
  /** Stable fingerprint of the operation: actor + tool + args + version. An
   *  approval is bound to this; a changed operation invalidates the approval. */
  fingerprint(req: PolicyRequest): string;
  /** Atomically reserve budget/concurrency slot before executing. ok:false blocks
   *  (prevents two concurrent ops both passing a stale budget check). */
  reserve(req: PolicyRequest): { ok: true; release: (settledCost?: number) => void } | { ok: false; reason: string };
  /** Request human approval bound to the fingerprint; resolves to the outcome. */
  requestApproval(req: PolicyRequest, decision: PolicyDecision, fingerprint: string): Promise<ApprovalOutcome>;
  /** The actual side-effecting business operation (the ONLY effectful step). */
  execute(req: PolicyRequest): Promise<ToolResult>;
  /** Postcondition / read-after-write verification of the result (§18). */
  verify(req: PolicyRequest, result: ToolResult): Promise<VerificationOutcome>;
  /** Record real usage/cost (§28). */
  meter(req: PolicyRequest, result: ToolResult): void;
  /** Append to the unified audit trail (§33). */
  audit(event: GatewayAuditEvent): void;
  /** Idempotency store: returns a prior result for this key if present. */
  idempotency?: {
    get(key: string): ToolResult | undefined;
    set(key: string, result: ToolResult): void;
  };
  /** Idempotency key for this operation (required to dedupe side-effects). */
  idempotencyKey?(req: PolicyRequest): string | undefined;
}

export interface ApprovalOutcome {
  status: "approved" | "rejected" | "expired";
  /** The fingerprint the human actually approved — MUST match at execution. */
  approvedFingerprint?: string;
  approvedBy?: string;
}

export interface ToolResult {
  ok: boolean;
  data?: unknown;
  error?: string;
  /** Verifiable evidence id (record id / calendar id / artifact id …) — §18. */
  evidenceId?: string;
  costSar?: number;
}

export interface VerificationOutcome {
  verified: boolean;
  evidenceId?: string;
  reason?: string;
}

export interface GatewayAuditEvent {
  action: string;
  toolName: string;
  surface: string;
  tenantId: string | null | undefined;
  agentId: string;
  decisionCode: string;
  outcome: "executed" | "denied" | "pending_approval" | "rejected" | "failed" | "deduped";
  fingerprint?: string;
  evidenceId?: string;
  at: number;
}

export type GatewayStatus =
  | "executed"
  | "deduped"
  | "denied"
  | "pending_approval"
  | "rejected"
  | "failed";

export interface GatewayOutcome {
  status: GatewayStatus;
  decision: PolicyDecision;
  result?: ToolResult;
  verification?: VerificationOutcome;
  reason?: string;
}

const now = () => Date.now();

/**
 * Run one agent operation through the full enforced pipeline. The model's own
 * output is NEVER consulted for the authorization decision — only the resolved
 * context and the policy gate are. This is the no-bypass guarantee.
 */
export async function runThroughGateway(
  req: PolicyRequest,
  ports: GatewayPorts,
): Promise<GatewayOutcome> {
  const base = {
    toolName: req.target.toolName,
    surface: req.surface,
    tenantId: req.actor.tenantId,
    agentId: req.actor.agentId,
  };

  // (0) FAIL-CLOSED: no security context → deny, never execute.
  const ctx = ports.resolveContext(req);
  if (!ctx) {
    const decision: PolicyDecision = {
      effect: "deny",
      code: "DENY_NO_TENANT",
      reason: "security context unavailable (fail-closed)",
    };
    ports.audit({ ...base, action: "gateway.deny", decisionCode: decision.code, outcome: "denied", at: now() });
    return { status: "denied", decision, reason: decision.reason };
  }
  const authedReq: PolicyRequest = { ...req, context: ctx };
  const fp = ports.fingerprint(authedReq);

  // (1) Deterministic policy decision — the model cannot influence this.
  const decision = authorize(authedReq);

  if (decision.effect === "deny") {
    ports.audit({ ...base, action: "gateway.deny", decisionCode: decision.code, outcome: "denied", fingerprint: fp, at: now() });
    return { status: "denied", decision, reason: decision.reason };
  }

  // (2) Approval required BY POLICY (independent of whether the model asked).
  if (decision.effect === "needs_approval") {
    ports.audit({ ...base, action: "gateway.approval_requested", decisionCode: decision.code, outcome: "pending_approval", fingerprint: fp, at: now() });
    const appr = await ports.requestApproval(authedReq, decision, fp);
    if (appr.status !== "approved") {
      ports.audit({ ...base, action: "gateway.approval_" + appr.status, decisionCode: decision.code, outcome: "rejected", fingerprint: fp, at: now() });
      return { status: appr.status === "expired" ? "rejected" : "rejected", decision, reason: `approval ${appr.status}` };
    }
    // (2a) Approval must match the EXACT operation it was granted for.
    if (appr.approvedFingerprint !== fp) {
      const d: PolicyDecision = { effect: "deny", code: "DENY_NO_TENANT", reason: "approval fingerprint mismatch (operation changed after approval)" };
      ports.audit({ ...base, action: "gateway.approval_mismatch", decisionCode: d.code, outcome: "denied", fingerprint: fp, at: now() });
      return { status: "denied", decision: d, reason: d.reason };
    }
    // (2b) RE-CHECK permissions + budget at execution time (context may have changed).
    const recheckCtx = ports.resolveContext(req);
    if (!recheckCtx) {
      const d: PolicyDecision = { effect: "deny", code: "DENY_NO_TENANT", reason: "security context lost at resume (fail-closed)" };
      ports.audit({ ...base, action: "gateway.deny", decisionCode: d.code, outcome: "denied", fingerprint: fp, at: now() });
      return { status: "denied", decision: d, reason: d.reason };
    }
    const recheck = authorize({ ...req, context: recheckCtx });
    if (recheck.effect === "deny") {
      ports.audit({ ...base, action: "gateway.recheck_deny", decisionCode: recheck.code, outcome: "denied", fingerprint: fp, at: now() });
      return { status: "denied", decision: recheck, reason: recheck.reason };
    }
  }

  // (3) Idempotency — a prior identical operation's result is reused, no re-effect.
  const idemKey = ports.idempotencyKey?.(authedReq);
  if (idemKey && ports.idempotency) {
    const prior = ports.idempotency.get(idemKey);
    if (prior) {
      ports.audit({ ...base, action: "gateway.dedupe", decisionCode: "ALLOW", outcome: "deduped", fingerprint: fp, evidenceId: prior.evidenceId, at: now() });
      return { status: "deduped", decision, result: prior };
    }
  }

  // (4) Atomic budget/concurrency reservation BEFORE the side-effect.
  const reservation = ports.reserve(authedReq);
  if (!reservation.ok) {
    const d: PolicyDecision = { effect: "deny", code: "DENY_MONEY_BUDGET", reason: reservation.reason };
    ports.audit({ ...base, action: "gateway.reserve_deny", decisionCode: d.code, outcome: "denied", fingerprint: fp, at: now() });
    return { status: "denied", decision: d, reason: d.reason };
  }

  // (5) Execute the ONLY effectful step, then verify → meter → persist idem → audit.
  try {
    const result = await ports.execute(authedReq);
    const verification = await ports.verify(authedReq, result);
    reservation.release(result.costSar);
    ports.meter(authedReq, result);
    if (idemKey && ports.idempotency) ports.idempotency.set(idemKey, result);
    const outcome: GatewayStatus = result.ok && verification.verified ? "executed" : "failed";
    ports.audit({
      ...base,
      action: "gateway.execute",
      decisionCode: decision.code,
      outcome,
      fingerprint: fp,
      evidenceId: verification.evidenceId ?? result.evidenceId,
      at: now(),
    });
    return { status: outcome, decision, result, verification };
  } catch (err) {
    reservation.release(0);
    ports.audit({ ...base, action: "gateway.error", decisionCode: decision.code, outcome: "failed", fingerprint: fp, at: now() });
    return { status: "failed", decision, reason: (err as Error).message };
  }
}
