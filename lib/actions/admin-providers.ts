'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireSuperAdmin } from '@/lib/admin';
import {
  setProviderKey,
  setProviderEnabled,
  testProviderConnection,
  listProviderCredentials,
  MANAGED_PROVIDERS,
  type ProviderCredentialView,
  type ConnectionTestResult,
} from '@/lib/ai/provider-credentials';

type Result = { ok: true } | { ok: false; error: string };

const providerSchema = z.enum(MANAGED_PROVIDERS);

// Store a provider API key securely (encrypted). The key is accepted here and
// immediately encrypted at rest; it is never logged or returned to the client.
export async function saveProviderKey(input: { provider: string; apiKey: string; label?: string }): Promise<Result> {
  const admin = await requireSuperAdmin();
  if (!admin.ok) return { ok: false, error: 'forbidden' };
  const provider = providerSchema.safeParse(input.provider);
  if (!provider.success) return { ok: false, error: 'invalid_provider' };
  const apiKey = (input.apiKey ?? '').trim();
  if (apiKey.length < 8) return { ok: false, error: 'invalid_key' };
  await setProviderKey(provider.data, apiKey, input.label?.trim() || null);
  revalidatePath('/admin/providers');
  return { ok: true };
}

export async function toggleProvider(provider: string, enabled: boolean): Promise<Result> {
  const admin = await requireSuperAdmin();
  if (!admin.ok) return { ok: false, error: 'forbidden' };
  const p = providerSchema.safeParse(provider);
  if (!p.success) return { ok: false, error: 'invalid_provider' };
  await setProviderEnabled(p.data, enabled);
  revalidatePath('/admin/providers');
  return { ok: true };
}

// Runs a minimal live connection test (a real, tiny provider call).
export async function testProvider(provider: string): Promise<ConnectionTestResult> {
  const admin = await requireSuperAdmin();
  if (!admin.ok) return { ok: false, error: 'forbidden' };
  const p = providerSchema.safeParse(provider);
  if (!p.success) return { ok: false, error: 'invalid_provider' };
  const res = await testProviderConnection(p.data);
  revalidatePath('/admin/providers');
  return res;
}

export async function getProviderCredentials(): Promise<ProviderCredentialView[]> {
  const admin = await requireSuperAdmin();
  if (!admin.ok) return [];
  return listProviderCredentials();
}
