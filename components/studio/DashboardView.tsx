'use client';

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  FileText,
  FileSpreadsheet,
  Scissors,
  Image as ImageIcon,
  Sparkles,
  Search,
  Clock,
  HardDrive,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  Settings2,
} from 'lucide-react';
import { OPERATIONS, type OperationDef } from '@/shared/engine/registry';
import type { JobRecord, StoredDoc } from '@/lib/cache/offline-db';
import type { UserAiProvider, UserStorageProvider } from '@/shared/providers/catalog';
import type { ProviderDisplayMode } from '@/components/studio/QuickSettingsSlideover';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { ProviderBadge, getHealthMeta } from '@/components/providers/ProviderBadge';
import { useI18n } from '@/lib/i18n/I18nProvider';

interface DashboardViewProps {
  docs: StoredDoc[];
  jobs: JobRecord[];
  isOnline: boolean;
  cacheHitRate: number;
  aiProviders: UserAiProvider[];
  storageProviders: UserStorageProvider[];
  selectedProviderId: string;
  selectedModel: string;
  badgeMode: ProviderDisplayMode;
  onSelectModel: (providerId: string, model: string) => void;
  onTestAiProvider: (provider: UserAiProvider) => Promise<void>;
  onNavigate: (view: string, opts?: { docId?: string; subTab?: string }) => void;
}

export function DashboardView({
  docs,
  jobs,
  isOnline,
  cacheHitRate,
  aiProviders,
  storageProviders,
  selectedProviderId,
  selectedModel,
  badgeMode,
  onSelectModel,
  onTestAiProvider,
  onNavigate,
}: DashboardViewProps) {
  const { t, locale, dateLocale } = useI18n();
  const [groupFilter, setGroupFilter] = useState<'all' | OperationDef['group']>('all');
  const [query, setQuery] = useState('');

  const groupLabels: Record<'all' | OperationDef['group'], string> = {
    all: t.dashboard.groupAll,
    document: t.dashboard.groupDoc,
    pdf: t.dashboard.groupPdf,
    image: t.dashboard.groupImage,
    ai: t.dashboard.groupAi,
  };

  const defaultStorage = useMemo(
    () => storageProviders.find((s) => s.isDefault) || storageProviders[0] || null,
    [storageProviders]
  );

  const filteredOps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return OPERATIONS.filter((op) => {
      if (groupFilter !== 'all' && op.group !== groupFilter) return false;
      if (!q) return true;
      return (
        op.label.toLowerCase().includes(q) ||
        op.description.toLowerCase().includes(q) ||
        op.inputs.some((f) => f.includes(q)) ||
        op.outputs.some((f) => f.includes(q))
      );
    });
  }, [groupFilter, query]);

  const getGroupIcon = (group: OperationDef['group']) => {
    switch (group) {
      case 'document':
        return FileText;
      case 'pdf':
        return Scissors;
      case 'image':
        return ImageIcon;
      case 'ai':
        return Sparkles;
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Linear Flat Glassmorphism Bento Hero Row */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="glass-surface rounded-2xl p-5 sm:p-7 lg:col-span-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              {t.dashboard.eyebrow}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
              {t.dashboard.headline}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400 max-w-2xl">
              {t.dashboard.subheadline}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('editor')}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                <span>{t.dashboard.ctaEditor}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('convert')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/75 dark:bg-slate-900/75 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>{t.dashboard.ctaConvert}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-slate-200/80 dark:border-slate-800/80 pt-4 sm:grid-cols-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.statDocs}</p>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono-tabular">
                {docs.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.statJobs}</p>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono-tabular">
                {jobs.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.statCache}</p>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono-tabular">
                {cacheHitRate}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.statConnection}</p>
              <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                {isOnline ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t.common.online}</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>{t.common.offline}</span>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Side Bento Stack: Active AI Model & Storage Provider */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <div className="glass-surface rounded-2xl p-5 flex-1 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t.dashboard.activeModelTitle}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('settings', { subTab: 'ai' })}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span>
                  {aiProviders.length} {t.dashboard.providersCount}
                </span>
              </button>
            </div>

            <ModelSelector
              providers={aiProviders}
              selectedProviderId={selectedProviderId}
              selectedModel={selectedModel}
              onSelect={onSelectModel}
              onTestProvider={onTestAiProvider}
              onOpenManage={() => onNavigate('settings', { subTab: 'ai' })}
              displayMode={badgeMode}
              align="right"
            />
          </div>

          <div className="glass-surface rounded-2xl p-5 flex items-center justify-between gap-3">
            {defaultStorage ? (
              <div className="flex items-center gap-3 min-w-0">
                <ProviderBadge
                  kind="storage"
                  providerKey={defaultStorage.driver}
                  display="icon"
                  size="md"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {t.dashboard.defaultStorageLabel} ({storageProviders.length})
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {defaultStorage.name}
                  </p>
                  <p
                    className={`text-[11px] font-medium ${
                      getHealthMeta(defaultStorage.health.status, locale).textClass
                    }`}
                  >
                    {getHealthMeta(defaultStorage.health.status, locale).label} · {defaultStorage.bucket}
                  </p>
                </div>
              </div>
            ) : (
              <span className="text-xs text-slate-500">{t.dashboard.noStorage}</span>
            )}
            <button
              type="button"
              onClick={() => onNavigate('settings', { subTab: 'storage' })}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
            >
              {t.common.manage}
            </button>
          </div>
        </div>
      </section>

      {/* Capability Registry Bento Grid */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t.dashboard.catalogTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.catalogSub}</p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.dashboard.searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 dark:bg-slate-800/70 p-1 w-full sm:w-fit">
          {(['all', 'document', 'pdf', 'image', 'ai'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroupFilter(g)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                groupFilter === g
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {groupLabels[g]}
            </button>
          ))}
        </div>

        {filteredOps.length === 0 ? (
          <div className="glass-surface rounded-2xl p-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t.dashboard.noToolsFound} &ldquo;{query}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setGroupFilter('all');
              }}
              className="mt-3 text-xs font-medium text-blue-600 hover:underline"
            >
              {t.dashboard.resetFilter}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredOps.map((op) => {
              const Icon = getGroupIcon(op.group);
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => onNavigate(op.viewTarget, { subTab: op.id })}
                  className="glass-surface group flex flex-col justify-between rounded-2xl p-5 text-left hover:border-blue-400/70 dark:hover:border-blue-500/70 transition-colors"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {op.label}
                      </h3>
                      <Icon className="h-4 w-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 mt-0.5 transition-colors" />
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {op.description}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200/60 dark:border-slate-800/80 pt-3 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">{op.runtimeLabel}</span>
                    <span className="font-mono-tabular uppercase shrink-0">
                      {op.inputs.slice(0, 3).join('/')} → {op.outputs.slice(0, 2).join('/')}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Documents & Activity Bento Split */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="glass-surface rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.dashboard.recentDocs}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('editor')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {t.common.openAll}
            </button>
          </div>
          <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
            {docs.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500">
                {t.dashboard.noDocs}
              </div>
            ) : (
              docs.slice(0, 4).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onNavigate('editor', { docId: d.id })}
                  className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-slate-100/60 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {d.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {d.profileId} · {t.dashboard.version} {d.version} ·{' '}
                      <span className="font-mono-tabular">
                        {new Date(d.updatedAt).toLocaleDateString(dateLocale)}
                      </span>
                    </p>
                  </div>
                  <BookOpen className="h-4 w-4 text-slate-400 shrink-0" />
                </button>
              ))
            )}
          </div>
        </div>

        <div className="glass-surface rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.dashboard.recentJobs}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('library', { subTab: 'jobs' })}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {t.dashboard.viewLogs}
            </button>
          </div>
          <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
            {jobs.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500">
                {t.dashboard.noJobs}
              </div>
            ) : (
              jobs.slice(0, 4).map((job) => (
                <div
                  key={job.id}
                  className="flex items-center justify-between gap-4 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {job.label}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {job.inputSummary}
                      {job.outputSummary ? ` → ${job.outputSummary}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs shrink-0">
                    {job.status === 'completed' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : job.status === 'failed' ? (
                      <AlertCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    )}
                    <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                      {new Date(job.createdAt).toLocaleTimeString(dateLocale, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
