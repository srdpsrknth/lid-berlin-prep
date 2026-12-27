// VERSION and FILES are filled in by scripts/build.mjs.
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = `lid-${VERSION}`;

self.addEventListener('install', (e) => {
  // All or nothing: the app only counts as offline-ready once every file is stored.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('lid-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true }) ?? (e.request.mode === 'navigate' ? await c.match('./') : undefined);
    return hit ?? fetch(e.request);
  }));
});
