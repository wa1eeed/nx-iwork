import { describe, it, expect } from "vitest";
import {
  toMicros,
  fromMicros,
  computeCost,
  PricingCatalog,
  checkBudget,
  reservation,
  settlement,
  type ModelPrice,
} from "./pricing";

// EXAMPLE test prices only (not official vendor prices). $3/1M input, $15/1M output.
const price: ModelPrice = {
  provider: "example",
  model: "test-model",
  currency: "USD",
  inputMicrosPer1M: toMicros(3),
  outputMicrosPer1M: toMicros(15),
  cachedInputMicrosPer1M: toMicros(0.3),
  retailMarkup: 2,
  pricingVersion: "v1",
  effectiveFrom: 1_000,
};

describe("pricing — money is integer micros", () => {
  it("round-trips units↔micros without float drift", () => {
    expect(toMicros(5)).toBe(5_000_000);
    expect(fromMicros(5_000_000)).toBe(5);
    expect(toMicros(0.000001)).toBe(1);
  });
});

describe("pricing — cost computation", () => {
  it("computes reference + retail + margin from token usage", () => {
    // 1M input + 1M output (no cache): ref = 3 + 15 = $18 = 18e6 micros; retail ×2 = 36e6.
    const c = computeCost({ inputTokens: 1_000_000, outputTokens: 1_000_000 }, price);
    expect(c.referenceCostMicros).toBe(toMicros(18));
    expect(c.retailChargeMicros).toBe(toMicros(36));
    expect(c.grossMarginMicros).toBe(toMicros(18));
  });
  it("prices cached input at the cached rate", () => {
    // 1M input of which 1M cached → cached rate $0.3; output 0.
    const c = computeCost({ inputTokens: 1_000_000, outputTokens: 0, cachedInputTokens: 1_000_000 }, price);
    expect(c.referenceCostMicros).toBe(toMicros(0.3));
    expect(c.cachedInputTokens).toBe(1_000_000);
  });
  it("reference cost is always computed (promo credit is a separate concern)", () => {
    const c = computeCost({ inputTokens: 500_000, outputTokens: 0 }, price);
    expect(c.referenceCostMicros).toBe(toMicros(1.5));
  });
});

describe("pricing — versioned catalog", () => {
  it("resolves the latest price effective at a time", () => {
    const v2: ModelPrice = { ...price, pricingVersion: "v2", effectiveFrom: 10_000, inputMicrosPer1M: toMicros(4) };
    const cat = new PricingCatalog([price, v2]);
    expect(cat.resolve("example", "test-model", 5_000)?.pricingVersion).toBe("v1");
    expect(cat.resolve("example", "test-model", 20_000)?.pricingVersion).toBe("v2");
    expect(cat.resolve("example", "missing", 20_000)).toBeUndefined();
    expect(cat.resolve("example", "test-model", 500)).toBeUndefined(); // before any effective date
  });
});

describe("pricing — budget guard", () => {
  it("allows within all limits", () => {
    expect(checkBudget(toMicros(1), { run: toMicros(2), tenant: toMicros(100) }).ok).toBe(true);
  });
  it("denies and names the breached scope (tightest wins by order)", () => {
    const d = checkBudget(toMicros(5), { run: toMicros(3), experiment: toMicros(10) });
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.scope).toBe("run");
  });
  it("unlimited (omitted) scopes never block", () => {
    expect(checkBudget(toMicros(999), {}).ok).toBe(true);
  });
});

describe("pricing — reservation & settlement", () => {
  it("refunds when the reservation exceeded actual", () => {
    const s = settlement(reservation(toMicros(10)), toMicros(7));
    expect(s.settleMicros).toBe(toMicros(7));
    expect(s.refundMicros).toBe(toMicros(3));
    expect(s.extraMicros).toBe(0);
  });
  it("charges extra when actual exceeded the reservation", () => {
    const s = settlement(toMicros(5), toMicros(8));
    expect(s.extraMicros).toBe(toMicros(3));
    expect(s.refundMicros).toBe(0);
  });
});
