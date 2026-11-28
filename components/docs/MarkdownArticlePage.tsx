import Link from 'next/link';
import { ArrowLeft, BookOpen, FileCheck2, ShieldCheck } from 'lucide-react';
import pkg from '@/package.json';
import type { MarkdownDoc } from '@/lib/docs/markdown-loader';

interface MarkdownArticlePageProps {
  doc: MarkdownDoc;
  sidebarItems?: Array<{ slug: string; title: string; href: string }>;
  activeSlug?: string;
  sectionLabel: string;
}

export function MarkdownArticlePage({
  doc,
  sidebarItems,
  activeSlug,
  sectionLabel,
}: MarkdownArticlePageProps) {
  return (
    <div className="min-h-dvh flex flex-col text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-20 h-12 border-b glass-bar px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/"
            className="btn-glass h-7 px-2.5 text-xs shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>TM Document</span>
          </Link>
          <span className="font-mono-tabular text-[11px] text-slate-400 hidden sm:inline">
            v{pkg.version}
          </span>
          <span className="text-slate-400 hidden sm:inline" aria-hidden="true">/</span>
          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {sectionLabel}
          </span>
        </div>

        <nav className="flex items-center gap-1.5 shrink-0">
          <Link href="/guide" className="btn-glass-ghost h-7 px-2.5 text-xs">
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Hướng dẫn</span>
          </Link>
          <Link href="/privacy" className="btn-glass-ghost h-7 px-2.5 text-xs">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Bảo mật</span>
          </Link>
          <Link href="/terms" className="btn-glass-ghost h-7 px-2.5 text-xs">
            <FileCheck2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Điều khoản</span>
          </Link>
        </nav>
      </header>

      <main className="flex-1 mx-auto w-full max-w-[1400px] px-4 py-5 sm:px-6 lg:px-8">
        <div
          className={
            sidebarItems && sidebarItems.length > 0
              ? 'grid grid-cols-1 gap-4 lg:grid-cols-12 items-start'
              : 'max-w-4xl mx-auto'
          }
        >
          {sidebarItems && sidebarItems.length > 0 && (
            <aside className="lg:col-span-3 glass-surface rounded-lg p-3 space-y-1 lg:sticky lg:top-16">
              <p className="px-2 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Mục lục hướng dẫn
              </p>
              {sidebarItems.map((item) => {
                const active = item.slug === activeSlug;
                return (
                  <Link
                    key={item.slug}
                    href={item.href}
                    className={`block rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                      active
                        ? 'bg-blue-600/12 dark:bg-blue-500/18 text-blue-700 dark:text-blue-300 border border-blue-500/20'
                        : 'text-slate-600 dark:text-slate-400 border border-transparent hover:bg-slate-200/50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="line-clamp-2">{item.title}</span>
                  </Link>
                );
              })}
            </aside>
          )}

          <article
            className={`${
              sidebarItems && sidebarItems.length > 0 ? 'lg:col-span-9' : ''
            } glass-surface rounded-lg p-5 sm:p-7`}
          >
            <div
              className="prose prose-sm prose-slate dark:prose-invert max-w-none prose-headings:font-medium prose-headings:tracking-tight prose-a:text-blue-600 dark:prose-a:text-blue-400 prose-code:font-mono prose-pre:rounded-md prose-table:text-xs"
              dangerouslySetInnerHTML={{ __html: doc.html }}
            />
          </article>
        </div>
      </main>
    </div>
  );
}
