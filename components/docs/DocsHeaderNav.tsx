'use client';

import Link from 'next/link';
import { BookOpen, FileCheck2, ShieldCheck } from 'lucide-react';
import { useI18n } from '@/lib/i18n/I18nProvider';

export function DocsHeaderNav() {
  const { t } = useI18n();
  return (
    <nav className="flex items-center gap-1.5 shrink-0">
      <Link href="/guide" className="btn-glass-ghost h-7 px-2.5 text-xs">
        <BookOpen className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{t.docsNav.guide}</span>
      </Link>
      <Link href="/privacy" className="btn-glass-ghost h-7 px-2.5 text-xs">
        <ShieldCheck className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{t.docsNav.privacy}</span>
      </Link>
      <Link href="/terms" className="btn-glass-ghost h-7 px-2.5 text-xs">
        <FileCheck2 className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{t.docsNav.terms}</span>
      </Link>
    </nav>
  );
}

export function DocsTocHeading() {
  const { t } = useI18n();
  return (
    <p className="px-2 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
      {t.docsNav.guideToc}
    </p>
  );
}
