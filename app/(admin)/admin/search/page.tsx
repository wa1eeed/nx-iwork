import { getSearchProviders } from '@/lib/actions/admin-search';
import SearchProvidersManager from '@/components/admin/search-providers-manager';

export const dynamic = 'force-dynamic';

// Super-Admin: search providers for the Search Gateway (Integration Gateway §2).
// Keys are stored encrypted (same store as AI providers). The employee's
// web_search auto-uses the enabled provider by priority — no code change.
export default async function AdminSearchPage() {
  const providers = await getSearchProviders();
  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold">مزوّدو البحث</h1>
        <p className="text-sm text-gray-500">
          اربط مزوّد بحث (Tavily أو Brave) ليستخدمه الموظفون عبر أداة <code dir="ltr">web_search</code> — دون تعديل كود أو إعادة نشر.
          المفاتيح تُخزَّن مشفّرة (AES-256-GCM) ولا تظهر في الواجهة أو السجلّات. الأولوية: Tavily ثم Brave. كل بحث يمرّ عبر البوّابة
          مع حجز وتسوية الميزانية وتسجيل الاستهلاك (fail-closed بلا سياق محاسبي).
        </p>
      </div>
      <SearchProvidersManager initial={providers} />
    </div>
  );
}
