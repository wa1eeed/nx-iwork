import { auth } from '@/lib/auth';
import { getUserCompany } from '@/lib/companies';
import { getProposals } from '@/lib/actions/recruitment';
import { ensureConductor } from '@/lib/agent/conductor';
import { Recruitment } from '@/components/dashboard/recruitment';

export const dynamic = 'force-dynamic';

// Dynamic recruitment (§5): chat the Maestro to request a hire → it drafts a Job
// Proposal → the owner reviews & approves it here → the real employee is created.
export default async function HirePage() {
  const session = await auth();
  const companyId = session?.user?.id ? await getUserCompany(session.user.id) : null;
  if (!companyId) {
    return <div className="p-6 text-sm text-muted-foreground" dir="rtl">لا توجد شركة مرتبطة بحسابك.</div>;
  }
  const [proposals, conductor] = await Promise.all([getProposals(), ensureConductor(companyId)]);
  return <Recruitment proposals={proposals} conductorId={conductor.id} conductorName={conductor.name} />;
}
