import Link from 'next/link';
import { getLocale } from 'next-intl/server';
import { auth } from '@/lib/auth';
import { getUserCompany } from '@/lib/companies';
import { getPerformanceSummary } from '@/lib/perf/summary';
import { CheckCircle2, FileText, ListChecks, Coins, Wallet } from 'lucide-react';

export const dynamic = 'force-dynamic';

const money = (m: number, c: string) => `${c === 'USD' ? '$' : ''}${(m / 1_000_000).toFixed(2)}${c === 'USD' ? '' : ' ' + c}`;

// Performance & FinOps — real employee performance + cost. No vanity metrics;
// every value comes from ActivityEvent / AgentOutput / task counters / UsageEvent.
export default async function PerformancePage() {
  const locale = await getLocale();
  const en = locale === 'en';
  const session = await auth();
  const companyId = session?.user?.id ? await getUserCompany(session.user.id) : null;
  if (!companyId) return <div className="p-6 text-sm text-muted-foreground">{en ? 'No company linked.' : 'لا توجد شركة مرتبطة.'}</div>;
  const { company, employees } = await getPerformanceSummary(companyId);

  const tiles = [
    { icon: Coins, label: en ? 'Spend this month' : 'إنفاق هذا الشهر', value: money(company.spendThisMonthMicros, company.currency) },
    { icon: Wallet, label: en ? 'Budget left' : 'الميزانية المتبقّية', value: company.budgetLimitMicros != null ? `${money(company.budgetRemainingMicros ?? 0, company.currency)} / ${money(company.budgetLimitMicros, company.currency)}` : '—' },
    { icon: CheckCircle2, label: en ? 'Verified actions' : 'أعمال موثّقة', value: String(company.verifiedActions) },
    { icon: FileText, label: en ? 'Deliverables' : 'مخرجات', value: String(company.deliverables) },
    { icon: ListChecks, label: en ? 'Tasks completed' : 'مهام منجزة', value: String(company.tasksCompleted) },
  ];

  const th = 'px-3 py-2 text-start text-[11px] font-medium uppercase tracking-wide text-muted-foreground';
  const td = 'px-3 py-2.5 align-middle';

  return (
    <div className="space-y-6" dir={en ? 'ltr' : 'rtl'}>
      <div>
        <h1 className="text-xl font-semibold">{en ? 'Performance & FinOps' : 'الأداء والتكلفة'}</h1>
        <p className="text-sm text-muted-foreground">
          {en
            ? 'Verified work, deliverables, tasks, and metered cost per employee — from real runtime data, not estimates.'
            : 'الأعمال الموثّقة والمخرجات والمهام والتكلفة المُحاسَبة لكل موظف — من بيانات التشغيل الحقيقية لا تقديرات.'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border bg-card p-4">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><t.icon className="size-3.5" />{t.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums" dir="ltr">{t.value}</p>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40">
            <tr>
              <th className={th}>{en ? 'Employee' : 'الموظف'}</th>
              <th className={th}>{en ? 'Department' : 'القسم'}</th>
              <th className={th}>{en ? 'Verified' : 'موثّقة'}</th>
              <th className={th}>{en ? 'Deliverables' : 'مخرجات'}</th>
              <th className={th}>{en ? 'Tasks ✓/✗' : 'مهام ✓/✗'}</th>
              <th className={th}>{en ? 'Spend' : 'التكلفة'}</th>
            </tr>
          </thead>
          <tbody>
            {employees.length === 0 ? (
              <tr><td className={td} colSpan={6}>{en ? 'No employees yet.' : 'لا موظفين بعد.'}</td></tr>
            ) : (
              employees.map((e) => (
                <tr key={e.id} className="border-t">
                  <td className={td}>
                    <Link href={`/agents/${e.id}`} className="font-medium hover:underline">{en ? e.nameEn ?? e.name : e.name}</Link>
                  </td>
                  <td className={`${td} text-muted-foreground`}>{e.department ?? '—'}</td>
                  <td className={`${td} tabular-nums`}>{e.verifiedActions}</td>
                  <td className={`${td} tabular-nums`}>{e.deliverables}</td>
                  <td className={`${td} tabular-nums`}>
                    <span className="text-green-600 dark:text-green-400">{e.tasksCompleted}</span>
                    <span className="text-muted-foreground"> / </span>
                    <span className={e.tasksFailed > 0 ? 'text-destructive' : 'text-muted-foreground'}>{e.tasksFailed}</span>
                  </td>
                  <td className={`${td} font-medium tabular-nums`} dir="ltr">{money(e.spendMicros, company.currency)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {en
          ? 'Spend is settled, metered cost (UsageEvent). Verified = evidence-checked writes (ActivityEvent).'
          : 'التكلفة = الإنفاق المُسوّى والمُحاسَب (UsageEvent). موثّقة = كتابات تحقّق منها النظام بالأدلّة (ActivityEvent).'}
      </p>
    </div>
  );
}
