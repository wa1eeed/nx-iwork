import { getLocale } from 'next-intl/server';
import { auth } from '@/lib/auth';
import { dashboardCompanyIdOrRedirect } from '@/lib/companies';
import { getOfficeFloor } from '@/lib/office/floor';
import { VirtualOffice } from '@/components/dashboard/virtual-office';

// The Interactive Virtual Office — the AI workforce arranged as a floor of
// department rooms, with each employee's real presence, current activity, and
// live task load. Inspect or message any employee from their desk.
export const dynamic = 'force-dynamic';

export default async function OfficePage() {
  const session = await auth();
  const companyId = await dashboardCompanyIdOrRedirect(session);
  const [floor, locale] = await Promise.all([getOfficeFloor(companyId), getLocale()]);

  return <VirtualOffice initial={floor} locale={locale === 'en' ? 'en' : 'ar'} />;
}
