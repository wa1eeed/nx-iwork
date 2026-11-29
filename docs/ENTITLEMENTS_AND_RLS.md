# Entitlement Engine & Tenant Isolation (RLS) — BZNSS 2.0

> Status: living · Owner: Platform/Security · Related: `AGENTS.md`, Master Vision
> §27 (Entitlements) + §31 (Security/RLS). Two independent governance layers.

## Entitlement Engine (`lib/entitlements/engine.ts`, §27)

The company's **commercial plan** → numeric limits + feature entitlements,
**enforced server-side** at the choke points (never by hiding UI).

- The plan is `Company.plan` (a `PlanTier`); the `Plan` row carries the limits
  (`maxAgents`, `maxDepartments`, `maxMembers`, `maxProducts`, `maxServices`,
  `maxStorageBytes`) and feature flags (`allowCustomDomain`, `allowApiAccess`, …).
  `-1` = unlimited. `getEntitlements(companyId)` resolves them (safe fallback if a
  Plan row is missing).
- `checkSeat(companyId, resource)` → `{ allowed, limit, current, remaining }` for
  `agents | departments | members | products | services`. `requireSeat` throws an
  `EntitlementError` when over limit; `hasFeature`/`requireFeature` gate commercial
  features.
- **Enforced before creating:** `hrAgent.onboardAndDeployAgent` calls
  `requireSeat(companyId, 'agents')` first, so a hire that would exceed the plan is
  rejected server-side — the recruitment action and the Maestro's `create_agent`
  map the `EntitlementError` to an "upgrade your plan" message.

**Separation (§27):** these are *commercial* entitlements. They are kept separate
from the *engineering/config* module flags (`Company.hasEcommerce/hasServices/
hasBookings` = whether a module is switched on). Don't conflate them.

### Verified (RTM REQ-ENT-01)

GROWTH plan → agent limit 10, 9 used → `checkSeat` allowed (remaining 1). Dropping
the plan to FREE (limit 1) with 9 agents → `checkSeat.allowed = false` and
`requireSeat` **threw `EntitlementError`** (server rejects before creating) —
Acceptance G.

## Tenant isolation — RLS (§31)

RLS was already installed on ~27 tenant tables (`20260620170000_rls_policies`) +
`File`, with a **safe, permissive-when-unset** `tenant_isolation` policy:
`companyId = current_setting('app.current_tenant_id', true)` — allowed when the GUC
is NULL/empty. This slice extends the **same** pattern to the tables added since
(`20261129200000_rls_new_tables`): `KnowledgeItem`, `Goal`, `Webhook`,
`AgentOutput`, `JobProposal`, `UsageEvent`, `ActivityEvent`, `Wallet`,
`WalletTransaction`.

- **Adoption:** isolation is *enforced* for a query only inside a
  `withTenant(companyId, fn)` transaction (`lib/db-tenant.ts`), which runs
  `SET LOCAL app.current_tenant_id`. Un-wrapped queries keep working (permissive)
  and rely on the app-level `companyId` scoping as before — so adoption is
  incremental, no flag day.
- **FORCE** is set so the table *owner* role is also subject to the policy.

### Verified (RTM REQ-RLS-01)

With a **non-superuser** role and the GUC pinned to the wrong tenant, an unscoped
`SELECT count(*) FROM "KnowledgeItem"` returned **0** (blocked — Acceptance J); the
correct tenant returned its 7 rows; unpinned returned 7 (app unaffected).

> **Deployment caveat (honest):** PostgreSQL **superusers bypass RLS**. The local
> dev DB connects as `postgres` (superuser), so RLS does not constrain it there —
> enforcement applies when the app connects as a **non-superuser** role (the
> deployed config). The policies and the `withTenant` mechanism are proven; making
> RLS bite in every environment is a **deployment task**: run the app under a
> restricted DB role.

## Deferred / next

- Connect the app under a non-superuser DB role in the deployed environment so RLS
  is active there; adopt `withTenant` on the hot tenant read/write paths.
- Enforce the remaining seat limits (departments/members/products/services) +
  storage quota + feature gates at their choke points (the engine already covers
  them).
- Plan versioning / per-tenant overrides / enterprise custom plans (§27); a usage
  vs. limits display on `/subscription`.
