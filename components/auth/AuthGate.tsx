'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useFirebaseAuth } from '@/components/auth/FirebaseAuthProvider';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { getProtectedRouteRedirect } from '@/lib/auth/navigation';

export function AuthGate({ children }: { children: ReactNode }) {
  const { user, loading } = useFirebaseAuth();
  const { t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const currentPath = `${pathname || '/dashboard'}${query ? `?${query}` : ''}`;
  const redirectTo = getProtectedRouteRedirect(currentPath, Boolean(user));

  useEffect(() => {
    if (!loading && redirectTo) {
      router.replace(redirectTo);
    }
  }, [loading, redirectTo, router]);

  if (loading || redirectTo) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-4">
        <div className="glass-surface flex items-center gap-3 rounded-lg px-4 py-3 text-xs text-slate-600 dark:text-slate-300" role="status" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>{redirectTo ? t.auth.redirecting : t.auth.loading}</span>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
