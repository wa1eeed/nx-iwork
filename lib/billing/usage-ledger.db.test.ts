// PR-FIN-02 — REAL Postgres validation of the usage ledger + ATOMIC budget
// reservation (owner: "ربط Persistent Usage Ledger وAtomic Budget Reservation ...
// قبل أي اختبار مدفوع"). Gated on TEST_DATABASE_URL (scripts/test-db.sh).

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { db } from "@/lib/db";
import {
  ensureBudget,
  reserveBudget,
  settleBudget,
  releaseBudget,
  recordUsage,
  costOf,
} from "./usage-ledger";
import { addModelPrice } from "./pricing-catalog";
import { toMicros } from "@/lib/runtime/pricing";

const url = process.env.TEST_DATABASE_URL;
const run = url ? describe : describe.skip;

run("PR-FIN-02 usage ledger + budget on real Postgres", () => {
  const CO = "test-fin-co";
  const PROV = "test-prov";
  const scope = "test:fin-exp";

  const cleanup = async () => {
    await db.budgetAccount.deleteMany({ where: { scope: { startsWith: "test:" } } });
    await db.usageEvent.deleteMany({ where: { companyId: CO } });
    await db.modelPrice.deleteMany({ where: { provider: PROV } });
  };
  beforeAll(cleanup);
  afterAll(cleanup);
  beforeEach(cleanup);

  it("reserves within the limit and refuses over it", async () => {
    await ensureBudget(scope, 100);
    expect((await reserveBudget(scope, 60)).ok).toBe(true);
    const over = await reserveBudget(scope, 60); // 60+60 > 100
    expect(over.ok).toBe(false);
    expect(over.reason).toBe("over_budget");
  });

  it("CONCURRENT reservations can never exceed the limit (atomic)", async () => {
    await ensureBudget(scope, 100);
    const results = await Promise.all(Array.from({ length: 5 }, () => reserveBudget(scope, 40)));
    const okCount = results.filter((r) => r.ok).length;
    expect(okCount).toBe(2); // only 2×40=80 fit under 100; the DB serialized the rest
    const acct = await db.budgetAccount.findUnique({ where: { scope } });
    expect(acct!.reservedMicros).toBe(80);
  });

  it("settles a reservation (reserved→settled) and accounts for it", async () => {
    await ensureBudget(scope, 100);
    await reserveBudget(scope, 50);
    await settleBudget(scope, 50, 30); // actual was cheaper
    const acct = await db.budgetAccount.findUnique({ where: { scope } });
    expect(acct!.reservedMicros).toBe(0);
    expect(acct!.settledMicros).toBe(30);
    // 30 settled → a 71 reserve would exceed 100, a 70 fits
    expect((await reserveBudget(scope, 71)).ok).toBe(false);
    expect((await reserveBudget(scope, 70)).ok).toBe(true);
  });

  it("releases a reservation on failure", async () => {
    await ensureBudget(scope, 100);
    await reserveBudget(scope, 50);
    await releaseBudget(scope, 50);
    const acct = await db.budgetAccount.findUnique({ where: { scope } });
    expect(acct!.reservedMicros).toBe(0);
  });

  it("usage ledger is idempotent on idempotencyKey (no double-charge)", async () => {
    const ctx = { companyId: CO, provider: PROV, model: "m", idempotencyKey: "u-1" };
    await recordUsage(ctx, { status: "SETTLED", referenceCostMicros: 10, retailMicros: 20 });
    await recordUsage(ctx, { status: "SETTLED", referenceCostMicros: 10, retailMicros: 20 });
    const rows = await db.usageEvent.findMany({ where: { companyId: CO, idempotencyKey: "u-1" } });
    expect(rows.length).toBe(1);
  });

  it("costs a call from the documented catalog (reference + retail)", async () => {
    await addModelPrice({
      provider: PROV,
      model: "m",
      inputMicrosPer1M: toMicros(3),
      outputMicrosPer1M: toMicros(15),
      retailMarkupBps: 20000, // 2.0x
      pricingVersion: "v1",
    });
    const c = await costOf(PROV, "m", { inputTokens: 1_000_000, outputTokens: 1_000_000 });
    expect(c).not.toBeNull();
    expect(c!.referenceMicros).toBe(toMicros(18)); // 3 + 15
    expect(c!.retailMicros).toBe(toMicros(36)); // ×2
  });

  it("costOf returns null when no price is on file (refuse, don't guess)", async () => {
    expect(await costOf(PROV, "no-price-model", { inputTokens: 1, outputTokens: 1 })).toBeNull();
  });
});
