// 更新靜態資源後執行 node tools/cache-version.mjs --write；不清除任何 IndexedDB 或既有快取。
const CACHE_NAME = 'training-notebook-a0bb4b723c61fde12b0c6d81c72fc641d97325438f1d64e071530e04c6ef297e';
// 重畫已發布的圖時，請換檔名或升級圖檔快取名稱。
const FIGURES_CACHE = 'training-notebook-figures-v1';
const ASSETS = [
  './', './index.html', './styles.css', './src/app.mjs', './src/i18n.mjs', './src/i18n-app.mjs', './src/i18n-plan.mjs', './src/i18n-settings.mjs', './src/i18n-cloud.mjs', './src/core.mjs', './src/library.mjs',
  './src/storage.mjs', './src/pwa.mjs', './src/history.mjs', './src/plates.mjs', './src/rest.mjs', './src/plan-drag.mjs', './src/supabase.mjs', './src/sync.mjs', './src/cloud-ui.mjs', './src/settings.mjs', './manifest.webmanifest',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './src/exercise-figures.mjs',
  './figures/low-bar-squat-1.svg', './figures/low-bar-squat-2.svg', './figures/low-bar-squat-3.svg', './figures/low-bar-squat-thumb.svg',
  './figures/romanian-deadlift-1.svg', './figures/romanian-deadlift-2.svg', './figures/romanian-deadlift-3.svg', './figures/romanian-deadlift-thumb.svg',
  './figures/db-bulgarian-split-squat-1.svg', './figures/db-bulgarian-split-squat-2.svg', './figures/db-bulgarian-split-squat-3.svg', './figures/db-bulgarian-split-squat-thumb.svg',
  './figures/hanging-knee-raise-1.svg', './figures/hanging-knee-raise-2.svg', './figures/hanging-knee-raise-3.svg', './figures/hanging-knee-raise-thumb.svg',
  './figures/bench-press-1.svg', './figures/bench-press-2.svg', './figures/bench-press-3.svg', './figures/bench-press-thumb.svg',
  './figures/pull-up-1.svg', './figures/pull-up-2.svg', './figures/pull-up-3.svg', './figures/pull-up-thumb.svg',
  './figures/incline-db-press-1.svg', './figures/incline-db-press-2.svg', './figures/incline-db-press-3.svg', './figures/incline-db-press-thumb.svg',
  './figures/chest-supported-row-1.svg', './figures/chest-supported-row-2.svg', './figures/chest-supported-row-3.svg', './figures/chest-supported-row-thumb.svg',
  './figures/deadlift-1.svg', './figures/deadlift-2.svg', './figures/deadlift-3.svg', './figures/deadlift-thumb.svg',
  './figures/anderson-front-squat-1.svg', './figures/anderson-front-squat-2.svg', './figures/anderson-front-squat-3.svg', './figures/anderson-front-squat-thumb.svg',
  './figures/leg-curl-1.svg', './figures/leg-curl-2.svg', './figures/leg-curl-3.svg', './figures/leg-curl-thumb.svg',
  './figures/single-arm-farmer-carry-1.svg', './figures/single-arm-farmer-carry-2.svg', './figures/single-arm-farmer-carry-3.svg', './figures/single-arm-farmer-carry-thumb.svg',
  './figures/standing-press-1.svg', './figures/standing-press-2.svg', './figures/standing-press-3.svg', './figures/standing-press-thumb.svg',
  './figures/single-arm-kb-rack-carry-1.svg', './figures/single-arm-kb-rack-carry-2.svg', './figures/single-arm-kb-rack-carry-3.svg', './figures/single-arm-kb-rack-carry-thumb.svg',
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
    if (request.url.startsWith(new URL('./figures/', self.registration.scope).href)) {
      const figures = await caches.open(FIGURES_CACHE);
      const figure = await figures.match(request);
      if (figure) return figure;
      const response = await fetch(request);
      if (response.status === 200) await figures.put(request, response.clone());
      return response;
    }
    if (request.mode === 'navigate') return cache.match(new URL('./index.html', self.registration.scope));
    return fetch(request);
  })());
});
