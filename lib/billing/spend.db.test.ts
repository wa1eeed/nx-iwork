// REAL Postgres validation of the spend/budget read models surfaced in the
// employee UI. Gated on TEST_DATABASE_URL (scripts/test-db.sh).

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { getAgentSpend, getTenantBudget } from './spend';

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

run('spend read models on real Postgres', () => {
  const CO = 'test-spend-co';
  const AG = 'test-spend-ag';
  const scope = `tenant:${CO}`;

  const cleanup = async () => {
    await db.usageEvent.deleteMany({ where: { companyId: CO } });
    await db.budgetAccount.deleteMany({ where: { scope } });
  };
  beforeAll(cleanup);
  afterAll(cleanup);
  beforeEach(cleanup);

  it('sums settled retail + reserved estimate for ONE agent (tenant-scoped)', async () => {
    await db.usageEvent.createMany({
      data: [
        { companyId: CO, agentId: AG, provider: 'anthropic', model: 'claude-sonnet-5-5', status: 'SETTLED', retailMicros: 30000, estimatedMicros: 40000, currency: 'USD' },
        { companyId: CO, agentId: AG, provider: 'anthropic', model: 'claude-sonnet-5-5', status: 'SETTLED', retailMicros: 20000, estimatedMicros: 20000, currency: 'USD' },
        { companyId: CO, agentId: AG, provider: 'anthropic', model: 'claude-sonnet-5-5', status: 'RESERVED', estimatedMicros: 15000, currency: 'USD' },
        { companyId: CO, agentId: 'other-agent', provider: 'anthropic', model: 'x', status: 'SETTLED', retailMicros: 99999, currency: 'USD' },
      ],
    });
    const s = await getAgentSpend(CO, AG);
    expect(s.settledMicros).toBe(50000);
    expect(s.reservedMicros).toBe(15000);
    expect(s.periodMicros).toBe(65000);
    expect(s.events).toBe(3); // the other agent's row is excluded
  });

  it('computes remaining tenant budget headroom (limit − reserved − settled)', async () => {
    await db.budgetAccount.create({
      data: { scope, limitMicros: 5_000_000, reservedMicros: 1_000_000, settledMicros: 500_000, currency: 'USD' },
    });
    const b = await getTenantBudget(CO);
    expect(b).not.toBeNull();
    expect(b!.remainingMicros).toBe(3_500_000);
    expect(b!.limitMicros).toBe(5_000_000);
  });

  it('returns null budget when the tenant has no account', async () => {
    expect(await getTenantBudget(CO)).toBeNull();
  });
});
