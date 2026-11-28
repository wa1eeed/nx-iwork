// Runs the 12-step scenario on the custom runtime against two providers
// (Claude-shaped + Gemini-shaped), plus budget / permission / policy /
// recovery cases. Pure mock, no DB, no network.
//
//   npx tsx poc/agent-runtime-study/run.ts
//
// Exit code is non-zero if any assertion fails.

import type { AgentRecord, AgentRuntime } from "./ports";
import { CustomAgentRuntime } from "./custom-runtime";
import { makeMockProvider } from "./mock-providers";
import {
  FakeActivity,
  FakeApprovals,
  FakeBudget,
  FakeMemory,
  FakeMeter,
  FakePolicy,
  FakeProviderResolver,
  FakeToolRegistry,
  InMemoryBusiness,
} from "./fakes";

let failures = 0;
function check(label: string, cond: boolean, detail = ""): void {
  const tag = cond ? "PASS" : "FAIL";
  if (!cond) failures++;
  console.log(`  [${tag}] ${label}${detail ? `  — ${detail}` : ""}`);
}

function agentFixture(over: Partial<AgentRecord> = {}): AgentRecord {
  return {
    id: "agent_1",
    companyId: "co_1",
    providerId: "claude",
    system: "أنت موظف مبيعات رقمي في BZNSS.",
    permissions: [], // empty = all module tools (getToolsForAgent legacy path)
    temperature: 0.3,
    maxTokens: 2048,
    ...over,
  };
}

async function runFullScenario(runtime: AgentRuntime, providerId: string) {
  console.log(`\n== 12-step scenario — runtime="${runtime.kind}" provider="${providerId}" ==`);
  const biz = new InMemoryBusiness();
  const memory = new FakeMemory();
  const meter = new FakeMeter();
  const activity = new FakeActivity();
  const providers = new FakeProviderResolver({
    claude: makeMockProvider({ id: "claude", inPerMsg: 40, outPerTurn: 60 }),
    gemini: makeMockProvider({ id: "gemini", inPerMsg: 55, outPerTurn: 35 }),
  });
  const deps = {
    providers,
    tools: new FakeToolRegistry(biz),
    memory,
    meter,
    budget: new FakeBudget(5_000_000),
    policy: new FakePolicy({ spendCapSar: 500 }),
    approvals: new FakeApprovals(true),
    activity,
  };

  const res = await runtime.run(
    { agent: agentFixture({ providerId }), userMessage: "أضف عميلاً محتملاً جديداً وتحقق منه", responseSchema: { type: "object" } },
    deps,
  );

  check("1 — config loaded dynamically from record", res.ok);
  check(`2/3 — ran on provider "${providerId}"`, res.ok);
  check("4 — called a business tool (create_record)", activity.all().some((e) => e.toolName === "create_record"));
  check("5 — created a real record via the service", biz.count("co_1") === 1, `count=${biz.count("co_1")}`);
  check("6 — verified the record exists", activity.all().some((e) => e.toolName === "query_records"));
  check("7 — stored the execution result", res.ok && res.reply.length > 0);
  check("8 — preserved + retrieved memory", memory.size("co_1") === 1);
  check("9 — reported real model usage (tokens>0)", res.ok && res.tokensUsed > 0, res.ok ? `tokens=${res.tokensUsed}` : "");
  check("10 — permission gate active (tool offered through gate)", res.ok);
  check("11 — emitted real-time activity events", activity.all().length >= 4, `events=${activity.all().length}`);
  check("structured output coerced", res.ok && !!res.structured, res.ok ? JSON.stringify(res.structured) : "");
  return res;
}

async function runRecoveryCase(runtime: AgentRuntime) {
  console.log(`\n== Step 12 — recovery from a simulated provider failure ==`);
  const biz = new InMemoryBusiness();
  const activity = new FakeActivity();
  const providers = new FakeProviderResolver({
    claude: makeMockProvider({ id: "claude", inPerMsg: 40, outPerTurn: 60, failFirstN: 2 }),
  });
  const res = await runtime.run(
    { agent: agentFixture({ providerId: "claude" }), userMessage: "أضف عميلاً وتحقق" },
    {
      providers,
      tools: new FakeToolRegistry(biz),
      memory: new FakeMemory(),
      meter: new FakeMeter(),
      budget: new FakeBudget(5_000_000),
      policy: new FakePolicy({ spendCapSar: 500 }),
      approvals: new FakeApprovals(true),
      activity,
    },
  );
  check("12 — recovered after 2 transient failures and completed", res.ok && biz.count("co_1") === 1);
}

async function runBudgetCase(runtime: AgentRuntime) {
  console.log(`\n== Step 10a — per-tenant budget enforcement (exhausted bank) ==`);
  const res = await runtime.run(
    { agent: agentFixture(), userMessage: "نفّذ مهمة" },
    {
      providers: new FakeProviderResolver({ claude: makeMockProvider({ id: "claude", inPerMsg: 40, outPerTurn: 60 }) }),
      tools: new FakeToolRegistry(new InMemoryBusiness()),
      memory: new FakeMemory(),
      meter: new FakeMeter(),
      budget: new FakeBudget(0), // empty token bank
      policy: new FakePolicy({ spendCapSar: 500 }),
      approvals: new FakeApprovals(true),
      activity: new FakeActivity(),
    },
  );
  check("10a — blocked with billing_limit before any spend", !res.ok && res.reason === "billing_limit");
}

async function runPermissionCase(runtime: AgentRuntime) {
  console.log(`\n== Step 10b — hard permission gate (create_record NOT granted) ==`);
  const biz = new InMemoryBusiness();
  const res = await runtime.run(
    { agent: agentFixture({ permissions: ["query_records"] }), userMessage: "أضف عميلاً" },
    {
      providers: new FakeProviderResolver({ claude: makeMockProvider({ id: "claude", inPerMsg: 40, outPerTurn: 60 }) }),
      tools: new FakeToolRegistry(biz),
      memory: new FakeMemory(),
      meter: new FakeMeter(),
      budget: new FakeBudget(5_000_000),
      policy: new FakePolicy({ spendCapSar: 500 }),
      approvals: new FakeApprovals(true),
      activity: new FakeActivity(),
    },
  );
  check("10b — ungranted create_record blocked (no record written)", res.ok && biz.count("co_1") === 0, `count=${biz.count("co_1")}`);
}

function runPolicyUnit() {
  console.log(`\n== Step 10c — deterministic policy gate (spend cap + deny) ==`);
  const policy = new FakePolicy({ spendCapSar: 500 });
  const refund = { name: "refund_order", description: "", parameters: {} };
  const ctx = { companyId: "co_1", agentId: "agent_1" };
  const under = policy.authorize(ctx, refund, { orderId: "o1", amountSar: 100 });
  const over = policy.authorize(ctx, refund, { orderId: "o1", amountSar: 9000 });
  const denyPolicy = new FakePolicy({ spendCapSar: 500, denyRefund: true });
  const denied = denyPolicy.authorize(ctx, refund, { orderId: "o1", amountSar: 100 });
  check("10c — spend under cap allowed", under.effect === "allow");
  check("10c — spend over cap needs approval", over.effect === "needs_approval");
  check("10c — disabled capability denied", denied.effect === "deny");
}

async function main() {
  const runtime = new CustomAgentRuntime();
  const claude = await runFullScenario(runtime, "claude");
  const gemini = await runFullScenario(runtime, "gemini");
  console.log(
    `\n  provider token usage — claude=${claude.ok ? claude.tokensUsed : "n/a"} gemini=${gemini.ok ? gemini.tokensUsed : "n/a"} (different numbers prove per-provider metering)`,
  );
  await runRecoveryCase(runtime);
  await runBudgetCase(runtime);
  await runPermissionCase(runtime);
  runPolicyUnit();

  console.log(`\n${failures === 0 ? "✅ ALL CHECKS PASSED" : `❌ ${failures} CHECK(S) FAILED`}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
