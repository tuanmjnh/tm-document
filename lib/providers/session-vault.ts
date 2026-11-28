import { getKvValue, setKvValue } from '@/lib/cache/offline-db';

/**
 * Local credential vault for third-party custom AI / Storage providers.
 * Keys are kept in an in-memory Map for synchronous reads and persisted
 * locally in browser IndexedDB (`provider_secrets_v1`) so they survive
 * page reloads until the user deletes the provider or clears local cache.
 * Secrets are NEVER synced to Supabase or any remote backend.
 */
const SECRETS_KV_KEY = 'provider_secrets_v1';
const runtimeSecrets = new Map<string, string>();
let hydrated = false;

function persistToIndexedDb() {
  if (typeof window === 'undefined') return;
  const record = Object.fromEntries(runtimeSecrets.entries());
  void setKvValue(SECRETS_KV_KEY, record).catch(() => undefined);
}

export async function hydrateSessionSecrets(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const stored = await getKvValue<Record<string, string>>(SECRETS_KV_KEY, {});
    if (stored && typeof stored === 'object') {
      for (const [k, v] of Object.entries(stored)) {
        if (typeof v === 'string' && v.trim() && !runtimeSecrets.has(k)) {
          runtimeSecrets.set(k, v.trim());
        }
      }
    }
    hydrated = true;
  } catch {
    hydrated = true;
  }
}

export function isSecretsHydrated(): boolean {
  return hydrated;
}

export function setSessionSecret(providerId: string, secret: string) {
  const trimmed = secret.trim();
  if (!trimmed) {
    runtimeSecrets.delete(providerId);
    persistToIndexedDb();
    return;
  }
  runtimeSecrets.set(providerId, trimmed);
  persistToIndexedDb();
}

export function getSessionSecret(providerId: string): string | undefined {
  return runtimeSecrets.get(providerId);
}

export function hasSessionSecret(providerId: string): boolean {
  return runtimeSecrets.has(providerId);
}

export function deleteSessionSecret(providerId: string) {
  runtimeSecrets.delete(providerId);
  persistToIndexedDb();
}

export function clearAllSessionSecrets() {
  runtimeSecrets.clear();
  persistToIndexedDb();
}
