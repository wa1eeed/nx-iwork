// In-memory implementations of the BZNSS-owned ports. These stand in for the
// real lib/* modules (Prisma tools, pgvector memory, token bank, guardrails,
// approvals, activity log) so the scenario runs with no DB and no network.

import type {
  ActivityEvent,
  ActivitySink,
  AiTool,
  AiUsage,
  ApprovalGate,
  BudgetGuard,
  LlmProvider,
  MemoryStore,
  PolicyGate,
  PolicyDecision,
  ProviderResolver,
  ToolContext,
  ToolRegistry,
  UsageMeter,
} from "./ports";

// ---- Business service + tools (mirrors lib/objects + lib/agent/tools) ------

interface Record_ {
  id: string;
  companyId: string;
  type: string;
  values: Record<string, unknown>;
}

export class InMemoryBusiness {
  private rows: Record_[] = [];
  private seq = 0;

  create(companyId: string, type: string, values: Record<string, unknown>): Record_ {
    const row = { id: `rec_${++this.seq}`, companyId, type, values };
    this.rows.push(row);
    return row;
  }

  query(companyId: string, type: string, q: string): Record_[] {
    // companyId filter == tenant isolation; q is a naive title scan.
    return this.rows.filter(
      (r) =>
        r.companyId === companyId &&
        r.type === type &&
        JSON.stringify(r.values).includes(q),
    );
  }

  count(companyId: string): number {
    return this.rows.filter((r) => r.companyId === companyId).length;
  }
}

const CATALOG: AiTool[] = [
  {
    name: "create_record",
    description: "Create a business record (lead/patient/...).",
    parameters: {
      type: "object",
      properties: { type: { type: "string" }, values: { type: "string" } },
      required: ["type", "values"],
    },
  },
  {
    name: "query_records",
    description: "Search a record type (verification).",
    parameters: {
      type: "object",
      properties: { type: { type: "string" }, query: { type: "string" } },
      required: ["type"],
    },
  },
  {
    name: "refund_order",
    description: "Refund money to a customer (sensitive, spend).",
    parameters: {
      type: "object",
      properties: { orderId: { type: "string" }, amountSar: { type: "number" } },
      required: ["orderId", "amountSar"],
    },
  },
];

export class FakeToolRegistry implements ToolRegistry {
  constructor(private biz: InMemoryBusiness) {}

  toolsFor(_ctx: ToolContext, permissions: string[]): AiTool[] {
    // getToolsForAgent gate: empty = all; otherwise intersect the allow-list.
    if (permissions.length === 0) return CATALOG;
    return CATALOG.filter((t) => permissions.includes(t.name));
  }

  async execute(
    name: string,
    args: Record<string, unknown>,
    ctx: ToolContext,
  ): Promise<string> {
    if (name === "create_record") {
      const values = JSON.parse(String(args.values ?? "{}"));
      const row = this.biz.create(ctx.companyId, String(args.type), values);
      return JSON.stringify({ ok: true, data: { id: row.id } });
    }
    if (name === "query_records") {
      const hits = this.biz.query(ctx.companyId, String(args.type), String(args.query ?? ""));
      return JSON.stringify({ ok: true, data: { count: hits.length, ids: hits.map((h) => h.id) } });
    }
    if (name === "refund_order") {
      return JSON.stringify({ ok: true, data: { refunded: args.amountSar } });
    }
    return JSON.stringify({ ok: false, error: "unknown_tool" });
  }
}

// ---- Memory (mirrors lib/agent/memory.ts) ----------------------------------

export class FakeMemory implements MemoryStore {
  private mem = new Map<string, string[]>();
  async recall(ctx: ToolContext, _q: string): Promise<string[]> {
    return this.mem.get(ctx.companyId) ?? [];
  }
  async save(ctx: ToolContext, summary: string, _importance: number): Promise<void> {
    const arr = this.mem.get(ctx.companyId) ?? [];
    arr.push(summary);
    this.mem.set(ctx.companyId, arr);
  }
  size(companyId: string): number {
    return (this.mem.get(companyId) ?? []).length;
  }
}

// ---- Usage meter + budget (mirrors lib/billing/*) --------------------------

export class FakeMeter implements UsageMeter {
  private acc: AiUsage = { inputTokens: 0, outputTokens: 0 };
  async charge(_ctx: ToolContext, usage: AiUsage): Promise<void> {
    this.acc.inputTokens += usage.inputTokens;
    this.acc.outputTokens += usage.outputTokens;
  }
  total(): AiUsage {
    return { ...this.acc };
  }
}

export class FakeBudget implements BudgetGuard {
  constructor(private balance: number) {}
  check(_ctx: ToolContext): { ok: true } | { ok: false; reason: string } {
    return this.balance > 0 ? { ok: true } : { ok: false, reason: "billing_limit" };
  }
}

// ---- Policy gate (the deterministic enforcement the study recommends) ------

export class FakePolicy implements PolicyGate {
  constructor(private opts: { spendCapSar: number; denyRefund?: boolean }) {}
  authorize(
    _ctx: ToolContext,
    tool: AiTool,
    args: Record<string, unknown>,
  ): PolicyDecision {
    if (tool.name === "refund_order") {
      if (this.opts.denyRefund) return { effect: "deny", reason: "refunds disabled by policy" };
      const amount = Number(args.amountSar ?? 0);
      if (amount > this.opts.spendCapSar)
        return { effect: "needs_approval", reason: `spend ${amount} > cap ${this.opts.spendCapSar}` };
    }
    return { effect: "allow" };
  }
}

// ---- Approvals (mirrors Approval model + resolveApproval) ------------------

export class FakeApprovals implements ApprovalGate {
  private seq = 0;
  constructor(private autoApprove: boolean) {}
  async request(_ctx: ToolContext, _decision: string): Promise<{ approvalId: string }> {
    return { approvalId: `appr_${++this.seq}` };
  }
  isApproved(_approvalId: string): boolean {
    return this.autoApprove;
  }
}

// ---- Activity sink (mirrors TimelineEvent / ActivityEvent) -----------------

export class FakeActivity implements ActivitySink {
  private events: ActivityEvent[] = [];
  emit(e: ActivityEvent): void {
    this.events.push(e);
  }
  all(): ActivityEvent[] {
    return this.events;
  }
}

// ---- Provider resolver (mirrors getProviderForCompany / per-agent pin) -----

export class FakeProviderResolver implements ProviderResolver {
  constructor(private byId: Record<string, LlmProvider>) {}
  resolve(ctx: { providerId: string }): LlmProvider {
    const p = this.byId[ctx.providerId];
    if (!p) throw new Error(`no provider ${ctx.providerId}`);
    return p;
  }
}
