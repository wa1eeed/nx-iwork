// ============================================================================
// Platform AI-provider credentials — Super-Admin managed  (BZNSS 2.0 §4/§7)
// ----------------------------------------------------------------------------
// Lets the owner add / activate / test a provider API key (e.g. Claude) from the
// Super-Admin console WITHOUT a code change or redeploy. Keys are stored ENCRYPTED
// (AES-256-GCM, lib/encryption) in ProviderCredential. Resolution order at runtime:
//   1) ProviderCredential (enabled) → decrypt
//   2) environment variable (bootstrap / local)
// The decrypted key is NEVER returned to the client; only masked metadata is.
// ============================================================================

import { db } from "@/lib/db";
import { encrypt, decrypt } from "@/lib/encryption";
import { createAnthropicProvider } from "./providers/anthropic";
import { createOpenAiProvider } from "./providers/openai";
import { createGoogleProvider } from "./providers/google";
import { createVertexProvider, isVertexConfigured } from "./providers/vertex";
import { ensureBudget, reserveBudget, settleBudget, recordUsage } from "@/lib/billing/usage-ledger";
import type { AiProvider } from "./types";

export const MANAGED_PROVIDERS = ["anthropic", "openai", "google", "vertex"] as const;
export type ManagedProvider = (typeof MANAGED_PROVIDERS)[number];

const ENV_FALLBACK: Record<string, () => string | undefined> = {
  anthropic: () => process.env.ANTHROPIC_API_KEY,
  openai: () => process.env.OPENAI_API_KEY,
  google: () => process.env.GOOGLE_API_KEY ?? process.env.GEMINI_API_KEY,
};

/** The platform API key for a provider: DB (enabled, decrypted) → env fallback. */
export async function resolveProviderKey(provider: string): Promise<string | null> {
  const cred = await db.providerCredential.findUnique({
    where: { provider },
    select: { apiKeyEnc: true, enabled: true },
  });
  if (cred?.enabled && cred.apiKeyEnc) {
    try {
      return decrypt(cred.apiKeyEnc);
    } catch (err) {
      // ENCRYPTION_KEY rotated or corrupt payload → fall back to env, log.
      console.error("provider credential decrypt failed:", provider, err);
    }
  }
  return ENV_FALLBACK[provider]?.() ?? null;
}

/** Async platform provider — uses the Super-Admin key (DB) or env. Vertex uses ADC. */
export async function platformProviderAsync(provider: string): Promise<AiProvider | null> {
  if (provider === "vertex") return isVertexConfigured() ? createVertexProvider() : null;
  const key = await resolveProviderKey(provider);
  if (!key) return null;
  if (provider === "openai") return createOpenAiProvider(key);
  if (provider === "google") return createGoogleProvider(key);
  if (provider === "anthropic") return createAnthropicProvider(key);
  return null;
}

// ---- Super-Admin management (callers must already be authorized) ------------

/** Store (encrypt + upsert) a provider key and enable it. */
export async function setProviderKey(provider: string, apiKey: string, label?: string | null): Promise<void> {
  const apiKeyEnc = encrypt(apiKey);
  await db.providerCredential.upsert({
    where: { provider },
    create: { provider, apiKeyEnc, label: label ?? null, enabled: true },
    update: { apiKeyEnc, label: label ?? null, enabled: true },
  });
}

export async function setProviderEnabled(provider: string, enabled: boolean): Promise<void> {
  await db.providerCredential.updateMany({ where: { provider }, data: { enabled } });
}

export interface ProviderCredentialView {
  provider: string;
  enabled: boolean;
  label: string | null;
  configured: boolean; // a DB key exists
  envFallback: boolean; // an env var exists
  lastTestedAt: Date | null;
  lastTestOk: boolean | null;
  keyHint: string | null; // masked proof a key is stored (e.g. "••••Ab12"); NEVER the key
}

/** Masked proof that a key exists — the last 4 chars only, never the key. */
export function maskKey(plain: string): string {
  const s = plain.trim();
  return s.length >= 4 ? `••••${s.slice(-4)}` : '••••';
}

/** Masked listing for the admin UI — NEVER includes the key. */
export async function listProviderCredentials(): Promise<ProviderCredentialView[]> {
  const rows = await db.providerCredential.findMany({
    select: { provider: true, enabled: true, label: true, lastTestedAt: true, lastTestOk: true, apiKeyEnc: true },
  });
  const byProvider = new Map(rows.map((r) => [r.provider, r]));
  return MANAGED_PROVIDERS.map((provider) => {
    const r = byProvider.get(provider);
    let keyHint: string | null = null;
    if (r?.apiKeyEnc) {
      try {
        keyHint = maskKey(decrypt(r.apiKeyEnc));
      } catch {
        keyHint = "••••"; // key present but undecryptable (ENCRYPTION_KEY rotated)
      }
    }
    return {
      provider,
      enabled: r?.enabled ?? false,
      label: r?.label ?? null,
      configured: !!r,
      envFallback: provider === "vertex" ? isVertexConfigured() : !!ENV_FALLBACK[provider]?.(),
      lastTestedAt: r?.lastTestedAt ?? null,
      lastTestOk: r?.lastTestOk ?? null,
      keyHint,
    };
  });
}

// Search providers reuse the SAME encrypted credential store (no duplicate system)
// — just a different set of provider ids. SEARCH_API_KEY env is bootstrap only.
export const SEARCH_PROVIDER_IDS = ['tavily', 'brave', 'exa'] as const;

export async function listSearchCredentials(): Promise<ProviderCredentialView[]> {
  const rows = await db.providerCredential.findMany({
    where: { provider: { in: SEARCH_PROVIDER_IDS as unknown as string[] } },
    select: { provider: true, enabled: true, label: true, lastTestedAt: true, lastTestOk: true, apiKeyEnc: true },
  });
  const byProvider = new Map(rows.map((r) => [r.provider, r]));
  const envProvider = process.env.SEARCH_PROVIDER ?? 'tavily';
  return SEARCH_PROVIDER_IDS.map((provider) => {
    const r = byProvider.get(provider);
    let keyHint: string | null = null;
    if (r?.apiKeyEnc) {
      try { keyHint = maskKey(decrypt(r.apiKeyEnc)); } catch { keyHint = '••••'; }
    }
    return {
      provider,
      enabled: r?.enabled ?? false,
      label: r?.label ?? null,
      configured: !!r,
      envFallback: envProvider === provider && !!process.env.SEARCH_API_KEY,
      lastTestedAt: r?.lastTestedAt ?? null,
      lastTestOk: r?.lastTestOk ?? null,
      keyHint,
    };
  });
}

/** Providers that can actually run a call NOW: an enabled DB key, or an env/ADC
 *  fallback. Used by the agent model picker so it offers models for every
 *  connected vendor (not just the company's default provider). */
export async function connectedProviders(): Promise<Set<string>> {
  const list = await listProviderCredentials();
  return new Set(
    list.filter((p) => (p.configured && p.enabled) || p.envFallback).map((p) => p.provider),
  );
}

export interface ConnectionTestResult {
  ok: boolean;
  model?: string;
  latencyMs?: number;
  error?: string;
}

/** A minimal live call to verify the key works. Records the outcome. NOTE: this
 *  is a real (tiny) provider call — invoke only on an explicit admin action. */
const CONNTEST_SCOPE = "connection-test";
const CONNTEST_LIMIT_MICROS = 100_000; // $0.10 total cap for connection probes
const CONNTEST_PROBE_MICROS = 2_000; // ~$0.002 reserved per 1-token probe

export async function testProviderConnection(provider: string): Promise<ConnectionTestResult> {
  const p = await platformProviderAsync(provider);
  if (!p) return { ok: false, error: "not_configured" };

  // The connection test is a real (tiny) PAID call → it too must go through the
  // financial controls: reserve against a small connection-test budget first.
  await ensureBudget(CONNTEST_SCOPE, CONNTEST_LIMIT_MICROS);
  const reserved = await reserveBudget(CONNTEST_SCOPE, CONNTEST_PROBE_MICROS);
  if (!reserved.ok) return { ok: false, error: "budget" }; // fail-closed

  const started = Date.now();
  const idem = `conntest:${provider}:${started}`;
  try {
    const r = await p.complete({
      system: "connectivity check",
      messages: [{ role: "user", content: "ping" }],
      tier: "HAIKU",
      temperature: 0,
      maxTokens: 1,
      timeoutMs: 20_000,
    });
    const latencyMs = Date.now() - started;
    await settleBudget(CONNTEST_SCOPE, CONNTEST_PROBE_MICROS, CONNTEST_PROBE_MICROS);
    await recordUsage(
      { companyId: "platform", provider, model: r.model, idempotencyKey: idem },
      { status: "SETTLED", inputTokens: r.usage.inputTokens, outputTokens: r.usage.outputTokens, estimatedMicros: CONNTEST_PROBE_MICROS, retailMicros: CONNTEST_PROBE_MICROS },
    );
    await db.providerCredential.updateMany({ where: { provider }, data: { lastTestedAt: new Date(), lastTestOk: true } });
    return { ok: true, model: r.model, latencyMs };
  } catch (err) {
    // Uncertain financial outcome: do NOT assume no cost. Keep the reservation as
    // a PENDING ledger entry for reconciliation rather than releasing it.
    await recordUsage(
      { companyId: "platform", provider, model: "unknown", idempotencyKey: idem },
      { status: "RESERVED", estimatedMicros: CONNTEST_PROBE_MICROS },
    );
    await db.providerCredential.updateMany({ where: { provider }, data: { lastTestedAt: new Date(), lastTestOk: false } });
    return { ok: false, error: (err as Error).message.slice(0, 200) };
  }
}
