// ============================================================================
// Tool-result verification  —  BZNSS 2.0 REQ-VER-02b (§18)
// ----------------------------------------------------------------------------
// Runs AFTER a side-effecting tool executes, at the same single chokepoint
// (core.ts), to enforce EVIDENCE-BASED COMPLETION: a write is "verified" only
// when the claimed record is read back WITHIN THE TENANT. A tool that reports
// success but whose record is absent (or belongs to another tenant) is marked
// `executed_but_unverified` — never `verified` — and is NOT re-written. This is
// the programmatic guard against fabricated employees / tasks / records / counts
// (the owner's §18 priority). Tool-specific evidence mapping is based on each
// tool's ACTUAL output schema (ids are nested differently per tool).
//
// Read-backs are tenant-scoped (`{ id, companyId }`): proving an id exists is not
// enough if the row belongs to another tenant. DB reads are the real client in
// production; tests mock `@/lib/db`.
// ============================================================================

import { db } from "@/lib/db";
import type { ToolContext } from "./tools";
import { parseToolResult } from "@/lib/runtime/verification";

export type VerificationState =
  | "failed" // the tool itself reported ok:false
  | "executed_but_unverified" // ran, but the result could not be confirmed
  | "verification_pending" // async verification deferred (not used yet)
  | "verified"; // confirmed against the data source, tenant-scoped

type Entity = "customer" | "task" | "objectRecord" | "agent";

// Per-tool evidence mapping — where the real record id lives in each tool's
// `data`, and which tenant-scoped entity to read back. Based on the actual
// `ok({...})` payloads in tools.ts (ok(data) => {ok:true, data}).
const WRITE_VERIFY: Record<string, { idOf: (data: unknown) => string | undefined; entity: Entity }> = {
  create_lead: { idOf: (d) => pick(d, ["customer", "id"]), entity: "customer" },
  create_task: { idOf: (d) => pick(d, ["task", "id"]), entity: "task" },
  create_record: { idOf: (d) => pick(d, ["recordId"]), entity: "objectRecord" },
  create_agent: { idOf: (d) => pick(d, ["agentId"]), entity: "agent" },
};

function pick(obj: unknown, path: string[]): string | undefined {
  let cur: unknown = obj;
  for (const k of path) {
    if (cur && typeof cur === "object" && k in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[k];
    } else return undefined;
  }
  return typeof cur === "string" && cur ? cur : undefined;
}

async function existsScoped(entity: Entity, id: string, companyId: string): Promise<boolean> {
  const where = { id, companyId };
  const select = { id: true } as const;
  switch (entity) {
    case "customer":
      return !!(await db.customer.findFirst({ where, select }));
    case "task":
      return !!(await db.task.findFirst({ where, select }));
    case "objectRecord":
      return !!(await db.objectRecord.findFirst({ where, select }));
    case "agent":
      return !!(await db.agent.findFirst({ where, select }));
  }
}

export interface VerifiedResult {
  state: VerificationState;
  evidenceId?: string;
  /** The tool result string, augmented with a `_verification` block for the
   *  model + audit. Business success must be read from here, not model claims. */
  content: string;
}

function augment(raw: string, state: VerificationState, evidenceId?: string): VerifiedResult {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(raw) as Record<string, unknown>;
    if (typeof obj !== "object" || obj === null) obj = { raw };
  } catch {
    obj = { ok: false, raw };
  }
  obj._verification = { state, evidenceId };
  return { state, evidenceId, content: JSON.stringify(obj) };
}

/**
 * Verify a tool's result. Write tools are confirmed by a tenant-scoped read-back;
 * everything else (reads/queries) is DB-sourced ground truth → `verified`.
 */
export async function verifyToolExecution(
  name: string,
  raw: string,
  ctx: ToolContext,
): Promise<VerifiedResult> {
  const map = WRITE_VERIFY[name];
  if (!map) return augment(raw, "verified"); // non-write: result comes straight from the DB query

  const parsed = parseToolResult(raw);
  if (!parsed.ok) return augment(raw, "executed_but_unverified");
  if (!parsed.value.ok) return augment(raw, "failed");

  const id = map.idOf(parsed.value.data);
  if (!id) return augment(raw, "executed_but_unverified"); // ok:true but no evidence id

  const exists = await existsScoped(map.entity, id, ctx.companyId);
  // Found within the tenant → verified. Absent / other tenant → unverified.
  // Do NOT re-execute the write.
  return augment(raw, exists ? "verified" : "executed_but_unverified", exists ? id : undefined);
}
