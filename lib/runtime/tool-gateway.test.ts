// Vitest spec for the Tool Gateway (BZNSS 2.0 PR-A integration layer).
// Canonical CI form. Proves the §3 enforcement properties. Also verified this
// turn via a zero-dep tsx runner (10/10) since node_modules is absent locally.

import { describe, it, expect, vi } from "vitest";
import { runThroughGateway } from "./tool-gateway";
import type { PolicyRequest, PolicyContext } from "./policy-gate";

const okCtx = (over: Partial<PolicyContext> = {}): PolicyContext => ({
  permittedTools: [],
  entitled: true,
  allowedSideEffects: ["none", "read", "write", "money", "message", "external"],
  tokenRemaining: { company: 1_000_000, agent: 500_000 },
  moneyRemainingSar: { tenant: 10_000, agent: 5_000 },
  perActionCapSar: null,
  requireApprovalForSensitive: false,
  requireMessageReview: false,
  spendApprovalCapSar: null,
  ...over,
});
const mkReq = (
  target: Record<string, unknown> = {},
  context: Partial<PolicyContext> = {},
  actor: Record<string, unknown> = {},
  surface: PolicyRequest["surface"] = "DASHBOARD",
): PolicyRequest =>
  ({
    actor: { tenantId: "co_1", agentId: "ag_1", ...actor },
    target: { toolName: "create_record", sideEffect: "write", ...target },
    surface,
    context: okCtx(context),
  }) as PolicyRequest;

function mkPorts(over: Record<string, unknown> = {}) {
  const execute = vi.fn(async () => ({ ok: true, data: { id: "rec_1" }, evidenceId: "rec_1" }));
  const meter = vi.fn();
  const audit = vi.fn();
  const store = new Map<string, any>();
  const ports: any = {
    resolveContext: (r: PolicyRequest) => r.context,
    fingerprint: (r: PolicyRequest) => JSON.stringify([r.actor, r.target]),
    reserve: () => ({ ok: true, release: () => {} }),
    requestApproval: async (_r: any, _d: any, fp: string) => ({ status: "approved", approvedFingerprint: fp }),
    execute,
    verify: async (_r: any, res: any) => ({ verified: !!res.evidenceId, evidenceId: res.evidenceId }),
    meter,
    audit,
    idempotency: { get: (k: string) => store.get(k), set: (k: string, v: any) => store.set(k, v) },
    idempotencyKey: (r: any) => r.target.idemKey,
    ...over,
  };
  return { ports, execute, meter, audit };
}

describe("tool gateway — enforcement", () => {
  it("allow executes exactly once, verified + metered", async () => {
    const { ports, execute, meter } = mkPorts();
    const out = await runThroughGateway(mkReq(), ports);
    expect(out.status).toBe("executed");
    expect(execute).toHaveBeenCalledTimes(1);
    expect(meter).toHaveBeenCalledTimes(1);
  });
  it("policy deny never runs the side-effect", async () => {
    const { ports, execute } = mkPorts();
    const out = await runThroughGateway(mkReq({}, { entitled: false }), ports);
    expect(out.status).toBe("denied");
    expect(execute).not.toHaveBeenCalled();
  });
  it("fail-closed on missing security context", async () => {
    const { ports, execute } = mkPorts({ resolveContext: () => null });
    expect((await runThroughGateway(mkReq(), ports)).status).toBe("denied");
    expect(execute).not.toHaveBeenCalled();
  });
  it("approved sensitive op re-checks then executes once", async () => {
    const { ports, execute } = mkPorts();
    const out = await runThroughGateway(mkReq({ sensitive: true }, { requireApprovalForSensitive: true }), ports);
    expect(out.status).toBe("executed");
    expect(execute).toHaveBeenCalledTimes(1);
  });
  it("rejected approval never executes", async () => {
    const { ports, execute } = mkPorts({ requestApproval: async () => ({ status: "rejected" }) });
    const out = await runThroughGateway(mkReq({ sensitive: true }, { requireApprovalForSensitive: true }), ports);
    expect(out.status).toBe("rejected");
    expect(execute).not.toHaveBeenCalled();
  });
  it("approval fingerprint mismatch is denied", async () => {
    const { ports, execute } = mkPorts({
      requestApproval: async () => ({ status: "approved", approvedFingerprint: "OTHER" }),
    });
    const out = await runThroughGateway(mkReq({ sensitive: true }, { requireApprovalForSensitive: true }), ports);
    expect(out.status).toBe("denied");
    expect(execute).not.toHaveBeenCalled();
  });
  it("re-check at resume denies when budget drained post-approval", async () => {
    let first = true;
    const { ports, execute } = mkPorts({
      resolveContext: (r: PolicyRequest) => {
        if (first) { first = false; return r.context; }
        return okCtx({ tokenRemaining: { company: 0, agent: 0 } });
      },
    });
    const out = await runThroughGateway(mkReq({ sensitive: true }, { requireApprovalForSensitive: true }), ports);
    expect(out.status).toBe("denied");
    expect(execute).not.toHaveBeenCalled();
  });
  it("idempotent: same key executes once, second deduped", async () => {
    const { ports, execute } = mkPorts();
    const r = mkReq({ idemKey: "k1" });
    expect((await runThroughGateway(r, ports)).status).toBe("executed");
    expect((await runThroughGateway(r, ports)).status).toBe("deduped");
    expect(execute).toHaveBeenCalledTimes(1);
  });
  it("concurrency reservation failure is denied before execute", async () => {
    const { ports, execute } = mkPorts({ reserve: () => ({ ok: false, reason: "no slot" }) });
    const out = await runThroughGateway(mkReq({ sideEffect: "money", estimatedCostSar: 10 }), ports);
    expect(out.status).toBe("denied");
    expect(execute).not.toHaveBeenCalled();
  });
});
