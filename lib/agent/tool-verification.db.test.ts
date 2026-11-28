// PR-B — REAL Postgres validation of evidence-based completion (§18 / owner §2).
// Gated on TEST_DATABASE_URL (scripts/test-db.sh). Proves tenant-scoped read-after-
// write on actual Postgres: a real row verifies; a ghost id, an id under ANOTHER
// tenant, or a core-field mismatch does NOT verify (fabrication guard).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { verifyToolExecution } from "./tool-verification";

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;
const ok = (data: unknown) => JSON.stringify({ ok: true, data });

run("PR-B evidence verification on real Postgres", () => {
  let db: PrismaClient;
  const sfx = Math.random().toString(36).slice(2, 8);
  let coA = "";
  let coB = "";
  let custA = "";
  const NAME = "عميل حقيقي";

  beforeAll(async () => {
    db = new PrismaClient({ datasources: { db: { url } } });
    const a = await db.company.create({ data: { name: "CoA", slug: `verif-a-${sfx}` }, select: { id: true } });
    const b = await db.company.create({ data: { name: "CoB", slug: `verif-b-${sfx}` }, select: { id: true } });
    coA = a.id;
    coB = b.id;
    const cust = await db.customer.create({ data: { companyId: coA, name: NAME }, select: { id: true } });
    custA = cust.id;
  });

  afterAll(async () => {
    await db.customer.deleteMany({ where: { companyId: { in: [coA, coB] } } });
    await db.company.deleteMany({ where: { id: { in: [coA, coB] } } });
    await db.$disconnect();
  });

  it("verifies a real record read back within its tenant", async () => {
    const r = await verifyToolExecution("create_lead", ok({ customer: { id: custA, name: NAME } }), { companyId: coA, agentId: "ag" });
    expect(r.state).toBe("verified");
    expect(r.evidenceId).toBe(custA);
  });

  it("does NOT verify a ghost id", async () => {
    const r = await verifyToolExecution("create_lead", ok({ customer: { id: "does-not-exist" } }), { companyId: coA, agentId: "ag" });
    expect(r.state).toBe("executed_but_unverified");
  });

  it("does NOT verify an id that belongs to ANOTHER tenant (tenant-scoped read)", async () => {
    const r = await verifyToolExecution("create_lead", ok({ customer: { id: custA, name: NAME } }), { companyId: coB, agentId: "ag" });
    expect(r.state).toBe("executed_but_unverified");
  });

  it("does NOT verify when the core field mismatches the operation", async () => {
    const r = await verifyToolExecution("create_lead", ok({ customer: { id: custA, name: "اسم مختلف" } }), { companyId: coA, agentId: "ag" });
    expect(r.state).toBe("executed_but_unverified");
  });
});
