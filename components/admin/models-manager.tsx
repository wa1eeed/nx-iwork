'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { Plus, Trash2, Star, Loader2, CheckCircle2, AlertTriangle, CircleDollarSign, Cpu } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { createAiModel, toggleAiModel, setDefaultAiModel, deleteAiModel } from '@/lib/actions/admin-models';

const PROVIDERS = ['anthropic', 'openai', 'google', 'vertex'] as const;
const TIERS = ['HAIKU', 'SONNET', 'OPUS'] as const;

const PROVIDER_LABEL: Record<string, string> = {
  anthropic: 'Anthropic · Claude',
  openai: 'OpenAI',
  google: 'Google · Gemini',
  vertex: 'Google Vertex',
};

const PROVIDER_STYLE: Record<string, string> = {
  vertex: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
  google: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  anthropic: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  openai: 'bg-violet-500/15 text-violet-600 dark:text-violet-400',
};

// Known models per provider → one-click prefill of id + label + tier. Keeps the
// free-text id for anything newer. This is what makes the picker show models
// BY PROVIDER instead of a bare id box + a tier dropdown.
type Suggestion = { modelId: string; label: string; tier: (typeof TIERS)[number] };
const PROVIDER_MODELS: Record<string, Suggestion[]> = {
  anthropic: [
    { modelId: 'claude-opus-4-8', label: 'Claude Opus 4.8', tier: 'OPUS' },
    { modelId: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', tier: 'SONNET' },
    { modelId: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', tier: 'HAIKU' },
  ],
  openai: [
    { modelId: 'gpt-4o', label: 'GPT-4o', tier: 'OPUS' },
    { modelId: 'gpt-4o-mini', label: 'GPT-4o mini', tier: 'HAIKU' },
    { modelId: 'o3', label: 'OpenAI o3', tier: 'OPUS' },
  ],
  google: [
    { modelId: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', tier: 'OPUS' },
    { modelId: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', tier: 'SONNET' },
  ],
  vertex: [
    { modelId: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', tier: 'OPUS' },
    { modelId: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', tier: 'SONNET' },
  ],
};

const TIER_STYLE: Record<string, string> = {
  HAIKU: 'bg-muted text-muted-foreground',
  SONNET: 'bg-primary/10 text-primary',
  OPUS: 'bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-400',
};

export interface ModelRow {
  id: string;
  provider: string;
  modelId: string;
  label: string;
  tier: 'HAIKU' | 'SONNET' | 'OPUS';
  enabled: boolean;
  isDefault: boolean;
  price: { inputPerM: number; outputPerM: number; currency: string } | null;
}

const EMPTY = { provider: 'anthropic', modelId: '', label: '', tier: 'SONNET' };

export function ModelsManager({ models, connected }: { models: ModelRow[]; connected: string[] }) {
  const confirm = useConfirm();
  const [busy, start] = useTransition();
  const [form, setForm] = useState({ ...EMPTY });

  const connectedSet = new Set(connected);
  const input = 'rounded-lg border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring';
  const money = (p: ModelRow['price']) => {
    if (!p) return null;
    const sym = p.currency === 'USD' ? '$' : '';
    const suffix = p.currency === 'USD' ? '' : ' ' + p.currency;
    return `${sym}${p.inputPerM} / ${sym}${p.outputPerM}${suffix}`;
  };

  const groups = PROVIDERS.map((p) => ({ provider: p, items: models.filter((m) => m.provider === p) })).filter(
    (g) => g.items.length > 0,
  );

  function add() {
    if (!form.modelId.trim() || !form.label.trim()) return;
    start(async () => {
      const res = await createAiModel({
        provider: form.provider as (typeof PROVIDERS)[number],
        modelId: form.modelId.trim(),
        label: form.label.trim(),
        tier: form.tier as (typeof TIERS)[number],
      });
      if (res.ok) {
        toast.success('أُضيف النموذج');
        setForm({ ...EMPTY, provider: form.provider });
      } else toast.error(res.error === 'duplicate' ? 'هذا النموذج موجود مسبقاً' : 'تعذّر الإضافة');
    });
  }
  const toggle = (m: ModelRow) => start(async () => { await toggleAiModel(m.id, !m.enabled); });
  const makeDefault = (m: ModelRow) => start(async () => { await setDefaultAiModel(m.id); toast.success(`${m.label} أصبح الافتراضي`); });
  async function remove(m: ModelRow) {
    if (!(await confirm({ title: `حذف ${m.label}؟`, description: 'الوكلاء الذين يستخدمونه يرجعون إلى فئتهم.', destructive: true, confirmLabel: 'حذف', cancelLabel: 'إلغاء' }))) return;
    start(async () => { await deleteAiModel(m.id); });
  }

  return (
    <div dir="rtl" className="space-y-6">
      <header className="flex items-start gap-3">
        <span className="mt-0.5 grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><Cpu className="size-5" /></span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">نماذج الذكاء الاصطناعي</h1>
          <p className="text-sm text-muted-foreground">
            النماذج المتاحة لوكلاء كل الشركات، مجمّعة حسب المزوّد. كل نموذج يحمل فئته وسعره من الكتالوج. المزوّد
            <span className="text-amber-600 dark:text-amber-400"> بلا مفتاح </span>لن يعمل — أضِف مفتاحه من «المزوّدون»، وسعره من «مركز التسعير».
          </p>
        </div>
      </header>

      {/* Add a model — per-provider suggestions prefill id + name + tier. */}
      <section className="rounded-2xl border bg-card p-5">
        <p className="mb-3 text-sm font-semibold">إضافة نموذج</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            المزوّد
            <select className={input} value={form.provider} onChange={(e) => setForm((f) => ({ ...f, provider: e.target.value, modelId: '', label: '' }))}>
              {PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-muted-foreground lg:col-span-2">
            معرّف النموذج
            <input className={input} dir="ltr" placeholder="claude-sonnet-5-5" value={form.modelId} onChange={(e) => setForm((f) => ({ ...f, modelId: e.target.value }))} />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            الاسم المعروض
            <input className={input} placeholder="Claude Sonnet 5.5" value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            الفئة (قدرة، لا نموذج)
            <select className={input} value={form.tier} onChange={(e) => setForm((f) => ({ ...f, tier: e.target.value }))}>
              {TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
        </div>
        {(PROVIDER_MODELS[form.provider] ?? []).length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">نماذج {form.provider}:</span>
            {PROVIDER_MODELS[form.provider].map((s) => (
              <button
                key={s.modelId}
                type="button"
                onClick={() => setForm((f) => ({ ...f, modelId: s.modelId, label: s.label, tier: s.tier }))}
                className={cn('rounded-full border px-2.5 py-1 font-medium transition hover:bg-accent', form.modelId === s.modelId && 'border-primary bg-primary/5 ring-1 ring-primary')}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
        <div className="mt-4">
          <button onClick={add} disabled={busy || !form.modelId.trim() || !form.label.trim()} className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3.5 py-2 text-sm font-medium text-background transition hover:opacity-90 disabled:opacity-50">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} إضافة النموذج
          </button>
        </div>
      </section>

      {/* Registry grouped by provider, with live connection + price. */}
      {groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">لا نماذج بعد — أضِف واحداً بالأعلى.</div>
      ) : (
        groups.map((g) => {
          const isConnected = connectedSet.has(g.provider);
          return (
            <section key={g.provider} className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', PROVIDER_STYLE[g.provider] ?? 'bg-muted')}>{PROVIDER_LABEL[g.provider] ?? g.provider}</span>
                  <span className="text-xs text-muted-foreground">{g.items.length} نموذج</span>
                </div>
                {isConnected ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700 dark:bg-green-500/15 dark:text-green-400">
                    <CheckCircle2 className="size-3.5" /> مزوّد متصل
                  </span>
                ) : (
                  <Link href="/admin/providers" className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700 transition hover:bg-amber-200 dark:bg-amber-500/15 dark:text-amber-400">
                    <AlertTriangle className="size-3.5" /> بلا مفتاح — إضافة
                  </Link>
                )}
              </div>

              <div className="grid gap-2">
                {g.items.map((m) => (
                  <div key={m.id} className={cn('flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4', !isConnected && 'opacity-80')}>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{m.label}</p>
                        {m.isDefault && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                            <Star className="size-2.5 fill-current" /> افتراضي
                          </span>
                        )}
                        <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-medium', TIER_STYLE[m.tier])}>{m.tier}</span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        <span className="font-mono" dir="ltr">{m.modelId}</span>
                        {m.price ? (
                          <span className="inline-flex items-center gap-1 text-foreground/70" dir="ltr">
                            <CircleDollarSign className="size-3" />{money(m.price)} /1M
                          </span>
                        ) : (
                          <Link href="/admin/pricing" className="inline-flex items-center gap-1 text-amber-600 hover:underline dark:text-amber-400">
                            <CircleDollarSign className="size-3" /> بلا سعر — حدّد
                          </Link>
                        )}
                      </div>
                    </div>

                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs">
                      <input type="checkbox" checked={m.enabled} onChange={() => toggle(m)} disabled={busy} className="size-4 accent-foreground" />
                      {m.enabled ? 'مُفعّل' : 'مُعطّل'}
                    </label>
                    {!m.isDefault && (
                      <button onClick={() => makeDefault(m)} disabled={busy} className="rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:bg-accent disabled:opacity-50">تعيين افتراضي</button>
                    )}
                    <button onClick={() => remove(m)} disabled={busy} aria-label="حذف" className="rounded-lg border px-2.5 py-1 text-xs text-muted-foreground transition hover:text-destructive disabled:opacity-50">
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
