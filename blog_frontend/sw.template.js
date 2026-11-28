const CACHE = 'myblog-static-__BUILD_VERSION__';
self.addEventListener('message', event => {
  if (event.data?.type === 'ACTIVATE_UPDATE') self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('myblog-static-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      !url.pathname.startsWith('/assets/') || request.headers.has('Authorization') ||
      !['script', 'style', 'font'].includes(request.destination)) return;
  event.respondWith((async () => {
    try {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type === 'basic' && !/private|no-store/i.test(response.headers.get('Cache-Control') || '')) {
        try { await cache.put(request, response.clone()); } catch {}
      }
      return response;
    } catch { return fetch(request); }
  })());
});
