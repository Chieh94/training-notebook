// 更新靜態資源後執行 node tools/cache-version.mjs --write；不清除 IndexedDB，啟用新版時只刪舊版程式快取。
const CACHE_NAME = 'training-notebook-c481dbd65e293eef7c6073ae9401be48108ae041cffb544237c24accc9d506ab';
// 重畫已發布的圖時，請換檔名或升級圖檔快取名稱。
const FIGURES_CACHE = 'training-notebook-figures-v1';
// 首頁 ./ 不另存，導覽請求一律回 index.html。
const ASSETS = [
  './src/plans.mjs', './src/plan-switch.mjs', './src/plan-templates.mjs', './src/plan-days.mjs', './src/lift-targets.mjs',
  './src/session-card-settings.mjs', './src/card-measures.mjs', './src/progress.mjs', './src/update.mjs', './src/history-editor.mjs', './index.html',
  './styles.css', './src/app.mjs', './src/i18n.mjs', './src/i18n-exercises.mjs', './src/i18n-app.mjs', './src/i18n-plan.mjs',
  './src/i18n-settings.mjs', './src/i18n-cloud.mjs', './src/core.mjs', './src/library.mjs', './src/storage.mjs', './src/pwa.mjs',
  './src/history.mjs', './src/plates.mjs', './src/rest.mjs', './src/plan-drag.mjs', './src/supabase.mjs', './src/sync.mjs',
  './src/cloud-ui.mjs', './src/settings.mjs', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './src/exercise-figures.mjs', './src/progression.mjs', './src/progression-ui.mjs', './src/bodyweight.mjs', './src/plan-equipment.mjs', './src/rest-push.mjs',
  './src/rest-push-key.mjs', './src/rest-bell.mjs', './src/home-guide.mjs', './src/training-groups.mjs', './src/archive.mjs', './src/retention.mjs', './src/merge.mjs', './src/rescue.mjs', './src/drafts.mjs', './src/differences.mjs',
  './src/wake-lock.mjs', './src/theme.mjs', './src/unit-fix.mjs', './src/plan-overview.mjs', './src/plan-import.mjs', './src/review.mjs', './src/estimate.mjs',
  './src/strength.mjs', './src/strength-standards.mjs', './src/home-growth.mjs', './src/rank-styles.mjs',
  './src/achievements.mjs', './src/achievement-icons.mjs', './src/achievements-ui.mjs', './src/i18n-achievements.mjs',
  './src/recent-sessions.mjs', './src/set-times.mjs', './src/plan-versions.mjs', './src/flash.mjs',
  './icons/badges/medal-0.webp', './icons/badges/medal-1.webp', './icons/badges/medal-2.webp', './icons/badges/medal-3.webp', './icons/badges/medal-4.webp', './icons/badges/medal-5.webp', './icons/badges/medal-once.webp', './icons/badges/trophy-body-0.webp', './icons/badges/trophy-body.webp', './icons/badges/trophy-explorer-0.webp', './icons/badges/trophy-explorer.webp',
];
// 預設課表動作圖放不分版的圖檔快取，發布新版時不必重抓。
const PRECACHED_FIGURES = [
  './figures/low-bar-squat-1.svg', './figures/low-bar-squat-2.svg', './figures/low-bar-squat-3.svg',
  './figures/romanian-deadlift-1.svg', './figures/romanian-deadlift-2.svg', './figures/romanian-deadlift-3.svg',
  './figures/db-bulgarian-split-squat-1.svg', './figures/db-bulgarian-split-squat-2.svg', './figures/db-bulgarian-split-squat-3.svg',
  './figures/hanging-knee-raise-1.svg', './figures/hanging-knee-raise-2.svg', './figures/hanging-knee-raise-3.svg',
  './figures/bench-press-1.svg', './figures/bench-press-2.svg', './figures/bench-press-3.svg',
  './figures/pull-up-1.svg', './figures/pull-up-2.svg', './figures/pull-up-3.svg',
  './figures/incline-db-press-1.svg', './figures/incline-db-press-2.svg', './figures/incline-db-press-3.svg',
  './figures/inverted-row-1.svg', './figures/inverted-row-2.svg', './figures/inverted-row-3.svg',
  './figures/deadlift-1.svg', './figures/deadlift-2.svg', './figures/deadlift-3.svg',
  './figures/anderson-front-squat-1.svg', './figures/anderson-front-squat-2.svg', './figures/anderson-front-squat-3.svg',
  './figures/leg-curl-1.svg', './figures/leg-curl-2.svg', './figures/leg-curl-3.svg',
  './figures/single-arm-farmer-carry-1.svg', './figures/single-arm-farmer-carry-2.svg', './figures/single-arm-farmer-carry-3.svg',
  './figures/standing-press-1.svg', './figures/standing-press-2.svg', './figures/standing-press-3.svg',
  './figures/single-arm-kb-rack-carry-1.svg', './figures/single-arm-kb-rack-carry-2.svg', './figures/single-arm-kb-rack-carry-3.svg',
];
// 每檔內容雜湊由 tools/cache-version.mjs 寫入；與前版相同的檔直接從前版快取複製，只下載有改的檔。
const ASSET_VERSIONS = {"./src/plans.mjs":"62236d660d8f0fb8","./src/plan-switch.mjs":"75268b54a65b8381","./src/plan-templates.mjs":"30734251d7d7b5fd","./src/plan-days.mjs":"69d582657fd33da7","./src/lift-targets.mjs":"13a43d5e8bea19ad","./src/session-card-settings.mjs":"94d9da4fa3b59080","./src/card-measures.mjs":"cbb5c0c9af0ae4a9","./src/progress.mjs":"05b316657c8e8937","./src/update.mjs":"d7ed1abb79fcbbe3","./src/history-editor.mjs":"6d4ced6c890cbb94","./index.html":"022ad4f10e7cb593","./styles.css":"65cc609a6ba495e3","./src/app.mjs":"71aef08b7887c6d7","./src/i18n.mjs":"7c036fc435ed785e","./src/i18n-exercises.mjs":"d97f89fbaad7b977","./src/i18n-app.mjs":"0d22165733757c30","./src/i18n-plan.mjs":"0cdf4623d3d0c007","./src/i18n-settings.mjs":"c8b201cb20f654df","./src/i18n-cloud.mjs":"1c4ddc73f90c1921","./src/core.mjs":"29454a2282a6adfa","./src/library.mjs":"a90617995131d2c5","./src/storage.mjs":"0752547961d5219e","./src/pwa.mjs":"4f4f16c5649d198a","./src/history.mjs":"45436a3fa10ace2d","./src/plates.mjs":"35bc9419ed11f27d","./src/rest.mjs":"6bdd6c45d3b3aa70","./src/plan-drag.mjs":"0f20d953492f0ad3","./src/supabase.mjs":"5d907867fc5d9151","./src/sync.mjs":"6c1d38ff7ffc6012","./src/cloud-ui.mjs":"38c349214d179dcd","./src/settings.mjs":"d3062a11a6365e32","./manifest.webmanifest":"4dd3362fa86fd461","./icons/icon.svg":"331713a47a109701","./icons/icon-192.png":"7cc7fa7f4f76bb01","./icons/icon-512.png":"b028791acf295903","./src/exercise-figures.mjs":"0ca177cdaf0e5473","./src/progression.mjs":"b3777e5ffdb03d53","./src/progression-ui.mjs":"93870536366c42a8","./src/bodyweight.mjs":"19a761c0adc4dd7f","./src/plan-equipment.mjs":"325ed390fb0e7e78","./src/rest-push.mjs":"c59ee879e800d088","./src/rest-push-key.mjs":"681b2fd90dcc4fc4","./src/rest-bell.mjs":"bfb20470f3ec4f21","./src/home-guide.mjs":"ccf5c7512dad5867","./src/training-groups.mjs":"9d50b9e20ed18b1b","./src/archive.mjs":"c75d07fa3257f279","./src/retention.mjs":"10dbe59390ecbbf8","./src/merge.mjs":"99f4fd7643e641db","./src/rescue.mjs":"d81d5e526f60e728","./src/drafts.mjs":"a87394d4697e23f9","./src/differences.mjs":"260cb5ee03092873","./src/wake-lock.mjs":"2c188cc1826669e7","./src/theme.mjs":"c081f0db30800549","./src/unit-fix.mjs":"daa04109f8a1ed77","./src/plan-overview.mjs":"63ec978c2e6864c0","./src/plan-import.mjs":"91a82ac87b6e7311","./src/review.mjs":"c9fd78b1f99cf7cc","./src/estimate.mjs":"fdb21d5338c3d7b6","./src/strength.mjs":"ef3fc556aa145124","./src/strength-standards.mjs":"6d4ec8df3866a2bf","./src/home-growth.mjs":"f391ff1ffe405fbf","./src/rank-styles.mjs":"f297fbf8ebb29778","./src/achievements.mjs":"0955b91f2a7f75d7","./src/achievement-icons.mjs":"7d5996dc1959b626","./src/achievements-ui.mjs":"728deaaed2a40fc4","./src/i18n-achievements.mjs":"a84e7b4a7ea201e6","./src/recent-sessions.mjs":"2c0705cbc794b193","./src/set-times.mjs":"bdb6bbf07296edda","./src/plan-versions.mjs":"f66233c19336c73e","./src/flash.mjs":"c829f78e5daadd5b","./icons/badges/medal-0.webp":"803cdf7407d10887","./icons/badges/medal-1.webp":"78f95b68d4ccbcc9","./icons/badges/medal-2.webp":"d59b760ac63ee0a8","./icons/badges/medal-3.webp":"b97cdc105707e876","./icons/badges/medal-4.webp":"aa77f865e4c92248","./icons/badges/medal-5.webp":"6e5103bd49bc2c6f","./icons/badges/medal-once.webp":"2b0cc593b53e12c2","./icons/badges/trophy-body-0.webp":"34c0fca329c6a5d8","./icons/badges/trophy-body.webp":"42325be6cf1a98d7","./icons/badges/trophy-explorer-0.webp":"804af7b4dc83f105","./icons/badges/trophy-explorer.webp":"40e4ac47a265592e"};
const VERSIONS_KEY = './.asset-versions';
async function previousVersions() {
  const found = [];
  for (const name of await caches.keys()) {
    if (name === CACHE_NAME || name === FIGURES_CACHE || !name.startsWith('training-notebook-')) continue;
    const cache = await caches.open(name);
    const saved = await cache.match(new URL(VERSIONS_KEY, self.registration.scope));
    if (!saved) continue;
    try { found.push({ cache, versions: await saved.json() }); } catch { /* 損壞的紀錄就當作沒有前版。 */ }
  }
  return found;
}
async function storeAsset(cache, asset, previous) {
  const url = new URL(asset, self.registration.scope);
  const version = ASSET_VERSIONS[asset];
  for (const old of previous) {
    if (!version || old.versions[asset] !== version) continue;
    const kept = await old.cache.match(url);
    if (kept) return cache.put(url, kept);
  }
  const response = await fetch(new Request(url, { cache: 'reload' }));
  if (!response.ok) throw new TypeError(`無法下載 ${asset}（${response.status}）`);
  await cache.put(url, response);
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const previous = await previousVersions();
    await Promise.all(ASSETS.map(asset => storeAsset(cache, asset, previous)));
    await cache.put(new URL(VERSIONS_KEY, self.registration.scope), new Response(JSON.stringify(ASSET_VERSIONS),
      { headers: { 'Content-Type': 'application/json' } }));
    const figures = await caches.open(FIGURES_CACHE);
    const missing = [];
    for (const figure of PRECACHED_FIGURES) {
      const url = new URL(figure, self.registration.scope);
      if (!await figures.match(url)) missing.push(url);
    }
    await figures.addAll(missing);
  })());
});
// 只刪舊版程式快取；IndexedDB、圖檔快取與休息提醒快取都不動。
const OLD_VERSION = /^training-notebook-[0-9a-f]{64}$/;
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const figuresPrefix = new URL('./figures/', self.registration.scope).href;
    const figures = await caches.open(FIGURES_CACHE);
    for (const name of await caches.keys()) {
      if (name === CACHE_NAME || !OLD_VERSION.test(name)) continue;
      // 舊版快取裡的動作圖先搬到圖檔快取，換掉預設課表後斷網仍看得到。
      const old = await caches.open(name);
      for (const request of await old.keys()) {
        if (!request.url.startsWith(figuresPrefix) || await figures.match(request)) continue;
        const response = await old.match(request);
        if (response) await figures.put(request, response);
      }
      await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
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
      return response && await response.json();
    }
    // 只有較新的版本或已取消才算過期；紀錄缺少或較舊，代表切走時還沒寫完，仍要提醒。
    function isStale(receipt) {
      if (!receipt) return false;
      if (receipt.deviceId !== reminder.deviceId || receipt.version > reminder.version) return true;
      return receipt.version === reminder.version && !Number.isFinite(receipt.deadline);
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
    if (isStale(current)) return dismissStaleReminder();
    const matched = current?.version === reminder.version;
    const silent = matched && await askForegroundPage(current.deadline);
    const latest = await readReceipt();
    if (isStale(latest) || (matched && latest?.deadline !== current.deadline)) return dismissStaleReminder();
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
