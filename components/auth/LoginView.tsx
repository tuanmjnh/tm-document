'use client';

import { useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import pkg from '@/package.json';
import { Button } from '@/components/ui/button';
import { useFirebaseAuth } from '@/components/auth/FirebaseAuthProvider';
import { isFirebaseClientConfigured } from '@/lib/firebase/client';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { getSafeNextPath } from '@/lib/auth/navigation';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.89-1.74 2.98-4.3 2.98-7.36Z" />
      <path fill="#34A853" d="M12 22c2.7 0 4.96-.89 6.62-2.42l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.81-1.76-5.6-4.12H3.06v2.59A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.4 13.91A6 6 0 0 1 6.08 12c0-.66.11-1.3.32-1.91V7.5H3.06A10 10 0 0 0 2 12c0 1.61.39 3.14 1.06 4.5l3.34-2.59Z" />
      <path fill="#EA4335" d="M12 5.97c1.47 0 2.79.5 3.82 1.5l2.87-2.87A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.94 5.5l3.34 2.59C7.19 7.73 9.4 5.97 12 5.97Z" />
    </svg>
  );
}

export function LoginView() {
  const { user, loading, signingIn, authError, signInWithGoogle } = useFirebaseAuth();
  const { t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get('next'));
  const firebaseConfigured = isFirebaseClientConfigured();

  useEffect(() => {
    if (!loading && user) {
      router.replace(nextPath);
    }
  }, [loading, nextPath, router, user]);

  if (loading || user) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-4">
        <div className="glass-surface flex items-center gap-3 rounded-lg px-4 py-3 text-xs text-slate-600 dark:text-slate-300" role="status" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>{t.auth.loading}</span>
        </div>
      </main>
    );
  }

  const handleGoogleLogin = async () => {
    const signedIn = await signInWithGoogle();
    if (signedIn) {
      router.replace(nextPath);
    }
  };

  const benefits = [
    t.auth.benefitCloudBackup,
    t.auth.benefitMultiDevice,
    t.auth.benefitSelectiveRestore,
    t.auth.benefitLocalSecrets,
  ];

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 pt-[max(2.5rem,env(safe-area-inset-top,0px))] pb-[max(2.5rem,env(safe-area-inset-bottom,0px))]">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(circle_at_top,rgba(59,130,246,0.12),transparent_65%)]" aria-hidden="true" />
      <section className="glass-surface relative w-full max-w-md rounded-lg p-5 sm:p-6" aria-labelledby="login-title">
        <div className="flex items-center gap-3">
          <Image src="/icon.svg" alt="" width={32} height={32} className="h-8 w-8 rounded-md" />
          <div>
            <p className="text-xs font-medium tracking-tight text-slate-900 dark:text-slate-100 sm:text-sm">
              {t.common.appName}
            </p>
            <p className="font-mono-tabular text-[10px] text-slate-400">v{pkg.version}</p>
          </div>
        </div>

        <div className="mt-5">
          <h1 id="login-title" className="text-base font-medium tracking-tight text-slate-900 dark:text-slate-100 sm:text-lg">
            {t.auth.title}
          </h1>
          <p className="mt-1.5 text-xs font-normal leading-relaxed text-slate-500 dark:text-slate-400">
            {t.auth.subtitle}
          </p>
        </div>

        <div className="mt-4 rounded-md border border-slate-200/80 bg-slate-100/70 p-3 dark:border-white/[0.06] dark:bg-slate-900/50">
          <p className="text-[11px] font-medium text-slate-800 dark:text-slate-200">
            {t.auth.benefitsTitle}
          </p>
          <ul className="mt-2 space-y-1.5">
            {benefits.map((item) => (
              <li key={item} className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {!firebaseConfigured && (
          <p className="mt-4 rounded-md border border-amber-300/70 bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200" role="alert">
            {t.auth.configError}
          </p>
        )}

        {authError && (
          <p className="mt-4 rounded-md border border-red-300/70 bg-red-50/80 px-3 py-2 text-xs leading-relaxed text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300" role="alert">
            {authError}
          </p>
        )}

        <div className="mt-5 space-y-2">
          <Button
            type="button"
            variant="primary"
            size="md"
            className="w-full justify-center gap-2"
            disabled={signingIn || !firebaseConfigured}
            onClick={handleGoogleLogin}
          >
            {signingIn ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <GoogleIcon />
            )}
            <span>{signingIn ? t.auth.signingIn : t.auth.googleButton}</span>
          </Button>

          <Link
            href={nextPath}
            className="btn-glass h-8 w-full justify-center gap-1.5 px-3 text-xs"
          >
            <span>{t.auth.continueWithoutLogin}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          {t.auth.remember}
        </p>

        <div className="mt-5 flex items-center justify-center gap-3 border-t border-slate-200/70 pt-4 text-[11px] text-slate-500 dark:border-white/[0.065] dark:text-slate-400">
          <Link href="/privacy" className="rounded-sm hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:hover:text-blue-400">
            {t.auth.privacy}
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/terms" className="rounded-sm hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:hover:text-blue-400">
            {t.auth.terms}
          </Link>
        </div>
      </section>
    </main>
  );
}
