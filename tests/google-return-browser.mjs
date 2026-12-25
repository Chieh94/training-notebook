import assert from 'node:assert/strict';
import { uninitializedPlan } from './fixtures.mjs';

export async function checkGoogleReturns({ check, fresh, secondWindow, evaluate, click, send, waitFor, screenshot, hold, holdAsset, fixture, origin }) {
  const modal = "document.getElementById('task-progress')";
  const recovery = "document.getElementById('login-recovery')";
  const loginText = '正在建立本機資料，第一次需要一點時間，請勿關閉 App。';
  const open = modal + '?.open';
  const hasAccount = "Boolean(document.querySelector('#cloud-panel .cloud-email'))";
  const finished = hasAccount + " && !document.querySelector('[data-action=cloud-sync]').disabled";
  const exchanges = () => fixture.calls.filter(c => c.method === 'POST' && c.pathname === '/auth/v1/token' && c.search === '?grant_type=pkce').length;
  const logs = "Object.keys(localStorage).filter(k => k.startsWith('training-notebook-login-log-')).map(k => JSON.parse(localStorage[k]))";
  const cold = operation => fresh(operation, { cold: true });
  const cloud = async () => {
    await click('[data-tab=profile]');
    await waitFor("document.querySelector('[data-section=cloud]')");
    await click('[data-section=cloud]');
    await waitFor("document.querySelector('[data-action=cloud-google]')");
  };
  const cloudLogout = async () => {
    await click('[data-tab=profile]'); await waitFor("document.querySelector('[data-section=cloud]')");
    await click('[data-section=cloud]'); await waitFor(finished);
    await click('[data-action=cloud-logout]'); await waitFor("document.querySelector('[data-action=cloud-google]')");
  };
  const start = async () => { await cloud(); await click('[data-action=cloud-google]'); };
  const checkEarly = async () => {
    try { await waitFor(open, 5000); }
    catch {
      const state = await evaluate(`({
        code: new URL(location.href).searchParams.has('code'), boot: Boolean(window.googleReturn),
        first: JSON.parse(localStorage.getItem('training-notebook-google-attempt-v1'))?.first,
        online: navigator.onLine, ready: document.readyState, modal: !!document.getElementById('task-progress'),
        attached: !!document.querySelector('#login-recovery button')?.onclick,
        steps: (${logs}).map(record => Object.keys(record.steps))
      })`);
      throw new Error('首畫未開啟 ' + JSON.stringify(state));
    }
    assert.equal(await evaluate(modal + ".querySelector('[role=status]').innerText"), loginText);
    assert.ok(await evaluate(modal + ".querySelector('[role=progressbar]').getBoundingClientRect().width > 100"));
  };
  await check('冷啟動慢速 3G 的首繪有定稿進度，CSS 與模組放行後接手同一個框', () => cold(async () => {
    const css = holdAsset('/styles.css'), app = holdAsset('/src/app.mjs'), token = hold('/auth/v1/token');
    try {
      await send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50000, uploadThroughput: 50000 });
      await start();
      await waitFor(() => css.received && app.received);
      await checkEarly();
      await waitFor("performance.getEntriesByName('first-contentful-paint').length > 0");
      assert.deepEqual(await evaluate('(async()=>[!!navigator.serviceWorker.controller, await caches.keys()])()'), [false, []]);
      await evaluate('window.earlyDialog = ' + modal + '; void 0');
      await screenshot('google-return-cold-first-paint.png');
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
      assert.ok(await evaluate(open));
      await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      css.release(); app.release();
      await waitFor(() => token.received);
      await waitFor(modal + ".open && !" + modal + ".hasAttribute('data-early')");
      assert.ok(await evaluate('window.earlyDialog === ' + modal));
      token.release();
      await waitFor(finished);
      const [record] = await evaluate(logs);
      for (const stage of ['html', 'modules', 'database', 'authenticated', 'cloudRead', 'localWrite', 'complete']) assert.ok(stage in record.steps, stage);
      const exported = await evaluate(`(async () => {
        let data, original = URL.createObjectURL;
        URL.createObjectURL = blob => { data = blob.text(); return original.call(URL, blob); };
        try { document.querySelector('[data-action=export-login-log]').click(); return JSON.parse(await data); }
        finally { URL.createObjectURL = original; }
      })()`);
      assert.deepEqual(exported, [record]);
      assert.doesNotMatch(JSON.stringify(exported), /token|email|verifier|@|https?:|\?code/i);
    } finally { css.release(); app.release(); token.release(); }
  }));

  await check('舊版發起的登入只帶 verifier，等 IndexedDB 確認未綁定才顯示首次進度', () => cold(async () => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source:
      "if (new URL(location.href).searchParams.has('code')) localStorage.removeItem('training-notebook-google-attempt-v1');" });
    const app = holdAsset('/src/app.mjs'), token = hold('/auth/v1/token');
    try {
      await start(); await waitFor(() => app.received);
      await waitFor("Boolean(window.googleReturn && document.querySelector('#login-recovery button')?.onclick)");
      assert.equal(await evaluate(open), false);
      app.release(); await waitFor(() => token.received); await checkEarly();
      token.release(); await waitFor(finished);
    } finally { app.release(); token.release(); }
  }));

  await check('舊版首頁沒有啟動監控時，新模組仍能開啟可操作的訓練頁', () => cold(async () => {
    const app = holdAsset('/src/app.mjs');
    try {
      await send('Page.navigate', { url: origin + '/' }); await waitFor(() => app.received);
      // Before this release the inline bootstrap returned null on the clean start URL.
      await waitFor("typeof document.querySelector('#login-recovery button')?.onclick === 'function'");
      await evaluate('window.googleReturn = null');
      app.release(); await waitFor("document.querySelector('#start-form')");
      await click('[data-tab=profile]'); await waitFor("document.querySelector('[data-section=cloud]')");
    } finally { app.release(); }
  }));

  for (const failure of ['moduleError', 'timeout']) {
    await check(failure === 'timeout' ? '模組延遲滿實際 60 秒後解鎖並可重新整理' : '主模組下載失敗立即解鎖，可用鍵盤重新整理', () => cold(async () => {
      const app = holdAsset('/src/app.mjs');
      try {
        if (failure === 'moduleError') await evaluate(`for (let i = 0; i < 20; i++) {
          const started = Date.now() - 60000 + i;
          localStorage.setItem('training-notebook-login-log-' + started + '-old', JSON.stringify({ started, steps: { html: 0 } }));
        }`);
        await start(); await waitFor(() => app.received); await checkEarly();
        if (failure === 'moduleError') app.release(true);
        await waitFor('!' + recovery + '.hidden', failure === 'timeout' ? 68000 : 3000);
        assert.equal(await evaluate(open), false);
        assert.equal(await evaluate(recovery + ".querySelector('p').innerText"), '登入還沒完成，請重新整理再試一次。');
        const records = await evaluate(logs);
        const record = records.find(r => failure in r.steps);
        if (failure === 'moduleError') assert.equal(records.length, 20);
        assert.ok(record.steps[failure] >= (failure === 'timeout' ? 59950 : 0));
        assert.ok(await evaluate(recovery + ".querySelector('button') === document.activeElement"));
        await screenshot('google-return-' + failure + '.png');
        await app.release();
        await waitFor("document.readyState === 'complete'");
        const loads = await evaluate("Number(sessionStorage.getItem('progress-test-loads'))");
        await send('Page.bringToFront');
        if (failure === 'moduleError') {
          await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
          await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
        } else {
          const point = await evaluate("(()=>{const r=document.querySelector('#login-recovery button').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
          await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
          await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
        }
        await waitFor("Number(sessionStorage.getItem('progress-test-loads')) > " + loads);
        await waitFor(finished);
      } finally { app.release(); }
    }));
  }

  await check('模組接手後前景補判原截止時間，遲到雲端讀取不寫入，重開以已存登入補同步', () => cold(async () => {
    const get = hold('/rest/v1/training_documents', 'GET');
    try {
      await start(); await waitFor(() => get.received);
      await waitFor(modal + ".querySelector('[role=progressbar]').ariaValueNow === '25'");
      await evaluate(`const realNow = Date.now; Date.now = () => realNow() + 61000;
        window.dispatchEvent(new Event('focus')); Date.now = realNow;`);
      await waitFor('!' + recovery + '.hidden'); get.release();
      await waitFor(logs + ".some(r => 'syncEnd' in r.steps)");
      assert.equal(await evaluate(open), false);
      const accountId = "(async()=>{const s = await (await import('./src/storage.mjs')).openStore(); try {return (await s.loadBundle()).sync.accountId;} finally {s.close();}})()";
      assert.equal(await evaluate(accountId), null);
      const calls = exchanges();
      assert.equal(await evaluate('location.search'), '');
      await click('#login-recovery button'); await waitFor("document.querySelector('#start-form')");
      await waitFor(async () => await evaluate(accountId) === fixture.accounts.a.id);
      assert.equal(exchanges(), calls);
    } finally { get.release(); }
  }));

  await check('換碼後 IndexedDB 停滯，回前景自動用已存帳號進入可操作的首頁，換碼只有一次', () => cold(async () => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      if (new URL(location.href).searchParams.has('code')) {
        Object.defineProperty(navigator, 'locks', {value: undefined});
        const open = indexedDB.open.bind(indexedDB);
        indexedDB.open = (...args) => {
          const request = open(...args);
          if (args[0] === 'personal-strength') request.addEventListener('success', event => {
            event.stopImmediatePropagation(); window.releaseDatabase = () => request.onsuccess.call(request, event);
          }, {once: true});
          return request;
        };
      }` });
    const before = exchanges();
    await start();
    await waitFor("window.releaseDatabase && localStorage.getItem('training-notebook-auth-v1')");
    await checkEarly();
    await evaluate(`const realNow = Date.now; Date.now = () => realNow() + 9000;
      window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true})); Date.now = realNow;`);
    await waitFor("document.querySelector('#start-form') && !window.releaseDatabase");
    await click('[data-tab=profile]'); await waitFor("document.querySelector('[data-section=cloud]')");
    await click('[data-section=cloud]'); await waitFor(finished);
    assert.equal(await evaluate("document.querySelector('.cloud-email').textContent"), fixture.accounts.a.email);
    assert.equal(exchanges(), before + 1);
    assert.equal(await evaluate(open), false);
    assert.ok(await evaluate(logs + ".some(r => 'reopen' in r.steps)"));
  }));

  await check('登入完成後回到無回傳碼的首頁，卡住只自動重開一次，持續故障可點重新整理', () => cold(async () => {
    await start(); await waitFor(finished);
    const before = exchanges(), uploads = fixture.uploads.length;
    const loads = () => evaluate("Number(sessionStorage.getItem('progress-test-loads'))");
    const previous = await loads();
    const gate = await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const open = indexedDB.open.bind(indexedDB);
      indexedDB.open = (...args) => {
        const request = open(...args);
        if (args[0] === 'personal-strength') request.addEventListener('success', event => {
          event.stopImmediatePropagation(); window.heldStartup = true;
        }, {once: true});
        return request;
      };` });
    const resumeAfter = ms => evaluate(`const original = Date.now; Date.now = () => original() + ${ms};
      window.dispatchEvent(new Event('focus')); Date.now = original;`);
    await send('Page.navigate', { url: origin + '/' });
    await waitFor("window.heldStartup && document.querySelector('#startup-message')");
    assert.equal(await evaluate(modal + ".querySelector('[role=status]').textContent"), '已登入，正在開啟健身紀錄…');
    await resumeAfter(9000);
    await waitFor(async () => await loads() === previous + 2 && await evaluate('window.heldStartup'));
    await resumeAfter(61000);
    await waitFor('!' + recovery + '.hidden');
    assert.equal(await loads(), previous + 2);
    assert.equal(await evaluate(open), false);
    assert.match(await evaluate(recovery + ".querySelector('p').textContent"), /開啟健身紀錄/);
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: gate.identifier });
    await click('#login-recovery button'); await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=profile]'); await waitFor("document.querySelector('[data-section=cloud]')");
    await click('[data-section=cloud]'); await waitFor(finished);
    assert.equal(await evaluate("document.querySelector('.cloud-email').textContent"), fixture.accounts.a.email);
    assert.equal(exchanges(), before); assert.equal(fixture.uploads.length, uploads);
  }));

  await check('雙視窗同碼只換一次與上傳一次，舊碼遇到另一帳號保留錯誤', () => cold(async () => {
    fixture.googleAccount = 'b';
    const before = exchanges();
    const uploads = fixture.uploads.length;
    await evaluate("(async()=>{const s=await (await import('./src/storage.mjs')).openStore(); try {await s.save(await s.load());} finally {s.close();}})()");
    const token = hold('/auth/v1/token'), read = hold('/rest/v1/training_documents', 'GET');
    try {
      await start(); await waitFor(() => token.received);
      const callback = fixture.lastGoogleReturn;
      await secondWindow(callback, async () => {
        await waitFor("location.search === '' && document.querySelector('#cloud-panel')");
        token.release(); await waitFor(() => read.received);
        await waitFor(logs + ".some(r => 'duplicate' in r.steps)");
        read.release(); await waitFor(finished);
        assert.equal(await evaluate("document.querySelector('#cloud-panel .cloud-error')"), null);
        assert.equal(exchanges(), before + 1);
        assert.equal(fixture.uploads.length, uploads + 1);
        await evaluate("(async()=>{const api=(await import('./src/supabase.mjs')).createSupabaseClient();await api.verifyOTP('a@example.test','123456');})()");
        await send('Page.navigate', { url: callback });
        await waitFor("document.querySelector('.cloud-error')?.textContent === 'Google 登入沒有完成，請再試一次。'");
        assert.equal(await evaluate("document.querySelector('.cloud-email').textContent"), 'a@example.test');
        assert.equal(fixture.uploads.length, uploads + 1);
      });
    } finally { token.release(); read.release(); fixture.googleAccount = 'a'; }
  }));

  await check('名額已滿時 Google 與 Email 登入都顯示額滿', () => cold(async () => {
    const message = "document.querySelector('.cloud-error')?.textContent === '目前名額已滿，暫時無法註冊。'";
    fixture.googleAccount = null; fixture.signupFull = true;
    try {
      await start(); await waitFor(message);
      assert.equal(await evaluate('location.search + location.hash'), '');
      await evaluate("(()=>{document.querySelector('#cloud-email-form [name=email]').value='new@example.test';document.querySelector('#cloud-email-form').requestSubmit();})()");
      await waitFor("!document.querySelector('#cloud-panel [disabled]')"); await waitFor(message);
    } finally { fixture.googleAccount = 'a'; fixture.signupFull = false; }
  }));

  await check('原視窗在沒有回傳碼時讀回登入，同次前景事件保留課表草稿並合併同步', () => cold(async () => {
    await click('[data-tab=plan]');
    await waitFor("document.querySelector('[data-plan-field=value]')");
    await evaluate(`const field = document.querySelector('[data-plan-field=value]');
      field.value = '13'; field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));`);
    await secondWindow(origin + '/', async () => {
      await waitFor("document.querySelector('#start-form')");
      await start(); await waitFor(finished);
    });
    await send('Page.bringToFront');
    await waitFor("!document.getElementById('header-cloud-status').hidden");
    const reads = () => fixture.calls.filter(c => c.method === 'GET' && c.pathname === '/rest/v1/training_documents').length;
    const gate = hold('/rest/v1/training_documents', 'GET'), before = reads();
    try {
      await evaluate(`window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}));
        document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus'));`);
      await waitFor(() => gate.received);
      gate.release(); await waitFor(() => reads() > before);
      await new Promise(resolve => setTimeout(resolve, 300));
      assert.equal(reads(), before + 1);
      assert.equal(await evaluate("document.querySelector('[data-plan-field=value]').value"), '13');
    } finally { gate.release(); }
  }));

  await check('乾淨首頁在另一個登入視窗同步時可以操作，完成後讀回同一份資料', () => cold(async () => {
    const read = hold('/rest/v1/training_documents', 'GET');
    const reads = () => fixture.calls.filter(c => c.method === 'GET' && c.pathname === '/rest/v1/training_documents').length;
    try {
      await start(); await waitFor(() => read.received);
      const before = reads(), auth = exchanges();
      await secondWindow(origin + '/', async () => {
        await waitFor("document.querySelector('#start-form') && !document.querySelector('#task-progress').open");
        await click('[data-tab=profile]'); await waitFor("document.querySelector('[data-section=cloud]')");
        await click('[data-section=cloud]'); await waitFor(hasAccount);
        assert.equal(reads(), before);
        read.release(); await waitFor(logs + ".some(r => 'peerComplete' in r.steps)");
        await waitFor(finished);
        assert.equal(exchanges(), auth);
        assert.equal(reads(), before + 1, '只有放行的原視窗讀取抵達伺服器');
      });
    } finally { read.release(); }
  }));

  await check('P257 首次 Google 登入取回未補角色的雲端舊檔，首畫有進度、無衝突且只回傳一次', () => cold(async () => {
    const old = uninitializedPlan();
    const remote = fixture.seed('a', old);
    const uploads = fixture.uploads.length;
    const app = holdAsset('/src/app.mjs');
    try {
      await start(); await waitFor(() => app.received); await checkEarly();
      app.release(); await waitFor(finished);
      await waitFor(() => fixture.uploads.length === uploads + 1);
      const latest = fixture.rows.get(fixture.accounts.a.id);
      assert.equal(latest.revision, remote.revision + 1);
      assert.equal(latest.data.profile.progressionRolesInitialized, true);
      assert.equal(latest.data.programs.length, old.programs.length + 1);
      assert.equal(await evaluate("document.querySelector('#cloud-status').textContent"), '已同步');
      assert.equal(await evaluate(logs + ".some(r => 'conflict' in r.steps || 'timeout' in r.steps)"), false);
    } finally { app.release(); }
  }));

  const homeButton = "document.querySelector('#home-login:not([hidden]) [data-action=cloud-google]:not(:disabled)')";
  const homeLogin = async () => { await waitFor(homeButton); await click('#home-login [data-action=cloud-google]'); };
  const onHome = "Boolean(document.querySelector('#start-form') && !document.querySelector('#cloud-panel'))";

  await check('P430 首頁按一下就用 Google 登入，回來留在首頁並取回紀錄，登入後按鈕消失', () => cold(async () => {
    const before = exchanges(), app = holdAsset('/src/app.mjs');
    try {
      await homeLogin(); await waitFor(() => app.received); await checkEarly();
      app.release();
      await waitFor(onHome + " && document.querySelector('#header-cloud-status').textContent === '已同步' && !" + open);
      assert.equal(await evaluate("document.querySelector('#home-login').hidden"), true);
      assert.equal(await evaluate("document.querySelector('#notice').hidden"), true);
      assert.equal(exchanges(), before + 1);
      assert.equal(await evaluate("sessionStorage.getItem('training-notebook-login-from-home')"), null);
    } finally { app.release(); }
  }));

  await check('P430 首頁登入沒完成時在按鈕下方說明，可再按一次', () => cold(async () => {
    fixture.googleAccount = null;
    try {
      await homeLogin();
      await waitFor(onHome + " && document.querySelector('#home-login .cloud-error')?.textContent === 'Google 登入沒有完成，請再試一次。'");
      await screenshot('home-google-error.png');
    } finally { fixture.googleAccount = 'a'; }
    await homeLogin();
    await waitFor(onHome + " && document.querySelector('#header-cloud-status').textContent === '已同步'");
    assert.equal(await evaluate("document.querySelector('#home-login').hidden"), true);
  }));

  await check('P430 從首頁登入到空帳號會留在首頁說明可能用了別的帳號', () => cold(async () => {
    const kept = new Map(fixture.rows); fixture.rows.clear();
    try {
      await homeLogin();
      await waitFor(onHome + " && /可能是用別的帳號登入/.test(document.querySelector('#notice').textContent)");
      assert.equal(await evaluate("document.querySelector('#notice').hidden"), false);
    } finally { fixture.rows.clear(); for (const [key, row] of kept) fixture.rows.set(key, row); }
  }));

  await check('P430 從首頁換成另一個帳號時帶到登入頁選擇', () => cold(async () => {
    await homeLogin();
    await waitFor(onHome + " && document.querySelector('#header-cloud-status').textContent === '已同步' && !" + open);
    await cloudLogout();
    await click('[data-tab=training]');
    fixture.googleAccount = 'b';
    try {
      await homeLogin();
      await waitFor("document.querySelector('#cloud-account-choice')");
      assert.equal(await evaluate("Boolean(document.querySelector('#cloud-panel'))"), true);
    } finally { fixture.googleAccount = 'a'; }
  }));
}
