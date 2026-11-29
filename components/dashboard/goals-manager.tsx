'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import Link from 'next/link';
import { toast } from 'sonner';
import { Plus, X, Loader2, Target, Trophy, Pause, Play, Trash2, CalendarClock, Wallet, ListChecks, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { createGoal, updateGoalMetric, setGoalStatus, deleteGoal, addTaskToGoal } from '@/lib/actions/goals';

export interface GoalTask { id: string; title: string; status: string }
export interface GoalRow {
  id: string;
  title: string;
  description: string | null;
  successCriteria: string | null;
  status: string;
  progress: number;
  metricLabel: string | null;
  targetValue: number | null;
  currentValue: number;
  unit: string | null;
  deadline: string | null;
  budgetMicros: number | null;
  spendMicros: number;
  ownerName: string | null;
  tasks: GoalTask[];
}
type Agent = { id: string; name: string };

const STATUS: Record<string, { ar: string; en: string; cls: string }> = {
  ACTIVE: { ar: 'نشط', en: 'Active', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  ACHIEVED: { ar: 'تحقّق', en: 'Achieved', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  MISSED: { ar: 'فات موعده', en: 'Missed', cls: 'bg-red-500/15 text-red-600 dark:text-red-400' },
  PAUSED: { ar: 'متوقف', en: 'Paused', cls: 'bg-muted text-muted-foreground' },
  CANCELLED: { ar: 'ملغى', en: 'Cancelled', cls: 'bg-muted text-muted-foreground' },
  DRAFT: { ar: 'مسودة', en: 'Draft', cls: 'bg-muted text-muted-foreground' },
};
const money = (m: number) => `$${(m / 1_000_000).toFixed(2)}`;

export function GoalsManager({ goals, agents }: { goals: GoalRow[]; agents: Agent[] }) {
  const en = useLocale() === 'en';
  const router = useRouter();
  const [saving, start] = useTransition();
  const [adding, setAdding] = useState(false);

  // create form
  const [title, setTitle] = useState('');
  const [criteria, setCriteria] = useState('');
  const [ownerAgentId, setOwnerAgentId] = useState('');
  const [metricLabel, setMetricLabel] = useState('');
  const [targetValue, setTargetValue] = useState('');
  const [unit, setUnit] = useState('');
  const [deadline, setDeadline] = useState('');

  function reset() {
    setTitle(''); setCriteria(''); setOwnerAgentId(''); setMetricLabel(''); setTargetValue(''); setUnit(''); setDeadline(''); setAdding(false);
  }
  function submit() {
    if (!title.trim()) return toast.error(en ? 'Title is required.' : 'العنوان مطلوب.');
    start(async () => {
      const res = await createGoal({
        title: title.trim(), successCriteria: criteria.trim() || null, ownerAgentId: ownerAgentId || null,
        metricLabel: metricLabel.trim() || null, targetValue: targetValue ? Number(targetValue) : null,
        unit: unit.trim() || null, deadline: deadline || null,
      });
      if (res.ok) { toast.success(en ? 'Goal created.' : 'أُنشئ الهدف.'); reset(); router.refresh(); }
      else toast.error(en ? 'Could not create.' : 'تعذّر الإنشاء.');
    });
  }

  return (
    <div className="space-y-4" dir={en ? 'ltr' : 'rtl'}>
      <div className="flex justify-end">
        <Button onClick={() => (adding ? reset() : setAdding(true))} size="sm" variant={adding ? 'outline' : 'default'}>
          {adding ? <X className="size-4" /> : <Plus className="size-4" />} {adding ? (en ? 'Cancel' : 'إلغاء') : (en ? 'New goal' : 'هدف جديد')}
        </Button>
      </div>

      {adding && (
        <div className="space-y-3 rounded-2xl border bg-muted/30 p-4">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={en ? 'Goal title (e.g. Grow bookings 20% this quarter)' : 'عنوان الهدف (مثل: زيادة الحجوزات 20% هذا الربع)'} />
          <Textarea value={criteria} onChange={(e) => setCriteria(e.target.value)} rows={2} placeholder={en ? 'Success criteria — how we know it is achieved' : 'معيار النجاح — كيف نعرف أنه تحقّق'} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs text-muted-foreground">{en ? 'Owner' : 'المسؤول'}
              <select value={ownerAgentId} onChange={(e) => setOwnerAgentId(e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-2 py-1.5 text-sm text-foreground">
                <option value="">—</option>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
            <Input value={metricLabel} onChange={(e) => setMetricLabel(e.target.value)} placeholder={en ? 'Metric (optional)' : 'المؤشّر (اختياري)'} className="self-end" />
            <div className="flex items-end gap-1">
              <Input value={targetValue} onChange={(e) => setTargetValue(e.target.value)} placeholder={en ? 'Target' : 'الهدف'} type="number" />
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={en ? 'unit' : 'وحدة'} className="w-16" />
            </div>
            <label className="text-xs text-muted-foreground">{en ? 'Deadline' : 'الموعد'}
              <Input value={deadline} onChange={(e) => setDeadline(e.target.value)} type="date" className="mt-1" />
            </label>
          </div>
          <Button onClick={submit} disabled={saving} size="sm">
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} {en ? 'Create goal' : 'إنشاء الهدف'}
          </Button>
        </div>
      )}

      {goals.length === 0 ? (
        <div className="rounded-2xl border bg-card p-10 text-center">
          <Target className="mx-auto size-8 text-muted-foreground/60" />
          <p className="mt-3 text-sm text-muted-foreground">{en ? 'No goals yet. Set an outcome for your workforce to pursue.' : 'لا أهداف بعد. حدّد نتيجة يسعى إليها فريقك.'}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {goals.map((g) => <GoalCard key={g.id} g={g} agents={agents} en={en} saving={saving} start={start} router={router} />)}
        </div>
      )}
    </div>
  );
}

function GoalCard({ g, agents, en, saving, start, router }: {
  g: GoalRow; agents: Agent[]; en: boolean; saving: boolean;
  start: (cb: () => Promise<void> | void) => void; router: ReturnType<typeof useRouter>;
}) {
  const confirm = useConfirm();
  const st = STATUS[g.status] ?? STATUS.ACTIVE;
  const [metric, setMetric] = useState(String(g.currentValue));
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAgent, setTaskAgent] = useState(g.tasks[0] ? '' : '');
  const [showTask, setShowTask] = useState(false);

  function act(fn: () => Promise<{ ok: boolean }>, ok: string) {
    start(async () => {
      const r = await fn();
      if (r.ok) { toast.success(ok); router.refresh(); } else toast.error(en ? 'Failed.' : 'فشل.');
    });
  }
  const overBudget = g.budgetMicros != null && g.spendMicros > g.budgetMicros;

  return (
    <div className="rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-semibold">
            <Target className="size-4 text-primary" />
            {g.title}
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${st.cls}`}>{en ? st.en : st.ar}</span>
          </p>
          {g.successCriteria && <p className="mt-0.5 text-xs text-muted-foreground">{g.successCriteria}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
            {g.ownerName && <span>{en ? 'Owner' : 'المسؤول'}: {g.ownerName}</span>}
            {g.deadline && <span className="inline-flex items-center gap-1"><CalendarClock className="size-3" />{new Date(g.deadline).toLocaleDateString(en ? 'en' : 'ar')}</span>}
            {g.budgetMicros != null && (
              <span className={`inline-flex items-center gap-1 ${overBudget ? 'text-red-500' : ''}`} dir="ltr"><Wallet className="size-3" />{money(g.spendMicros)} / {money(g.budgetMicros)}</span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {g.status === 'ACTIVE' && (
            <>
              <button onClick={() => act(() => setGoalStatus(g.id, 'ACHIEVED'), en ? 'Marked achieved.' : 'وُسم كمتحقّق.')} title={en ? 'Mark achieved' : 'وسمه كمتحقّق'} className="rounded-md p-1.5 text-muted-foreground hover:bg-emerald-500/10 hover:text-emerald-600"><Trophy className="size-4" /></button>
              <button onClick={() => act(() => setGoalStatus(g.id, 'PAUSED'), en ? 'Paused.' : 'أُوقف.')} title={en ? 'Pause' : 'إيقاف'} className="rounded-md p-1.5 text-muted-foreground hover:bg-accent"><Pause className="size-4" /></button>
            </>
          )}
          {(g.status === 'PAUSED' || g.status === 'MISSED') && (
            <button onClick={() => act(() => setGoalStatus(g.id, 'ACTIVE'), en ? 'Reactivated.' : 'أُعيد تفعيله.')} title={en ? 'Reactivate' : 'إعادة تفعيل'} className="rounded-md p-1.5 text-muted-foreground hover:bg-accent"><Play className="size-4" /></button>
          )}
          <button onClick={async () => { if (await confirm({ title: en ? 'Delete this goal?' : 'حذف هذا الهدف؟', destructive: true })) act(() => deleteGoal(g.id), en ? 'Deleted.' : 'حُذف.'); }} title={en ? 'Delete' : 'حذف'} className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="size-4" /></button>
        </div>
      </div>

      {/* Progress */}
      <div className="mt-3">
        <div className="mb-1 flex items-center justify-between text-xs">
          <span className="text-muted-foreground">
            {g.targetValue != null
              ? <>{g.metricLabel ?? (en ? 'Metric' : 'المؤشّر')}: <b className="text-foreground" dir="ltr">{g.currentValue}</b> / {g.targetValue} {g.unit ?? ''}</>
              : (en ? 'Task completion' : 'إنجاز المهام')}
          </span>
          <span className="font-semibold tabular-nums">{g.progress}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div className={`h-full rounded-full ${g.status === 'ACHIEVED' ? 'bg-emerald-500' : g.status === 'MISSED' ? 'bg-red-400' : 'bg-primary'}`} style={{ width: `${Math.max(2, g.progress)}%` }} />
        </div>
      </div>

      {/* Metric update (active + measurable) */}
      {g.status === 'ACTIVE' && g.targetValue != null && (
        <div className="mt-2 flex items-center gap-2">
          <Input value={metric} onChange={(e) => setMetric(e.target.value)} type="number" className="h-8 w-28" />
          <Button size="sm" variant="outline" className="h-8" disabled={saving}
            onClick={() => act(() => updateGoalMetric(g.id, Number(metric)), en ? 'Progress updated.' : 'حُدّث التقدّم.')}>
            {en ? 'Update metric' : 'تحديث المؤشّر'}
          </Button>
        </div>
      )}

      {/* Tasks */}
      {g.tasks.length > 0 && (
        <ul className="mt-3 space-y-1 border-t pt-2">
          {g.tasks.map((t) => (
            <li key={t.id} className="flex items-center gap-2 text-xs">
              <ListChecks className="size-3 text-muted-foreground" />
              <Link href="/agent-work" className="flex-1 truncate hover:underline">{t.title}</Link>
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{t.status}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Add task (decompose) */}
      {g.status === 'ACTIVE' && (
        showTask ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder={en ? 'Task for this goal' : 'مهمة لهذا الهدف'} className="h-8 flex-1 min-w-[160px]" />
            <select value={taskAgent} onChange={(e) => setTaskAgent(e.target.value)} className="h-8 rounded-lg border bg-background px-2 text-sm text-foreground">
              <option value="">{en ? 'assign to…' : 'أسنِد إلى…'}</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <Button size="sm" className="h-8" disabled={saving || !taskTitle.trim() || !taskAgent}
              onClick={() => act(async () => {
                const r = await addTaskToGoal({ goalId: g.id, title: taskTitle.trim(), agentId: taskAgent });
                if (r.ok) { setTaskTitle(''); setShowTask(false); }
                return r;
              }, en ? 'Task added.' : 'أُضيفت المهمة.')}>{en ? 'Add' : 'إضافة'}</Button>
            <button onClick={() => setShowTask(false)} className="text-xs text-muted-foreground hover:text-foreground">{en ? 'cancel' : 'إلغاء'}</button>
          </div>
        ) : (
          <button onClick={() => setShowTask(true)} className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline">
            <Plus className="size-3" /> {en ? 'Add a task' : 'إضافة مهمة'}
          </button>
        )
      )}
    </div>
  );
}
