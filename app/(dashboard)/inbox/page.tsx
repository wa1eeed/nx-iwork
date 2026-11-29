import Link from 'next/link';
import { getLocale } from 'next-intl/server';
import { auth } from '@/lib/auth';
import { getUserCompany } from '@/lib/companies';
import { getInbox, type InboxKind } from '@/lib/inbox/items';
import { ShieldCheck, UserPlus, FileText, Inbox as InboxIcon, ArrowLeft } from 'lucide-react';

export const dynamic = 'force-dynamic';

const KIND: Record<InboxKind, { icon: typeof FileText; ar: string; en: string; cls: string; actionAr: string; actionEn: string }> = {
  approval: { icon: ShieldCheck, ar: 'موافقة مطلوبة', en: 'Approval', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', actionAr: 'راجع القرار', actionEn: 'Review' },
  hire: { icon: UserPlus, ar: 'عرض توظيف', en: 'Job proposal', cls: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400', actionAr: 'راجع واعتمد', actionEn: 'Review & approve' },
  deliverable: { icon: FileText, ar: 'مخرج للمراجعة', en: 'Deliverable', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400', actionAr: 'راجع', actionEn: 'Review' },
};

// Agent Inbox — unified "what needs you": approvals, pending hires, deliverables
// awaiting review. Real, actionable; each item links to where it's resolved.
export default async function InboxPage() {
  const locale = await getLocale();
  const en = locale === 'en';
  const session = await auth();
  const companyId = session?.user?.id ? await getUserCompany(session.user.id) : null;
  if (!companyId) return <div className="p-6 text-sm text-muted-foreground">{en ? 'No company linked.' : 'لا توجد شركة مرتبطة.'}</div>;
  const { items, counts } = await getInbox(companyId);
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div className="space-y-6" dir={en ? 'ltr' : 'rtl'}>
      <div>
        <h1 className="text-xl font-semibold">{en ? 'Agent Inbox' : 'البريد الوارد'}</h1>
        <p className="text-sm text-muted-foreground">
          {en ? 'Everything from your AI workforce that needs your decision, in one place.' : 'كل ما يحتاج قرارك من فريق وكلائك في مكان واحد.'}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {([['approval', counts.approvals], ['hire', counts.hires], ['deliverable', counts.deliverables]] as [InboxKind, number][]).map(([k, n]) => {
          const meta = KIND[k];
          return (
            <div key={k} className="rounded-2xl border bg-card p-4">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><meta.icon className="size-3.5" />{en ? meta.en : meta.ar}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{n}</p>
            </div>
          );
        })}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed p-12 text-center">
          <InboxIcon className="size-8 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">{en ? 'All clear — nothing needs you right now.' : 'لا شيء يحتاج تدخّلك الآن. 🎉'}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((it) => {
            const meta = KIND[it.kind];
            return (
              <Link key={it.id} href={it.href} className="group flex items-center gap-3 rounded-2xl border bg-card p-4 transition hover:bg-accent/50">
                <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${meta.cls}`}>
                  <meta.icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${meta.cls}`}>{en ? meta.en : meta.ar}</span>
                    <p className="truncate font-medium">{it.title}</p>
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    {it.agentName && <span>{it.agentName}</span>}
                    {it.agentName && <span>·</span>}
                    <span className="tabular-nums">{fmt.format(new Date(it.at))}</span>
                    {it.subtitle && <span className="truncate">· {it.subtitle}</span>}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                  {en ? meta.actionEn : meta.actionAr}
                  <ArrowLeft className="size-3.5 rtl:rotate-0 ltr:rotate-180" />
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
