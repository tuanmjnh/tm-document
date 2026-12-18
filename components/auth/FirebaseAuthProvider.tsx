'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { toast } from 'sonner';
import {
  FIREBASE_PROJECT_META,
  getCurrentIdToken,
  getFirebaseAuth,
  getFirebaseConfigDiagnostics,
  handleGoogleRedirectResult,
  isFirebaseClientConfigured,
  isRedirectingGoogleAuth,
  signInWithGoogleSmart,
  signOutGoogle,
} from '@/lib/firebase/client';

export interface MongoAccountProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  provider: string;
  role: 'owner' | 'member';
  projectTag: string;
  lastLoginAt?: string;
  createdAt?: string;
}

export interface MongoServerStatus {
  mongoConfigured: boolean;
  mongoConnected: boolean;
  dbName: string;
  firebaseProjectId: string;
  firebaseDatabaseId: string;
  backupCount: number;
}

interface FirebaseAuthContextValue {
  user: User | null;
  account: MongoAccountProfile | null;
  mongoStatus: MongoServerStatus;
  loading: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  clearAuthError: () => void;
}

const DEFAULT_MONGO_STATUS: MongoServerStatus = {
  mongoConfigured: false,
  mongoConnected: false,
  dbName: 'tm-document',
  firebaseProjectId: FIREBASE_PROJECT_META.projectId,
  firebaseDatabaseId: FIREBASE_PROJECT_META.firestoreDatabaseId,
  backupCount: 0,
};

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | null>(null);

function mapFirebaseAuthError(err: unknown): string | null {
  const code = (err as { code?: string })?.code || '';
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/user-cancelled'
  ) {
    return null;
  }
  if (code === 'auth/firebase-not-configured') {
    const { missingVars } = getFirebaseConfigDiagnostics();
    return `Đăng nhập Google chưa được kích hoạt: thiếu biến môi trường (${missingVars.join(', ')}).`;
  }
  if (code === 'auth/popup-blocked') {
    return 'Trình duyệt đang chặn cửa sổ đăng nhập Google. Hãy cho phép popup hoặc mở ứng dụng ở tab riêng rồi thử lại.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Tên miền hiện tại chưa được cấp phép trong Firebase Console -> Authentication -> Settings -> Authorized domains.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Đăng nhập Google chưa được bật trong Firebase Authentication Console.';
  }
  return err instanceof Error
    ? err.message
    : 'Đăng nhập Google không thành công. Vui lòng thử lại.';
}

export function FirebaseAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] = useState<MongoAccountProfile | null>(null);
  const [mongoStatus, setMongoStatus] = useState<MongoServerStatus>(DEFAULT_MONGO_STATUS);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const syncedUserTokenRef = useRef<string | null>(null);

  const syncAccountWithServer = useCallback(async (firebaseUser: User | null, upsert = false) => {
    try {
      const callApi = async (forceRefresh: boolean) => {
        const headers: Record<string, string> = {};
        if (firebaseUser) {
          const token = await firebaseUser.getIdToken(forceRefresh);
          headers.Authorization = `Bearer ${token}`;
        }

        const method = firebaseUser && upsert ? 'POST' : 'GET';
        return fetch('/api/v1/auth/me', {
          method,
          headers,
          cache: 'no-store',
        });
      };

      let res = await callApi(false);
      if (res.status === 401 && firebaseUser) {
        res = await callApi(true);
      }
      const json = await res.json().catch(() => null);

      if (res.ok && json?.ok && json.data) {
        setAuthError(null);
        setMongoStatus({
          mongoConfigured: Boolean(json.data.mongoConfigured),
          mongoConnected: Boolean(json.data.mongoConnected),
          dbName: json.data.dbName || 'tm-document',
          firebaseProjectId: json.data.firebaseProjectId || FIREBASE_PROJECT_META.projectId,
          firebaseDatabaseId:
            json.data.firebaseDatabaseId || FIREBASE_PROJECT_META.firestoreDatabaseId,
          backupCount: Number(json.data.backupCount || 0),
        });
        setAccount(json.data.account || null);
      } else if (json?.error?.message) {
        setAuthError(json.error.message);
      }
    } catch {
      // Keep app running seamlessly in local-first offline mode
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    if (!isFirebaseClientConfigured()) {
      Promise.resolve()
        .then(() => (active ? syncAccountWithServer(null, false) : undefined))
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }

    const wasRedirecting = isRedirectingGoogleAuth();
    if (wasRedirecting) {
      Promise.resolve().then(() => {
        if (active && !redirectHandled) setSigningIn(true);
      });
    }

    let redirectHandled = false;
    let authStateReceived = false;
    const maybeFinishLoading = () => {
      if (active && redirectHandled && authStateReceived) {
        setLoading(false);
      }
    };

    try {
      const auth = getFirebaseAuth();

      // 1. Handle OAuth redirect return once at startup (iOS Safari / PWA standalone / Mobile)
      handleGoogleRedirectResult()
        .then(async (redirectUser) => {
          if (!active) return;
          if (redirectUser) {
            syncedUserTokenRef.current = `${redirectUser.uid}:redirect`;
            setUser(redirectUser);
            await syncAccountWithServer(redirectUser, true);
          }
        })
        .catch((err) => {
          if (!active) return;
          const mapped = mapFirebaseAuthError(err);
          if (mapped) {
            setAuthError(mapped);
            toast.error(mapped);
          }
        })
        .finally(() => {
          redirectHandled = true;
          if (active) {
            setSigningIn(false);
            maybeFinishLoading();
          }
        });

      // 2. Listen to persistent Firebase auth state
      unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
        if (!active) return;
        setUser(nextUser);
        if (!nextUser) {
          syncedUserTokenRef.current = null;
          setAccount(null);
          await syncAccountWithServer(null, false);
        } else {
          const syncKey = `${nextUser.uid}:redirect`;
          const alreadySyncedRedirect = syncedUserTokenRef.current === syncKey;
          if (!alreadySyncedRedirect) {
            await syncAccountWithServer(nextUser, true);
          }
        }
        authStateReceived = true;
        maybeFinishLoading();
      });
    } catch {
      Promise.resolve()
        .then(() => (active ? syncAccountWithServer(null, false) : undefined))
        .finally(() => {
          if (active) {
            setSigningIn(false);
            setLoading(false);
          }
        });
    }

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [syncAccountWithServer]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setSigningIn(true);
    setAuthError(null);
    let startedRedirect = false;

    try {
      const signedInUser = await signInWithGoogleSmart();
      if (!signedInUser) {
        // Redirect flow triggered; browser will navigate to Google /__/auth/handler
        startedRedirect = true;
        return false;
      }
      setUser(signedInUser);
      await syncAccountWithServer(signedInUser, true);
      return true;
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      if (mapped) {
        setAuthError(mapped);
        toast.error(mapped);
      }
      return false;
    } finally {
      if (!startedRedirect) {
        setSigningIn(false);
      }
    }
  }, [syncAccountWithServer]);

  const signOut = useCallback(async () => {
    setAuthError(null);
    try {
      await signOutGoogle();
      syncedUserTokenRef.current = null;
      setUser(null);
      setAccount(null);
      await syncAccountWithServer(null, false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Không thể đăng xuất.');
    }
  }, [syncAccountWithServer]);

  const refreshAccount = useCallback(async () => {
    await syncAccountWithServer(user, Boolean(user));
  }, [syncAccountWithServer, user]);

  const getIdToken = useCallback(async (forceRefresh = false) => {
    return getCurrentIdToken(forceRefresh);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo<FirebaseAuthContextValue>(
    () => ({
      user,
      account,
      mongoStatus,
      loading,
      signingIn,
      authError,
      signInWithGoogle,
      signOut,
      refreshAccount,
      getIdToken,
      clearAuthError,
    }),
    [
      user,
      account,
      mongoStatus,
      loading,
      signingIn,
      authError,
      signInWithGoogle,
      signOut,
      refreshAccount,
      getIdToken,
      clearAuthError,
    ]
  );

  return <FirebaseAuthContext.Provider value={value}>{children}</FirebaseAuthContext.Provider>;
}

export function useFirebaseAuth(): FirebaseAuthContextValue {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseAuthProvider');
  }
  return ctx;
}
