// REAL Postgres validation of the Agent Activity hub (GATEWAY events) that
// executeVerified writes for every employee WRITE. Gated on TEST_DATABASE_URL.

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { emitAgentActivity } from './activity';

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

run('agent activity hub on real Postgres', () => {
  const CO = 'test-act-co';
  const AG = 'test-act-ag';

  const cleanup = async () => {
    await db.activityEvent.deleteMany({ where: { companyId: CO } });
  };
  beforeAll(cleanup);
  afterAll(cleanup);
  beforeEach(cleanup);

  it('logs a GATEWAY event for a verified write, with actor + evidence', async () => {
    await emitAgentActivity({ ctx: { companyId: CO, agentId: AG }, tool: 'create_lead', state: 'verified', evidenceId: 'cust_123' });
    const rows = await db.activityEvent.findMany({ where: { companyId: CO } });
    expect(rows).toHaveLength(1);
    expect(rows[0].source).toBe('GATEWAY');
    expect(rows[0].actorType).toBe('AGENT');
    expect(rows[0].actorId).toBe(AG);
    expect(rows[0].entityType).toBe('customer');
    expect(rows[0].entityId).toBe('cust_123');
    expect(rows[0].decision).toBe('verified');
  });

  it('dedupes a re-emitted verified write (same evidence id)', async () => {
    const p = { ctx: { companyId: CO, agentId: AG }, tool: 'create_task', state: 'verified', evidenceId: 'task_9' } as const;
    await emitAgentActivity(p);
    await emitAgentActivity(p);
    const rows = await db.activityEvent.findMany({ where: { companyId: CO, entityId: 'task_9' } });
    expect(rows).toHaveLength(1);
  });

  it('skips reads (tools with no write-entity mapping)', async () => {
    await emitAgentActivity({ ctx: { companyId: CO, agentId: AG }, tool: 'search_catalog', state: 'verified' });
    const rows = await db.activityEvent.findMany({ where: { companyId: CO } });
    expect(rows).toHaveLength(0);
  });
});
