/* Keeps the last menu a guest opened, so a re-scan works with a weak or no connection. */
const PAGES = 'qm-pages-v1';
const STATIC = 'qm-static-v2';
const STATIC_MAX = 300; // photos and fonts kept for offline use; the oldest go first
function trim(c) {
  return c.keys().then((keys) => Promise.all(keys.slice(0, Math.max(0, keys.length - STATIC_MAX)).map((k) => c.delete(k))));
}
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('qm-static-') && n !== STATIC).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api')) return;
  if (req.mode === 'navigate') {
    // network first; fall back to the stored copy of this menu
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put(url.pathname, copy)); }
      return res;
    }).catch(() => caches.open(PAGES).then((c) => c.match(url.pathname)).then((r) => r || new Response('Offline', { status: 503 }))));
    return;
  }
  if (url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/media/') || url.pathname.startsWith('/assets/')) {
    // immutable files (the page's versioned styles and script too): cache first, trimmed to the newest STATIC_MAX
    e.respondWith(caches.open(STATIC).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { c.put(req, res.clone()).then(() => trim(c)); }
      return res;
    }))));
  }
});
