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
  Wrench,
} from 'lucide-react';
import { OPERATIONS, type OperationDef } from '@/shared/engine/registry';
import type { JobRecord, StoredDoc } from '@/lib/cache/offline-db';
import type { UserAiProvider, UserStorageProvider } from '@/shared/providers/catalog';
import type { ProviderDisplayMode } from '@/components/studio/QuickSettingsSlideover';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { ProviderBadge, getHealthMeta } from '@/components/providers/ProviderBadge';
import { BasePage, BentoCard, CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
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
    utilities: t.nav.utilities,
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
        op.labelEn.toLowerCase().includes(q) ||
        op.description.toLowerCase().includes(q) ||
        op.descriptionEn.toLowerCase().includes(q) ||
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
      case 'utilities':
        return Wrench;
      case 'ai':
        return Sparkles;
    }
  };

  return (
    <BasePage className="gap-5">
      {/* Linear Flat Glassmorphism Bento Hero Row */}
      <section className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        <BentoCard
          className="lg:col-span-8 p-5 sm:p-6"
          bodyClassName="justify-between gap-5"
        >
          <div className="space-y-2.5">
            <p className="text-[11px] font-normal text-blue-600 dark:text-blue-400">
              {t.dashboard.eyebrow}
            </p>
            <h1 className="text-base sm:text-lg font-medium tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
              {t.dashboard.headline}
            </h1>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 max-w-2xl">
              {t.dashboard.subheadline}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <CompactButton
                type="button"
                variant="primary"
                size="md"
                onClick={() => onNavigate('editor')}
              >
                <span>{t.dashboard.ctaEditor}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => onNavigate('convert')}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>{t.dashboard.ctaConvert}</span>
              </CompactButton>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5 border-t border-slate-200/70 dark:border-white/[0.06] pt-3.5 sm:grid-cols-4">
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.dashboard.statDocs}</p>
              <p className="mt-0.5 text-base font-medium text-slate-900 dark:text-slate-100 font-mono-tabular">
                {docs.length}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.dashboard.statJobs}</p>
              <p className="mt-0.5 text-base font-medium text-slate-900 dark:text-slate-100 font-mono-tabular">
                {jobs.length}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.dashboard.statCache}</p>
              <p className="mt-0.5 text-base font-medium text-slate-900 dark:text-slate-100 font-mono-tabular">
                {cacheHitRate}%
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.dashboard.statConnection}</p>
              <p className="mt-1 text-xs font-normal text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                {isOnline ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t.common.online}</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>{t.common.offline}</span>
                  </>
                )}
              </p>
            </div>
          </div>
        </BentoCard>

        {/* Side Bento Stack: Active AI Model & Storage Provider */}
        <div className="lg:col-span-4 flex flex-col gap-3.5">
          <BentoCard className="flex-1" bodyClassName="justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t.dashboard.activeModelTitle}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('settings', { subTab: 'ai' })}
                className="inline-flex items-center gap-1 text-xs font-normal text-blue-600 dark:text-blue-400 hover:underline"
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
          </BentoCard>

          <BentoCard bodyClassName="flex-row items-center justify-between gap-3">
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
                  <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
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
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onNavigate('settings', { subTab: 'storage' })}
            >
              {t.common.manage}
            </CompactButton>
          </BentoCard>
        </div>
      </section>

      {/* Capability Registry Bento Grid */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {t.dashboard.catalogTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.catalogSub}</p>
          </div>
          <TextInput
            type="search"
            value={query}
            maxLength={80}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.dashboard.searchPlaceholder}
            leftIcon={<Search className="h-3.5 w-3.5" />}
            containerClassName="w-full sm:w-68"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-200/70 dark:bg-slate-800/70 p-0.5 w-full sm:w-fit">
          {(['all', 'document', 'pdf', 'image', 'utilities', 'ai'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroupFilter(g)}
              className={`rounded-md px-2.5 py-1 text-xs font-normal transition-colors whitespace-nowrap shrink-0 ${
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
          <BentoCard className="p-8 text-center">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {t.dashboard.noToolsFound} &ldquo;{query}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setGroupFilter('all');
              }}
              className="mt-2.5 text-xs font-normal text-blue-600 hover:underline"
            >
              {t.dashboard.resetFilter}
            </button>
          </BentoCard>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filteredOps.map((op) => {
              const Icon = getGroupIcon(op.group);
              const title = locale === 'en' ? op.labelEn : op.label;
              const desc = locale === 'en' ? op.descriptionEn : op.description;
              const runtime = locale === 'en' ? op.runtimeLabelEn : op.runtimeLabel;
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() =>
                    onNavigate(op.viewTarget, {
                      subTab: op.id.startsWith('util.') ? op.id.slice(5) : op.id,
                    })
                  }
                  className="glass-surface group flex flex-col justify-between rounded-lg p-3.5 text-left hover:border-blue-400/70 dark:hover:border-blue-500/70 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2.5">
                      <h3 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {title}
                      </h3>
                      <Icon className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 mt-0.5 transition-colors" />
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {desc}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/60 dark:border-white/[0.06] pt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">{runtime}</span>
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
      <section className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <BentoCard
          title={t.dashboard.recentDocs}
          noPadding
          actions={
            <button
              type="button"
              onClick={() => onNavigate('editor')}
              className="text-xs font-normal text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {t.common.openAll}
            </button>
          }
        >
          <div className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
            {docs.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                {t.dashboard.noDocs}
              </div>
            ) : (
              docs.slice(0, 4).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onNavigate('editor', { docId: d.id })}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-100/60 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {d.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {d.profileId} · {t.dashboard.version} {d.version} ·{' '}
                      <span className="font-mono-tabular">
                        {new Date(d.updatedAt).toLocaleDateString(dateLocale)}
                      </span>
                    </p>
                  </div>
                  <BookOpen className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                </button>
              ))
            )}
          </div>
        </BentoCard>

        <BentoCard
          title={t.dashboard.recentJobs}
          noPadding
          actions={
            <button
              type="button"
              onClick={() => onNavigate('library', { subTab: 'jobs' })}
              className="text-xs font-normal text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {t.dashboard.viewLogs}
            </button>
          }
        >
          <div className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
            {jobs.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                {t.dashboard.noJobs}
              </div>
            ) : (
              jobs.slice(0, 4).map((job) => (
                <div
                  key={job.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {job.label}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {job.inputSummary}
                      {job.outputSummary ? ` → ${job.outputSummary}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] shrink-0">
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
        </BentoCard>
      </section>
    </BasePage>
  );
}
