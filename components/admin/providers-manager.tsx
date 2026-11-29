'use client';

import { useState, useTransition } from 'react';
import { saveProviderKey, toggleProvider, testProvider } from '@/lib/actions/admin-providers';
import type { ProviderCredentialView } from '@/lib/ai/provider-credentials';

const LABELS: Record<string, string> = {
  anthropic: 'Anthropic Claude',
  openai: 'OpenAI',
  google: 'Google Gemini (AI Studio)',
  vertex: 'Google Vertex AI (ADC)',
};

export default function ProvidersManager({ initial }: { initial: ProviderCredentialView[] }) {
  const [rows, setRows] = useState(initial);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const setRowMsg = (p: string, m: string) => setMsg((s) => ({ ...s, [p]: m }));

  async function refresh(provider: string, patch: Partial<ProviderCredentialView>) {
    setRows((rs) => rs.map((r) => (r.provider === provider ? { ...r, ...patch } : r)));
  }

  return (
    <div className="space-y-4">
      {rows.map((r) => (
        <div key={r.provider} className="rounded-lg border p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-semibold">{LABELS[r.provider] ?? r.provider}</div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                {r.configured ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 font-medium text-green-700 dark:bg-green-500/15 dark:text-green-400">
                    ✓ مفتاح محفوظ{r.keyHint ? <code className="font-mono" dir="ltr">{r.keyHint}</code> : null}
                  </span>
                ) : r.envFallback ? (
                  <span className="text-gray-500">متغيّر بيئة (bootstrap)</span>
                ) : (
                  <span className="text-gray-500">غير مُهيّأ</span>
                )}
                {r.lastTestedAt && (
                  <span className="text-gray-500">· آخر اختبار: {r.lastTestOk ? 'ناجح ✅' : 'فاشل ❌'}</span>
                )}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={r.enabled}
                disabled={pending || (!r.configured && r.provider !== 'vertex')}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  start(async () => {
                    const res = await toggleProvider(r.provider, enabled);
                    if (res.ok) refresh(r.provider, { enabled });
                    else setRowMsg(r.provider, `تعذّر: ${res.error}`);
                  });
                }}
              />
              مُفعّل
            </label>
          </div>

          {r.provider !== 'vertex' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                autoComplete="off"
                placeholder={
                  r.configured
                    ? `مفتاح محفوظ ${r.keyHint ?? ''} — الصق مفتاحاً جديداً لاستبداله`
                    : 'الصق مفتاح الـAPI هنا (لن يظهر بعد الحفظ)'
                }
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
                    const res = await saveProviderKey({ provider: r.provider, apiKey: keys[r.provider] ?? '' });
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
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded border px-3 py-2 text-sm disabled:opacity-50"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setRowMsg(r.provider, 'جارٍ اختبار الاتصال…');
                  const res = await testProvider(r.provider);
                  refresh(r.provider, { lastTestedAt: new Date(), lastTestOk: res.ok });
                  setRowMsg(
                    r.provider,
                    res.ok
                      ? `اتصال ناجح ✅ (${res.model ?? ''} · ${res.latencyMs ?? '?'}ms)`
                      : `فشل الاتصال ❌: ${res.error ?? ''}`,
                  );
                })
              }
            >
              اختبار الاتصال
            </button>
            {msg[r.provider] && <span className="text-sm text-gray-600">{msg[r.provider]}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
