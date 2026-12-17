/* Lowf Library PWA Service Worker — fast shell caching + safe offline reading */
const SHELL_CACHE = 'lowf-shell-v2';
const DATA_CACHE = 'lowf-data-v2';
const SHELL_ASSETS = [
  '/',
  '/lowf.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/icons.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== DATA_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept Admin, Auth, User private data, Orders, Payments, or Uploads
  if (
    url.pathname.startsWith('/admin') ||
    url.pathname.startsWith('/api/admin') ||
    url.pathname.startsWith('/api/auth') ||
    url.pathname.startsWith('/api/me') ||
    url.pathname.startsWith('/api/user-data') ||
    url.pathname.startsWith('/api/orders') ||
    url.pathname.startsWith('/api/payments') ||
    url.pathname.startsWith('/api/uploads') ||
    url.pathname.startsWith('/api/submissions') ||
    url.pathname.endsWith('/download') ||
    url.pathname.startsWith('/api/reader/annotations') ||
    url.pathname.startsWith('/api/reader/vocabulary')
  ) {
    return;
  }

  // Network-first with offline fallback for HTML navigation & public catalog/book detail
  if (
    req.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/lowf.html' ||
    url.pathname === '/api/bootstrap' ||
    url.pathname.startsWith('/api/books/')
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(DATA_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/lowf.html') : undefined))
        )
    );
    return;
  }

  // Stale-while-revalidate for static CSS/JS/images/icons
  if (/\.(?:css|js|svg|png|jpg|jpeg|webp|woff2?)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          const networkFetch = fetch(req)
            .then((res) => {
              if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
              return res;
            })
            .catch(() => cached);
          return cached || networkFetch;
        })
      )
    );
  }
});
