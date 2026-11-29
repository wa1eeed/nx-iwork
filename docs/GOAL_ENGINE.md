# Goal Engine — BZNSS 2.0

> Status: living · Owner: AI/Runtime · Related: `AGENTS.md`, Master Vision §16,
> `docs/DURABLE_EXECUTION.md`, `docs/SCHEDULER_EVENT_ENGINE.md`. Goal-driven is the
> fourth execution mode (on-demand · scheduled · event · **goal**).

## The model (`Goal`, Master Vision §16)

An outcome the workforce commits to, decomposed into tasks:

- **Owner** (`ownerAgentId`) — the accountable employee. Assigned agents = the
  agents of the goal's tasks (no separate join).
- **Success criteria** + an optional **measurable metric** (`metricLabel`,
  `currentValue` → `targetValue`, `unit`).
- **Deadline**, monetary **budget** (`budgetMicros`).
- **Status** `DRAFT · ACTIVE · ACHIEVED · MISSED · PAUSED · CANCELLED`, derived
  **progress** (0–100).
- **Tasks** link via `Task.goalId` — the decomposition.

## Progress & monitoring (`lib/goals/engine.ts`)

- **Progress** = metric (`current/target`) when a target is set, else **task
  completion** (`done/total`). `computeProgress` is the single source.
- **Rollup** (`getGoalRollup`) = task counts + **settled spend** summed from the
  goal's tasks' `UsageEvent`s — so spend-vs-budget is real.
- **`reviewGoals(now)`** runs on the per-minute cron tick (`lib/cron/run-tick.ts`):
  for ACTIVE goals it recomputes progress and transitions status —
  **ACHIEVED** (metric reached or all tasks done), **MISSED** (deadline passed),
  and emits a **"deadline approaching"** event once (within 48h). No LLM runs here,
  so an idle heartbeat costs nothing (Master Vision §15/§16).

## Actions & UI

`lib/actions/goals.ts`: `createGoal`, `updateGoalMetric` (recomputes + auto-achieves),
`setGoalStatus` (achieve / pause / reactivate / cancel), `addTaskToGoal` (decompose
into an assigned task), `deleteGoal`. The **`/goals`** workspace
(`components/dashboard/goals-manager.tsx`, under Operations) lists each goal with
its progress bar, metric/target, deadline, owner, **spend vs budget**, and its
tasks; the owner updates the metric, adds tasks, and marks status.

## Acceptance evidence (RTM REQ-GOAL-01)

- **Live:** created a measurable goal («زيادة الحجوزات… 50 حجز», owner Sara M.) on
  `/goals`; updating the metric to 25 moved progress to **50%** immediately. ✔
- **Eval (reviewGoals):** a goal with 2/2 tasks done → ACHIEVED; a metric-hit goal
  (100/100) → ACHIEVED; a past-deadline 40% goal → MISSED (progress 40); a goal due
  in 24h → stays ACTIVE with the deadline-approaching event fired once. ✔

## Deferred / next (Master Vision §16)

- **Hard goal-budget enforcement** (pause the goal's tasks when combined parent+
  subtask spend exceeds `budgetMicros`) — today spend-vs-budget is surfaced; the
  per-agent/tenant budget guard still applies at task time.
- **Agent-driven decomposition** (an agent plans a goal's tasks) + a
  `report_goal_progress` tool for agents to push metric updates.
- Review schedule / stop conditions as first-class fields; shared goals across
  multiple owners; `GOAL_DEADLINE` as a first-class `TriggerEvent`.
