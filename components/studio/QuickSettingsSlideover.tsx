'use client';

import { useEffect, useState } from 'react';
import {
  Sun,
  Moon,
  Monitor,
  Languages,
  Cpu,
  BellRing,
  Send,
  HardDrive,
  RefreshCw,
  Download,
  Trash2,
  Settings,
  Database,
  Archive,
  CheckCircle2,
  Wifi,
  WifiOff,
  LayoutPanelLeft,
  PanelLeftClose,
  PanelLeftDashed,
  SlidersHorizontal,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/I18nProvider';
import type { UserAiProvider, UserStorageProvider } from '@/shared/providers/catalog';
import {
  clearAllBrowserCaches,
  clearIndexedDbOnly,
  getCacheStorageStats,
  getMemoryCacheMetrics,
  getStorageQuotaEstimate,
  listDocs,
  wipeAllLocalData,
  type NotificationSettings,
} from '@/lib/cache/offline-db';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  dispatchSmartNotification,
  getNotificationSettings,
  requestBrowserNotificationPermission,
  saveNotificationSettings,
} from '@/lib/pwa/notifications';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { ConfirmModal, Slideover } from '@/components/ui/Overlays';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ProviderDisplayMode = 'both' | 'icon' | 'text';
export type SidebarMode = 'expanded' | 'rail' | 'hidden';

interface QuickSettingsSlideoverProps {
  open: boolean;
  onClose: () => void;
  themePref: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
  badgeMode: ProviderDisplayMode;
  onChangeBadgeMode: (mode: ProviderDisplayMode) => void;
  sidebarMode: SidebarMode;
  onChangeSidebarMode: (mode: SidebarMode) => void;
  isOnline: boolean;
  aiProviders: UserAiProvider[];
  storageProviders: UserStorageProvider[];
  selectedProviderId: string;
  selectedModel: string;
  onSelectModel: (providerId: string, model: string) => void;
  onTestAiProvider: (provider: UserAiProvider) => Promise<void>;
  onOpenFullSettings: (subTab?: 'general' | 'ai' | 'storage' | 'backup' | 'pwa' | 'notifications') => void;
  onDataChanged: () => Promise<void>;
}

export function QuickSettingsSlideover({
  open,
  onClose,
  themePref,
  onChangeTheme,
  badgeMode,
  onChangeBadgeMode,
  sidebarMode,
  onChangeSidebarMode,
  isOnline,
  aiProviders,
  storageProviders,
  selectedProviderId,
  selectedModel,
  onSelectModel,
  onTestAiProvider,
  onOpenFullSettings,
  onDataChanged,
}: QuickSettingsSlideoverProps) {
  const { locale, setLocale, t } = useI18n();
  const [notifSettings, setNotifSettings] = useState<NotificationSettings>(
    DEFAULT_NOTIFICATION_SETTINGS
  );
  const [usedMb, setUsedMb] = useState('0.00');
  const [hitRate, setHitRate] = useState(100);
  const [cacheEntries, setCacheEntries] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [clearIdbModalOpen, setClearIdbModalOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const refreshQuickStats = async () => {
    const [notif, est, cacheStats] = await Promise.all([
      getNotificationSettings(),
      getStorageQuotaEstimate(),
      getCacheStorageStats(),
    ]);
    setNotifSettings(notif);
    setUsedMb((est.usedBytes / (1024 * 1024)).toFixed(2));
    setHitRate(getMemoryCacheMetrics().hitRate);
    setCacheEntries(cacheStats.entries);
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.all([getNotificationSettings(), getStorageQuotaEstimate(), getCacheStorageStats()])
      .then(([notif, est, cacheStats]) => {
        if (!active) return;
        setNotifSettings(notif);
        setUsedMb((est.usedBytes / (1024 * 1024)).toFixed(2));
        setHitRate(getMemoryCacheMetrics().hitRate);
        setCacheEntries(cacheStats.entries);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open]);

  const handleToggleNotif = async (enabled: boolean) => {
    const next = { ...notifSettings, enabled };
    setNotifSettings(next);
    await saveNotificationSettings(next);
  };

  const handleTestPush = async () => {
    await requestBrowserNotificationPermission();
    await dispatchSmartNotification({
      title: t.shell.testNotifTitle,
      body: t.shell.testNotifBody,
      category: 'system',
      forcePush: true,
    });
  };

  const handleRefreshCache = async () => {
    await clearAllBrowserCaches();
    await refreshQuickStats();
    setFeedback(t.quickSettings.cacheRefreshedMsg);
  };

  const handleConfirmClearIdb = async () => {
    await clearIndexedDbOnly({ reseed: false });
    await onDataChanged();
    await refreshQuickStats();
    setClearIdbModalOpen(false);
    setFeedback(t.quickSettings.indexedDbClearedMsg);
  };

  const handleExportBackup = async () => {
    const docs = await listDocs();
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'tm-document',
      locale,
      themePref,
      docs,
      aiProviders: aiProviders.map((p) => ({ ...p, hasKeyConfigured: false })),
      storageProviders: storageProviders.map((s) => ({ ...s, hasCredentials: false })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tm-document-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    setFeedback(t.quickSettings.backupDoneMsg);
  };

  const handleConfirmReset = async () => {
    await wipeAllLocalData();
    await onDataChanged();
    await refreshQuickStats();
    setResetModalOpen(false);
    setFeedback(t.quickSettings.fullResetMsg);
  };

  return (
    <>
      <Slideover
        open={open}
        onClose={onClose}
        title={t.quickSettings.title}
        subtitle={t.quickSettings.subtitle}
        widthClass="sm:max-w-md"
        footer={
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullSettings('ai');
            }}
            className="btn-glass-primary h-8 px-3 w-full"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>{t.quickSettings.openFullSettings}</span>
          </button>
        }
      >
        <div className="space-y-5">
          {feedback && (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {feedback}
              </span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="btn-glass-ghost h-6 px-2 text-[11px] text-emerald-700 dark:text-emerald-300"
              >
                {t.common.close}
              </button>
            </div>
          )}

          {/* 1. Appearance (Light / Dark / System) */}
          <section className="space-y-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.quickSettings.appearance}
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
              {(
                [
                  { id: 'light', label: t.quickSettings.themeLight, icon: Sun },
                  { id: 'dark', label: t.quickSettings.themeDark, icon: Moon },
                  { id: 'system', label: t.quickSettings.themeSystem, icon: Monitor },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = themePref === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeTheme(item.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-md h-7 text-xs font-normal transition-colors ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="space-y-1.5 pt-1">
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {t.quickSettings.sidebarDisplay}
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
                {(
                  [
                    { id: 'expanded', label: t.quickSettings.sidebarExpanded, icon: LayoutPanelLeft },
                    { id: 'rail', label: t.quickSettings.sidebarRail, icon: PanelLeftClose },
                    { id: 'hidden', label: t.quickSettings.sidebarHidden, icon: PanelLeftDashed },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeSidebarMode(m.id)}
                    className={`flex items-center justify-center gap-1 rounded-md h-7 px-1.5 text-xs font-normal transition-colors ${
                      sidebarMode === m.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <m.icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{m.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 2. Language (VI / EN) */}
          <section className="space-y-2 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Languages className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t.quickSettings.language}</span>
            </p>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
              {(
                [
                  { id: 'vi', label: `VI · ${t.quickSettings.langVi}` },
                  { id: 'en', label: `EN · ${t.quickSettings.langEn}` },
                ] as const
              ).map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setLocale(lang.id)}
                  className={`rounded-md h-7 text-xs font-normal transition-colors ${
                    locale === lang.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </section>

          {/* 3. AI Model & Provider Display Mode */}
          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Cpu className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t.quickSettings.aiSection}</span>
            </p>
            <ModelSelector
              providers={aiProviders}
              selectedProviderId={selectedProviderId}
              selectedModel={selectedModel}
              onSelect={onSelectModel}
              onTestProvider={onTestAiProvider}
              onOpenManage={() => {
                onClose();
                onOpenFullSettings('ai');
              }}
              displayMode={badgeMode}
              align="right"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t.quickSettings.badgeDisplay}
              </span>
              <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-0.5 text-[11px]">
                {(
                  [
                    { id: 'both', label: t.quickSettings.badgeBoth },
                    { id: 'icon', label: t.quickSettings.badgeIcon },
                    { id: 'text', label: t.quickSettings.badgeText },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeBadgeMode(m.id)}
                    className={`rounded-md px-2 py-1 font-normal transition-colors ${
                      badgeMode === m.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 4. Notifications Quick Toggle */}
          <section className="space-y-2.5 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <BellRing className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{t.quickSettings.notificationsSection}</span>
              </p>
              <button
                type="button"
                onClick={handleTestPush}
                className="btn-glass h-7 px-2.5 text-[11px]"
              >
                <Send className="h-3 w-3" />
                <span>{t.quickSettings.testPush}</span>
              </button>
            </div>
            <label className="flex items-center justify-between gap-3 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 px-3.5 py-2.5 text-xs cursor-pointer">
              <span className="text-slate-700 dark:text-slate-200">
                {t.quickSettings.notifSmart}
              </span>
              <input
                type="checkbox"
                checked={notifSettings.enabled}
                onChange={(e) => handleToggleNotif(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
            </label>
          </section>

          {/* 5. Data, Cache & PWA */}
          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <HardDrive className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{t.quickSettings.dataSection}</span>
              </p>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                {isOnline ? (
                  <>
                    <Wifi className="h-3 w-3 text-emerald-500" /> {t.common.online}
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3 text-amber-500" /> {t.common.offline}
                  </>
                )}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 p-3 text-xs">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.quickSettings.localUsed}
                </p>
                <p className="mt-0.5 font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                  {usedMb} MB
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.settings.cacheStorageLabel}
                </p>
                <p className="mt-0.5 font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                  {cacheEntries} {t.settings.swItems}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.quickSettings.cacheHitRate}
                </p>
                <p className="mt-0.5 font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                  {hitRate}%
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleRefreshCache}
                className="btn-glass h-8 px-2.5 w-full"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t.quickSettings.refreshCache}</span>
              </button>
              <button
                type="button"
                onClick={() => setClearIdbModalOpen(true)}
                className="btn-glass h-8 px-2.5 w-full text-amber-700 dark:text-amber-300"
              >
                <Database className="h-3.5 w-3.5" />
                <span>{t.quickSettings.clearIndexedDb}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportBackup}
                className="btn-glass h-8 px-2.5 w-full"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t.quickSettings.exportBackup}</span>
              </button>
              <button
                type="button"
                onClick={() => setResetModalOpen(true)}
                className="btn-glass-danger h-8 px-2.5 w-full"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.quickSettings.resetData}</span>
              </button>
            </div>

            <div className="pt-0.5">
              <PWAInstallButton compact />
            </div>
          </section>

          {/* 6. Direct Settings Menu Shortcuts */}
          <section className="space-y-2 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Settings className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t.quickSettings.quickNavLabel}</span>
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  {
                    id: 'general',
                    label: locale === 'en' ? 'General & Formats' : 'Cài đặt chung (Ngày & Tiền tệ)',
                    icon: SlidersHorizontal,
                  },
                  { id: 'ai', label: t.settings.tabAi, icon: Cpu },
                  { id: 'storage', label: t.settings.tabStorage, icon: Database },
                  {
                    id: 'backup',
                    label: locale === 'en' ? 'Backup & Account' : 'Sao lưu & Tài khoản',
                    icon: Archive,
                  },
                  { id: 'pwa', label: t.settings.tabPwa, icon: HardDrive },
                  { id: 'notifications', label: t.settings.tabNotif, icon: BellRing },
                ] as const
              ).map((section) => {
                const Icon = section.icon;
                return (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenFullSettings(section.id);
                    }}
                    className="btn-glass h-8 px-2.5 justify-start w-full"
                  >
                    <Icon className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="truncate">{section.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </Slideover>

      <ConfirmModal
        open={clearIdbModalOpen}
        onClose={() => setClearIdbModalOpen(false)}
        variant="danger"
        title={t.quickSettings.clearIdbModalTitle}
        subtitle={t.quickSettings.clearIdbModalSub}
        description={t.quickSettings.clearIdbModalBody}
        confirmLabel={t.quickSettings.clearIdbConfirmBtn}
        onConfirm={handleConfirmClearIdb}
      />

      <ConfirmModal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        variant="warning"
        title={t.quickSettings.resetModalTitle}
        subtitle={t.quickSettings.resetModalSub}
        description={t.quickSettings.resetModalBody}
        confirmLabel={t.quickSettings.resetConfirmBtn}
        onConfirm={handleConfirmReset}
      />
    </>
  );
}
