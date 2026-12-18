'use client';

export const OFFLINE_CACHE_VERSION = 'tm-document-v7';
const PAGE_CACHE = `${OFFLINE_CACHE_VERSION}-pages`;
const STATIC_CACHE = `${OFFLINE_CACHE_VERSION}-static`;
const API_CACHE = `${OFFLINE_CACHE_VERSION}-api`;
const WARMUP_STORAGE_KEY = `tm_doc_offline_warmed_${OFFLINE_CACHE_VERSION}`;

export interface OfflineRouteItem {
  path: string;
  labelVi: string;
  labelEn: string;
}

export const OFFLINE_APP_ROUTES: OfflineRouteItem[] = [
  { path: '/', labelVi: 'Tổng quan', labelEn: 'Dashboard' },
  { path: '/editor', labelVi: 'Soạn thảo & Thể thức', labelEn: 'Editor & Style' },
  { path: '/viewer', labelVi: 'Xem & Sửa trực tiếp', labelEn: 'Viewer & Signer' },
  { path: '/contracts', labelVi: 'Hợp đồng & Biên bản', labelEn: 'Contract Studio' },
  { path: '/bidding', labelVi: 'Quy trình Đấu thầu', labelEn: 'Bidding Tracker' },
  { path: '/capacity', labelVi: 'Hồ sơ Năng lực', labelEn: 'Contractor Capacity' },
  { path: '/dispatch', labelVi: 'Sổ Công văn Đến / Đi', labelEn: 'Dispatch Book' },
  { path: '/templates', labelVi: 'Mẫu Word & Excel', labelEn: 'Word & Excel Templates' },
  { path: '/compare', labelVi: 'So sánh văn bản', labelEn: 'Compare Documents' },
  { path: '/excel', labelVi: 'Gộp & Chuẩn hóa Excel', labelEn: 'Excel Merger & Cleaner' },
  { path: '/convert', labelVi: 'Chuyển đổi tài liệu', labelEn: 'Converter' },
  { path: '/pdf', labelVi: 'Công cụ PDF', labelEn: 'PDF Tools' },
  { path: '/image', labelVi: 'Studio Ảnh', labelEn: 'Image Studio' },
  { path: '/utilities', labelVi: 'Tiện ích mở rộng', labelEn: 'Utilities' },
  { path: '/library', labelVi: 'Thư viện & Nhật ký', labelEn: 'Library & Logs' },
  { path: '/profiles', labelVi: 'Bộ quy chuẩn VN', labelEn: 'VN Profiles' },
  { path: '/settings', labelVi: 'Cài đặt & Sao lưu', labelEn: 'Settings & Backup' },
  { path: '/guide', labelVi: 'Hướng dẫn', labelEn: 'Guide' },
];

const OFFLINE_CORE_ASSETS = [
  '/manifest.webmanifest',
  '/api/pdf-worker',
  '/icon.svg',
  '/icon-maskable.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/apple-touch-icon-167x167.png',
  '/apple-touch-icon-152x152.png',
  '/favicon.ico',
];

const OFFLINE_PUBLIC_APIS = ['/api/v1/icons?collection=lucide&limit=48'];

export interface OfflineReadinessStatus {
  supported: boolean;
  swActive: boolean;
  cachedRoutePaths: string[];
  totalRoutes: number;
  hasPdfWorker: boolean;
  totalCacheEntries: number;
  persistentStorage: boolean;
  ready: boolean;
  lastWarmedAt: string | null;
}

export interface OfflineWarmProgress {
  done: number;
  total: number;
  cached: number;
  failed: number;
  currentItem: string;
}

function collectCurrentPageStaticUrls(): string[] {
  if (typeof document === 'undefined' || typeof window === 'undefined') return [];
  const origin = window.location.origin;
  const urls = new Set<string>();

  document.querySelectorAll<HTMLScriptElement>('script[src]').forEach((el) => {
    try {
      const u = new URL(el.src, origin);
      if (u.origin === origin && u.pathname.startsWith('/_next/static/')) {
        urls.add(u.pathname + u.search);
      }
    } catch {
      // ignore invalid URLs
    }
  });

  document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]').forEach((el) => {
    try {
      const u = new URL(el.href, origin);
      if (u.origin === origin && u.pathname.startsWith('/_next/static/')) {
        urls.add(u.pathname + u.search);
      }
    } catch {
      // ignore invalid URLs
    }
  });

  return Array.from(urls);
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function getOfflineReadiness(): Promise<OfflineReadinessStatus> {
  const totalRoutes = OFFLINE_APP_ROUTES.length;
  if (typeof window === 'undefined' || !('caches' in window)) {
    return {
      supported: false,
      swActive: false,
      cachedRoutePaths: [],
      totalRoutes,
      hasPdfWorker: false,
      totalCacheEntries: 0,
      persistentStorage: false,
      ready: false,
      lastWarmedAt: null,
    };
  }

  let swActive = false;
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      swActive = Boolean(reg?.active);
    } catch {
      swActive = false;
    }
  }

  let persistentStorage = false;
  if (navigator.storage?.persisted) {
    try {
      persistentStorage = await navigator.storage.persisted();
    } catch {
      persistentStorage = false;
    }
  }

  const cachedRouteSet = new Set<string>();
  let hasPdfWorker = false;
  let totalCacheEntries = 0;

  try {
    const keys = await caches.keys();
    for (const key of keys) {
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      totalCacheEntries += reqs.length;
      for (const req of reqs) {
        try {
          const pathname = new URL(req.url).pathname;
          if (pathname === '/api/pdf-worker') hasPdfWorker = true;
          if (OFFLINE_APP_ROUTES.some((r) => r.path === pathname)) {
            cachedRouteSet.add(pathname);
          }
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }

  let lastWarmedAt: string | null = null;
  try {
    lastWarmedAt = window.localStorage.getItem(WARMUP_STORAGE_KEY);
  } catch {
    lastWarmedAt = null;
  }

  const cachedRoutePaths = Array.from(cachedRouteSet);
  const ready = swActive && cachedRoutePaths.includes('/') && hasPdfWorker;

  return {
    supported: true,
    swActive,
    cachedRoutePaths,
    totalRoutes,
    hasPdfWorker,
    totalCacheEntries,
    persistentStorage,
    ready,
    lastWarmedAt,
  };
}

export async function warmOfflineCache(
  onProgress?: (progress: OfflineWarmProgress) => void
): Promise<{ cached: number; failed: number; total: number; persistentStorage: boolean }> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { cached: 0, failed: 0, total: 0, persistentStorage: false };
  }

  const persistentStorage = await requestPersistentStorage();
  const pageUrls = OFFLINE_APP_ROUTES.map((r) => r.path);
  const staticUrls = Array.from(new Set([...OFFLINE_CORE_ASSETS, ...collectCurrentPageStaticUrls()]));
  const apiUrls = [...OFFLINE_PUBLIC_APIS];

  const queue: Array<{ cacheName: string; url: string }> = [
    ...pageUrls.map((url) => ({ cacheName: PAGE_CACHE, url })),
    ...staticUrls.map((url) => ({ cacheName: STATIC_CACHE, url })),
    ...apiUrls.map((url) => ({ cacheName: API_CACHE, url })),
  ];

  const total = queue.length;
  let done = 0;
  let cached = 0;
  let failed = 0;

  // Cache sequentially in small batches of 3 to stay gentle on mobile & low-RAM browsers
  const batchSize = 3;
  for (let i = 0; i < queue.length; i += batchSize) {
    const batch = queue.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (item) => {
        try {
          const cache = await caches.open(item.cacheName);
          const response = await fetch(item.url, { credentials: 'same-origin' });
          if (response && response.ok) {
            await cache.put(item.url, response.clone());
            cached++;
          } else {
            failed++;
          }
        } catch {
          failed++;
        } finally {
          done++;
          onProgress?.({ done, total, cached, failed, currentItem: item.url });
        }
      })
    );
  }

  if (cached > 0) {
    try {
      window.localStorage.setItem(WARMUP_STORAGE_KEY, new Date().toISOString());
    } catch {
      // ignore
    }
  }

  return { cached, failed, total, persistentStorage };
}

let warmupScheduled = false;

export function clearOfflineWarmupMarker(): void {
  warmupScheduled = false;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(WARMUP_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Automatically caches the offline workspace shell in the background once per SW version
 * when the browser is online, so offline mode works seamlessly without manual setup.
 */
export function scheduleIdleOfflineWarmup(): void {
  if (process.env.NODE_ENV !== 'production') return;
  if (warmupScheduled || typeof window === 'undefined') return;
  if (!navigator.onLine || !('caches' in window)) return;

  try {
    if (window.localStorage.getItem(WARMUP_STORAGE_KEY)) {
      return;
    }
  } catch {
    // proceed
  }

  warmupScheduled = true;
  const run = () => {
    if (!navigator.onLine) return;
    warmOfflineCache().catch(() => undefined);
  };

  const idleWindow = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof idleWindow.requestIdleCallback === 'function') {
    idleWindow.requestIdleCallback(run, { timeout: 5000 });
  } else {
    globalThis.setTimeout(run, 2500);
  }
}
