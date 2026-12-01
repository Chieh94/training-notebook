// 更新靜態資源後執行 node tools/cache-version.mjs --write；不清除任何 IndexedDB 或既有快取。
const CACHE_NAME = 'training-notebook-fedc150fe47cafc62c8378fd20b84203f4ddea02a9e5469edaf51e1678aa105e';
const ASSETS = [
  './', './index.html', './styles.css', './src/app.mjs', './src/core.mjs', './src/library.mjs',
  './src/storage.mjs', './src/pwa.mjs', './src/history.mjs', './src/plates.mjs', './src/rest.mjs', './src/supabase.mjs', './src/sync.mjs', './src/cloud-ui.mjs', './src/settings.mjs', './manifest.webmanifest',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(
    ASSETS.map(asset => new Request(new URL(asset, self.registration.scope), { cache: 'reload' })),
  )));
});
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('message', event => {
  if (event.data?.type === 'APPLY_UPDATE') self.skipWaiting();
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: false });
    if (cached) return cached;
    if (request.mode === 'navigate') return cache.match(new URL('./index.html', self.registration.scope));
    return fetch(request);
  })());
});
