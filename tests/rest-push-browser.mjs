import assert from 'node:assert/strict';

// 只替換 iPhone 主畫面與推播服務的裝置 API，註冊、權限流程、設定和 SW 均走 App 原本的入口。
function mockPushDevice() {
  Object.defineProperties(navigator, {
    standalone: { value: true },
    userAgent: { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile' },
  });
  let permission = 'default';
  let subscription = null;
  window.pushDeviceCalls = { permission: 0, subscribe: 0 };
  Object.defineProperties(Notification, {
    permission: { get: () => permission },
    requestPermission: { value: async () => {
      window.pushDeviceCalls.permission++;
      return permission = 'granted';
    } },
  });
  // 真實 PushManager.subscribe 會嘗試連到推播服務，所有裝置訂閱都在記憶體模擬。
  PushManager.prototype.getSubscription = async () => subscription;
  PushManager.prototype.subscribe = async options => {
    if (!options?.userVisibleOnly || options.applicationServerKey?.byteLength !== 65) throw new Error('訂閱缺少 VAPID 公鑰');
    window.pushDeviceCalls.subscribe++;
    const endpoint = 'https://web.push.apple.com/Q47-test-device';
    const base64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    const key = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const keys = { p256dh: base64url(new Uint8Array(await crypto.subtle.exportKey('raw', key.publicKey))),
      auth: base64url(crypto.getRandomValues(new Uint8Array(16))) };
    subscription = { endpoint, options, toJSON: () => ({ endpoint, keys }), unsubscribe: async () => { subscription = null; return true; } };
    return subscription;
  };
}

function observeRestAudio() {
  const originalOscillator = BaseAudioContext.prototype.createOscillator;
  window.restAudioStarts = 0;
  BaseAudioContext.prototype.createOscillator = function (...args) {
    const node = originalOscillator.apply(this, args);
    const start = node.start;
    node.start = function (...times) {
      start.apply(this, times);
      window.restAudioStarts++;
    };
    return node;
  };
  window.restoreRestAudio = () => {
    BaseAudioContext.prototype.createOscillator = originalOscillator;
    delete window.restAudioStarts;
    delete window.restoreRestAudio;
  };
}

async function measureRestBell() {
  const { playRestBell } = await import('./src/rest-bell.mjs');
  const sampleRate = 48000, frameSize = 480;
  const context = new OfflineAudioContext(1, sampleRate * 3, sampleRate);
  playRestBell(context);
  const rendered = await context.startRendering();
  const samples = rendered.getChannelData(0), frames = [];
  for (let i = 0; i < samples.length; i += frameSize) {
    let peak = 0, power = 0;
    for (const sample of samples.subarray(i, i + frameSize)) {
      peak = Math.max(peak, Math.abs(sample));
      power += sample * sample;
    }
    frames.push({ time: i / sampleRate, peak, rms: Math.sqrt(power / frameSize) });
  }
  return frames;
}

export async function checkRestPush({ check, evaluate, waitFor, send, click, fill, saved, openSetting,
  login, synced, screenshot, readState, cloudFixture, origin, getRegistrationId }) {
  const push = '#rest-push-enabled';
  const shortcut = '[name=shortcutEnabled]';
  const rpc = name => cloudFixture.calls.filter(call => call.method === 'POST' && call.pathname === '/rest/v1/rpc/' + name);
  const schedules = () => rpc('set_rest_push_schedule');
  const deadline = () => evaluate("Number(document.querySelector('#rest-bar').dataset.endsAt)");
  await check('實際渲染的拳擊鈴有三個分開的敲擊與衰減尾音，每擊都比舊提示音大且保留峰值餘裕', async () => {
    const frames = await evaluate('(' + measureRestBell.toString() + ')()');
    const maxRms = Math.max(...frames.map(frame => frame.rms));
    const attacks = [];
    let lastLoudFrame = -Infinity;
    for (const frame of frames) {
      if (frame.rms < maxRms * 0.6) continue;
      if (frame.time - lastLoudFrame > 0.18) attacks.push(frame.time);
      lastLoudFrame = frame.time;
    }
    assert.equal(attacks.length, 3, '三次清楚分開的起音');
    assert.ok(Math.max(...frames.map(frame => frame.peak)) < 0.99, '混合後的訊號峰值保留餘裕');
    for (const [index, start] of attacks.entries()) {
      const strike = frames.filter(frame => frame.time >= start && frame.time < start + 0.12);
      const tail = frames.filter(frame => frame.time >= start + 0.16 && frame.time < start + 0.26);
      const strikeRms = Math.max(...strike.map(frame => frame.rms));
      const tailRms = Math.max(...tail.map(frame => frame.rms));
      assert.ok(Math.max(...strike.map(frame => frame.peak)) > 0.48, '每一擊的實際數位峰值高於舊音');
      assert.ok(tailRms > strikeRms * 0.01 && tailRms < strikeRms * 0.85, '敲擊後仍有逐漸變弱的鈴聲');
      if (index > 0) {
        const interval = start - attacks[index - 1];
        assert.ok(interval >= 0.38 && interval <= 0.60, '相鄰兩次敲鈴約隔半秒');
      }
    }
  });

  await check('主畫面未登入時，鎖屏推播預設關閉且說明登入條件', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + mockPushDevice.toString() + ')()' });
    await evaluate('window.beforePushReload = true');
    await send('Page.reload');
    await waitFor("!window.beforePushReload && document.querySelector('#start-form')");
    await openSetting('shortcut');
    assert.deepEqual(await evaluate("(() => { const box = document.querySelector('#rest-push-enabled'); return [box.checked, box.disabled]; })()"), [false, true]);
    assert.match(await evaluate("document.querySelector('#rest-push-hint').textContent"), /登入/);
    assert.equal(await evaluate('window.pushDeviceCalls.permission'), 0);
  });

  await check('登入後開啟鎖屏推播會訂閱本機並自動關閉已儲存的 iPhone 捷徑', async () => {
    await openSetting('cloud');
    await login('b@example.test'); await synced();
    await openSetting('shortcut');
    if (!await evaluate("document.querySelector('[name=shortcutEnabled]').checked")) {
      await click(shortcut);
      await click('#profile-form button[type=submit]'); await saved();
    }
    assert.equal((await readState()).profile.shortcutEnabled, true);
    assert.equal(await evaluate("document.querySelector('#rest-push-enabled').disabled"), false);
    await click(push);
    await waitFor(() => rpc('register_rest_push').length === 1);
    await waitFor(async () => !(await readState()).profile.shortcutEnabled);
    await waitFor("document.querySelector('#rest-push-enabled').checked && !document.querySelector('#rest-push-enabled').disabled");
    assert.equal(await evaluate("document.querySelector('[name=shortcutEnabled]').checked"), false);
    assert.deepEqual(await evaluate('window.pushDeviceCalls'), { permission: 1, subscribe: 1 });
    assert.equal(rpc('register_rest_push')[0].userId, cloudFixture.accounts.b.id);
    assert.equal(rpc('register_rest_push')[0].body.p_subscription.endpoint, 'https://web.push.apple.com/Q47-test-device');
    assert.deepEqual(await evaluate('[innerWidth, innerHeight]'), [390, 844]);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    await waitFor("document.querySelector('#notice').hidden");
    await evaluate('window.scrollTo({top:0,behavior:"instant"})');
    await screenshot('mobile-rest-push.png');
  });

  await check('先開啟推播再確認一組，手機快取未完成時仍送出排程，兩者完成才顯示已排程', async () => {
    await click('[data-tab=training]');
    await fill('#start-form [name=day]', 1);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await click('[data-action=edit-rest]');
    await fill('#session-options-form [name=restSeconds]', 137);
    await click('#session-options-form [type=submit]');
    await waitFor("!document.querySelector('#exercise-dialog').open");
    await evaluate(`(() => {
      const originalPut = Cache.prototype.put;
      let release;
      const pending = new Promise(resolve => { release = resolve; });
      const receiptURL = new URL('./.rest-push/current', document.baseURI).href;
      Cache.prototype.put = async function (request, response) {
        const url = request instanceof Request ? request.url : new URL(request, document.baseURI).href;
        if (url === receiptURL) {
          window.pushReceiptHeld = true;
          await pending;
        }
        return originalPut.call(this, request, response);
      };
      window.releasePushReceipt = () => {
        Cache.prototype.put = originalPut;
        release();
        delete window.pushReceiptHeld;
        delete window.releasePushReceipt;
      };
    })()`);
    try {
      await click('[data-action=confirm-row]'); await saved();
      await waitFor('window.pushReceiptHeld === true');
      await waitFor(() => schedules().some(call => call.body.p_deadline));
      await waitFor("document.querySelector('#rest-push-state')?.textContent === '鎖屏提醒排程中' && !document.querySelector('#rest-push-state').hidden");
    } finally {
      await evaluate('window.releasePushReceipt()');
    }
    await waitFor("document.querySelector('#rest-push-state')?.textContent === '鎖屏提醒已排程' && !document.querySelector('#rest-push-state').hidden");
    const first = schedules().at(-1).body;
    assert.equal(Date.parse(first.p_deadline), await deadline());
    const row = (await readState()).sessions.at(-1).rows.find(item => item.confirmed);
    assert.equal(Date.parse(first.p_deadline), Date.parse(row.confirmedAt) + 137000);
  });

  await check('延長倒數時，伺服器回 HTTP 200 但回傳 false 會顯示鎖屏提醒未就緒', async () => {
    const first = schedules().at(-1).body;
    cloudFixture.faults.push({ pathname: '/rest/v1/rpc/set_rest_push_schedule', method: 'POST', status: 200, body: false });
    await click('[data-action=extend-rest]');
    await waitFor(() => schedules().at(-1).body.p_version > first.p_version);
    assert.equal(Date.parse(schedules().at(-1).body.p_deadline), Date.parse(first.p_deadline) + 30000);
    await waitFor("document.querySelector('#rest-push-state')?.textContent === '鎖屏提醒未就緒' && !document.querySelector('#rest-push-state').hidden");
  });

  await check('倒數中重新開啟鎖屏推播，會用新訂閱送出原截止並顯示已排程', async () => {
    const originalDeadline = await deadline();
    const previousDevice = schedules().at(-1).body.p_device_id;
    await openSetting('shortcut');
    await click(push);
    await waitFor("!document.querySelector('#rest-push-enabled').checked && !document.querySelector('#rest-push-enabled').disabled");
    const schedulesBeforeEnable = schedules().length;
    await click(push);
    await waitFor(() => rpc('register_rest_push').length === 2 && schedules().length > schedulesBeforeEnable);
    const resumed = schedules().at(-1).body;
    assert.notEqual(resumed.p_device_id, previousDevice);
    assert.equal(resumed.p_device_id, rpc('register_rest_push').at(-1).body.p_device_id);
    assert.equal(Date.parse(resumed.p_deadline), originalDeadline);
    await waitFor("document.querySelector('#rest-push-state')?.textContent === '鎖屏提醒已排程' && !document.querySelector('#rest-push-state').hidden");
    assert.equal(await deadline(), originalDeadline);
  });

  // CDP 直接對本機已啟用的 SW 投遞 push，只有系統顯示動作改成記錄呼叫。
  await send('ServiceWorker.startWorker', { scopeURL: origin + '/' });
  const targets = (await send('Target.getTargets', {}, null)).targetInfos;
  const worker = targets.find(info => info.type === 'service_worker' && info.url === origin + '/sw.js');
  assert.ok(worker, '目前實際執行的 SW');
  const { sessionId } = await send('Target.attachToTarget', { targetId: worker.targetId, flatten: true }, null);
  const inWorker = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  try {
    await inWorker(`self.pushCalls = []; self.pushCompleted = 0;
        const realWaitUntil = ExtendableEvent.prototype.waitUntil;
        ExtendableEvent.prototype.waitUntil = function (promise) {
          if (this.type === 'push') promise = Promise.resolve(promise).then(() => { self.pushCompleted++; });
          return realWaitUntil.call(this, promise);
        };
        self.registration.showNotification = async (title, options) => { self.pushCalls.push({title, ...options}); }; true`);
    let sent = 0;
    const deliver = async body => {
      sent++;
      await send('ServiceWorker.deliverPushMessage', { origin, registrationId: getRegistrationId(),
        data: JSON.stringify({ type: 'rest-ended', deviceId: body.p_device_id, version: body.p_version }) });
      await waitFor(async () => (await inWorker('self.pushCompleted')) === sent);
    };
    await check('+30 秒取代舊版本；前景尚未響鈴時通知要求系統聲音，略過後擋舊通知', async () => {
      const first = schedules().at(-1).body;
      await click('[data-tab=training]');
      await click('[data-action=extend-rest]');
      await waitFor(() => schedules().at(-1).body.p_version > first.p_version);
      const extended = schedules().at(-1).body;
      assert.equal(extended.p_device_id, first.p_device_id);
      assert.equal(Date.parse(extended.p_deadline), Date.parse(first.p_deadline) + 30000);
      assert.equal(Date.parse(extended.p_deadline), await deadline());
      await deliver(first);
      assert.equal(await inWorker('self.pushCalls.length'), 0, '延長後原版推播無效');
      await deliver(extended);
      assert.deepEqual(await inWorker('self.pushCalls.map(call => call.title)'), ['休息結束']);
      assert.equal(await inWorker('self.pushCalls[0].silent'), false);
      await click('[data-action=skip-rest]');
      await waitFor(() => schedules().at(-1).body.p_deadline === null);
      assert.ok(schedules().at(-1).body.p_version > extended.p_version);
      await deliver(extended);
      assert.equal(await inWorker('self.pushCalls.length'), 1, '略過後遲到的版本無效');
    });

    await check('已排程的三秒倒數在前景只播三聲；同版本推播仍顯示，但不再響第二次', async () => {
      await send('Page.bringToFront');
      await waitFor("document.visibilityState === 'visible' && document.hasFocus()");
      await click('[data-action=edit-rest]');
      await fill('#session-options-form [name=restSeconds]', 3);
      await click('#session-options-form [type=submit]');
      await waitFor("!document.querySelector('#exercise-dialog').open");
      const rowCount = await evaluate("document.querySelector('.session-heading').querySelectorAll('[data-row]').length");
      await click('[data-action=add-session-set]');
      await waitFor(`document.querySelector('.session-heading').querySelectorAll('[data-row]').length > ${rowCount}`);
      const rowId = await evaluate("Array.from(document.querySelector('.session-heading').querySelectorAll('[data-row]')).at(-1).dataset.row");
      const row = '[data-row=' + JSON.stringify(rowId) + ']';
      await fill(row + ' [data-actual=value]', 5);
      await saved();
      await evaluate('(' + observeRestAudio.toString() + ')()');
      try {
        const beforeSchedules = schedules().length;
        const pressed = await send('Runtime.evaluate', { expression: 'document.querySelector(' + JSON.stringify(row + ' [data-action=confirm-row]') + ').click()', userGesture: true });
        assert.equal(pressed.exceptionDetails, undefined);
        await waitFor(() => schedules().length > beforeSchedules);
        const current = schedules().at(-1).body;
        const confirmed = (await readState()).sessions.at(-1).rows.find(item => item.id === rowId);
        assert.equal(Date.parse(current.p_deadline) - Date.parse(confirmed.confirmedAt), 3000);
        await waitFor("document.querySelector('#rest-push-state')?.textContent === '鎖屏提醒已排程'");
        await waitFor('window.restAudioStarts > 0');
        const initialStarts = await evaluate('window.restAudioStarts');
        const beforePush = await inWorker('self.pushCalls.length');
        await deliver(current);
        assert.equal(await inWorker('self.pushCalls.length'), beforePush + 1);
        assert.deepEqual(await inWorker('self.pushCalls.slice(-1).map(call => [call.title, call.silent])'), [['休息結束', true]]);
        await waitFor("document.querySelector('#rest-bar').hidden");
        assert.equal(await evaluate('window.restAudioStarts'), initialStarts, '同版推播和倒數列收起都不會再啟動鈴聲');
      } finally {
        await evaluate('window.restoreRestAudio()');
      }
    });
    await check('舊版前景已響收據在鎖屏、無視窗或失去焦點時仍要求系統通知音', async () => {
      const current = schedules().at(-1).body;
      await inWorker(`(async () => {
        const cache = await caches.open('fitness-rest-push-delivery-v1');
        const key = new URL('./.rest-push/current', self.registration.scope);
        const receipt = await (await cache.match(key)).json();
        await cache.put(key, Response.json({ ...receipt, foregroundSounded: true }));
        self.soundTestPage = { id: 'sound-test-window', visibilityState: 'visible', focused: true,
          postMessage(message, ports) {
            this.focused = false;
            this.visibilityState = 'hidden';
            ports[0].postMessage(true);
          } };
        self.clients.matchAll = async () => self.soundTestPage ? [self.soundTestPage] : [];
        self.clients.get = async id => self.soundTestPage?.id === id ? self.soundTestPage : undefined;
      })()`);
      try {
        for (const visibility of ['locked-after-reply', 'unfocused', 'locked', 'closed']) {
          if (visibility === 'unfocused') await inWorker("self.soundTestPage.focused = false; self.soundTestPage.visibilityState = 'visible'");
          if (visibility === 'locked') await inWorker("self.soundTestPage.visibilityState = 'hidden'");
          if (visibility === 'closed') await inWorker('self.soundTestPage = null');
          const before = await inWorker('self.pushCalls.length');
          await deliver(current);
          assert.equal(await inWorker('self.pushCalls.length'), before + 1);
          assert.equal(await inWorker('self.pushCalls.at(-1).silent'), false, visibility);
        }
      } finally {
        await inWorker('delete self.clients.matchAll; delete self.clients.get; delete self.soundTestPage; true');
      }
    });
  } finally {
    await send('Target.detachFromTarget', { sessionId }, null);
  }

  await check('關閉鎖屏推播後捷徑維持關閉', async () => {
    await openSetting('shortcut');
    const disableCount = rpc('disable_rest_push').length;
    await click(push);
    await waitFor(() => rpc('disable_rest_push').length > disableCount);
    await waitFor("!document.querySelector('#rest-push-enabled').checked && !document.querySelector('#rest-push-enabled').disabled");
    assert.equal(await evaluate("document.querySelector('[name=shortcutEnabled]').checked"), false);
    assert.equal((await readState()).profile.shortcutEnabled, false);
  });
}
