import { getKvValue, registerLocalClearHook, setKvValue } from '@/lib/cache/offline-db';

/**
 * Local credential vault for third-party custom AI / Storage / Media providers.
 * Keys & structured credentials are kept in memory for synchronous reads and
 * persisted strictly on the user's own device in browser IndexedDB
 * (`provider_secrets_v1` & `provider_credentials_v1`) so the app runs cleanly
 * with zero sign-in and no remote database.
 * Secrets are NEVER synced to Supabase or any remote backend.
 */
const SECRETS_KV_KEY = 'provider_secrets_v1';
const CREDENTIALS_KV_KEY = 'provider_credentials_v1';

const runtimeSecrets = new Map<string, string>();
const runtimeCredentials = new Map<string, Record<string, string>>();
let hydrated = false;

registerLocalClearHook(() => {
  runtimeSecrets.clear();
  runtimeCredentials.clear();
  hydrated = false;
});

function persistSecretsToIndexedDb() {
  if (typeof window === 'undefined') return;
  const record = Object.fromEntries(runtimeSecrets.entries());
  void setKvValue(SECRETS_KV_KEY, record).catch(() => undefined);
}

function persistCredentialsToIndexedDb() {
  if (typeof window === 'undefined') return;
  const record = Object.fromEntries(runtimeCredentials.entries());
  void setKvValue(CREDENTIALS_KV_KEY, record).catch(() => undefined);
}

export async function hydrateSessionSecrets(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const [storedSecrets, storedCreds] = await Promise.all([
      getKvValue<Record<string, string>>(SECRETS_KV_KEY, {}),
      getKvValue<Record<string, Record<string, string>>>(CREDENTIALS_KV_KEY, {}),
    ]);
    if (storedSecrets && typeof storedSecrets === 'object') {
      for (const [k, v] of Object.entries(storedSecrets)) {
        if (typeof v === 'string' && v.trim() && !runtimeSecrets.has(k)) {
          runtimeSecrets.set(k, v.trim());
        }
      }
    }
    if (storedCreds && typeof storedCreds === 'object') {
      for (const [providerId, fields] of Object.entries(storedCreds)) {
        if (fields && typeof fields === 'object' && !Array.isArray(fields) && !runtimeCredentials.has(providerId)) {
          const clean: Record<string, string> = {};
          for (const [fk, fv] of Object.entries(fields)) {
            if (typeof fv === 'string' && fv.trim()) {
              clean[fk] = fv.trim();
            }
          }
          if (Object.keys(clean).length > 0) {
            runtimeCredentials.set(providerId, clean);
          }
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
    persistSecretsToIndexedDb();
    return;
  }
  runtimeSecrets.set(providerId, trimmed);
  persistSecretsToIndexedDb();
}

export function getSessionSecret(providerId: string): string | undefined {
  return runtimeSecrets.get(providerId);
}

export function hasSessionSecret(providerId: string): boolean {
  return runtimeSecrets.has(providerId);
}

export function deleteSessionSecret(providerId: string) {
  runtimeSecrets.delete(providerId);
  runtimeCredentials.delete(providerId);
  persistSecretsToIndexedDb();
  persistCredentialsToIndexedDb();
}

export function setProviderCredentials(providerId: string, fields: Record<string, string>) {
  const existing = runtimeCredentials.get(providerId) || {};
  const merged: Record<string, string> = { ...existing };
  for (const [k, v] of Object.entries(fields)) {
    const trimmed = v.trim();
    if (trimmed) {
      merged[k] = trimmed;
    }
  }
  if (Object.keys(merged).length === 0) {
    runtimeCredentials.delete(providerId);
  } else {
    runtimeCredentials.set(providerId, merged);
  }
  persistCredentialsToIndexedDb();
}

export function replaceProviderCredentials(providerId: string, fields: Record<string, string>) {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) {
    const trimmed = v.trim();
    if (trimmed) clean[k] = trimmed;
  }
  if (Object.keys(clean).length === 0) {
    runtimeCredentials.delete(providerId);
  } else {
    runtimeCredentials.set(providerId, clean);
  }
  persistCredentialsToIndexedDb();
}

export function getProviderCredentials(providerId: string): Record<string, string> {
  return { ...(runtimeCredentials.get(providerId) || {}) };
}

export function hasProviderCredentials(providerId: string): boolean {
  const rec = runtimeCredentials.get(providerId);
  return Boolean((rec && Object.keys(rec).length > 0) || runtimeSecrets.has(providerId));
}

export function clearAllSessionSecrets() {
  runtimeSecrets.clear();
  runtimeCredentials.clear();
  persistSecretsToIndexedDb();
  persistCredentialsToIndexedDb();
}
