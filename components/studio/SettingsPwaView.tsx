'use client';

import { useEffect, useState } from 'react';
import {
  Archive,
  BellRing,
  HardDrive,
  RefreshCw,
  Trash2,
  Cpu,
  CheckCircle2,
  Send,
  Wifi,
  WifiOff,
  Database,
} from 'lucide-react';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import {
  STORAGE_PROVIDER_DEFINITIONS,
  type UserAiProvider,
  type UserStorageProvider,
} from '@/shared/providers/catalog';
import {
  clearAllBrowserCaches,
  clearIndexedDbOnly,
  getCacheStorageStats,
  getIndexedDbStoreCounts,
  getMemoryCacheMetrics,
  getStorageQuotaEstimate,
  wipeAllLocalData,
  type IndexedDbStoreCounts,
  type NotificationSettings,
} from '@/lib/cache/offline-db';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  dispatchSmartNotification,
  getBrowserNotificationPermission,
  getNotificationSettings,
  requestBrowserNotificationPermission,
  saveNotificationSettings,
} from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { ConfirmModal } from '@/components/ui/Overlays';
import { BasePage, PageHeader } from '@/components/ui/BasePage';
import { AppSelect } from '@/components/ui/select';
import { AiProvidersView } from '@/components/studio/AiProvidersView';
import { StorageIntegrationsView } from '@/components/studio/StorageIntegrationsView';
import { BackupAccountView } from '@/components/studio/BackupAccountView';

export type SettingsTab = 'ai' | 'storage' | 'backup' | 'pwa' | 'notifications';

interface SettingsPwaViewProps {
  isOnline: boolean;
  aiProviders: UserAiProvider[];
  storageProviders: UserStorageProvider[];
  activeSubTab?: SettingsTab;
  initialSubTab?: SettingsTab;
  onChangeSubTab?: (tab: SettingsTab) => void;
  onTestAiProvider: (provider: UserAiProvider) => Promise<void>;
  onTestStorageProvider: (storage: UserStorageProvider) => Promise<void>;
  onDataChanged: () => Promise<void>;
}

export function SettingsPwaView({
  isOnline,
  aiProviders,
  storageProviders,
  activeSubTab,
  initialSubTab,
  onChangeSubTab,
  onTestAiProvider,
  onTestStorageProvider,
  onDataChanged,
}: SettingsPwaViewProps) {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';
  const [internalTab, setInternalTab] = useState<SettingsTab>(
    activeSubTab || initialSubTab || 'ai'
  );
  const activeTab: SettingsTab = activeSubTab ?? internalTab;

  const handleSelectTab = (tab: SettingsTab) => {
    setInternalTab(tab);
    onChangeSubTab?.(tab);
  };

  const [swActive, setSwActive] = useState(false);
  const [swCacheEntries, setSwCacheEntries] = useState(0);
  const [cacheCount, setCacheCount] = useState(0);
  const [idbCounts, setIdbCounts] = useState<IndexedDbStoreCounts>({
    docs: 0,
    files: 0,
    jobs: 0,
    profiles: 0,
    notifications: 0,
    kv: 0,
    total: 0,
  });
  const [quota, setQuota] = useState({ usedBytes: 0, quotaBytes: 0 });
  const [memStats, setMemStats] = useState(getMemoryCacheMetrics());
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>('default');
  const [notifSettings, setNotifSettings] = useState<NotificationSettings>(
    DEFAULT_NOTIFICATION_SETTINGS
  );
  const [clearIdbModalOpen, setClearIdbModalOpen] = useState(false);
  const [wipeModalOpen, setWipeModalOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const refreshDiagnostics = async () => {
    const [est, notif, counts, cacheStats] = await Promise.all([
      getStorageQuotaEstimate(),
      getNotificationSettings(),
      getIndexedDbStoreCounts(),
      getCacheStorageStats(),
    ]);
    setMemStats(getMemoryCacheMetrics());
    setQuota(est);
    setIdbCounts(counts);
    setCacheCount(cacheStats.cacheCount);
    setSwCacheEntries(cacheStats.entries);
    setPerm(getBrowserNotificationPermission());
    setNotifSettings(notif);

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      setSwActive(Boolean(reg?.active));
    }
  };

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) return refreshDiagnostics();
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleUpdateNotifSetting = async (patch: Partial<NotificationSettings>) => {
    const next = { ...notifSettings, ...patch };
    setNotifSettings(next);
    await saveNotificationSettings(next);
  };

  const handleTestPush = async () => {
    if (perm === 'default') {
      const p = await requestBrowserNotificationPermission();
      setPerm(p);
    }
    await dispatchSmartNotification({
      title: t.shell.testNotifTitle,
      body: t.shell.testNotifBody,
      category: 'system',
      forcePush: true,
    });
  };

  const handleClearStaticCaches = async () => {
    await clearAllBrowserCaches();
    setStatusBanner(t.quickSettings.cacheRefreshedMsg);
    await refreshDiagnostics();
  };

  const handleConfirmClearIndexedDb = async () => {
    await clearIndexedDbOnly({ reseed: false });
    await onDataChanged();
    setClearIdbModalOpen(false);
    setStatusBanner(t.quickSettings.indexedDbClearedMsg);
    await refreshDiagnostics();
  };

  const usedMb = (quota.usedBytes / (1024 * 1024)).toFixed(2);
  const quotaGb =
    quota.quotaBytes > 0 ? (quota.quotaBytes / (1024 * 1024 * 1024)).toFixed(1) : '—';

  return (
    <BasePage className="gap-4">
      <PageHeader
        title={t.settings.title}
        subtitle={t.settings.subtitle}
        actions={
          <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-200/70 dark:bg-slate-800/80 p-0.5">
            {(
              [
                { id: 'ai', label: `${t.settings.tabAi} (${aiProviders.length})`, icon: Cpu },
                {
                  id: 'storage',
                  label: `${t.settings.tabStorage} (${STORAGE_PROVIDER_DEFINITIONS.length})`,
                  icon: Database,
                },
                {
                  id: 'backup',
                  label: isEn ? 'Backup & Account' : 'Sao lưu & Tài khoản',
                  icon: Archive,
                },
                { id: 'pwa', label: t.settings.tabPwa, icon: HardDrive },
                { id: 'notifications', label: t.settings.tabNotif, icon: BellRing },
              ] as const
            ).map((tabItem) => {
              const Icon = tabItem.icon;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => handleSelectTab(tabItem.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-normal transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === tabItem.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tabItem.label}</span>
                </button>
              );
            })}
          </div>
        }
      />

      {statusBanner && (
        <div className="glass-surface flex items-center justify-between gap-3 rounded-lg px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {statusBanner}
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            {t.common.close}
          </button>
        </div>
      )}

      {/* TAB 1: MULTI AI PROVIDERS */}
      {activeTab === 'ai' && (
        <AiProvidersView
          embedded
          aiProviders={aiProviders}
          onDataChanged={onDataChanged}
          onTestAiProvider={onTestAiProvider}
        />
      )}

      {/* TAB 2: FULL TM-HUB STORAGE & MEDIA INTEGRATIONS (LOCAL-FIRST + BYOK) */}
      {activeTab === 'storage' && (
        <StorageIntegrationsView
          isOnline={isOnline}
          storageProviders={storageProviders}
          usedMb={usedMb}
          quotaGb={quotaGb}
          onTestStorageProvider={onTestStorageProvider}
          onDataChanged={onDataChanged}
          onStatusMessage={setStatusBanner}
        />
      )}

      {/* TAB 3: BACKUP & GOOGLE / MONGODB ACCOUNT */}
      {activeTab === 'backup' && (
        <BackupAccountView
          isOnline={isOnline}
          onDataChanged={async () => {
            await onDataChanged();
            await refreshDiagnostics();
          }}
          onStatusMessage={setStatusBanner}
        />
      )}

      {/* TAB 3: PWA & CACHE */}
      {activeTab === 'pwa' && (
        <div className="glass-surface rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80 pb-4">
            <div className="flex items-center gap-2.5">
              <HardDrive className="h-5 w-5 text-blue-600" />
              <div>
                <h2 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.pwaTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.pwaSub}</p>
              </div>
            </div>
            <PWAInstallButton />
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t.settings.networkStatus}</p>
              <p className="mt-1 font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                {isOnline ? (
                  <>
                    <Wifi className="h-3.5 w-3.5 text-emerald-600" /> {t.common.online}
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5 text-amber-600" /> {t.common.offline}
                  </>
                )}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t.settings.swLabel}</p>
              <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                {swActive ? t.settings.swActive : t.settings.swInit}
              </p>
              <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                {t.settings.cacheStorageDetail
                  .replace('{caches}', String(cacheCount))
                  .replace('{entries}', String(swCacheEntries))}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">
                {t.settings.indexedDbCacheLabel}
              </p>
              <p className="mt-1 font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                {usedMb} MB / {quotaGb} GB
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t.dashboard.statCache}</p>
              <p className="mt-1 font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                {memStats.hitRate}% ({memStats.hits} {t.settings.cacheHitsUnit})
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-slate-100/80 dark:bg-slate-800/70 px-3.5 py-2.5 text-[11px] font-mono-tabular text-slate-600 dark:text-slate-300">
            {t.settings.indexedDbBreakdown
              .replace('{docs}', String(idbCounts.docs))
              .replace('{files}', String(idbCounts.files))
              .replace('{jobs}', String(idbCounts.jobs))
              .replace('{notifs}', String(idbCounts.notifications))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
            <button
              type="button"
              onClick={handleClearStaticCaches}
              className="btn-glass h-8 px-3"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t.settings.refreshStaticCache}</span>
            </button>
            <button
              type="button"
              onClick={() => setClearIdbModalOpen(true)}
              className="btn-glass h-8 px-3 text-amber-700 dark:text-amber-300"
            >
              <Database className="h-3.5 w-3.5" />
              <span>{t.settings.clearIndexedDbBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setWipeModalOpen(true)}
              className="btn-glass-danger h-8 px-3"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t.settings.wipeLocalData}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: PUSH NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <div className="glass-surface rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80 pb-4">
            <div className="flex items-center gap-2.5">
              <BellRing className="h-5 w-5 text-blue-600" />
              <div>
                <h2 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.notifTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.notifSub}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleTestPush}
              className="btn-glass-primary h-8 px-3"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{t.settings.sendTestNotif}</span>
            </button>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-slate-100/80 dark:bg-slate-800/75 p-3.5 text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              {t.settings.browserPerm}:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {perm === 'granted'
                  ? t.settings.permGranted
                  : perm === 'denied'
                  ? t.settings.permDenied
                  : perm === 'unsupported'
                  ? t.settings.permUnsupported
                  : t.settings.permDefault}
              </strong>
            </span>
            {perm === 'default' && (
              <button
                type="button"
                onClick={async () => setPerm(await requestBrowserNotificationPermission())}
                className="btn-glass-primary h-8 px-3"
              >
                {t.settings.grantNow}
              </button>
            )}
          </div>

          <div className="space-y-3 text-xs">
            {(
              [
                { key: 'enabled', label: t.settings.notifOptEnabled },
                { key: 'onJobComplete', label: t.settings.notifOptJob },
                { key: 'onStyleIssues', label: t.settings.notifOptStyle },
                { key: 'onOfflineChange', label: t.settings.notifOptOffline },
              ] as const
            ).map((opt) => (
              <label
                key={opt.key}
                className="flex items-center justify-between gap-3 cursor-pointer py-1"
              >
                <span className="text-slate-700 dark:text-slate-300">{opt.label}</span>
                <input
                  type="checkbox"
                  checked={notifSettings[opt.key]}
                  onChange={(e) => handleUpdateNotifSetting({ [opt.key]: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
              </label>
            ))}

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200/80 dark:border-slate-800/80">
              <span className="text-slate-700 dark:text-slate-300">
                {t.settings.notifReminder}
              </span>
              <AppSelect
                value={notifSettings.autoReminderMinutes}
                onChange={(e) =>
                  handleUpdateNotifSetting({ autoReminderMinutes: Number(e.target.value) })
                }
                className="w-auto min-w-[140px]"
              >
                <option value={0}>{t.settings.reminderOff}</option>
                <option value={15}>{t.settings.reminder15}</option>
                <option value={30}>{t.settings.reminder30}</option>
                <option value={60}>{t.settings.reminder60}</option>
              </AppSelect>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CLEAR INDEXEDDB ONLY */}
      <ConfirmModal
        open={clearIdbModalOpen}
        onClose={() => setClearIdbModalOpen(false)}
        variant="danger"
        title={t.quickSettings.clearIdbModalTitle}
        subtitle={t.quickSettings.clearIdbModalSub}
        description={t.quickSettings.clearIdbModalBody}
        confirmLabel={t.quickSettings.clearIdbConfirmBtn}
        onConfirm={handleConfirmClearIndexedDb}
      />

      {/* MODAL: WIPE ALL LOCAL DATA (CACHE + INDEXEDDB) */}
      <ConfirmModal
        open={wipeModalOpen}
        onClose={() => setWipeModalOpen(false)}
        variant="warning"
        title={t.quickSettings.resetModalTitle}
        subtitle={t.quickSettings.resetModalSub}
        description={t.quickSettings.resetModalBody}
        confirmLabel={t.quickSettings.resetConfirmBtn}
        onConfirm={async () => {
          await wipeAllLocalData();
          await onDataChanged();
          setWipeModalOpen(false);
          setStatusBanner(t.quickSettings.fullResetMsg);
          await refreshDiagnostics();
        }}
      />
    </BasePage>
  );
}
