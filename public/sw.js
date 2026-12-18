const CACHE_VERSION = 'tm-document-v7';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const PAGE_CACHE = `${CACHE_VERSION}-pages`;
const RSC_CACHE = `${CACHE_VERSION}-rsc`;
const FONT_CACHE = `${CACHE_VERSION}-fonts`;
const API_CACHE = `${CACHE_VERSION}-api`;

const ACTIVE_CACHES = [STATIC_CACHE, PAGE_CACHE, RSC_CACHE, FONT_CACHE, API_CACHE];

const PRECACHE_ASSETS = [
  '/icon.svg',
  '/icon-maskable.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/apple-touch-icon-167x167.png',
  '/apple-touch-icon-152x152.png',
  '/favicon.ico',
  '/manifest.webmanifest',
  '/api/pdf-worker',
];

const PRECACHE_PAGES = ['/', '/?source=pwa'];

const PUBLIC_CACHEABLE_API_PREFIXES = ['/api/v1/icons', '/api/v1/capabilities'];

const NEVER_CACHE_API_PREFIXES = [
  '/api/v1/ai/',
  '/api/v1/auth/',
  '/api/v1/backups',
  '/api/v1/contracts',
  '/api/v1/providers/',
  '/api/v1/health',
];

function isPublicCacheableApi(pathname) {
  return PUBLIC_CACHEABLE_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isNeverCacheApi(pathname) {
  return NEVER_CACHE_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isRscRequest(request, url) {
  return (
    request.headers.get('RSC') === '1' ||
    request.headers.get('Next-Router-State-Tree') !== null ||
    url.searchParams.has('_rsc')
  );
}

function normalizeRscCacheKey(url) {
  const clean = new URL(url.toString());
  clean.searchParams.delete('_rsc');
  return clean.toString();
}

async function safeCachePut(cache, key, response) {
  if (!response || (response.status !== 200 && response.type !== 'opaque')) return;
  try {
    await cache.put(key, response.clone());
  } catch {
    // Ignore quota or transient cache write errors
  }
}

async function precacheList(cacheName, urls) {
  const cache = await caches.open(cacheName);
  let cached = 0;
  let failed = 0;
  await Promise.all(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (res && res.ok) {
          await cache.put(url, res.clone());
          cached++;
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    })
  );
  return { cached, failed };
}

function buildOfflineFallbackHtml() {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TM Document — Chế độ ngoại tuyến</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0b1120; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; padding: 1.5rem; }
    .card { max-width: 420px; width: 100%; background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(148, 163, 184, 0.2); border-radius: 12px; padding: 1.5rem; }
    h1 { margin: 0 0 0.5rem; font-size: 1rem; font-weight: 500; }
    p { margin: 0 0 1rem; font-size: 0.8125rem; line-height: 1.5; color: #94a3b8; }
    .actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    a, button { display: inline-flex; align-items: center; justify-content: center; height: 32px; padding: 0 12px; border-radius: 6px; font-size: 0.75rem; text-decoration: none; cursor: pointer; border: 1px solid rgba(148, 163, 184, 0.25); background: rgba(30, 41, 59, 0.9); color: #f8fafc; }
    .primary { background: #2563eb; border-color: #2563eb; }
  </style>
</head>
<body>
  <div class="card">
    <h1>TM Document — Đang ngoại tuyến</h1>
    <p>Trang này chưa được lưu sẵn vào bộ đệm ngoại tuyến. Bạn có thể quay về Trang chủ đã lưu sẵn hoặc thử tải lại khi có mạng.</p>
    <div class="actions">
      <a class="primary" href="/">Mở Trang chủ Offline</a>
      <button type="button" onclick="location.reload()">Thử tải lại</button>
    </div>
  </div>
</body>
</html>`;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      precacheList(STATIC_CACHE, PRECACHE_ASSETS),
      precacheList(PAGE_CACHE, PRECACHE_PAGES),
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('tm-document-') && !ACTIVE_CACHES.includes(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 0. NetworkOnly bypass for Firebase Auth Reverse Proxy & Google OAuth endpoints
  // (NEVER intercept or cache /__/auth/*, /__/firebase/*, accounts.google.com, or Firebase Auth APIs)
  if (
    url.pathname.startsWith('/__/auth') ||
    url.pathname.startsWith('/__/firebase') ||
    url.hostname === 'accounts.google.com' ||
    url.hostname === 'apis.google.com' ||
    url.hostname === 'identitytoolkit.googleapis.com' ||
    url.hostname === 'securetoken.googleapis.com' ||
    url.hostname.endsWith('.firebaseapp.com') ||
    url.hostname.endsWith('.web.app')
  ) {
    return;
  }

  // 1. Cache-First for Google Fonts so typography renders cleanly offline
  if (
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          await safeCachePut(cache, request, response);
          return response;
        } catch {
          return cached || new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // 2. Never cache authenticated, AI, or health-probe APIs
  if (isNeverCacheApi(url.pathname)) {
    return;
  }

  // 3. Stale-While-Revalidate ONLY for public read-only APIs (e.g. icons catalog)
  if (isPublicCacheableApi(url.pathname)) {
    event.respondWith(
      caches.open(API_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then(async (res) => {
            await safeCachePut(cache, request, res);
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise || new Response('{"icons":[],"total":0}', {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );
    return;
  }

  // Do not intercept any other /api/* requests except local static workers/assets below
  if (
    url.pathname.startsWith('/api/') &&
    url.pathname !== '/api/pdf-worker' &&
    !url.pathname.startsWith('/api/tinymce/')
  ) {
    return;
  }

  // 4. Cache-First for immutable icons, images, fonts, manifest, TinyMCE assets, and PDF.js worker
  if (
    url.pathname === '/api/pdf-worker' ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname.startsWith('/api/tinymce/') ||
    url.pathname.match(/\.(svg|png|ico|jpg|jpeg|webp|woff2?|ttf|wasm)$/)
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          await safeCachePut(cache, request, response);
          return response;
        } catch {
          return cached || new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // 5. Network-First with Cache Fallback for Next.js static chunks & JS/CSS bundles
  if (url.pathname.startsWith('/_next/static/') || url.pathname.match(/\.(css|js|mjs)$/)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          await safeCachePut(cache, request, response);
          return response;
        } catch {
          const cached = await cache.match(request);
          return cached || new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // 6. Network-First with normalized Cache Fallback for Next.js App Router RSC requests
  if (isRscRequest(request, url)) {
    const cacheKey = normalizeRscCacheKey(url);
    event.respondWith(
      caches.open(RSC_CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (response && response.status === 200) {
            await safeCachePut(cache, cacheKey, response);
          }
          return response;
        } catch {
          const cached = await cache.match(cacheKey);
          if (cached) return cached;
          return new Response('', { status: 503 });
        }
      })
    );
    return;
  }

  // 7. Network-First with smart pathname + root shell Cache Fallback for page navigations
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.open(PAGE_CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (response && response.status === 200) {
            await safeCachePut(cache, request, response);
            // Also store under clean pathname so query-string variants (?tab=backup, ?docId=...) resolve offline
            if (url.search) {
              await safeCachePut(cache, url.pathname, response);
            }
          }
          return response;
        } catch {
          const exact = await cache.match(request);
          if (exact) return exact;
          const byPathname = await cache.match(url.pathname);
          if (byPathname) return byPathname;
          const root = await cache.match('/');
          if (root) return root;
          return new Response(buildOfflineFallbackHtml(), {
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        }
      })
    );
  }
});

// Push notification listener
self.addEventListener('push', (event) => {
  let payload = {
    title: 'TM Document',
    body: 'Bạn có cập nhật mới từ Studio văn bản.',
    url: '/',
    tag: 'tm-document-push',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/favicon-32x32.png',
      tag: payload.tag,
      data: { url: payload.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'NOTIFICATION_NAVIGATE', url: targetUrl });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('message', async (event) => {
  const { data } = event;
  if (!data || !data.type) return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CLEAR_CACHES') {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage({ ok: true });
    }
    return;
  }

  if (data.type === 'WARM_OFFLINE_CACHE') {
    const pages = Array.isArray(data.pages) ? data.pages : [];
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const apis = Array.isArray(data.apis) ? data.apis : [];
    const [pRes, aRes, apiRes] = await Promise.all([
      precacheList(PAGE_CACHE, pages),
      precacheList(STATIC_CACHE, assets),
      precacheList(API_CACHE, apis),
    ]);
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage({
        ok: true,
        cached: pRes.cached + aRes.cached + apiRes.cached,
        failed: pRes.failed + aRes.failed + apiRes.failed,
        version: CACHE_VERSION,
      });
    }
    return;
  }

  if (data.type === 'GET_CACHE_STATS') {
    const keys = await caches.keys();
    let entries = 0;
    for (const key of keys) {
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      entries += reqs.length;
    }
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage({ cacheCount: keys.length, entries, version: CACHE_VERSION });
    }
    return;
  }

  if (data.type === 'SHOW_NOTIFICATION') {
    const { title, body, url, tag } = data.payload || {};
    await self.registration.showNotification(title || 'TM Document', {
      body: body || '',
      icon: '/pwa-192x192.png',
      badge: '/favicon-32x32.png',
      tag: tag || 'tm-doc-auto',
      data: { url: url || '/' },
    });
  }
});
