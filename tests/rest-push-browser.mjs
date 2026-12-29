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
      if (!navigator.userActivation.isActive) throw new Error('通知權限必須由當下的操作觸發');
      if (window.holdRestPermission) await new Promise(resolve => { window.allowRestPermission = resolve; });
      return permission = window.restPermissionAnswer ?? 'granted';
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
  window.restAudioNotes = [];
  BaseAudioContext.prototype.createOscillator = function (...args) {
    const node = originalOscillator.apply(this, args);
    const start = node.start;
    node.start = function (...times) {
      start.apply(this, times);
      window.restAudioNotes.push(node.frequency.value);
    };
    return node;
  };
  window.restoreRestAudio = () => {
    BaseAudioContext.prototype.createOscillator = originalOscillator;
    delete window.restAudioNotes;
    delete window.restoreRestAudio;
  };
}

// Observe the signal sent to the real-time output, including silence before a scheduled note.
function monitorRestOutput() {
  const connect = AudioNode.prototype.connect;
  const meter = window.restOutput = { loudAt: [] };
  const outputs = new Map();
  AudioNode.prototype.connect = function (destination, ...ports) {
    if (destination !== this.context.destination) return connect.call(this, destination, ...ports);
    meter.context = this.context;
    if (!outputs.has(this.context)) {
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 1024;
      connect.call(analyser, destination);
      outputs.set(this.context, { analyser, frame: new Float32Array(analyser.fftSize) });
    }
    connect.call(this, outputs.get(this.context).analyser, ...ports);
    return destination;
  };
  const poll = setInterval(() => {
    for (const { analyser, frame } of outputs.values()) {
      analyser.getFloatTimeDomainData(frame);
      if (frame.some(value => Math.abs(value) > 0.02)) meter.loudAt.push(Date.now());
    }
  }, 16);
  meter.interrupt = async reportsRunning => {
    // Simulate an audio route which cannot be resumed until the next user gesture.
    meter.context.resume = () => Promise.reject(new DOMException('Audio interrupted', 'NotAllowedError'));
    if (reportsRunning) Object.defineProperty(meter.context, 'state', { configurable: true, value: 'running' });
    await meter.context.suspend();
  };
  meter.allowResume = () => {
    if (!meter.context) return;
    delete meter.context.resume;
    delete meter.context.state;
  };
  meter.restore = () => {
    meter.allowResume();
    clearInterval(poll);
    AudioNode.prototype.connect = connect;
    for (const { analyser } of outputs.values()) analyser.disconnect();
    delete window.restOutput;
  };
}

async function measureRestBell(sound) {
  const { playRestBell } = await import('./src/rest-bell.mjs');
  const sampleRate = 48000, frameSize = 480;
  const context = new OfflineAudioContext(1, sampleRate * 3, sampleRate);
  playRestBell(context, sound);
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

export async function checkRestPush({ check, fresh, evaluate, waitFor, send, click, fill, saved, openSetting,
  login, synced, screenshot, readState, cloudFixture, origin, getRegistrationId }) {
  const shortcut = '[name=shortcutEnabled]';
  const rpc = name => cloudFixture.calls.filter(call => call.method === 'POST' && call.pathname === '/rest/v1/rpc/' + name);
  const schedules = () => rpc('set_rest_push_schedule');
  const deadline = () => evaluate("Number(document.querySelector('#rest-bar').dataset.endsAt)");
  let savedPreviewNotes;
  await check('三種提示音有可區別的節奏且保留峰值餘裕，預設拳擊鈴比上版響亮', async () => {
    const render = sound => evaluate('(' + measureRestBell.toString() + ')(' + JSON.stringify(sound) + ')');
    const frames = await render('boxing');
    const defaultFrames = await render();
    assert.equal(defaultFrames.length, frames.length);
    assert.ok(defaultFrames.every((frame, i) => Math.abs(frame.rms - frames[i].rms) < 0.002),
      '預設聲音應有相同的拳擊鈴包絡，容許音訊渲染的微小誤差');
    const patterns = [frames, await render('beeps'), await render('two-tone')];
    const energies = patterns.map(pattern => pattern.reduce((sum, frame) => sum + frame.rms ** 2, 0));
    for (const [index, pattern] of patterns.entries()) {
      const peak = Math.max(...pattern.map(frame => frame.peak));
      assert.ok(peak > 0.48 && peak < 0.99, '每種聲音都有足夠輸出且保留數位峰值餘裕');
      for (let other = 0; other < index; other++) {
        const overlap = pattern.reduce((sum, frame, i) => sum + frame.rms * patterns[other][i].rms, 0);
        assert.ok(overlap / Math.sqrt(energies[index] * energies[other]) < 0.95, '正規化後的音量包絡可區別兩種節奏');
      }
    }
    // At 48 kHz, the previous three-strike boxing bell had integrated energy 0.04227.
    assert.ok(energies[0] * 0.01 > 0.04227 * 10 ** 0.1, '整段拳擊鈴的音訊能量比上版至少高 1 dB');
    const maxRms = Math.max(...frames.map(frame => frame.rms));
    const attacks = [];
    let lastLoudFrame = -Infinity;
    for (const frame of frames) {
      if (frame.rms < maxRms * 0.6) continue;
      if (frame.time - lastLoudFrame > 0.18) attacks.push(frame.time);
      lastLoudFrame = frame.time;
    }
    assert.equal(attacks.length, 3, '三次清楚分開的起音');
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

  await check('休息提醒區只顯示前景響鈴與背景通知的說明，未登入時顯示原因', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + mockPushDevice.toString() + ')()' });
    await evaluate('window.beforePushReload = true');
    await send('Page.reload');
    await waitFor("!window.beforePushReload && document.querySelector('#start-form')");
    await openSetting('shortcut');
    assert.equal(await evaluate("document.querySelector('.rest-reminder-info input, .rest-reminder-info button')"), null);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.rest-reminder-info > p:not(.hint)'), p => p.textContent.trim())"),
      ['🔊 App 開著時響鈴', '🔔 切到背景或螢幕鎖定時發通知']);
    assert.match(await evaluate("document.querySelector('#rest-push-hint').textContent"), /登入/);
    assert.equal(await evaluate('window.pushDeviceCalls.permission'), 0);
  });

  await check('登入及查看設定不觸發通知權限，既有 iPhone 捷徑偏好可讀寫', async () => {
    await openSetting('cloud');
    await login('b'); await synced();
    assert.equal(await evaluate("document.querySelector('.cloud-email').textContent"), cloudFixture.accounts.b.email);
    await openSetting('shortcut');
    if (!await evaluate("document.querySelector('[name=shortcutEnabled]').checked")) {
      await click(shortcut);
      await click('#profile-form button[type=submit]'); await saved();
    }
    assert.equal((await readState()).profile.shortcutEnabled, true);
    assert.deepEqual(await evaluate('window.pushDeviceCalls'), { permission: 0, subscribe: 0 });
    assert.match(await evaluate("document.querySelector('#rest-push-hint').textContent"), /首次計時/);
    assert.deepEqual(await evaluate('[innerWidth, innerHeight]'), [390, 844]);
    assert.equal(await evaluate('scroller.scrollWidth <= innerWidth'), true);
    await waitFor("document.querySelector('#notice').hidden");
    await evaluate('scroller.scrollTo({top:0,behavior:"instant"})');
    await screenshot('mobile-rest-push.png');
  });

  await check('試聽採用當前選項，離開會捨棄草稿，儲存後再進入會保留選擇', async () => {
    const select = '[name=restSound]';
    const selected = () => evaluate("document.querySelector('[name=restSound]').value");
    assert.equal(await selected(), 'boxing');
    assert.deepEqual(await evaluate("Array.from(document.querySelector('[name=restSound]').options, option => option.value).sort()"),
      ['beeps', 'boxing', 'two-tone']);
    const beforeSchedules = schedules().length;
    const timer = () => evaluate("sessionStorage.getItem('fitness.active-rest')");
    const beforeTimer = await timer();
    const previews = [];
    await evaluate('(' + observeRestAudio.toString() + ')()');
    try {
      for (const sound of ['boxing', 'beeps', 'two-tone']) {
        await fill(select, sound);
        await evaluate('window.restAudioNotes.length = 0');
        const pressed = await send('Runtime.evaluate', { userGesture: true,
          expression: "document.querySelector('[data-action=preview-rest-sound]').click()" });
        assert.equal(pressed.exceptionDetails, undefined);
        await waitFor('window.restAudioNotes.length > 0');
        previews.push(await evaluate('window.restAudioNotes'));
      }
    } finally {
      await evaluate('window.restoreRestAudio()');
    }
    assert.equal(new Set(previews.map(notes => JSON.stringify(notes))).size, 3, '三個選項分別試聽到不同聲音');
    assert.equal(await timer(), beforeTimer, '試聽沒有啟動倒數');
    assert.equal(schedules().length, beforeSchedules, '試聽沒有新增推播排程');
    assert.equal((await readState()).profile.restSound, 'boxing', '試聽時只變更草稿');
    await click('#settings-back');
    await openSetting('shortcut');
    assert.equal(await selected(), 'boxing', '離開後捨棄未儲存的選擇');
    await fill(select, 'two-tone');
    await click('#profile-form button[type=submit]'); await saved();
    await waitFor(async () => (await readState()).profile.restSound === 'two-tone');
    await openSetting('shortcut');
    assert.equal(await selected(), 'two-tone');
    savedPreviewNotes = previews.at(-1);
  });

  await check('首次確認一組直接詢問通知，等待時仍存檔計時，允許後自動排同一筆提醒', async () => {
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
      await evaluate(`window.holdRestPermission = true; window.externalTimers = 0;
        document.querySelector('#rest-shortcut').addEventListener('click', e => { e.preventDefault(); window.externalTimers++; });`);
      const tap = await send('Runtime.evaluate', { userGesture: true, expression: "document.querySelector('[data-action=confirm-row]').click()" });
      assert.equal(tap.exceptionDetails, undefined);
      await waitFor("window.allowRestPermission && !document.querySelector('#rest-bar').hidden");
      assert.ok((await readState()).sessions.at(-1).rows.some(row => row.confirmed));
      assert.equal(schedules().length, 0);
      await evaluate('window.allowRestPermission()');
      await waitFor('window.pushReceiptHeld === true');
      await waitFor(() => schedules().some(call => call.body.p_deadline));
      await waitFor("document.querySelector('#rest-push-state')?.textContent === '螢幕鎖定提醒排程中' && !document.querySelector('#rest-push-state').hidden");
    } finally {
      await evaluate('window.releasePushReceipt()');
    }
    await waitFor("document.querySelector('#rest-push-state')?.textContent === '螢幕鎖定提醒已排程' && !document.querySelector('#rest-push-state').hidden");
    const first = schedules().at(-1).body;
    assert.equal(Date.parse(first.p_deadline), await deadline());
    const row = (await readState()).sessions.at(-1).rows.find(item => item.confirmed);
    assert.equal(Date.parse(first.p_deadline), Date.parse(row.confirmedAt) + 137000);
    assert.deepEqual(await evaluate('window.pushDeviceCalls'), { permission: 1, subscribe: 1 });
    assert.equal(await evaluate('window.externalTimers'), 0);
    assert.equal(rpc('register_rest_push')[0].userId, cloudFixture.accounts.b.id);
    assert.equal(rpc('register_rest_push')[0].body.p_subscription.endpoint, 'https://web.push.apple.com/Q47-test-device');
  });

  await check('延長倒數時，伺服器回 HTTP 200 但回傳 false 會顯示螢幕鎖定提醒未就緒', async () => {
    const first = schedules().at(-1).body;
    cloudFixture.faults.push({ pathname: '/rest/v1/rpc/set_rest_push_schedule', method: 'POST', status: 200, body: false });
    await click('[data-action=extend-rest]');
    await waitFor(() => schedules().at(-1).body.p_version > first.p_version);
    assert.equal(Date.parse(schedules().at(-1).body.p_deadline), Date.parse(first.p_deadline) + 30000);
    await waitFor("document.querySelector('#rest-push-state')?.textContent === '螢幕鎖定提醒未就緒' && !document.querySelector('#rest-push-state').hidden");
  });

  await check('倒數中訂閱失效，回到前景自動重新訂閱並送出原截止，不重問權限', async () => {
    const originalDeadline = await deadline();
    const previousDevice = schedules().at(-1).body.p_device_id;
    await openSetting('shortcut');
    assert.equal(await evaluate("document.querySelector('[name=shortcutEnabled]').disabled && !document.querySelector('[name=shortcutEnabled]').checked"), true);
    assert.equal((await readState()).profile.shortcutEnabled, true);
    const schedulesBeforeEnable = schedules().length;
    cloudFixture.faults.push({ pathname: '/rest/v1/rest_push_subscriptions', method: 'GET', status: 200, body: [{ active: false }] });
    await evaluate("document.dispatchEvent(new Event('visibilitychange'))");
    await waitFor(() => rpc('register_rest_push').length === 2 && schedules().length > schedulesBeforeEnable);
    const resumed = schedules().at(-1).body;
    assert.notEqual(resumed.p_device_id, previousDevice);
    assert.equal(resumed.p_device_id, rpc('register_rest_push').at(-1).body.p_device_id);
    assert.equal(Date.parse(resumed.p_deadline), originalDeadline);
    await waitFor("document.querySelector('#rest-push-state')?.textContent === '螢幕鎖定提醒已排程' && !document.querySelector('#rest-push-state').hidden");
    assert.equal(await deadline(), originalDeadline);
    assert.deepEqual(await evaluate('window.pushDeviceCalls'), { permission: 1, subscribe: 2 });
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
        self.registration.showNotification = async (title, options) => {
          const replaced = self.pushCalls.find(call => !call.closed && call.tag === options.tag);
          if (replaced) replaced.close();
          self.pushCalls.push({ title, ...options, closed: false, close() { this.closed = true; } });
        };
        self.registration.getNotifications = async ({ tag } = {}) =>
          self.pushCalls.filter(call => !call.closed && (!tag || call.tag === tag));
        true`);
    let sent = 0;
    const deliver = async body => {
      sent++;
      await send('ServiceWorker.deliverPushMessage', { origin, registrationId: getRegistrationId(),
        data: JSON.stringify({ type: 'rest-ended', deviceId: body.p_device_id, version: body.p_version }) });
      await waitFor(async () => (await inWorker('self.pushCompleted')) === sent);
    };
    await check('延長或略過後，遲到推播會靜音顯示並關閉，已送達的有效提醒仍保留', async () => {
      const first = schedules().at(-1).body;
      await click('[data-tab=training]');
      await click('[data-action=extend-rest]');
      await waitFor(() => schedules().at(-1).body.p_version > first.p_version);
      const extended = schedules().at(-1).body;
      assert.equal(extended.p_device_id, first.p_device_id);
      assert.equal(Date.parse(extended.p_deadline), Date.parse(first.p_deadline) + 30000);
      assert.equal(Date.parse(extended.p_deadline), await deadline());
      await deliver(first);
      const notices = () => inWorker('self.pushCalls.map(call => [call.title, call.silent, call.closed])');
      const expired = ['休息提醒已更新', true, true];
      const current = ['休息結束', false, false];
      assert.deepEqual(await notices(), [expired]);
      await deliver(extended);
      assert.deepEqual(await notices(), [expired, current]);
      await click('[data-action=skip-rest]');
      await waitFor(() => schedules().at(-1).body.p_deadline === null);
      assert.ok(schedules().at(-1).body.p_version > extended.p_version);
      await deliver(extended);
      assert.deepEqual(await notices(), [expired, current, expired]);
    });

    const addRestRow = async () => {
      const rowCount = await evaluate("document.querySelector('.session-heading').querySelectorAll('[data-row]').length");
      await click('[data-action=add-session-set]');
      await waitFor(`document.querySelector('.session-heading').querySelectorAll('[data-row]').length > ${rowCount}`);
      const rowId = await evaluate("Array.from(document.querySelector('.session-heading').querySelectorAll('[data-row]')).at(-1).dataset.row");
      const row = '[data-row=' + JSON.stringify(rowId) + ']';
      await fill(row + ' [data-actual=value]', 5);
      await saved();
      return rowId;
    };
    const tapConfirm = async rowId => {
      const selector = '[data-row=' + JSON.stringify(rowId) + '] [data-action=confirm-row]';
      const pressed = await send('Runtime.evaluate', { userGesture: true,
        expression: 'document.querySelector(' + JSON.stringify(selector) + ').click()' });
      assert.equal(pressed.exceptionDetails, undefined);
    };
    const confirmRestRow = async rowId => {
      const before = schedules().length;
      await tapConfirm(rowId);
      await waitFor(() => schedules().length > before);
      const reminder = schedules().at(-1).body;
      await waitFor("document.querySelector('#rest-push-state')?.textContent === '螢幕鎖定提醒已排程'");
      return reminder;
    };
    const assertBellAt = async deadline => {
      await waitFor('window.restOutput.loudAt.length > 0');
      const first = await evaluate('window.restOutput.loudAt[0]');
      const offset = first - Date.parse(deadline);
      assert.ok(offset >= -150 && offset <= 750, `第一個有聲波形相對於截止時間為 ${offset} 毫秒`);
    };
    await check('臨時加段撤銷主組待發推播，中段維持安靜，末段從確認時間重新排程', async () => {
      const id = await addRestRow();
      const scheduled = await confirmRestRow(id);
      async function append() {
        await click('[data-action=session-options]');
        await click('[data-action=advanced-page][data-page=drops]');
        await click('[data-action=append-drop]');
        await waitFor("!document.querySelector('#exercise-dialog').open");
      }
      await append();
      await waitFor(() => schedules().at(-1).body.p_deadline === null);
      assert.ok(schedules().at(-1).body.p_version > scheduled.p_version);
      const count = schedules().length;
      await append();
      const drops = (await readState()).sessions.at(-1).rows.filter(r => r.dropOf === id);
      assert.equal(drops.length, 2);
      const fillDrop = async r => { await fill('[data-row=' + JSON.stringify(r.id) + '] [data-actual=value]', 8); await saved(); };
      await fillDrop(drops[0]); await tapConfirm(drops[0].id); await saved();
      assert.equal(await evaluate("document.querySelector('#rest-bar').hidden"), true);
      assert.equal(schedules().length, count);
      await fillDrop(drops[1]);
      const last = await confirmRestRow(drops[1].id);
      const stored = (await readState()).sessions.at(-1).rows.find(r => r.id === drops[1].id);
      assert.equal(Date.parse(last.p_deadline), Date.parse(stored.confirmedAt) + stored.exercise.restSeconds * 1000);
      await click('[data-action=skip-rest]');
      await waitFor(() => schedules().at(-1).body.p_deadline === null);
    });
    await check('休息在背景到時，很久才切回來仍從切回那刻起顯示「休息結束」約 4 秒', async () => {
      await click('[data-action=edit-rest]');
      await fill('#session-options-form [name=restSeconds]', 2);
      await click('#session-options-form [type=submit]');
      await waitFor("!document.querySelector('#exercise-dialog').open");
      const id = await addRestRow();
      const background = hidden => evaluate(`(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: ${hidden} });
        document.dispatchEvent(new Event('visibilitychange'));
      })()`);
      const finished = () => evaluate("!document.querySelector('#rest-bar').hidden && document.querySelector('#rest-label').textContent === '休息結束'");
      const before = schedules().length;
      await tapConfirm(id);
      await waitFor(() => schedules().length > before);
      await background(true);
      try {
        await new Promise(resolve => setTimeout(resolve, 8000));
        await background(false);
        const back = Date.now();
        assert.equal(await finished(), true);
        await new Promise(resolve => setTimeout(resolve, 2500));
        assert.equal(await finished(), true);
        await waitFor("document.querySelector('#rest-bar').hidden");
        assert.ok(Date.now() - back >= 3500, '至少顯示約 4 秒');
      } finally {
        await evaluate('delete document.hidden; document.dispatchEvent(new Event("visibilitychange"))');
      }
    });
    await evaluate('(' + monitorRestOutput.toString() + ')()');
    await check('三秒到期前保持安靜，前景無須再點擊便輸出所選雙音鈴，同版推播不重播', async () => {
      await send('Page.bringToFront');
      await waitFor("document.visibilityState === 'visible' && document.hasFocus()");
      await click('[data-action=edit-rest]');
      await fill('#session-options-form [name=restSeconds]', 3);
      await click('#session-options-form [type=submit]');
      await waitFor("!document.querySelector('#exercise-dialog').open");
      const rowId = await addRestRow();
      await evaluate('(' + observeRestAudio.toString() + ')()');
      try {
        const current = await confirmRestRow(rowId);
        const confirmed = (await readState()).sessions.at(-1).rows.find(item => item.id === rowId);
        assert.equal(Date.parse(current.p_deadline) - Date.parse(confirmed.confirmedAt), 3000);
        await waitFor('window.restAudioNotes.length > 0');
        assert.ok(await evaluate('Date.now()') < Date.parse(current.p_deadline), '鈴聲在截止前已排入音訊時間軸');
        assert.deepEqual(await evaluate('window.restAudioNotes'), savedPreviewNotes, '到時音符與儲存的雙音試聽一致');
        await assertBellAt(current.p_deadline);
        const beforePush = await inWorker('self.pushCalls.length');
        await deliver(current);
        assert.equal(await inWorker('self.pushCalls.length'), beforePush + 1);
        assert.deepEqual(await inWorker('self.pushCalls.slice(-1).map(call => [call.title, call.silent])'), [['休息結束', true]]);
        await waitFor("document.querySelector('#rest-bar').hidden");
        assert.deepEqual(await evaluate('window.restAudioNotes'), savedPreviewNotes, '同版推播和倒數列收起都不會再啟動鈴聲');
      } finally {
        await evaluate('window.restoreRestAudio()');
      }
    });
    for (const reportedState of ['suspended', 'running']) {
      await check(`前景音訊時鐘停住且狀態為 ${reportedState} 時通知有聲，下一組只在新截止時間響鈴`, async () => {
        await waitFor("document.querySelector('#rest-bar').hidden");
        await evaluate('window.restOutput.loudAt.length = 0');
        const stalledRow = await addRestRow();
        const nextRow = await addRestRow();
        const stalled = await confirmRestRow(stalledRow);
        const end = Date.parse(stalled.p_deadline);
        await waitFor(`window.restOutput.context && Date.now() >= ${end - 900}`);
        await evaluate(`window.restOutput.interrupt(${reportedState === 'running'})`);
        const frozenTime = await evaluate('window.restOutput.context.currentTime');
        assert.ok(await evaluate('Date.now()') < end, '音訊時鐘在倒數期間停住');
        await waitFor(`Date.now() > ${end + 100}`);
        assert.equal(await evaluate('window.restOutput.context.currentTime'), frozenTime);
        await deliver(stalled);
        assert.deepEqual(await inWorker('self.pushCalls.slice(-1).map(call => [call.title, call.silent])'), [['休息結束', false]]);
        assert.deepEqual(await evaluate('window.restOutput.loudAt'), []);
        await evaluate('window.restOutput.allowResume()');
        const next = await confirmRestRow(nextRow);
        assert.ok(next.p_version > stalled.p_version);
        await assertBellAt(next.p_deadline);
      });
    }
    await check('舊版前景已響收據在螢幕鎖定、無視窗或失去焦點時仍要求系統通知音', async () => {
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
    await check('零秒休息在儲存後才取得可用音訊時，仍立即輸出一次所選鈴聲', async () => {
      await waitFor("document.querySelector('#rest-bar').hidden");
      await click('[data-action=edit-rest]');
      await fill('#session-options-form [name=restSeconds]', 0);
      await click('#session-options-form [type=submit]');
      await waitFor("!document.querySelector('#exercise-dialog').open");
      const rowId = await addRestRow();
      await evaluate('(' + observeRestAudio.toString() + ')()');
      await evaluate(`(async () => {
        const audio = window.restOutput.context;
        window.restOutput.loudAt.length = 0;
        const resume = audio.resume.bind(audio);
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        audio.resume = () => gate.then(resume);
        window.releaseZeroRestAudio = () => { delete audio.resume; release(); };
        await audio.suspend();
      })()`);
      try {
        await tapConfirm(rowId);
        await waitFor("document.querySelector('#rest-bar.finished:not([hidden])')");
        const endedAt = await deadline();
        assert.equal((await readState()).sessions.at(-1).rows.find(row => row.id === rowId).confirmed, true);
        assert.deepEqual(await evaluate('window.restOutput.loudAt'), []);
        await evaluate('window.releaseZeroRestAudio()');
        await assertBellAt(new Date(endedAt).toISOString());
        await waitFor("document.querySelector('#rest-bar').hidden");
        assert.deepEqual(await evaluate('window.restAudioNotes'), savedPreviewNotes);
      } finally {
        await evaluate('window.releaseZeroRestAudio(); delete window.releaseZeroRestAudio; window.restoreRestAudio()');
      }
    });
  } finally {
    await evaluate('window.restOutput?.restore()');
    await send('Target.detachFromTarget', { sessionId }, null);
  }

  await check('換動作 15 秒與輪間 120 秒共用推播排程，補記另一張卡及 0 秒換側均保留正確收據', async () => {
    await click('[data-action=leave-session]');
    await click('[data-tab=plan]');
    await click('[data-action=select-plan-day][data-day="1"]');
    await click('.plan-item .plan-menu summary'); await click('.plan-item [data-action=link-next]');
    for (const [key, seconds] of [['transitionSeconds',15],['roundRestSeconds',120]]) {
      await click('[data-action=edit-group-rest][data-key=' + key + ']');
      await fill('#plan-rest-form input', seconds); await click('#plan-rest-form [type=submit]');
    }
    const splitSquat = (await readState()).exercises.find(move => move.name === '啞鈴保加利亞分腿蹲' && move.unilateral);
    await click('[data-action=choose-plan-exercise]'); await fill('#exercise-search', splitSquat.name);
    await click('[data-action=pick-exercise][data-id="' + splitSquat.id + '"]');
    const sideId = await evaluate('document.activeElement.dataset.item');
    const planSideCard = '[data-item="' + sideId + '"]';
    for (let extra = 0; extra < 2; extra++) await click(planSideCard + ' [data-action=remove-set]');
    await fill(planSideCard + ' [data-plan-field=value]', 8);
    await click('[data-action=save-plan]'); await saved();
    await click('[data-tab=training]'); await fill('#start-form [name=day]', 1);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    const cards = await evaluate("Array.from(document.querySelectorAll('.session-heading'), card => '[data-item-id=' + JSON.stringify(card.dataset.itemId) + ']')");
    const confirm = async selector => {
      await click(selector + ' [data-action=confirm-row]');
      await saved();
    };
    for (const [index, seconds] of [[0,15],[1,120]]) {
      const previous = schedules().length;
      await confirm(cards[index]);
      await waitFor(() => schedules().length > previous && schedules().at(-1).body.p_deadline != null);
      const s = (await readState()).sessions.at(-1);
      const row = s.rows.find(r => r.itemId === s.plannedItems[index].id && r.confirmed);
      assert.equal(Date.parse(schedules().at(-1).body.p_deadline), Date.parse(row.confirmedAt) + seconds * 1000);
    }
    const round = schedules().at(-1).body;
    await click(cards[0] + ' [data-action=session-options]');
    await click('[data-action=advanced-page][data-page=drops]');
    await click('[data-action=append-drop]');
    await waitFor("!document.querySelector('#exercise-dialog').open");
    const drop = cards[0] + ' .drop-row';
    await fill(drop + ' [data-actual=value]', 8); await saved(); await confirm(drop);
    assert.deepEqual(schedules().at(-1).body, round);
    assert.equal(await deadline(), Date.parse(round.p_deadline));
    const sideCard = '[data-item-id="' + sideId + '"]';
    assert.equal(await evaluate(`document.querySelector('${sideCard} [data-action=edit-side-rest]')`), null);
    assert.equal(await evaluate(`document.querySelectorAll('${sideCard} [data-action=confirm-row]').length`), 2);
    const beforeSide = schedules().length;
    await confirm(sideCard);
    await waitFor(() => schedules().length > beforeSide && schedules().at(-1).body.p_deadline === null);
    assert.equal(await evaluate("document.querySelector('#rest-bar').hidden"), true);
  });

  await check('本機推播優先於 iPhone 捷徑，儲存音色仍保留原先的捷徑偏好', async () => {
    await openSetting('shortcut');
    assert.ok(await evaluate("document.querySelector('[name=shortcutEnabled]').disabled"));
    assert.equal(await evaluate("document.querySelector('#shortcut-settings').open"), false, '推播已開時收起 iPhone 捷徑');
    await click('#profile-form button[type=submit]'); await saved();
    assert.equal((await readState()).profile.shortcutEnabled, true);
  });

  await check('登出會在原帳號撤銷推播，換帳號後不繼承此裝置的推播開關', async () => {
    const registered = rpc('register_rest_push').length;
    const lastDevice = rpc('register_rest_push').at(-1);
    assert.equal(lastDevice.userId, cloudFixture.accounts.b.id);
    await openSetting('cloud');
    await click('[data-action=cloud-sync]'); await synced();
    await click('[data-action=cloud-logout]');
    await waitFor("document.querySelector('#cloud-email-form')");
    const revoked = rpc('disable_rest_push').at(-1);
    assert.equal(revoked.userId, lastDevice.userId);
    assert.equal(revoked.body.p_device_id, lastDevice.body.p_device_id);
    await login('a');
    await waitFor("document.querySelector('#cloud-account-choice')");
    await openSetting('shortcut');
    assert.equal(await evaluate("document.querySelector('[name=shortcutEnabled]').disabled"), false);
    assert.equal(await evaluate("document.querySelector('#shortcut-settings').open"), true, '推播沒開時展開 iPhone 捷徑');
    assert.equal(rpc('register_rest_push').length, registered);
  });

  await check('休息期間 App 被系統關掉，到時後重開顯示一次「休息結束」，再開就不顯示', () => fresh(async () => {
    await click('[data-tab=training]'); await waitFor("document.querySelector('#start-form')");
    await fill('#start-form [name=day]', 1); await evaluate("document.querySelector('#start-form').requestSubmit()");
    await waitFor("document.querySelector('[data-action=confirm-row]')");
    await click('[data-action=confirm-row]'); await saved();
    await waitFor("!document.querySelector('#rest-bar').hidden");
    const reopen = async () => {
      await evaluate('sessionStorage.clear(); window.beforeRestReload = true');
      await send('Page.reload');
      await waitFor("!window.beforeRestReload && document.querySelector('#rest-bar') && document.querySelector('main')?.textContent && document.readyState === 'complete'");
    };
    await evaluate(`(() => { const rest = JSON.parse(localStorage.getItem('fitness.last-rest'));
      rest.endsAt = Date.now() - 60000; localStorage.setItem('fitness.last-rest', JSON.stringify(rest)); })()`);
    await reopen();
    await waitFor("document.querySelector('#rest-bar.finished:not([hidden]) #rest-label')?.textContent === '休息結束'");
    await waitFor("document.querySelector('#rest-bar').hidden");
    assert.equal(await evaluate("localStorage.getItem('fitness.last-rest')"), null);
    await reopen();
    await new Promise(resolve => setTimeout(resolve, 1500));
    assert.equal(await evaluate("document.querySelector('#rest-bar').hidden"), true);
  }));

  for (const answer of ['denied', 'granted']) {
    const skip = answer === 'granted';
    await check(skip ? '等待通知授權時略過休息，允許後不會再排已略過的提醒' : '拒絕系統通知仍能記錄、計時及延長，後續操作不再詢問', () => fresh(async () => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + mockPushDevice.toString() + ')()' });
      await openSetting('cloud'); await login('b');
      await click('[data-tab=training]'); await waitFor("document.querySelector('#start-form')");
      await fill('#start-form [name=day]', 1); await evaluate("document.querySelector('#start-form').requestSubmit()");
      await waitFor("document.querySelector('[data-action=confirm-row]')");
      const before = schedules().length;
      await evaluate(`window.restPermissionAnswer = ${JSON.stringify(answer)}; window.holdRestPermission = true;`);
      const tap = await send('Runtime.evaluate', { userGesture: true, expression: "document.querySelector('[data-action=confirm-row]').click()" });
      assert.equal(tap.exceptionDetails, undefined);
      await waitFor("window.allowRestPermission && !document.querySelector('#rest-bar').hidden");
      const original = await deadline();
      if (skip) await click('[data-action=skip-rest]');
      await evaluate('window.allowRestPermission()');
      if (skip) {
        await waitFor("JSON.parse(localStorage.getItem('fitness.rest-push.v1'))?.enabled");
        assert.ok(await evaluate("document.querySelector('#rest-bar').hidden"));
      } else {
        await waitFor("document.querySelector('#rest-push-state').textContent === '螢幕鎖定提醒未就緒'");
        await click('[data-action=extend-rest]');
        assert.equal(await deadline(), original + 30000);
        assert.deepEqual(await evaluate('window.pushDeviceCalls'), { permission: 1, subscribe: 0 });
        await openSetting('shortcut');
        assert.match(await evaluate("document.querySelector('#rest-push-hint').textContent"), /系統設定允許通知/);
      }
      assert.equal(schedules().length, before);
      assert.ok((await readState()).sessions.at(-1).rows.some(row => row.confirmed));
    }));
  }
}
