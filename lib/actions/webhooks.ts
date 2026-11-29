'use server';

// Owner management of inbound webhooks (external event source). Company-scoped via
// the impersonation-safe getUserCompany. The token is generated server-side; the
// optional secret enables HMAC verification of incoming calls.

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserCompany } from '@/lib/companies';
import { newWebhookToken } from '@/lib/agent/webhooks';

export type WebhookResult =
  | { ok: true; id?: string }
  | { ok: false; error: 'no_company' | 'validation' | 'not_found' | 'bad_agent' | 'generic' };

async function companyId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ? getUserCompany(session.user.id) : null;
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  agentId: z.string().trim().min(1),
  taskTemplate: z.string().trim().min(1).max(4000),
  secret: z.string().trim().max(200).optional().nullable(),
});
export type CreateWebhookInput = z.input<typeof createSchema>;

export async function createWebhook(raw: CreateWebhookInput): Promise<WebhookResult> {
  const cid = await companyId();
  if (!cid) return { ok: false, error: 'no_company' };
  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'validation' };
  const d = parsed.data;

  const agent = await db.agent.findFirst({ where: { id: d.agentId, companyId: cid }, select: { id: true } });
  if (!agent) return { ok: false, error: 'bad_agent' };

  try {
    const wh = await db.webhook.create({
      data: {
        companyId: cid,
        agentId: d.agentId,
        name: d.name,
        token: newWebhookToken(),
        secret: d.secret?.trim() || null,
        taskTemplate: d.taskTemplate,
        isActive: true,
      },
      select: { id: true },
    });
    revalidatePath('/knowledge');
    return { ok: true, id: wh.id };
  } catch (err) {
    console.error('createWebhook failed', err);
    return { ok: false, error: 'generic' };
  }
}

export async function toggleWebhook(id: string, isActive: boolean): Promise<WebhookResult> {
  const cid = await companyId();
  if (!cid) return { ok: false, error: 'no_company' };
  const res = await db.webhook.updateMany({ where: { id, companyId: cid }, data: { isActive } });
  if (res.count === 0) return { ok: false, error: 'not_found' };
  revalidatePath('/knowledge');
  return { ok: true, id };
}

export async function deleteWebhook(id: string): Promise<WebhookResult> {
  const cid = await companyId();
  if (!cid) return { ok: false, error: 'no_company' };
  const res = await db.webhook.deleteMany({ where: { id, companyId: cid } });
  if (res.count === 0) return { ok: false, error: 'not_found' };
  revalidatePath('/knowledge');
  return { ok: true, id };
}
