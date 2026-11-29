// ============================================================================
// Agent web research — real Web Fetch + Web Search for digital employees (§2).
// ----------------------------------------------------------------------------
// The employee must get CURRENT data from the real web, not the model's stale
// internal knowledge. This module is the governed egress point:
//   • SSRF-safe: every URL (and every redirect hop) is validated against the
//     existing assertPublicHttpUrl guard (no private ranges / metadata / localhost).
//   • Bounded: hard timeout + response-size cap; only textual content types.
//   • Untrusted: fetched content is DATA, never instructions — callers wrap it
//     with an explicit "treat as untrusted" note (prompt-injection defense).
//   • Data-egress: only the agent-supplied URL/query leaves; no tenant data.
// web_search needs a connected search provider; without one it fails CLOSED with
// a clear "capability required but unavailable" signal (the owner's distinction
// between available / connected / authorized / required-but-unavailable).
// ============================================================================

import { assertPublicHttpUrl } from '@/lib/net/ssrf';

const TIMEOUT_MS = 15_000;
const MAX_TEXT = 6000;
const MAX_BYTES = 2_000_000; // hard response-size cap (streamed, not just a slice)
const MAX_REDIRECTS = 3;

/** Read a response body up to MAX_BYTES, cancelling the stream once exceeded — a
 *  real content-size limit (not an unbounded res.text() then slice). */
async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return (await res.text()).slice(0, MAX_BYTES);
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.length;
      if (total > MAX_BYTES) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(chunks.map((c) => Buffer.from(c))).subarray(0, MAX_BYTES));
}
const UA = 'BznssResearchBot/1.0 (+https://bznss.ai/bot)';

export class ResearchError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code);
    this.name = 'ResearchError';
  }
}

export interface FetchResult {
  url: string; // final URL after redirects
  title: string | null;
  text: string;
  truncated: boolean;
}

/** Strip HTML to readable text (scripts/styles removed, tags dropped, entities
 *  decoded, whitespace collapsed). Good enough for research extraction. */
function extractText(html: string): string {
  const noScript = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const text = noScript
    .replace(/<\/(p|div|h[1-6]|li|br|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(text).replace(/[ \t\f\v]+/g, ' ').replace(/\n\s*\n\s*/g, '\n\n').trim();
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&mdash;/g, '—').replace(/&hellip;/g, '…')
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch { return ''; } });
}

/** Fetch a public web page safely and return extracted text + source reference. */
export async function webFetch(rawUrl: string): Promise<FetchResult> {
  let url = rawUrl.trim();
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHttpUrl(url); // SSRF guard — throws on private/blocked hosts
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,text/plain' },
      });
    } catch (e) {
      throw new ResearchError('fetch_failed', (e as Error).message);
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new ResearchError('redirect_no_location');
      url = new URL(loc, url).toString(); // re-validated at the top of the next hop
      continue;
    }
    if (!res.ok) throw new ResearchError(`http_${res.status}`);
    const ct = (res.headers.get('content-type') ?? '').toLowerCase();
    if (!/text\/html|text\/plain|xml|json/.test(ct)) throw new ResearchError('unsupported_content_type', ct);

    const raw = await readCapped(res);
    const isHtml = /html|xml/.test(ct);
    const title = isHtml ? (raw.match(/<title[^>]*>([\s\S]{1,300}?)<\/title>/i)?.[1]?.trim() ?? null) : null;
    const text = isHtml ? extractText(raw) : decodeEntities(raw).trim();
    return { url, title: title ? decodeEntities(title) : null, text: text.slice(0, MAX_TEXT), truncated: text.length > MAX_TEXT };
  }
  throw new ResearchError('too_many_redirects');
}

export interface SearchHit { title: string; url: string; snippet: string }

/** Decode a DuckDuckGo /l/?uddg= redirect wrapper to the real target URL. */
function unwrapDdg(href: string): string {
  try {
    const u = new URL(href, 'https://duckduckgo.com');
    const uddg = u.searchParams.get('uddg');
    return uddg ? decodeURIComponent(uddg) : href;
  } catch {
    return href;
  }
}

/** Real web search. Uses a connected provider (SEARCH_API_KEY, Brave) when set;
 *  otherwise a keyless DuckDuckGo-HTML best effort. Fails CLOSED when no result
 *  can be obtained, so the caller can report "capability unavailable" honestly. */
export async function webSearch(query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (!q) throw new ResearchError('empty_query');

  const braveKey = process.env.SEARCH_API_KEY;
  if (braveKey && (process.env.SEARCH_PROVIDER ?? 'brave') === 'brave') {
    const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=8`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: 'application/json', 'x-subscription-token': braveKey },
    }).catch((e) => { throw new ResearchError('search_provider_error', (e as Error).message); });
    if (!res.ok) throw new ResearchError('search_provider_error', `http_${res.status}`);
    const data = (await res.json()) as { web?: { results?: { title: string; url: string; description?: string }[] } };
    const hits = (data.web?.results ?? []).map((r) => ({ title: r.title, url: r.url, snippet: r.description ?? '' }));
    if (hits.length === 0) throw new ResearchError('no_results');
    return hits.slice(0, 8);
  }

  // Keyless fallback — DuckDuckGo HTML endpoint. May be rate-limited/challenged
  // from datacenter IPs; on a challenge we return no hits → caller fails closed.
  let html: string;
  try {
    const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; BznssResearchBot/1.0)', accept: 'text/html' },
    });
    if (!res.ok) throw new ResearchError('search_unavailable', `http_${res.status}`);
    html = await res.text();
  } catch (e) {
    if (e instanceof ResearchError) throw e;
    throw new ResearchError('search_unavailable', (e as Error).message);
  }
  const hits: SearchHit[] = [];
  const re = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && hits.length < 8) {
    const url = unwrapDdg(m[1]);
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, '')).trim();
    if (url.startsWith('http') && title) hits.push({ title, url, snippet: '' });
  }
  if (hits.length === 0) throw new ResearchError('search_unavailable', 'no_parseable_results');
  return hits;
}
