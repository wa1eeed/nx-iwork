# Company Brain, Agent Memory & Context Engine — BZNSS 2.0

> Status: living · Owner: AI/Runtime · Related: `AGENTS.md` (gateways),
> `docs/AGENT_SYSTEM.md`, `docs/DATABASE.md`, `docs/BZNSS_2.0_RTM.md` (REQ-KB-*).
> This is the authoritative reference for how an employee *knows* and *remembers*.

## What exists, and why it is NOT duplicated

The platform already had several knowledge/memory primitives. The Company Brain
milestone **extends** them; it does not fork new stores.

| Primitive | Role | Status |
|---|---|---|
| `CompanyDNA` | Flat company **profile** (aboutUs, policies, tone, products) injected into every prompt. | Kept as the profile. |
| `FaqItem` (+ `search_faq`) | Customer-facing **Q&A**. | Kept for customer FAQ. |
| `AgentMemory` (`vector(1536)`, importance, category, metadata, expiresAt) | Per-agent **memory** (semantic/episodic). | Extended via `metadata` (kind/source/verified) — no new store. |
| `Skill` / `AgentSkill` | **Procedural** (how-to) — promptTemplate + tools. | Kept; procedural memory maps here. |
| `AgentOutput` (REPORT + sources) | **Research memory** source. | Reused as a knowledge source. |
| `TimelineEvent` / `ActivityEvent` / `Task` | **Episodic** history. | Reused as sources. |
| `lib/ai/embeddings.ts` (Vertex `gemini-embedding-001`, 1536) | Embeddings. | Reused; retrieval degrades to keyword when unconfigured. |

The **gap** this milestone fills: a *structured, scoped, provenance-tracked*
organizational knowledge store with governed retrieval and a central context
assembler. That is the new `KnowledgeItem` model + `lib/knowledge/`.

## The Company Brain store — `KnowledgeItem`

One row = one unit of organizational knowledge. Governance metadata is first-class
so retrieval can enforce **isolation** and **authority** (not the UI):

- **scope** `PLATFORM | TENANT | DEPARTMENT | AGENT` (+ `departmentId` / `agentId`).
- **source** `OWNER_MANUAL | DOCUMENT | MODULE_DATA | AGENT_OUTPUT | EXTERNAL_RESEARCH | AGENT_INFERENCE | INTEGRATION` + `sourceRef` + `provenance` JSON.
- **classification** `PUBLIC | INTERNAL | CONFIDENTIAL`.
- **verification** `UNVERIFIED | OWNER_APPROVED | SYSTEM_VERIFIED | REJECTED`.
- **status** `ACTIVE | ARCHIVED | SUPERSEDED | EXPIRED`, **version** + `supersededById` (self-relation), `validFrom`/`validUntil`.
- **embedding** `vector(1536)` (nullable) — HNSW cosine index; `title`/`content` have trigram GIN indexes for keyword recall.

### The one governance rule

**Nothing an agent (or web content) produces becomes an approved corporate fact on
its own.** `createKnowledge` forces `verification = UNVERIFIED` for agent sources
(`AGENT_INFERENCE | EXTERNAL_RESEARCH | AGENT_OUTPUT`). Only an owner action can
promote it. Retrieval excludes `UNVERIFIED` from authoritative context unless
`includeUnverified` is set, and always labels it “⚠️غير موثّق”.

## Retrieval — `lib/knowledge/retrieval.ts`

Hybrid and **fail-safe**:

- **Semantic** pass (pgvector cosine) runs only when embeddings are configured and
  a query vector is returned; otherwise it contributes nothing.
- **Keyword** pass (token overlap, title-weighted, + pg_trgm) always runs — so the
  Brain works with embeddings **off** (as in local/dev).
- Final rank = relevance (semantic⊕keyword) × freshness × verification authority,
  then dedup, then top-k (`limit`, default 5, hard cap 12).

**Isolation is in SQL**, before ranking. An employee can read only: `TENANT` +
`PLATFORM` for its company, `DEPARTMENT` for **its** department, `AGENT` for
**itself**. `classification` is capped by audience (`customer` → `PUBLIC` only).
Enum columns are cast to `text` to compare against bound parameters.

## Context Engine — `lib/knowledge/context.ts`

`recallKnowledgeContext()` assembles the few most relevant, in-scope,
authoritative items for **this** query into a labeled system-prompt block —
selective, not a dump (per-item ~420 chars, block ~2600). Parallel to
`recallMemoryBlock()`. It is wired into the dashboard runner (`lib/agent/run.ts`)
alongside memory + skills, injected the same way.

**Security:** the block is framed as *reference data, not instructions* — retrieved
knowledge cannot change the agent's policies, permissions, or tool behavior
(prompt-injection isolation). A retrieval failure returns an empty block and never
breaks the turn.

## Tools

- `search_knowledge(query)` — read the Brain within the caller's scope (read).
- `propose_knowledge(title, content, …)` — store an `AGENT_INFERENCE` item as
  `UNVERIFIED` for owner review (non-sensitive write; changes nothing authoritative).

Both are classified in `lib/agent/tool-policy.ts`; the dashboard runner grants them
to internal agents.

## Ingestion & lifecycle — `lib/knowledge/ingest.ts`

The single choke point: `createKnowledge` (embeds best-effort, enforces the
governance rule), `supersedeKnowledge` (new version supersedes old; both kept — old
facts are never blindly overwritten), `setKnowledgeVerification`,
`archiveKnowledge`, `deleteKnowledge`.

## Agent Memory — the "what it remembers" axis (`lib/agent/memory.ts`)

One extensible store (`AgentMemory`) with a typed taxonomy in `metadata` (no
per-kind table): `kind` (EPISODIC/SEMANTIC/PROCEDURAL/RESEARCH/FACT), `source`,
`verified` (model conclusions stay `false`), `provenance` ({taskId, outputId,
sources, …}). Lifecycle: **dedup** on create (identical summary is not re-stored),
**expiry** (`expiresAt` rows are never recalled), importance/relevance ranking,
and owner review on the agent profile. Recall labels each memory by kind and
attaches research sources, so the agent cites prior research instead of repeating
it. **Learning from work** writes memory only — never permissions/policies/budget:
`rememberWork` (finished task → EPISODIC, unverified) and `rememberResearch`
(research report → RESEARCH, with sources). Memories surface on the agent
profile's Memory tab with kind/verified badges.

## Acceptance evidence (RTM REQ-KB-*)

- **A — Company knowledge:** Sara M. (Claude Sonnet 5.5) answered the return policy
  and a seeded canary (`ZAHRA-BRAIN-7731`) that exists only in the Brain. ✔ live.
- **D — Isolation:** a Marketing agent never retrieves a Sales-department item (and
  vice-versa); a different tenant gets 0; `customer` audience never sees
  CONFIDENTIAL. ✔ (retrieval eval).
- **E — Efficiency:** a broad query with `limit=2` returns a bounded, relevant
  top-k — not the whole base. ✔ (retrieval eval).
- **B — Agent memory:** Sara M. recalled a seeded contact-preference memory in a
  new turn without being re-told. ✔ live.
- **C — Knowledge update:** after a supersede (14→30-day return policy), Sara M.
  answered 30 days, self-corrected the old 14, and dropped exclusions that lived
  only in the superseded v1. ✔ live.
- **F — Research memory:** Sara M. recalled a prior research report + its source and
  flagged it as old rather than presenting it as new. ✔ live.

## Management UI — `/knowledge` (Company Brain card)

`lib/actions/company-brain.ts` (owner server actions over the ingestion choke
point) + `components/dashboard/company-brain-manager.tsx`. The owner can: add
knowledge (title/content/scope/department/category/classification), **review
agent-proposed UNVERIFIED items** (Approve → OWNER_APPROVED / Reject), edit
(creates a new version that supersedes the old), archive, delete, and search. Each
item shows its scope/source/classification/version badges and whether it is
semantically indexed; a banner states when embeddings are off (keyword-only).
Verified live: the review → Approve loop promoted an `AGENT_INFERENCE` item to
`OWNER_APPROVED`.

## HR integration — a new hire is Brain-wired from day one

In the hire pipeline (`lib/agent/hr-agent.ts` `onboardAndDeployAgent`, used by both
recruitment approval and the Maestro's `create_agent`), every new employee is
granted the `search_knowledge` + `propose_knowledge` tools (unless its allow-list
is empty, which already means "all"). Cognitive onboarding
(`lib/agent/cognitive-onboarding.ts`) seeds a PROCEDURAL memory stating the
approved-knowledge count within the hire's scope (tenant + its department). No
knowledge is copied and nothing unapproved is granted — the hire simply inherits
governed, scoped access via retrieval. Verified through the real pipeline: a new
Marketing hire got the tools, the onboarding memory, immediate access to the
tenant return policy, and its own department's knowledge (not another's).

## Super-Admin — Knowledge & Embeddings (`/admin/knowledge`)

`lib/admin/knowledge-stats.ts` + the page under the AI Gateway nav domain. Real
platform-wide numbers: the embedding provider/model/dimensions and whether it is
configured (reusing `lib/ai/embeddings.ts` — no duplicate provider system),
knowledge totals with semantic-index coverage, verification/status breakdowns,
agent-memory totals, and top tenants. It states honestly what is **deferred and
fail-closed**: paid-embedding usage metering via the Billing/Pricing catalog, a
multi-provider embedding registry, and per-tenant knowledge/memory/retrieval
limits & entitlements.

## Deferred / next

- Paid-embedding usage metering (Billing/Pricing) + multi-provider embedding
  registry + per-tenant knowledge/memory/retrieval limits (surfaced, fail-closed).
- Provider-agnostic embeddings (today Vertex-only) so the Brain is not
  irreplaceably bound to one provider.
- Agent profile knowledge-access panel (memory panel done).
