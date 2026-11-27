/**
 * Ephemeral in-memory credential vault for third-party custom AI / Storage providers.
 * Keys live strictly in JS runtime memory for the active browser tab session and are
 * NEVER persisted to localStorage, sessionStorage, or IndexedDB in plaintext.
 */
const runtimeSecrets = new Map<string, string>();

export function setSessionSecret(providerId: string, secret: string) {
  const trimmed = secret.trim();
  if (!trimmed) {
    runtimeSecrets.delete(providerId);
    return;
  }
  runtimeSecrets.set(providerId, trimmed);
}

export function getSessionSecret(providerId: string): string | undefined {
  return runtimeSecrets.get(providerId);
}

export function hasSessionSecret(providerId: string): boolean {
  return runtimeSecrets.has(providerId);
}

export function deleteSessionSecret(providerId: string) {
  runtimeSecrets.delete(providerId);
}

export function clearAllSessionSecrets() {
  runtimeSecrets.clear();
}
