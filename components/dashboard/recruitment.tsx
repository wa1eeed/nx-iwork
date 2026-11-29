'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  UserPlus, MessageSquare, CheckCircle2, XCircle, Loader2, Building2, UserCog, Cpu, Gauge, Coins, Sparkles, Wrench, Plug, Target, ClipboardList, ArrowLeft,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { approveProposal, rejectProposal, type ProposalRow } from '@/lib/actions/recruitment';

const AUTONOMY_LABEL: Record<string, string> = { SUGGEST: 'يقترح فقط', ASK: 'يستأذن قبل التنفيذ', AUTOPILOT: 'ينفّذ تلقائياً' };
const MODEL_LABEL: Record<string, string> = { HAIKU: 'سريع (Haiku)', SONNET: 'متوازن (Sonnet)', OPUS: 'متقدّم (Opus)' };
const STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: 'بانتظار اعتمادك', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400' },
  HIRED: { label: 'تم التعيين', cls: 'bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-400' },
  REJECTED: { label: 'مرفوض', cls: 'bg-muted text-muted-foreground' },
};

function Chips({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((t, i) => (
        <span key={i} className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground/80">{t}</span>
      ))}
    </div>
  );
}

export function Recruitment({ proposals: initial, conductorId, conductorName }: { proposals: ProposalRow[]; conductorId: string | null; conductorName: string }) {
  const confirm = useConfirm();
  const [rows, setRows] = useState(initial);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, start] = useTransition();

  const patch = (id: string, p: Partial<ProposalRow>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));

  function approve(p: ProposalRow) {
    start(async () => {
      setBusyId(p.id);
      const res = await approveProposal(p.id);
      setBusyId(null);
      if (res.ok) {
        patch(p.id, { status: 'HIRED', createdAgentId: res.agentId ?? null });
        toast.success(`تم تعيين ${p.name} وإضافته للفريق`);
      } else toast.error(`تعذّر التعيين: ${res.error}`);
    });
  }
  async function reject(p: ProposalRow) {
    if (!(await confirm({ title: `رفض عرض ${p.name}؟`, description: 'لن يُنشأ هذا الموظف.', destructive: true, confirmLabel: 'رفض', cancelLabel: 'إلغاء' }))) return;
    start(async () => {
      setBusyId(p.id);
      const res = await rejectProposal(p.id);
      setBusyId(null);
      if (res.ok) patch(p.id, { status: 'REJECTED' });
      else toast.error(`تعذّر: ${res.error}`);
    });
  }

  const pending = rows.filter((r) => r.status === 'DRAFT');
  const decided = rows.filter((r) => r.status !== 'DRAFT');

  return (
    <div dir="rtl" className="space-y-6">
      <header className="flex items-start gap-3">
        <span className="mt-0.5 grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><UserPlus className="size-5" /></span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">التوظيف الديناميكي</h1>
          <p className="text-sm text-muted-foreground">
            حادِث <b>{conductorName}</b> (وكيل الموارد البشرية) واطلب توظيف أي دور رقمي تحتاجه — يفهم حاجتك ويجهّز لك
            «عرضاً وظيفياً» كاملاً. تراجعه هنا وتعتمده، فيُنشأ الموظف فعلياً ويُضاف للهيكل بذاكرته ومهاراته وصلاحياته.
          </p>
        </div>
      </header>

      {conductorId && (
        <Link href={`/agents/${conductorId}`} className="inline-flex items-center gap-2 rounded-xl border bg-card px-4 py-2.5 text-sm font-medium transition hover:bg-accent">
          <MessageSquare className="size-4 text-primary" /> محادثة {conductorName} لطلب توظيف
          <ArrowLeft className="size-4 text-muted-foreground" />
        </Link>
      )}

      {pending.length === 0 && decided.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          لا عروض وظيفية بعد. اطلب من {conductorName} توظيف دور جديد، وسيظهر العرض هنا لاعتماده.
        </div>
      ) : null}

      {pending.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground">عروض بانتظار الاعتماد ({pending.length})</h2>
          {pending.map((p) => (
            <ProposalCard key={p.id} p={p} busy={busyId === p.id} onApprove={() => approve(p)} onReject={() => reject(p)} />
          ))}
        </section>
      )}

      {decided.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground">سابقة ({decided.length})</h2>
          {decided.map((p) => (
            <ProposalCard key={p.id} p={p} busy={false} />
          ))}
        </section>
      )}
    </div>
  );
}

function Fact({ icon: Icon, label, value }: { icon: typeof Cpu; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-background/50 px-2.5 py-1.5">
      <Icon className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="text-[11px] text-muted-foreground">{label}:</span>
      <span className="truncate text-xs font-medium">{value}</span>
    </div>
  );
}

function ProposalCard({ p, busy, onApprove, onReject }: { p: ProposalRow; busy: boolean; onApprove?: () => void; onReject?: () => void }) {
  const st = STATUS[p.status] ?? STATUS.DRAFT;
  return (
    <div className="rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">{p.name}</h3>
            <span className="text-sm text-muted-foreground">· {p.role}</span>
            <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', st.cls)}>{st.label}</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">{p.customerFacing ? 'يخاطب العملاء' : 'داخلي'}</span>
          </div>
        </div>
        {p.status === 'HIRED' && p.createdAgentId && (
          <Link href={`/agents/${p.createdAgentId}`} className="text-xs font-medium text-primary hover:underline">فتح ملف الموظف ←</Link>
        )}
      </div>

      <div className="mt-3 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        <Fact icon={Building2} label="القسم" value={p.departmentName} />
        <Fact icon={UserCog} label="المدير" value={p.managerName || 'المالك'} />
        <Fact icon={Gauge} label="الاستقلالية" value={AUTONOMY_LABEL[p.autonomy] ?? p.autonomy} />
        <Fact icon={Cpu} label="النموذج" value={MODEL_LABEL[p.model] ?? p.model} />
        {p.budgetTokens != null && <Fact icon={Coins} label="الميزانية" value={`${p.budgetTokens.toLocaleString()} توكن/شهر`} />}
      </div>

      <p className="mt-3 whitespace-pre-wrap text-sm text-foreground/90">{p.jobDescription}</p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {p.responsibilities.length > 0 && (
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><ClipboardList className="size-3.5" /> المسؤوليات</p>
            <ul className="list-inside list-disc space-y-0.5 text-xs text-foreground/80">{p.responsibilities.map((r, i) => <li key={i}>{r}</li>)}</ul>
          </div>
        )}
        {p.kpis.length > 0 && (
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><Target className="size-3.5" /> مؤشرات الأداء</p>
            <ul className="space-y-0.5 text-xs text-foreground/80">{p.kpis.map((k, i) => <li key={i} className="flex justify-between gap-2"><span>{k.metric}</span><span className="font-medium">{k.target}</span></li>)}</ul>
          </div>
        )}
      </div>

      {(p.skills.length > 0 || p.tools.length > 0 || p.integrations.length > 0) && (
        <div className="mt-3 space-y-2">
          {p.skills.length > 0 && <div><p className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><Sparkles className="size-3.5" /> المهارات</p><Chips items={p.skills} /></div>}
          {p.tools.length > 0 && <div><p className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><Wrench className="size-3.5" /> الأدوات/الصلاحيات</p><Chips items={p.tools} /></div>}
          {p.integrations.length > 0 && <div><p className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><Plug className="size-3.5" /> التكاملات</p><Chips items={p.integrations} /></div>}
        </div>
      )}

      {p.status === 'DRAFT' && onApprove && onReject && (
        <div className="mt-4 flex items-center gap-2 border-t border-border pt-4">
          <button onClick={onApprove} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3.5 py-2 text-sm font-medium text-background transition hover:opacity-90 disabled:opacity-50">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} اعتماد وتعيين
          </button>
          <button onClick={onReject} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-medium text-muted-foreground transition hover:text-destructive disabled:opacity-50">
            <XCircle className="size-4" /> رفض
          </button>
        </div>
      )}
    </div>
  );
}
