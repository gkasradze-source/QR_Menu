/* Keeps the last menu a guest opened, so a re-scan works with a weak or no connection. */
const PAGES = 'qm-pages-v1';
const STATIC = 'qm-static-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api') || url.pathname.startsWith('/staff')) return;
  if (req.mode === 'navigate') {
    // network first; fall back to the stored copy of this menu
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put(url.pathname, copy)); }
      return res;
    }).catch(() => caches.open(PAGES).then((c) => c.match(url.pathname)).then((r) => r || new Response('Offline', { status: 503 }))));
    return;
  }
  if (url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/media/')) {
    // immutable files: cache first
    e.respondWith(caches.open(STATIC).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }))));
  }
});
