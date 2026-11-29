# CLAUDE.md — Claude Code instructions for BZNSS 2.0

**Read [`AGENTS.md`](./AGENTS.md) first.** It is the shared engineering contract
(invariants, architecture boundaries, local dev/test, Definition of Done, Git /
migration / deployment rules, deferred external activation). This file only adds
Claude-Code-specific notes and does not repeat it.

## The one rule that governs the rest

The **Git repository is the source of truth**, not this chat or any private
memory. When you learn something that matters for future work, write it into the
repo (`AGENTS.md`, the `docs/` reference for that area, `docs/BZNSS_2.0_RTM.md`,
`CHANGELOG.md`), not only into a conversation or agent memory.

## Before you touch code

- Skim the relevant source-of-truth docs (see `AGENTS.md §1`) and the RTM entry
  for the area you're changing.
- Honor every invariant in `AGENTS.md §2` — they are enforced in the backend,
  not the UI.

## While working

- Extend the gateways (AI / Agent runtime / Search-Integration / Billing / HR) —
  never fork a duplicate credentials store, pricing system, or tool path.
- A new agent tool: add it to `lib/agent/tools.ts` (schema + def + `executeTool`
  case), classify it in `lib/agent/tool-policy.ts`, and TSDoc its contract.
- Local test DB on `:5440` (`scripts/test-db.sh`); never the deployed DB. After a
  Prisma model change, **restart `next dev`**. Do **not** `docker build` here.

## Definition of Done

Apply `AGENTS.md §5` to every slice/PR — including updating the affected docs +
RTM + CHANGELOG **in the same unit of work**, and never raising a requirement to
`VERIFIED_WORKING` without real evidence.

## Guardrails

Stay on `bznss-2.0`. **Never merge `main` or deploy** without the owner's
explicit approval. Never commit secrets. Keep the paid-test spend within the
owner's approved cap; no new paid subscriptions without approval. `Tavily`/`Brave`
are **deferred external activation** — fail closed, don't claim live success.
