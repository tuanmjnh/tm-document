'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  FIREBASE_PROJECT_META,
  getCurrentIdToken,
  getFirebaseAuth,
  signInWithGooglePopup,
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

export function FirebaseAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] = useState<MongoAccountProfile | null>(null);
  const [mongoStatus, setMongoStatus] = useState<MongoServerStatus>(DEFAULT_MONGO_STATUS);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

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

    try {
      const auth = getFirebaseAuth();
      unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
        if (!active) return;
        setUser(nextUser);
        if (!nextUser) {
          setAccount(null);
        }
        await syncAccountWithServer(nextUser, Boolean(nextUser));
        if (active) setLoading(false);
      });
    } catch {
      Promise.resolve()
        .then(() => (active ? syncAccountWithServer(null, false) : undefined))
        .finally(() => {
          if (active) setLoading(false);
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
    try {
      const signedInUser = await signInWithGooglePopup();
      setUser(signedInUser);
      await syncAccountWithServer(signedInUser, true);
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return false;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError('Trình duyệt đang chặn cửa sổ đăng nhập Google. Hãy cho phép popup rồi thử lại.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError('Tên miền hiện tại chưa được cấp phép đăng nhập Google. Vui lòng liên hệ quản trị viên.');
      } else {
        setAuthError(
          err instanceof Error ? err.message : 'Đăng nhập Google không thành công. Vui lòng thử lại.'
        );
      }
      return false;
    } finally {
      setSigningIn(false);
    }
  }, [syncAccountWithServer]);

  const signOut = useCallback(async () => {
    setAuthError(null);
    try {
      await signOutGoogle();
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
