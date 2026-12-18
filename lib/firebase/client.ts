'use client';

import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { detectIsInIframe, getPlatformInfo } from '@/lib/utils/platform';
import { resolveFirebaseAuthDomain as resolveAuthDomainHelper } from '@/lib/auth/navigation';

export const GOOGLE_AUTH_REDIRECT_FLAG = 'google_auth_redirecting';

const configuredApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || '';
const defaultAuthDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || '';
const configuredProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || '';
const configuredStorageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() || '';
const configuredMessagingSenderId =
  process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || '';
const configuredAppId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() || '';
const configuredMeasurementId = process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID?.trim() || '';

export function resolveFirebaseAuthDomain(params?: {
  hostname?: string;
  host?: string;
  fallbackAuthDomain?: string;
  projectId?: string;
  isInIframe?: boolean;
}): string {
  return resolveAuthDomainHelper({
    hostname:
      params?.hostname ??
      (typeof window !== 'undefined' ? window.location.hostname : ''),
    host: params?.host ?? (typeof window !== 'undefined' ? window.location.host : ''),
    fallbackAuthDomain: params?.fallbackAuthDomain ?? defaultAuthDomain,
    projectId: params?.projectId ?? configuredProjectId,
    isInIframe: params?.isInIframe ?? detectIsInIframe(),
  });
}

function buildFirebaseOptions(): FirebaseOptions {
  return {
    apiKey: configuredApiKey,
    authDomain: resolveFirebaseAuthDomain(),
    projectId: configuredProjectId,
    storageBucket: configuredStorageBucket,
    messagingSenderId: configuredMessagingSenderId,
    appId: configuredAppId,
    ...(configuredMeasurementId ? { measurementId: configuredMeasurementId } : {}),
  };
}

export const FIREBASE_PROJECT_META = {
  projectId: configuredProjectId,
  authDomain:
    defaultAuthDomain || (configuredProjectId ? `${configuredProjectId}.firebaseapp.com` : ''),
  firestoreDatabaseId:
    process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID?.trim() || '(default)',
  appLabel: 'TM Document',
} as const;

export function getFirebaseConfigDiagnostics(): {
  configured: boolean;
  missingVars: string[];
} {
  const missingVars: string[] = [];
  if (!configuredApiKey) missingVars.push('NEXT_PUBLIC_FIREBASE_API_KEY');
  if (!configuredProjectId) missingVars.push('NEXT_PUBLIC_FIREBASE_PROJECT_ID');
  if (!configuredAppId) missingVars.push('NEXT_PUBLIC_FIREBASE_APP_ID');
  return {
    configured: missingVars.length === 0,
    missingVars,
  };
}

export function isFirebaseClientConfigured(): boolean {
  return getFirebaseConfigDiagnostics().configured;
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;

export function getFirebaseClientApp(): FirebaseApp {
  if (!isFirebaseClientConfigured()) {
    const err = new Error(
      'Firebase is not configured. Set NEXT_PUBLIC_FIREBASE_* environment variables.'
    ) as Error & { code?: string };
    err.code = 'auth/firebase-not-configured';
    throw err;
  }
  if (cachedApp) return cachedApp;
  cachedApp = getApps().length > 0 ? getApp() : initializeApp(buildFirebaseOptions());
  return cachedApp;
}

export function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  cachedAuth = getAuth(getFirebaseClientApp());
  return cachedAuth;
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function isRedirectingGoogleAuth(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(GOOGLE_AUTH_REDIRECT_FLAG) === 'true';
  } catch {
    return false;
  }
}

function clearRedirectFlag(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(GOOGLE_AUTH_REDIRECT_FLAG);
  } catch {
    // Ignore storage restriction errors
  }
}

function markRedirectFlag(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(GOOGLE_AUTH_REDIRECT_FLAG, 'true');
  } catch {
    // Ignore storage restriction errors
  }
}

/**
 * Smart Google Sign-In:
 * - iOS/iPadOS, Android, Mobile, and installed PWA standalone mode (top-level window) -> signInWithRedirect
 * - Desktop browser / embedded iframe -> signInWithPopup (with auto-redirect fallback if popup is blocked top-level)
 */
export async function signInWithGoogleSmart(): Promise<User | null> {
  const auth = getFirebaseAuth();
  await setPersistence(auth, browserLocalPersistence);
  const { shouldUseRedirectAuth, isInIframe } = getPlatformInfo();

  if (shouldUseRedirectAuth) {
    markRedirectFlag();
    await signInWithRedirect(auth, googleProvider);
    return null;
  }

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-blocked' && !isInIframe) {
      markRedirectFlag();
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signInWithGooglePopup(): Promise<User> {
  const auth = getFirebaseAuth();
  await setPersistence(auth, browserLocalPersistence);
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function handleGoogleRedirectResult(): Promise<User | null> {
  if (!isFirebaseClientConfigured()) {
    clearRedirectFlag();
    return null;
  }

  try {
    const auth = getFirebaseAuth();
    await setPersistence(auth, browserLocalPersistence);
    const result = await getRedirectResult(auth);
    return result?.user || null;
  } finally {
    clearRedirectFlag();
  }
}

export async function signOutGoogle(): Promise<void> {
  if (!isFirebaseClientConfigured()) return;
  clearRedirectFlag();
  const auth = getFirebaseAuth();
  await signOut(auth);
}

export async function getCurrentIdToken(forceRefresh = false): Promise<string | null> {
  if (!isFirebaseClientConfigured()) return null;
  const auth = getFirebaseAuth();
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken(forceRefresh);
}
