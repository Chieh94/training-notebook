import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { createRestPush } from '../src/rest-push.mjs';
import { createSupabaseClient } from '../src/supabase.mjs';

const home = 'https://fitness.example/app/index.html';
const gateKey = 'https://fitness.example/app/.rest-push/current';
// 取消後保留截止時間為 null 的紀錄，讓 Service Worker 分得出「已取消」和「還沒寫完」。
const live = receipts => Number.isFinite(receipts.get(gateKey)?.deadline);
function fixture(onChange) {
  const values = new Map(), receipts = new Map(), calls = [];
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const cache = { async put(key, value) { receipts.set(key, await value.json()); }, delete: key => receipts.delete(key) };
  const clock = { ms: 1000 };
  let owner = 'one', subscription = null, counter = 0;
  const manager = {
    async getSubscription() { return subscription; },
    async subscribe(options) {
      assert.equal(options.userVisibleOnly, true);
      assert.equal(options.applicationServerKey.length, 65);
      const endpoint = 'https://web.push.apple.com/' + ++counter;
      subscription = {
        endpoint,
        toJSON: () => ({ endpoint, keys: { p256dh: 'fixture-public', auth: 'fixture-auth' } }),
        async unsubscribe() { subscription = null; return true; },
      };
      return subscription;
    },
  };
  const env = {
    navigator: { userAgent: 'iPhone', standalone: true, onLine: true, serviceWorker: { getRegistration: async () => ({ pushManager: manager }) } },
    Notification: { permission: 'default', async requestPermission() { calls.push(['permission']); return this.permission = 'granted'; } },
    PushManager: class {}, crypto: globalThis.crypto, caches: { open: async () => cache }, document: { baseURI: home },
  };
  const api = {
    getSession: () => owner ? { user: { id: owner } } : null,
    async registerRestPush(id, sub) { calls.push(['register', owner, id, sub.endpoint]); return true; },
    async disableRestPush(id) { calls.push(['disable', id]); return true; },
    async readRestPush() { return { active: true, last_version: 0 }; },
    async setRestPushSchedule(...args) { calls.push(['schedule', ...args]); return true; },
  };
  const retries = [];
  const later = (run, ms) => retries.push({ run, ms });
  const makeClient = () => createRestPush({ storage, api, env, onChange, now: () => clock.ms, later });
  return { retries, client: makeClient(), makeClient, env, api, manager, storage, clock, calls, receipts, login(id) { owner = id; } };
}

test('a changed receipt deadline during the foreground check shows and closes a silent notification', async () => {
  const source = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const receipt = { deviceId: 'device-1', version: 7, deadline: 4000 };
  const calls = [];
  let pushListener, delivered, shownTag;
  const self = {
    addEventListener(type, listener) { if (type === 'push') pushListener = listener; },
    clients: { async matchAll() { receipt.deadline += 30000; return []; } },
    registration: {
      scope: home,
      async showNotification(title, { tag, silent }) {
        calls.push(['show', title, silent]);
        shownTag = tag;
      },
      async getNotifications({ tag }) {
        assert.ok(tag);
        assert.equal(tag, shownTag);
        return [{ tag, close() { calls.push(['close']); } }];
      },
    },
  };
  const cache = { match: async () => Response.json(receipt) };
  runInNewContext(source, { self, caches: { open: async () => cache }, URL, setTimeout, clearTimeout });
  pushListener({
    data: { json: () => ({ type: 'rest-ended', deviceId: receipt.deviceId, version: receipt.version }) },
    waitUntil(promise) { delivered = promise; },
  });
  await delivered;
  assert.equal(receipt.deadline, 34000);
  assert.deepEqual(calls, [['show', '休息提醒已更新', true], ['close']]);
});

test('background delivery requires a signed-in Home Screen app, system permission and a successful registration', async () => {
  const { client, env, api, calls, login } = fixture();
  assert.deepEqual(client.status(), { enabled: false, available: true, reason: '', needsRenewal: false });
  login(null);
  assert.match(client.status().reason, /登入/);
  await assert.rejects(client.enable(), /登入/);
  login('one');
  env.navigator.standalone = false;
  assert.match(client.status().reason, /主畫面/);
  env.navigator.standalone = true;
  env.navigator.userAgent = 'desktop';
  assert.equal(client.status().available, false);
  env.navigator.platform = 'iPhone';
  assert.equal(client.status().available, true);
  env.navigator.userAgent = 'iPhone';
  env.Notification.requestPermission = () => { calls.push(['permission']); return 'denied'; };
  await assert.rejects(client.enable(), /允許通知/);
  assert.deepEqual(calls, [['permission']]);
  env.Notification.permission = 'granted';
  api.registerRestPush = async () => { throw new Error('offline'); };
  await assert.rejects(client.enable());
  assert.equal(client.status().enabled, false);
  assert.equal(await client.schedule(3000), false);
});

test('a workout gesture requests permission synchronously and overlapping timers share one registration', async () => {
  const { client, calls, env } = fixture();
  delete env.PushManager; // Some devices expose the manager only on the registration.
  const permission = Promise.withResolvers();
  env.Notification.requestPermission = () => { calls.push(['permission']); return permission.promise; };
  assert.equal(await client.ensure(), false);
  assert.deepEqual(calls, []);
  const first = client.ensure(true), second = client.ensure(true);
  assert.deepEqual(calls, [['permission']]);
  assert.equal(first, second);
  env.Notification.permission = 'granted'; permission.resolve('granted');
  assert.equal(await first, true);
  assert.equal(await client.ensure(true), true);
  assert.equal(calls.filter(([name]) => name === 'register').length, 1);
});

test('denying or dismissing permission leaves the timer in fallback and further sets do not prompt again', async () => {
  for (const answer of ['denied', 'default']) {
    const { client, calls, env } = fixture();
    env.Notification.requestPermission = () => { calls.push(['permission']); return env.Notification.permission = answer; };
    assert.equal(await client.ensure(true), false);
    assert.equal(await client.ensure(true), false);
    assert.equal(await client.ensure(), false);
    assert.equal(client.deliveryStatus(3000), 'fallback');
    assert.deepEqual(calls, [['permission']]);
    env.Notification.permission = 'granted';
    assert.equal(await client.ensure(), true);
    assert.equal(await client.schedule(3000), true);
  }
});

test('an automatic renewal during sign-out cannot re-register the old owner', async () => {
  const { client, api, calls, login } = fixture();
  await client.ensure(true);
  const entered = Promise.withResolvers(), response = Promise.withResolvers();
  api.disableRestPush = () => { entered.resolve(); return response.promise; };
  const removing = client.disable(); await entered.promise;
  assert.equal(await client.ensure(), false);
  response.resolve(true); await removing;
  assert.equal(await client.ensure(), false);
  login(null); await client.refresh();
  login('one'); assert.equal(await client.ensure(), true);
  assert.equal(calls.filter(([name]) => name === 'register').length, 2);
});

test('schedule, extend, replace and skip use one device, increasing versions and only the current deadline shows ready', async () => {
  const { client, makeClient, calls, receipts } = fixture();
  const activation = client.enable();
  assert.deepEqual(calls, [['permission']]);
  await activation;
  const id = calls[1][2];
  for (const end of [31000, 61000, 41000]) {
    const request = client.schedule(end);
    assert.equal(client.deliveryStatus(end), 'pending');
    assert.equal(await request, true);
    assert.equal(client.deliveryStatus(end), 'ready');
    assert.equal(makeClient().deliveryStatus(end), 'ready');
  }
  assert.equal(client.deliveryStatus(61000), 'fallback');
  assert.deepEqual(receipts.get(gateKey), { deviceId: id, version: 1002, deadline: 41000 });
  assert.equal(await client.cancel(), true);
  assert.equal(live(receipts), false);
  assert.equal(makeClient().deliveryStatus(41000), 'fallback');
  assert.deepEqual(calls.filter(([name]) => name === 'schedule'), [31000,61000,41000,null].map((end,i) =>
    ['schedule', id, 1000 + i, end === null ? null : new Date(end).toISOString()]));
});

test('failed register or local save revokes the new browser subscription and cleans the attempted server registration', async () => {
  for (const failure of ['register', 'save']) {
    const { client, manager, api, storage, calls } = fixture();
    const register = api.registerRestPush;
    if (failure === 'register') api.registerRestPush = async (...args) => { await register(...args); throw new Error('lost response'); };
    else storage.setItem = () => { throw new Error('quota'); };
    await assert.rejects(client.enable());
    const id = calls.find(([name]) => name === 'register')[2];
    assert.deepEqual(calls.at(-1), ['disable', id]);
    assert.equal(await manager.getSubscription(), null);
    assert.equal(client.status().enabled, false);
  }
});

test('foreground audio preserves the acknowledged schedule and its delivery receipt', async () => {
  const { client, makeClient, calls, clock, storage, receipts, login } = fixture();
  await client.enable();
  await client.schedule(2000);
  const receipt = receipts.get(gateKey);
  const { deviceId, version, deadline } = receipt;
  assert.equal(client.matchesDelivery(deviceId, version, deadline), true);
  assert.equal(client.matchesDelivery('another-device', version, deadline), false);
  assert.equal(client.matchesDelivery(deviceId, version + 1, deadline), false);
  assert.equal(client.matchesDelivery(deviceId, version, deadline + 1), false);
  await client.foregroundSounded(deadline);
  clock.ms = deadline;
  await client.foregroundSounded(deadline - 1);
  login('two');
  assert.equal(client.matchesDelivery(deviceId, version, deadline), false);
  await client.foregroundSounded(deadline);
  assert.deepEqual(receipts.get(gateKey), receipt);

  login('one');
  const deviceBefore = storage.getItem('fitness.rest-push.v1');
  await makeClient().foregroundSounded(deadline);
  assert.equal(storage.getItem('fitness.rest-push.v1'), deviceBefore);
  assert.equal(receipts.get(gateKey), receipt);
  assert.equal(calls.filter(([action]) => action === 'schedule').length, 1);

  await client.schedule(3000);
  await client.foregroundSounded(deadline);
  assert.deepEqual(receipts.get(gateKey), { deviceId, version: 2000, deadline: 3000 });
  assert.equal(client.matchesDelivery(deviceId, version, deadline), false);
  await client.cancel(3000);
  clock.ms = 3000;
  await client.foregroundSounded(3000);
  assert.equal(live(receipts), false);
});

test('refreshing an older installation rewrites its current receipt without the old mute marker', async () => {
  const { client, makeClient, storage, receipts } = fixture();
  await client.enable();
  await client.schedule(2000);
  const receipt = receipts.get(gateKey);
  const key = 'fitness.rest-push.v1';
  const oldDevice = JSON.parse(storage.getItem(key));
  storage.setItem(key, JSON.stringify({ ...oldDevice, foregroundSoundedVersion: receipt.version, dirty: true, acknowledged: false }));
  receipts.set(gateKey, { ...receipt, foregroundSounded: true });
  const restored = makeClient();
  await restored.refresh();
  assert.equal(restored.deliveryStatus(2000), 'ready');
  assert.deepEqual(receipts.get(gateKey), receipt);
  assert.deepEqual(JSON.parse(storage.getItem(key)), oldDevice);
});

test('failed register cleanup leaves a newer registration and a switched account untouched', async () => {
  for (const switchAccount of [false, true]) {
    const { client, manager, api, calls, login } = fixture();
    const started = Promise.withResolvers(), ack = Promise.withResolvers();
    const register = api.registerRestPush;
    api.registerRestPush = async (...args) => { await register(...args); started.resolve(); return ack.promise; };
    const first = client.enable();
    await started.promise;
    if (switchAccount) login('two');
    api.registerRestPush = register;
    await client.enable();
    const replacement = await manager.getSubscription();
    const registrations = calls.filter(([name]) => name === 'register');
    ack.reject(new Error('network'));
    await assert.rejects(first);
    assert.equal(await manager.getSubscription(), replacement);
    assert.equal(client.status().enabled, true);
    assert.deepEqual(calls.filter(([name]) => name === 'disable'), switchAccount ? [] : [['disable', registrations[0][2]]]);
  }
});

test('system subscription key rotation even at the same endpoint invalidates the device and prompts renewal', async () => {
  const { client, manager, makeClient, calls, receipts } = fixture();
  await client.enable();
  await client.schedule(9000);
  const live = await manager.getSubscription();
  live.toJSON = () => ({ endpoint: live.endpoint, keys: { p256dh: 'new-key', auth: 'new-auth' } });
  const restored = makeClient();
  await restored.refresh();
  assert.equal(restored.status().needsRenewal, true);
  assert.equal(restored.status().enabled, false);
  assert.equal(restored.deliveryStatus(9000), 'fallback');
  assert.equal(Number.isFinite(receipts.get(gateKey)?.deadline), false);
  assert.equal(await manager.getSubscription(), live);
  assert.equal(calls.at(-1)[0], 'disable');
});

test('offline extension and cancellation replace cached delivery and reconcile only the latest intent on reconnect', async () => {
  const { client, env, calls, receipts } = fixture();
  await client.enable();
  await client.schedule(2500);
  env.navigator.onLine = false;
  assert.equal(await client.schedule(32500), false);
  assert.equal(receipts.get(gateKey).deadline, 32500, '舊版推播晚到時才分得出已延長');
  assert.equal(client.deliveryStatus(32500), 'fallback');
  await client.cancel();
  assert.equal(calls.filter(([name]) => name === 'schedule').length, 1);
  env.navigator.onLine = true;
  await client.refresh();
  assert.deepEqual(calls.at(-1).slice(2), [1002, null]);
  await client.refresh();
  assert.equal(calls.filter(([name]) => name === 'schedule').length, 2);
});

test('server errors keep fallback audio and suppress delayed pushes after the foreground timer rings', async () => {
  const { client, api, clock, calls, receipts } = fixture();
  await client.enable();
  const send = api.setRestPushSchedule;
  api.setRestPushSchedule = async () => { throw new Error('offline'); };
  assert.equal(await client.schedule(2500), false);
  assert.equal(live(receipts), true, '雲端可能已收下，紀錄要留著');
  clock.ms = 2500;
  await client.foregroundSounded(2500);
  api.setRestPushSchedule = send;
  await client.refresh();
  assert.equal(calls.at(-1).at(-1), null);
  assert.equal(live(receipts), false);
});

test('a slow service-worker cache does not delay the schedule RPC; ready requires both receipts', async t => {
  const changes = [];
  const { client, env, calls, receipts } = fixture(() => changes.push(client.deliveryStatus(4000)));
  assert.equal(client.deliveryStatus(4000), 'off');
  await client.enable();
  t.mock.method(Response, 'json', () => { throw Error('static Response.json unavailable'); });
  const open = env.caches.open, cacheOpened = Promise.withResolvers();
  env.caches.open = () => cacheOpened.promise;
  const scheduled = client.schedule(4000);
  assert.equal(calls.at(-1)[0], 'schedule');
  assert.equal(client.deliveryStatus(4000), 'pending');
  cacheOpened.resolve(await open());
  assert.equal(await scheduled, true);
  assert.equal(changes.at(-1), 'ready');
  assert.equal(receipts.get(gateKey).deadline, 4000);
  assert.equal(client.deliveryStatus(5000), 'fallback');
  env.navigator.onLine = false;
  assert.equal(client.deliveryStatus(4000), 'fallback');
  env.navigator.onLine = true;
  env.Notification.permission = 'denied';
  assert.equal(client.deliveryStatus(4000), 'fallback');
});

test('a replaced deadline sends immediately while the old gate is blocked, and only the replacement survives', async () => {
  const { client, env, calls, receipts } = fixture();
  await client.enable();
  await new Promise(resolve => setImmediate(resolve));
  const cache = await env.caches.open(), put = cache.put;
  const writing = Promise.withResolvers(), release = Promise.withResolvers();
  const writes = [];
  cache.put = async (key, value) => {
    const receipt = await value.clone().json();
    writes.push(receipt.deadline);
    if (receipt.deadline === 4000) {
      writing.resolve();
      await release.promise;
      throw Error('stale cache write');
    }
    return put(key, value);
  };
  const original = client.schedule(4000);
  await writing.promise;
  const replacement = client.schedule(5500);
  assert.deepEqual(calls.filter(([action]) => action === 'schedule').map(call => call[2]), [1000, 1001]);
  release.resolve();
  assert.equal(await original, false);
  assert.equal(await replacement, true);
  assert.deepEqual(writes, [4000, 5500]);
  assert.equal(receipts.get(gateKey).deadline, 5500);
  assert.equal(client.deliveryStatus(4000), 'fallback');
  assert.equal(client.deliveryStatus(5500), 'ready');
});

test('a transient gate failure retries the cache once without repeating the RPC', async () => {
  const { client, env, calls, receipts } = fixture();
  await client.enable();
  const cache = await env.caches.open(), put = cache.put;
  let attempts = 0;
  cache.put = async (...args) => {
    if (++attempts === 1) throw Error('cache unavailable');
    return put(...args);
  };
  assert.equal(await client.schedule(4000), true);
  assert.equal(attempts, 2);
  assert.equal(calls.filter(([action]) => action === 'schedule').length, 1);
  assert.equal(receipts.get(gateKey).deadline, 4000);
  assert.equal(client.deliveryStatus(4000), 'ready');
});

test('a persistent gate failure or rejected RPC keeps fallback until a retry publishes the same version', async () => {
  for (const failure of ['cache', 'rejected', 'offline']) {
    const changes = [];
    const { client, env, api, receipts } = fixture(() => changes.push(client.deliveryStatus(4000)));
    await client.enable();
    await new Promise(resolve => setImmediate(resolve));
    const cache = await env.caches.open(), put = cache.put;
    let writes = 0;
    cache.put = async (...args) => {
      writes++;
      if (failure === 'cache') throw Error('cache unavailable');
      return put(...args);
    };
    const sent = [];
    api.setRestPushSchedule = async (...args) => {
      sent.push(args);
      if (failure === 'offline') throw Error('lost connection');
      return failure === 'cache';
    };
    assert.equal(await client.schedule(4000), false);
    assert.ok(writes <= 2);
    assert.equal(changes.at(-1), 'fallback');
    assert.equal(client.deliveryStatus(4000), 'fallback');
    assert.equal(live(receipts), failure !== 'cache');
    cache.put = put;
    api.setRestPushSchedule = async (...args) => { sent.push(args); return true; };
    await client.refresh();
    assert.deepEqual(sent, [sent[0], sent[0]]);
    assert.equal(receipts.get(gateKey).version, sent[0][1]);
    assert.equal(changes.at(-1), 'ready');
    assert.equal(client.deliveryStatus(4000), 'ready');
  }
});

test('a failed overlapping send cannot revoke a successful retry of the same version', async () => {
  for (const firstFailsLast of [true, false]) {
    const { client, api, receipts } = fixture();
    await client.enable();
    const firstResult = Promise.withResolvers(), secondResult = Promise.withResolvers(), retryStarted = Promise.withResolvers();
    api.setRestPushSchedule = () => firstResult.promise;
    const first = client.schedule(4000);
    api.setRestPushSchedule = () => { retryStarted.resolve(); return secondResult.promise; };
    const second = client.refresh();
    await retryStarted.promise;
    if (firstFailsLast) {
      secondResult.resolve(true);
      await second;
      firstResult.reject(Error('old failure'));
      await first;
    } else {
      secondResult.resolve(false);
      await second;
      firstResult.resolve(true);
      await first;
    }
    assert.equal(client.deliveryStatus(4000), 'ready');
    assert.equal(receipts.get(gateKey).deadline, 4000);
  }
});

test('out-of-order acknowledgements cannot restore a skipped, replaced or disabled schedule', async () => {
  for (const next of ['cancel', 'replace', 'disable']) {
    const { client, api, receipts } = fixture();
    await client.enable();
    const sent = Promise.withResolvers(), ack = Promise.withResolvers();
    const normal = api.setRestPushSchedule;
    api.setRestPushSchedule = (...args) => { sent.resolve(); return ack.promise; };
    const first = client.schedule(32000);
    await sent.promise;
    api.setRestPushSchedule = normal;
    if (next === 'replace') await client.schedule(56000);
    else await client[next]();
    ack.resolve(true);
    assert.equal(await first, false);
    assert.equal(client.deliveryStatus(32000), next === 'disable' ? 'off' : 'fallback');
    assert.equal(receipts.get(gateKey)?.deadline, next === 'replace' ? 56000 : null);
  }
});

test('a missed acknowledgement at the foreground deadline invalidates the pending push before a late response can arrive', async () => {
  const { client, api, clock, receipts } = fixture();
  await client.enable();
  const sent = Promise.withResolvers(), ack = Promise.withResolvers();
  const normal = api.setRestPushSchedule;
  api.setRestPushSchedule = () => { sent.resolve(); return ack.promise; };
  const request = client.schedule(1600);
  await sent.promise;
  api.setRestPushSchedule = normal;
  clock.ms = 1600;
  await client.foregroundSounded(1600);
  ack.resolve(true);
  assert.equal(await request, false);
  await client.refresh();
  assert.equal(live(receipts), false);
});

test('extending or skipping a replaced timer in another window leaves the latest device deadline intact', async () => {
  const { client, makeClient, receipts } = fixture();
  await client.enable();
  await client.schedule(3500);
  const second = makeClient();
  await second.schedule(8000);
  assert.equal(await client.schedule(33500, 3500), false);
  assert.equal(await client.cancel(3500), false);
  assert.equal(receipts.get(gateKey).deadline, 8000);
  assert.equal(second.deliveryStatus(8000), 'ready');
});

test('expired server subscriptions turn the switch off, prompt renewal after reload and rotate the endpoint', async () => {
  const { client, makeClient, api, calls, receipts } = fixture();
  await client.enable();
  await client.schedule(3500);
  api.readRestPush = async () => ({ active: false, last_version: 1000 });
  await client.refresh();
  const restored = makeClient();
  assert.equal(restored.status().enabled, false);
  assert.equal(restored.status().needsRenewal, true);
  assert.match(restored.status().reason, /下次計時/);
  assert.equal(await restored.schedule(4500), false);
  assert.equal(restored.deliveryStatus(3500), 'fallback');
  await restored.enable();
  assert.equal(restored.status().needsRenewal, false);
  const endpoints = calls.filter(([name]) => name === 'register').map(call => call[3]);
  assert.equal(new Set(endpoints).size, 2);
  assert.equal(live(receipts), false);
});

test('sign-out or another login cannot inherit the device preference, late acknowledgement or endpoint', async () => {
  const { client, api, login, calls, receipts } = fixture();
  await client.enable();
  const sent = Promise.withResolvers(), ack = Promise.withResolvers();
  api.setRestPushSchedule = () => { sent.resolve(); return ack.promise; };
  const first = client.schedule(4500);
  await sent.promise;
  login('two');
  await client.refresh();
  assert.equal(client.status().enabled, false);
  assert.equal(live(receipts), false);
  assert.equal(await client.schedule(5000), false);
  await client.enable();
  ack.resolve(true);
  assert.equal(await first, false);
  assert.equal(client.deliveryStatus(4500), 'fallback');
  const registrations = calls.filter(([name]) => name === 'register');
  assert.notEqual(registrations[0][2], registrations[1][2]);
  assert.notEqual(registrations[0][3], registrations[1][3]);
});

test('offline disabling unsubscribes locally and retries the authenticated disable after reconnection', async () => {
  const { client, env, calls, manager } = fixture();
  await client.enable();
  env.navigator.onLine = false;
  await client.disable();
  assert.equal(client.status().enabled, false);
  assert.equal(await manager.getSubscription(), null);
  assert.equal(calls.some(([name]) => name === 'disable'), false);
  env.navigator.onLine = true;
  await client.refresh();
  await client.refresh();
  assert.equal(calls.filter(([name]) => name === 'disable').length, 1);
});

test('rest push RPCs use the existing authenticated Supabase client and explicit owner filter', async () => {
  const session = { user: { id: 'A', email: 'a@example.com' }, access_token: 'A-token', refresh_token: 'refresh', expires_at: 9999999999 };
  const calls = [];
  const api = createSupabaseClient({
    storage: { getItem: () => JSON.stringify(session) },
    fetchImpl: async (url, opts) => {
      calls.push({ url: new URL(url), opts });
      return Response.json(url.includes('subscriptions?') ? [{ active: true, last_version: 10 }] : true);
    },
  });
  await api.registerRestPush('D', { endpoint: 'https://web.push.apple.com/example' });
  await api.setRestPushSchedule('D', 10, null);
  assert.deepEqual(await api.readRestPush('D'), { active: true, last_version: 10 });
  await api.disableRestPush('D');
  for (const { opts } of calls) assert.equal(opts.headers.Authorization, 'Bearer A-token');
  assert.deepEqual(calls.map(({ url }) => url.pathname), [
    '/rest/v1/rpc/register_rest_push', '/rest/v1/rpc/set_rest_push_schedule', '/rest/v1/rest_push_subscriptions', '/rest/v1/rpc/disable_rest_push',
  ]);
  assert.deepEqual(JSON.parse(calls[1].opts.body), { p_device_id: 'D', p_version: 10, p_deadline: null });
  assert.equal(calls[2].url.searchParams.get('user_id'), 'eq.A');
});

async function deliverPush({ receipt, deviceId = 'device-1', version = 7 }) {
  const source = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const shown = [];
  let listener, done;
  const self = {
    addEventListener(type, run) { if (type === 'push') listener = run; },
    clients: { matchAll: async () => [] },
    registration: {
      scope: home,
      async showNotification(title, { tag, silent }) { shown.push({ title, tag, silent, closed: false, close() { this.closed = true; } }); },
      getNotifications: async ({ tag }) => shown.filter(notice => notice.tag === tag),
    },
  };
  const cache = { match: async () => receipt && Response.json(receipt) };
  runInNewContext(source, { self, caches: { open: async () => cache }, URL, setTimeout, clearTimeout });
  listener({ data: { json: () => ({ type: 'rest-ended', deviceId, version }) }, waitUntil(promise) { done = promise; } });
  await done;
  return shown.map(({ title, silent, closed }) => [title, silent, closed]);
}

test('P449 切走時紀錄還沒寫完（缺少或較舊）仍通知；已取消、已換新或別的登記才當過期', async () => {
  const valid = [['休息結束', false, false]], stale = [['休息提醒已更新', true, true]];
  const base = { deviceId: 'device-1', version: 7, deadline: 4000 };
  assert.deepEqual(await deliverPush({ receipt: base }), valid);
  assert.deepEqual(await deliverPush({ receipt: undefined }), valid);
  assert.deepEqual(await deliverPush({ receipt: { ...base, version: 6 } }), valid);
  assert.deepEqual(await deliverPush({ receipt: { ...base, version: 6, deadline: null } }), valid);
  assert.deepEqual(await deliverPush({ receipt: { ...base, version: 8 } }), stale);
  assert.deepEqual(await deliverPush({ receipt: { ...base, version: 8, deadline: null } }), stale);
  assert.deepEqual(await deliverPush({ receipt: { ...base, deadline: null } }), stale);
  assert.deepEqual(await deliverPush({ receipt: { ...base, deviceId: 'device-2' } }), stale);
});

test('P449 雲端已收下但回應遺失時仍通知；之後略過或關閉推播，遲到的通知不顯示', async () => {
  for (const next of ['none', 'cancel', 'disable']) {
    const { client, api, receipts } = fixture();
    await client.enable();
    let accepted;
    api.setRestPushSchedule = async (deviceId, version) => { accepted ??= { deviceId, version }; throw Error('reply lost'); };
    assert.equal(await client.schedule(91000), false);
    if (next !== 'none') await client[next]();
    const [[title]] = await deliverPush({ receipt: receipts.get(gateKey), ...accepted });
    assert.equal(title, next === 'none' ? '休息結束' : '休息提醒已更新', next);
  }
});

test('P449 第一次啟用後，紀錄還沒寫完也不會被舊登記的紀錄擋掉', async () => {
  const { client, env, calls, receipts } = fixture();
  receipts.set(gateKey, { deviceId: 'old-device', version: 99, deadline: null });
  await client.enable();
  const cache = await env.caches.open();
  cache.put = () => new Promise(() => {});
  void client.schedule(91000);
  const [, deviceId, version] = calls.at(-1);
  assert.deepEqual(await deliverPush({ receipt: receipts.get(gateKey), deviceId, version }), [['休息結束', false, false]]);
});

test('P449 排程沒送到時在倒數期間自動重送，成功、略過或到時就停', async () => {
  const setup = async () => {
    const parts = fixture();
    await parts.client.enable();
    const sent = [];
    parts.api.setRestPushSchedule = async (...args) => { sent.push(args); if (parts.down) throw Error('weak signal'); return true; };
    parts.down = true;
    await parts.client.schedule(91000);
    assert.equal(parts.retries.length, 1);
    const run = async () => { parts.retries.at(-1).run(); await new Promise(resolve => setImmediate(resolve)); };
    return { parts, sent, run };
  };
  const ok = await setup();
  await ok.run();
  assert.equal(ok.parts.retries.length, 2);
  ok.parts.down = false;
  await ok.run();
  assert.equal(ok.parts.client.deliveryStatus(91000), 'ready');
  assert.equal(new Set(ok.sent.map(args => args[1])).size, 1);
  assert.equal(ok.parts.retries.length, 2);

  const skipped = await setup();
  await skipped.parts.client.cancel();
  const count = skipped.sent.length;
  await skipped.run();
  assert.equal(skipped.sent.length, count);

  const late = await setup();
  late.parts.clock.ms = 91000;
  await late.run();
  assert.equal(late.sent.length, 1);

  const limit = await setup();
  for (let i = 0; i < 10; i++) await limit.run();
  assert.equal(limit.parts.retries.length, 5);
});
