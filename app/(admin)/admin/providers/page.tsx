import { getProviderCredentials } from '@/lib/actions/admin-providers';
import ProvidersManager from '@/components/admin/providers-manager';

export const dynamic = 'force-dynamic';

// Super-Admin AI-provider management (BZNSS 2.0 §4/§7): add/activate/test a
// provider API key (e.g. Claude) securely, no code change or redeploy.
export default async function AdminProvidersPage() {
  const providers = await getProviderCredentials();
  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold">مزوّدو الذكاء الاصطناعي</h1>
        <p className="text-sm text-gray-500">
          أضف مفتاح مزوّد، فعّله، واختبر الاتصال. المفاتيح تُخزَّن مشفّرة (AES-256-GCM) ولا تظهر في
          الواجهة أو السجلّات مطلقاً. ترتيب الاستخدام: المفتاح المُخزَّن هنا ثم متغيّر البيئة.
        </p>
      </div>
      <ProvidersManager initial={providers} />
    </div>
  );
}
