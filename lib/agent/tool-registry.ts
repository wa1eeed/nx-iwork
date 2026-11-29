// Central Tool Registry (Master Vision §13) — the single READ surface for every
// internal tool's full contract. It does NOT re-declare contracts: it ASSEMBLES
// each tool's definition from the authoritative sub-sources —
//   • input schema + description → AGENT_TOOLS (lib/agent/tools.ts)
//   • side-effect + sensitivity → classifyTool (lib/agent/tool-policy.ts)
//   • module/privilege gate      → moduleGateFor (lib/agent/tools.ts)
//   • display group/label        → TOOL_CATALOG (lib/agent/tool-labels.ts)
// — and layers the remaining §13 metadata (version, risk, classification,
// approval, autonomy, timeout, retry, idempotency, cost, verification, evidence,
// audit, integration deps, entitlement, availability). Definition is separate
// from execution: the handler stays `executeTool`, gated by the Policy Gate /
// Tool Gateway — the registry never executes anything.

import { AGENT_TOOLS, moduleGateFor, type ToolGate } from './tools';
import { classifyTool } from './tool-policy';
import { TOOL_CATALOG } from './tool-labels';
import type { SideEffectClass } from '@/lib/runtime/policy-gate';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type DataClassification = 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL';
export type AutonomyLevel = 'SUGGEST' | 'ASK' | 'AUTOPILOT';
export type CostModel = 'free' | 'ai' | 'search' | 'external';

export interface ToolDefinition {
  id: string;
  label: string;
  description: string;
  category: string;
  version: number;
  inputSchema: unknown;
  sideEffect: SideEffectClass;
  sensitive: boolean;
  readWrite: 'read' | 'write' | 'none';
  riskLevel: RiskLevel;
  dataClassification: DataClassification;
  approvalRequired: boolean; // gated when the matching guardrail is enabled
  autonomyLevels: AutonomyLevel[];
  gate: ToolGate;
  idempotent: boolean;
  timeoutMs: number;
  retryPolicy: 'none' | 'backoff';
  costModel: CostModel;
  verification: 'none' | 'read_back' | 'evidence';
  evidenceRequired: boolean;
  auditLevel: 'standard' | 'elevated';
  integrationDeps: string[];
  entitlement: string | null;
  tenantScope: 'tenant';
  availability: 'available' | 'deprecated';
}

// Tools that touch customer PII → CONFIDENTIAL data classification.
const PII_TOOLS = new Set([
  'find_customer', 'list_customers', 'list_bookings', 'create_lead', 'update_lead',
  'create_booking', 'update_booking', 'set_booking_staff', 'create_order',
]);
// Integration dependencies by tool (empty = none).
const INTEGRATION_DEPS: Record<string, string[]> = {
  web_search: ['search'],
  web_fetch: ['http'],
  use_mcp: ['mcp'],
};
// Cost model overrides (most tools are free DB ops).
const COST: Record<string, CostModel> = {
  web_search: 'search',
  web_fetch: 'external',
};
// Entitlement requirement overrides (seat/feature the Entitlement Engine enforces).
const ENTITLEMENT: Record<string, string> = {
  create_agent: 'agents',
  propose_hire: 'agents',
};

const groupFor = (id: string): string => TOOL_CATALOG.find((t) => t.id === id)?.group ?? 'other';
const labelFor = (id: string): string => TOOL_CATALOG.find((t) => t.id === id)?.label ?? id;

export function getToolDefinition(id: string): ToolDefinition | null {
  const tool = AGENT_TOOLS.find((t) => t.name === id);
  if (!tool) return null;
  const meta = classifyTool(id); // authoritative side-effect + sensitivity
  const sideEffect = meta.sideEffect;
  const sensitive = meta.sensitive ?? false;
  const readWrite: ToolDefinition['readWrite'] = sideEffect === 'read' ? 'read' : sideEffect === 'none' ? 'none' : 'write';
  const isWrite = readWrite === 'write';

  return {
    id,
    label: labelFor(id),
    description: tool.description,
    category: groupFor(id),
    version: 1,
    inputSchema: tool.parameters,
    sideEffect,
    sensitive,
    readWrite,
    riskLevel: sensitive ? 'HIGH' : isWrite ? 'MEDIUM' : 'LOW',
    dataClassification: PII_TOOLS.has(id) ? 'CONFIDENTIAL' : 'INTERNAL',
    approvalRequired: sensitive,
    autonomyLevels: isWrite ? ['ASK', 'AUTOPILOT'] : ['SUGGEST', 'ASK', 'AUTOPILOT'],
    gate: moduleGateFor(id),
    idempotent: !isWrite, // reads are idempotent; writes are made safe-to-retry by the idempotency layer
    timeoutMs: id === 'web_fetch' || id === 'web_search' ? 20_000 : 30_000,
    retryPolicy: COST[id] ? 'backoff' : 'none',
    costModel: COST[id] ?? 'free',
    verification: sensitive ? 'evidence' : isWrite ? 'read_back' : 'none',
    evidenceRequired: isWrite,
    auditLevel: sensitive ? 'elevated' : 'standard',
    integrationDeps: INTEGRATION_DEPS[id] ?? [],
    entitlement: ENTITLEMENT[id] ?? null,
    tenantScope: 'tenant',
    availability: 'available',
  };
}

// The whole registry (every built-in tool), the single source of truth for
// catalog/discovery/UX. MCP tools are added per-company at runtime; they carry
// sideEffect 'external' and run through the same gateway.
export function getToolRegistry(): ToolDefinition[] {
  return AGENT_TOOLS.map((t) => getToolDefinition(t.name)!).filter(Boolean);
}

export function toolRegistryStats(): {
  total: number;
  byCategory: Record<string, number>;
  byRisk: Record<RiskLevel, number>;
  writes: number;
  sensitive: number;
  confidential: number;
} {
  const reg = getToolRegistry();
  const byCategory: Record<string, number> = {};
  const byRisk: Record<RiskLevel, number> = { LOW: 0, MEDIUM: 0, HIGH: 0 };
  let writes = 0, sensitive = 0, confidential = 0;
  for (const t of reg) {
    byCategory[t.category] = (byCategory[t.category] ?? 0) + 1;
    byRisk[t.riskLevel] += 1;
    if (t.readWrite === 'write') writes += 1;
    if (t.sensitive) sensitive += 1;
    if (t.dataClassification === 'CONFIDENTIAL') confidential += 1;
  }
  return { total: reg.length, byCategory, byRisk, writes, sensitive, confidential };
}
