// Integration test (BZNSS 2.0 REQ-POL-02b): proves the REAL shared tool loop
// (lib/agent/core.ts runToolLoop) routes every tool call through the deterministic
// Policy Gate (tool-policy → policy-gate) BEFORE the tool executes — i.e. the
// enforcement cannot be bypassed and the model cannot override it. Exercises the
// real core loop + real tool-policy + real policy-gate; only the DB and the raw
// executeTool are mocked (no Postgres needed). This is NOT an E2E test — a full
// E2E over a real DB/provider is tracked separately (needs a temp test database).

import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import type { AiProvider, AiMessage } from "@/lib/ai";

vi.mock("@/lib/db", () => ({
  db: {
    agent: { findFirst: vi.fn() },
    customer: { findFirst: vi.fn(async () => ({ id: "c1" })) },
    task: { findFirst: vi.fn(async () => ({ id: "t1" })) },
    objectRecord: { findFirst: vi.fn(async () => ({ id: "r1" })) },
    idempotencyRecord: {
      create: vi.fn(async () => ({})),
      findUnique: vi.fn(async () => null),
      update: vi.fn(async () => ({})),
      delete: vi.fn(async () => ({})),
    },
  },
}));
vi.mock("./tools", () => ({
  executeTool: vi.fn(async () => JSON.stringify({ ok: true, data: { id: "rec_1" } })),
  getToolsForAgent: vi.fn(() => [
    { name: "create_lead", description: "", parameters: {} },
    { name: "create_agent", description: "", parameters: {} },
  ]),
}));

import { runToolLoop, type ToolLoopArgs } from "./core";
import { db } from "@/lib/db";
import { executeTool, getToolsForAgent } from "./tools";

const healthyAgent = () => ({
  permissions: [] as string[],
  status: "ONLINE",
  requireApprovalForSensitive: null,
  requireMessageReview: null,
  spendApprovalCapSar: null,
  company: {
    hasEcommerce: true,
    hasServices: true,
    hasBookings: true,
    requireApprovalForSensitive: false,
    requireMessageReview: false,
    spendApprovalCapEnabled: false,
    spendApprovalCapSar: 0,
    _count: { objectTypes: 0 },
  },
});

// Scripted provider: first turn asks for `toolName`, second turn finishes.
function provider(toolName: string): AiProvider {
  return {
    id: "anthropic",
    async complete(req) {
      const done = req.messages.some((m) => m.role === "tool");
      if (done) return { text: "done", toolCalls: [], needsTools: false, usage: { inputTokens: 5, outputTokens: 5 }, model: "fake-1" };
      return { text: "", toolCalls: [{ id: "t1", name: toolName, args: {} }], needsTools: true, usage: { inputTokens: 10, outputTokens: 5 }, model: "fake-1" };
    },
  };
}

function loopArgs(toolName: string, surface: ToolLoopArgs["surface"], messages: AiMessage[]): ToolLoopArgs {
  return {
    provider: provider(toolName),
    system: "s",
    messages,
    tier: "SONNET",
    temperature: 0.3,
    maxTokens: 1024,
    tools: [],
    ctx: { companyId: "co_1", agentId: "ag_1" },
    surface,
  };
}

function lastToolResult(messages: AiMessage[]): string | undefined {
  const t = [...messages].reverse().find((m) => m.role === "tool");
  return t && t.role === "tool" ? t.content : undefined;
}

beforeAll(() => {
  process.env.AI_MODE = "byok"; // billing checks short-circuit to ok (no DB)
});
beforeEach(() => {
  vi.mocked(executeTool).mockClear();
  vi.mocked(db.agent.findFirst as any).mockResolvedValue(healthyAgent());
  vi.mocked(getToolsForAgent).mockReturnValue([
    { name: "create_lead", description: "", parameters: {} },
    { name: "create_agent", description: "", parameters: {} },
  ] as any);
});

describe("REQ-POL-02b — real loop routes tool calls through the Policy Gate", () => {
  it("allowed tool executes (gate → allow → executeTool runs once)", async () => {
    const messages: AiMessage[] = [{ role: "user", content: "hi" }];
    await runToolLoop(loopArgs("create_lead", "DASHBOARD", messages));
    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(lastToolResult(messages)).toContain('"ok":true');
  });

  it("tool NOT in the agent's offered set is denied BEFORE execution", async () => {
    vi.mocked(getToolsForAgent).mockReturnValue([{ name: "search_catalog", description: "", parameters: {} }] as any);
    const messages: AiMessage[] = [{ role: "user", content: "hi" }];
    await runToolLoop(loopArgs("create_lead", "DASHBOARD", messages));
    expect(executeTool).not.toHaveBeenCalled();
    expect(lastToolResult(messages)).toContain("DENY_TOOL_NOT_PERMITTED");
  });

  it("fail-closed: unresolved tenant/agent context denies, no execution", async () => {
    vi.mocked(db.agent.findFirst as any).mockResolvedValue(null);
    const messages: AiMessage[] = [{ role: "user", content: "hi" }];
    await runToolLoop(loopArgs("create_lead", "DASHBOARD", messages));
    expect(executeTool).not.toHaveBeenCalled();
    expect(lastToolResult(messages)).toContain("DENY_NO_TENANT");
  });

  it("surface backstop: a write on an unknown surface is denied", async () => {
    const messages: AiMessage[] = [{ role: "user", content: "hi" }];
    await runToolLoop(loopArgs("create_lead", undefined, messages));
    expect(executeTool).not.toHaveBeenCalled();
    expect(lastToolResult(messages)).toContain("DENY_SURFACE_FORBIDDEN");
  });

  it("sensitive action under an ENABLED guardrail requires approval (blocked, not executed)", async () => {
    vi.mocked(db.agent.findFirst as any).mockResolvedValue({
      ...healthyAgent(),
      company: { ...healthyAgent().company, requireApprovalForSensitive: true },
    });
    const messages: AiMessage[] = [{ role: "user", content: "hi" }];
    await runToolLoop(loopArgs("create_agent", "DASHBOARD", messages));
    expect(executeTool).not.toHaveBeenCalled();
    expect(lastToolResult(messages)).toContain("needs_approval");
  });
});
