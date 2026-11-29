# Central Tool Registry — BZNSS 2.0

> Status: living · Owner: AI/Runtime · Related: `AGENTS.md`, Master Vision §13,
> `docs/COMPANY_BRAIN.md` (search tools), `docs/ENTITLEMENTS_AND_RLS.md`. The
> single read surface for every built-in tool's contract.

## Principle — assemble, don't duplicate

The registry (`lib/agent/tool-registry.ts`) is the **single source of truth** for a
tool's full contract, but it does **not re-declare** anything. It assembles each
definition from the authoritative sub-sources:

| Field group | Authoritative source |
|---|---|
| input schema, description | `AGENT_TOOLS` (`lib/agent/tools.ts`) |
| side-effect, sensitivity | `classifyTool` (`lib/agent/tool-policy.ts`) |
| module / privilege gate | `moduleGateFor` (`lib/agent/tools.ts`) |
| display group / label | `TOOL_CATALOG` (`lib/agent/tool-labels.ts`) |

and layers the remaining §13 metadata (version, risk, data classification,
approval, autonomy levels, timeout, retry, idempotency, cost model, verification,
evidence, audit level, integration deps, entitlement, tenant scope, availability)
— derived from the classification with a few explicit overrides (PII tools →
CONFIDENTIAL; `web_search`/`web_fetch` cost + deps; `create_agent`/`propose_hire` →
`agents` entitlement). **Definition is separate from execution:** the handler
stays `executeTool`, gated by the Policy Gate / Tool Gateway — the registry never
executes anything, and no tool bypasses the gateway.

`getToolDefinition(id)` / `getToolRegistry()` / `toolRegistryStats()`.

## Capability discovery (§4) — `lib/agent/tool-discovery.ts`

`discoverTools(companyId)` returns each registry tool with a real **status** —
`ready` · `module_off` · `integration_missing` · `entitlement_limited` ·
`privileged` — by combining the registry with the company's modules, connected
integrations (search provider / MCP) and entitlements. So nothing is presented as
ready-to-run just because its name is in the catalog (the §4 rule). HR / the
Maestro's `create_agent` and the tenant capability UI consume this.

## Super-Admin UX — `/admin/tools`

Read-only catalog (under the AI Gateway nav): counts (tools / writes / sensitive /
confidential / high-risk), and per tool its id, version, description, side-effect,
risk, data classification, gate, approval, verification, audit, cost, idempotency,
integration deps and entitlement. No handler code or secrets are shown. Changing a
sensitive tool's security classification from the UI is **not** supported (it would
need governed review) — classification lives in `tool-policy.ts`.

## Acceptance evidence (RTM REQ-TOOLREG-01)

Eval + live: the registry covers all **34** built-in tools; its side-effect +
sensitivity match `tool-policy` with **0 mismatches** (single source); sample
contracts are correct (`create_agent` write/HIGH/privileged/approval/ent=agents;
`find_customer` read/CONFIDENTIAL; `web_search` deps=[search]); `discoverTools`
returned 25 ready / 4 module-off / 4 privileged / 1 integration-missing
(`web_search` → needs a search provider). `/admin/tools` rendered the catalog live.

## Deferred / next

- **MCP tools in the registry** (§14): when the MCP server lands, MCP tools resolve
  through the same registry + gateway (sideEffect `external`), never a separate
  execution path.
- Dynamic per-tool availability toggles + usage/health/audit views in the admin UI.
- `report_goal_progress` and other new tools register automatically (they already
  flow through AGENT_TOOLS + tool-policy, so the registry picks them up).
