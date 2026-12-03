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

export async function checkRestPush({ check, evaluate, waitFor, send, click, fill, saved, openSetting,
  login, synced, screenshot, readState, cloudFixture, origin, getRegistrationId }) {
  const push = '#rest-push-enabled';
  const shortcut = '[name=shortcutEnabled]';
  const rpc = name => cloudFixture.calls.filter(call => call.method === 'POST' && call.pathname === '/rest/v1/rpc/' + name);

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

  await check('有效確認與 +30 秒送同裝置的新截止版本，SW 只顯示目前版本的假推播，略過後擋舊通知', async () => {
    await click('[data-tab=training]');
    await fill('#start-form [name=day]', 1);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await click('[data-action=edit-rest]');
    await fill('#session-options-form [name=restSeconds]', 137);
    await click('#session-options-form [type=submit]');
    await waitFor("!document.querySelector('#exercise-dialog').open");
    await click('[data-action=confirm-row]'); await saved();
    const schedules = () => rpc('set_rest_push_schedule');
    const deadline = () => evaluate("Number(document.querySelector('#rest-bar').dataset.endsAt)");
    await waitFor(() => schedules().some(call => call.body.p_deadline));
    const first = schedules().at(-1).body;
    assert.equal(Date.parse(first.p_deadline), await deadline());
    const row = (await readState()).sessions.at(-1).rows.find(item => item.confirmed);
    assert.equal(Date.parse(first.p_deadline), Date.parse(row.confirmedAt) + 137000);
    await click('[data-action=extend-rest]');
    await waitFor(() => schedules().at(-1).body.p_version > first.p_version);
    const extended = schedules().at(-1).body;
    assert.equal(extended.p_device_id, first.p_device_id);
    assert.equal(Date.parse(extended.p_deadline), Date.parse(first.p_deadline) + 30000);
    assert.equal(Date.parse(extended.p_deadline), await deadline());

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
      await deliver(first);
      assert.equal(await inWorker('self.pushCalls.length'), 0, '延長後原版推播無效');
      await deliver(extended);
      assert.deepEqual(await inWorker('self.pushCalls.map(call => call.title)'), ['休息結束']);
      assert.notEqual(await inWorker('self.pushCalls[0].silent'), true);
      await click('[data-action=skip-rest]');
      await waitFor(() => schedules().at(-1).body.p_deadline === null);
      assert.ok(schedules().at(-1).body.p_version > extended.p_version);
      await deliver(extended);
      assert.equal(await inWorker('self.pushCalls.length'), 1, '略過後遲到的版本無效');
    } finally {
      await send('Target.detachFromTarget', { sessionId }, null);
    }
  });

  await check('關閉鎖屏推播後捷徑維持關閉', async () => {
    await openSetting('shortcut');
    await click(push);
    await waitFor(() => rpc('disable_rest_push').length > 0);
    await waitFor("!document.querySelector('#rest-push-enabled').checked && !document.querySelector('#rest-push-enabled').disabled");
    assert.equal(await evaluate("document.querySelector('[name=shortcutEnabled]').checked"), false);
    assert.equal((await readState()).profile.shortcutEnabled, false);
  });
}
