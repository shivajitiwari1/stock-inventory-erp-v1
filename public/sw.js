// Makes the ERP installable and shows a clear page when there is no connection.
// Only the two public files below are ever stored. Company pages and API replies
// must never be cached: devices are shared and sign-out cannot be trusted to clear them.
const CACHE = 'erp-offline-v1';
const OFFLINE = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll([OFFLINE, '/pwa-192.png'].map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('erp-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode === 'navigate' && request.method === 'GET') {
    event.respondWith(fetch(request).catch(async () => (await caches.match(OFFLINE)) || Response.error()));
  } else if (new URL(request.url).pathname === '/pwa-192.png') {
    event.respondWith(fetch(request).catch(async () => (await caches.match('/pwa-192.png')) || Response.error()));
  }
});
