// 更新靜態資源後執行 node tools/cache-version.mjs --write；不清除任何 IndexedDB 或既有快取。
const CACHE_NAME = 'training-notebook-abd9ce4d21d5b1a2e8db36e33eca4e67252c85b41ad472dcb6a569d4ffe2c473';
const ASSETS = [
  './', './index.html', './styles.css', './src/app.mjs', './src/i18n.mjs', './src/i18n-app.mjs', './src/i18n-plan.mjs', './src/i18n-settings.mjs', './src/i18n-cloud.mjs', './src/core.mjs', './src/library.mjs',
  './src/storage.mjs', './src/pwa.mjs', './src/history.mjs', './src/plates.mjs', './src/rest.mjs', './src/plan-drag.mjs', './src/supabase.mjs', './src/sync.mjs', './src/cloud-ui.mjs', './src/settings.mjs', './manifest.webmanifest',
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
