import { getLocale } from 'next-intl/server';
import { getToolRegistry, toolRegistryStats, type ToolDefinition } from '@/lib/agent/tool-registry';
import { Wrench, ShieldAlert, Eye, Pencil } from 'lucide-react';

export const dynamic = 'force-dynamic';

// Super-Admin: the Central Tool Registry (Master Vision §13) — the single source
// of truth for every built-in tool's contract. Read-only; no handler code or
// secrets are exposed.
const RISK_CLS: Record<string, string> = {
  LOW: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  MEDIUM: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  HIGH: 'bg-red-500/15 text-red-600 dark:text-red-400',
};

export default async function AdminToolsPage() {
  const en = (await getLocale()) === 'en';
  const registry = getToolRegistry();
  const stats = toolRegistryStats();
  const byCategory = new Map<string, ToolDefinition[]>();
  for (const t of registry) {
    const arr = byCategory.get(t.category) ?? [];
    arr.push(t);
    byCategory.set(t.category, arr);
  }

  return (
    <div className="space-y-6" dir={en ? 'ltr' : 'rtl'}>
      <div>
        <h1 className="text-2xl font-bold">{en ? 'Tool Registry' : 'سجلّ الأدوات'}</h1>
        <p className="text-sm text-muted-foreground">
          {en
            ? 'The single source of truth for every built-in agent tool — contract, classification, risk and policy. Every tool runs through the Tool Gateway / Policy Gate; none bypasses it.'
            : 'المصدر المرجعي الوحيد لكل أداة مدمجة — العقد والتصنيف والمخاطرة والسياسة. كل أداة تمرّ عبر بوّابة الأدوات/بوّابة السياسة، ولا شيء يتجاوزها.'}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label={en ? 'Tools' : 'أدوات'} value={stats.total} />
        <Stat label={en ? 'Writes' : 'كتابة'} value={stats.writes} />
        <Stat label={en ? 'Sensitive' : 'حسّاسة'} value={stats.sensitive} />
        <Stat label={en ? 'Confidential data' : 'بيانات سرّية'} value={stats.confidential} />
        <Stat label={en ? 'High risk' : 'خطورة عالية'} value={stats.byRisk.HIGH} />
      </div>

      {[...byCategory.entries()].map(([category, tools]) => (
        <section key={category} className="rounded-2xl border bg-card">
          <h2 className="border-b px-4 py-2 text-sm font-semibold capitalize">{category} · {tools.length}</h2>
          <ul className="divide-y">
            {tools.map((t) => (
              <li key={t.id} className="px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 font-medium">
                      {t.readWrite === 'write' ? <Pencil className="size-3.5 text-amber-500" /> : <Eye className="size-3.5 text-muted-foreground" />}
                      <code className="text-sm" dir="ltr">{t.id}</code>
                      <span className="text-xs font-normal text-muted-foreground" dir="ltr">v{t.version}</span>
                      {t.sensitive && <span className="inline-flex items-center gap-0.5 rounded-full bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-600"><ShieldAlert className="size-3" />{en ? 'sensitive' : 'حسّاسة'}</span>}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{t.description}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${RISK_CLS[t.riskLevel]}`}>{t.riskLevel}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <Badge>{t.sideEffect}</Badge>
                  <Badge>{t.dataClassification}</Badge>
                  <Badge>{en ? 'gate' : 'بوّابة'}: {t.gate}</Badge>
                  {t.approvalRequired && <Badge tone="amber">{en ? 'approval-gated' : 'يتطلّب موافقة'}</Badge>}
                  <Badge>{en ? 'verify' : 'تحقّق'}: {t.verification}</Badge>
                  <Badge>{en ? 'audit' : 'تدقيق'}: {t.auditLevel}</Badge>
                  <Badge>{en ? 'cost' : 'تكلفة'}: {t.costModel}</Badge>
                  <Badge>{t.idempotent ? (en ? 'idempotent' : 'idempotent') : (en ? 'non-idempotent' : 'غير idempotent')}</Badge>
                  {t.integrationDeps.map((d) => <Badge key={d} tone="sky">{d}</Badge>)}
                  {t.entitlement && <Badge tone="violet">{en ? 'entitlement' : 'استحقاق'}: {t.entitlement}</Badge>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <p className="rounded-xl border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
        <Wrench className="me-1 inline size-3.5" />
        {en
          ? 'Tool definitions are assembled from the authoritative sources (schema, policy classification, module gate, grouping) — not re-declared. Definition is separate from execution: the handler is executeTool, gated by the Policy Gate. MCP tools are added per-company at runtime (sideEffect: external) and run through the same gateway.'
          : 'تُجمَّع تعريفات الأدوات من مصادرها المرجعية (المخطّط، تصنيف السياسة، بوّابة الموديول، التجميع) — بلا إعادة تعريف. التعريف منفصل عن التنفيذ: المنفّذ executeTool خلف بوّابة السياسة. أدوات MCP تُضاف لكل منشأة وقت التشغيل (sideEffect: external) وتمرّ عبر البوّابة نفسها.'}
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

function Badge({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'muted' | 'amber' | 'sky' | 'violet' }) {
  const cls =
    tone === 'amber' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
    : tone === 'sky' ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
    : tone === 'violet' ? 'bg-violet-500/15 text-violet-600 dark:text-violet-400'
    : 'bg-muted text-muted-foreground';
  return <span className={`rounded-full px-1.5 py-0.5 font-medium ${cls}`} dir="ltr">{children}</span>;
}
