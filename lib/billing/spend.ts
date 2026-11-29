// ============================================================================
// Employee spend & tenant budget — read models for the UI (BZNSS 2.0 FinOps)
// ----------------------------------------------------------------------------
// Surfaces the metered spend an employee actually incurred (UsageEvent) and the
// tenant's remaining budget headroom (BudgetAccount) so the numbers the runtime
// reserves/settles are VISIBLE in the product, not just in the ledger. Money is
// integer micros end-to-end (1 unit = 1_000_000 micros); callers format.
// ============================================================================

import { db } from '@/lib/db';

export interface AgentSpend {
  settledMicros: number; // actual charged cost of settled calls
  reservedMicros: number; // in-flight reservations not yet settled
  periodMicros: number; // settled + reserved
  events: number;
  currency: string;
}

/** What one employee has cost, optionally since a date (e.g. start of month). */
export async function getAgentSpend(companyId: string, agentId: string, since?: Date): Promise<AgentSpend> {
  const rows = await db.usageEvent.findMany({
    where: { companyId, agentId, ...(since ? { createdAt: { gte: since } } : {}) },
    select: { status: true, retailMicros: true, estimatedMicros: true, currency: true },
  });
  let settled = 0;
  let reserved = 0;
  let currency = 'USD';
  for (const r of rows) {
    if (r.currency) currency = r.currency;
    if (r.status === 'SETTLED') settled += r.retailMicros || 0;
    else if (r.status === 'RESERVED') reserved += r.estimatedMicros || 0;
  }
  return { settledMicros: settled, reservedMicros: reserved, periodMicros: settled + reserved, events: rows.length, currency };
}

export interface TenantBudget {
  scope: string;
  limitMicros: number;
  reservedMicros: number;
  settledMicros: number;
  remainingMicros: number;
  currency: string;
}

/** The tenant's budget account (the scope the paid path reserves against). */
export async function getTenantBudget(companyId: string): Promise<TenantBudget | null> {
  const acct = await db.budgetAccount.findUnique({ where: { scope: `tenant:${companyId}` } });
  if (!acct) return null;
  const remaining = Math.max(0, acct.limitMicros - acct.reservedMicros - acct.settledMicros);
  return {
    scope: acct.scope,
    limitMicros: acct.limitMicros,
    reservedMicros: acct.reservedMicros,
    settledMicros: acct.settledMicros,
    remainingMicros: remaining,
    currency: acct.currency,
  };
}
