'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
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
  Table2,
  Pin,
  Tag,
  FileSignature,
  GitBranch,
} from 'lucide-react';
import { OPERATIONS, type OperationDef } from '@/shared/engine/registry';
import type { JobRecord, StoredDoc } from '@/lib/cache/offline-db';
import { listContractCases } from '@/lib/contracts/contract-store';
import { computeContractTotals, type ContractCase } from '@/shared/contracts/schema';
import { listBiddingProjects } from '@/lib/bidding/bidding-store';
import {
  collectUpcomingBiddingDeadlines,
  type BiddingProject,
} from '@/shared/bidding/schema';
import type { UserAiProvider, UserStorageProvider } from '@/shared/providers/catalog';
import type { ProviderDisplayMode } from '@/components/studio/QuickSettingsSlideover';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { ProviderBadge, getHealthMeta } from '@/components/providers/ProviderBadge';
import { BasePage, BentoCard, CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { DropdownActions } from '@/components/ui/Overlays';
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
  onTogglePinDoc?: (docId: string) => Promise<void>;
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
  onTogglePinDoc,
}: DashboardViewProps) {
  const { t, locale, dateLocale } = useI18n();
  const [groupFilter, setGroupFilter] = useState<'all' | OperationDef['group']>('all');
  const [query, setQuery] = useState('');
  const [docFilter, setDocFilter] = useState<string>('all');
  const [contractCases, setContractCases] = useState<ContractCase[]>([]);
  const [biddingProjects, setBiddingProjects] = useState<BiddingProject[]>([]);

  useEffect(() => {
    let active = true;
    listContractCases()
      .then((list) => {
        if (active) setContractCases(list);
      })
      .catch(() => undefined);
    listBiddingProjects()
      .then((list) => {
        if (active) setBiddingProjects(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const upcomingBiddingAlerts = useMemo(
    () => collectUpcomingBiddingDeadlines(biddingProjects, 6),
    [biddingProjects]
  );

  const upcomingContracts = useMemo(() => {
    const nowStart = new Date();
    nowStart.setHours(0, 0, 0, 0);
    return contractCases
      .map((c) => {
        const endIso = c.dates?.endDate || c.dates?.handoverDate || '';
        const parsed = endIso ? new Date(`${endIso}T00:00:00`) : null;
        const daysLeft =
          parsed && !Number.isNaN(parsed.getTime())
            ? Math.round((parsed.getTime() - nowStart.getTime()) / 86_400_000)
            : null;
        const totals = computeContractTotals(c);
        return {
          dossier: c,
          endIso,
          daysLeft,
          totalFormatted: totals.totalValueFormatted,
        };
      })
      .sort((a, b) => {
        const da = a.daysLeft ?? 9999;
        const db = b.daysLeft ?? 9999;
        return da - db;
      })
      .slice(0, 4);
  }, [contractCases]);

  const docFilterMeta = useMemo(() => {
    const pinnedCount = docs.filter((d) => d.pinned).length;
    const tagCounts = new Map<string, number>();
    for (const d of docs) {
      for (const tg of d.tags || []) {
        tagCounts.set(tg, (tagCounts.get(tg) || 0) + 1);
      }
    }
    const topTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name]) => name);
    return { pinnedCount, topTags };
  }, [docs]);

  const filteredRecentDocs = useMemo(() => {
    if (docFilter === 'all') return docs;
    if (docFilter === 'pinned') return docs.filter((d) => d.pinned);
    if (docFilter.startsWith('tag:')) {
      const targetTag = docFilter.slice(4).toLowerCase();
      return docs.filter((d) =>
        (d.tags || []).some((tg) => tg.toLowerCase() === targetTag)
      );
    }
    return docs;
  }, [docs, docFilter]);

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
                onClick={() => onNavigate('contracts')}
              >
                <FileSignature className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{locale === 'en' ? 'Contract Studio' : 'Bộ Hợp đồng (9 ngành)'}</span>
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => onNavigate('bidding')}
                className="hidden sm:inline-flex"
              >
                <GitBranch className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{locale === 'en' ? 'Bidding Tracker' : 'Quản lý Đấu thầu'}</span>
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => onNavigate('templates')}
                className="hidden sm:inline-flex"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>{locale === 'en' ? 'Word & Excel Templates' : 'Mẫu Word & Excel'}</span>
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => onNavigate('convert')}
                className="hidden sm:inline-flex"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{t.dashboard.ctaConvert}</span>
              </CompactButton>
              <div className="sm:hidden">
                <DropdownActions
                  label={locale === 'en' ? 'More quick actions' : 'Lối tắt khác'}
                  items={[
                    {
                      id: 'hero-contracts',
                      label: locale === 'en' ? 'Contract Studio (9 Packs)' : 'Bộ Hợp đồng (9 ngành)',
                      icon: FileSignature,
                      onClick: () => onNavigate('contracts'),
                    },
                    {
                      id: 'hero-bidding',
                      label: locale === 'en' ? 'Bidding Tracker' : 'Quản lý Đấu thầu',
                      icon: GitBranch,
                      onClick: () => onNavigate('bidding'),
                    },
                    {
                      id: 'hero-templates',
                      label: locale === 'en' ? 'Word & Excel Templates' : 'Mẫu Word & Excel',
                      icon: FileSpreadsheet,
                      onClick: () => onNavigate('templates'),
                    },
                    {
                      id: 'hero-convert',
                      label: t.dashboard.ctaConvert,
                      icon: FileText,
                      onClick: () => onNavigate('convert'),
                    },
                    {
                      id: 'hero-excel',
                      label: locale === 'en' ? 'Merge & Clean Excel' : 'Gộp & Làm sạch Excel',
                      icon: Table2,
                      onClick: () => onNavigate('excel'),
                    },
                  ]}
                />
              </div>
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

      {/* Primary Quick Navigation Cards: Editor, PDF, Excel & AI (glass-surface) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
              {locale === 'en' ? 'Quick Studio Navigation' : 'Điều hướng nhanh phân hệ chính'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {locale === 'en'
                ? 'Jump straight into Editor, PDF, Excel, or AI workspaces — offline-ready with IndexedDB.'
                : 'Truy cập tức thì 4 phân hệ cốt lõi Editor, PDF, Excel và AI — đồng bộ ngoại tuyến qua IndexedDB.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {(
            [
              {
                id: 'editor',
                title: locale === 'en' ? 'Editor · Tiptap & VN Style' : 'Editor · Soạn thảo Tiptap',
                description:
                  locale === 'en'
                    ? 'Rich text drafting with Vietnamese Decree 30/2020 shortcuts, live A4 preview, and offline IndexedDB sync.'
                    : 'Soạn thảo Rich Text Tiptap, phím tắt thể thức hành chính NĐ 30/2020 và tự động lưu IndexedDB ngoại tuyến.',
                meta: `${docs.length} ${locale === 'en' ? 'saved docs' : 'văn bản lưu'}`,
                cta: locale === 'en' ? 'Open Editor' : 'Mở Editor',
                icon: FileText,
                iconTone:
                  'border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400',
                onClick: () => onNavigate('editor'),
              },
              {
                id: 'pdf',
                title: locale === 'en' ? 'PDF Studio' : 'PDF · Ký tên, Đóng dấu & Tách',
                description:
                  locale === 'en'
                    ? 'Merge, split, rotate, draw handwritten signatures, apply Vietnamese office stamps & QR codes locally.'
                    : 'Ghép, tách, xoay trang, ký tên viết tay, đóng dấu đỏ chuẩn tiếng Việt, chèn mã QR và xuất ảnh cục bộ.',
                meta: locale === 'en' ? '8 local PDF tools' : '8 công cụ PDF cục bộ',
                cta: locale === 'en' ? 'Open PDF' : 'Mở PDF',
                icon: Scissors,
                iconTone:
                  'border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400',
                onClick: () => onNavigate('pdf'),
              },
              {
                id: 'excel',
                title: locale === 'en' ? 'Excel Merger & Cleaner' : 'Excel · Gộp & Chuẩn hóa VN',
                description:
                  locale === 'en'
                    ? 'Merge multiple .xlsx/.csv workbooks, remove duplicates, and normalize VN phone numbers, dates, and currency.'
                    : 'Gộp nhiều file .xlsx/.csv thành 1 bảng hoặc nhiều sheet, lọc trùng, chuẩn hóa SĐT VN, ngày và tiền tệ.',
                meta: 'XLSX · CSV · JSON',
                cta: locale === 'en' ? 'Open Excel' : 'Mở Excel',
                icon: Table2,
                iconTone:
                  'border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
                onClick: () => onNavigate('excel'),
              },
              {
                id: 'ai',
                title: locale === 'en' ? 'AI Assistant & Models' : 'AI · Trợ lý & Cấu hình Model',
                description:
                  locale === 'en'
                    ? 'Extract tables & fields, audit VN document compliance, run Vision OCR, and configure Gemini or local Ollama.'
                    : 'Bóc tách dữ liệu, soát lỗi thể thức văn bản, OCR ảnh chụp và quản lý kết nối Gemini hoặc Ollama cục bộ.',
                meta: `${selectedModel || 'Gemini'} · ${aiProviders.length} provider`,
                cta: locale === 'en' ? 'Open AI' : 'Mở AI',
                icon: Sparkles,
                iconTone:
                  'border-violet-500/25 bg-violet-500/10 text-violet-600 dark:text-violet-400',
                onClick: () => onNavigate('settings', { subTab: 'ai' }),
              },
            ] as const
          ).map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.onClick}
                className="glass-surface group flex flex-col justify-between gap-4 rounded-xl p-4 sm:p-5 text-left transition-all hover:border-blue-400/70 dark:hover:border-blue-500/60"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-md border shrink-0 ${card.iconTone}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 mt-0.5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {card.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {card.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-slate-200/60 dark:border-white/[0.06] pt-2.5 text-[11px]">
                  <span className="font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                    {card.meta}
                  </span>
                  <span className="shrink-0 font-normal text-blue-600 dark:text-blue-400">
                    {card.cta}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Contract Studio Deadlines & Payment Tracking Widget */}
      {upcomingContracts.length > 0 && (
        <BentoCard
          title={
            locale === 'en'
              ? 'Contract Studio — Upcoming Deadlines & Dossiers'
              : 'Contract Studio — Tiến độ Hợp đồng & Sắp đến hạn'
          }
          noPadding
          actions={
            <button
              type="button"
              onClick={() => onNavigate('contracts')}
              className="text-xs font-normal text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {locale === 'en' ? 'Open Contract Studio' : 'Mở Contract Studio'}
            </button>
          }
        >
          <div className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
            {upcomingContracts.map(({ dossier, endIso, daysLeft, totalFormatted }) => {
              const isOverdue = daysLeft !== null && daysLeft < 0;
              const isSoon = daysLeft !== null && daysLeft >= 0 && daysLeft <= 14;
              return (
                <button
                  key={dossier.id}
                  type="button"
                  onClick={() => onNavigate('contracts')}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-100/60 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <CalendarClock
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        isOverdue
                          ? 'text-red-600 dark:text-red-400'
                          : isSoon
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-blue-600 dark:text-blue-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {dossier.meta.contractNumber} — {dossier.meta.packageName || dossier.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {dossier.partyB.name || dossier.partyA.name} ·{' '}
                        <span className="font-mono-tabular">{totalFormatted} đ</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono-tabular">
                    {endIso && (
                      <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
                        Hạn: {endIso}
                      </span>
                    )}
                    <span
                      className={`rounded-md px-2 py-0.5 ${
                        isOverdue
                          ? 'bg-red-500/12 text-red-700 dark:text-red-300'
                          : isSoon
                          ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                          : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {daysLeft === null
                        ? locale === 'en'
                          ? 'Draft'
                          : 'Đang soạn'
                        : isOverdue
                        ? locale === 'en'
                          ? `Overdue ${Math.abs(daysLeft)}d`
                          : `Quá hạn ${Math.abs(daysLeft)} ngày`
                        : daysLeft === 0
                        ? locale === 'en'
                          ? 'Due today'
                          : 'Đến hạn hôm nay'
                        : locale === 'en'
                        ? `${daysLeft}d left`
                        : `Còn ${daysLeft} ngày`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </BentoCard>
      )}

      {/* Bidding Tracker Deadlines & Statutory SLA Widget */}
      {upcomingBiddingAlerts.length > 0 && (
        <BentoCard
          title={
            locale === 'en'
              ? 'Bidding Tracker — Bid Closing & SLA Milestones'
              : 'Quản lý Đấu thầu — Lịch đóng thầu & Mốc SLA sắp tới'
          }
          noPadding
          actions={
            <button
              type="button"
              onClick={() => onNavigate('bidding')}
              className="text-xs font-normal text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {locale === 'en' ? 'Open Bidding Tracker' : 'Mở Quản lý Đấu thầu'}
            </button>
          }
        >
          <div className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
            {upcomingBiddingAlerts.map((alert) => {
              const isOverdue = alert.daysLeft < 0;
              const isSoon = alert.daysLeft >= 0 && alert.daysLeft <= 3;
              return (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => onNavigate('bidding')}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-100/60 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <GitBranch
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        isOverdue
                          ? 'text-red-600 dark:text-red-400'
                          : isSoon
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-blue-600 dark:text-blue-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {alert.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {alert.packageCode ? `${alert.packageCode} · ` : ''}
                        {alert.packageName}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono-tabular">
                    <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
                      {alert.dueDate}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 ${
                        isOverdue
                          ? 'bg-red-500/12 text-red-700 dark:text-red-300'
                          : isSoon
                          ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                          : 'bg-blue-500/12 text-blue-700 dark:text-blue-300'
                      }`}
                    >
                      {isOverdue
                        ? locale === 'en'
                          ? `Overdue ${Math.abs(alert.daysLeft)}d`
                          : `Quá hạn ${Math.abs(alert.daysLeft)} ngày`
                        : alert.daysLeft === 0
                        ? locale === 'en'
                          ? 'Due today'
                          : 'Hôm nay'
                        : locale === 'en'
                        ? `${alert.daysLeft}d left`
                        : `Còn ${alert.daysLeft} ngày`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </BentoCard>
      )}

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
          {(docFilterMeta.pinnedCount > 0 || docFilterMeta.topTags.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/60 dark:border-white/[0.06] px-4 py-2">
              <button
                type="button"
                onClick={() => setDocFilter('all')}
                className={`rounded-md px-2 py-0.5 text-[11px] font-normal transition-colors ${
                  docFilter === 'all'
                    ? 'bg-blue-600/12 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/70'
                }`}
              >
                {locale === 'en' ? 'All' : 'Tất cả'} ({docs.length})
              </button>
              {docFilterMeta.pinnedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setDocFilter(docFilter === 'pinned' ? 'all' : 'pinned')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-normal transition-colors ${
                    docFilter === 'pinned'
                      ? 'bg-blue-600/12 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                      : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Pin className="h-2.5 w-2.5" />
                  <span>
                    {locale === 'en' ? 'Pinned' : 'Đã ghim'} ({docFilterMeta.pinnedCount})
                  </span>
                </button>
              )}
              {docFilterMeta.topTags.map((tg) => {
                const key = `tag:${tg}`;
                return (
                  <button
                    key={tg}
                    type="button"
                    onClick={() => setDocFilter(docFilter === key ? 'all' : key)}
                    className={`inline-flex items-center gap-0.5 rounded-md px-2 py-0.5 text-[11px] font-normal transition-colors ${
                      docFilter === key
                        ? 'bg-blue-600/12 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                        : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Tag className="h-2.5 w-2.5" />
                    <span>{tg}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
            {filteredRecentDocs.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                {docs.length === 0
                  ? t.dashboard.noDocs
                  : locale === 'en'
                  ? 'No documents match this filter.'
                  : 'Không có văn bản nào khớp bộ lọc này.'}
              </div>
            ) : (
              filteredRecentDocs.slice(0, 6).map((d) => (
                <div
                  key={d.id}
                  className="group flex w-full items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-100/60 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate('editor', { docId: d.id })}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {d.pinned && (
                        <Pin
                          className="h-3 w-3 text-blue-600 dark:text-blue-400 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {d.title}
                      </p>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        {d.profileId} · {t.dashboard.version} {d.version} ·{' '}
                        <span className="font-mono-tabular">
                          {new Date(d.updatedAt).toLocaleDateString(dateLocale)}
                        </span>
                      </span>
                      {(d.tags || []).slice(0, 3).map((tg) => (
                        <span
                          key={tg}
                          className="rounded bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.25 text-[10px] text-slate-600 dark:text-slate-300"
                        >
                          #{tg}
                        </span>
                      ))}
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {onTogglePinDoc && (
                      <button
                        type="button"
                        onClick={() => {
                          onTogglePinDoc(d.id).catch(() => undefined);
                        }}
                        aria-label={
                          d.pinned
                            ? locale === 'en'
                              ? 'Unpin document'
                              : 'Bỏ ghim văn bản'
                            : locale === 'en'
                            ? 'Pin document'
                            : 'Ghim văn bản'
                        }
                        title={
                          d.pinned
                            ? locale === 'en'
                              ? 'Unpin'
                              : 'Bỏ ghim'
                            : locale === 'en'
                            ? 'Pin to top'
                            : 'Ghim lên đầu'
                        }
                        className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                          d.pinned
                            ? 'text-blue-600 dark:text-blue-400 hover:bg-blue-500/10'
                            : 'text-slate-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 hover:text-slate-700 dark:hover:text-slate-200'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate('editor', { docId: d.id })}
                      aria-label={d.title}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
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
