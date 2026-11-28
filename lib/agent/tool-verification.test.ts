// REQ-VER-02b — tool-specific evidence mapping + tenant-scoped read-after-write.
// Mocks @/lib/db (no Postgres); the real-DB E2E runs once a test DB is available.

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  db: {
    customer: { findFirst: vi.fn() },
    task: { findFirst: vi.fn() },
    objectRecord: { findFirst: vi.fn() },
    agent: { findFirst: vi.fn() },
  },
}));

import { verifyToolExecution } from "./tool-verification";
import { db } from "@/lib/db";

const ctx = { companyId: "co_1", agentId: "ag_1" };
const okResult = (data: unknown) => JSON.stringify({ ok: true, data });

beforeEach(() => {
  for (const m of [db.customer, db.task, db.objectRecord, db.agent]) {
    vi.mocked((m as any).findFirst).mockReset().mockResolvedValue({ id: "found" });
  }
});

describe("tool verification — evidence-based completion", () => {
  it("create_lead verified via nested data.customer.id, tenant-scoped read-back", async () => {
    const r = await verifyToolExecution("create_lead", okResult({ customer: { id: "c1" }, message: "m" }), ctx);
    expect(r.state).toBe("verified");
    expect(r.evidenceId).toBe("c1");
    expect(db.customer.findFirst).toHaveBeenCalledWith({ where: { id: "c1", companyId: "co_1" }, select: { id: true, name: true } });
    expect(r.content).toContain('"_verification"');
  });

  it("create_task verified via data.task.id", async () => {
    const r = await verifyToolExecution("create_task", okResult({ task: { id: "t9" } }), ctx);
    expect(r.state).toBe("verified");
    expect(db.task.findFirst).toHaveBeenCalledWith({ where: { id: "t9", companyId: "co_1" }, select: { id: true, title: true } });
  });

  it("create_record verified via data.recordId", async () => {
    const r = await verifyToolExecution("create_record", okResult({ recordId: "r5" }), ctx);
    expect(r.state).toBe("verified");
    expect(db.objectRecord.findFirst).toHaveBeenCalledWith({ where: { id: "r5", companyId: "co_1" }, select: { id: true, title: true } });
  });

  it("create_agent verified via data.agentId", async () => {
    const r = await verifyToolExecution("create_agent", okResult({ agentId: "a7" }), ctx);
    expect(r.state).toBe("verified");
    expect(db.agent.findFirst).toHaveBeenCalledWith({ where: { id: "a7", companyId: "co_1" }, select: { id: true, name: true } });
  });

  it("NOT verified when the record is absent or belongs to another tenant (fabrication guard)", async () => {
    vi.mocked(db.customer.findFirst as any).mockResolvedValue(null);
    const r = await verifyToolExecution("create_lead", okResult({ customer: { id: "ghost" } }), ctx);
    expect(r.state).toBe("executed_but_unverified");
    expect(r.evidenceId).toBeUndefined();
  });

  it("ok:true but no id → executed_but_unverified (no read attempted)", async () => {
    const r = await verifyToolExecution("create_lead", okResult({ message: "done" }), ctx);
    expect(r.state).toBe("executed_but_unverified");
    expect(db.customer.findFirst).not.toHaveBeenCalled();
  });

  it("tool-reported failure → failed", async () => {
    const r = await verifyToolExecution("create_lead", JSON.stringify({ ok: false, error: "bad" }), ctx);
    expect(r.state).toBe("failed");
  });

  it("non-write tool result passes through as verified (DB-sourced read)", async () => {
    const r = await verifyToolExecution("find_customer", okResult({ customers: [{ id: "c1" }] }), ctx);
    expect(r.state).toBe("verified");
    expect(db.customer.findFirst).not.toHaveBeenCalled();
  });

  it("record exists but core field mismatches the operation → NOT verified", async () => {
    vi.mocked(db.customer.findFirst as any).mockResolvedValue({ id: "c1", name: "Someone Else" });
    const r = await verifyToolExecution("create_lead", okResult({ customer: { id: "c1", name: "Requested Name" } }), ctx);
    expect(r.state).toBe("executed_but_unverified");
  });

  it("malformed result → executed_but_unverified", async () => {
    const r = await verifyToolExecution("create_lead", "not json", ctx);
    expect(r.state).toBe("executed_but_unverified");
  });
});
