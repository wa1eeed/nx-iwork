import { NextResponse } from 'next/server';
import { fireWebhook } from '@/lib/agent/webhooks';

// Public inbound webhook endpoint: POST /api/webhooks/<token>. An external system
// fires this to wake the configured agent. The token authenticates; an optional
// per-webhook secret enables HMAC-SHA256 verification (X-Signature header).
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const rawBody = await req.text().catch(() => '');
  const signature = req.headers.get('x-signature') ?? req.headers.get('x-hub-signature-256');

  const res = await fireWebhook(token, rawBody, signature);
  if (!res.ok) {
    return NextResponse.json({ ok: false, reason: res.reason }, { status: res.status });
  }
  // 202 Accepted — the task is queued; the agent runs it asynchronously.
  return NextResponse.json({ ok: true, queued: true }, { status: res.status });
}
