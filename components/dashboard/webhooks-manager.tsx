'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import { Plus, Trash2, Loader2, Copy, Check, X, Webhook as WebhookIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { createWebhook, toggleWebhook, deleteWebhook } from '@/lib/actions/webhooks';

export interface WebhookRow {
  id: string;
  name: string;
  token: string;
  agentName: string | null;
  isActive: boolean;
  hasSecret: boolean;
  fireCount: number;
  lastFiredAt: string | null;
}
type Agent = { id: string; name: string };

export function WebhooksManager({ webhooks, agents }: { webhooks: WebhookRow[]; agents: Agent[] }) {
  const en = useLocale() === 'en';
  const router = useRouter();
  const confirm = useConfirm();
  const [saving, start] = useTransition();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [agentId, setAgentId] = useState('');
  const [taskTemplate, setTaskTemplate] = useState('');
  const [secret, setSecret] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const urlFor = (token: string) => `${origin}/api/webhooks/${token}`;

  function reset() {
    setName(''); setAgentId(''); setTaskTemplate(''); setSecret(''); setAdding(false);
  }
  function submit() {
    if (!name.trim() || !agentId || !taskTemplate.trim()) {
      return toast.error(en ? 'Name, agent and instruction are required.' : 'الاسم والموظف والتعليمة مطلوبة.');
    }
    start(async () => {
      const res = await createWebhook({ name: name.trim(), agentId, taskTemplate: taskTemplate.trim(), secret: secret.trim() || null });
      if (res.ok) { toast.success(en ? 'Webhook created.' : 'أُنشئ الويبهوك.'); reset(); router.refresh(); }
      else toast.error(en ? 'Could not create.' : 'تعذّر الإنشاء.');
    });
  }
  function toggle(w: WebhookRow) {
    start(async () => {
      const res = await toggleWebhook(w.id, !w.isActive);
      if (res.ok) router.refresh();
      else toast.error(en ? 'Failed.' : 'فشل.');
    });
  }
  function remove(w: WebhookRow) {
    start(async () => {
      if (!(await confirm({ title: en ? 'Delete this webhook?' : 'حذف هذا الويبهوك؟', destructive: true }))) return;
      const res = await deleteWebhook(w.id);
      if (res.ok) { toast.success(en ? 'Deleted.' : 'حُذف.'); router.refresh(); }
      else toast.error(en ? 'Failed.' : 'فشل.');
    });
  }
  function copy(token: string) {
    navigator.clipboard?.writeText(urlFor(token)).then(() => {
      setCopied(token);
      setTimeout(() => setCopied(null), 1500);
    });
  }

  return (
    <div className="space-y-4" dir={en ? 'ltr' : 'rtl'}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {en
            ? 'An external system POSTs to the webhook URL to wake an employee with a task. The payload is passed as untrusted context; the agent’s permissions still govern what it does.'
            : 'يرسل نظام خارجي طلب POST إلى رابط الويبهوك فيوقظ موظفاً بمهمة. تُمرَّر الحمولة كسياق غير موثوق، وصلاحيات الموظف تحكم ما يفعله.'}
        </p>
        <Button onClick={() => (adding ? reset() : setAdding(true))} size="sm" variant={adding ? 'outline' : 'default'} className="shrink-0">
          {adding ? <X className="size-4" /> : <Plus className="size-4" />}
          {adding ? (en ? 'Cancel' : 'إلغاء') : (en ? 'New webhook' : 'ويبهوك جديد')}
        </Button>
      </div>

      {adding && (
        <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={en ? 'Name (e.g. Stripe payment)' : 'الاسم (مثل: دفعة Stripe)'} />
          <label className="block text-xs text-muted-foreground">
            {en ? 'Target employee' : 'الموظف المستهدف'}
            <select value={agentId} onChange={(e) => setAgentId(e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-2 py-1.5 text-sm text-foreground">
              <option value="">—</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <Textarea value={taskTemplate} onChange={(e) => setTaskTemplate(e.target.value)} rows={3}
            placeholder={en ? 'What the employee should do when this fires…' : 'ما يفعله الموظف عند وصول الحدث…'} />
          <Input value={secret} onChange={(e) => setSecret(e.target.value)}
            placeholder={en ? 'HMAC secret (optional — verifies X-Signature)' : 'سرّ HMAC (اختياري — للتحقق من X-Signature)'} />
          <Button onClick={submit} disabled={saving} size="sm">
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} {en ? 'Create' : 'إنشاء'}
          </Button>
        </div>
      )}

      {webhooks.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
          {en ? 'No webhooks yet.' : 'لا ويبهوكات بعد.'}
        </p>
      ) : (
        <div className="space-y-2">
          {webhooks.map((w) => (
            <div key={w.id} className="rounded-xl border bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-medium">
                    <WebhookIcon className="size-4 text-muted-foreground" />
                    {w.name}
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${w.isActive ? 'bg-emerald-500/15 text-emerald-600' : 'bg-muted text-muted-foreground'}`}>
                      {w.isActive ? (en ? 'Active' : 'نشط') : (en ? 'Off' : 'متوقف')}
                    </span>
                    {w.hasSecret && <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">HMAC</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {w.agentName ?? '—'} · {en ? 'fired' : 'أُطلق'} {w.fireCount}×
                  </p>
                  <div className="mt-1.5 flex items-center gap-1">
                    <code className="truncate rounded bg-muted px-1.5 py-1 text-[11px]" dir="ltr">{urlFor(w.token)}</code>
                    <button onClick={() => copy(w.token)} className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground" title={en ? 'Copy URL' : 'نسخ الرابط'}>
                      {copied === w.token ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                    </button>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button onClick={() => toggle(w)} disabled={saving} className="rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground">
                    {w.isActive ? (en ? 'Disable' : 'إيقاف') : (en ? 'Enable' : 'تشغيل')}
                  </button>
                  <button onClick={() => remove(w)} disabled={saving} className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" title={en ? 'Delete' : 'حذف'}>
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
