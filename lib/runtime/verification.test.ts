import { describe, it, expect } from "vitest";
import {
  parseToolResult,
  extractEvidenceId,
  verifyWrite,
  verifyCount,
  classifyError,
} from "./verification";

const exists = async (id: string) => ({ exists: true, id });
const missing = async () => ({ exists: false });

describe("verification — parsing & evidence", () => {
  it("rejects non-JSON and schema-invalid results", () => {
    expect(parseToolResult("not json").ok).toBe(false);
    expect(parseToolResult(JSON.stringify({ nope: 1 })).ok).toBe(false);
  });
  it("accepts a well-formed tool result", () => {
    const p = parseToolResult(JSON.stringify({ ok: true, data: { id: "rec_1" } }));
    expect(p.ok).toBe(true);
  });
  it("extracts evidence id from evidenceId / data.id / data.ids", () => {
    expect(extractEvidenceId({ ok: true, evidenceId: "e1" })).toBe("e1");
    expect(extractEvidenceId({ ok: true, data: { id: "d1" } })).toBe("d1");
    expect(extractEvidenceId({ ok: true, data: { ids: ["x1", "x2"] } })).toBe("x1");
    expect(extractEvidenceId({ ok: true, data: {} })).toBeUndefined();
  });
});

describe("verification — evidence-based completion (read-after-write)", () => {
  it("reaches VERIFIED only when the record is read back", async () => {
    const o = await verifyWrite(JSON.stringify({ ok: true, data: { id: "rec_1" } }), exists);
    expect(o.verifiedOutcome).toBe(true);
    expect(o.level).toBe("verified");
    expect(o.evidenceId).toBe("rec_1");
  });
  it("does NOT verify when the claimed id does not exist (fabrication guard)", async () => {
    const o = await verifyWrite(JSON.stringify({ ok: true, data: { id: "ghost" } }), missing);
    expect(o.verifiedOutcome).toBe(false);
    expect(o.businessOperationOk).toBe(true);
    expect(o.level).toBe("business");
  });
  it("does NOT verify when ok:true but no id is present", async () => {
    const o = await verifyWrite(JSON.stringify({ ok: true, data: {} }), exists);
    expect(o.verifiedOutcome).toBe(false);
    expect(o.reason).toMatch(/no verifiable record id/);
  });
  it("stops at tool level when the tool reports failure", async () => {
    const o = await verifyWrite(JSON.stringify({ ok: false, error: "bad" }), exists);
    expect(o.businessOperationOk).toBe(false);
    expect(o.level).toBe("tool");
  });
  it("stops at tool level on malformed result", async () => {
    const o = await verifyWrite("garbage", exists);
    expect(o.level).toBe("tool");
    expect(o.verifiedOutcome).toBe(false);
  });
});

describe("verification — deterministic count & error classification", () => {
  it("count check is exact", () => {
    expect(verifyCount(3, 3)).toBe(true);
    expect(verifyCount(3, 4)).toBe(false);
    expect(verifyCount(1.5, 1.5)).toBe(false);
  });
  it("classifies errors by status and message", () => {
    expect(classifyError({ status: 403 })).toBe("PERMISSION");
    expect(classifyError({ status: 404 })).toBe("NOT_FOUND");
    expect(classifyError({ status: 409 })).toBe("CONFLICT");
    expect(classifyError({ status: 429 })).toBe("RATE_LIMIT");
    expect(classifyError(new Error("request timed out"))).toBe("TIMEOUT");
    expect(classifyError(new Error("zod validation failed"))).toBe("VALIDATION");
    expect(classifyError({ status: 500 })).toBe("PROVIDER");
    expect(classifyError(new Error("weird"))).toBe("UNKNOWN");
  });
});
