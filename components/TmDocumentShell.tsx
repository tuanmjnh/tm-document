'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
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
  LogOut,
  UserRound,
  FileSpreadsheet,
  FileDiff,
  Table2,
  Search,
  PanelLeft,
  PanelLeftClose,
  PanelLeftDashed,
  Scale,
  Maximize2,
  Minimize2,
  FileSignature,
  Eye,
  SlidersHorizontal,
  GitBranch,
  Briefcase,
  Inbox,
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
  toggleDocPin,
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
import { DropdownActions, HoverPopover, Popover, Slideover } from '@/components/ui/Overlays';
import {
  QuickSettingsSlideover,
  type ProviderDisplayMode,
  type SidebarMode,
  type ThemePreference,
} from '@/components/studio/QuickSettingsSlideover';
import { DashboardView } from '@/components/studio/DashboardView';
import { CommandPalette } from '@/components/studio/CommandPalette';
import type { SettingsTab } from '@/components/studio/SettingsPwaView';
import type { UtilityTabId } from '@/components/studio/utilities/UtilitiesStudioView';
import { readPageOptions, writePageOptions } from '@/lib/storage/page-options';
import { useFirebaseAuth } from '@/components/auth/FirebaseAuthProvider';
import { scheduleIdleOfflineWarmup } from '@/lib/pwa/offline-manager';
import { runAutoCloudBackupIfNeeded } from '@/lib/backup/auto-cloud-backup';

function StudioViewFallback() {
  return (
    <div className="glass-surface rounded-md p-6 text-xs text-slate-500 dark:text-slate-400">
      Đang tải phân hệ...
    </div>
  );
}

function isChunkLoadError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  const msg = 'message' in err ? String((err as { message?: unknown }).message) : '';
  return (
    name === 'ChunkLoadError' ||
    msg.includes('ChunkLoadError') ||
    msg.includes('Loading chunk') ||
    msg.includes('Failed to fetch dynamically imported module')
  );
}

async function loadWithChunkRetry<T>(loader: () => Promise<T>): Promise<T> {
  try {
    return await loader();
  } catch (firstErr) {
    if (!isChunkLoadError(firstErr)) throw firstErr;
    await new Promise((resolve) => window.setTimeout(resolve, 650));
    try {
      return await loader();
    } catch (secondErr) {
      if (typeof window !== 'undefined' && isChunkLoadError(secondErr)) {
        const key = 'tm_doc_chunk_reload_ts';
        const lastTs = Number(window.sessionStorage.getItem(key) || '0');
        const now = Date.now();
        if (now - lastTs > 15_000) {
          window.sessionStorage.setItem(key, String(now));
          window.location.reload();
        }
      }
      throw secondErr;
    }
  }
}

const DocumentEditorView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/DocumentEditorView').then((m) => m.DocumentEditorView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const ConverterStudioView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/ConverterStudioView').then((m) => m.ConverterStudioView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const PdfToolsView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/PdfToolsView').then((m) => m.PdfToolsView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const ImageStudioView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/ImageStudioView').then((m) => m.ImageStudioView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const LibraryActivityView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/LibraryActivityView').then((m) => m.LibraryActivityView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const ProfilesView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/ProfilesView').then((m) => m.ProfilesView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const ContractStudioView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/contracts/ContractStudioView').then((m) => m.ContractStudioView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const BiddingStudioView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/bidding/BiddingStudioView').then((m) => m.BiddingStudioView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const CapacityStudioView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/capacity/CapacityStudioView').then((m) => m.CapacityStudioView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const DispatchStudioView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/dispatch/DispatchStudioView').then((m) => m.DispatchStudioView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const TemplatesView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/TemplatesView').then((m) => m.TemplatesView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const CompareView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/CompareView').then((m) => m.CompareView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const ExcelToolsView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/ExcelToolsView').then((m) => m.ExcelToolsView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const SettingsPwaView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/SettingsPwaView').then((m) => m.SettingsPwaView)
    ),
  { ssr: false, loading: StudioViewFallback }
);
const UtilitiesStudioView = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/utilities/UtilitiesStudioView').then(
        (m) => m.UtilitiesStudioView
      )
    ),
  { ssr: false, loading: StudioViewFallback }
);
const UniversalFileViewerStudio = dynamic(
  () =>
    loadWithChunkRetry(() =>
      import('@/components/studio/viewer/UniversalFileViewerStudio').then(
        (m) => m.UniversalFileViewerStudio
      )
    ),
  { ssr: false, loading: StudioViewFallback }
);

export type ViewId =
  | 'dashboard'
  | 'editor'
  | 'viewer'
  | 'contracts'
  | 'bidding'
  | 'capacity'
  | 'dispatch'
  | 'templates'
  | 'compare'
  | 'excel'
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
  'viewer',
  'contracts',
  'bidding',
  'capacity',
  'dispatch',
  'templates',
  'compare',
  'excel',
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
  const {
    user: authUser,
    mongoStatus,
    signingIn,
    signInWithGoogle,
    signOut,
    getIdToken,
  } = useFirebaseAuth();
  const isOnline = useOnlineStatus();
  const prevOnlineRef = useRef<boolean | null>(null);

  const [ready, setReady] = useState(false);
  const [offlineViewOverride, setOfflineViewOverride] = useState<ViewId | null>(null);
  const queryView = searchParams.get('view') as ViewId | null;
  const serverView: ViewId =
    routeView === 'dashboard' && queryView && VALID_VIEWS.includes(queryView)
      ? queryView
      : routeView;
  const activeView: ViewId = offlineViewOverride ?? serverView;
  const [viewTransitioning, setViewTransitioning] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const [themePref, setThemePref] = useState<ThemePreference>('system');
  const [badgeMode, setBadgeMode] = useState<ProviderDisplayMode>('both');
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>('expanded');
  const [railAccountMenuOpen, setRailAccountMenuOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);

  const queryDocId = searchParams.get('docId') || undefined;
  const querySubTab = searchParams.get('tab') || undefined;
  const [editorDocId, setEditorDocId] = useState<string | undefined>(queryDocId);
  const [libraryTab, setLibraryTab] = useState<'files' | 'jobs'>(
    querySubTab === 'jobs' ? 'jobs' : 'files'
  );
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsTab>(
    querySubTab === 'general' ||
      querySubTab === 'ai' ||
      querySubTab === 'storage' ||
      querySubTab === 'backup' ||
      querySubTab === 'pwa' ||
      querySubTab === 'notifications'
      ? querySubTab
      : 'general'
  );

  const [utilitiesTab, setUtilitiesTab] = useState<UtilityTabId>(
    querySubTab === 'spellcheck' ||
      querySubTab === 'encode' ||
      querySubTab === 'random' ||
      querySubTab === 'icons' ||
      querySubTab === 'editor'
      ? querySubTab
      : 'text'
  );

  const resolvedUtilitiesTab: UtilityTabId =
    !isOnline || offlineViewOverride !== null
      ? utilitiesTab
      : querySubTab === 'text' ||
        querySubTab === 'spellcheck' ||
        querySubTab === 'encode' ||
        querySubTab === 'random' ||
        querySubTab === 'icons' ||
        querySubTab === 'editor'
      ? querySubTab
      : utilitiesTab;

  const [convertSubTab, setConvertSubTab] = useState<'convert' | 'workflow' | 'ocr-excel'>(
    querySubTab === 'workflow' || querySubTab === 'ocr-excel' ? querySubTab : 'convert'
  );

  const resolvedConvertSubTab: 'convert' | 'workflow' | 'ocr-excel' =
    !isOnline || offlineViewOverride !== null
      ? convertSubTab
      : querySubTab === 'convert' || querySubTab === 'workflow' || querySubTab === 'ocr-excel'
      ? querySubTab
      : convertSubTab;

  const resolvedSettingsSubTab: SettingsTab =
    activeView === 'ai'
      ? 'ai'
      : !isOnline || offlineViewOverride !== null
      ? settingsSubTab
      : querySubTab === 'general' ||
        querySubTab === 'ai' ||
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
      {
        id: 'viewer',
        label: isEn ? 'Viewer & PDF Signer' : 'Xem, Sửa & Ký số',
        icon: Eye,
      },
      {
        id: 'contracts',
        label: isEn ? 'Contract Studio' : 'Bộ Hợp đồng',
        icon: FileSignature,
      },
      {
        id: 'bidding',
        label: isEn ? 'Bidding Tracker' : 'Quản lý Đấu thầu',
        icon: GitBranch,
      },
      {
        id: 'capacity',
        label: t.nav.capacity,
        icon: Briefcase,
      },
      {
        id: 'dispatch',
        label: t.nav.dispatch,
        icon: Inbox,
      },
      {
        id: 'templates',
        label: isEn ? 'Templates (Word/Excel)' : 'Mẫu Word & Excel',
        icon: FileSpreadsheet,
      },
      {
        id: 'compare',
        label: isEn ? 'Compare Docs (Diff)' : 'So sánh văn bản',
        icon: FileDiff,
      },
      {
        id: 'excel',
        label: isEn ? 'Excel Merger & Cleaner' : 'Gộp & Chuẩn hóa Excel',
        icon: Table2,
      },
      { id: 'convert', label: t.nav.convert, icon: ArrowRightLeft },
      { id: 'pdf', label: t.nav.pdf, icon: Scissors },
      { id: 'image', label: t.nav.image, icon: ImageIcon },
      { id: 'utilities', label: t.nav.utilities, icon: Wrench },
      { id: 'library', label: t.nav.library, icon: FolderArchive },
      { id: 'profiles', label: t.nav.profiles, icon: ShieldCheck },
      { id: 'settings', label: t.nav.settings, icon: Settings },
    ],
    [t, isEn]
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

  const handleChangeSidebarMode = useCallback((mode: SidebarMode) => {
    setRailAccountMenuOpen(false);
    setSidebarMode(mode);
    localStorage.setItem('tm_doc_sidebar_mode', mode);
  }, []);

  // Cycle: expanded -> rail -> hidden -> expanded
  const cycleSidebarMode = useCallback(() => {
    setRailAccountMenuOpen(false);
    setSidebarMode((prev) => {
      const next: SidebarMode = prev === 'expanded' ? 'rail' : prev === 'rail' ? 'hidden' : 'expanded';
      localStorage.setItem('tm_doc_sidebar_mode', next);
      return next;
    });
  }, []);

  const handleToggleFocusMode = useCallback(() => {
    setRailAccountMenuOpen(false);
    setFocusMode((prev) => !prev);
  }, []);

  const handleTogglePinDoc = useCallback(
    async (docId: string) => {
      const updated = await toggleDocPin(docId);
      if (updated) {
        await loadWorkspaceData();
      }
    },
    [loadWorkspaceData]
  );

  // Global keyboard shortcuts: Ctrl+\ (toggle sidebar), Alt+Z (Focus/Zen Mode), Esc (exit Focus Mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === '\\') {
        e.preventDefault();
        if (focusMode) {
          setFocusMode(false);
        } else {
          cycleSidebarMode();
        }
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setRailAccountMenuOpen(false);
        setFocusMode((prev) => !prev);
        return;
      }
      if (
        e.key === 'Escape' &&
        focusMode &&
        !commandPaletteOpen &&
        !quickSettingsOpen &&
        !mobileMoreOpen
      ) {
        const hasOpenDialog = document.querySelector('[role="dialog"]');
        if (!hasOpenDialog) {
          setFocusMode(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode, commandPaletteOpen, quickSettingsOpen, mobileMoreOpen, cycleSidebarMode]);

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

    const savedSidebar = localStorage.getItem('tm_doc_sidebar_mode');
    const resolvedSidebar: SidebarMode =
      savedSidebar === 'rail' || savedSidebar === 'hidden' ? savedSidebar : 'expanded';

    if ('serviceWorker' in navigator) {
      if (process.env.NODE_ENV === 'production') {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/' })
          .then((reg) => {
            reg.update().catch(() => undefined);
            scheduleIdleOfflineWarmup();
          })
          .catch(() => undefined);
      } else {
        // In development, unregister any lingering SW so next dev never serves stale chunks or triggers 14-route OOM warmup
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister())))
          .catch(() => undefined);
      }

      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'NOTIFICATION_NAVIGATE' && typeof event.data.url === 'string') {
          try {
            const url = new URL(event.data.url, window.location.origin);
            const v = url.searchParams.get('view') as ViewId | null;
            if (v && VALID_VIEWS.includes(v)) {
              if (!navigator.onLine) {
                setOfflineViewOverride(v);
                window.history.pushState(null, '', v === 'dashboard' ? '/' : `/${v}`);
              } else {
                router.push(v === 'dashboard' ? '/' : `/${v}`);
              }
            }
          } catch {
            // ignore
          }
        }
      });
    }

    // Keep browser Back/Forward buttons working smoothly in offline client-side mode
    const handlePopState = () => {
      if (navigator.onLine) return;
      const seg = window.location.pathname.replace(/^\/+|\/+$/g, '') as ViewId;
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      const nextView: ViewId = seg && VALID_VIEWS.includes(seg) ? seg : 'dashboard';
      setOfflineViewOverride(nextView);
      if (
        nextView === 'settings' &&
        (tab === 'general' ||
          tab === 'ai' ||
          tab === 'storage' ||
          tab === 'backup' ||
          tab === 'pwa' ||
          tab === 'notifications')
      ) {
        setSettingsSubTab(tab);
      }
      if (
        nextView === 'utilities' &&
        (tab === 'text' || tab === 'encode' || tab === 'random' || tab === 'icons' || tab === 'editor')
      ) {
        setUtilitiesTab(tab);
      }
    };
    window.addEventListener('popstate', handlePopState);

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
      settingsSubTab: 'general',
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
        setSidebarMode(resolvedSidebar);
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
          (savedShellOpts.settingsSubTab === 'general' ||
            savedShellOpts.settingsSubTab === 'ai' ||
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
      window.removeEventListener('popstate', handlePopState);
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

  // Smart Auto Cloud Backup scheduler (runs silently only when online, signed in, MongoDB connected, and data changed)
  useEffect(() => {
    if (!ready || !isOnline || !authUser || !mongoStatus.mongoConnected) return;
    let active = true;
    const tick = () => {
      if (!active) return;
      runAutoCloudBackupIfNeeded({ getIdToken }).catch(() => undefined);
    };
    const initialTimer = window.setTimeout(tick, 15_000);
    const intervalId = window.setInterval(tick, 120_000);
    return () => {
      active = false;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [ready, isOnline, authUser, mongoStatus.mongoConnected, getIdToken]);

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
          opts?.subTab === 'spellcheck' ||
          opts?.subTab === 'encode' ||
          opts?.subTab === 'random' ||
          opts?.subTab === 'icons' ||
          opts?.subTab === 'editor')
      ) {
        setUtilitiesTab(opts.subTab);
      }

      if (
        target === 'convert' &&
        (opts?.subTab === 'convert' || opts?.subTab === 'workflow' || opts?.subTab === 'ocr-excel')
      ) {
        setConvertSubTab(opts.subTab);
      } else if (target === 'convert' && !opts?.subTab) {
        setConvertSubTab('convert');
      }

      const nextParams = new URLSearchParams();
      if (target === 'editor' && opts?.docId) nextParams.set('docId', opts.docId);
      if (
        (target === 'library' ||
          target === 'settings' ||
          target === 'utilities' ||
          target === 'convert' ||
          target === 'pdf') &&
        opts?.subTab &&
        !(target === 'convert' && opts.subTab === 'convert')
      ) {
        nextParams.set('tab', opts.subTab);
      }
      const qs = nextParams.toString();
      const href = (target === 'dashboard' ? '/' : `/${target}`) + (qs ? `?${qs}` : '');

      if (target !== activeView) {
        setViewTransitioning(true);
        window.setTimeout(() => setViewTransitioning(false), 200);
      }
      if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        // Pure client-side route switching offline: zero RSC network requests!
        setOfflineViewOverride(target);
        try {
          window.history.pushState(null, '', href);
        } catch {
          // ignore
        }
      } else {
        setOfflineViewOverride(null);
        router.push(href);
      }
      setMobileMoreOpen(false);
    },
    [activeView, isOnline, router]
  );

  const currentNavLabel =
    activeView === 'ai'
      ? t.nav.settings
      : navItems.find((n) => n.id === activeView)?.label || t.nav.dashboard;
  const isSecondaryMobileView =
    activeView === 'viewer' ||
    activeView === 'contracts' ||
    activeView === 'bidding' ||
    activeView === 'capacity' ||
    activeView === 'dispatch' ||
    activeView === 'templates' ||
    activeView === 'compare' ||
    activeView === 'excel' ||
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

      {/* Desktop Linear Glass Sidebar (240px / 80px icon rail, independent scroll) */}
      {!focusMode && sidebarMode !== 'hidden' && (
      <aside
        className={`hidden lg:flex lg:shrink-0 lg:flex-col h-full min-h-0 glass-bar border-r z-30 transition-[width] duration-200 ${
          sidebarMode === 'rail' ? 'lg:w-20' : 'lg:w-60'
        }`}
      >
        <div
          className={`flex min-h-12 h-[calc(3rem+env(safe-area-inset-top,0px))] pwa-header shrink-0 items-center border-b border-slate-200/70 dark:border-white/[0.06] ${
            sidebarMode === 'rail' ? 'justify-center px-2' : 'gap-2.5 px-4'
          }`}
        >
          <HoverPopover
            enabled={sidebarMode === 'rail'}
            label="TM Document"
            description={`v${pkg.version}`}
          >
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              aria-label="TM Document"
              className={`flex items-center text-left rounded-md hover:opacity-90 transition-opacity ${
                sidebarMode === 'rail' ? 'h-8 w-8 justify-center' : 'gap-2.5 min-w-0 flex-1'
              }`}
            >
              <img
                src="/icon.svg"
                alt="TM Document"
                className="h-6 w-6 rounded-md shrink-0"
                referrerPolicy="no-referrer"
              />
              {sidebarMode !== 'rail' && (
                <div className="min-w-0 flex-1 leading-tight">
                  <span className="block text-xs sm:text-sm font-medium tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    TM Document
                  </span>
                  <span className="block font-mono-tabular text-[10px] text-slate-400 dark:text-slate-500">
                    v{pkg.version}
                  </span>
                </div>
              )}
            </button>
          </HoverPopover>
        </div>

        <nav
          className={`flex-1 min-h-0 overflow-y-auto py-3 space-y-0.5 ${
            sidebarMode === 'rail' ? 'px-2' : 'px-2.5'
          }`}
          aria-label={t.nav.mainNavigation}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              activeView === item.id || (item.id === 'settings' && activeView === 'ai');
            return (
              <HoverPopover
                key={item.id}
                enabled={sidebarMode === 'rail'}
                label={item.label}
                fullWidth
              >
                <button
                  type="button"
                  onClick={() => navigate(item.id)}
                  aria-label={item.label}
                  title={sidebarMode === 'rail' ? undefined : item.label}
                  className={`flex w-full items-center rounded-md border text-xs font-normal transition-colors ${
                    sidebarMode === 'rail'
                      ? 'h-8 justify-center'
                      : 'gap-2.5 px-2.5 py-1.5 whitespace-nowrap'
                  } ${
                    active
                      ? 'bg-blue-600/12 dark:bg-blue-500/18 text-blue-700 dark:text-blue-300 border-blue-500/20'
                      : 'text-slate-600 dark:text-slate-400 border-transparent hover:bg-slate-200/50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  {sidebarMode !== 'rail' && <span className="truncate">{item.label}</span>}
                </button>
              </HoverPopover>
            );
          })}

          <div className="pt-2 mt-2 border-t border-slate-200/60 dark:border-white/[0.06]">
            <HoverPopover enabled={sidebarMode === 'rail'} label={t.nav.guide} fullWidth>
              <Link
                href="/guide"
                prefetch={false}
                aria-label={t.nav.guide}
                title={sidebarMode === 'rail' ? undefined : t.nav.guide}
                className={`flex w-full items-center rounded-md border text-xs font-normal text-slate-600 dark:text-slate-400 border-transparent hover:bg-slate-200/50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 transition-colors ${
                  sidebarMode === 'rail'
                    ? 'h-8 justify-center'
                    : 'gap-2.5 px-2.5 py-1.5 whitespace-nowrap'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" />
                {sidebarMode !== 'rail' && <span className="truncate">{t.nav.guide}</span>}
              </Link>
            </HoverPopover>
          </div>
        </nav>

        <div
          className={`shrink-0 border-t border-slate-200/70 dark:border-white/[0.06] ${
            sidebarMode === 'rail' ? 'p-2 space-y-2' : 'p-3 space-y-2.5'
          }`}
        >
          {/* Unified Account & Local-First Status Card */}
          {sidebarMode === 'rail' ? (
            <div className="glass-surface flex items-center justify-center rounded-md p-1.5">
              <HoverPopover
                enabled={!railAccountMenuOpen}
                label={
                  authUser
                    ? authUser.displayName || authUser.email || t.auth.account
                    : isEn
                    ? 'Local Mode'
                    : 'Chế độ cục bộ'
                }
                description={
                  authUser
                    ? authUser.email ||
                      (mongoStatus.mongoConnected
                        ? isEn
                          ? 'Cloud synced'
                          : 'Đã đồng bộ Cloud'
                        : isEn
                        ? 'Google account'
                        : 'Tài khoản Google')
                    : isEn
                    ? 'Backup & Sign in'
                    : 'Sao lưu & Đăng nhập'
                }
              >
                <Popover
                  open={railAccountMenuOpen}
                  onOpenChange={setRailAccountMenuOpen}
                  side="right"
                  align="end"
                  sideOffset={10}
                  widthClass="w-60"
                  className="p-1.5"
                  trigger={
                    <button
                      type="button"
                      className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-slate-200/50 dark:hover:bg-slate-800/60 transition-colors"
                      aria-label={t.auth.openAccount}
                    >
                      {authUser ? (
                        <span className="relative shrink-0">
                          {authUser.photoURL ? (
                            <img
                              src={authUser.photoURL}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="h-7 w-7 rounded-md object-cover shrink-0"
                            />
                          ) : (
                            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-500/12 text-blue-600 dark:text-blue-400">
                              <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                          )}
                          {mongoStatus.mongoConnected && (
                            <span
                              className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                      ) : (
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                          <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  }
                >
                  {(close) => (
                    <div className="space-y-1">
                      {/* Account Summary Header */}
                      <div className="flex items-center gap-2.5 rounded-md px-2 py-2">
                        {authUser ? (
                          <span className="relative shrink-0">
                            {authUser.photoURL ? (
                              <img
                                src={authUser.photoURL}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-8 w-8 rounded-md object-cover shrink-0"
                              />
                            ) : (
                              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-500/12 text-blue-600 dark:text-blue-400">
                                <UserRound className="h-4 w-4" aria-hidden="true" />
                              </span>
                            )}
                            {mongoStatus.mongoConnected && (
                              <span
                                className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                        ) : (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                            <HardDrive className="h-4 w-4" aria-hidden="true" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate leading-tight">
                            {authUser
                              ? authUser.displayName || authUser.email || t.auth.account
                              : isEn
                              ? 'Local Mode'
                              : 'Chế độ cục bộ'}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight">
                            {authUser
                              ? authUser.email ||
                                (isEn ? 'Google account' : 'Tài khoản Google')
                              : isEn
                              ? 'Local-first storage'
                              : 'Lưu trữ cục bộ trên máy'}
                          </p>
                          {authUser && (
                            <p
                              className={`mt-0.5 text-[10px] truncate leading-tight ${
                                mongoStatus.mongoConnected
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              {mongoStatus.mongoConnected
                                ? isEn
                                  ? 'Cloud synced'
                                  : 'Đã đồng bộ Cloud'
                                : isEn
                                ? 'Google account'
                                : 'Tài khoản Google'}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="border-t border-slate-200/70 dark:border-white/[0.06]" />

                      {/* Menu Actions */}
                      <div className="space-y-0.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            close();
                            navigate('settings', { subTab: 'backup' });
                          }}
                          className="flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-xs font-normal text-slate-700 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800/90 dark:hover:text-white transition-colors"
                        >
                          <Archive className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">
                            {isEn ? 'Backup & Account' : 'Sao lưu & Tài khoản'}
                          </span>
                        </button>

                        {authUser ? (
                          <button
                            type="button"
                            onClick={() => {
                              close();
                              signOut().catch(() => undefined);
                            }}
                            className="flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-xs font-normal text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors"
                          >
                            <LogOut className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{isEn ? 'Sign out' : 'Đăng xuất'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={signingIn || !isOnline}
                            onClick={() => {
                              close();
                              signInWithGoogle().catch(() => undefined);
                            }}
                            className="flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-xs font-normal text-blue-600 hover:bg-blue-50/90 dark:text-blue-400 dark:hover:bg-blue-950/40 disabled:opacity-45 transition-colors"
                          >
                            <LogIn className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">
                              {isEn ? 'Sign in with Google' : 'Đăng nhập Google'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </Popover>
              </HoverPopover>
            </div>
          ) : (
            <div className="glass-surface flex items-center gap-2 rounded-md p-2">
              <button
                type="button"
                onClick={() => navigate('settings', { subTab: 'backup' })}
                className="flex flex-1 items-center gap-2.5 min-w-0 text-left rounded-md hover:opacity-90 transition-opacity"
                aria-label={t.auth.openAccount}
                title={
                  authUser
                    ? authUser.email || authUser.displayName || t.auth.account
                    : isEn
                    ? 'Local-first storage & backup settings'
                    : 'Mở cài đặt Sao lưu & Tài khoản'
                }
              >
                {authUser ? (
                  <span className="relative shrink-0">
                    {authUser.photoURL ? (
                      <img
                        src={authUser.photoURL}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-7 w-7 rounded-md object-cover shrink-0"
                      />
                    ) : (
                      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-500/12 text-blue-600 dark:text-blue-400">
                        <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    )}
                    {mongoStatus.mongoConnected && (
                      <span
                        className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                ) : (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                    <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                )}

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate leading-tight">
                    {authUser
                      ? authUser.displayName || authUser.email || t.auth.account
                      : isEn
                      ? 'Local Mode'
                      : 'Chế độ cục bộ'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight">
                    {authUser
                      ? authUser.email ||
                        (mongoStatus.mongoConnected
                          ? isEn
                            ? 'Cloud synced'
                            : 'Đã đồng bộ Cloud'
                          : isEn
                          ? 'Google account'
                          : 'Tài khoản Google')
                      : isEn
                      ? 'Backup & Sign in'
                      : 'Sao lưu & Đăng nhập'}
                  </p>
                </div>
              </button>

              {authUser ? (
                <DropdownActions
                  label={t.auth.openAccount}
                  items={[
                    {
                      id: 'backup-account',
                      label: isEn ? 'Backup & Account' : 'Sao lưu & Tài khoản',
                      icon: Archive,
                      onClick: () => navigate('settings', { subTab: 'backup' }),
                    },
                    {
                      id: 'sign-out',
                      label: isEn ? 'Sign out' : 'Đăng xuất',
                      icon: LogOut,
                      danger: true,
                      onClick: () => {
                        signOut().catch(() => undefined);
                      },
                    },
                  ]}
                />
              ) : (
                <button
                  type="button"
                  disabled={signingIn || !isOnline}
                  onClick={() => {
                    signInWithGoogle().catch(() => undefined);
                  }}
                  className="btn-glass h-7 w-7 p-0 shrink-0 disabled:opacity-45"
                  aria-label={isEn ? 'Sign in with Google' : 'Đăng nhập Google'}
                  title={
                    isEn
                      ? 'Sign in with Google for Cloud Backup'
                      : 'Đăng nhập Google để sao lưu đám mây'
                  }
                >
                  <LogIn className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {sidebarMode === 'rail' ? (
            <div className="flex items-center justify-center gap-1.5 text-slate-400 dark:text-slate-500">
              <HoverPopover enabled side="top" label={isEn ? 'Privacy Policy' : 'Chính sách bảo mật'}>
                <Link
                  href="/privacy"
                  prefetch={false}
                  aria-label={t.nav.privacyShort}
                  className="btn-glass h-6 w-6 p-0"
                >
                  <ShieldCheck className="h-3 w-3" />
                </Link>
              </HoverPopover>
              <HoverPopover enabled side="top" label={isEn ? 'Terms of Service' : 'Điều khoản sử dụng'}>
                <Link
                  href="/terms"
                  prefetch={false}
                  aria-label={t.nav.termsShort}
                  className="btn-glass h-6 w-6 p-0"
                >
                  <Scale className="h-3 w-3" />
                </Link>
              </HoverPopover>
            </div>
          ) : (
            <>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                {isOnline ? t.common.onlineCacheSynced : t.common.offlineLocalMode}
              </p>
              <div className="flex items-center justify-center gap-3 text-[10px] text-slate-400 dark:text-slate-500">
                <Link href="/privacy" prefetch={false} className="hover:text-slate-700 dark:hover:text-slate-300">
                  {t.nav.privacyShort}
                </Link>
                <span aria-hidden="true">·</span>
                <Link href="/terms" prefetch={false} className="hover:text-slate-700 dark:hover:text-slate-300">
                  {t.nav.termsShort}
                </Link>
              </div>
            </>
          )}
        </div>
      </aside>
      )}

      {/* Main Content Shell (independent scroll & min-h-0) */}
      <div className="relative flex flex-1 flex-col min-w-0 min-h-0 h-full">
        {/* Minimal floating exit control in Focus / Zen Mode */}
        {focusMode && (
          <div className="fixed top-[max(0.75rem,env(safe-area-inset-top,0px))] right-[max(0.75rem,env(safe-area-inset-right,0px))] z-40">
            <button
              type="button"
              onClick={() => setFocusMode(false)}
              className="btn-glass h-8 px-2.5 shadow-lg backdrop-blur-md"
              aria-label={isEn ? 'Exit Focus Mode' : 'Thoát chế độ tập trung'}
            >
              <Minimize2 className="h-3.5 w-3.5" />
              <span>{isEn ? 'Exit Focus' : 'Thoát tập trung'}</span>
              <span className="hidden sm:inline font-mono-tabular text-[10px] text-slate-400">
                Esc
              </span>
            </button>
          </div>
        )}

        {/* Compact Linear Glass Header */}
        {!focusMode && (
        <header className="shrink-0 z-20 flex min-h-12 h-[calc(3rem+env(safe-area-inset-top,0px))] pwa-header items-center justify-between gap-2 border-b glass-bar px-3 sm:px-5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              aria-label="TM Document"
              title="TM Document"
              className="flex h-8 w-8 items-center justify-center rounded-md lg:hidden shrink-0 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors"
            >
              <img
                src="/icon.svg"
                alt="TM Document"
                className="h-6 w-6 rounded-md shrink-0"
                referrerPolicy="no-referrer"
              />
            </button>
            <div className="hidden lg:inline-flex shrink-0">
              <HoverPopover
                enabled
                side="bottom"
                label={
                  sidebarMode === 'expanded'
                    ? t.nav.sidebarRailShort
                    : sidebarMode === 'rail'
                    ? t.nav.sidebarHideShort
                    : t.nav.sidebarShowShort
                }
                description="Ctrl+\"
              >
                <button
                  type="button"
                  onClick={cycleSidebarMode}
                  className="btn-glass h-8 w-8 p-0 shrink-0"
                  aria-label={
                    sidebarMode === 'expanded'
                      ? t.nav.sidebarRailShort
                      : sidebarMode === 'rail'
                      ? t.nav.sidebarHideShort
                      : t.nav.sidebarShowShort
                  }
                >
                  {sidebarMode === 'expanded' ? (
                    <PanelLeftClose className="h-3.5 w-3.5" />
                  ) : sidebarMode === 'rail' ? (
                    <PanelLeftDashed className="h-3.5 w-3.5" />
                  ) : (
                    <PanelLeft className="h-3.5 w-3.5" />
                  )}
                </button>
              </HoverPopover>
            </div>
            <div className="hidden sm:flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 whitespace-nowrap shrink-0"
              >
                TM Document
              </button>
              <span className="text-slate-400" aria-hidden="true">/</span>
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 truncate">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* 0. Command Palette quick trigger (Ctrl+K) — icon-only on mobile/tablet */}
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="btn-glass h-8 w-8 p-0 md:w-auto md:px-2.5 shrink-0 text-slate-500 dark:text-slate-400"
              aria-label={isEn ? 'Quick Search (Ctrl+K)' : 'Tìm nhanh (Ctrl+K)'}
              title={isEn ? 'Quick Search & Jump (Ctrl+K)' : 'Tìm & điều hướng nhanh (Ctrl+K)'}
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden md:inline text-[11px] font-mono-tabular">Ctrl+K</span>
            </button>

            {/* 1. Compose primary button — icon-only on mobile (<sm), icon + label on sm+ */}
            <button
              type="button"
              onClick={() => navigate('editor')}
              aria-label={t.common.compose}
              title={t.common.compose}
              className="btn-glass-primary h-8 w-8 p-0 sm:w-auto sm:px-2.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.common.compose}</span>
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

            {/* 3.5 Focus / Zen Mode toggle (Desktop) */}
            <div className="hidden lg:inline-flex shrink-0">
              <HoverPopover
                enabled
                side="bottom"
                label={isEn ? 'Focus / Zen Mode' : 'Chế độ tập trung'}
                description="Alt+Z"
              >
                <button
                  type="button"
                  onClick={handleToggleFocusMode}
                  className="btn-glass h-8 w-8 p-0 shrink-0"
                  aria-label={isEn ? 'Focus / Zen Mode' : 'Chế độ tập trung'}
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              </HoverPopover>
            </div>

            {/* 4. Quick System Settings icon */}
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
        )}

        {/* Non-intrusive offline connectivity bar */}
        {!isOnline && (
          <div className="shrink-0 flex items-center justify-between gap-2 border-b border-amber-200/80 dark:border-amber-900/80 bg-amber-50/90 dark:bg-amber-950/70 px-4 py-1.5 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate font-normal">
                {isEn
                  ? 'Offline Mode Active — Editor, PDF, Image, Converter, Utilities, IndexedDB & .json Backup work locally.'
                  : 'Chế độ ngoại tuyến đang bật — Soạn thảo, PDF, Ảnh, Chuyển đổi, Tiện ích & Sao lưu .json hoạt động bình thường.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate('settings', { subTab: 'pwa' })}
              className="btn-glass h-6 px-2 text-[11px] shrink-0"
            >
              {isEn ? 'Offline status' : 'Chi tiết Offline'}
            </button>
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
                  onTogglePinDoc={handleTogglePinDoc}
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
              {activeView === 'viewer' && (
                <UniversalFileViewerStudio
                  libraryFiles={files}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'contracts' && (
                <ContractStudioView
                  aiProviders={aiProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  isOnline={isOnline}
                  onNavigate={navigate}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'bidding' && (
                <BiddingStudioView
                  aiProviders={aiProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  isOnline={isOnline}
                  onNavigate={navigate}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'capacity' && (
                <CapacityStudioView
                  onNavigate={navigate}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'dispatch' && (
                <DispatchStudioView
                  onNavigate={navigate}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'templates' && (
                <TemplatesView
                  aiProviders={aiProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  isOnline={isOnline}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'compare' && (
                <CompareView docs={docs} onDataChanged={loadWorkspaceData} />
              )}
              {activeView === 'excel' && (
                <ExcelToolsView onDataChanged={loadWorkspaceData} />
              )}
              {activeView === 'convert' && (
                <ConverterStudioView
                  profiles={profiles}
                  aiProviders={aiProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  isOnline={isOnline}
                  activeSubTab={resolvedConvertSubTab}
                  onChangeSubTab={(tab) => navigate('convert', { subTab: tab })}
                  onDataChanged={loadWorkspaceData}
                />
              )}
              {activeView === 'pdf' && (
                <PdfToolsView
                  aiProviders={aiProviders}
                  selectedProviderId={effectiveProviderId}
                  selectedModel={effectiveModel}
                  isOnline={isOnline}
                  initialTab={querySubTab}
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
                    if (!isOnline || offlineViewOverride !== null) {
                      window.history.replaceState(null, '', `/utilities?tab=${tab}`);
                    } else {
                      router.replace(`/utilities?tab=${tab}`, { scroll: false });
                    }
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
                    if (!isOnline || offlineViewOverride !== null) {
                      window.history.replaceState(null, '', `/settings?tab=${tab}`);
                    } else {
                      router.replace(`/settings?tab=${tab}`, { scroll: false });
                    }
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
      {!focusMode && (
      <nav
        aria-label={t.nav.mobileNavigation}
        className="fixed bottom-0 inset-x-0 z-30 lg:hidden glass-bar border-t pwa-bottom-nav"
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
      )}

      {/* Mobile Bottom Sheet for Secondary Tools & Quick Model Selector */}
      <Slideover
        open={mobileMoreOpen}
        onClose={() => setMobileMoreOpen(false)}
        title={t.nav.mobileMoreTitle}
        subtitle={t.nav.mobileMoreSubtitle}
      >
        <div className="space-y-5">
          {/* Account & Local-First Status Card (Mobile/Tablet equivalent of Sidebar footer) */}
          <div className="glass-surface flex items-center justify-between gap-2.5 rounded-md p-2.5">
            <button
              type="button"
              onClick={() => navigate('settings', { subTab: 'backup' })}
              className="flex flex-1 items-center gap-2.5 min-w-0 text-left"
              aria-label={t.auth.openAccount}
            >
              {authUser ? (
                <span className="relative shrink-0">
                  {authUser.photoURL ? (
                    <img
                      src={authUser.photoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 rounded-md object-cover shrink-0"
                    />
                  ) : (
                    <span className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-500/12 text-blue-600 dark:text-blue-400">
                      <UserRound className="h-4 w-4" aria-hidden="true" />
                    </span>
                  )}
                  {mongoStatus.mongoConnected && (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
                      aria-hidden="true"
                    />
                  )}
                </span>
              ) : (
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  <HardDrive className="h-4 w-4" aria-hidden="true" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {authUser
                    ? authUser.displayName || authUser.email || t.auth.account
                    : isEn
                    ? 'Local Mode (IndexedDB)'
                    : 'Chế độ cục bộ (IndexedDB)'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {authUser
                    ? authUser.email ||
                      (mongoStatus.mongoConnected
                        ? isEn
                          ? 'Cloud synced'
                          : 'Đã đồng bộ Cloud'
                        : isEn
                        ? 'Google account'
                        : 'Tài khoản Google')
                    : isEn
                    ? 'Tap to manage backup or sign in'
                    : 'Chạm để sao lưu hoặc đăng nhập Cloud'}
                </p>
              </div>
            </button>

            {authUser ? (
              <button
                type="button"
                onClick={() => {
                  signOut().catch(() => undefined);
                }}
                className="btn-glass-danger h-7 px-2.5 text-xs shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{isEn ? 'Sign out' : 'Thoát'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={signingIn || !isOnline}
                onClick={() => {
                  signInWithGoogle().catch(() => undefined);
                }}
                className="btn-glass-primary h-7 px-2.5 text-xs shrink-0 disabled:opacity-45"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{isEn ? 'Sign in' : 'Đăng nhập'}</span>
              </button>
            )}
          </div>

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
                  {
                    id: 'viewer',
                    label: isEn ? 'Viewer & Signer' : 'Xem, Sửa & Ký số',
                    icon: Eye,
                  },
                  {
                    id: 'contracts',
                    label: isEn ? 'Contract Studio' : 'Bộ Hợp đồng',
                    icon: FileSignature,
                  },
                  {
                    id: 'bidding',
                    label: isEn ? 'Bidding Tracker' : 'Quản lý Đấu thầu',
                    icon: GitBranch,
                  },
                  {
                    id: 'capacity',
                    label: t.nav.capacity,
                    icon: Briefcase,
                  },
                  {
                    id: 'dispatch',
                    label: t.nav.dispatch,
                    icon: Inbox,
                  },
                  {
                    id: 'templates',
                    label: isEn ? 'Templates' : 'Mẫu Word & Excel',
                    icon: FileSpreadsheet,
                  },
                  {
                    id: 'compare',
                    label: isEn ? 'Compare Docs' : 'So sánh văn bản',
                    icon: FileDiff,
                  },
                  {
                    id: 'excel',
                    label: isEn ? 'Excel Cleaner' : 'Gộp & Sạch Excel',
                    icon: Table2,
                  },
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
                  {
                    subTab: 'general',
                    label: isEn ? 'General & Formats' : 'Cài đặt chung',
                    icon: SlidersHorizontal,
                  },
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
              prefetch={false}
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
        sidebarMode={sidebarMode}
        onChangeSidebarMode={handleChangeSidebarMode}
        isOnline={isOnline}
        aiProviders={aiProviders}
        storageProviders={storageProviders}
        selectedProviderId={effectiveProviderId}
        selectedModel={effectiveModel}
        onSelectModel={handleSelectModel}
        onTestAiProvider={handleTestAiProvider}
        onOpenFullSettings={(subTab) => navigate('settings', { subTab: subTab || 'general' })}
        onDataChanged={loadWorkspaceData}
      />

      {/* Global Command Palette (Ctrl+K / Cmd+K) */}
      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        docs={docs}
        themePref={themePref}
        onChangeTheme={handleChangeTheme}
        sidebarMode={sidebarMode}
        onChangeSidebarMode={handleChangeSidebarMode}
        focusMode={focusMode}
        onToggleFocusMode={handleToggleFocusMode}
        authUser={authUser}
        mongoConnected={mongoStatus.mongoConnected}
        isOnline={isOnline}
        signingIn={signingIn}
        onSignIn={() => {
          signInWithGoogle().catch(() => undefined);
        }}
        onSignOut={() => {
          signOut().catch(() => undefined);
        }}
        onNavigate={navigate}
        onOpenExternalPath={(path) => router.push(path)}
      />
    </div>
  );
}
