import Link from 'next/link';
import { getLocale } from 'next-intl/server';
import { auth } from '@/lib/auth';
import { getUserCompany } from '@/lib/companies';
import { getCapabilitiesOverview, type Capability, type CapStatus } from '@/lib/capabilities/overview';
import { Cpu, Globe, Search, Brain, Wand2, Plug, Wrench, ArrowLeft, type LucideIcon } from 'lucide-react';

export const dynamic = 'force-dynamic';

const STATUS: Record<CapStatus, { ar: string; en: string; cls: string }> = {
  connected: { ar: 'متصل', en: 'Connected', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  available: { ar: 'متاح', en: 'Available', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  required_unavailable: { ar: 'مطلوب — غير متصل', en: 'Needs connection', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' },
  empty: { ar: 'غير مُهيّأ', en: 'Not set up', cls: 'bg-muted text-muted-foreground' },
};

const META: Record<string, { icon: LucideIcon; ar: string; en: string; descAr: string; descEn: string; manageAr: string; manageEn: string }> = {
  ai: { icon: Cpu, ar: 'نماذج الذكاء', en: 'AI models', descAr: 'النموذج الذي يشغّل الموظفين الرقميين.', descEn: 'The model that powers the digital employees.', manageAr: 'يُدار من لوحة الأدمن', manageEn: 'Managed in Super Admin' },
  webFetch: { icon: Globe, ar: 'قراءة الويب', en: 'Web fetch', descAr: 'قراءة صفحات ويب عامة بأمان (SSRF‑safe).', descEn: 'Read public web pages safely (SSRF-safe).', manageAr: 'مُفعّل تلقائياً', manageEn: 'Always on' },
  webSearch: { icon: Search, ar: 'البحث في الويب', en: 'Web search', descAr: 'بحث حيّ عبر مزوّد بحث (Tavily/Brave).', descEn: 'Live search via a provider (Tavily/Brave).', manageAr: 'يربطه الأدمن', manageEn: 'Connected in Super Admin' },
  knowledge: { icon: Brain, ar: 'دماغ الشركة', en: 'Company Brain', descAr: 'المعرفة المؤسسية المشتركة للموظفين.', descEn: 'Shared organizational knowledge.', manageAr: 'إدارة المعرفة', manageEn: 'Manage knowledge' },
  skills: { icon: Wand2, ar: 'المهارات', en: 'Skills', descAr: 'مهارات قابلة للإسناد تضيف قدرات وتعليمات.', descEn: 'Assignable skills that add capabilities.', manageAr: 'إدارة المهارات', manageEn: 'Manage skills' },
  integrations: { icon: Plug, ar: 'التكاملات (MCP)', en: 'Integrations (MCP)', descAr: 'خوادم MCP وأدوات خارجية.', descEn: 'MCP servers & external tools.', manageAr: 'إدارة التكاملات', manageEn: 'Manage integrations' },
  tools: { icon: Wrench, ar: 'أدوات الموظفين', en: 'Agent tools', descAr: 'القدرات المدمجة القابلة للمنح للموظفين.', descEn: 'Built-in capabilities grantable to employees.', manageAr: 'تُمنح لكل موظف', manageEn: 'Granted per employee' },
};

// Knowledge & Capabilities — what the workforce can do, and whether it's actually
// connected. Makes the available / connected / required-but-unavailable
// distinction explicit; links to each capability's own workspace.
export default async function CapabilitiesPage() {
  const locale = await getLocale();
  const en = locale === 'en';
  const session = await auth();
  const companyId = session?.user?.id ? await getUserCompany(session.user.id) : null;
  if (!companyId) return <div className="p-6 text-sm text-muted-foreground">{en ? 'No company linked.' : 'لا توجد شركة مرتبطة.'}</div>;
  const cap = await getCapabilitiesOverview(companyId);
  const order: Capability[] = [cap.ai, cap.knowledge, cap.skills, cap.webFetch, cap.webSearch, cap.integrations, cap.tools];

  return (
    <div className="space-y-6" dir={en ? 'ltr' : 'rtl'}>
      <div>
        <h1 className="text-xl font-semibold">{en ? 'Knowledge & Capabilities' : 'المعرفة والقدرات'}</h1>
        <p className="text-sm text-muted-foreground">
          {en
            ? 'What your AI workforce can do — and whether each capability is connected. A capability is only usable when it is connected/authorized, not merely available.'
            : 'ما يستطيع فريقك الرقمي فعله — وهل كل قدرة متصلة فعلاً. القدرة لا تُستخدم إلا إذا كانت متصلة/مصرّحة، لا لمجرد أنها متاحة.'}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {order.map((c) => {
          const m = META[c.key];
          const st = STATUS[c.status];
          const Icon = m.icon;
          const body = (
            <div className="flex h-full flex-col rounded-2xl border bg-card p-4 transition group-hover:bg-accent/40">
              <div className="flex items-start justify-between gap-2">
                <span className="grid size-9 place-items-center rounded-xl bg-muted text-foreground/70"><Icon className="size-4" /></span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>{en ? st.en : st.ar}</span>
              </div>
              <p className="mt-2 font-semibold">{en ? m.en : m.ar}{c.detail ? <span className="ms-1 text-xs font-normal text-muted-foreground" dir="ltr">· {c.detail}</span> : null}</p>
              <p className="mt-0.5 flex-1 text-xs text-muted-foreground">{en ? m.descEn : m.descAr}</p>
              <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                {c.href ? (en ? m.manageEn : m.manageAr) : <span className="text-muted-foreground">{en ? m.manageEn : m.manageAr}</span>}
                {c.href ? <ArrowLeft className="size-3 ltr:rotate-180" /> : null}
              </p>
            </div>
          );
          return c.href ? (
            <Link key={c.key} href={c.href} className="group block">{body}</Link>
          ) : (
            <div key={c.key} className="group">{body}</div>
          );
        })}
      </div>
    </div>
  );
}
