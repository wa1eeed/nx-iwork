// Super-Admin provider-credential logic: encrypted storage, DB→env resolution
// order, and masked listing (the decrypted key never leaks). DB is mocked.

import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  db: {
    providerCredential: {
      findUnique: vi.fn(),
      findMany: vi.fn(async () => []),
      upsert: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
  },
}));

import { encrypt } from "@/lib/encryption";
import { db } from "@/lib/db";
import {
  resolveProviderKey,
  setProviderKey,
  listProviderCredentials,
  MANAGED_PROVIDERS,
} from "./provider-credentials";

beforeAll(() => {
  // 32-byte key (64 hex chars) for AES-256-GCM in tests.
  process.env.ENCRYPTION_KEY = "0".repeat(64);
});
beforeEach(() => {
  vi.mocked(db.providerCredential.findUnique as any).mockReset();
  delete process.env.ANTHROPIC_API_KEY;
});

describe("provider credentials — resolution order (DB → env)", () => {
  it("returns the decrypted DB key when present and enabled", async () => {
    vi.mocked(db.providerCredential.findUnique as any).mockResolvedValue({ apiKeyEnc: encrypt("sk-db-123456"), enabled: true });
    expect(await resolveProviderKey("anthropic")).toBe("sk-db-123456");
  });

  it("falls back to env when the DB credential is disabled", async () => {
    vi.mocked(db.providerCredential.findUnique as any).mockResolvedValue({ apiKeyEnc: encrypt("sk-db"), enabled: false });
    process.env.ANTHROPIC_API_KEY = "sk-env-abc";
    expect(await resolveProviderKey("anthropic")).toBe("sk-env-abc");
  });

  it("falls back to env when no DB credential exists", async () => {
    vi.mocked(db.providerCredential.findUnique as any).mockResolvedValue(null);
    process.env.ANTHROPIC_API_KEY = "sk-env-only";
    expect(await resolveProviderKey("anthropic")).toBe("sk-env-only");
  });

  it("returns null when neither DB nor env is configured", async () => {
    vi.mocked(db.providerCredential.findUnique as any).mockResolvedValue(null);
    expect(await resolveProviderKey("anthropic")).toBeNull();
  });
});

describe("provider credentials — storage & masking", () => {
  it("encrypts the key before persisting (round-trips, not stored in clear)", async () => {
    await setProviderKey("anthropic", "sk-secret-xyz", "prod");
    const call = vi.mocked(db.providerCredential.upsert as any).mock.calls.at(-1)?.[0];
    const stored = call.create.apiKeyEnc as string;
    expect(stored).not.toContain("sk-secret-xyz"); // ciphertext, not plaintext
    expect(stored.split(":").length).toBe(3); // iv:tag:ciphertext
  });

  it("listing never includes the key and covers all managed providers", async () => {
    const list = await listProviderCredentials();
    expect(list.map((l) => l.provider).sort()).toEqual([...MANAGED_PROVIDERS].sort());
    for (const row of list) expect(Object.keys(row)).not.toContain("apiKeyEnc");
  });
});
