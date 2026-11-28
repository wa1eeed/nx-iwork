import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./usage-ledger", () => ({
  costOf: vi.fn(),
  reserveBudget: vi.fn(),
  settleBudget: vi.fn(async () => {}),
  releaseBudget: vi.fn(async () => {}),
  recordUsage: vi.fn(async () => {}),
}));

import { meteredComplete } from "./metered-complete";
import { costOf, reserveBudget, settleBudget, releaseBudget, recordUsage } from "./usage-ledger";
import type { AiProvider } from "@/lib/ai/types";

const req = {
  system: "s",
  messages: [{ role: "user" as const, content: "hello" }],
  tier: "HAIKU" as const,
  maxTokens: 100,
};
const meter = { scope: "test:exp", ctx: { companyId: "co", provider: "anthropic", model: "m", idempotencyKey: "k1" } };

function provider(impl?: () => Promise<any>): AiProvider {
  return {
    id: "anthropic",
    complete: vi.fn(impl ?? (async () => ({ text: "hi", toolCalls: [], needsTools: false, model: "m", usage: { inputTokens: 10, outputTokens: 20 } }))),
  } as any;
}

const price = { referenceMicros: 50, retailMicros: 100, price: { currency: "USD", pricingVersion: "v1" } };

beforeEach(() => {
  vi.mocked(costOf).mockReset();
  vi.mocked(reserveBudget).mockReset();
  vi.mocked(settleBudget).mockClear();
  vi.mocked(releaseBudget).mockClear();
  vi.mocked(recordUsage).mockClear();
});

describe("meteredComplete — budget reservation before paid call", () => {
  it("refuses when there is no documented price (never guesses)", async () => {
    vi.mocked(costOf).mockResolvedValue(null as any);
    const p = provider();
    const r = await meteredComplete(p, req, meter);
    expect(r.ok).toBe(false);
    expect((r as any).reason).toBe("no_price");
    expect(p.complete).not.toHaveBeenCalled();
    expect(reserveBudget).not.toHaveBeenCalled();
  });

  it("denies (and does NOT call the provider) when the reservation exceeds budget", async () => {
    vi.mocked(costOf).mockResolvedValue(price as any);
    vi.mocked(reserveBudget).mockResolvedValue({ ok: false, reason: "over_budget" } as any);
    const p = provider();
    const r = await meteredComplete(p, req, meter);
    expect(r.ok).toBe(false);
    expect((r as any).reason).toBe("over_budget");
    expect(p.complete).not.toHaveBeenCalled();
  });

  it("reserves → calls → settles actual → records on success", async () => {
    vi.mocked(costOf).mockResolvedValue(price as any); // used for estimate AND actual
    vi.mocked(reserveBudget).mockResolvedValue({ ok: true } as any);
    const p = provider();
    const r = await meteredComplete(p, req, meter);
    expect(r.ok).toBe(true);
    expect(reserveBudget).toHaveBeenCalledWith("test:exp", 100);
    expect(p.complete).toHaveBeenCalledTimes(1);
    expect(settleBudget).toHaveBeenCalledWith("test:exp", 100, 100);
    expect(recordUsage).toHaveBeenCalledWith(meter.ctx, expect.objectContaining({ status: "SETTLED", retailMicros: 100 }));
  });

  it("releases the reservation and records RELEASED on provider error", async () => {
    vi.mocked(costOf).mockResolvedValue(price as any);
    vi.mocked(reserveBudget).mockResolvedValue({ ok: true } as any);
    const p = provider(async () => {
      throw new Error("503 overloaded");
    });
    const r = await meteredComplete(p, req, meter);
    expect(r.ok).toBe(false);
    expect((r as any).reason).toBe("provider_error");
    expect(releaseBudget).toHaveBeenCalledWith("test:exp", 100);
    expect(recordUsage).toHaveBeenCalledWith(meter.ctx, expect.objectContaining({ status: "RELEASED" }));
  });
});
