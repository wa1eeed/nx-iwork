import { getTranslations, getLocale } from 'next-intl/server';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { getUserCompany } from '@/lib/companies';
import { getOrgStructure } from '@/lib/org/structure';
import { DepartmentManager } from '@/components/dashboard/department-manager';
import { OrgStructure } from '@/components/dashboard/org-structure';

export const dynamic = 'force-dynamic';

export default async function DepartmentsPage() {
  const t = await getTranslations('pages.departments');
  const locale = await getLocale();
  const en = locale === 'en';
  const session = await auth();
  const companyId = session?.user?.id ? await getUserCompany(session.user.id) : null;
  const org = companyId ? await getOrgStructure(companyId) : { nodes: [], departments: 0 };
  const ownerLabel = session?.user?.name || (en ? 'You (owner)' : 'المالك');

  const departments = companyId
    ? await db.department.findMany({
        where: { companyId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          nameEn: true,
          icon: true,
          color: true,
          description: true,
          landingVisible: true,
          tagline: true,
          _count: { select: { agents: true, services: true } },
        },
      })
    : [];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>

      {/* Interactive organizational structure — live reporting hierarchy. */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{en ? 'Organizational structure' : 'الهيكل التنظيمي'}</h2>
          <span className="text-xs text-muted-foreground">
            {org.nodes.length} {en ? 'employees' : 'موظف'} · {org.departments} {en ? 'departments' : 'قسم'}
          </span>
        </div>
        <OrgStructure nodes={org.nodes} ownerLabel={ownerLabel} en={en} />
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">{en ? 'Manage departments' : 'إدارة الأقسام'}</h2>
      <DepartmentManager
        departments={departments.map((d) => ({
          id: d.id,
          name: d.name,
          nameEn: d.nameEn,
          icon: d.icon,
          color: d.color,
          description: d.description,
          landingVisible: d.landingVisible,
          tagline: d.tagline,
          serviceCount: d._count.services,
          agentCount: d._count.agents,
        }))}
      />
      </section>
    </div>
  );
}
