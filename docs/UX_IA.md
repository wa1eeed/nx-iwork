# UX & Information Architecture — BZNSS 2.0

> Status: living · Owner: UI/UX · Related: directive §6–10 (Full Product UX & IA).
> This is the map of *where things live and why*. Update it when a page is added,
> merged, moved, or removed, with the reason.

## Principle

BZNSS is a **Business Operating System**, not a bag of pages. Navigation is
grouped by **functional domain**, not one sidebar entry per feature. When you add
a surface, place it under the right domain group — do **not** add a new top-level
item. Entitlement-aware: the UI reflects plan/modules/permissions, but visibility
is **never** the security boundary (enforcement is in the backend/API/runtime).

## Super Admin — SaaS management, grouped by domain

Source of truth: `components/admin/admin-nav.tsx` (`ADMIN_NAV_SECTIONS`). Labels:
`messages/*/admin.nav.sections`.

| Domain | Pages | Purpose |
|---|---|---|
| **Overview** | `/admin` | Platform overview (tenants, usage, health). |
| **Tenants** | `/admin/companies` | Tenant & user management, lifecycle, limits. |
| **AI Gateway** | `/admin/models`, `/admin/providers`, `/admin/knowledge`, `/admin/tools` | Model registry + encrypted AI-provider credentials, connection test, routing; platform-wide Company Brain / embedding health; the Central Tool Registry catalog (`lib/agent/tool-registry.ts`, read-only). |
| **Integrations** | `/admin/search` | External-service providers via the Integration Gateway (search now; MCP/comms later merge here). |
| **Commerce & FinOps** | `/admin/pricing`, `/admin/plans`, `/admin/services` | Versioned pricing/FinOps, plans & storage (→ Entitlement Engine), service marketplace. |
| **Platform** | `/admin/settings` | Platform-wide settings & operations. |

*Rationale:* the admin was a flat 9-item list where related surfaces (Models + AI
providers; the two provider managers) were scattered, and new pages piled on top
(the owner could not find where a key was saved). Grouping by domain fixes
findability and sets the slots for upcoming Integration Center / Entitlement
Engine / FinOps work **without** more top-level items.

## Tenant Dashboard — toward a Business OS

Source of truth: `components/dashboard/sidebar.tsx` (`NAV_SECTIONS`). Already
grouped (Command Center · CRM · Customers · Operations · Workforce · Team ·
Finance · Configure).

**Knowledge & Capabilities (`/capabilities`)** — what the workforce can do and
whether it's connected (`lib/capabilities/overview.ts`). Makes the capability
distinction explicit per category — AI models, Company Brain, Skills, Web fetch
(available), Web search (required-but-unavailable until a search provider is
connected), Integrations/MCP, Agent tools — with status badges (connected /
available / needs-connection / not-set-up) and links to each capability's
workspace. Reuses the AI/search/skills/MCP registries; real counts.

**Goals (`/goals`)** — Operations & Goals: outcomes the workforce commits to
(`components/dashboard/goals-manager.tsx` over `lib/goals/engine.ts`). Each goal
shows progress (metric or task completion), deadline, owner, spend-vs-budget and
its decomposed tasks; `reviewGoals` on the cron tick drives ACHIEVED/MISSED. Under
the Operations sidebar group. See `docs/GOAL_ENGINE.md`.

**Interactive Virtual Office (`/office`)** — the workforce as a floor of
department "rooms" (`lib/office/floor.ts` + `components/dashboard/virtual-office.tsx`):
each department is a room holding its digital employees as desks, the Maestro
(conductor) gets its own room at the head. Every desk shows **real** state — live
presence (Agent.status), what the employee is doing right now (latest
TimelineEvent), live open-task load (Task grouped by agent) and completed count —
and links to inspect (`/agents/[id]`) or message (`/agents/[id]?tab=chat`) that
employee. Polls `/api/office/floor` so presence stays current without a reload.
No vanity state: empty rooms aren't drawn, and an employee with no recent
activity reads "Idle". Complements the `/command` radar (a single orbital cockpit)
with a spatial, department-grouped view; both reuse the same live agent data.

**Company Brain (`/knowledge`)** — the structured organizational knowledge the
workforce answers from (`components/dashboard/company-brain-manager.tsx` +
`lib/actions/company-brain.ts`, over `lib/knowledge/`). Added as a card on the
existing Knowledge page (no new sidebar item): add/edit/search knowledge, **review
and approve/reject agent-proposed items**, with scope/source/classification/version
badges and indexing status. See `docs/COMPANY_BRAIN.md`.

**Agent Inbox (`/inbox`)** — the unified "what needs you" (`lib/inbox/items.ts`):
aggregates pending **approvals** (Approval), pending **hires** (JobProposal DRAFT),
and **deliverables awaiting review** (AgentOutput READY) into one actionable list,
each item linking to where it's resolved (/approvals, /hire, /outputs). Real data,
no placeholder items. Under Command Center, beside Approvals.

**Business Deliverables (`/outputs`)** — the unified deliverables workspace
(`components/dashboard/outputs-hub.tsx`): every AgentOutput, filterable by type /
status / agent + free-text search, with the review lifecycle (approve / publish /
archive). Research reports surface their **evidence**: Key findings + Sources
(clickable links with retrieval dates) from `AgentOutput.metadata`. Improved, not
rebuilt.

**Performance & FinOps (`/performance`)** — real employee performance + cost
(`lib/perf/summary.ts`): per-employee verified actions (ActivityEvent), delivered
outputs (AgentOutput), completed/failed tasks (Agent counters), and settled spend
(UsageEvent), plus a company summary (spend this month, budget, totals). Every
value is sourced from a runtime row — no vanity metrics. Lives under the Finance
section.

**Interactive org structure (`/departments`)** — a live reporting tree
(`lib/org/structure.ts` + `components/dashboard/org-structure.tsx`): owner →
Maestro → managers → employees from `Agent.parentId`, each node showing
department + live status and linking to the employee profile; manager nodes show
their direct-report count. Not a static chart. Department management sits below
on the same page (no new sidebar item).

**Business Command Center (`/command`)** — the executive cockpit. Improved (not
rebuilt) with a real-data executive summary (`lib/command/state.ts` `ExecSummary`):
pending approvals, pending hires (JobProposal), deliverables awaiting review
(AgentOutput), open tasks, verified actions (ActivityEvent, 7d), and spend vs
budget — each tile links to its workspace. Beneath it, the existing live workforce
radar + Maestro console. All values are real operational data (no vanity metrics). Target workspaces per directive §7 (Business Command
Center · Interactive Virtual Office · Workforce Management · Interactive Org
Structure · Operations & Goals · Communications/Inbox · Knowledge & Capabilities ·
Business Deliverables · Business Modules · Performance & FinOps) are being mapped
onto these groups by **merging/tabbing**, not by adding a page per bullet. This
section is updated as each workspace lands (honest state only — no fake UI for
unimplemented logic).

## Page rationalization (KEEP / IMPROVE / MERGE / RELOCATE / REPLACE / REMOVE)

Classification is recorded here as pages are reviewed. Nothing is removed before
verifying its function, route links, APIs, DB/entitlement/permission dependencies,
and a complete, tested replacement — and never a Master-Vision feature "to simplify
the UI". (Table grows per review.)
