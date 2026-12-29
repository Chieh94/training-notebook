import { VAPID_PUBLIC_KEY } from './rest-push-key.mjs';

// The device registration and its schedule receipt stay outside the training backup.
const storageKey = 'fitness.rest-push.v1';
const signedOut = '請先登入同步帳號。';
const homeScreen = '請從 iPhone 主畫面開啟 App。';
const unsupported = '此裝置無法使用螢幕鎖定推播。';
const denied = '請在系統設定允許通知。';
const offline = '目前離線，休息結束時使用 App 內短音。';
const expired = '下次計時會重新連接通知。';
// 訊號不穩時排程可能沒送到；倒數期間隔一段時間再送。
const RETRY_WAITS = [2000, 4000, 8000, 15000, 30000];
const failed = '無法啟用螢幕鎖定推播，請稍後再試。';

function browserStorage() { try { return globalThis.localStorage; } catch { return null; } }

function publicKeyBytes() {
  return Uint8Array.from(atob(VAPID_PUBLIC_KEY.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
}

function subscriptionIdentity(subscription) {
  if (!subscription) return null;
  const { endpoint, keys } = subscription.toJSON();
  return JSON.stringify([endpoint, keys.p256dh, keys.auth]);
}

async function fingerprint(subscription) {
  const identity = subscriptionIdentity(subscription);
  if (!identity) return null;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function createRestPush({ api, onChange = () => {}, storage = browserStorage(), env = globalThis, now = Date.now,
  later = (run, ms) => setTimeout(run, ms) } = {}) {
  const account = () => api.getSession()?.user.id;
  const online = () => env.navigator?.onLine !== false;
  const registration = () => env.navigator?.serviceWorker?.getRegistration();
  let settingChange = 0;
  let activation, promptedOwner, disabledOwner, lastFailure;
  let deliveryWrite = Promise.resolve();
  let sendAttempt = 0;

  function load() {
    try { return JSON.parse(storage?.getItem(storageKey) || 'null'); } catch { return null; }
  }
  function save(device) {
    // Drop the old foreground-audio marker when rewriting an existing installation.
    const { foregroundSoundedVersion: _obsolete, ...savedDevice } = device;
    storage.setItem(storageKey, JSON.stringify(savedDevice));
  }
  function ownDevice() {
    const device = load();
    return device && device.owner === account() ? device : null;
  }
  function isCurrent(device) { return Boolean(device && ownDevice()?.id === device.id); }

  // Service workers cannot read localStorage. Publish the latest version, with a null
  // deadline once it is cancelled. The worker drops only pushes this receipt supersedes,
  // so a receipt that iOS never finished writing cannot hide a valid reminder.
  function publishDelivery() {
    const write = async () => {
      const key = new URL('./.rest-push/current', env.document.baseURI).href;
      const cache = await env.caches.open('fitness-rest-push-delivery-v1');
      const device = load();
      if (!device) return cache.delete(key);
      const live = device.enabled && device.owner === account();
      const receipt = { deviceId: device.id, version: device.version, deadline: live ? device.deadline : null };
      return cache.put(key, new Response(JSON.stringify(receipt)));
    };
    deliveryWrite = deliveryWrite.catch(() => {}).then(write);
    return deliveryWrite;
  }

  function unavailable() {
    if (!account()) return signedOut;
    const nav = env.navigator;
    const ios = /iPhone|iPod|iPad/.test(nav?.userAgent) || /iPhone|iPod|iPad/.test(nav?.platform) ||
      (nav?.platform === 'MacIntel' && nav.maxTouchPoints > 1);
    if (!ios) return unsupported;
    if (!(nav.standalone || env.matchMedia?.('(display-mode: standalone)').matches)) return homeScreen;
    if (!storage || !env.caches || !env.Notification?.requestPermission || !nav.serviceWorker?.getRegistration) return unsupported;
    if (env.Notification.permission === 'denied') return denied;
    return online() ? '' : offline;
  }
  function status() {
    const device = ownDevice();
    const reason = unavailable();
    return {
      enabled: Boolean(device?.enabled),
      available: !reason,
      reason: reason || (lastFailure?.owner === account() ? lastFailure.reason : '') || (device?.needsRenewal ? expired : ''),
      needsRenewal: Boolean(device?.needsRenewal),
    };
  }

  function ensure(fromGesture = false) {
    const owner = account();
    if (unavailable() || disabledOwner === owner) return Promise.resolve(false);
    if (activation?.owner === owner) return activation.promise;
    if (env.Notification.permission !== 'granted') {
      if (!fromGesture || promptedOwner === owner) return Promise.resolve(false);
      promptedOwner = owner;
    } else if (ownDevice()?.enabled) return Promise.resolve(true);
    const attempt = { owner };
    activation = attempt;
    lastFailure = null;
    // Call enable in the tap handler itself. Waiting for a training save loses the iOS user gesture.
    attempt.promise = enable().catch(error => {
      if (activation === attempt) lastFailure = { owner, reason: error.message === denied ? denied : failed };
      return false;
    }).finally(() => {
      if (activation === attempt) activation = null;
      onChange();
    });
    return attempt.promise;
  }

  async function enable() {
    const reason = unavailable();
    if (reason) throw new Error(reason);
    const epoch = ++settingChange, owner = account();
    let manager, created, attemptedId;
    const guard = () => { if (settingChange !== epoch || account() !== owner) throw new Error(failed); };
    // iOS requires the permission request during the original click gesture.
    const permission = env.Notification.permission === 'granted' ? 'granted' : await env.Notification.requestPermission();
    if (permission !== 'granted') throw new Error(denied);
    try {
      guard();
      manager = (await registration())?.pushManager;
      if (!manager) throw new Error(failed);
      const subscription = await manager.getSubscription();
      guard();
      const existing = ownDevice();
      if (existing?.enabled) {
        const identity = await fingerprint(subscription);
        guard();
        if (identity && identity === existing.fingerprint) return true;
        await invalidate(existing, true);
        throw new Error(failed);
      }
      // A PushSubscription belongs to this browser origin. Rotate any leftover
      // endpoint before binding a fresh registration or a different account.
      if (subscription && !await subscription.unsubscribe()) throw new Error(failed);
      guard();
      created = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKeyBytes() });
      guard();
      const device = { owner, id: env.crypto.randomUUID(), fingerprint: await fingerprint(created), enabled: true, version: 0, deadline: null, acknowledged: false, dirty: false };
      await publishDelivery();
      guard();
      attemptedId = device.id;
      if (await api.registerRestPush(device.id, created.toJSON()) !== true) throw new Error(failed);
      guard();
      save(device);
      void publishDelivery().catch(() => {});
    } catch {
      const unsubscribeCreated = async () => {
        if (!created) return;
        const live = await manager.getSubscription();
        if (settingChange !== epoch && (account() !== owner || ownDevice()?.enabled)) return;
        if (live && subscriptionIdentity(live) === subscriptionIdentity(created)) await created.unsubscribe();
      };
      // A failed response may still have committed the registration. Its fresh UUID
      // can safely be disabled under the same owner, even if a new enable has begun.
      await Promise.allSettled([unsubscribeCreated(), attemptedId && account() === owner && api.disableRestPush(attemptedId)]);
      throw new Error(failed);
    }
    onChange();
    return true;
  }

  async function finishDisable(device) {
    // Run both independently: an expired auth token must not prevent the browser
    // unsubscribe, and a missing subscription must not prevent server cleanup.
    const unsubscribe = async () => {
      const manager = (await registration())?.pushManager;
      const sub = await manager?.getSubscription();
      if (sub && await fingerprint(sub) === device.fingerprint && isCurrent(device) && !ownDevice().enabled) await sub.unsubscribe();
    };
    const remote = async () => {
      if (!online() || !isCurrent(device)) return;
      if (await api.disableRestPush(device.id) === true && isCurrent(device) && !ownDevice().enabled) {
        save({ ...ownDevice(), pendingDisable: false });
      }
    };
    await Promise.allSettled([unsubscribe(), remote()]);
  }

  async function disable() {
    ++settingChange;
    disabledOwner = account();
    activation = promptedOwner = lastFailure = null;
    const device = ownDevice();
    if (!device) return;
    save({ ...device, enabled: false, needsRenewal: false, pendingDisable: true, deadline: null, acknowledged: false, dirty: false });
    onChange();
    await Promise.allSettled([publishDelivery(), finishDisable(device)]);
  }

  async function invalidate(device, disableRemote = false) {
    if (!isCurrent(device) || !ownDevice().enabled) return;
    save({ ...ownDevice(), enabled: false, needsRenewal: true, pendingDisable: disableRemote, dirty: false, acknowledged: false });
    await Promise.allSettled([publishDelivery(), disableRemote && finishDisable(device)]);
    onChange();
  }

  function retryLater(device, retry) {
    const waiting = () => {
      const current = ownDevice();
      return current?.enabled && current.id === device.id && current.version === device.version &&
        current.dirty && current.deadline > now();
    };
    if (retry >= RETRY_WAITS.length || !waiting()) return;
    later(() => { if (waiting()) void send(ownDevice(), retry + 1); }, RETRY_WAITS[retry]);
  }

  async function send(device, retry = 0) {
    function currentVersion() {
      const current = ownDevice();
      return current?.enabled && current.owner === device.owner && current.id === device.id && current.version === device.version ? current : null;
    }
    const current = currentVersion();
    if (!current?.dirty) return false;
    const attempt = ++sendAttempt;
    const hasDeadline = device.deadline !== null;
    const delivery = hasDeadline && !unavailable() && env.Notification.permission === 'granted';
    if (current.delivery !== delivery) save({ ...current, delivery });
    if (!online() || (hasDeadline && !delivery)) {
      onChange();
      await publishDelivery().catch(() => {});
      return false;
    }
    async function writeGate() {
      try { await publishDelivery(); }
      catch (error) {
        if (attempt !== sendAttempt || !currentVersion()?.dirty) throw error;
        await publishDelivery();
      }
    }
    async function sendSchedule() {
      const deadline = hasDeadline ? new Date(device.deadline).toISOString() : null;
      if (await api.setRestPushSchedule(device.id, device.version, deadline) !== true) throw new Error(failed);
    }
    try {
      // Start the request in the timer action, even if WebKit suspends a cache write.
      await Promise.all([sendSchedule(), writeGate()]);
      let latest = currentVersion();
      if (!latest) return false;
      if (!latest.dirty) return true;
      // Another attempt at this version may have cleared the gate while this RPC
      // was in flight. Restore the receipt before reporting the schedule as ready.
      if (hasDeadline && !latest.delivery) {
        save({ ...latest, delivery: true });
        await writeGate();
        latest = currentVersion();
        if (!latest?.delivery) return false;
      }
      save({ ...latest, acknowledged: hasDeadline, dirty: false });
      onChange();
      return true;
    } catch {
      const current = currentVersion();
      if (attempt === sendAttempt && current?.dirty) {
        // The server may have accepted it even though the reply was lost. Keep the receipt.
        save({ ...current, delivery: false });
        onChange();
        retryLater(device, retry);
        await deliveryWrite.catch(() => {});
      }
      return false;
    }
  }

  async function update(deadline, expectedEndsAt) {
    const device = ownDevice();
    if (!device?.enabled || (deadline === null && device.deadline === null)) return false;
    if (expectedEndsAt !== undefined && device.deadline !== null && expectedEndsAt !== device.deadline) return false;
    try {
      const version = Math.max(now(), device.version + 1);
      const eligible = !unavailable() && env.Notification.permission === 'granted';
      const next = { ...device, version, deadline, dirty: true, acknowledged: false, delivery: deadline !== null && eligible };
      save(next);
      onChange();
      return await send(next);
    } catch { return false; }
  }
  function schedule(endsAt, expectedEndsAt) {
    if (!Number.isFinite(endsAt) || endsAt <= now()) return update(null, expectedEndsAt);
    return update(endsAt, expectedEndsAt);
  }
  function deliveryStatus(endsAt) {
    const device = ownDevice();
    if (!device?.enabled) {
      if (activation?.owner && activation.owner === account()) return 'pending';
      const owner = account();
      return device?.needsRenewal || (owner && (lastFailure?.owner === owner || env.Notification?.permission === 'denied')) ? 'fallback' : 'off';
    }
    if (!Number.isFinite(endsAt) || device.deadline !== endsAt || unavailable() || env.Notification.permission !== 'granted') return 'fallback';
    if (device.acknowledged) return 'ready';
    return device.dirty && device.delivery ? 'pending' : 'fallback';
  }
  function matchesDelivery(deviceId, version, endsAt) {
    const device = ownDevice();
    return Boolean(device?.enabled && device.delivery && device.id === deviceId &&
      device.version === version && Number.isFinite(endsAt) && device.deadline === endsAt);
  }
  async function foregroundSounded(endsAt) {
    const device = ownDevice();
    if (!device?.enabled || device.acknowledged || !Number.isFinite(endsAt) || device.deadline !== endsAt || endsAt > now()) return;
    // A late RPC or reconnect must not re-arm a local alarm that already rang.
    await update(null, endsAt);
  }

  async function refresh() {
    if (disabledOwner !== account()) disabledOwner = undefined;
    onChange();
    const device = ownDevice(), epoch = settingChange;
    if (!device) {
      const previous = load();
      if (previous?.enabled) {
        save({ ...previous, enabled: false, pendingDisable: true, deadline: null, dirty: false, acknowledged: false });
        await publishDelivery().catch(() => {});
        onChange();
      }
      return;
    }
    if (device.pendingDisable) return Promise.allSettled([publishDelivery(), finishDisable(device)]);
    if (!device.enabled) return;
    const valid = () => epoch === settingChange && isCurrent(device) && ownDevice().enabled;
    try {
      const reason = unavailable();
      if (reason === denied) return invalidate(device, true);
      if (reason) return;
      const manager = (await registration())?.pushManager;
      if (!manager || !valid()) return;
      const identity = await fingerprint(await manager.getSubscription());
      if (!valid()) return;
      if (!identity || identity !== device.fingerprint || env.Notification.permission !== 'granted') return invalidate(device, true);
      const remote = await api.readRestPush(device.id);
      if (!valid()) return;
      if (!remote?.active) return invalidate(device);
      const current = ownDevice();
      // Another window may have advanced the device watermark during this read.
      if (Number.isSafeInteger(remote.last_version) && remote.last_version > current.version) {
        save({ ...current, version: remote.last_version, dirty: false, deadline: null, acknowledged: false });
        await publishDelivery();
        return;
      }
      if (current.dirty) {
        if (current.deadline !== null && current.deadline <= now()) await update(null);
        else await send(current);
      }
    } catch { /* A temporary outage is not a revoked subscription. */ }
  }
  return { status, enable, ensure, get preparing() { return Boolean(activation && activation.owner === account()); },
    disable, refresh, schedule, cancel: endsAt => update(null, endsAt), deliveryStatus, matchesDelivery, foregroundSounded };
}
