// Capability discovery (Master Vision §4): the real status of each registry tool
// for a company — so nothing is presented as ready-to-run just because its name is
// in the catalog. Combines the Tool Registry with the company's modules,
// integrations and entitlements.

import { db } from '@/lib/db';
import { getToolRegistry, type ToolDefinition } from './tool-registry';
import { listSearchCredentials } from '@/lib/ai/provider-credentials';
import { checkSeat } from '@/lib/entitlements/engine';

export type ToolStatus =
  | 'ready' // module on, integrations connected, entitled — usable now
  | 'module_off' // the business module this tool needs is not enabled
  | 'integration_missing' // needs an external integration that isn't connected
  | 'entitlement_limited' // the plan limit for what it creates is reached
  | 'privileged'; // workforce-management tool — granted explicitly only (Maestro)

export interface ToolAvailability {
  tool: ToolDefinition;
  status: ToolStatus;
  reason?: string;
}

export async function discoverTools(companyId: string): Promise<ToolAvailability[]> {
  const registry = getToolRegistry();
  const [company, objectTypes, searchCreds, mcpCount, agentSeat] = await Promise.all([
    db.company.findUnique({ where: { id: companyId }, select: { hasEcommerce: true, hasServices: true, hasBookings: true } }),
    db.objectType.count({ where: { companyId } }),
    listSearchCredentials(),
    db.mcpServer.count({ where: { companyId } }).catch(() => 0),
    checkSeat(companyId, 'agents'),
  ]);
  const hasEcommerce = company?.hasEcommerce ?? false;
  const hasServices = company?.hasServices ?? false;
  const hasBookings = company?.hasBookings ?? false;
  const hasObjects = objectTypes > 0;
  const searchConnected = searchCreds.some((c) => (c.configured && c.enabled) || c.envFallback);

  return registry.map((tool): ToolAvailability => {
    // Module gate.
    if (tool.gate === 'privileged') return { tool, status: 'privileged', reason: 'granted to the conductor / explicit allow-list only' };
    if (tool.gate === 'sales' && !hasEcommerce && !hasServices) return { tool, status: 'module_off', reason: 'needs e-commerce or services' };
    if (tool.gate === 'bookings' && !hasBookings) return { tool, status: 'module_off', reason: 'needs the bookings module' };
    if (tool.gate === 'objects' && !hasObjects) return { tool, status: 'module_off', reason: 'needs a defined Business Object type' };

    // Integration dependencies.
    if (tool.integrationDeps.includes('search') && !searchConnected) return { tool, status: 'integration_missing', reason: 'needs a connected search provider' };
    if (tool.integrationDeps.includes('mcp') && mcpCount === 0) return { tool, status: 'integration_missing', reason: 'needs a connected MCP server' };

    // Entitlement (seat) limits.
    if (tool.entitlement === 'agents' && !agentSeat.allowed) return { tool, status: 'entitlement_limited', reason: `agent seat limit reached (${agentSeat.current}/${agentSeat.limit})` };

    return { tool, status: 'ready' };
  });
}
