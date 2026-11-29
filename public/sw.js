const CACHE_VERSION = 'tm-document-v4';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const PAGE_CACHE = `${CACHE_VERSION}-pages`;
const API_CACHE = `${CACHE_VERSION}-api`;

const PRECACHE_ASSETS = [
  '/icon.svg',
  '/icon-maskable.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/favicon.ico',
  '/manifest.webmanifest',
  '/api/pdf-worker',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith('tm-document-') &&
                ![STATIC_CACHE, PAGE_CACHE, API_CACHE].includes(key)
            )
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
  if (url.origin !== self.location.origin) return;

  // Never cache AI task endpoints, provider tests, or health probes
  if (
    url.pathname.startsWith('/api/v1/ai/') ||
    url.pathname.startsWith('/api/v1/providers/') ||
    url.pathname === '/api/v1/health'
  ) {
    return;
  }

  // Stale-While-Revalidate for read-only API capabilities/profiles
  if (url.pathname.startsWith('/api/v1/')) {
    event.respondWith(
      caches.open(API_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.status === 200) {
              cache.put(request, res.clone());
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
    return;
  }

  // Cache-First ONLY for immutable icons, images, fonts, TinyMCE assets, and the PDF.js worker
  if (
    url.pathname === '/api/pdf-worker' ||
    url.pathname.startsWith('/api/tinymce/') ||
    url.pathname.match(/\.(svg|png|ico|jpg|jpeg|webp|woff2?)$/)
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (response && response.status === 200) {
            cache.put(request, response.clone());
          }
          return response;
        } catch {
          return cached || new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // Network-First with Cache Fallback for Next.js JS/CSS bundles so updates never serve stale chunks
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.match(/\.(css|js|mjs)$/)
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (response && response.status === 200) {
            cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cached = await cache.match(request);
          return cached || new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // Network-First with Cache Fallback for navigation pages
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(PAGE_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const root = await caches.match('/');
          return (
            root ||
            new Response(
              '<!doctype html><html lang="vi"><meta charset="utf-8"><title>tm-document (Offline)</title><body style="font-family:system-ui;padding:2rem;background:#090d16;color:#f8fafc"><h1>tm-document</h1><p>Offline mode active. Cached workspace data will load once available.</p></body></html>',
              { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
            )
          );
        })
    );
  }
});

// Push notification listener
self.addEventListener('push', (event) => {
  let payload = {
    title: 'tm-document',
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
    await self.registration.showNotification(title || 'tm-document', {
      body: body || '',
      icon: '/pwa-192x192.png',
      badge: '/favicon-32x32.png',
      tag: tag || 'tm-doc-auto',
      data: { url: url || '/' },
    });
  }
});
