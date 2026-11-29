// Entitlement Engine (Master Vision §27): the company's commercial plan →
// numeric limits + feature entitlements, enforced server-side at the choke
// points (not by hiding UI). Commercial entitlements (this file) are kept
// SEPARATE from engineering/config module flags (Company.hasEcommerce/… —
// whether a module is turned on), per §27.
//
// The plan lives on Company.plan (a PlanTier); the Plan row carries the limits.
// A limit of -1 means unlimited.

import { db } from '@/lib/db';
import type { PlanTier } from '@prisma/client';

export type SeatResource = 'agents' | 'departments' | 'members' | 'products' | 'services';
export type PlanFeature = 'customDomain' | 'customBranding' | 'apiAccess' | 'n8nIntegration' | 'prioritySupport';

export interface Entitlements {
  tier: PlanTier;
  planName: string;
  limits: Record<SeatResource, number> & { storageBytes: number };
  features: Record<PlanFeature, boolean>;
}

// Safe defaults if a Plan row is missing (never crash a tenant on a config gap).
const FALLBACK: Omit<Entitlements, 'tier'> = {
  planName: 'Starter',
  limits: { agents: 2, departments: 2, members: 2, products: -1, services: -1, storageBytes: 5_368_709_120 },
  features: { customDomain: false, customBranding: false, apiAccess: false, n8nIntegration: false, prioritySupport: false },
};

export async function getEntitlements(companyId: string): Promise<Entitlements> {
  const company = await db.company.findUnique({ where: { id: companyId }, select: { plan: true } });
  const tier = (company?.plan ?? 'STARTER') as PlanTier;
  const plan = await db.plan.findUnique({ where: { tier } });
  if (!plan) return { tier, ...FALLBACK };
  return {
    tier,
    planName: plan.name,
    limits: {
      agents: plan.maxAgents,
      departments: plan.maxDepartments,
      members: plan.maxMembers,
      products: plan.maxProducts,
      services: plan.maxServices,
      storageBytes: Number(plan.maxStorageBytes),
    },
    features: {
      customDomain: plan.allowCustomDomain,
      customBranding: plan.allowCustomBranding,
      apiAccess: plan.allowApiAccess,
      n8nIntegration: plan.allowN8nIntegration,
      prioritySupport: plan.prioritySupport,
    },
  };
}

async function countResource(companyId: string, resource: SeatResource): Promise<number> {
  switch (resource) {
    case 'agents':
      return db.agent.count({ where: { companyId, status: { not: 'ARCHIVED' } } });
    case 'departments':
      return db.department.count({ where: { companyId } });
    case 'members':
      return db.user.count({ where: { companyId, role: { in: ['BUSINESS_OWNER', 'BUSINESS_MEMBER'] } } });
    case 'products':
      return db.product.count({ where: { companyId } });
    case 'services':
      return db.service.count({ where: { companyId } });
  }
}

export interface SeatCheck {
  allowed: boolean;
  limit: number; // -1 = unlimited
  current: number;
  remaining: number; // Infinity for unlimited
  tier: PlanTier;
}

// Can this company add one more of `resource`? Server-authoritative — call this
// BEFORE creating the row, and reject when `allowed` is false (Acceptance G).
export async function checkSeat(companyId: string, resource: SeatResource): Promise<SeatCheck> {
  const ent = await getEntitlements(companyId);
  const limit = ent.limits[resource];
  const current = await countResource(companyId, resource);
  if (limit < 0) return { allowed: true, limit: -1, current, remaining: Infinity, tier: ent.tier };
  return { allowed: current < limit, limit, current, remaining: Math.max(0, limit - current), tier: ent.tier };
}

export async function hasFeature(companyId: string, feature: PlanFeature): Promise<boolean> {
  const ent = await getEntitlements(companyId);
  return ent.features[feature];
}

// Thrown when a server-enforced limit/feature would be exceeded — callers map it
// to a user-facing "upgrade your plan" message.
export class EntitlementError extends Error {
  constructor(
    public readonly kind: 'seat_limit' | 'feature',
    public readonly detail: { resource?: SeatResource; feature?: PlanFeature; limit?: number; current?: number; tier?: PlanTier },
  ) {
    super(`entitlement:${kind}:${detail.resource ?? detail.feature ?? ''}`);
    this.name = 'EntitlementError';
  }
}

export async function requireSeat(companyId: string, resource: SeatResource): Promise<void> {
  const seat = await checkSeat(companyId, resource);
  if (!seat.allowed) {
    throw new EntitlementError('seat_limit', { resource, limit: seat.limit, current: seat.current, tier: seat.tier });
  }
}

export async function requireFeature(companyId: string, feature: PlanFeature): Promise<void> {
  if (!(await hasFeature(companyId, feature))) {
    throw new EntitlementError('feature', { feature });
  }
}
