'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  LayoutGrid,
  FileText,
  ArrowRightLeft,
  Scissors,
  Image as ImageIcon,
  FolderArchive,
  ShieldCheck,
  Settings,
  Plus,
  WifiOff,
  SlidersHorizontal,
  Grid2x2,
} from 'lucide-react';
import {
  ensureSeededData,
  getMemoryCacheMetrics,
  listAiProviders,
  listDocs,
  listJobs,
  listLibraryFiles,
  listProfiles,
  listStorageProviders,
  saveAiProvider,
  saveStorageProvider,
  type JobRecord,
  type LibraryFileRecord,
  type StoredDoc,
} from '@/lib/cache/offline-db';
import type { StyleProfile } from '@/shared/profiles/vn-profiles';
import type { UserAiProvider, UserStorageProvider } from '@/shared/providers/catalog';
import {
  testAiProviderConnection,
  testStorageProviderConnection,
} from '@/lib/providers/provider-client';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useI18n } from '@/lib/i18n/I18nProvider';
import {
  dispatchSmartNotification,
  getNotificationSettings,
} from '@/lib/pwa/notifications';
import { PWASplashScreen } from '@/components/pwa/PWASplashScreen';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { NotificationCenter } from '@/components/pwa/NotificationCenter';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { Slideover } from '@/components/ui/Overlays';
import {
  QuickSettingsSlideover,
  type ProviderDisplayMode,
  type ThemePreference,
} from '@/components/studio/QuickSettingsSlideover';
import { DashboardView } from '@/components/studio/DashboardView';
import { DocumentEditorView } from '@/components/studio/DocumentEditorView';
import { ConverterStudioView } from '@/components/studio/ConverterStudioView';
import { PdfToolsView } from '@/components/studio/PdfToolsView';
import { ImageStudioView } from '@/components/studio/ImageStudioView';
import { LibraryActivityView } from '@/components/studio/LibraryActivityView';
import { ProfilesView } from '@/components/studio/ProfilesView';
import { SettingsPwaView } from '@/components/studio/SettingsPwaView';

type ViewId =
  | 'dashboard'
  | 'editor'
  | 'convert'
  | 'pdf'
  | 'image'
  | 'library'
  | 'profiles'
  | 'settings';

const VALID_VIEWS: ViewId[] = [
  'dashboard',
  'editor',
  'convert',
  'pdf',
  'image',
  'library',
  'profiles',
  'settings',
];

function applyThemePreference(pref: ThemePreference) {
  if (typeof window === 'undefined') return;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldDark = pref === 'dark' || (pref === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', shouldDark);
}

export function TmDocumentShell() {
  const { t, locale } = useI18n();
  const reducedMotion = useReducedMotion();
  const isOnline = useOnlineStatus();
  const prevOnlineRef = useRef<boolean | null>(null);

  const [ready, setReady] = useState(false);
  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [viewTransitioning, setViewTransitioning] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);

  const [themePref, setThemePref] = useState<ThemePreference>('system');
  const [badgeMode, setBadgeMode] = useState<ProviderDisplayMode>('both');

  const [editorDocId, setEditorDocId] = useState<string | undefined>(undefined);
  const [libraryTab, setLibraryTab] = useState<'files' | 'jobs'>('files');
  const [settingsSubTab, setSettingsSubTab] = useState<'ai' | 'storage' | 'pwa' | 'notifications'>('ai');

  // Cached workspace datasets
  const [docs, setDocs] = useState<StoredDoc[]>([]);
  const [profiles, setProfiles] = useState<StyleProfile[]>([]);
  const [files, setFiles] = useState<LibraryFileRecord[]>([]);
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [aiProviders, setAiProviders] = useState<UserAiProvider[]>([]);
  const [storageProviders, setStorageProviders] = useState<UserStorageProvider[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [cacheHitRate, setCacheHitRate] = useState(100);

  const navItems: Array<{ id: ViewId; label: string; icon: typeof LayoutGrid }> = useMemo(
    () => [
      { id: 'dashboard', label: t.nav.dashboard, icon: LayoutGrid },
      { id: 'editor', label: t.nav.editor, icon: FileText },
      { id: 'convert', label: t.nav.convert, icon: ArrowRightLeft },
      { id: 'pdf', label: t.nav.pdf, icon: Scissors },
      { id: 'image', label: t.nav.image, icon: ImageIcon },
      { id: 'library', label: t.nav.library, icon: FolderArchive },
      { id: 'profiles', label: t.nav.profiles, icon: ShieldCheck },
      { id: 'settings', label: t.nav.settings, icon: SlidersHorizontal },
    ],
    [t]
  );

  const mobilePrimaryTabs: Array<{ id: ViewId; label: string; icon: typeof LayoutGrid }> = useMemo(
    () => [
      { id: 'dashboard', label: t.nav.dashboard, icon: LayoutGrid },
      { id: 'editor', label: t.common.compose, icon: FileText },
      { id: 'convert', label: locale === 'en' ? 'Convert' : 'Chuyển đổi', icon: ArrowRightLeft },
      { id: 'settings', label: t.nav.mobileAiStorage, icon: SlidersHorizontal },
    ],
    [t, locale]
  );

  const loadWorkspaceData = useCallback(async () => {
    await ensureSeededData();
    const [d, p, f, j, aiList, storageList] = await Promise.all([
      listDocs(),
      listProfiles(),
      listLibraryFiles(true),
      listJobs(),
      listAiProviders(),
      listStorageProviders(),
    ]);
    setDocs(d);
    setProfiles(p);
    setFiles(f);
    setJobs(j);
    setAiProviders(aiList);
    setStorageProviders(storageList);
    setCacheHitRate(getMemoryCacheMetrics().hitRate);
  }, []);

  const effectiveProvider = useMemo(() => {
    const active = aiProviders.filter((p) => p.isActive);
    return (
      active.find((p) => p.id === selectedProviderId) ||
      active.find((p) => p.isDefault) ||
      active[0] ||
      null
    );
  }, [aiProviders, selectedProviderId]);

  const effectiveProviderId = effectiveProvider?.id || '';
  const effectiveModel =
    (selectedModel && effectiveProvider?.models.includes(selectedModel) && selectedModel) ||
    effectiveProvider?.selectedModel ||
    effectiveProvider?.models[0] ||
    '';

  const handleSelectModel = useCallback(
    async (providerId: string, model: string) => {
      setSelectedProviderId(providerId);
      setSelectedModel(model);
      const target = aiProviders.find((p) => p.id === providerId);
      if (target && target.selectedModel !== model) {
        await saveAiProvider({ ...target, selectedModel: model });
        await loadWorkspaceData();
      }
    },
    [aiProviders, loadWorkspaceData]
  );

  const handleTestAiProvider = useCallback(
    async (provider: UserAiProvider) => {
      const result = await testAiProviderConnection(provider);
      const updatedModels =
        result.models && result.models.length > 0 ? result.models : provider.models;
      const updated: UserAiProvider = {
        ...provider,
        models: updatedModels,
        selectedModel: updatedModels.includes(provider.selectedModel)
          ? provider.selectedModel
          : updatedModels[0] || provider.selectedModel,
        health: {
          status: result.status,
          message: result.message,
          latencyMs: result.latencyMs,
          checkedAt: result.checkedAt,
          quotaRemaining: result.quotaRemaining,
        },
      };
      await saveAiProvider(updated);
      await loadWorkspaceData();

      if (result.status === 'quota_exceeded') {
        await dispatchSmartNotification({
          title:
            locale === 'en'
              ? `${provider.name}: Quota exceeded (HTTP 429)`
              : `${provider.name}: Hết hạn mức Quota (HTTP 429)`,
          body: result.message,
          category: 'system',
          targetView: 'settings',
        });
      }
    },
    [loadWorkspaceData, locale]
  );

  const handleTestStorageProvider = useCallback(
    async (storage: UserStorageProvider) => {
      const result = await testStorageProviderConnection(storage);
      const updated: UserStorageProvider = {
        ...storage,
        health: {
          status: result.status,
          message: result.message,
          latencyMs: result.latencyMs,
          checkedAt: result.checkedAt,
          usedMb: result.usedMb,
        },
      };
      await saveStorageProvider(updated);
      await loadWorkspaceData();
    },
    [loadWorkspaceData]
  );

  const handleChangeTheme = useCallback((pref: ThemePreference) => {
    setThemePref(pref);
    localStorage.setItem('tm_doc_theme', pref);
    applyThemePreference(pref);
  }, []);

  const handleChangeBadgeMode = useCallback((mode: ProviderDisplayMode) => {
    setBadgeMode(mode);
    localStorage.setItem('tm_doc_badge_mode', mode);
  }, []);

  // Initialize theme, badge mode, Service Worker (with instant update check), and IndexedDB data
  useEffect(() => {
    const savedTheme = localStorage.getItem('tm_doc_theme');
    const resolvedTheme: ThemePreference =
      savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system'
        ? savedTheme
        : 'system';
    applyThemePreference(resolvedTheme);

    const savedBadge = localStorage.getItem('tm_doc_badge_mode');
    const resolvedBadge: ProviderDisplayMode =
      savedBadge === 'icon' || savedBadge === 'text' || savedBadge === 'both'
        ? savedBadge
        : 'both';

    const params = new URLSearchParams(window.location.search);
    const initialView = params.get('view') as ViewId | null;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => reg.update().catch(() => undefined))
        .catch(() => undefined);

      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'NOTIFICATION_NAVIGATE' && typeof event.data.url === 'string') {
          try {
            const url = new URL(event.data.url, window.location.origin);
            const v = url.searchParams.get('view') as ViewId | null;
            if (v && VALID_VIEWS.includes(v)) {
              setActiveView(v);
            }
          } catch {
            // ignore
          }
        }
      });
    }

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange = () => {
      const current = localStorage.getItem('tm_doc_theme');
      if (!current || current === 'system') {
        applyThemePreference('system');
      }
    };
    media.addEventListener('change', onMediaChange);

    let active = true;
    Promise.resolve()
      .then(() => loadWorkspaceData())
      .catch(() => undefined)
      .finally(() => {
        if (!active) return;
        setThemePref(resolvedTheme);
        setBadgeMode(resolvedBadge);
        if (initialView && VALID_VIEWS.includes(initialView)) {
          setActiveView(initialView);
        }
        setReady(true);
      });

    return () => {
      active = false;
      media.removeEventListener('change', onMediaChange);
    };
  }, [loadWorkspaceData]);

  // Automated online/offline connectivity notification
  useEffect(() => {
    if (prevOnlineRef.current === null) {
      prevOnlineRef.current = isOnline;
      return;
    }
    if (prevOnlineRef.current !== isOnline) {
      prevOnlineRef.current = isOnline;
      if (!isOnline) {
        dispatchSmartNotification({
          title: locale === 'en' ? 'Switched to offline mode' : 'Đã chuyển sang chế độ ngoại tuyến',
          body:
            locale === 'en'
              ? 'Local document editing, conversions, and IndexedDB caching remain fully available.'
              : 'Mọi công cụ soạn thảo, chuyển đổi DOCX/PDF/Ảnh và bộ nhớ đệm cục bộ vẫn hoạt động bình thường.',
          category: 'offline',
          targetView: 'settings',
        }).catch(() => undefined);
      } else {
        dispatchSmartNotification({
          title: locale === 'en' ? 'Network connection restored' : 'Đã khôi phục kết nối mạng',
          body:
            locale === 'en'
              ? 'Cloud AI providers and remote Storage endpoints are ready again.'
              : 'Trợ lý AI đám mây và các điểm cuối Storage đã sẵn sàng trở lại.',
          category: 'offline',
          targetView: 'dashboard',
        }).catch(() => undefined);
      }
    }
  }, [isOnline, locale]);

  // Automated periodic reminder scheduler
  useEffect(() => {
    let intervalId: number | null = null;
    getNotificationSettings()
      .then((settings) => {
        if (settings.enabled && settings.autoReminderMinutes > 0) {
          intervalId = window.setInterval(() => {
            dispatchSmartNotification({
              title:
                locale === 'en'
                  ? 'Document compliance review reminder'
                  : 'Nhắc rà soát thể thức tài liệu',
              body:
                locale === 'en'
                  ? 'Review your drafts saved in tm-document before publishing.'
                  : 'Kiểm tra lại các bản thảo đang lưu trong tm-document trước khi ban hành.',
              category: 'reminder',
              targetView: 'editor',
            }).catch(() => undefined);
          }, settings.autoReminderMinutes * 60_000);
        }
      })
      .catch(() => undefined);

    return () => {
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [activeView, locale]);

  const navigate = (view: string, opts?: { docId?: string; subTab?: string }) => {
    const target: ViewId = VALID_VIEWS.includes(view as ViewId)
      ? (view as ViewId)
      : 'dashboard';
    if (opts?.docId) setEditorDocId(opts.docId);
    if (target === 'library' && opts?.subTab === 'jobs') setLibraryTab('jobs');
    else if (target === 'library') setLibraryTab('files');
    if (
      target === 'settings' &&
      (opts?.subTab === 'ai' ||
        opts?.subTab === 'storage' ||
        opts?.subTab === 'pwa' ||
        opts?.subTab === 'notifications')
    ) {
      setSettingsSubTab(opts.subTab);
    }

    if (target !== activeView) {
      setViewTransitioning(true);
      setActiveView(target);
      window.setTimeout(() => setViewTransitioning(false), 220);
    }
    setMobileMoreOpen(false);
  };

  const currentNavLabel = navItems.find((n) => n.id === activeView)?.label || t.nav.dashboard;
  const isSecondaryMobileView =
    activeView === 'pdf' ||
    activeView === 'image' ||
    activeView === 'library' ||
    activeView === 'profiles';

  return (
    <div className="min-h-screen flex text-slate-900 dark:text-slate-100">
      <PWASplashScreen ready={ready} />

      {/* Top smooth animated route loading bar */}
      <AnimatePresence>
        {viewTransitioning && (
          <motion.div
            key="page-progress"
            initial={{ scaleX: 0, opacity: 1 }}
            animate={{ scaleX: 1, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: '0% 50%' }}
            className="fixed top-0 left-0 right-0 z-50 h-0.5 bg-blue-600"
          />
        )}
      </AnimatePresence>

      {/* Desktop Linear Glass Sidebar (256px) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 glass-bar border-r z-30">
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-200/70 dark:border-slate-800/80 px-5">
          <img
            src="/icon.svg"
            alt="tm-document"
            className="h-7 w-7 rounded-lg shrink-0"
            referrerPolicy="no-referrer"
          />
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            tm-document
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label={t.nav.mainNavigation}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/12 dark:bg-blue-500/18 text-blue-700 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200/70 dark:border-slate-800/80 p-3.5 space-y-2.5">
          <PWAInstallButton compact />
          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
            {isOnline ? t.common.onlineCacheSynced : t.common.offlineLocalMode}
          </p>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Compact Linear Glass Header
            Exact right-side order requested:
            [ModelSelector (md+)]  [+ Compose]  [Notify]  [Quick Settings (far-rightmost corner)] */}
        <header className="sticky top-0 z-20 flex h-13 sm:h-14 items-center justify-between gap-3 border-b glass-bar px-3.5 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon.svg"
              alt="tm-document"
              className="h-7 w-7 rounded-lg lg:hidden shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className="font-bold text-slate-900 dark:text-slate-100 hover:text-blue-600 whitespace-nowrap shrink-0"
              >
                tm-document
              </button>
              <span className="text-slate-400 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-medium text-slate-600 dark:text-slate-300 truncate hidden sm:inline">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:block">
              <ModelSelector
                providers={aiProviders}
                selectedProviderId={effectiveProviderId}
                selectedModel={effectiveModel}
                onSelect={handleSelectModel}
                onTestProvider={handleTestAiProvider}
                onOpenManage={() => navigate('settings', { subTab: 'ai' })}
                displayMode={badgeMode}
                compact
                align="right"
              />
            </div>

            {/* 1. Compose primary button (inward of Notify) */}
            <button
              type="button"
              onClick={() => navigate('editor')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.common.compose}</span>
            </button>

            {/* 2. Notification icon (between Compose and Quick Settings) */}
            <NotificationCenter onNavigate={(v) => navigate(v)} />

            {/* 3. Quick System Settings icon — far-rightmost corner */}
            <button
              type="button"
              onClick={() => setQuickSettingsOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/75 dark:bg-slate-900/75 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
              aria-label={t.quickSettings.openAria}
              title={t.quickSettings.title}
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Non-intrusive offline connectivity bar */}
        {!isOnline && (
          <div className="flex items-center justify-center gap-2 border-b border-amber-200/80 dark:border-amber-900/80 bg-amber-50/90 dark:bg-amber-950/70 px-4 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t.common.offlineBanner}</span>
          </div>
        )}

        {/* Animated Main Viewport */}
        <main className="flex-1 mx-auto w-full max-w-7xl px-3.5 pt-4 pb-24 sm:px-6 sm:py-6 lg:px-8 lg:pb-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
              transition={{ duration: reducedMotion ? 0.05 : 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeView === 'dashboard' && (
                <DashboardView
                  docs={docs}
                  jobs={jobs}
                  isOnline={isOnline}
                  cacheHitRate={cacheHitRate}
                  aiProviders={aiProviders}
                  storageProviders={storageProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  badgeMode={badgeMode}
                  onSelectModel={handleSelectModel}
                  onTestAiProvider={handleTestAiProvider}
                  onNavigate={navigate}
                />
              )}
              {activeView === 'editor' && (
                <DocumentEditorView
                  docs={docs}
                  profiles={profiles}
                  initialDocId={editorDocId}
                  isOnline={isOnline}
                  aiProviders={aiProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  badgeMode={badgeMode}
                  onSelectModel={handleSelectModel}
                  onTestAiProvider={handleTestAiProvider}
                  onOpenProviderSettings={() => navigate('settings', { subTab: 'ai' })}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'convert' && (
                <ConverterStudioView profiles={profiles} onDataChanged={loadWorkspaceData} />
              )}
              {activeView === 'pdf' && <PdfToolsView onDataChanged={loadWorkspaceData} />}
              {activeView === 'image' && <ImageStudioView onDataChanged={loadWorkspaceData} />}
              {activeView === 'library' && (
                <LibraryActivityView
                  files={files}
                  jobs={jobs}
                  initialTab={libraryTab}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'profiles' && (
                <ProfilesView profiles={profiles} onDataChanged={loadWorkspaceData} />
              )}
              {activeView === 'settings' && (
                <SettingsPwaView
                  isOnline={isOnline}
                  aiProviders={aiProviders}
                  storageProviders={storageProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  badgeMode={badgeMode}
                  onChangeBadgeMode={handleChangeBadgeMode}
                  initialSubTab={settingsSubTab}
                  onSelectModel={handleSelectModel}
                  onTestAiProvider={handleTestAiProvider}
                  onTestStorageProvider={handleTestStorageProvider}
                  onDataChanged={loadWorkspaceData}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile AI-Studio-style Thumb-Zone Bottom Tab Bar (<lg) */}
      <nav
        aria-label={t.nav.mobileNavigation}
        className="fixed bottom-0 inset-x-0 z-30 lg:hidden glass-bar border-t pb-safe"
      >
        <div className="grid grid-cols-5 h-15 items-center px-1">
          {mobilePrimaryTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10px] font-medium leading-none">{tab.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl transition-colors ${
              isSecondaryMobileView || mobileMoreOpen
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Grid2x2 className="h-5 w-5" />
            <span className="text-[10px] font-medium leading-none">{t.nav.mobileMore}</span>
          </button>
        </div>
      </nav>

      {/* Mobile Bottom Sheet for Secondary Tools & Quick Model Selector */}
      <Slideover
        open={mobileMoreOpen}
        onClose={() => setMobileMoreOpen(false)}
        title={t.nav.mobileMoreTitle}
        subtitle={t.nav.mobileMoreSubtitle}
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.dashboard.activeModelTitle}
            </p>
            <ModelSelector
              providers={aiProviders}
              selectedProviderId={effectiveProviderId}
              selectedModel={effectiveModel}
              onSelect={handleSelectModel}
              onTestProvider={handleTestAiProvider}
              onOpenManage={() => navigate('settings', { subTab: 'ai' })}
              displayMode={badgeMode}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                { id: 'pdf', label: t.nav.pdf, icon: Scissors },
                { id: 'image', label: t.nav.image, icon: ImageIcon },
                { id: 'library', label: t.nav.library, icon: FolderArchive },
                { id: 'profiles', label: t.nav.profiles, icon: ShieldCheck },
                { id: 'settings', label: t.settings.tabAi, icon: SlidersHorizontal, subTab: 'ai' },
                { id: 'settings', label: t.settings.tabStorage, icon: Settings, subTab: 'storage' },
              ] as const
            ).map((item, idx) => {
              const Icon = item.icon;
              return (
                <button
                  key={`${item.id}-${idx}`}
                  type="button"
                  onClick={() =>
                    navigate(item.id, 'subTab' in item ? { subTab: item.subTab } : undefined)
                  }
                  className="glass-surface flex items-center gap-2.5 rounded-xl px-3.5 py-3.5 text-left text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-400/70 transition-colors min-h-[48px]"
                >
                  <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
            <PWAInstallButton compact />
          </div>
        </div>
      </Slideover>

      {/* Quick System Settings Slideover (opened from far-rightmost Settings icon) */}
      <QuickSettingsSlideover
        open={quickSettingsOpen}
        onClose={() => setQuickSettingsOpen(false)}
        themePref={themePref}
        onChangeTheme={handleChangeTheme}
        badgeMode={badgeMode}
        onChangeBadgeMode={handleChangeBadgeMode}
        isOnline={isOnline}
        aiProviders={aiProviders}
        storageProviders={storageProviders}
        selectedProviderId={effectiveProviderId}
        selectedModel={effectiveModel}
        onSelectModel={handleSelectModel}
        onTestAiProvider={handleTestAiProvider}
        onOpenFullSettings={(subTab) => navigate('settings', { subTab: subTab || 'ai' })}
        onDataChanged={loadWorkspaceData}
      />
    </div>
  );
}
