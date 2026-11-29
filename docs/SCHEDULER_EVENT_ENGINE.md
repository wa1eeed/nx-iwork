# Scheduler & Event Engine — BZNSS 2.0

> Status: living · Owner: AI/Runtime · Related: `AGENTS.md`, Master Vision §15,
> `docs/DURABLE_EXECUTION.md`. Four ways an employee starts working: on-demand,
> scheduled, event-driven, webhook. One per-minute tick drives it; no LLM runs on
> an idle heartbeat.

## What existed

- **Cron schedules** — `AgentSchedule` (cron expression + timezone) → `runDueSchedules`
  advances `nextRunAt` first (duplicate-fire safe), creates a task, runs it.
- **Domain event triggers** — `EventTrigger` + `dispatchEvent(companyId, event, ctx)`
  creates a PENDING task per active trigger (new lead / order / …).
- **Delayed tasks** — `Task.dueAt` gates when a task runs; dependency gating via
  `dependsOn` (BLOCKED on a failed prerequisite).
- **Recovery** — `runReapStuckTasks` (see `docs/DURABLE_EXECUTION.md`).
- **The tick** — `scripts/scheduler.ts` (single worker) or `POST /api/cron/run`
  every minute; `lib/cron/run-tick.ts` orchestrates. Schedules survive restarts
  (state is in Postgres).

## What this adds (Master Vision §15 gaps)

### Inbound webhooks — an external event source

`POST /api/webhooks/<token>` (`lib/agent/webhooks.ts`). A `Webhook` (token, optional
HMAC secret, target agent, instruction) turns an external call into a PENDING task
for the agent, which the scheduler then runs (`triggerType = 'WEBHOOK'`). Governance:

- The **token** authenticates; an optional per-webhook **secret** enables
  HMAC-SHA256 verification of the raw body (`X-Signature`), constant-time compared.
- Unknown/disabled tokens return `404` (no enumeration); oversized bodies `413`;
  bad signature `401`; success `202 Accepted` (async).
- The payload is **untrusted data** stored as labeled task context — the agent
  treats it as input, and its tools/permissions + Policy Gate still govern every
  action. A webhook wakes an employee; it never widens what it may do.
- Managed on `/knowledge` (create → secret URL to copy, enable/disable, delete,
  fire count).

### Queue priorities

`runDueTasks` now orders `[{ priority: desc }, { createdAt: asc }]` — URGENT/HIGH
tasks run before LOW within a tick, then FIFO. (Enum order is LOW<…<URGENT, so
`desc` surfaces URGENT first.)

### Working-hours gating

`AgentSchedule.workingHoursOnly`: when set, a schedule fires only inside the
company's `CompanyHours` windows (`lib/agent/working-hours.ts`, in the schedule's
timezone). An off-hours occurrence waits — `nextRunAt` stays due — so missed
off-hours ticks **coalesce** into one run when the window opens, instead of a
burst. No hours configured = always open (unchanged).

## Acceptance evidence (RTM REQ-SCHED-01/02)

- **Webhook** (live): `POST /api/webhooks/<token>` → `202`, a PENDING `WEBHOOK`
  task created, `fireCount` incremented; a bad token → `404`. The `/knowledge`
  Webhooks card rendered the webhook with its URL + "fired 1×". ✔
- **Priority** (eval): four tasks ordered `URGENT → HIGH → MEDIUM → LOW`. ✔
- **Working hours** (eval): a full-day window → open; unconfigured → always-open. ✔

## Deferred / next (Master Vision §15)

- **Conditional execution** (run only if a condition/expression holds) beyond
  `dependsOn` gating.
- **One-time schedule UI** (delayed tasks exist via `dueAt`; a first-class "run
  once at X" authoring surface).
- **Distributed leases + fencing** if more than one tick worker is ever run
  (today: single worker + atomic claim).
- Webhook **rate-limiting / replay-dedup** (idempotency key header) and outbound
  webhooks.
- Richer **execution history** view (per-schedule run log).
