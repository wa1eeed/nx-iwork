import { getLocale } from 'next-intl/server';
import { getKnowledgeStats } from '@/lib/admin/knowledge-stats';
import { Brain, Database, Cpu, CheckCircle2, AlertTriangle } from 'lucide-react';

export const dynamic = 'force-dynamic';

// Super-Admin: platform-wide Company Brain & embeddings health. Reuses the
// existing embedding config (Vertex) — no duplicate provider system. Real
// aggregate numbers across all tenants; honest about what is deferred.
export default async function AdminKnowledgePage() {
  const en = (await getLocale()) === 'en';
  const s = await getKnowledgeStats();
  const idxPct = s.knowledge.total ? Math.round((s.knowledge.indexed / s.knowledge.total) * 100) : 0;

  return (
    <div className="space-y-6" dir={en ? 'ltr' : 'rtl'}>
      <div>
        <h1 className="text-2xl font-bold">{en ? 'Knowledge & Embeddings' : 'المعرفة والتضمين'}</h1>
        <p className="text-sm text-muted-foreground">
          {en
            ? 'Platform-wide Company Brain and embedding health. Retrieval runs on keywords (pg_trgm) even when embeddings are off; semantic ranking turns on once an embedding provider is configured.'
            : 'صحة «دماغ الشركة» والتضمين على مستوى المنصّة. الاسترجاع يعمل بالكلمات (pg_trgm) حتى والتضمين مُطفأ؛ والترتيب الدلالي يُفعَّل عند ضبط مزوّد التضمين.'}
        </p>
      </div>

      {/* Embedding provider (reuses lib/ai/embeddings — the one embedding path). */}
      <section className="rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-2">
          <Cpu className="size-4 text-muted-foreground" />
          <h2 className="font-semibold">{en ? 'Embedding provider' : 'مزوّد التضمين'}</h2>
          <span className={`ms-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${s.embeddings.configured ? 'bg-emerald-500/15 text-emerald-600' : 'bg-amber-500/15 text-amber-600'}`}>
            {s.embeddings.configured ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
            {s.embeddings.configured ? (en ? 'Configured' : 'مهيّأ') : (en ? 'Not configured (keyword mode)' : 'غير مهيّأ (وضع الكلمات)')}
          </span>
        </div>
        <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
          <Field label={en ? 'Provider' : 'المزوّد'} value={s.embeddings.provider} />
          <Field label={en ? 'Model' : 'النموذج'} value={s.embeddings.model} mono />
          <Field label={en ? 'Dimensions' : 'الأبعاد'} value={String(s.embeddings.dimensions)} mono />
        </div>
      </section>

      {/* Headline metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Brain} label={en ? 'Knowledge items' : 'عناصر المعرفة'} value={s.knowledge.total} sub={`${s.knowledge.tenantsWithKnowledge} ${en ? 'tenants' : 'منشأة'}`} />
        <Stat icon={Cpu} label={en ? 'Semantically indexed' : 'مفهرس دلالياً'} value={s.knowledge.indexed} sub={`${idxPct}% ${en ? 'coverage' : 'تغطية'}`} />
        <Stat icon={Database} label={en ? 'Agent memories' : 'ذاكرات الموظفين'} value={s.memory.total} sub={`${s.memory.indexed} ${en ? 'indexed' : 'مفهرسة'}`} />
        <Stat icon={CheckCircle2} label={en ? 'Owner-approved' : 'معتمدة من المالك'} value={s.knowledge.byVerification.OWNER_APPROVED ?? 0} sub={`${s.knowledge.byVerification.UNVERIFIED ?? 0} ${en ? 'awaiting review' : 'بانتظار المراجعة'}`} />
      </div>

      {/* Verification + status breakdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Breakdown title={en ? 'By verification' : 'حسب التوثيق'} data={s.knowledge.byVerification} />
        <Breakdown title={en ? 'By status' : 'حسب الحالة'} data={s.knowledge.byStatus} />
      </div>

      {/* Top tenants */}
      {s.topTenants.length > 0 && (
        <section className="rounded-2xl border bg-card p-4">
          <h2 className="mb-3 font-semibold">{en ? 'Top tenants by knowledge' : 'أكثر المنشآت معرفةً'}</h2>
          <ul className="divide-y">
            {s.topTenants.map((t) => (
              <li key={t.companyId} className="flex items-center justify-between py-2 text-sm">
                <span className="truncate">{t.name}</span>
                <span className="font-semibold tabular-nums">{t.items}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Honest deferred scope */}
      <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
        {en
          ? 'Deferred (fail-closed, not yet live): paid-embedding usage metering through the Billing/Pricing catalog, a multi-provider embedding registry, and per-tenant knowledge/memory/retrieval limits & entitlements. Today embeddings run through the managed Vertex path; keyword retrieval is always available.'
          : 'مؤجَّل (fail-closed، غير مُفعّل بعد): محاسبة استهلاك التضمين المدفوع عبر كتالوج الفوترة/التسعير، وسجلّ مزوّدي تضمين متعدّد، وحدود/استحقاقات المعرفة والذاكرة والاسترجاع لكل منشأة. حالياً يمرّ التضمين عبر مسار Vertex المُدار، والاسترجاع بالكلمات متاح دائماً.'}
      </p>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-xl bg-muted/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={`mt-0.5 font-medium ${mono ? 'font-mono text-xs' : ''}`} dir="ltr">{value}</p>
    </div>
  );
}

function Stat({ icon: Icon, label, value, sub }: { icon: typeof Brain; label: string; value: number; sub?: string }) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className="size-4" />
        <span className="text-xs">{label}</span>
      </div>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Breakdown({ title, data }: { title: string; data: Record<string, number> }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, v]) => s + v, 0) || 1;
  return (
    <section className="rounded-2xl border bg-card p-4">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">—</p>
      ) : (
        <ul className="space-y-2">
          {entries.map(([k, v]) => (
            <li key={k} className="text-sm">
              <div className="mb-0.5 flex justify-between">
                <span className="font-mono text-xs text-muted-foreground">{k}</span>
                <span className="font-semibold tabular-nums">{v}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary/60" style={{ width: `${(v / total) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
