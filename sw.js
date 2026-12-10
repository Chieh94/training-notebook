// 更新靜態資源後執行 node tools/cache-version.mjs --write；不清除任何 IndexedDB 或既有快取。
const CACHE_NAME = 'training-notebook-557d36133e1e995272121ac7be79ce52c2890be2aa292a24d483cd6763e152be';
// 重畫已發布的圖時，請換檔名或升級圖檔快取名稱。
const FIGURES_CACHE = 'training-notebook-figures-v1';
const ASSETS = [
  './src/session-card-settings.mjs', './src/card-measures.mjs', './src/progress.mjs', './src/update.mjs', './src/history-editor.mjs',
  './', './index.html', './styles.css', './src/app.mjs', './src/i18n.mjs', './src/i18n-exercises.mjs', './src/i18n-app.mjs', './src/i18n-plan.mjs', './src/i18n-settings.mjs', './src/i18n-cloud.mjs', './src/core.mjs', './src/library.mjs',
  './src/storage.mjs', './src/pwa.mjs', './src/history.mjs', './src/plates.mjs', './src/rest.mjs', './src/plan-drag.mjs', './src/supabase.mjs', './src/sync.mjs', './src/cloud-ui.mjs', './src/settings.mjs', './manifest.webmanifest',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './src/exercise-figures.mjs',
  './src/progression.mjs', './src/progression-ui.mjs', './src/bodyweight.mjs', './src/plan-equipment.mjs',
  './src/rest-push.mjs', './src/rest-push-key.mjs', './src/rest-bell.mjs', './src/home-guide.mjs', './src/training-groups.mjs',
  './figures/low-bar-squat-1.svg', './figures/low-bar-squat-2.svg', './figures/low-bar-squat-3.svg', './figures/low-bar-squat-thumb.svg',
  './figures/romanian-deadlift-1.svg', './figures/romanian-deadlift-2.svg', './figures/romanian-deadlift-3.svg', './figures/romanian-deadlift-thumb.svg',
  './figures/db-bulgarian-split-squat-1.svg', './figures/db-bulgarian-split-squat-2.svg', './figures/db-bulgarian-split-squat-3.svg', './figures/db-bulgarian-split-squat-thumb.svg',
  './figures/hanging-knee-raise-1.svg', './figures/hanging-knee-raise-2.svg', './figures/hanging-knee-raise-3.svg', './figures/hanging-knee-raise-thumb.svg',
  './figures/bench-press-1.svg', './figures/bench-press-2.svg', './figures/bench-press-3.svg', './figures/bench-press-thumb.svg',
  './figures/pull-up-1.svg', './figures/pull-up-2.svg', './figures/pull-up-3.svg', './figures/pull-up-thumb.svg',
  './figures/incline-db-press-1.svg', './figures/incline-db-press-2.svg', './figures/incline-db-press-3.svg', './figures/incline-db-press-thumb.svg',
  './figures/inverted-row-1.svg', './figures/inverted-row-2.svg', './figures/inverted-row-3.svg', './figures/inverted-row-thumb.svg',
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
self.addEventListener('push', event => {
  let reminder;
  try { reminder = event.data?.json(); } catch { return; }
  if (reminder?.type !== 'rest-ended' || typeof reminder.deviceId !== 'string' ||
      !Number.isSafeInteger(reminder.version) || reminder.version <= 0) return;
  event.waitUntil((async () => {
    const cache = await caches.open('fitness-rest-push-delivery-v1');
    const key = new URL('./.rest-push/current', self.registration.scope);
    async function readReceipt() {
      const response = await cache.match(key);
      const receipt = response && await response.json();
      if (receipt?.deviceId === reminder.deviceId && receipt.version === reminder.version &&
          Number.isFinite(receipt.deadline)) return receipt;
    }
    async function dismissStaleReminder() {
      // A late duplicate must never replace or close a valid rest-ended notification.
      const tag = `stale-rest-${reminder.deviceId}-${reminder.version}`;
      await self.registration.showNotification('休息提醒已更新', { tag, silent: true });
      const notices = await self.registration.getNotifications({ tag });
      for (const notice of notices) {
        if (notice.tag === tag) notice.close();
      }
    }
    const isForeground = client => client?.visibilityState === 'visible' && client.focused === true;
    function askForegroundPage(deadline) {
      return new Promise(resolve => {
        let channel, finished = false;
        const finish = played => {
          if (finished) return;
          finished = true;
          clearTimeout(timeout);
          channel?.port1.close();
          resolve(played);
        };
        const timeout = setTimeout(() => finish(false), 250);
        Promise.resolve().then(() => self.clients.matchAll({ type: 'window' })).then(windows => {
          const page = windows.find(isForeground);
          if (finished || !page) return finish(false);
          channel = new MessageChannel();
          channel.port1.onmessage = async event => {
            if (finished || event.data !== true) return finish(false);
            try {
              // The user may lock the phone or leave the app during the exchange.
              const latest = await self.clients.get(page.id);
              finish(isForeground(latest) && latest.id === page.id);
            } catch { finish(false); }
          };
          channel.port1.onmessageerror = () => finish(false);
          page.postMessage({ type: 'rest-notification-sound', deviceId: reminder.deviceId,
            version: reminder.version, deadline }, [channel.port2]);
        }).catch(() => finish(false));
      });
    }
    const current = await readReceipt();
    if (!current) return dismissStaleReminder();
    const silent = await askForegroundPage(current.deadline);
    const latest = await readReceipt();
    if (latest?.deadline !== current.deadline) return dismissStaleReminder();
    await self.registration.showNotification('休息結束', {
      icon: new URL('./icons/icon-192.png', self.registration.scope).href,
      tag: `rest-${reminder.deviceId}-${reminder.version}`,
      silent,
    });
  })());
});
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
      const response = await fetch(request).catch(() => null);
      if (response?.status === 200) {
        await figures.put(request, response.clone());
        return response;
      }
      // 換出預設課表的動作圖可能只存在前版 App 的快取，斷網仍可讀取。
      return (await caches.match(request)) ?? response ?? Response.error();
    }
    if (request.mode === 'navigate') return cache.match(new URL('./index.html', self.registration.scope));
    return fetch(request);
  })());
});
