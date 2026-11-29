# Multi-agent Collaboration — BZNSS 2.0

> Status: living · Owner: AI/Runtime · Related: `AGENTS.md`, Master Vision §16/§17,
> `docs/GOAL_ENGINE.md`. How employees work together — safely.

## What existed

- **Task delegation** — `delegate_to_agent` creates a PENDING task for a colleague
  (found by name/role), optionally sequenced via `dependsOn` (A→then→B), with an
  `AGENT_HANDOFF` timeline event.
- **Supervisor hierarchy** — `Agent.parentId` (owner → Maestro → managers →
  employees); the Maestro becomes a new hire's manager.
- **Shared goals** — a `Goal` whose tasks span several agents (Goal Engine).
- **Owner approvals** — `request_approval` pauses a sensitive decision for the owner.

## What this adds (Master Vision §16 safety + §17 escalation)

### Circular-delegation + depth guard (`lib/agent/collaboration.ts`)

Delegation now carries a **lineage** on the task (`triggerSource.delegationChain`:
the agents who delegated to reach here). `checkDelegation` refuses a hand-off when:

- the **target is already in the lineage** (self included) — a cycle (A→B→A), or
- the lineage would reach **`MAX_DELEGATION_DEPTH` (5)** — a runaway chain.

`ToolContext.taskId` threads the current task into the tool so the guard can read
the chain (chat turns start a fresh lineage). This is the §16 rule — *prevent
circular delegation and unbounded hand-off storms* that would burn tokens.

### Escalation — `escalate_to_manager`

An agent escalates work it can't resolve **up the hierarchy**, tied to its current
task (not free chatter, per §17):

- Has a manager (`parentId`) → a **HIGH-priority task** for the manager
  (`AGENT_HANDOFF` event).
- No manager → an **owner approval** (a decision that needs them; `DECISION_NEEDED`
  event).

Never escalates to self. Governed as a non-sensitive write (it notifies/queues; it
doesn't take a business action).

## Visibility (§17 Agent Inbox)

Escalations and hand-offs surface through the existing surfaces — no duplicate
inbox: manager escalations appear as tasks on `/agent-work` (and the manager's
work), owner escalations as **approvals** on `/approvals` and the owner's `/inbox`,
and both as timeline events on the Command Center feed + the agent's Activity tab.

## Acceptance evidence (RTM REQ-COLLAB-01)

Real-code eval:
- Delegation guard: fresh A→B allowed; `B→A` where A is in the chain → **cycle**
  refused; `A→A` → refused; a lineage of 5 → **too_deep** refused. ✔
- Escalation: خالد (manager Faisal A.) → a task for Faisal A.; Layla H. (no
  manager) → an owner approval. ✔

## Deferred / next (Master Vision §16/§17)

- First-class **handoff / workflow graphs** — only if the DB-task mechanism proves
  insufficient (the Vision says *don't adopt a framework just to have the feature*).
- Department/team **channels**, mentions, structured meeting workflows.
- Hard **combined parent+subtask budget** enforcement across a delegation tree
  (today each task is budget-guarded individually).
- **Supervisor dashboards** (a manager's view of its reports' live work).
