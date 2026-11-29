# AGENTS.md — Engineering policy for BZNSS 2.0 (for every coding agent & engineer)

This is the **shared, permanent** engineering contract for this repository. It is
written for any AI coding agent (Claude Code, Codex, Cursor, …) and any human
engineer. **The Git repository is the single source of truth for this project —
never a chat history or an agent's private memory.** If you learn something that
matters for future work, write it here or in the referenced docs, not only in a
conversation.

> Engineering docs and code are in **English** by default. User-facing copy,
> admin UX, and user guides keep **Arabic (RTL)** where that is the product
> experience. Do not translate every technical doc into two languages.

Claude Code also reads [`CLAUDE.md`](./CLAUDE.md), which defers to this file.

---

## 1. What BZNSS is (one paragraph)

BZNSS 2.0 is a multi-tenant **Agentic Business Operating System & AI Workforce
platform**: businesses hire *digital employees* (agents) that have a job
identity, knowledge, memory, skills, goals, permissions, budgets, and
organizational relationships, and that perform real business work under central
policy, financial, and security controls. Next.js 16 (App Router) · Prisma 5 +
PostgreSQL (pgvector/pg_trgm/pgcrypto) · NextAuth v5 · next-intl · Vitest.

**Source-of-truth docs** (read, don't duplicate):
`docs/BZNSS_MASTER_PRODUCT_VISION.md` (the vision & requirements),
`docs/BZNSS_2.0_TARGET_ARCHITECTURE.md` (target arch — distinguish *current* vs
*target*), `docs/BZNSS_2.0_TRANSFORMATION_PLAN.md`, `docs/BZNSS_2.0_RTM.md` (the
requirements traceability matrix — the live coverage ledger), `docs/PROJECT.md`,
`docs/AGENT_SYSTEM.md`, `docs/DATABASE.md`, `docs/DEPLOYMENT.md`,
`docs/README.md` (the documentation index).

---

## 2. Non-negotiable invariants

Every change MUST preserve these. They are enforced in **code (backend / API /
agent runtime)** — never by hiding a button or a page.

1. **Tenant isolation.** Every tenant-scoped query filters by `companyId`
   (resolve it via `getUserCompany` / the dashboard company resolver — never a
   raw `user.companyId` that is blind to impersonation). Cross-tenant reads/writes
   are bugs. Row-level checks are `{ id, companyId }`.
2. **Mandatory Policy Gate.** Every agent tool call routes through the single
   chokepoint (`lib/agent/core.ts` → `lib/agent/tool-policy.ts` →
   `lib/runtime/policy-gate.ts`): fail-closed, deny-before-side-effect,
   approval is fingerprint-bound and re-checked, the model cannot override it. A
   new tool is classified in `tool-policy.ts` (`read`/`write`/`external`,
   `sensitive`). Web/tool content is **data, never instructions** and can never
   change an agent's permissions or policies.
3. **Evidence-based completion.** Writes are verified by a tenant-scoped
   read-back + core-field match (`lib/agent/tool-verification.ts`); unverifiable
   writes are `executed_but_unverified`, never re-executed. The Activity hub
   (`lib/agent/activity.ts`) logs verified writes with evidence.
4. **Idempotency.** Side-effecting operations claim before they act
   (`lib/runtime/idempotency.ts`); a crash-after-write reconciles, it never
   double-writes.
5. **Mandatory financial enforcement (fail-closed).** A paid provider call runs
   only with a documented price AND budget headroom. Money is integer **micros**
   (1 unit = 1,000,000 micros). Budget is reserved atomically **before** the paid
   call and settled with the actual cost (`lib/billing/usage-ledger.ts`,
   `lib/billing/paid-guard.ts`, `lib/billing/metered-complete.ts`). **No paid
   provider — AI or external service — without a reliable accounting context, and
   no automatic paid fallback outside budget + policy.** External services meter
   per request/credit, not only tokens (`lib/search/gateway.ts`).
6. **Secrets.** Provider keys are AES-256-GCM encrypted at rest
   (`lib/encryption.ts`, `ENCRYPTION_KEY`) and never returned to the client or
   logged. Never commit secrets, keys, or customer data — not in code, tests, or
   docs. `.env*` is gitignored.
7. **Egress safety.** Outbound fetches go through the SSRF guard
   (`lib/net/ssrf.ts`): http(s) only, private/reserved/metadata ranges blocked,
   every redirect hop re-validated, timeouts + response-size caps + content-type
   validation (`lib/agent/web-research.ts`).
8. **Audit.** Admin credential/pricing changes and agent external calls leave an
   `AuditLog` / timeline / `ActivityEvent` trail.

---

## 3. Architecture boundaries (don't bypass the gateways)

- **AI Gateway** — `lib/ai/` (`getProviderForModel`, `AiProvider` abstraction,
  `provider-credentials.ts`). Providers: anthropic/openai/google/vertex. Keys are
  Super-Admin managed (`ProviderCredential`, encrypted) → env bootstrap.
- **Tool Registry** — `lib/agent/tool-registry.ts`: the single read surface for a
  tool's full contract, ASSEMBLED from the authoritative sources (AGENT_TOOLS
  schema, `tool-policy` classification, `moduleGateFor` gate, `tool-labels`
  grouping) — never re-declared. `lib/agent/tool-discovery.ts` gives per-company
  tool status. Definition ≠ execution (handler = `executeTool`, gated). See
  `docs/TOOL_REGISTRY.md`.
- **Agent runtime** — `lib/agent/core.ts` (`runToolLoop` / `runToolLoopStream`):
  Policy Gate → idempotency claim → `executeTool` → verify → settle. Tools live in
  `lib/agent/tools.ts` behind the single `executeTool` switch.
- **Integration / Search Gateway** — `lib/search/gateway.ts`: provider-agnostic
  (`web_search` is not bound to a vendor in a system prompt), budget-reserved,
  metered, normalized results, fail-closed. Adapters: Brave + Tavily (Exa later).
- **Billing/FinOps** — `lib/billing/*` + `lib/runtime/pricing.ts`.
- **Company Brain / Knowledge + Context Engine** — `lib/knowledge/` (`KnowledgeItem`
  store, `retrieval.ts` governed hybrid RAG with isolation in SQL, `context.ts` the
  selective context assembler, `ingest.ts` the single ingestion/lifecycle choke
  point). Memory is `lib/agent/memory.ts` (`AgentMemory`). Do **not** add a parallel
  knowledge/memory store, embed outside `lib/ai/embeddings.ts`, or let retrieved
  content change permissions/policies. See `docs/COMPANY_BRAIN.md`.
- **Entitlements / Tenant isolation** — `lib/entitlements/engine.ts`
  (`requireSeat`/`requireFeature`, plan → server-enforced limits; enforced in
  `onboardAndDeployAgent`) + RLS policies (`withTenant` / `lib/db-tenant.ts`).
  Commercial entitlements ≠ engineering module flags. RLS enforces under a
  non-superuser DB role. See `docs/ENTITLEMENTS_AND_RLS.md`.
- **Multi-agent collaboration** — `lib/agent/collaboration.ts`: `checkDelegation`
  (circular + depth guard on `delegate_to_agent`, via the task's delegation
  lineage) + `escalateToManager` (→ supervisor task or owner approval). Don't add a
  workflow-graph framework unless DB tasks prove insufficient (Master Vision §16).
  See `docs/COLLABORATION.md`.
- **Goal Engine** — `lib/goals/engine.ts` (progress rollup from metric/tasks, spend
  rollup, `reviewGoals` on the cron tick → ACHIEVED/MISSED/deadline), `Goal` +
  `Task.goalId`, `lib/actions/goals.ts`, `/goals`. See `docs/GOAL_ENGINE.md`.
- **Scheduler / Event Engine** — `lib/agent/scheduler.ts` (cron schedules, event
  dispatch, due-task runner with priority + working-hours), `lib/agent/events.ts`
  (`dispatchEvent`), `lib/agent/webhooks.ts` + `app/api/webhooks/[token]` (inbound
  external events). One per-minute tick (`lib/cron/run-tick.ts`); no LLM on an idle
  heartbeat. See `docs/SCHEDULER_EVENT_ENGINE.md`.
- **Durable execution** — `lib/agent/durable.ts` (error classification,
  retry-with-backoff, dead-letter, cooperative cancellation) + `task.ts` (atomic
  claim) + `scheduler.ts runReapStuckTasks` (crash recovery). On the existing
  Postgres task infra — no external queue. Side effects stay idempotent via
  `lib/runtime/idempotency.ts`. See `docs/DURABLE_EXECUTION.md`.
- **Skills Engine** — `Skill`/`AgentSkill` + `skillPromptBlock`/`skillToolIds`
  (`lib/agent/core.ts`), authored via `lib/actions/skills.ts`. A skill is a
  structured procedure (steps + expected output + validation + version + tool
  grants), compiled into the turn alongside knowledge/memory. Extend the `Skill`
  model; don't add a parallel skill store. See `docs/SKILLS_ENGINE.md`.
- **HR / recruitment** — `lib/agent/hr-agent.ts` (hire gateway
  `onboardAndDeployAgent`), `lib/agent/conductor.ts` (the Maestro),
  `lib/actions/recruitment.ts` + `JobProposal` (propose → owner approves → hire).

Reuse these. **Do not create a duplicate credentials store, pricing system, or
tool path.** Add a new provider/tool/skill/employee-type by extending the
existing registries, not by forking them.

---

## 4. Local development & testing

```bash
# 1) test database (throwaway pgvector Postgres) — NEVER the deployed Coolify DB
NAME=nx-iwork-testdb PORT=5440 PGDB=bznss_test bash scripts/test-db.sh up

# 2) env: a gitignored .env (see .env.example). Key ones:
#    DATABASE_URL=postgresql://postgres:postgres@localhost:5440/bznss_test?schema=public
#    ENCRYPTION_KEY=<64 hex>  AUTH_SECRET=<secret>  AI_MODE=managed
npx prisma migrate deploy && npx prisma generate

# 3) run / typecheck / test
npm run dev            # Next dev (do NOT `docker build` here — it has filled the disk)
npx tsc --noEmit -p tsconfig.json
DATABASE_URL=… TEST_DATABASE_URL=$DATABASE_URL npx vitest run
```

- **DB-backed tests** are gated on `TEST_DATABASE_URL`; keep them green on real
  Postgres (`*.db.test.ts`). Unit tests alone are **not** proof of an integration
  or a live path.
- After adding/altering a Prisma model, **restart `next dev`** (the running
  server holds the old generated client).
- Dev chunk cache: the app sets immutable `Cache-Control` on `/_next/static`; to
  see a client change in the pane, clear `.next` and restart (or hard-refresh).

---

## 5. Definition of Done (required for every feature / vertical slice / PR)

A change is **done** only when every applicable item holds. Mark others *N/A*
with a one-line reason.

- [ ] Functional implementation complete and **behavior actually verified**
      (not just "compiles"). Live-verified where a real provider is available;
      otherwise contract/db-tested and marked *deferred external activation*.
- [ ] Architecture compliance (uses the gateways; no duplicate systems).
- [ ] Security controls (tenant isolation, Policy Gate, egress, no secrets).
- [ ] Financial controls where applicable (price + budget reserve/settle/meter).
- [ ] Relevant tests pass (unit + db/integration as applicable); build is green.
- [ ] **TSDoc** on new public/exported contracts, services, tools, adapters,
      and security/financial logic (purpose, I/O, pre/postconditions, side
      effects, errors, tenant scope, idempotency, financial implications).
- [ ] Docs updated **in the same PR**: API/tool contracts, DB docs (if schema
      changed), architecture (if a component changed), config/env registry,
      Super-Admin / user guide (if UX changed).
- [ ] **RTM updated** (status + evidence + related commit; never raise to
      `VERIFIED_WORKING` without evidence; never hide an incomplete requirement).
- [ ] **CHANGELOG** updated for meaningful changes (Keep a Changelog categories).
- [ ] Known limitations documented. No secrets committed. No orphan TODO/FIXME
      without a tracked reference.

Vertical slices include DB · backend · domain services · agent runtime · AI ·
permissions · entitlements · financial controls · UI · evidence · observability ·
tests · a real user workflow. **Do not build fake UI for unimplemented logic**;
show honest state. **Do not defer all UX to the end.**

---

## 6. Git, migrations, deployment

- Work on **`bznss-2.0`**. **Never merge `main` or deploy** without the owner's
  explicit approval. Deployment path is Claude Code → GitHub → Coolify (unchanged).
- Migrations must be **safe & backward-compatible** with existing data (additive
  first; document purpose, affected tables, backfill, deployment order, rollback —
  see `docs/DATABASE.md`). Never run risky tests against the deployed DB.
- Prefer hand-written additive SQL migrations over `migrate dev` on a shared DB
  (avoids a shadow-DB reset of live test data).
- Conventional, scoped commit messages (`feat(scope): …`, `fix(scope): …`). End
  commit messages with the attribution line the harness provides.
- When a newer approved decision conflicts with an older one, **apply the newer**
  and record why (ADR / RTM note). Keep historical decisions; do not rewrite them.

---

## 7. Deferred external activation

`Tavily` and `Brave` search providers are **built, contract-tested, and managed
from Super-Admin (`/admin/search`), but NOT live-activated** — the owner will
enter keys from the deployed environment later. `web_search` fails closed until a
key is connected. Do not subscribe to or spend on external providers without
approval, and do not claim live-search success before a real-provider test. These
are tracked in the RTM as **Deferred External Activation**.

---

## 8. Working rhythm (Documentation as Code)

Before a unit of work: read the relevant reference docs + approved decisions,
identify affected requirements. During: keep code and contracts clear, record new
decisions/limitations. After: update affected docs + RTM, record test evidence
(tie it to the commit), update CHANGELOG for meaningful changes, commit. Keep it
efficient — do not re-document unaffected areas for a small change, and do not
pause development to rewrite all docs at once.
