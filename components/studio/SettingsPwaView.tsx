'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  HardDrive,
  RefreshCw,
  Trash2,
  Cpu,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Send,
  Wifi,
  WifiOff,
  Plus,
  Search,
  Star,
  Pencil,
  Power,
  Activity,
  Database,
  ShieldCheck,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import {
  AI_PROVIDER_DEFINITIONS,
  STORAGE_PROVIDER_DEFINITIONS,
  getAiDefinition,
  getStorageDefinition,
  isLoopbackUrl,
  type StorageDriverType,
  type UserAiProvider,
  type UserStorageProvider,
} from '@/shared/providers/catalog';
import {
  deleteSessionSecret,
  hasSessionSecret,
  setSessionSecret,
} from '@/lib/providers/session-vault';
import {
  deleteAiProvider,
  deleteStorageProvider,
  getMemoryCacheMetrics,
  getStorageQuotaEstimate,
  invalidateMemoryCache,
  saveAiProvider,
  saveStorageProvider,
  setDefaultAiProvider,
  setDefaultStorageProvider,
  wipeAllLocalData,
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
import type { ProviderDisplayMode } from '@/components/studio/QuickSettingsSlideover';
import { ProviderBadge, getHealthMeta } from '@/components/providers/ProviderBadge';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { DropdownActions, Modal, Slideover } from '@/components/ui/Overlays';

type SettingsTab = 'ai' | 'storage' | 'pwa' | 'notifications';

interface SettingsPwaViewProps {
  isOnline: boolean;
  aiProviders: UserAiProvider[];
  storageProviders: UserStorageProvider[];
  selectedProviderId: string;
  selectedModel: string;
  badgeMode: ProviderDisplayMode;
  onChangeBadgeMode: (mode: ProviderDisplayMode) => void;
  initialSubTab?: SettingsTab;
  onSelectModel: (providerId: string, model: string) => void;
  onTestAiProvider: (provider: UserAiProvider) => Promise<void>;
  onTestStorageProvider: (storage: UserStorageProvider) => Promise<void>;
  onDataChanged: () => Promise<void>;
}

interface AiFormState {
  id: string | null;
  definitionKey: string;
  name: string;
  baseUrl: string;
  modelsCsv: string;
  selectedModel: string;
  sessionSecret: string;
  isActive: boolean;
  isDefault: boolean;
}

interface StorageFormState {
  id: string | null;
  driver: StorageDriverType;
  name: string;
  bucket: string;
  endpoint: string;
  region: string;
  publicUrl: string;
  maxQuotaMb: number;
  sessionSecret: string;
  isActive: boolean;
  isDefault: boolean;
}

export function SettingsPwaView({
  isOnline,
  aiProviders,
  storageProviders,
  selectedProviderId,
  selectedModel,
  badgeMode,
  onChangeBadgeMode,
  initialSubTab,
  onSelectModel,
  onTestAiProvider,
  onTestStorageProvider,
  onDataChanged,
}: SettingsPwaViewProps) {
  const { t, locale } = useI18n();
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialSubTab || 'ai');

  const [aiQuery, setAiQuery] = useState('');
  const [storageQuery, setStorageQuery] = useState('');
  const [testingAllAi, setTestingAllAi] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiForm, setAiForm] = useState<AiFormState>(() => {
    const def = getAiDefinition('openai');
    return {
      id: null,
      definitionKey: def.key,
      name: def.name,
      baseUrl: def.baseUrlDefault,
      modelsCsv: def.sampleModels.join(', '),
      selectedModel: def.sampleModels[0] || '',
      sessionSecret: '',
      isActive: true,
      isDefault: false,
    };
  });
  const [aiCatalogSearch, setAiCatalogSearch] = useState('');

  const [storageDrawerOpen, setStorageDrawerOpen] = useState(false);
  const [storageForm, setStorageForm] = useState<StorageFormState>({
    id: null,
    driver: 'cloudflare_r2',
    name: 'Cloudflare R2',
    bucket: 'tm-documents',
    endpoint: '',
    region: 'auto',
    publicUrl: '',
    maxQuotaMb: 5120,
    sessionSecret: '',
    isActive: true,
    isDefault: false,
  });

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'ai' | 'storage';
    id: string;
    name: string;
  } | null>(null);

  const [swActive, setSwActive] = useState(false);
  const [swCacheEntries, setSwCacheEntries] = useState(0);
  const [quota, setQuota] = useState({ usedBytes: 0, quotaBytes: 0 });
  const [memStats, setMemStats] = useState(getMemoryCacheMetrics());
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>('default');
  const [notifSettings, setNotifSettings] = useState<NotificationSettings>(
    DEFAULT_NOTIFICATION_SETTINGS
  );
  const [wipeModalOpen, setWipeModalOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const refreshDiagnostics = async () => {
    const [est, notif] = await Promise.all([
      getStorageQuotaEstimate(),
      getNotificationSettings(),
    ]);
    setMemStats(getMemoryCacheMetrics());
    setQuota(est);
    setPerm(getBrowserNotificationPermission());
    setNotifSettings(notif);

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      setSwActive(Boolean(reg?.active));
      if (navigator.serviceWorker.controller) {
        const ch = new MessageChannel();
        ch.port1.onmessage = (ev) => {
          if (ev.data && typeof ev.data.entries === 'number') {
            setSwCacheEntries(ev.data.entries);
          }
        };
        navigator.serviceWorker.controller.postMessage({ type: 'GET_CACHE_STATS' }, [ch.port2]);
      }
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

  const filteredAiProviders = useMemo(() => {
    const q = aiQuery.trim().toLowerCase();
    if (!q) return aiProviders;
    return aiProviders.filter((p) => {
      const def = getAiDefinition(p.definitionKey);
      return (
        p.name.toLowerCase().includes(q) ||
        def.name.toLowerCase().includes(q) ||
        p.baseUrl.toLowerCase().includes(q) ||
        p.models.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [aiProviders, aiQuery]);

  const filteredStorageProviders = useMemo(() => {
    const q = storageQuery.trim().toLowerCase();
    if (!q) return storageProviders;
    return storageProviders.filter((s) => {
      const def = getStorageDefinition(s.driver);
      return (
        s.name.toLowerCase().includes(q) ||
        def.name.toLowerCase().includes(q) ||
        s.bucket.toLowerCase().includes(q) ||
        s.endpoint.toLowerCase().includes(q)
      );
    });
  }, [storageProviders, storageQuery]);

  const filteredCatalogDefs = useMemo(() => {
    const q = aiCatalogSearch.trim().toLowerCase();
    if (!q) return AI_PROVIDER_DEFINITIONS;
    return AI_PROVIDER_DEFINITIONS.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.shortLabel.toLowerCase().includes(q) ||
        d.key.toLowerCase().includes(q)
    );
  }, [aiCatalogSearch]);

  const openAddAiDrawer = (presetKey = 'openai') => {
    const def = getAiDefinition(presetKey);
    setAiCatalogSearch('');
    setAiForm({
      id: null,
      definitionKey: def.key,
      name: def.name,
      baseUrl: def.key === 'google_ai' ? '/api/v1/ai/tasks' : def.baseUrlDefault,
      modelsCsv: def.sampleModels.join(', '),
      selectedModel: def.sampleModels[0] || '',
      sessionSecret: '',
      isActive: true,
      isDefault: false,
    });
    setAiDrawerOpen(true);
  };

  const openEditAiDrawer = (provider: UserAiProvider) => {
    setAiCatalogSearch('');
    setAiForm({
      id: provider.id,
      definitionKey: provider.definitionKey,
      name: provider.name,
      baseUrl: provider.baseUrl,
      modelsCsv: provider.models.join(', '),
      selectedModel: provider.selectedModel,
      sessionSecret: '',
      isActive: provider.isActive,
      isDefault: provider.isDefault,
    });
    setAiDrawerOpen(true);
  };

  const handleSelectAiDef = (key: string) => {
    const def = getAiDefinition(key);
    setAiForm((prev) => ({
      ...prev,
      definitionKey: def.key,
      name: prev.id ? prev.name : def.name,
      baseUrl: def.key === 'google_ai' ? '/api/v1/ai/tasks' : def.baseUrlDefault,
      modelsCsv: def.sampleModels.join(', '),
      selectedModel: def.sampleModels[0] || '',
    }));
  };

  const handleSaveAiForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const def = getAiDefinition(aiForm.definitionKey);
    const id = aiForm.id || `ai-${def.key}-${crypto.randomUUID().slice(0, 8)}`;
    const models = aiForm.modelsCsv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const finalModels = models.length > 0 ? models : def.sampleModels;
    const selected = finalModels.includes(aiForm.selectedModel)
      ? aiForm.selectedModel
      : finalModels[0];

    if (def.adapterType !== 'google_gemini_server' && aiForm.sessionSecret.trim()) {
      setSessionSecret(id, aiForm.sessionSecret.trim());
    }

    const existing = aiProviders.find((p) => p.id === id);
    const now = new Date().toISOString();
    const baseUrl =
      def.adapterType === 'google_gemini_server'
        ? '/api/v1/ai/tasks'
        : aiForm.baseUrl.trim() || def.baseUrlDefault;

    const record: UserAiProvider = {
      id,
      definitionKey: def.key,
      name: aiForm.name.trim() || def.name,
      adapterType: def.adapterType,
      baseUrl,
      mode: def.isLocalOnly || isLoopbackUrl(baseUrl) ? 'browser_local' : 'server',
      isActive: aiForm.isActive,
      isDefault: aiForm.isDefault,
      hasKeyConfigured:
        def.adapterType === 'google_gemini_server'
          ? true
          : !def.requiresKey || hasSessionSecret(id) || Boolean(aiForm.sessionSecret.trim()),
      models: finalModels,
      selectedModel: selected,
      capabilities: def.capabilitiesSupported,
      health: existing?.health || { status: 'idle' },
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    await saveAiProvider(record);
    await onDataChanged();
    setAiDrawerOpen(false);
    setStatusBanner(
      locale === 'en'
        ? `Saved AI provider "${record.name}".`
        : `Đã lưu nhà cung cấp AI "${record.name}".`
    );
  };

  const openAddStorageDrawer = (driver: StorageDriverType = 'cloudflare_r2') => {
    const def = getStorageDefinition(driver);
    setStorageForm({
      id: null,
      driver,
      name: def.name,
      bucket: driver === 'local_idb' ? 'tm-document-db' : 'tm-documents',
      endpoint: def.isLocal ? def.defaultEndpointHint : '',
      region: driver === 'cloudflare_r2' ? 'auto' : 'ap-southeast-1',
      publicUrl: '',
      maxQuotaMb: driver === 'local_idb' ? 512 : 5120,
      sessionSecret: '',
      isActive: true,
      isDefault: false,
    });
    setStorageDrawerOpen(true);
  };

  const openEditStorageDrawer = (storage: UserStorageProvider) => {
    setStorageForm({
      id: storage.id,
      driver: storage.driver,
      name: storage.name,
      bucket: storage.bucket,
      endpoint: storage.endpoint,
      region: storage.region,
      publicUrl: storage.publicUrl,
      maxQuotaMb: storage.maxQuotaMb,
      sessionSecret: '',
      isActive: storage.isActive,
      isDefault: storage.isDefault,
    });
    setStorageDrawerOpen(true);
  };

  const handleSaveStorageForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const def = getStorageDefinition(storageForm.driver);
    const id = storageForm.id || `storage-${storageForm.driver}-${crypto.randomUUID().slice(0, 8)}`;
    if (!def.isLocal && storageForm.sessionSecret.trim()) {
      setSessionSecret(id, storageForm.sessionSecret.trim());
    }
    const existing = storageProviders.find((s) => s.id === id);
    const now = new Date().toISOString();

    const record: UserStorageProvider = {
      id,
      driver: storageForm.driver,
      name: storageForm.name.trim() || def.name,
      bucket: storageForm.bucket.trim() || 'tm-documents',
      endpoint: def.isLocal ? 'local://tm-document-db' : storageForm.endpoint.trim(),
      region: storageForm.region.trim() || 'auto',
      publicUrl: storageForm.publicUrl.trim(),
      maxQuotaMb: Math.max(64, Number(storageForm.maxQuotaMb) || 1024),
      isActive: storageForm.isActive,
      isDefault: storageForm.isDefault,
      hasCredentials:
        def.isLocal || hasSessionSecret(id) || Boolean(storageForm.sessionSecret.trim()),
      health: existing?.health || { status: 'idle' },
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    await saveStorageProvider(record);
    await onDataChanged();
    setStorageDrawerOpen(false);
    setStatusBanner(
      locale === 'en'
        ? `Saved Storage provider "${record.name}".`
        : `Đã lưu nhà cung cấp Storage "${record.name}".`
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    deleteSessionSecret(deleteTarget.id);
    if (deleteTarget.kind === 'ai') {
      await deleteAiProvider(deleteTarget.id);
    } else {
      await deleteStorageProvider(deleteTarget.id);
    }
    await onDataChanged();
    setStatusBanner(
      locale === 'en'
        ? `Deleted "${deleteTarget.name}".`
        : `Đã xóa "${deleteTarget.name}".`
    );
    setDeleteTarget(null);
  };

  const handleRunSingleAiTest = async (p: UserAiProvider) => {
    setTestingId(p.id);
    try {
      await onTestAiProvider(p);
    } finally {
      setTestingId(null);
    }
  };

  const handleRunAllAiTests = async () => {
    setTestingAllAi(true);
    try {
      for (const p of aiProviders.filter((x) => x.isActive)) {
        await onTestAiProvider(p);
      }
      setStatusBanner(
        locale === 'en'
          ? 'Completed connection & quota checks for all active AI providers.'
          : 'Đã hoàn tất kiểm tra kết nối & hạn mức quota cho toàn bộ nhà cung cấp AI.'
      );
    } finally {
      setTestingAllAi(false);
    }
  };

  const handleRunSingleStorageTest = async (s: UserStorageProvider) => {
    setTestingId(s.id);
    try {
      await onTestStorageProvider(s);
    } finally {
      setTestingId(null);
    }
  };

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
      title: locale === 'en' ? 'Test alert from tm-document' : 'Thông báo thử nghiệm từ tm-document',
      body:
        locale === 'en'
          ? 'Automated push notifications and synchronized icons are working normally.'
          : 'Hệ thống thông báo đẩy tự động và biểu tượng đồng bộ đang hoạt động ổn định.',
      category: 'system',
      forcePush: true,
    });
  };

  const handleClearStaticCaches = async () => {
    invalidateMemoryCache();
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      const ch = new MessageChannel();
      await new Promise<void>((resolve) => {
        ch.port1.onmessage = () => resolve();
        navigator.serviceWorker.controller!.postMessage({ type: 'CLEAR_CACHES' }, [ch.port2]);
        window.setTimeout(resolve, 1200);
      });
    }
    setStatusBanner(t.quickSettings.cacheRefreshedMsg);
    await refreshDiagnostics();
  };

  const healthyAiCount = aiProviders.filter((p) => p.health.status === 'healthy').length;
  const quotaIssueCount = aiProviders.filter((p) => p.health.status === 'quota_exceeded').length;
  const totalModelsCount = aiProviders.reduce((acc, p) => acc + p.models.length, 0);

  const usedMb = (quota.usedBytes / (1024 * 1024)).toFixed(2);
  const quotaGb = quota.quotaBytes > 0 ? (quota.quotaBytes / (1024 * 1024 * 1024)).toFixed(1) : '—';

  const currentAiDef = getAiDefinition(aiForm.definitionKey);
  const currentStorageDef = getStorageDefinition(storageForm.driver);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.settings.title}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t.settings.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 dark:bg-slate-800/80 p-1">
          {(
            [
              { id: 'ai', label: `${t.settings.tabAi} (${aiProviders.length})`, icon: Cpu },
              {
                id: 'storage',
                label: `${t.settings.tabStorage} (${storageProviders.length})`,
                icon: Database,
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
                onClick={() => setActiveTab(tabItem.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
      </div>

      {statusBanner && (
        <div className="glass-surface flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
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
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="glass-surface rounded-2xl p-5 lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.settings.selectorTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.settings.selectorSub}
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-0.5 text-[11px]">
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
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <ModelSelector
                providers={aiProviders}
                selectedProviderId={selectedProviderId}
                selectedModel={selectedModel}
                onSelect={onSelectModel}
                onTestProvider={handleRunSingleAiTest}
                displayMode={badgeMode}
              />
            </div>

            <div className="glass-surface rounded-2xl p-5 lg:col-span-5 grid grid-cols-2 gap-4 content-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.settings.configuredProviders}
                </p>
                <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                  {aiProviders.length}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {t.settings.from21Defs}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.settings.totalModels}
                </p>
                <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                  {totalModelsCount}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {healthyAiCount} {t.settings.healthyCount}
                </p>
              </div>
              <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800/80 pt-3">
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  {quotaIssueCount > 0 ? (
                    <span className="text-amber-600 dark:text-amber-400 font-medium">
                      {quotaIssueCount} {t.settings.quotaIssues}
                    </span>
                  ) : (
                    t.settings.noQuotaIssues
                  )}
                </span>
                <button
                  type="button"
                  disabled={testingAllAi}
                  onClick={handleRunAllAiTests}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <Activity className={`h-3.5 w-3.5 ${testingAllAi ? 'animate-spin' : ''}`} />
                  <span>{testingAllAi ? t.settings.testing : t.settings.testAll}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={aiQuery}
                onChange={(e) => setAiQuery(e.target.value)}
                placeholder={t.settings.searchAiPlaceholder}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 py-2.5 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => openAddAiDrawer('openai')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>{t.settings.addAiBtn}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredAiProviders.map((provider) => {
              const def = getAiDefinition(provider.definitionKey);
              const health = getHealthMeta(provider.health.status, locale);
              const isTesting = testingId === provider.id;
              const sessionKeyLoaded =
                provider.adapterType === 'google_gemini_server' ||
                !def.requiresKey ||
                hasSessionSecret(provider.id);

              return (
                <div
                  key={provider.id}
                  className={`glass-surface rounded-2xl p-5 flex flex-col justify-between gap-4 transition-opacity ${
                    provider.isActive ? '' : 'opacity-60'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <ProviderBadge
                          kind="ai"
                          providerKey={provider.definitionKey}
                          display="icon"
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {provider.name}
                            </h3>
                            {provider.isDefault && (
                              <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                                · {t.common.defaultBadge}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono-tabular">
                            {provider.baseUrl}
                          </p>
                        </div>
                      </div>

                      <DropdownActions
                        label={`${t.common.actions} ${provider.name}`}
                        items={[
                          {
                            id: 'test',
                            label: t.settings.testQuotaAction,
                            icon: RefreshCw,
                            disabled: isTesting,
                            onClick: () => handleRunSingleAiTest(provider),
                          },
                          {
                            id: 'default',
                            label: t.common.setDefault,
                            icon: Star,
                            disabled: provider.isDefault,
                            onClick: async () => {
                              await setDefaultAiProvider(provider.id);
                              await onDataChanged();
                            },
                          },
                          {
                            id: 'edit',
                            label: t.settings.editConfigAction,
                            icon: Pencil,
                            onClick: () => openEditAiDrawer(provider),
                          },
                          {
                            id: 'toggle',
                            label: provider.isActive
                              ? t.settings.disableProvider
                              : t.settings.enableProvider,
                            icon: Power,
                            onClick: async () => {
                              await saveAiProvider({ ...provider, isActive: !provider.isActive });
                              await onDataChanged();
                            },
                          },
                          {
                            id: 'delete',
                            label: t.settings.deleteProvider,
                            icon: Trash2,
                            danger: true,
                            disabled: aiProviders.length <= 1,
                            onClick: () =>
                              setDeleteTarget({ kind: 'ai', id: provider.id, name: provider.name }),
                          },
                        ]}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <span className="font-mono-tabular text-slate-800 dark:text-slate-200">
                        {provider.selectedModel}
                      </span>
                      <span>·</span>
                      <span>{provider.models.length} models</span>
                      <span>·</span>
                      <span>
                        {provider.mode === 'browser_local'
                          ? t.settings.browserDirect
                          : t.settings.viaServer}
                      </span>
                      <span>·</span>
                      <span>
                        {provider.adapterType === 'google_gemini_server'
                          ? t.settings.serverKeySafe
                          : !def.requiresKey
                          ? t.settings.noKeyRequired
                          : sessionKeyLoaded
                          ? t.settings.sessionKeyLoaded
                          : t.settings.sessionKeyMissing}
                      </span>
                    </div>

                    <div className="flex items-start gap-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 px-3 py-2.5 text-xs">
                      {isTesting ? (
                        <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0 mt-0.5" />
                      ) : provider.health.status === 'healthy' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : provider.health.status === 'quota_exceeded' ? (
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      ) : provider.health.status === 'auth_error' ||
                        provider.health.status === 'error' ? (
                        <XCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                      ) : (
                        <Activity className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className={`font-medium ${health.textClass}`}>
                          {health.label}
                          {provider.health.latencyMs ? ` · ${provider.health.latencyMs} ms` : ''}
                          {provider.health.quotaRemaining
                            ? ` · ${t.modelSelector.remaining}: ${provider.health.quotaRemaining}`
                            : ''}
                        </p>
                        {provider.health.message && (
                          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {provider.health.message}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800/80 pt-3">
                    <button
                      type="button"
                      onClick={() => openEditAiDrawer(provider)}
                      className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      {t.settings.configModelsBtn}
                    </button>
                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={() => handleRunSingleAiTest(provider)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                      <span>{t.settings.testBtn}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: MULTI STORAGE PROVIDERS */}
      {activeTab === 'storage' && (
        <div className="space-y-5">
          <div className="glass-surface rounded-2xl p-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.settings.storageConfigured}
              </p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                {storageProviders.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.settings.storageDefault}
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {storageProviders.find((s) => s.isDefault)?.name || 'IndexedDB'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.localUsed}</p>
              <p className="mt-1 text-lg font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
                {usedMb} MB
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.settings.supportedDrivers}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                IndexedDB · R2 · Supabase · S3 · MinIO
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={storageQuery}
                onChange={(e) => setStorageQuery(e.target.value)}
                placeholder={t.settings.searchStoragePlaceholder}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 py-2.5 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => openAddStorageDrawer('cloudflare_r2')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>{t.settings.addStorageBtn}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredStorageProviders.map((storage) => {
              const def = getStorageDefinition(storage.driver);
              const health = getHealthMeta(storage.health.status, locale);
              const isTesting = testingId === storage.id;

              return (
                <div
                  key={storage.id}
                  className={`glass-surface rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                    storage.isActive ? '' : 'opacity-60'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <ProviderBadge
                          kind="storage"
                          providerKey={storage.driver}
                          display="icon"
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {storage.name}
                            </h3>
                            {storage.isDefault && (
                              <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                                · {t.common.defaultBadge}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                            {def.shortLabel} · bucket: {storage.bucket}
                          </p>
                        </div>
                      </div>

                      <DropdownActions
                        label={`${t.common.actions} ${storage.name}`}
                        items={[
                          {
                            id: 'test',
                            label: t.settings.testStorageAction,
                            icon: RefreshCw,
                            disabled: isTesting,
                            onClick: () => handleRunSingleStorageTest(storage),
                          },
                          {
                            id: 'default',
                            label: t.settings.setDefaultStorage,
                            icon: Star,
                            disabled: storage.isDefault,
                            onClick: async () => {
                              await setDefaultStorageProvider(storage.id);
                              await onDataChanged();
                            },
                          },
                          {
                            id: 'edit',
                            label: t.settings.editConfigAction,
                            icon: Pencil,
                            onClick: () => openEditStorageDrawer(storage),
                          },
                          {
                            id: 'toggle',
                            label: storage.isActive
                              ? t.settings.disableStorage
                              : t.settings.enableProvider,
                            icon: Power,
                            onClick: async () => {
                              await saveStorageProvider({
                                ...storage,
                                isActive: !storage.isActive,
                              });
                              await onDataChanged();
                            },
                          },
                          {
                            id: 'delete',
                            label: t.settings.deleteStorage,
                            icon: Trash2,
                            danger: true,
                            disabled: storageProviders.length <= 1,
                            onClick: () =>
                              setDeleteTarget({
                                kind: 'storage',
                                id: storage.id,
                                name: storage.name,
                              }),
                          },
                        ]}
                      />
                    </div>

                    <p className="text-xs font-mono-tabular text-slate-600 dark:text-slate-400 truncate">
                      {storage.endpoint || def.defaultEndpointHint} · {t.settings.quotaLimit}{' '}
                      {storage.maxQuotaMb} MB
                    </p>

                    <div className="flex items-start gap-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 px-3 py-2.5 text-xs">
                      {isTesting ? (
                        <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0 mt-0.5" />
                      ) : storage.health.status === 'healthy' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : storage.health.status === 'quota_exceeded' ? (
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      ) : storage.health.status === 'error' ||
                        storage.health.status === 'auth_error' ? (
                        <XCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                      ) : (
                        <Activity className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className={`font-medium ${health.textClass}`}>
                          {health.label}
                          {storage.health.latencyMs ? ` · ${storage.health.latencyMs} ms` : ''}
                        </p>
                        {storage.health.message && (
                          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {storage.health.message}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800/80 pt-3">
                    <button
                      type="button"
                      onClick={() => openEditStorageDrawer(storage)}
                      className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      {t.settings.detailsBucket}
                    </button>
                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={() => handleRunSingleStorageTest(storage)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                      <span>{t.settings.testBtn}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: PWA & CACHE */}
      {activeTab === 'pwa' && (
        <div className="glass-surface rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80 pb-4">
            <div className="flex items-center gap-2.5">
              <HardDrive className="h-5 w-5 text-blue-600" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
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
              <p className="mt-1 font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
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
              <p className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                {swActive
                  ? `${t.settings.swActive} (${swCacheEntries} ${t.settings.swItems})`
                  : t.settings.swInit}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">IndexedDB / Cache</p>
              <p className="mt-1 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                {usedMb} MB / {quotaGb} GB
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t.dashboard.statCache}</p>
              <p className="mt-1 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                {memStats.hitRate}% ({memStats.hits} hit)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
            <button
              type="button"
              onClick={handleClearStaticCaches}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t.settings.refreshStaticCache}</span>
            </button>
            <button
              type="button"
              onClick={() => setWipeModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900/70 px-3.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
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
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.settings.notifTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.notifSub}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleTestPush}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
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
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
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
              <label key={opt.key} className="flex items-center justify-between gap-3 cursor-pointer py-1">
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
              <span className="text-slate-700 dark:text-slate-300">{t.settings.notifReminder}</span>
              <select
                value={notifSettings.autoReminderMinutes}
                onChange={(e) =>
                  handleUpdateNotifSetting({ autoReminderMinutes: Number(e.target.value) })
                }
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value={0}>{t.settings.reminderOff}</option>
                <option value={15}>{t.settings.reminder15}</option>
                <option value={30}>{t.settings.reminder30}</option>
                <option value={60}>{t.settings.reminder60}</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* SLIDEOVER: ADD / EDIT AI PROVIDER */}
      <Slideover
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        title={aiForm.id ? t.settings.drawerEditAi : t.settings.drawerAddAi}
        subtitle={t.settings.drawerAiSub}
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setAiDrawerOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="ai-provider-form"
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {aiForm.id ? t.settings.saveChanges : t.settings.addProviderSubmit}
            </button>
          </div>
        }
      >
        <form id="ai-provider-form" onSubmit={handleSaveAiForm} className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.settings.templateLabel} ({AI_PROVIDER_DEFINITIONS.length} {t.settings.definitions})
              </label>
              {currentAiDef.docsUrl && (
                <a
                  href={currentAiDef.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <span>{t.settings.apiDocs}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <input
              type="search"
              value={aiCatalogSearch}
              onChange={(e) => setAiCatalogSearch(e.target.value)}
              placeholder={t.settings.filterDefsPlaceholder}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-1">
              {filteredCatalogDefs.map((d) => {
                const selected = aiForm.definitionKey === d.key;
                return (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => handleSelectAiDef(d.key)}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                      selected
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                        : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <ProviderBadge kind="ai" providerKey={d.key} display="icon" size="sm" />
                    <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                      {d.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.settings.displayName}
              </label>
              <input
                type="text"
                required
                value={aiForm.name}
                onChange={(e) => setAiForm({ ...aiForm, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            {currentAiDef.adapterType !== 'google_gemini_server' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.settings.endpointUrl}
                </label>
                <input
                  type="url"
                  required
                  value={aiForm.baseUrl}
                  onChange={(e) => setAiForm({ ...aiForm, baseUrl: e.target.value })}
                  placeholder={currentAiDef.baseUrlDefault}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {currentAiDef.isLocalOnly || isLoopbackUrl(aiForm.baseUrl)
                    ? t.settings.localEndpointHint
                    : t.settings.httpsEndpointHint}
                </p>
              </div>
            ) : (
              <div className="flex items-start gap-2.5 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 p-3 text-xs text-blue-900 dark:text-blue-200">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                <span>{t.settings.geminiServerNote}</span>
              </div>
            )}

            {currentAiDef.adapterType !== 'google_gemini_server' && currentAiDef.requiresKey && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.settings.sessionTokenLabel}
                </label>
                <input
                  type="password"
                  autoComplete="off"
                  value={aiForm.sessionSecret}
                  onChange={(e) => setAiForm({ ...aiForm, sessionSecret: e.target.value })}
                  placeholder={
                    aiForm.id && hasSessionSecret(aiForm.id)
                      ? t.settings.sessionTokenLoadedPh
                      : t.settings.sessionTokenEmptyPh
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {t.settings.sessionTokenHint}
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.settings.modelsListLabel}
              </label>
              <textarea
                rows={2}
                value={aiForm.modelsCsv}
                onChange={(e) => setAiForm({ ...aiForm, modelsCsv: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-6 pt-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiForm.isActive}
                  onChange={(e) => setAiForm({ ...aiForm, isActive: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-slate-700 dark:text-slate-300">{t.common.active}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiForm.isDefault}
                  onChange={(e) => setAiForm({ ...aiForm, isDefault: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-slate-700 dark:text-slate-300">{t.common.setDefault}</span>
              </label>
            </div>
          </div>
        </form>
      </Slideover>

      {/* SLIDEOVER: ADD / EDIT STORAGE PROVIDER */}
      <Slideover
        open={storageDrawerOpen}
        onClose={() => setStorageDrawerOpen(false)}
        title={storageForm.id ? t.settings.drawerEditStorage : t.settings.drawerAddStorage}
        subtitle={t.settings.drawerStorageSub}
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setStorageDrawerOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="storage-provider-form"
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {storageForm.id ? t.settings.saveChanges : t.settings.addStorageSubmit}
            </button>
          </div>
        }
      >
        <form id="storage-provider-form" onSubmit={handleSaveStorageForm} className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.settings.storageDriverLabel}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {STORAGE_PROVIDER_DEFINITIONS.map((d) => {
                const selected = storageForm.driver === d.driver;
                return (
                  <button
                    key={d.driver}
                    type="button"
                    onClick={() =>
                      setStorageForm((prev) => ({
                        ...prev,
                        driver: d.driver,
                        name: prev.id ? prev.name : d.name,
                        endpoint: d.isLocal ? d.defaultEndpointHint : prev.endpoint,
                      }))
                    }
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      selected
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                        : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <ProviderBadge kind="storage" providerKey={d.driver} display="icon" size="sm" />
                    <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                      {d.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {currentStorageDef.description}
            </p>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t.settings.storageNameLabel}
              </label>
              <input
                type="text"
                required
                value={storageForm.name}
                onChange={(e) => setStorageForm({ ...storageForm, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.settings.bucketLabel}
                </label>
                <input
                  type="text"
                  required
                  value={storageForm.bucket}
                  onChange={(e) => setStorageForm({ ...storageForm, bucket: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.settings.quotaWarnLabel}
                </label>
                <input
                  type="number"
                  min={64}
                  value={storageForm.maxQuotaMb}
                  onChange={(e) =>
                    setStorageForm({ ...storageForm, maxQuotaMb: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {!currentStorageDef.isLocal && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t.settings.endpointHttpsLabel}
                  </label>
                  <input
                    type="url"
                    required
                    value={storageForm.endpoint}
                    onChange={(e) => setStorageForm({ ...storageForm, endpoint: e.target.value })}
                    placeholder={currentStorageDef.defaultEndpointHint}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t.settings.regionLabel}
                    </label>
                    <input
                      type="text"
                      value={storageForm.region}
                      onChange={(e) => setStorageForm({ ...storageForm, region: e.target.value })}
                      placeholder="auto / ap-southeast-1"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t.settings.publicCdnLabel}
                    </label>
                    <input
                      type="url"
                      value={storageForm.publicUrl}
                      onChange={(e) =>
                        setStorageForm({ ...storageForm, publicUrl: e.target.value })
                      }
                      placeholder="https://files.example.com"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t.settings.storageSecretLabel}
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={storageForm.sessionSecret}
                    onChange={(e) =>
                      setStorageForm({ ...storageForm, sessionSecret: e.target.value })
                    }
                    placeholder={
                      storageForm.id && hasSessionSecret(storageForm.id)
                        ? t.settings.sessionTokenLoadedPh
                        : t.settings.sessionTokenEmptyPh
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
                  />
                </div>
              </>
            )}

            <div className="flex items-center gap-6 pt-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={storageForm.isActive}
                  onChange={(e) => setStorageForm({ ...storageForm, isActive: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-slate-700 dark:text-slate-300">{t.common.active}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={storageForm.isDefault}
                  onChange={(e) => setStorageForm({ ...storageForm, isDefault: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-slate-700 dark:text-slate-300">
                  {t.settings.setDefaultStorage}
                </span>
              </label>
            </div>
          </div>
        </form>
      </Slideover>

      {/* MODAL: DELETE PROVIDER CONFIRMATION */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t.settings.deleteConfirmTitle}
        subtitle={t.settings.deleteConfirmSub}
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              {t.common.deleteForever}
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {t.settings.deleteConfirmBody}{' '}
          <strong className="text-slate-900 dark:text-slate-100">{deleteTarget?.name}</strong>?
        </p>
      </Modal>

      {/* MODAL: WIPE LOCAL DATA CONFIRMATION */}
      <Modal
        open={wipeModalOpen}
        onClose={() => setWipeModalOpen(false)}
        title={t.quickSettings.resetModalTitle}
        subtitle={t.quickSettings.resetModalSub}
        footer={
          <>
            <button
              type="button"
              onClick={() => setWipeModalOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={async () => {
                await wipeAllLocalData();
                await onDataChanged();
                setWipeModalOpen(false);
                setStatusBanner(t.quickSettings.cacheRefreshedMsg);
                await refreshDiagnostics();
              }}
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
    </div>
  );
}
