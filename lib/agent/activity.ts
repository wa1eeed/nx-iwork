// ============================================================================
// Agent Activity hub  —  BZNSS 2.0 (§ Activity Events / Evidence)
// ----------------------------------------------------------------------------
// Writes a GATEWAY ActivityEvent for each meaningful WRITE an employee performs,
// captured at the single tool chokepoint (core.ts executeVerified) together with
// its verification state and evidence id. This is what makes "what the employee
// actually did" observable in the product — tenant-scoped, evidence-based, and
// deduped by (GATEWAY, sourceId). Observability must NEVER break execution, so
// every failure here is swallowed.
// ============================================================================

import { db } from '@/lib/db';
import type { ToolContext } from './tools';
import { writeEntityOf } from './tool-verification';

export async function emitAgentActivity(input: {
  ctx: ToolContext;
  tool: string;
  state: string; // 'verified' | 'executed_but_unverified' | 'failed'
  evidenceId?: string;
  summary?: string;
}): Promise<void> {
  const entityType = writeEntityOf(input.tool);
  if (!entityType) return; // only log meaningful writes, not reads/queries

  // Stable id dedupes a re-emitted verified write; unverified writes (no id) get
  // a unique id so each attempt is still recorded.
  const sourceId = input.evidenceId ?? `${input.ctx.agentId}:${input.tool}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  try {
    await db.activityEvent.upsert({
      where: { source_sourceId: { source: 'GATEWAY', sourceId } },
      update: {},
      create: {
        source: 'GATEWAY',
        sourceId,
        companyId: input.ctx.companyId,
        actorType: 'AGENT',
        actorId: input.ctx.agentId,
        action: input.tool,
        entityType,
        entityId: input.evidenceId ?? null,
        summary: input.summary ?? `${input.tool} · ${input.state}`,
        decision: input.state,
        occurredAt: new Date(),
      },
    });
  } catch {
    // swallow — the activity log is observability, never a gate on execution
  }
}
