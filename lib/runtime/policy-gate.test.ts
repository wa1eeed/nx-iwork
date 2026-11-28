// Vitest spec for the Deterministic Policy Gate (BZNSS 2.0 PR-A).
// Canonical CI form. Run with `npm test` once deps are installed in the branch.
// (This turn it was also verified via a zero-dep tsx runner — see the PR report.)

import { describe, it, expect } from "vitest";
import {
  authorize,
  type PolicyRequest,
  type PolicyContext,
  type SideEffectClass,
} from "./policy-gate";

// A permissive baseline context; each test overrides only what it exercises.
function ctx(over: Partial<PolicyContext> = {}): PolicyContext {
  return {
    now: 1_000_000,
    permittedTools: [], // legacy "all tools"
    entitled: true,
    allowedSideEffects: ["none", "read", "write", "money", "message", "external"],
    tokenRemaining: { company: 1_000_000, agent: 500_000 },
    moneyRemainingSar: { tenant: 10_000, agent: 5_000 },
    perActionCapSar: null,
    requireApprovalForSensitive: false,
    requireMessageReview: false,
    spendApprovalCapSar: null,
    ...over,
  };
}

function req(
  target: Partial<PolicyRequest["target"]> = {},
  context: Partial<PolicyContext> = {},
  actor: Partial<PolicyRequest["actor"]> = {},
  surface: PolicyRequest["surface"] = "DASHBOARD",
): PolicyRequest {
  return {
    actor: { tenantId: "co_1", agentId: "ag_1", ...actor },
    target: { toolName: "create_record", sideEffect: "write" as SideEffectClass, ...target },
    surface,
    context: ctx(context),
  };
}

describe("policy gate — hard denies", () => {
  it("allows a permitted, entitled, in-budget write", () => {
    expect(authorize(req()).effect).toBe("allow");
  });
  it("denies when tenant context is missing", () => {
    const d = authorize(req({}, {}, { tenantId: null }));
    expect(d.effect).toBe("deny");
    expect(d.code).toBe("DENY_NO_TENANT");
  });
  it("denies a revoked agent", () => {
    expect(authorize(req({}, {}, { revoked: true })).code).toBe("DENY_REVOKED_OR_EXPIRED");
  });
  it("denies an expired agent", () => {
    expect(authorize(req({}, { now: 2_000 }, { expiresAt: 1_000 })).code).toBe(
      "DENY_REVOKED_OR_EXPIRED",
    );
  });
  it("denies a tool not in a non-empty allow-list", () => {
    const d = authorize(req({ toolName: "refund_order" }, { permittedTools: ["create_record"] }));
    expect(d.code).toBe("DENY_TOOL_NOT_PERMITTED");
  });
  it("denies a missing required capability", () => {
    const d = authorize(req({}, { requiredCapability: "use_mcp", grantedCapabilities: [] }));
    expect(d.code).toBe("DENY_CAPABILITY_NOT_GRANTED");
  });
  it("denies when the plan does not entitle the tool", () => {
    expect(authorize(req({}, { entitled: false })).code).toBe("DENY_ENTITLEMENT");
  });
  it("denies a write on the public widget surface", () => {
    const d = authorize(
      req({ sideEffect: "write" }, { allowedSideEffects: ["none", "read"] }, {}, "PUBLIC_WIDGET"),
    );
    expect(d.code).toBe("DENY_SURFACE_FORBIDDEN");
  });
  it("denies when the company token bank is exhausted", () => {
    expect(authorize(req({}, { tokenRemaining: { company: 0, agent: 500 } })).code).toBe(
      "DENY_TOKEN_BUDGET",
    );
  });
  it("denies when the agent token ceiling is reached", () => {
    expect(authorize(req({}, { tokenRemaining: { company: 500, agent: 0 } })).code).toBe(
      "DENY_TOKEN_BUDGET",
    );
  });
  it("denies money over tenant budget", () => {
    const d = authorize(
      req({ sideEffect: "money", estimatedCostSar: 20_000 }, { moneyRemainingSar: { tenant: 100 } }),
    );
    expect(d.code).toBe("DENY_MONEY_BUDGET");
  });
  it("denies money over per-action cap", () => {
    const d = authorize(
      req({ sideEffect: "money", estimatedCostSar: 900 }, { perActionCapSar: 500 }),
    );
    expect(d.code).toBe("DENY_PER_ACTION_CAP");
  });
});

describe("policy gate — approvals are policy-driven, not model-driven", () => {
  it("requires approval for spend at/above the cap", () => {
    const d = authorize(
      req({ sideEffect: "money", estimatedCostSar: 500 }, { spendApprovalCapSar: 500 }),
    );
    expect(d.effect).toBe("needs_approval");
    expect(d.approvalKind).toBe("SPEND_CAP");
  });
  it("requires approval for a sensitive action under policy", () => {
    const d = authorize(req({ sensitive: true }, { requireApprovalForSensitive: true }));
    expect(d.effect).toBe("needs_approval");
    expect(d.approvalKind).toBe("SENSITIVE");
  });
  it("requires review for a customer message under policy", () => {
    const d = authorize(
      req({ sideEffect: "message", customerMessage: true }, { requireMessageReview: true }),
    );
    expect(d.approvalKind).toBe("MESSAGE_REVIEW");
  });
  it("does NOT require approval for a sensitive action when policy is off", () => {
    expect(authorize(req({ sensitive: true }, { requireApprovalForSensitive: false })).effect).toBe(
      "allow",
    );
  });
  it("hard deny takes precedence over needs_approval", () => {
    // Over per-action cap AND above approval cap => must DENY, not pend.
    const d = authorize(
      req(
        { sideEffect: "money", estimatedCostSar: 900 },
        { perActionCapSar: 500, spendApprovalCapSar: 100 },
      ),
    );
    expect(d.effect).toBe("deny");
    expect(d.code).toBe("DENY_PER_ACTION_CAP");
  });
});
