'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import pkg from '@/package.json';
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
  Grid2x2,
  BookOpen,
  Cpu,
  Database,
  HardDrive,
  BellRing,
  Wrench,
  Archive,
  LogIn,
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
import { hydrateSessionSecrets } from '@/lib/providers/session-vault';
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
import { SettingsPwaView, type SettingsTab } from '@/components/studio/SettingsPwaView';
import {
  UtilitiesStudioView,
  type UtilityTabId,
} from '@/components/studio/utilities/UtilitiesStudioView';
import { readPageOptions, writePageOptions } from '@/lib/storage/page-options';
import { useFirebaseAuth } from '@/components/auth/FirebaseAuthProvider';

export type ViewId =
  | 'dashboard'
  | 'editor'
  | 'convert'
  | 'pdf'
  | 'image'
  | 'utilities'
  | 'library'
  | 'profiles'
  | 'ai'
  | 'settings';

const VALID_VIEWS: ViewId[] = [
  'dashboard',
  'editor',
  'convert',
  'pdf',
  'image',
  'utilities',
  'library',
  'profiles',
  'ai',
  'settings',
];

function applyThemePreference(pref: ThemePreference) {
  if (typeof window === 'undefined') return;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldDark = pref === 'dark' || (pref === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', shouldDark);
}

export function TmDocumentShell({ routeView = 'dashboard' }: { routeView?: ViewId }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, locale } = useI18n();
  const isEn = locale === 'en';
  const { user: authUser, signingIn, signInWithGoogle } = useFirebaseAuth();
  const isOnline = useOnlineStatus();
  const prevOnlineRef = useRef<boolean | null>(null);

  const [ready, setReady] = useState(false);
  const queryView = searchParams.get('view') as ViewId | null;
  const activeView: ViewId =
    routeView === 'dashboard' && queryView && VALID_VIEWS.includes(queryView)
      ? queryView
      : routeView;
  const [viewTransitioning, setViewTransitioning] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);

  const [themePref, setThemePref] = useState<ThemePreference>('system');
  const [badgeMode, setBadgeMode] = useState<ProviderDisplayMode>('both');

  const queryDocId = searchParams.get('docId') || undefined;
  const querySubTab = searchParams.get('tab') || undefined;
  const [editorDocId, setEditorDocId] = useState<string | undefined>(queryDocId);
  const [libraryTab, setLibraryTab] = useState<'files' | 'jobs'>(
    querySubTab === 'jobs' ? 'jobs' : 'files'
  );
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsTab>(
    querySubTab === 'storage' ||
      querySubTab === 'backup' ||
      querySubTab === 'pwa' ||
      querySubTab === 'notifications'
      ? querySubTab
      : 'ai'
  );

  const [utilitiesTab, setUtilitiesTab] = useState<UtilityTabId>(
    querySubTab === 'encode' ||
      querySubTab === 'random' ||
      querySubTab === 'icons' ||
      querySubTab === 'editor'
      ? querySubTab
      : 'text'
  );

  const resolvedUtilitiesTab: UtilityTabId =
    querySubTab === 'text' ||
    querySubTab === 'encode' ||
    querySubTab === 'random' ||
    querySubTab === 'icons' ||
    querySubTab === 'editor'
      ? querySubTab
      : utilitiesTab;

  const resolvedSettingsSubTab: SettingsTab =
    activeView === 'ai'
      ? 'ai'
      : querySubTab === 'ai' ||
        querySubTab === 'storage' ||
        querySubTab === 'backup' ||
        querySubTab === 'pwa' ||
        querySubTab === 'notifications'
      ? querySubTab
      : settingsSubTab;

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
      { id: 'utilities', label: t.nav.utilities, icon: Wrench },
      { id: 'library', label: t.nav.library, icon: FolderArchive },
      { id: 'profiles', label: t.nav.profiles, icon: ShieldCheck },
      { id: 'settings', label: t.nav.settings, icon: Settings },
    ],
    [t]
  );

  const mobilePrimaryTabs: Array<{ id: ViewId; label: string; icon: typeof LayoutGrid }> = useMemo(
    () => [
      { id: 'dashboard', label: t.nav.dashboard, icon: LayoutGrid },
      { id: 'editor', label: t.common.compose, icon: FileText },
      { id: 'convert', label: t.nav.mobileConvert, icon: ArrowRightLeft },
      { id: 'settings', label: t.nav.mobileAiStorage, icon: Settings },
    ],
    [t]
  );

  const loadWorkspaceData = useCallback(async () => {
    await ensureSeededData();
    await hydrateSessionSecrets();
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
          title: t.shell.quotaExceededTitle.replace('{name}', provider.name),
          body: result.message,
          category: 'system',
          targetView: 'settings',
        });
      }
    },
    [loadWorkspaceData, t]
  );

  const handleTestStorageProvider = useCallback(
    async (storage: UserStorageProvider) => {
      const result = await testStorageProviderConnection(storage);
      const updated: UserStorageProvider = {
        ...storage,
        accountLabel: result.accountLabel || storage.accountLabel,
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
              router.push(v === 'dashboard' ? '/' : `/${v}`);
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

    const savedShellOpts = readPageOptions<{
      utilitiesTab: UtilityTabId;
      settingsSubTab: SettingsTab;
    }>('shell', {
      utilitiesTab: 'text',
      settingsSubTab: 'ai',
    });

    const hasInitialQueryTab = Boolean(new URLSearchParams(window.location.search).get('tab'));

    let active = true;
    Promise.resolve()
      .then(() => loadWorkspaceData())
      .catch(() => undefined)
      .finally(() => {
        if (!active) return;
        setThemePref(resolvedTheme);
        setBadgeMode(resolvedBadge);
        if (
          !hasInitialQueryTab &&
          (savedShellOpts.utilitiesTab === 'text' ||
            savedShellOpts.utilitiesTab === 'encode' ||
            savedShellOpts.utilitiesTab === 'random' ||
            savedShellOpts.utilitiesTab === 'icons' ||
            savedShellOpts.utilitiesTab === 'editor')
        ) {
          setUtilitiesTab(savedShellOpts.utilitiesTab);
        }
        if (
          !hasInitialQueryTab &&
          (savedShellOpts.settingsSubTab === 'ai' ||
            savedShellOpts.settingsSubTab === 'storage' ||
            savedShellOpts.settingsSubTab === 'backup' ||
            savedShellOpts.settingsSubTab === 'pwa' ||
            savedShellOpts.settingsSubTab === 'notifications')
        ) {
          setSettingsSubTab(savedShellOpts.settingsSubTab);
        }
        setReady(true);
      });

    return () => {
      active = false;
      media.removeEventListener('change', onMediaChange);
    };
  }, [loadWorkspaceData, router]);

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
          title: t.shell.offlineNotifTitle,
          body: t.shell.offlineNotifBody,
          category: 'offline',
          targetView: 'settings',
        }).catch(() => undefined);
      } else {
        dispatchSmartNotification({
          title: t.shell.onlineNotifTitle,
          body: t.shell.onlineNotifBody,
          category: 'offline',
          targetView: 'dashboard',
        }).catch(() => undefined);
      }
    }
  }, [isOnline, t]);

  // Automated periodic reminder scheduler
  useEffect(() => {
    let intervalId: number | null = null;
    getNotificationSettings()
      .then((settings) => {
        if (settings.enabled && settings.autoReminderMinutes > 0) {
          intervalId = window.setInterval(() => {
            dispatchSmartNotification({
              title: t.shell.reminderNotifTitle,
              body: t.shell.reminderNotifBody,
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
  }, [activeView, t]);

  const navigate = useCallback(
    (view: string, opts?: { docId?: string; subTab?: string }) => {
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
          opts?.subTab === 'backup' ||
          opts?.subTab === 'pwa' ||
          opts?.subTab === 'notifications')
      ) {
        setSettingsSubTab(opts.subTab);
      }

      if (
        target === 'utilities' &&
        (opts?.subTab === 'text' ||
          opts?.subTab === 'encode' ||
          opts?.subTab === 'random' ||
          opts?.subTab === 'icons' ||
          opts?.subTab === 'editor')
      ) {
        setUtilitiesTab(opts.subTab);
      }

      const nextParams = new URLSearchParams();
      if (target === 'editor' && opts?.docId) nextParams.set('docId', opts.docId);
      if ((target === 'library' || target === 'settings' || target === 'utilities') && opts?.subTab) {
        nextParams.set('tab', opts.subTab);
      }
      const qs = nextParams.toString();
      const href = (target === 'dashboard' ? '/' : `/${target}`) + (qs ? `?${qs}` : '');

      if (target !== activeView) {
        setViewTransitioning(true);
        window.setTimeout(() => setViewTransitioning(false), 200);
      }
      router.push(href);
      setMobileMoreOpen(false);
    },
    [activeView, router]
  );

  const currentNavLabel =
    activeView === 'ai'
      ? t.nav.settings
      : navItems.find((n) => n.id === activeView)?.label || t.nav.dashboard;
  const isSecondaryMobileView =
    activeView === 'pdf' ||
    activeView === 'image' ||
    activeView === 'utilities' ||
    activeView === 'library' ||
    activeView === 'profiles';

  return (
    <div className="h-dvh overflow-hidden flex text-slate-900 dark:text-slate-100">
      <PWASplashScreen ready={ready} />

      {/* Top smooth animated route loading bar */}
      <AnimatePresence>
        {viewTransitioning && (
          <motion.div
            key="page-progress"
            initial={{ scaleX: 0, opacity: 1 }}
            animate={{ scaleX: 1, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: '0% 50%' }}
            className="fixed top-0 left-0 right-0 z-50 h-0.5 bg-blue-600"
          />
        )}
      </AnimatePresence>

      {/* Desktop Linear Glass Sidebar (240px, independent scroll) */}
      <aside className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col h-full min-h-0 glass-bar border-r z-30">
        <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-slate-200/70 dark:border-white/[0.06] px-4">
          <img
            src="/icon.svg"
            alt="TM Document"
            className="h-6 w-6 rounded-md shrink-0"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0 leading-tight">
            <span className="block text-xs sm:text-sm font-medium tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              TM Document
            </span>
            <span className="block font-mono-tabular text-[10px] text-slate-400 dark:text-slate-500">
              v{pkg.version}
            </span>
          </div>
        </div>

        <nav
          className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-0.5"
          aria-label={t.nav.mainNavigation}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              activeView === item.id || (item.id === 'settings' && activeView === 'ai');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-normal transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/12 dark:bg-blue-500/18 text-blue-700 dark:text-blue-300 border border-blue-500/20'
                    : 'text-slate-600 dark:text-slate-400 border border-transparent hover:bg-slate-200/50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div className="pt-2 mt-2 border-t border-slate-200/60 dark:border-white/[0.06]">
            <Link
              href="/guide"
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-normal text-slate-600 dark:text-slate-400 border border-transparent hover:bg-slate-200/50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.nav.guide}</span>
            </Link>
          </div>
        </nav>

        <div className="shrink-0 border-t border-slate-200/70 dark:border-white/[0.06] p-3 space-y-2">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
            {isOnline ? t.common.onlineCacheSynced : t.common.offlineLocalMode}
          </p>
          <div className="flex items-center justify-center gap-3 text-[10px] text-slate-400 dark:text-slate-500">
            <Link href="/privacy" className="hover:text-slate-700 dark:hover:text-slate-300">
              {t.nav.privacyShort}
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/terms" className="hover:text-slate-700 dark:hover:text-slate-300">
              {t.nav.termsShort}
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/guide" className="hover:text-slate-700 dark:hover:text-slate-300">
              {t.nav.guideShort}
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Content Shell (independent scroll & min-h-0) */}
      <div className="flex flex-1 flex-col min-w-0 min-h-0 h-full">
        {/* Compact Linear Glass Header */}
        <header className="shrink-0 z-20 flex h-12 items-center justify-between gap-3 border-b glass-bar px-3.5 sm:px-5">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/icon.svg"
              alt="TM Document"
              className="h-6 w-6 rounded-md lg:hidden shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 whitespace-nowrap shrink-0"
              >
                TM Document
              </button>
              <span className="text-slate-400 hidden sm:inline" aria-hidden="true">/</span>
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* 1. Compose primary button */}
            <button
              type="button"
              onClick={() => navigate('editor')}
              className="hidden sm:inline-flex btn-glass-primary h-8 px-2.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.common.compose}</span>
            </button>

            {/* 2. AI Model Selector */}
            <div className="md:hidden">
              <ModelSelector
                providers={aiProviders}
                selectedProviderId={effectiveProviderId}
                selectedModel={effectiveModel}
                onSelect={handleSelectModel}
                onTestProvider={handleTestAiProvider}
                onOpenManage={() => navigate('settings', { subTab: 'ai' })}
                displayMode={badgeMode}
                mobileIconOnly
              />
            </div>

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

            {/* 3. Notification icon */}
            <NotificationCenter onNavigate={(v) => navigate(v)} />

            {/* 4. Google Account / Backup quick trigger */}
            {authUser ? (
              <button
                type="button"
                onClick={() => navigate('settings', { subTab: 'backup' })}
                className="btn-glass h-8 px-2 gap-1.5 shrink-0"
                title={authUser.email || authUser.displayName || 'Google Account'}
              >
                {authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={authUser.displayName || 'Google'}
                    referrerPolicy="no-referrer"
                    className="h-4 w-4 rounded-sm object-cover shrink-0"
                  />
                ) : (
                  <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-blue-600/15 text-[10px] text-blue-700 dark:text-blue-300 shrink-0">
                    {(authUser.displayName || authUser.email || 'G').charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="hidden xl:inline max-w-[110px] truncate text-xs">
                  {authUser.displayName || authUser.email}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={signingIn || !isOnline}
                onClick={() => {
                  signInWithGoogle().catch(() => undefined);
                }}
                className="btn-glass h-8 px-2.5 shrink-0"
                title={
                  isEn
                    ? 'Sign in with Google for MongoDB Cloud Backup'
                    : 'Đăng nhập Google để sao lưu lên MongoDB'
                }
              >
                <LogIn className="h-3.5 w-3.5" />
                <span className="hidden xl:inline text-xs">
                  {isEn ? 'Google' : 'Đăng nhập'}
                </span>
              </button>
            )}

            {/* 5. Quick System Settings icon */}
            <button
              type="button"
              onClick={() => setQuickSettingsOpen(true)}
              className="btn-glass h-8 w-8 p-0 shrink-0"
              aria-label={t.quickSettings.openAria}
              title={t.quickSettings.title}
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Non-intrusive offline connectivity bar */}
        {!isOnline && (
          <div className="shrink-0 flex items-center justify-center gap-2 border-b border-amber-200/80 dark:border-amber-900/80 bg-amber-50/90 dark:bg-amber-950/70 px-4 py-1 text-xs font-medium text-amber-900 dark:text-amber-200">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t.common.offlineBanner}</span>
          </div>
        )}

        {/* Independent Scrolling Main Content Area (wider body + min-h-0) */}
        <main className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1600px] min-h-full flex flex-col px-4 pt-4 pb-24 sm:px-6 sm:py-5 lg:px-8 lg:pb-6">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeView}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 min-h-0 flex flex-col"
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
                <ConverterStudioView
                  profiles={profiles}
                  aiProviders={aiProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  isOnline={isOnline}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'pdf' && (
                <PdfToolsView
                  aiProviders={aiProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  isOnline={isOnline}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'image' && (
                <ImageStudioView
                  aiProviders={aiProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  isOnline={isOnline}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'utilities' && (
                <UtilitiesStudioView
                  activeTab={resolvedUtilitiesTab}
                  aiProviders={aiProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  isOnline={isOnline}
                  onDataChanged={loadWorkspaceData}
                  onChangeTab={(tab) => {
                    setUtilitiesTab(tab);
                    writePageOptions('shell', {
                      utilitiesTab: tab,
                      settingsSubTab: resolvedSettingsSubTab,
                    });
                    router.replace(`/utilities?tab=${tab}`, { scroll: false });
                  }}
                />
              )}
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
              {(activeView === 'settings' || activeView === 'ai') && (
                <SettingsPwaView
                  isOnline={isOnline}
                  aiProviders={aiProviders}
                  storageProviders={storageProviders}
                  activeSubTab={resolvedSettingsSubTab}
                  onChangeSubTab={(tab) => {
                    setSettingsSubTab(tab);
                    writePageOptions('shell', {
                      utilitiesTab: resolvedUtilitiesTab,
                      settingsSubTab: tab,
                    });
                    router.replace(`/settings?tab=${tab}`, { scroll: false });
                  }}
                  onTestAiProvider={handleTestAiProvider}
                  onTestStorageProvider={handleTestStorageProvider}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              </motion.div>
            </AnimatePresence>
          </div>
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
            const active =
              activeView === tab.id || (tab.id === 'settings' && activeView === 'ai');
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

          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'pdf', label: t.nav.pdf, icon: Scissors },
                  { id: 'image', label: t.nav.image, icon: ImageIcon },
                  { id: 'utilities', label: t.nav.utilities, icon: Wrench },
                  { id: 'library', label: t.nav.library, icon: FolderArchive },
                  { id: 'profiles', label: t.nav.profiles, icon: ShieldCheck },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className="glass-surface flex items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-xs font-normal text-slate-800 dark:text-slate-100 hover:border-blue-400/70 transition-colors min-h-[44px]"
                  >
                    <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.nav.settings}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { subTab: 'ai', label: t.settings.tabAi, icon: Cpu },
                  { subTab: 'storage', label: t.settings.tabStorage, icon: Database },
                  {
                    subTab: 'backup',
                    label: isEn ? 'Backup & Account' : 'Sao lưu & Tài khoản',
                    icon: Archive,
                  },
                  { subTab: 'pwa', label: t.settings.tabPwa, icon: HardDrive },
                  { subTab: 'notifications', label: t.settings.tabNotif, icon: BellRing },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.subTab}
                    type="button"
                    onClick={() => navigate('settings', { subTab: item.subTab })}
                    className="glass-surface flex items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-xs font-normal text-slate-800 dark:text-slate-100 hover:border-blue-400/70 transition-colors min-h-[44px]"
                  >
                    <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2">
            <Link
              href="/guide"
              onClick={() => setMobileMoreOpen(false)}
              className="btn-glass h-8 px-3 w-full justify-start"
            >
              <BookOpen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>{t.nav.guide}</span>
            </Link>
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
