'use server';

// Super-Admin management of SEARCH providers (Integration Gateway, §2). Reuses the
// EXISTING encrypted credential store (ProviderCredential) and the Search Gateway's
// provider adapters — no duplicate credentials system. The owner can add a Tavily
// or Brave key here without a code change or redeploy.

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireSuperAdmin } from '@/lib/admin';
import {
  setProviderKey,
  setProviderEnabled,
  resolveProviderKey,
  listSearchCredentials,
  SEARCH_PROVIDER_IDS,
  maskKey,
  type ProviderCredentialView,
} from '@/lib/ai/provider-credentials';
import { testSearchProvider, type SearchProviderId } from '@/lib/search/gateway';

type Result = { ok: true } | { ok: false; error: string };
type SaveResult = { ok: true; keyHint: string } | { ok: false; error: string };

const providerSchema = z.enum(SEARCH_PROVIDER_IDS);

export async function getSearchProviders(): Promise<ProviderCredentialView[]> {
  const admin = await requireSuperAdmin();
  if (!admin.ok) return [];
  return listSearchCredentials();
}

export async function saveSearchKey(input: { provider: string; apiKey: string }): Promise<SaveResult> {
  const admin = await requireSuperAdmin();
  if (!admin.ok) return { ok: false, error: 'forbidden' };
  const provider = providerSchema.safeParse(input.provider);
  if (!provider.success) return { ok: false, error: 'invalid_provider' };
  const apiKey = (input.apiKey ?? '').trim();
  if (apiKey.length < 8) return { ok: false, error: 'invalid_key' };
  await setProviderKey(provider.data, apiKey, null);
  await db.auditLog.create({ data: { userId: admin.userId, action: 'search.key_saved', entityType: 'ProviderCredential', entityId: provider.data } });
  revalidatePath('/admin/search');
  return { ok: true, keyHint: maskKey(apiKey) };
}

export async function toggleSearchProvider(provider: string, enabled: boolean): Promise<Result> {
  const admin = await requireSuperAdmin();
  if (!admin.ok) return { ok: false, error: 'forbidden' };
  const p = providerSchema.safeParse(provider);
  if (!p.success) return { ok: false, error: 'invalid_provider' };
  await setProviderEnabled(p.data, enabled);
  await db.auditLog.create({ data: { userId: admin.userId, action: enabled ? 'search.enabled' : 'search.disabled', entityType: 'ProviderCredential', entityId: p.data } });
  revalidatePath('/admin/search');
  return { ok: true };
}

export interface SearchTestResult {
  ok: boolean;
  count?: number;
  error?: string;
}

export async function testSearchConnection(provider: string): Promise<SearchTestResult> {
  const admin = await requireSuperAdmin();
  if (!admin.ok) return { ok: false, error: 'forbidden' };
  const p = providerSchema.safeParse(provider);
  if (!p.success) return { ok: false, error: 'invalid_provider' };
  const key = await resolveProviderKey(p.data);
  if (!key) return { ok: false, error: 'not_configured' };
  try {
    const count = await testSearchProvider(p.data as SearchProviderId, key);
    await db.providerCredential.updateMany({ where: { provider: p.data }, data: { lastTestedAt: new Date(), lastTestOk: true } });
    await db.auditLog.create({ data: { userId: admin.userId, action: 'search.connection_test', entityType: 'ProviderCredential', entityId: p.data, metadata: { ok: true, count } } });
    revalidatePath('/admin/search');
    return { ok: true, count };
  } catch (e) {
    await db.providerCredential.updateMany({ where: { provider: p.data }, data: { lastTestedAt: new Date(), lastTestOk: false } });
    return { ok: false, error: (e as Error).message.slice(0, 160) };
  }
}
