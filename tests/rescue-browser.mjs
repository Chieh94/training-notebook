// 第二階段驗收：壞資料救援（R5）、同步重試（R8）、刪除復原（S2）、本機草稿（R6）。
import assert from 'node:assert/strict';
import { exportJSON } from '../src/storage.mjs';
import { trainedState } from './data-safety-browser.mjs';

const RETRY_URL = '/rest/v1/training_documents';

export async function checkRescue({ check, fresh, secondWindow, origin, evaluate, send, click, waitFor, readState, screenshot, fixture }) {
  const store = body => evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();try{${body}}finally{s.close()}})()`);
  // 直接改 IndexedDB 裡的原始內容，模擬一筆讀不進來的資料。
  const corrupt = body => evaluate(`new Promise((resolve,reject)=>{const open=indexedDB.open('personal-strength');open.onsuccess=()=>{const db=open.result,tx=db.transaction('documents','readwrite'),docs=tx.objectStore('documents');docs.get('current').onsuccess=event=>{const record=event.target.result;(${body})(record);docs.put(record)};tx.oncomplete=()=>{db.close();resolve(true)};tx.onabort=()=>reject(tx.error)}})`);
  const reload = async selector => { await send('Page.reload'); await waitFor(`document.querySelector(${JSON.stringify(selector)})`); };
  const captureDownload = () => evaluate("(()=>{window.files=[];const create=URL.createObjectURL;URL.createObjectURL=blob=>{window.files.push(blob);return create(blob)}})()");
  const badRpe = 'record => { record.state.sessions[0].rows[0].actual.rpe = 99; }';

  await check('R5 壞資料時可下載原始資料，還原備份後正常開啟，壞掉的內容仍留著', () => fresh(async () => {
    const good = trainedState(0, 3);
    await store(`await s.save(${JSON.stringify(good)}); await s.importJSON(${JSON.stringify(exportJSON(good))});`);
    const before = await readState();
    await corrupt(badRpe);
    await reload('[data-rescue=restore]');
    assert.match(await evaluate("document.querySelector('#rescue').innerText"), /3 筆訓練/);
    assert.equal(await evaluate('scroller.scrollWidth <= innerWidth'), true);
    assert.equal(await evaluate("(()=>{const button=document.querySelector('[data-rescue=restore]');button.scrollIntoView({block:'center'});const box=button.getBoundingClientRect();return document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)===button})()"), true, '按鈕沒有被其他提示蓋住');
    await screenshot('rescue.png');
    await captureDownload();
    await click('[data-rescue=download]');
    const original = JSON.parse(await evaluate('window.files[0].text()'));
    assert.equal(original.sessions[0].rows[0].actual.rpe, 99);
    assert.equal(original.sessions.length, 3);
    await click('[data-rescue=restore]');
    await waitFor("document.querySelector('#start-form')");
    assert.deepEqual((await readState()).sessions, before.sessions);
    const kept = await store('return {copy:await s.damagedCopy(), bundle:await s.loadBundle()}');
    assert.equal(kept.copy.state.sessions[0].rows[0].actual.rpe, 99);
    assert.deepEqual([kept.bundle.sync.baseRevision, kept.bundle.sync.editSeq, kept.bundle.sync.syncedSeq], [0, 1, 0]);
    await click('[data-tab=profile]');
    await waitFor("document.querySelector('[data-section=backups]')");
    await click('[data-section=backups]');
    await waitFor("document.querySelector('[data-action=export-damaged]')");
    await captureDownload();
    await click('[data-action=export-damaged]');
    assert.equal(JSON.parse(await evaluate('window.files[0].text()')).sessions[0].rows[0].actual.rpe, 99);
  }));

  await check('R5 沒有備份時可匯入檔案；選錯檔案不會改動內容', () => fresh(async () => {
    const good = trainedState(0, 2);
    await store(`await s.save(${JSON.stringify(good)});`);
    await corrupt(badRpe);
    await reload('[data-rescue=import]');
    assert.equal(await evaluate("document.querySelector('[data-rescue=restore]')"), null);
    const choose = text => evaluate(`(()=>{const data=new DataTransfer();data.items.add(new File([${JSON.stringify(text)}],'b.json',{type:'application/json'}));document.querySelector('#rescue input[type=file]').files=data.files})()`);
    const failure = () => evaluate("document.querySelector('[data-rescue-error]').hidden ? '' : document.querySelector('[data-rescue-error]').textContent");
    await click('[data-rescue=import]');
    await waitFor("!document.querySelector('[data-rescue-error]').hidden");
    assert.equal(await failure(), '請先選擇備份檔。');
    await choose('{"schemaVersion":1}');
    await click('[data-rescue=import]');
    await waitFor("document.querySelector('[data-rescue-error]').textContent !== '請先選擇備份檔。'");
    assert.equal(await store('return (await s.inspectDamage()).raw.state.sessions[0].rows[0].actual.rpe'), 99);
    await choose(exportJSON(good));
    await click('[data-rescue=import]');
    await waitFor("document.querySelector('#start-form')");
    assert.equal((await readState()).sessions.length, 2);
  }));

  await check('R5 只有同步資訊壞掉時保留全部紀錄；較新版本的資料不提供取代', () => fresh(async () => {
    const good = trainedState(0, 2);
    await store(`await s.save(${JSON.stringify(good)});`);
    const before = await readState();
    await corrupt('record => { record.sync.syncedSeq = record.sync.editSeq + 5; }');
    await reload('[data-rescue=restore]');
    assert.match(await evaluate("document.querySelector('.rescue-choice').innerText"), /保留目前紀錄，重設同步資訊/);
    await click('[data-rescue=restore]');
    await waitFor("document.querySelector('#start-form')");
    assert.deepEqual((await readState()).sessions, before.sessions);
    await corrupt('record => { record.state.schemaVersion = 999; }');
    await reload('#rescue');
    assert.match(await evaluate("document.querySelector('#rescue').innerText"), /較新版本/);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-rescue]'),b=>b.dataset.rescue)"), ['download']);
  }));

  await check('R5 已登入時可改從雲端下載，不會把資料傳上去', () => fresh(async () => {
    fixture.rows.clear();
    const cloud = trainedState(0, 4);
    fixture.seed('a', JSON.parse(exportJSON(cloud)));
    await store(`await s.save(${JSON.stringify(trainedState(0, 2))});`);
    await corrupt(badRpe);
    const owner = fixture.accounts.a;
    await evaluate(`localStorage.setItem('training-notebook-auth-v1', ${JSON.stringify(JSON.stringify({ access_token: 'access-a', refresh_token: 'refresh-a', expires_at: 9999999999, user: owner }))})`);
    const uploads = fixture.uploads.length;
    await reload('[data-rescue=cloud]');
    await click('[data-rescue=cloud]');
    await waitFor("document.querySelector('#start-form')");
    await waitFor("document.querySelector('#header-cloud-status').textContent === '已同步'");
    assert.equal((await readState()).sessions.length, 4);
    assert.equal(fixture.uploads.length, uploads);
  }));

  await check('R8 雲端短暫忙線後自動重試，不用再按同步', () => fresh(async () => {
    fixture.rows.clear();
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "window.retryDelays=[];const realTimeout=window.setTimeout;window.setTimeout=(fn,delay,...rest)=>{if(delay===10000||delay===30000){window.retryDelays.push(delay);delay=50}return realTimeout(fn,delay,...rest)};" });
    // 忙線只加在重新整理後的頁面；舊頁面離開時的最後一次同步不會先用掉。
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.busyReplies=2;const realFetch=window.fetch;window.fetch=(url,...rest)=>String(url?.url??url).includes('${RETRY_URL}')&&window.busyReplies-->0?Promise.resolve(new Response('{}',{status:503,headers:{'Content-Type':'application/json'}})):realFetch(url,...rest)` });
    await store(`await s.save(${JSON.stringify(trainedState(0, 2))});`);
    await evaluate(`localStorage.setItem('training-notebook-auth-v1', ${JSON.stringify(JSON.stringify({ access_token: 'access-a', refresh_token: 'refresh-a', expires_at: 9999999999, user: fixture.accounts.a }))})`);
    await reload('#start-form');
    await waitFor("document.querySelector('#header-cloud-status').textContent === '已同步'");
    assert.deepEqual(await evaluate("window.retryDelays.filter((delay,index)=>index<2)"), [10000, 30000]);
    assert.equal([...fixture.rows.values()][0].session_count, 2);
    fixture.rows.clear();
  }));

  const undoVisible = () => evaluate("!document.querySelector('#undo-bar').hidden");
  await check('S2 刪除訓練後可復原，逐組、備註、排程與刪除前一致', () => fresh(async () => {
    const good = trainedState(0, 3);
    good.sessions.at(-1).notes = '膝蓋有點緊';
    await store(`await s.save(${JSON.stringify(good)});`);
    await reload('#start-form');
    const before = await readState(), last = before.sessions.at(-1);
    assert.equal(last.notes, '膝蓋有點緊');
    await click('[data-tab=history]');
    await waitFor("(d => d && (d.open = true))(document.querySelector('#history-list'))");
    await click(`#history-list [data-id="${last.id}"]`);
    await waitFor("document.querySelector('[data-action=delete-session]')");
    await click('[data-action=delete-session]');
    await waitFor("document.querySelector('#start-form')");
    assert.equal((await readState()).sessions.length, 2);
    assert.equal(await undoVisible(), true);
    assert.equal(await evaluate("(()=>{const button=document.querySelector('#undo-bar button'),box=button.getBoundingClientRect();return document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)===button&&box.bottom<=document.querySelector('.bottom-nav').getBoundingClientRect().top})()"), true);
    await screenshot('undo-session.png');
    await click('[data-action=undo-removal]');
    await waitFor("document.querySelector('#notice').textContent === '已復原'");
    const after = await readState();
    assert.deepEqual([after.sessions, after.progress], [before.sessions, before.progress]);
    assert.equal(await undoVisible(), false);
  }));

  await check('S2 課表刪組、刪動作可復原；之後又改過就不套用', () => fresh(async () => {
    const plan = () => evaluate("Array.from(document.querySelectorAll('[data-item]'),card=>[card.dataset.item,Array.from(card.querySelectorAll('[data-set]'),row=>row.dataset.set)])");
    await click('[data-tab=plan]');
    await waitFor("document.querySelector('[data-action=remove-set]')");
    const before = await plan();
    await click('[data-action=remove-set]');
    assert.notDeepEqual(await plan(), before);
    await screenshot('undo-set.png');
    await click('[data-action=undo-removal]');
    assert.deepEqual(await plan(), before);
    assert.equal(await evaluate("document.querySelector('.plan-save').hidden"), true, '完全復原後沒有未儲存的修改');
    await click('[data-action=remove-item]');
    assert.equal((await plan()).length, before.length - 1);
    await click('[data-action=undo-removal]');
    assert.deepEqual(await plan(), before);
    await click('[data-action=remove-item]');
    await click('[data-action=remove-set]');
    const changed = await plan();
    await click('[data-action=undo-removal]');
    assert.notDeepEqual(await plan(), changed);
    await click('[data-action=remove-set]');
    await click('[data-action=add-set]');
    const edited = await plan();
    await click('[data-action=undo-removal]');
    await waitFor("document.querySelector('#notice').textContent === '內容已再改過，沒有復原。'");
    assert.deepEqual(await plan(), edited);
  }));

  const start = async () => {
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await waitFor("document.querySelector('.session-toolbar')");
  };
  const notice = () => evaluate("document.querySelector('#notice').hidden ? '' : document.querySelector('#notice').textContent");
  const type = (selector, value) => evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});input.value=${JSON.stringify(String(value))};input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  const signIn = () => evaluate(`localStorage.setItem('training-notebook-auth-v1', ${JSON.stringify(JSON.stringify({ access_token: 'access-a', refresh_token: 'refresh-a', expires_at: 9999999999, user: fixture.accounts.a }))})`);
  // 登入後重新整理會先讀一次雲端；等讀完再做下一步，避免請求被下一次重新整理打斷。
  const reloadSynced = async selector => {
    const quiet = async () => {
      let count;
      do { count = fixture.calls.length; await new Promise(resolve => setTimeout(resolve, 400)); } while (fixture.calls.length !== count);
    };
    await quiet();
    const reads = () => fixture.calls.filter(call => call.method === 'GET' && call.pathname === RETRY_URL).length, before = reads();
    await reload(selector);
    await waitFor(() => reads() > before);
    await waitFor("document.querySelector('#header-cloud-status').textContent === '已同步'");
    await quiet();
  };
  const draftKeys = () => evaluate("Object.keys(localStorage).filter(name=>name.startsWith('training-notebook-draft-v1:')).length");

  const alert = () => evaluate("document.querySelector('#sync-alert').hidden ? '' : document.querySelector('#sync-alert').textContent");
  const fits = () => evaluate('scroller.scrollWidth <= innerWidth');
  const authSaved = () => evaluate("Boolean(localStorage.getItem('training-notebook-auth-v1'))");

  await check('P391 雲端回一次 401 仍保持登入；換憑證被拒才登出，重開後持續提醒，按下可登入', () => fresh(async () => {
    fixture.rows.clear();
    await store(`await s.save(${JSON.stringify(trainedState(0, 2))});`);
    await signIn();
    await reloadSynced('#start-form');
    const refreshes = () => fixture.calls.filter(call => call.method === 'POST' && call.pathname === '/auth/v1/token').length, before = refreshes();
    const denied = pathname => fixture.faults.push({ pathname, method: pathname === RETRY_URL ? 'GET' : 'POST', status: 401 });
    denied(RETRY_URL);
    await reloadSynced('#start-form');
    assert.equal(fixture.faults.length, 0);
    assert.equal(refreshes(), before + 1);
    assert.equal(await authSaved(), true);
    assert.equal(await alert(), '');
    denied(RETRY_URL); denied('/auth/v1/token');
    const signedOut = () => waitFor("document.querySelector('#header-cloud-status:not([hidden]).error')?.textContent === '已登出'");
    await reload('#start-form'); await signedOut();
    assert.equal(await authSaved(), false);
    await reload('#start-form'); await signedOut();
    assert.equal(await alert(), '', '首頁不用整條提醒，版面不往下推');
    assert.equal((await readState()).sessions.length, 2);
    assert.equal(await fits(), true);
    assert.equal(await evaluate("document.querySelector('#home-login').hidden"), false, '被登出且有紀錄時也能從首頁登入');
    await screenshot('signed-out-alert.png');
    await click('#start-form [type=submit]'); await waitFor("document.querySelector('.session-toolbar')");
    assert.match(await alert(), /已登出，新紀錄只存在這台/, '訓練中頁首收起，仍用整條提醒');
    await click('[data-action=leave-session]'); await waitFor("document.querySelector('#start-form')"); assert.equal(await alert(), '');
    await click('[data-tab=plan]'); assert.match(await alert(), /已登出，新紀錄只存在這台/);
    await click('#sync-alert'); await waitFor("document.querySelector('[data-action=cloud-google]')");
    fixture.faults.length = 0;
  }));

  await check('P391 沒有紀錄時首頁可取回；登入到空帳號會說明；自己登出不提醒', () => fresh(async () => {
    fixture.rows.clear();
    await waitFor("document.querySelector('#home-login:not([hidden])')");
    assert.equal(await fits(), true);
    await screenshot('home-login.png');
    await click('[data-tab=profile]'); await click('[data-section=cloud]');
    await waitFor("document.querySelector('#cloud-email-form')");
    await evaluate("(()=>{const f=document.querySelector('#cloud-email-form');f.email.value='a@example.test';f.requestSubmit()})()");
    await waitFor("document.querySelector('#cloud-code-form')");
    await evaluate("(()=>{const f=document.querySelector('#cloud-code-form');f.code.value='123456';f.requestSubmit()})()");
    await waitFor("document.querySelector('#cloud-empty')", 15000);
    await waitFor("!document.querySelector('dialog[open]')", 15000);
    await screenshot('empty-account.png');
    await click('[data-tab=training]');
    assert.equal(await evaluate("document.querySelector('#home-login')?.hidden ?? true"), true);
    await click('[data-tab=profile]');
    await waitFor("document.querySelector('[data-section=cloud], [data-action=cloud-logout]')");
    if (await evaluate("Boolean(document.querySelector('[data-section=cloud]'))")) await click('[data-section=cloud]');
    await waitFor("document.querySelector('[data-action=cloud-logout]')");
    await click('[data-action=cloud-logout]'); await waitFor("document.querySelector('[data-action=cloud-google]')");
    await reload('#start-form');
    await waitFor("document.querySelector('#home-login:not([hidden])')");
    assert.equal(await alert(), '');
  }));

  await check('266 首頁登入按鈕在左上角，登入前後頁首一樣高；三種語言窄寬不重疊，其他頁不顯示', () => fresh(async () => {
    fixture.rows.clear();
    const size = width => send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
    const look = () => evaluate(`(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const login = box('#home-login'), status = box('.status-area'), theme = box('#theme-choice');
      return { top: box('#main').top, hero: box('.home-hero').left, left: login.left, login: login.width, height: login.height - theme.height, gap: status.left - login.right, next: theme.left - status.right, fits: scroller.scrollWidth <= innerWidth };
    })()`);
    const views = [], each = async inspect => {
      for (const width of [320, 390, 1280]) for (const lang of ['en', 'ja', 'zh-Hant']) {
        await size(width); await evaluate(`import('./src/i18n.mjs').then(i18n => i18n.setLanguage('${lang}'))`);
        await inspect(`${width} ${lang}`, await look());
      }
      await size(390);
    };
    await waitFor("document.querySelector('#home-login:not([hidden])')");
    await each((name, view) => {
      views.push(view.top);
      assert.ok(view.login > 0 && view.height === 0 && view.left === view.hero && view.gap >= 8 && view.next >= 8 && view.fits, `${name} ${JSON.stringify(view)}`);
    });
    for (const tab of ['plan', 'history', 'profile']) {
      await click(`[data-tab=${tab}]`);
      assert.equal(await evaluate("document.querySelector('#home-login').hidden"), true, tab);
    }
    await store(`await s.save(${JSON.stringify(trainedState(0, 2))});`);
    await signIn(); await reloadSynced('#start-form');
    await each((name, view) => { assert.equal(view.login, 0, name); assert.equal(view.top, views.shift(), name); });
  }));

  await check('P391 LINE 內建瀏覽器顯示提示且不超出畫面', () => fresh(async () => {
    assert.equal(await evaluate("document.querySelector('#embedded-browser').hidden"), true);
    const agent = await evaluate('navigator.userAgent');
    await send('Emulation.setUserAgentOverride', { userAgent: agent + ' Line/15.1.0/IAB' });
    try {
      await reload('#start-form');
      assert.match(await evaluate("document.querySelector('#embedded-browser').innerText"), /Chrome 或 Safari/);
      assert.equal(await fits(), true);
      assert.equal(await evaluate("document.querySelector('#home-login').hidden"), true, '內建瀏覽器不顯示 Google 登入');
      await screenshot('embedded-browser.png');
    } finally { await send('Emulation.setUserAgentOverride', { userAgent: agent }); }
  }));

  await check('R6 訓練填了數字未確認就重新整理：內容回來、不計次、雲端沒有上傳', () => fresh(async () => {
    fixture.rows.clear();
    await store(`await s.save(${JSON.stringify(trainedState(0, 2))});`);
    await signIn();
    await reloadSynced('#start-form');
    await waitFor("document.querySelector('#header-cloud-status').textContent === '已同步'");
    const uploads = fixture.uploads.length;
    await start();
    await reloadSynced('#start-form');
    assert.equal(await evaluate("document.querySelector('.session-toolbar')"), null, '只開啟、沒有輸入的訓練不會接回');
    await start();
    await type('.session-row [data-actual=weight]', 82.5);
    await type('[data-session-field=notes]', '右肩緊');
    await reloadSynced('.session-toolbar');
    assert.match(await notice(), /已接回上次還沒確認的訓練/);
    assert.equal(await evaluate("document.querySelector('.session-row [data-actual=weight]').value"), '82.5');
    assert.equal(await evaluate("document.querySelector('[data-session-field=notes]').value"), '右肩緊');
    assert.equal((await readState()).sessions.length, 2);
    assert.equal(await evaluate("document.querySelector('.session-row.done')"), null);
    assert.equal(fixture.uploads.length, uploads);
    await screenshot('draft-session.png');
    await click('[data-action=confirm-row]');
    await waitFor("document.querySelector('.session-row.done')");
    await evaluate("import('./src/app.mjs').then(app => app.whenIdle())");
    assert.equal((await readState()).sessions.length, 3);
    await waitFor(async () => await draftKeys() === 0);
    await reloadSynced('#start-form');
    assert.equal(await evaluate("document.querySelector('.session-toolbar')"), null);
  }));

  await check('R6 接回的訓練不擋住下載雲端新資料，下載後草稿仍在；返回離開後不再出現', () => fresh(async () => {
    fixture.rows.clear();
    await store(`await s.save(${JSON.stringify(trainedState(0, 2))});`);
    await signIn();
    await reloadSynced('#start-form');
    await waitFor("document.querySelector('#header-cloud-status').textContent === '已同步'");
    await start();
    await type('.session-row [data-actual=weight]', 77);
    fixture.seed('a', JSON.parse(exportJSON(trainedState(0, 5))));
    await reloadSynced('.session-toolbar');
    await waitFor(async () => (await readState()).sessions.length === 5);
    await waitFor("document.querySelector('#header-cloud-status').textContent === '已同步'");
    assert.equal(await evaluate("document.querySelector('.session-row [data-actual=weight]').value"), '77');
    await click('[data-action=leave-session]');
    await waitFor(async () => await draftKeys() === 0);
    await reloadSynced('#start-form');
    assert.equal(await evaluate("document.querySelector('.session-toolbar')"), null);
    fixture.rows.clear();
  }));

  await check('R6 沒儲存的課表重新整理後回來並顯示儲存列；放棄修改後不再出現', () => fresh(async () => {
    const field = '[data-plan-field=value]';
    await click('[data-tab=plan]');
    await waitFor(`document.querySelector('${field}')`);
    const original = await evaluate(`document.querySelector('${field}').value`);
    await type(field, 9);
    await reload('#start-form');
    assert.match(await notice(), /已接回上次沒儲存的課表修改/);
    assert.notEqual((await readState()).programs.at(-1).days[0].items[0].sets[0].value, 9);
    await click('[data-tab=plan]');
    assert.equal(await evaluate(`document.querySelector('${field}').value`), '9');
    assert.equal(await evaluate("document.querySelector('.plan-save').hidden"), false);
    await screenshot('draft-plan.png');
    await click('[data-action=discard-plan]');
    assert.equal(await evaluate(`document.querySelector('${field}').value`), original);
    assert.equal(await evaluate("document.querySelector('.plan-save').hidden"), true);
    await waitFor(async () => await draftKeys() === 0);
    await type(field, 8);
    await reload('#start-form');
    await click('[data-tab=plan]');
    await click('[data-action=save-plan]');
    await waitFor("document.querySelector('.plan-save').hidden");
    assert.equal((await readState()).programs.at(-1).days[0].items[0].sets[0].value, 8);
    await waitFor(async () => await draftKeys() === 0);
  }));

  await check('R6 課表在別處更新後，草稿保留但不能蓋掉新版', () => fresh(async () => {
    const field = '[data-plan-field=value]';
    await click('[data-tab=plan]');
    await waitFor(`document.querySelector('${field}')`);
    await type(field, 9);
    await send('Page.navigate', { url: origin + '/tests/fixtures.mjs' });
    await waitFor("document.readyState === 'complete' && location.pathname.endsWith('fixtures.mjs')");
    await evaluate(`(async()=>{const s=await (await import('${origin}/src/storage.mjs')).openStore();const core=await import('${origin}/src/core.mjs');const state=await s.load();const days=structuredClone(core.currentProgram(state).days);days[0].items[0].sets[0].value=7;await s.save(core.reviseProgram(state,days,core.localDate()));s.close()})()`);
    await send('Page.navigate', { url: origin + '/' });
    await waitFor("document.querySelector('#start-form')");
    assert.match(await notice(), /課表在別處更新過/);
    await click('[data-tab=plan]');
    assert.equal(await evaluate(`document.querySelector('${field}').value`), '9');
    await click('[data-action=save-plan]');
    await waitFor("document.querySelector('#notice').textContent.includes('從「課表工具」放棄修改')");
    assert.equal((await readState()).programs.at(-1).days[0].items[0].sets[0].value, 7);
    await click('[data-action=discard-plan]');
    assert.equal(await evaluate(`document.querySelector('${field}').value`), '7');
  }));

  await check('R6 兩個分頁各留自己的草稿，不會互相拿走', () => fresh(async () => {
    await start();
    await type('.session-row [data-actual=weight]', 61);
    await waitFor(async () => await draftKeys() === 1);
    await secondWindow(origin + '/', async inFirst => {
      await waitFor("document.querySelector('#start-form')");
      assert.equal(await evaluate("document.querySelector('.session-toolbar')"), null);
      await start();
      await type('.session-row [data-actual=weight]', 62);
      await waitFor(async () => await draftKeys() === 2);
      await inFirst(async () => {
        await send('Page.bringToFront');
        await reload('.session-toolbar');
        assert.equal(await evaluate("document.querySelector('.session-row [data-actual=weight]').value"), '61');
      });
      await send('Page.bringToFront');
      await reload('.session-toolbar');
      assert.equal(await evaluate("document.querySelector('.session-row [data-actual=weight]').value"), '62');
    });
  }));
}
