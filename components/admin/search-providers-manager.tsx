'use client';

import { useState, useTransition } from 'react';
import { saveSearchKey, toggleSearchProvider, testSearchConnection } from '@/lib/actions/admin-search';
import type { ProviderCredentialView } from '@/lib/ai/provider-credentials';

const META: Record<string, { label: string; note: string; capabilities: string }> = {
  tavily: { label: 'Tavily', note: 'طبقة مجانية: ~1000 رصيد/شهر بلا بطاقة (بحث أساسي = 1 رصيد). مناسب للاختبارات الأولية.', capabilities: 'Web Search · عربي/إنجليزي · نطاقات/فترة زمنية' },
  brave: { label: 'Brave Search', note: 'رصيد شهري ~$5 (~1000 طلب)، ثم ‎$5/1000 طلب؛ تتطلب بطاقة.', capabilities: 'Web Search · دولة/لغة' },
  exa: { label: 'Exa', note: 'محوّل لاحق — غير مُفعّل بعد.', capabilities: 'Neural Search' },
};

export default function SearchProvidersManager({ initial }: { initial: ProviderCredentialView[] }) {
  const [rows, setRows] = useState(initial);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const setRowMsg = (p: string, m: string) => setMsg((s) => ({ ...s, [p]: m }));
  const refresh = (provider: string, patch: Partial<ProviderCredentialView>) => setRows((rs) => rs.map((r) => (r.provider === provider ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-4" dir="rtl">
      {rows.map((r) => {
        const meta = META[r.provider] ?? { label: r.provider, note: '', capabilities: '' };
        return (
          <div key={r.provider} className="rounded-2xl border bg-card p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="font-semibold">{meta.label}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                  {r.configured ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 font-medium text-green-700 dark:bg-green-500/15 dark:text-green-400">
                      ✓ مفتاح محفوظ{r.keyHint ? <code className="font-mono" dir="ltr">{r.keyHint}</code> : null}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">غير مُهيّأ</span>
                  )}
                  {r.lastTestedAt && <span className="text-muted-foreground">· آخر اختبار: {r.lastTestOk ? 'ناجح ✅' : 'فاشل ❌'}</span>}
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">{meta.capabilities}</p>
                <p className="text-[11px] text-muted-foreground">{meta.note}</p>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={r.enabled}
                  disabled={pending || !r.configured || r.provider === 'exa'}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    start(async () => {
                      const res = await toggleSearchProvider(r.provider, enabled);
                      if (res.ok) refresh(r.provider, { enabled });
                      else setRowMsg(r.provider, `تعذّر: ${res.error}`);
                    });
                  }}
                />
                مُفعّل
              </label>
            </div>

            {r.provider !== 'exa' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  autoComplete="off"
                  placeholder={r.configured ? `مفتاح محفوظ ${r.keyHint ?? ''} — الصق مفتاحاً جديداً لاستبداله` : 'الصق مفتاح الـAPI هنا (لن يظهر بعد الحفظ)'}
                  className="flex-1 min-w-[220px] rounded border px-3 py-2 text-sm"
                  value={keys[r.provider] ?? ''}
                  onChange={(e) => setKeys((s) => ({ ...s, [r.provider]: e.target.value }))}
                />
                <button
                  type="button"
                  className="rounded bg-black px-3 py-2 text-sm text-white disabled:opacity-50"
                  disabled={pending || !(keys[r.provider] ?? '').trim()}
                  onClick={() =>
                    start(async () => {
                      const res = await saveSearchKey({ provider: r.provider, apiKey: keys[r.provider] ?? '' });
                      if (res.ok) {
                        setKeys((s) => ({ ...s, [r.provider]: '' }));
                        refresh(r.provider, { configured: true, enabled: true, keyHint: res.keyHint });
                        setRowMsg(r.provider, `تم الحفظ والتفعيل ✅ (${res.keyHint})`);
                      } else setRowMsg(r.provider, `تعذّر الحفظ: ${res.error}`);
                    })
                  }
                >
                  حفظ المفتاح
                </button>
                <button
                  type="button"
                  className="rounded border px-3 py-2 text-sm disabled:opacity-50"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      setRowMsg(r.provider, 'جارٍ اختبار الاتصال…');
                      const res = await testSearchConnection(r.provider);
                      refresh(r.provider, { lastTestedAt: new Date(), lastTestOk: res.ok });
                      setRowMsg(r.provider, res.ok ? `اتصال ناجح ✅ (${res.count ?? 0} نتيجة)` : `فشل الاتصال ❌: ${res.error ?? ''}`);
                    })
                  }
                >
                  اختبار الاتصال
                </button>
                {msg[r.provider] && <span className="text-sm text-gray-600">{msg[r.provider]}</span>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
