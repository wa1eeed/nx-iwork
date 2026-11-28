// ============================================================================
// Evidence & Verification core  —  BZNSS 2.0 PR-B (§18)
// ----------------------------------------------------------------------------
// Stops agents from reporting success for work that did not verifiably happen.
// It separates the four distinct notions of "success" the owner requires and
// gives deterministic, programmatic checks (NOT an LLM) for business outcomes:
//
//   modelResponseOk   — the model produced a well-formed response
//   toolInvocationOk   — the tool ran without throwing
//   businessOperationOk — the tool reported ok:true with a real evidence id
//   verifiedOutcome     — a read-after-write / deterministic check CONFIRMED it
//
// Only `verifiedOutcome` may back a user-facing "I created X" claim. The DB read
// is an injected port, so this module is pure and unit-testable without a DB;
// the real executeTool write-paths supply the port (follow-up wiring).
// ============================================================================

import { z } from "zod";

export type SuccessLevel = "model" | "tool" | "business" | "verified";

export interface OperationOutcome {
  modelResponseOk: boolean;
  toolInvocationOk: boolean;
  businessOperationOk: boolean;
  verifiedOutcome: boolean;
  /** The highest level reached, for audit + honest reporting. */
  level: SuccessLevel | "none";
  evidenceId?: string;
  reason?: string;
}

export type ErrorClass =
  | "VALIDATION"
  | "PERMISSION"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMIT"
  | "PROVIDER"
  | "TIMEOUT"
  | "UNKNOWN";

/** The shape every side-effecting tool result must have for evidence checks. */
const toolResultSchema = z.object({
  ok: z.boolean(),
  data: z.unknown().optional(),
  error: z.string().optional(),
  evidenceId: z.string().min(1).optional(),
});
export type ParsedToolResult = z.infer<typeof toolResultSchema>;

/** Parse + schema-validate a raw tool-result JSON string. Never throws. */
export function parseToolResult(raw: string): { ok: true; value: ParsedToolResult } | { ok: false; reason: string } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "tool result is not valid JSON" };
  }
  const parsed = toolResultSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "tool result failed schema validation" };
  return { ok: true, value: parsed.data };
}

/** Pull a verifiable record id out of a tool result (top-level evidenceId or
 *  data.id / data.ids[0]). Returns undefined when none is present. */
export function extractEvidenceId(result: ParsedToolResult): string | undefined {
  if (result.evidenceId) return result.evidenceId;
  const data = result.data as Record<string, unknown> | undefined;
  if (data && typeof data.id === "string" && data.id) return data.id;
  if (data && Array.isArray(data.ids) && typeof data.ids[0] === "string") return data.ids[0];
  return undefined;
}

/**
 * Verify a write operation by reading the record back through an injected fetch
 * port. A tool that CLAIMS to have created something but whose id does not exist
 * (or carries no id) does NOT reach `verified`. This is the evidence-based
 * completion gate (§18): programmatic, not model-asserted.
 */
export async function verifyWrite(
  raw: string,
  fetchById: (id: string) => Promise<{ exists: boolean; id?: string } | null>,
): Promise<OperationOutcome> {
  const parsed = parseToolResult(raw);
  if (!parsed.ok) {
    return outcome({ modelResponseOk: true, toolInvocationOk: true, reason: parsed.reason });
  }
  const r = parsed.value;
  if (!r.ok) {
    return outcome({ modelResponseOk: true, toolInvocationOk: true, reason: r.error ?? "tool reported failure" });
  }
  const id = extractEvidenceId(r);
  if (!id) {
    return outcome({
      modelResponseOk: true,
      toolInvocationOk: true,
      businessOperationOk: true, // ok:true but no evidence id → NOT verified
      reason: "no verifiable record id in result",
    });
  }
  const found = await fetchById(id);
  if (!found || !found.exists) {
    return outcome({
      modelResponseOk: true,
      toolInvocationOk: true,
      businessOperationOk: true,
      reason: `record ${id} not found on read-after-write`,
    });
  }
  return outcome({
    modelResponseOk: true,
    toolInvocationOk: true,
    businessOperationOk: true,
    verifiedOutcome: true,
    evidenceId: found.id ?? id,
  });
}

/** Deterministic count check — compare a claimed count to the true count. */
export function verifyCount(claimed: number, actual: number): boolean {
  return Number.isInteger(claimed) && claimed === actual;
}

/** Map an arbitrary error to a stable class for audit + retry decisions. */
export function classifyError(err: unknown): ErrorClass {
  const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  const status = (err as { status?: number } | null)?.status;
  if (status === 401 || status === 403 || /permission|forbidden|unauthor/.test(msg)) return "PERMISSION";
  if (status === 404 || /not found|no such|missing/.test(msg)) return "NOT_FOUND";
  if (status === 409 || /conflict|duplicate|already exists/.test(msg)) return "CONFLICT";
  if (status === 429 || /rate limit|too many|resource_exhausted/.test(msg)) return "RATE_LIMIT";
  if (/timeout|timed out|etimedout|aborted/.test(msg)) return "TIMEOUT";
  if (/zod|validation|invalid|schema|parse/.test(msg)) return "VALIDATION";
  if (status != null && status >= 500) return "PROVIDER";
  if (/provider|upstream|5\d\d/.test(msg)) return "PROVIDER";
  return "UNKNOWN";
}

function outcome(p: Partial<OperationOutcome>): OperationOutcome {
  const o: OperationOutcome = {
    modelResponseOk: p.modelResponseOk ?? false,
    toolInvocationOk: p.toolInvocationOk ?? false,
    businessOperationOk: p.businessOperationOk ?? false,
    verifiedOutcome: p.verifiedOutcome ?? false,
    level: "none",
    evidenceId: p.evidenceId,
    reason: p.reason,
  };
  o.level = o.verifiedOutcome
    ? "verified"
    : o.businessOperationOk
      ? "business"
      : o.toolInvocationOk
        ? "tool"
        : o.modelResponseOk
          ? "model"
          : "none";
  return o;
}
