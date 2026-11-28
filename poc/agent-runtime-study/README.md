# PoC — Agent Framework Selection (isolated study)

> **Isolated proof-of-concept. NOT wired into the app. Zero new dependencies.**
> This folder exists only to produce evidence for the Agent Framework Selection
> study (see `docs/AGENT_FRAMEWORK_STUDY.md`). It imports **nothing** from `lib/`,
> touches **no** database, and makes **no** network calls. It must never be
> imported by production code.

## What this proves

The directive asks us to test the *same agent scenario* across the shortlisted
runtimes behind one neutral interface, starting with **mock tests** before any
live API call. This harness does exactly that for the **12-step scenario**:

1. Load config dynamically from a "DB" record (in-memory fixture here).
2. Run on a Claude-shaped provider.
3. Run on a Gemini-shaped provider.
4. Call a BZNSS business tool (`create_record`).
5. Create a real test record through a business service (in-memory service here).
6. Verify the record exists.
7. Store the execution result.
8. Preserve + retrieve memory.
9. Report actual model usage (token accounting).
10. Enforce tenant permissions + budget limits.
11. Emit real-time execution events.
12. Recover from a simulated execution failure.

The point is **the port**: `AgentRuntime` + the BZNSS-owned ports it depends on
(`ToolRegistry`, `MemoryStore`, `UsageMeter`, `BudgetGuard`, `PolicyGate`,
`ActivitySink`, `ProviderResolver`). The custom runtime here is a faithful,
compressed reproduction of `lib/agent/core.ts` `runToolLoop`. A `MastraAdapter`
(or any other) would implement the *same* `AgentRuntime` interface — that is the
anti-lock-in seam the ADR recommends.

## Run it

```bash
npx tsx poc/agent-runtime-study/run.ts
```

No env, no DB, no keys. It prints a per-step PASS/FAIL table for both providers
and asserts the 12 steps. Exit code is non-zero if any assertion fails.

## What this does NOT prove (requires env + budget — see report §PoC)

- Real Claude / Gemini latency, reliability, and token numbers.
- Real Mastra / OpenAI-Agents-SDK / Claude-Agent-SDK integration cost
  (those need the packages installed + live keys).
- Real durable execution under process crash (needs a queue/DB).

Those are the **controlled live tests**, to be run on a dedicated branch with an
explicitly configured budget, after sign-off.
