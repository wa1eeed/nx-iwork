// ============================================================================
// Search Gateway — the governed, provider-agnostic entry point for web_search
// (Integration Gateway, §1-3 of the search directive).
// ----------------------------------------------------------------------------
// The employee calls web_search WITHOUT knowing the provider. This gateway:
//   • selects an enabled provider from the Super-Admin credential store
//     (ProviderCredential, encrypted) by preference order, env only as bootstrap,
//   • reserves tenant budget BEFORE the paid call and settles the actual cost
//     (per-request pricing, not tokens) — no paid provider without accounting,
//   • normalizes results across providers, records a UsageEvent (evidence/audit),
//   • fails CLOSED (no provider / no budget / provider error) and never silently
//     falls back to a paid provider outside the budget/policy controls.
// Adapters: Brave (kept) + Tavily (free monthly credits). Exa/Anthropic later.
// ============================================================================

import { db } from '@/lib/db';
import { resolveProviderKey } from '@/lib/ai/provider-credentials';
import { reserveBudget, settleBudget, releaseBudget, recordUsage } from '@/lib/billing/usage-ledger';

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string;
}
export interface SearchOptions {
  maxResults?: number;
  lang?: string; // 'ar' | 'en' | ...
  country?: string; // ISO-2
  days?: number; // freshness window
  domains?: string[]; // include domains
}
export type SearchOutcome =
  | { ok: true; provider: string; results: SearchResult[]; costMicros: number }
  | { ok: false; reason: 'no_provider' | 'no_budget' | 'budget_exhausted' | 'provider_error'; detail?: string };

// Preference order + per-request reference cost in micros. Verified 2026-11-29:
// Tavily basic search ≈ 1 credit ($0.008); Brave $5 / 1000 req ($0.005). Prices
// are a conservative upfront reservation; swap to a DB pricing catalog later.
export const SEARCH_PROVIDERS = ['tavily', 'brave', 'exa'] as const;
export type SearchProviderId = (typeof SEARCH_PROVIDERS)[number];
const COST_MICROS: Record<string, number> = { tavily: 8_000, brave: 5_000, exa: 10_000 };

/** The enabled search provider to use now: a DB credential (by preference order)
 *  → env bootstrap (SEARCH_API_KEY). null when none is connected. */
export async function resolveActiveSearchProvider(): Promise<{ id: SearchProviderId; key: string } | null> {
  const rows = await db.providerCredential.findMany({
    where: { provider: { in: SEARCH_PROVIDERS as unknown as string[] }, enabled: true },
    select: { provider: true },
  });
  const enabled = new Set(rows.map((r) => r.provider));
  for (const p of SEARCH_PROVIDERS) {
    if (enabled.has(p)) {
      const key = await resolveProviderKey(p);
      if (key) return { id: p, key };
    }
  }
  // Bootstrap only — not the permanent mechanism.
  const envKey = process.env.SEARCH_API_KEY;
  if (envKey) {
    const id = (process.env.SEARCH_PROVIDER ?? 'tavily') as string;
    if ((SEARCH_PROVIDERS as readonly string[]).includes(id)) return { id: id as SearchProviderId, key: envKey };
  }
  return null;
}

async function tavilySearch(key: string, query: string, opts: SearchOptions): Promise<SearchResult[]> {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      query,
      max_results: Math.min(opts.maxResults ?? 8, 10),
      search_depth: 'basic',
      topic: 'general',
      ...(opts.days ? { days: opts.days } : {}),
      ...(opts.country ? { country: opts.country } : {}),
      ...(opts.domains?.length ? { include_domains: opts.domains } : {}),
    }),
  });
  if (!res.ok) throw new Error(`tavily_${res.status}`);
  const data = (await res.json()) as { results?: { title: string; url: string; content?: string; published_date?: string }[] };
  return (data.results ?? []).map((r) => ({ title: r.title, url: r.url, snippet: r.content ?? '', publishedDate: r.published_date }));
}

async function braveSearch(key: string, query: string, opts: SearchOptions): Promise<SearchResult[]> {
  const u = new URL('https://api.search.brave.com/res/v1/web/search');
  u.searchParams.set('q', query);
  u.searchParams.set('count', String(Math.min(opts.maxResults ?? 8, 10)));
  if (opts.country) u.searchParams.set('country', opts.country);
  if (opts.lang) u.searchParams.set('search_lang', opts.lang);
  const res = await fetch(u, { signal: AbortSignal.timeout(15_000), headers: { accept: 'application/json', 'x-subscription-token': key } });
  if (!res.ok) throw new Error(`brave_${res.status}`);
  const data = (await res.json()) as { web?: { results?: { title: string; url: string; description?: string; age?: string }[] } };
  return (data.web?.results ?? []).map((r) => ({ title: r.title, url: r.url, snippet: r.description ?? '', publishedDate: r.age }));
}

async function callProvider(id: SearchProviderId, key: string, query: string, opts: SearchOptions): Promise<SearchResult[]> {
  if (id === 'tavily') return tavilySearch(key, query, opts);
  if (id === 'brave') return braveSearch(key, query, opts);
  throw new Error('provider_not_implemented');
}

/** Run a connectivity check for an admin (no tenant budget). Returns normalized
 *  results or throws. Keep the query tiny. */
export async function testSearchProvider(id: SearchProviderId, key: string): Promise<number> {
  const results = await callProvider(id, key, 'bznss connectivity test', { maxResults: 1 });
  return results.length;
}

/** The governed search call used by the web_search tool. Reserves → calls →
 *  settles → meters, all under the tenant budget. */
export async function searchGateway(input: { companyId: string; agentId?: string; query: string; opts?: SearchOptions }): Promise<SearchOutcome> {
  const provider = await resolveActiveSearchProvider();
  if (!provider) return { ok: false, reason: 'no_provider' };

  const cost = COST_MICROS[provider.id] ?? 10_000;
  const scope = `tenant:${input.companyId}`;

  const reserved = await reserveBudget(scope, cost);
  if (!reserved.ok) return { ok: false, reason: reserved.reason === 'no_account' ? 'no_budget' : 'budget_exhausted' };

  try {
    const results = await callProvider(provider.id, provider.key, input.query, input.opts ?? {});
    await settleBudget(scope, cost, cost);
    await recordUsage(
      {
        companyId: input.companyId,
        agentId: input.agentId,
        provider: `search:${provider.id}`,
        model: provider.id,
        idempotencyKey: `search:${provider.id}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      },
      { status: 'SETTLED', estimatedMicros: cost, referenceCostMicros: cost, retailMicros: cost },
    );
    return { ok: true, provider: provider.id, results, costMicros: cost };
  } catch (e) {
    await releaseBudget(scope, cost).catch(() => {});
    return { ok: false, reason: 'provider_error', detail: (e as Error).message.slice(0, 160) };
  }
}
