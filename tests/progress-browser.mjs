import assert from 'node:assert/strict';

// Serve real versions of the app worker. Only these fixtures hold installation, break an asset, or defer activation.
export function createUpdateFixture() {
  let version, options;
  return {
    set(name, settings = {}) { version = name; options = settings; },
    transform(name, data) {
      if (!version || name !== 'sw.js') return null;
      let source = data.toString().replace(/const CACHE_NAME = '[^']+';/, `const CACHE_NAME = 'training-notebook-test-${version}';`);
      if (options.broken) source = source.replace('ASSETS.map(asset', "[...ASSETS, './missing-progress-test.mjs'].map(asset");
      if (options.noTakeover) source = source.replace("=== 'APPLY_UPDATE'", "=== 'TEST_TAKE_OVER'");
      if (options.hold) source += `
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        self.addEventListener('install', event => event.waitUntil(gate));
        self.addEventListener('message', event => { if (event.data?.type === 'TEST_INSTALL') release(); });`;
      return Buffer.from(source);
    },
  };
}

export async function checkProgressFlows({ check, fresh, evaluate, click, fill, send, waitFor, screenshot, hold, fixture, worker }) {
  const modal = "document.querySelector('#task-progress')";
  const visible = modal + '.open';
  const value = "document.querySelector('#task-progress [role=progressbar]').getAttribute('aria-valuenow')";
  const count = () => evaluate("Number(sessionStorage.getItem('progress-test-loads'))");
  const reg = 'await navigator.serviceWorker.getRegistration()';
  const checkRow = '[data-action=check-update]';
  const settings = async () => {
    await click('[data-tab=profile]'); await waitFor("document.querySelector('.settings-list')");
  };
  const cloud = async () => { await settings(); await click('[data-section=cloud]'); };
  const language = async code => {
    await settings(); await click('[data-section=language]'); await click(`[data-lang="${code}"]`); await click('#settings-back');
  };
  const fillRatio = "document.querySelector('.progress-track span').getBoundingClientRect().width / document.querySelector('.progress-track').clientWidth";
  const active = () => waitFor("navigator.serviceWorker.controller?.state === 'activated'");
  const background = () => evaluate(`(async()=>{ const r=${reg}; await r.update(); })()`);
  const release = () => evaluate(`(async()=>{ const r=${reg}; r.installing.postMessage({type:'TEST_INSTALL'}); })()`);
  const revision = async (name, options = {}) => {
    worker.set(name, options); await background();
    await waitFor(`(async()=>Boolean((${reg})?.${options.hold ? 'installing' : 'waiting'}))()`);
  };
  const pauseComparison = () => evaluate(`(() => {
    const original = ServiceWorkerRegistration.prototype.update;
    ServiceWorkerRegistration.prototype.update = function() {
      ServiceWorkerRegistration.prototype.update = original;
      return new Promise((resolve,reject) => { window.compareNow = () => original.call(this).then(resolve,reject); });
    };
  })()`);
  const protectedModal = async (expected, completed) => {
    await waitFor(`${visible} && ${value} === '${completed}'`);
    assert.equal(await evaluate(`${modal}.querySelector('[role=status]').innerText`), expected);
    assert.equal(await evaluate(`${modal}.innerText.trim()`), expected);
    assert.equal(await evaluate("document.querySelector('.app-shell').getAttribute('aria-busy')"), 'true');
    await send('Input.dispatchKeyEvent', { type:'keyDown', key:'Escape', code:'Escape', windowsVirtualKeyCode:27 });
    await send('Input.dispatchKeyEvent', { type:'keyUp', key:'Escape', code:'Escape', windowsVirtualKeyCode:27 });
    await send('Input.dispatchMouseEvent',{type:'mousePressed', x:48,y:781,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased', x:48,y:781,button:'left',clickCount:1});
    assert.ok(await evaluate(visible)); assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'),true);
  };
  const loginText = '正在建立本機資料，第一次需要一點時間，請勿關閉 App。';
  const updateText = '正在更新 App，需要一點時間，完成後會自動重新開啟。';

  for (const method of ['Google','Email']) {
    await check(`全新裝置 ${method} 首次連結顯示進度，寄碼、重登及手動重試不顯示`, () => fresh(async () => {
      await active();
      if (method === 'Email') await language('ja');
      const expected = method === 'Google' ? loginText : 'この端末にデータを作成しています。初回は少し時間がかかります。アプリを閉じずにお待ちください。';
      await cloud();
      const gate = hold(method === 'Google' ? '/auth/v1/token' : '/auth/v1/verify');
      const read = hold('/rest/v1/training_documents','GET');
      try {
        if (method === 'Google') {
          fixture.googleAccount = 'a'; await click('[data-action=cloud-google]');
        } else {
          await fill('#cloud-email-form [name=email]','a@example.test');
          await evaluate("document.querySelector('#cloud-email-form').requestSubmit()");
          await waitFor("document.querySelector('#cloud-code-form')"); assert.equal(await evaluate(visible),false);
          await fill('#cloud-code-form [name=code]','123456');
          await evaluate("document.querySelector('#cloud-code-form').requestSubmit()");
        }
        await waitFor(() => gate.received);
        await protectedModal(expected,0);
        await evaluate("window.mayUpdate = false; import('./src/app.mjs').then(async app => { window.mayUpdate = await app.prepareForUpdate(); }); void 0");
        gate.release(); await waitFor(() => read.received); await protectedModal(expected,25);
        assert.equal(await evaluate('window.mayUpdate'),false);
        if (method === 'Google') { await waitFor(`${fillRatio} >= .33`); await screenshot('progress-first-login-375.png'); }
        read.release(); await waitFor(`${value} === '100' && ${visible}`);
        assert.equal(await evaluate('window.mayUpdate'),false);
        await waitFor(`!${visible} && window.mayUpdate`);
      } finally { gate.release(); read.release(); }
      await cloud();
      const manual = hold('/rest/v1/training_documents','GET');
      try { await click('[data-action=cloud-sync]'); await waitFor(() => manual.received); assert.equal(await evaluate(visible),false); }
      finally { manual.release(); }
      await waitFor("!document.querySelector('[data-action=cloud-sync]').disabled");
      await click('[data-action=cloud-logout]'); await waitFor("document.querySelector('[data-action=cloud-google]')");
      const relog = hold('/rest/v1/training_documents','GET');
      try {
        fixture.googleAccount = 'a'; await click('[data-action=cloud-google]'); await waitFor(() => relog.received);
        assert.equal(await evaluate(visible),false);
      } finally { relog.release(); }
      await waitFor("document.querySelector('[data-action=cloud-sync]') && !document.querySelector('[data-action=cloud-sync]').disabled");
    }));
  }

  await check('首次離線安裝與手動無新版都不重載，比對中停用版本列', async () => {
    worker.set('initial', {hold:true});
    await fresh(async () => {
      await settings(); await waitFor(`(async()=>Boolean((${reg})?.installing))()`);
      const before = await count(); await click(checkRow); assert.equal(await evaluate(visible),false);
      await release(); await active(); assert.equal(await count(),before);
      await pauseComparison(); await click(checkRow);
      assert.deepEqual(await evaluate("Array.from(document.querySelector('[data-action=check-update]').children, e=>e.textContent)"),['App 版本','檢查中…','›']);
      assert.equal(await evaluate("document.querySelector('[data-action=check-update]').disabled"),true);
      await evaluate('compareNow()'); await waitFor("document.querySelector('#update-panel').textContent === '目前已是最新版本。'");
      assert.equal(await evaluate(visible),false); assert.equal(await count(),before);
    });
    worker.set(null);
  });
  await check('比對新版與首次 Email 登入相遇，等待資料寫入及 400 ms 完成提示再套用', () => fresh(async () => {
    await active(); await language('en'); await pauseComparison();
    const before = await count(); await click(checkRow);
    assert.equal(await evaluate("document.querySelector('[data-action=check-update] .setting-detail').textContent"),'Checking…');
    await cloud(); await fill('#cloud-email-form [name=email]','a@example.test');
    await evaluate("document.querySelector('#cloud-email-form').requestSubmit()"); await waitFor("document.querySelector('#cloud-code-form')");
    const read = hold('/rest/v1/training_documents','GET');
    try {
      await fill('#cloud-code-form [name=code]','123456'); await evaluate("document.querySelector('#cloud-code-form').requestSubmit()");
      await waitFor(() => read.received); worker.set('overlap'); await evaluate('compareNow()');
      await waitFor(`(async()=>Boolean((${reg}).waiting))()`);
      assert.equal(await evaluate(`${modal}.querySelector('[role=status]').innerText`),'Setting up data on this device for the first time. Please keep the app open.');
      assert.equal(await count(),before); read.release();
      await waitFor(`${visible} && ${value} === '100' && document.querySelector('#task-progress-text').textContent.startsWith('Setting up')`);
      assert.ok(await evaluate(`(async()=>Boolean((${reg}).waiting))()`));
      await waitFor(`Number(sessionStorage.getItem('progress-test-loads')) === ${before+1} && document.querySelector('#start-form')`);
      assert.equal(await evaluate(`(async()=>{const store=await (await import('./src/storage.mjs')).openStore(); try { return (await store.loadBundle()).sync.accountId; } finally { store.close(); }})()`),fixture.accounts.a.id);
    } finally { read.release(); }
  }));
  worker.set(null);
  await check('背景安裝由手動檢查接手，減少動態只跳段，成功只重新開啟一次', () => fresh(async () => {
    await active(); await settings(); const before = await count();
    await revision('download', {hold:true}); assert.equal(await evaluate(visible),false);
    await click(checkRow); await protectedModal(updateText,10);
    await waitFor(`${fillRatio} >= .24`);
    await screenshot('progress-app-update-375.png');
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await waitFor("document.querySelector('.progress-track span').getAnimations().length === 0");
    await release(); await waitFor(`Number(sessionStorage.getItem('progress-test-loads')) === ${before+1} && document.querySelector('#start-form')`);
    assert.equal(await count(),before+1); assert.equal(await evaluate("caches.has('training-notebook-test-download')"),true);
  }));
  worker.set(null);
  await check('已就緒版本跳過下載，未存課表保留內容與套用鍵，儲存後可更新', () => fresh(async () => {
    await active(); await click('[data-tab=plan]'); await waitFor("document.querySelector('[data-plan-field=value]')");
    await fill('[data-plan-field=value]','13'); await settings();
    await revision('waiting'); await waitFor("document.querySelector('#apply-update')");
    const before = await count(); await click(checkRow);
    await waitFor("document.querySelector('#notice').textContent.includes('課表還有未儲存')");
    assert.equal(await evaluate(visible),false); assert.equal(await count(),before);
    assert.ok(await evaluate("Boolean(document.querySelector('#apply-update'))"));
    await click('[data-tab=plan]'); assert.equal(await evaluate("document.querySelector('[data-plan-field=value]').value"),'13');
    await click('[data-action=save-plan]'); await waitFor("document.querySelector('#save-status').textContent === '本機已存'");
    await settings(); await click(checkRow);
    await waitFor(`Number(sessionStorage.getItem('progress-test-loads')) === ${before+1} && document.querySelector('#start-form')`);
  }));
  worker.set(null);
  await check('設定手動比對期間輸入無效訓練值，保留原欄位與套用鍵且零重載', () => fresh(async () => {
    await active(); await settings(); await pauseComparison(); const before = await count(); await click(checkRow);
    await click('[data-tab=training]'); await evaluate("document.querySelector('#start-form').requestSubmit()");
    await waitFor("document.querySelector('[data-actual=rpe]')"); await fill('[data-actual=rpe]','15');
    worker.set('invalid-input'); await evaluate('compareNow()');
    await waitFor("document.querySelector('#notice').textContent === document.querySelector('[data-actual=rpe]:invalid')?.validationMessage");
    assert.equal(await evaluate(visible),false); assert.equal(await count(),before);
    assert.equal(await evaluate("document.querySelector('[data-actual=rpe]:invalid').value"),'15');
    assert.ok(await evaluate("Boolean(document.querySelector('#apply-update'))"));
  }));
  worker.set(null);
  await check('新版少一個快取檔，redundant 解除遮罩並保留舊版', () => fresh(async () => {
    await active(); await settings(); const before = await count();
    worker.set('broken',{broken:true}); await click(checkRow);
    await waitFor("document.querySelector('#update-panel').textContent.includes('暫時無法檢查更新')");
    assert.equal(await evaluate(visible),false); assert.equal(await count(),before);
    assert.equal(await evaluate("document.querySelector('[data-action=check-update]').disabled"),false);
  }));
  worker.set(null);
  await check('新版未接管在 15 秒後解鎖，遲到的 controllerchange 不重載', () => fresh(async () => {
    await active(); await settings(); const before = await count();
    await revision('no-takeover',{noTakeover:true}); await click(checkRow);
    await waitFor(`${visible} && ${value} === '95'`);
    await waitFor(`!${visible} && document.querySelector('#update-panel').textContent.includes('暫時無法檢查更新')`,22000);
    await evaluate(`(async()=>{const r=${reg}; window.lateClaim=false; navigator.serviceWorker.addEventListener('controllerchange',()=>{window.lateClaim=true},{once:true}); r.waiting.postMessage({type:'TEST_TAKE_OVER'});})()`);
    await waitFor('window.lateClaim'); assert.equal(await count(),before);
  }));
  worker.set(null);
}
