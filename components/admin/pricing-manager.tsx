'use client';

import { useState, useTransition } from 'react';
import { addPrice, type PriceRow } from '@/lib/actions/admin-pricing';

const PROVIDERS = ['anthropic', 'openai', 'google', 'vertex'] as const;

const EMPTY = {
  provider: 'anthropic',
  model: '',
  currency: 'USD',
  inputPerM: '',
  outputPerM: '',
  cachedInputPerM: '',
  retailMarkup: '1.5',
  pricingVersion: '',
  source: '',
};

export default function PricingManager({ initial }: { initial: PriceRow[] }) {
  const [rows, setRows] = useState(initial);
  const [form, setForm] = useState<Record<string, string>>({ ...EMPTY });
  const [msg, setMsg] = useState('');
  const [pending, start] = useTransition();

  const set = (k: string, v: string) => setForm((s) => ({ ...s, [k]: v }));

  function submit() {
    start(async () => {
      setMsg('جارٍ الحفظ…');
      const res = await addPrice({
        provider: form.provider,
        model: form.model,
        currency: form.currency || 'USD',
        inputPerM: Number(form.inputPerM),
        outputPerM: Number(form.outputPerM),
        cachedInputPerM: form.cachedInputPerM ? Number(form.cachedInputPerM) : undefined,
        retailMarkup: Number(form.retailMarkup || '1'),
        pricingVersion: form.pricingVersion,
        source: form.source || undefined,
      });
      if (res.ok) {
        setMsg('تم تسجيل السعر ✅ (أعد تحميل الصفحة لرؤيته في الجدول)');
        setForm({ ...EMPTY });
      } else setMsg(`تعذّر: ${res.error}`);
    });
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border p-4 space-y-3">
        <div className="font-semibold">تسجيل سعر نموذج</div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <select className="rounded border px-2 py-2 text-sm" value={form.provider} onChange={(e) => set('provider', e.target.value)}>
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <input className="rounded border px-2 py-2 text-sm" placeholder="Model ID (claude-sonnet-5-5)" value={form.model} onChange={(e) => set('model', e.target.value)} />
          <input className="rounded border px-2 py-2 text-sm" placeholder="العملة (USD)" value={form.currency} onChange={(e) => set('currency', e.target.value)} />
          <input className="rounded border px-2 py-2 text-sm" placeholder="إصدار التسعير" value={form.pricingVersion} onChange={(e) => set('pricingVersion', e.target.value)} />
          <input className="rounded border px-2 py-2 text-sm" placeholder="Input / 1M" inputMode="decimal" value={form.inputPerM} onChange={(e) => set('inputPerM', e.target.value)} />
          <input className="rounded border px-2 py-2 text-sm" placeholder="Output / 1M" inputMode="decimal" value={form.outputPerM} onChange={(e) => set('outputPerM', e.target.value)} />
          <input className="rounded border px-2 py-2 text-sm" placeholder="Cache Input / 1M (اختياري)" inputMode="decimal" value={form.cachedInputPerM} onChange={(e) => set('cachedInputPerM', e.target.value)} />
          <input className="rounded border px-2 py-2 text-sm" placeholder="هامش البيع (1.5)" inputMode="decimal" value={form.retailMarkup} onChange={(e) => set('retailMarkup', e.target.value)} />
          <input className="col-span-2 md:col-span-4 rounded border px-2 py-2 text-sm" placeholder="المصدر الرسمي (رابط التسعير)" value={form.source} onChange={(e) => set('source', e.target.value)} />
        </div>
        <div className="flex items-center gap-3">
          <button type="button" className="rounded bg-black px-3 py-2 text-sm text-white disabled:opacity-50" disabled={pending || !form.model || !form.inputPerM || !form.outputPerM || !form.pricingVersion} onClick={submit}>
            حفظ السعر
          </button>
          {msg && <span className="text-sm text-gray-600">{msg}</span>}
        </div>
      </div>

      <div className="rounded-lg border">
        <table className="w-full text-right text-sm">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="p-2">المزوّد</th><th className="p-2">النموذج</th><th className="p-2">Input/1M</th>
              <th className="p-2">Output/1M</th><th className="p-2">Cache/1M</th><th className="p-2">هامش</th>
              <th className="p-2">الإصدار</th><th className="p-2">النفاذ</th><th className="p-2">المصدر</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td className="p-3 text-gray-500" colSpan={9}>لا أسعار مُسجّلة بعد.</td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-2">{r.provider}</td><td className="p-2">{r.model}</td>
                <td className="p-2">{r.inputPerM} {r.currency}</td><td className="p-2">{r.outputPerM} {r.currency}</td>
                <td className="p-2">{r.cachedInputPerM ?? '—'}</td><td className="p-2">{r.retailMarkup}×</td>
                <td className="p-2">{r.pricingVersion}</td><td className="p-2">{r.effectiveFrom}</td>
                <td className="p-2 max-w-[160px] truncate" title={r.source ?? ''}>{r.source ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
