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
  SlidersHorizontal,
  CheckCircle2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/I18nProvider';
import type { UserAiProvider, UserStorageProvider } from '@/shared/providers/catalog';
import {
  getMemoryCacheMetrics,
  getStorageQuotaEstimate,
  invalidateMemoryCache,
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
import { Modal, Slideover } from '@/components/ui/Overlays';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ProviderDisplayMode = 'both' | 'icon' | 'text';

interface QuickSettingsSlideoverProps {
  open: boolean;
  onClose: () => void;
  themePref: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
  badgeMode: ProviderDisplayMode;
  onChangeBadgeMode: (mode: ProviderDisplayMode) => void;
  isOnline: boolean;
  aiProviders: UserAiProvider[];
  storageProviders: UserStorageProvider[];
  selectedProviderId: string;
  selectedModel: string;
  onSelectModel: (providerId: string, model: string) => void;
  onTestAiProvider: (provider: UserAiProvider) => Promise<void>;
  onOpenFullSettings: (subTab?: 'ai' | 'storage' | 'pwa' | 'notifications') => void;
  onDataChanged: () => Promise<void>;
}

export function QuickSettingsSlideover({
  open,
  onClose,
  themePref,
  onChangeTheme,
  badgeMode,
  onChangeBadgeMode,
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
  const [feedback, setFeedback] = useState<string | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.all([getNotificationSettings(), getStorageQuotaEstimate()])
      .then(([notif, est]) => {
        if (!active) return;
        setNotifSettings(notif);
        setUsedMb((est.usedBytes / (1024 * 1024)).toFixed(2));
        setHitRate(getMemoryCacheMetrics().hitRate);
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
      title: locale === 'en' ? 'tm-document test notification' : 'Thông báo thử từ tm-document',
      body:
        locale === 'en'
          ? 'Automated notifications and synchronized PWA icons are active.'
          : 'Thông báo đẩy tự động và biểu tượng PWA đồng bộ đang hoạt động ổn định.',
      category: 'system',
      forcePush: true,
    });
  };

  const handleRefreshCache = async () => {
    invalidateMemoryCache();
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      const ch = new MessageChannel();
      await new Promise<void>((resolve) => {
        ch.port1.onmessage = () => resolve();
        navigator.serviceWorker.controller!.postMessage({ type: 'CLEAR_CACHES' }, [ch.port2]);
        window.setTimeout(resolve, 1000);
      });
    }
    setHitRate(getMemoryCacheMetrics().hitRate);
    setFeedback(t.quickSettings.cacheRefreshedMsg);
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
    setResetModalOpen(false);
    setFeedback(t.quickSettings.cacheRefreshedMsg);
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
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{t.quickSettings.openFullSettings}</span>
          </button>
        }
      >
        <div className="space-y-5">
          {feedback && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {feedback}
              </span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-emerald-700 dark:text-emerald-300 hover:underline"
              >
                {t.common.close}
              </button>
            </div>
          )}

          {/* 1. Appearance (Light / Dark / System) */}
          <section className="space-y-2.5">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.quickSettings.appearance}
            </p>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1">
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
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors ${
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
          </section>

          {/* 2. Language (VI / EN) */}
          <section className="space-y-2.5 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <Languages className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t.quickSettings.language}</span>
            </p>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1">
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
                  className={`rounded-lg py-2 text-xs font-medium transition-colors ${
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
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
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
                    className={`rounded-md px-2 py-1 font-medium transition-colors ${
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
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <BellRing className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{t.quickSettings.notificationsSection}</span>
              </p>
              <button
                type="button"
                onClick={handleTestPush}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Send className="h-3 w-3" />
                <span>{t.quickSettings.testPush}</span>
              </button>
            </div>
            <label className="flex items-center justify-between gap-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 px-3.5 py-2.5 text-xs cursor-pointer">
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
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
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

            <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 p-3 text-xs">
              <div>
                <p className="text-slate-500 dark:text-slate-400">{t.quickSettings.localUsed}</p>
                <p className="mt-0.5 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                  {usedMb} MB
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">{t.quickSettings.cacheHitRate}</p>
                <p className="mt-0.5 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                  {hitRate}%
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleRefreshCache}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t.quickSettings.refreshCache}</span>
              </button>
              <button
                type="button"
                onClick={handleExportBackup}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t.quickSettings.exportBackup}</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={() => setResetModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/80 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.quickSettings.resetData}</span>
              </button>
            </div>
          </section>
        </div>
      </Slideover>

      <Modal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title={t.quickSettings.resetModalTitle}
        subtitle={t.quickSettings.resetModalSub}
        footer={
          <>
            <button
              type="button"
              onClick={() => setResetModalOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={handleConfirmReset}
              className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              {t.quickSettings.resetConfirmBtn}
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {t.quickSettings.resetModalBody}
        </p>
      </Modal>
    </>
  );
}
