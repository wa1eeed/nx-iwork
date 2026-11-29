# Skills Engine — BZNSS 2.0

> Status: living · Owner: AI/Runtime · Related: `AGENTS.md`, `docs/COMPANY_BRAIN.md`,
> Master Vision §13. The "how an employee does the work" axis (Knowledge = what it
> knows, Memory = what it remembers, **Skills = how it executes**).

## What exists, and what this extends

A `Skill` (authored on `/skills`, attached via `AgentSkill`) already granted an
agent a `promptTemplate` + extra `tools`. The Skills Engine makes a skill a
**structured procedure**, per Master Vision §13 (Instructions · Procedures ·
Expected Outputs · Validation Rules · Version), without a new table — it extends
the existing `Skill` model.

## The structured skill (`Skill`, extended)

- `promptTemplate` — the instructions (how to perform).
- `procedures` (Json) — **ordered steps** `[{ title, detail }]` the agent follows.
- `expectedOutput` — what a correct result looks like (shape/format).
- `validationRules` — checks the agent must satisfy before finishing.
- `version` — bumped on every edit.
- `tools` — tool ids the skill grants (unchanged; union with the agent's own).

## Compilation into execution (`lib/agent/core.ts` `skillPromptBlock`)

Each attached skill compiles into a rich block — `### مهارة: <name>` with the
instructions, numbered **procedure steps**, the **expected output**, and the
**validation rules** — not a single prompt line. It is injected the same way as
the memory and knowledge blocks, in all four runners (`run.ts`, `task.ts`,
`public-chat.ts`, `sandbox.ts`) because they share `loadAgentWithContext`. Knowledge
a skill relies on is served by the Context Engine (the Company Brain), so skills,
knowledge and memory compose at the turn. The skill's tools are granted via
`skillToolIds`.

## Authoring UI (`components/dashboard/skills-manager.tsx`)

The `/skills` editor gained a **procedure builder** (add/remove ordered steps),
**expected output** and **validation rules** fields, with a version indicator and
step count on each skill card. Attaching to agents and the tool-grant picker are
unchanged.

## Governance

Skills grant only recognised built-in tools (`cleanTools`) — a skill can't grant
an unknown tool, and MCP tools still require the agent's `use_mcp` grant. A skill
changes behaviour and tool access, never a company fact or a permission the owner
didn't set.

## Acceptance evidence (RTM REQ-SKILL-01)

Authored "Short marketing post" (3 procedure steps + expected output + validation)
on `/skills`, attached to Sara M. (Claude Sonnet 5.5). Asked for a post: she
followed the steps (Hook → Value → CTA), produced the exact format (3 lines + 3
hashtags), and **self-validated** ("~150 chars < 280, 3 hashtags, clear CTA"). ✔
live.

## Deferred / next (Master Vision §13)

- Central **Tool Registry** (Input/Output schema · required permissions · business
  validation · side-effect class · idempotency · timeout · cost · approval ·
  verification · audit) replacing ad-hoc `tools.ts` — large, separate milestone.
- Skill marketplace (global `companyId = null` skills to adopt) + SKILL.md import.
- Per-skill knowledge pinning (`knowledgeRefs`) and skill evaluation/metrics.
- Skill scope/dependencies/configuration.
