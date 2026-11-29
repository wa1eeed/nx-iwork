# Durable Execution & Recovery — BZNSS 2.0

> Status: living · Owner: AI/Runtime · Related: `AGENTS.md`, Master Vision §10–11.
> How autonomous tasks survive failures and restarts — built on the existing
> Postgres task infra, **no external queue/Redis**.

## What existed

- **Atomic claiming + fencing** — `lib/agent/task.ts` claims a task with a
  conditional `updateMany` (`status IN (...) → WORKING`); exactly one runner wins
  (`already_running` otherwise). Two schedulers/ticks never double-run a task.
- **Idempotency** — `lib/runtime/idempotency.ts` keys side effects, so a retry
  never double-creates a record or double-charges.
- **Task-level crash recovery** — `scheduler.ts runReapStuckTasks` re-queues tasks
  stuck in `WORKING` past a timeout (a mid-run restart).
- **Attempt ledger** — `TaskAttempt` rows (number, status, error, retryable).

## What this adds (`lib/agent/durable.ts`)

The gap was: a runtime **failure** went straight to `FAILED` with no retry policy.
Now:

- **Error classification** — `classifyError` → `{ errorType, retryable }`.
  `PERMISSION`/`VALIDATION` are **terminal** (retrying can't fix them);
  `API_LIMIT`/`TIMEOUT`/`PROVIDER_ERROR` are retryable.
- **Retry with exponential backoff** — `handleTaskFailure` re-queues a retryable
  failure (`status → PENDING`, `dueAt = now + backoffMs(attempt)`) while attempts
  remain. Backoff: **30s · 2m · 8m · … capped at 30m**. `dueAt` is the gate
  `runDueTasks` already honours, so the next attempt fires only after the delay.
- **Dead-letter** — a terminal error, or `attempt ≥ maxAttempts`, finalizes the
  task `FAILED` with `lastError`, increments `tasksFailed`, and emits a
  `TASK_FAILED` timeline event.
- **Cooperative cancellation** — `cancelTask`: a non-running task → `CANCELLED`
  immediately; a `WORKING` task → `cancelRequested = true`, and the runner checks
  `isCancelRequested` **before committing a result**, finalizing `CANCELLED` so a
  half-done run is never recorded as `DONE`.
- **Recovery reuses the policy** — `runReapStuckTasks` marks the interrupted
  attempt `FAILED`, then recovers with the same backoff (or dead-letters once
  attempts are exhausted).

### Schema (`Task`)

- `maxAttempts` (default 3), `cancelRequested` (default false), `lastError`.
- `dueAt` is reused as the retry backoff gate (no separate column).

## UX (`/agent-work` task queue)

Each task shows attempt count; a scheduled retry shows **"Retry n/max · <time>"**
(amber), a dead-letter shows **"Failed: <reason>"** (red), and cancelable tasks
(`PENDING`/`WORKING`/`BLOCKED`) get a **Cancel** button.

## Acceptance evidence (RTM REQ-DUR-01)

Verified through the real code paths (no paid model needed — this is orchestration
state):

- Retryable failure attempts 1→2 **retry** with backoff (+30s, +2m); attempt 3
  **dead-letters** (`FAILED`). A terminal (permission) error dead-letters at
  attempt 1. ✔
- Cancel a `PENDING` task → `CANCELLED`; cancel a `WORKING` task → `cancelRequested`
  (runner finalizes `CANCELLED`). ✔ (live: Cancel button on `/agent-work`).
- The reaper recovers a stuck `WORKING` task (→ `PENDING` + backoff) and
  dead-letters one whose attempts are exhausted. ✔
- UI live: a retrying task shows "Retry 1/3 scheduled", a dead-lettered task shows
  its failure reason, and Cancel moved a task to `CANCELLED`. ✔

## Deferred / next (Master Vision §11)

- **Step-level durability** — checkpoint each tool call / side effect and resume
  mid-task after a crash (today recovery is at the attempt boundary). Evaluate
  pg-boss / a transactional outbox / Vercel AI SDK durable execution before
  adding any dependency.
- Deadlines (`deadlineAt`) + max-iterations / max-tool-calls stop conditions as
  first-class task fields (today enforced inside the tool loop).
- Distributed leases with fencing tokens if more than one worker is ever run.
