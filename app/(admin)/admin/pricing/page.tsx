import { getPrices } from '@/lib/actions/admin-pricing';
import PricingManager from '@/components/admin/pricing-manager';

export const dynamic = 'force-dynamic';

// Super-Admin Pricing Center (BZNSS 2.0 §29). Prices live in the catalog (DB),
// never hard-coded; versions are immutable, provenance (source) is recorded.
export default async function AdminPricingPage() {
  const prices = await getPrices();
  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold">مركز التسعير</h1>
        <p className="text-sm text-gray-500">
          سجّل أسعار النماذج بوحدات العملة لكل مليون توكن (مثال: 2 = ‎$2/1M). الإصدارات ثابتة
          ويُعتمد الأحدث نفاذًا؛ سجّل المصدر الرسمي. لا تُثبَّت الأسعار في الكود — تُستخدم من الكتالوج.
        </p>
      </div>
      <PricingManager initial={prices} />
    </div>
  );
}
