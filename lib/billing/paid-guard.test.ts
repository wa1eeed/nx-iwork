import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({ db: { budgetAccount: { findUnique: vi.fn() } } }));
vi.mock("./pricing-catalog", () => ({ loadModelPrice: vi.fn() }));

import { requirePaidBilling } from "./paid-guard";
import { db } from "@/lib/db";
import { loadModelPrice } from "./pricing-catalog";

const base = { companyId: "co_1", providerId: "anthropic", model: "claude-sonnet-5-5" };

beforeEach(() => {
  vi.mocked(loadModelPrice as any).mockReset();
  vi.mocked(db.budgetAccount.findUnique as any).mockReset();
});

describe("requirePaidBilling — fail-closed", () => {
  it("refuses when there is no documented price", async () => {
    vi.mocked(loadModelPrice as any).mockResolvedValue(null);
    const r = await requirePaidBilling(base);
    expect(r.ok).toBe(false);
    expect((r as any).reason).toBe("no_price");
  });

  it("refuses when no budget account exists for the scope", async () => {
    vi.mocked(loadModelPrice as any).mockResolvedValue({ pricingVersion: "v1" });
    vi.mocked(db.budgetAccount.findUnique as any).mockResolvedValue(null);
    const r = await requirePaidBilling(base);
    expect((r as any).reason).toBe("no_budget");
  });

  it("refuses when the budget is already exhausted", async () => {
    vi.mocked(loadModelPrice as any).mockResolvedValue({ pricingVersion: "v1" });
    vi.mocked(db.budgetAccount.findUnique as any).mockResolvedValue({ limitMicros: 100, reservedMicros: 60, settledMicros: 40 });
    const r = await requirePaidBilling(base);
    expect((r as any).reason).toBe("budget_exhausted");
  });

  it("returns a MeterConfig when price + budget headroom exist", async () => {
    vi.mocked(loadModelPrice as any).mockResolvedValue({ pricingVersion: "v1" });
    vi.mocked(db.budgetAccount.findUnique as any).mockResolvedValue({ limitMicros: 5_000_000, reservedMicros: 0, settledMicros: 0 });
    const r = await requirePaidBilling({ ...base, agentId: "ag", scope: "experiment:live-claude" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.meter.scope).toBe("experiment:live-claude");
      expect(r.meter.ctx).toMatchObject({ companyId: "co_1", provider: "anthropic", model: "claude-sonnet-5-5", agentId: "ag" });
    }
  });

  it("defaults the scope to the tenant when none is given", async () => {
    vi.mocked(loadModelPrice as any).mockResolvedValue({ pricingVersion: "v1" });
    vi.mocked(db.budgetAccount.findUnique as any).mockResolvedValue({ limitMicros: 100, reservedMicros: 0, settledMicros: 0 });
    const r = await requirePaidBilling(base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.meter.scope).toBe("tenant:co_1");
  });
});
