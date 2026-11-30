// 使用已安裝的 Chrome/Edge，僅存取 127.0.0.1，不下載套件。
import { spawn } from 'node:child_process';
import { mkdir, access, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from './serve.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, '.local', `browser-${Date.now()}`);
await mkdir(output, { recursive: true });
const candidates = [process.env.BROWSER_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(Boolean);
let executable;
for (const candidate of candidates) { try { await access(candidate); executable = candidate; break; } catch {} }
if (!executable) throw new Error('請設定 BROWSER_PATH 指向已安裝的 Chrome 或 Edge。');
let updateVersion = false;
const server = createServer({ transform(name, data) {
  return name === 'sw.js' && updateVersion ? Buffer.from(data.toString().replace(/const CACHE_NAME = '[^']+';/, "const CACHE_NAME = 'training-notebook-acceptance-update';")) : data;
} });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = spawn(executable, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${path.join(output, 'profile')}`,
  '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-default-apps',
  '--no-first-run', '--no-default-browser-check', '--disable-domain-reliability', '--disable-breakpad',
  '--disable-client-side-phishing-detection', '--disable-features=OptimizationHints,MediaRouter,AutofillServerCommunication',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1', 'about:blank',
], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let socket;
const errors = [];
const results = [];
let sessionId;
try {
  const endpoint = await new Promise((resolve, reject) => {
    let stderr = '';
    const timeout = setTimeout(() => reject(new Error('本機瀏覽器啟動逾時')), 15000);
    browser.stderr.on('data', chunk => {
      stderr += chunk;
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
    browser.on('error', error => { clearTimeout(timeout); reject(error); });
    browser.on('exit', code => { if (!stderr.includes('DevTools listening')) { clearTimeout(timeout); reject(new Error(`瀏覽器退出 ${code}: ${stderr}`)); } });
  });
  socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  const send = (method, params = {}, target = sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP 逾時：${method}`)); }, 20000);
    pending.set(id, { resolve, reject, timeout });
    socket.send(JSON.stringify({ id, method, params, ...(target ? { sessionId: target } : {}) }));
  });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const request = pending.get(message.id);
      if (request) { clearTimeout(request.timeout); pending.delete(message.id); message.error ? request.reject(new Error(message.error.message)) : request.resolve(message.result); }
    } else if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    } else if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      const local = request.url.startsWith(`${origin}/`) || /^(about:|data:|blob:)/.test(request.url);
      if (!local) errors.push(`拒絕非本機請求：${request.url}`);
      send(local ? 'Fetch.continueRequest' : 'Fetch.failRequest', { requestId, ...(!local ? { errorReason: 'BlockedByClient' } : {}) }, message.sessionId).catch(error => errors.push(error.message));
    } else if (message.method === 'Page.javascriptDialogOpening') {
      send('Page.handleJavaScriptDialog', { accept: true }, message.sessionId).catch(error => errors.push(error.message));
    }
  };
  const target = await send('Target.createTarget', { url: 'about:blank' }, null);
  ({ sessionId } = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true }, null));
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  const evaluate = async expression => {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    return response.result.value;
  };
  const waitFor = async expression => {
    const until = Date.now() + 15000;
    while (Date.now() < until) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`等待畫面逾時：${expression}`);
  };
  const check = async (name, operation) => {
    try { await operation(); results.push(name); console.log(`PASS ${name}`); }
    catch (error) {
      await screenshot('failure.png');
      await writeFile(path.join(output, 'failure.json'), JSON.stringify({ name, error: error.message, results, errors, page: await evaluate('document.body.innerText') }, null, 2));
      console.log(`失敗證據：${output}`);
      throw error;
    }
  };
  const screenshot = async name => {
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(path.join(output, name), Buffer.from(shot.data, 'base64'));
  };
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const fill = (selector, value) => evaluate(`(() => { const input=document.querySelector(${JSON.stringify(selector)}); input.value=${JSON.stringify(String(value))}; input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  const readState = () => evaluate("(async()=>{const s=await (await import('./src/storage.mjs')).openStore();const state=await s.load();s.close();return state;})()");
  const saved = () => waitFor("document.querySelector('#save-status').textContent === '本機已存'");
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: `${origin}/` });
  await waitFor("document.querySelector('#start-form') !== null");
  await check('手機畫面沒有水平溢出', async () => {
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    await screenshot('mobile.png');
  });
  await check('IndexedDB 寫入、錯誤匯入不改資料、有效匯入備份與還原', async () => {
    const outcome = await evaluate(`(async () => {
      const {openStore, exportJSON} = await import('./src/storage.mjs');
      const {createState, reviseProgram, startSession, updateRow, saveSession} = await import('./src/core.mjs');
      const store = await openStore('acceptance-storage');
      let first = createState('2026-11-23');
      const days = structuredClone(first.programs[0].days);
      days[0].items[0].sets = [{id:'set-browser',value:5,weight:100,rpe:8,warmup:false}];
      first = reviseProgram(first, days, '2026-11-24');
      const session = startSession(first, 1, '2026-11-24');
      session.rows[0] = updateRow(session.rows[0], session.rows[0].actual, true);
      first = saveSession(first, session);
      await store.save(first);
      const before = exportJSON(await store.load());
      for (const invalid of ['{', '{}', JSON.stringify({...first,currentProgramId:'missing'})]) {
        let rejected = false; try { await store.importJSON(invalid); } catch { rejected = true; }
        if (!rejected || exportJSON(await store.load()) !== before) throw new Error('錯誤匯入改動資料');
      }
      const second = createState('2026-11-25'); second.profile.background = '第二份';
      await store.importJSON(exportJSON(second));
      const backups = await store.listBackups();
      if (backups.length !== 1 || exportJSON(backups[0].state) !== before) throw new Error('取代前備份失敗');
      await store.restoreBackup(backups[0].id);
      if (exportJSON(await store.load()) !== before) throw new Error('還原不完整');
      if ((await store.listBackups()).length !== 2) throw new Error('還原未備份被取代資料');
      store.close();
      const reopened = await openStore('acceptance-storage');
      const durable = await reopened.load(); reopened.close();
      return {versions:durable.programs.length,sessions:durable.sessions.length,lastDay:durable.progress.lastDay};
    })()`);
    assert.deepEqual(outcome, { versions: 2, sessions: 1, lastDay: 1 });
  });
  await check('手機編輯課表、空白確認不計次、有效確認即保存', async () => {
    await click('[data-tab="plan"]');
    await click('[data-action="add-set"]');
    await fill('[data-plan-field="value"]', '5');
    await fill('[data-plan-field="weight"]', '100');
    await fill('[data-plan-field="rpe"]', '8');
    await click('[data-action="save-plan"]'); await saved();
    assert.equal((await readState()).programs.length, 2);
    await click('[data-tab="training"]');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    assert.equal(await evaluate("document.querySelector('[data-actual=\"rpe\"]').value"), '');
    assert.equal(await evaluate("document.querySelectorAll('.session-heading').length"), 4);
    await fill('[data-actual="value"]', '');
    await click('[data-action="confirm-row"]');
    assert.equal((await readState()).sessions.length, 0);
    await fill('[data-actual="value"]', '5');
    await click('[data-action="confirm-row"]'); await saved();
    let state = await readState();
    assert.equal(state.sessions.length, 1); assert.equal(state.progress.lastDay, 1);
    assert.equal(state.sessions[0].rows[0].actual.rpe, null);
    assert.equal(state.sessions[0].rows[0].target.rpe, 8);
    await screenshot('mobile-recording.png');
    await fill('[data-actual="value"]', ''); await saved();
    state = await readState();
    assert.equal(state.sessions.length, 1); assert.equal(state.sessions[0].rows[0].actual.value, null);
    await fill('[data-actual="value"]', '5'); await saved();
  });
  await check('單側加做左右分開確認、只做一側折算 0.5 組', async () => {
    await fill('#extra-form [name="exerciseName"]', '單側農夫走路');
    await evaluate("document.querySelector('#extra-form').requestSubmit()");
    await waitFor("document.querySelectorAll('[data-row]').length === 3");
    // 以第三個動作群之外的精確 row ID 對應左右，不依畫面字串解讀數字。
    const state = await readState();
    const row = state.sessions[0].rows.find(r => r.side === 'left');
    const selector = `[data-row="${row.id}"]`;
    await fill(`${selector} [data-actual="value"]`, '30');
    await fill(`${selector} [data-actual="weight"]`, '24');
    await fill(`${selector} [data-actual="rpe"]`, '8');
    await click(`${selector} [data-action="confirm-row"]`); await saved();
    const summary = await evaluate("(async()=>{const s=await (await import('./src/storage.mjs')).openStore();const state=await s.load();s.close();return (await import('./src/core.mjs')).sessionSummary(state.sessions[0]);})()");
    assert.equal(summary.actual, 1.5); assert.equal(summary.added, .5);
    await click('[data-action="end-session"]'); await saved();
  });
  await check('重新載入後歷史與排程保留，舊訓練修改不再計次', async () => {
    await send('Page.reload'); await waitFor("document.querySelector('#start-form') !== null");
    assert.equal(await evaluate("document.querySelector('#start-form [name=day]').value"), '2');
    await click('[data-tab="history"]');
    await click('[data-action="open-session"]');
    await fill('[data-actual="weight"]', '105'); await saved();
    const state = await readState();
    assert.equal(state.sessions.length, 1); assert.equal(state.progress.lastDay, 1);
    assert.equal(state.sessions[0].rows[0].actual.weight, 105);
    await click('[data-action="leave-session"]');
  });
  await check('週報完整且複製失敗時選取純文字', async () => {
    await click('[data-tab="week"]');
    const markdown = await evaluate("document.querySelector('#weekly-markdown').value");
    assert.match(markdown, /低背槓深蹲/); assert.match(markdown, /尚未設定組數/);
    await evaluate("Object.defineProperty(navigator, 'clipboard', {configurable:true,value:{writeText:async()=>{throw new Error('acceptance denied')}}})");
    await click('[data-action="copy-week"]');
    await waitFor("document.querySelector('#notice').textContent.includes('已選取')");
    assert.equal(await evaluate("document.querySelector('#weekly-markdown').selectionEnd"), markdown.length);
    await screenshot('mobile-week.png');
  });
  await check('透過畫面 JSON 匯入、錯誤拒絕與找回備份', async () => {
    await click('[data-tab="profile"]'); await waitFor("document.querySelector('#import-form') !== null");
    await evaluate("(async()=>{const store=await (await import('./src/storage.mjs')).openStore();window.acceptanceOriginal=await store.load();store.close();})()");
    const importFile = async expression => {
      await evaluate(`(() => { const file=new File([${expression}], 'backup.json', {type:'application/json'}); const transfer=new DataTransfer(); transfer.items.add(file); document.querySelector('#import-form [name=backup]').files=transfer.files; document.querySelector('#import-form').requestSubmit(); })()`);
    };
    await importFile("'{}'");
    await waitFor("document.querySelector('#notice').textContent.includes('備份格式不正確')");
    assert.equal((await readState()).sessions.length, 1);
    await importFile("JSON.stringify({...window.acceptanceOriginal,profile:{...window.acceptanceOriginal.profile,background:'匯入測試'}})");
    await waitFor("document.querySelector('#notice').textContent.includes('匯入完成')");
    assert.equal((await readState()).profile.background, '匯入測試');
    await click('[data-action="restore-backup"]');
    await waitFor("document.querySelector('#notice').textContent.includes('已還原')");
    assert.notEqual((await readState()).profile.background, '匯入測試');
    assert.equal((await readState()).sessions.length, 1);
  });
  await check('PWA 新版安裝與套用更新保留原資料', async () => {
    await waitFor("navigator.serviceWorker.controller !== null");
    await evaluate('window.acceptanceBeforeUpdate=true');
    updateVersion = true;
    await evaluate("(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();})()");
    await waitFor("document.querySelector('#apply-update') !== null");
    await click('#apply-update');
    await waitFor("window.acceptanceBeforeUpdate === undefined && document.querySelector('#start-form') !== null");
    assert.equal((await readState()).sessions.length, 1);
    assert.equal(await evaluate("caches.has('training-notebook-acceptance-update')"), true);
  });
  await check('離線重新開啟、記錄、保存與再次讀取', async () => {
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await send('Page.reload'); await waitFor("document.querySelector('#start-form') !== null");
    await fill('#start-form [name="day"]', '1');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await click('[data-action="confirm-row"]'); await saved();
    assert.equal((await readState()).sessions.length, 2);
    assert.match(await evaluate("document.querySelector('#offline-status').textContent"), /離線/);
    await click('[data-action="end-session"]'); await saved();
    await send('Page.reload'); await waitFor("document.querySelector('#start-form') !== null");
    assert.equal((await readState()).sessions.length, 2);
    await screenshot('mobile-offline.png');
    await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  });
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 950, deviceScaleFactor: 1, mobile: false });
  await check('桌面動作清單、新名建動作、重複項目、快速組數、記錄與歷史快照', async () => {
    await click('[data-tab="plan"]'); await click('[data-action="exercise-list"]');
    await click('[data-action="edit-exercise"][data-id="exercise-1"]');
    await fill('#exercise-form [name="name"]', '更名深蹲');
    await fill('#exercise-form [name="muscle"]', '臀');
    await fill('#exercise-form [name="mode"]', 'distance');
    await fill('#exercise-form [name="weightBasis"]', 'dumbbell');
    await evaluate("document.querySelector('#exercise-form').requestSubmit()");
    await waitFor("!document.querySelector('#exercise-dialog').open"); await saved();
    await click('[data-tab="history"]'); await click('[data-action="open-session"]');
    assert.match(await evaluate("document.querySelector('.session-heading').textContent"), /低背槓深蹲/);
    assert.doesNotMatch(await evaluate("document.querySelector('.session-heading').textContent"), /更名深蹲/);
    await click('[data-action="leave-session"]');
    await click('[data-tab="plan"]');
    await fill('#add-plan-form [name="exerciseName"]', '測試臂屈伸');
    await evaluate("document.querySelector('#add-plan-form').requestSubmit()");
    await waitFor("document.querySelector('#exercise-dialog').open");
    await fill('#exercise-form [name="muscle"]', '三頭');
    await fill('#exercise-form [name="weightBasis"]', 'dumbbell');
    await evaluate("document.querySelector('#exercise-form').requestSubmit()");
    await waitFor("!document.querySelector('#exercise-dialog').open"); await saved();
    await fill('#add-plan-form [name="exerciseName"]', '測試臂屈伸');
    await evaluate("document.querySelector('#add-plan-form').requestSubmit()");
    assert.equal(await evaluate("document.querySelector('#exercise-dialog').open"), false);
    const itemId = await evaluate("[...document.querySelectorAll('.plan-item')].find(item=>item.querySelector('h3').textContent.includes('測試臂屈伸')).dataset.item");
    await click(`[data-item="${itemId}"] [data-action="quick-sets"][data-count="3"]`);
    await click('[data-action="save-plan"]'); await saved();
    const state = await readState();
    const move = state.exercises.find(e => e.name === '測試臂屈伸');
    const items = state.programs.find(p => p.id === state.currentProgramId).days[0].items.filter(i => i.exerciseId === move.id);
    assert.equal(items.length, 2); assert.notEqual(items[0].id, items[1].id);
    assert.deepEqual(items.map(item => item.sets.length), [3, 0]);
    await screenshot('desktop-plan.png');
    await click('[data-tab="training"]'); await fill('#start-form [name="day"]', '1');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await click('[data-action="confirm-row"]'); await saved();
    assert.equal((await readState()).sessions.length, 3);
    await screenshot('desktop-recording.png');
    await click('[data-action="end-session"]'); await saved();
    await click('[data-tab="history"]');
    assert.equal(await evaluate("document.querySelectorAll('[data-action=\"open-session\"]').length"), 3);
    await click('[data-tab="training"]');
  });
  await check('桌面畫面沒有水平溢出', async () => {
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    await screenshot('desktop.png');
  });
  assert.deepEqual(errors, [], '瀏覽器執行錯誤');
  await writeFile(path.join(output, 'results.json'), JSON.stringify({ origin, results, errors }, null, 2));
  console.log(`證據：${output}`);
  await send('Browser.close', {}, null);
} finally {
  socket?.close();
  browser.kill();
  await new Promise(resolve => server.close(resolve));
}
