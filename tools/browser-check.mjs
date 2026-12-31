// 使用已安裝的 Chrome/Edge，僅存取 127.0.0.1，不下載套件。
import { spawn } from 'node:child_process';
import { mkdir, access, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from './serve.mjs';
import { parseBackup } from '../src/storage.mjs';
import { checkLanguages } from '../tests/language-browser.mjs';
import { checkBeginnerCards } from '../tests/beginner-controls-browser.mjs';
import { checkTheme } from '../tests/theme-browser.mjs';
import { checkRedesignedHome } from '../tests/home-browser.mjs';
import { checkTrainingGroups } from '../tests/training-groups-browser.mjs';
import { checkDeleteSession } from '../tests/delete-session-browser.mjs';
import { checkTrainingTable } from '../tests/phase-three-browser.mjs';
import { checkSessionRepair } from '../tests/session-repair-browser.mjs';
import { checkRackWorkout } from '../tests/rack-workout-browser.mjs';
import { checkEquipmentWorkout, checkEquipmentSync } from '../tests/equipment-zones-browser.mjs';
import { checkBodyweightWorkout } from '../tests/bodyweight-workout-browser.mjs';
import { checkSettingsLanguages } from '../tests/settings-language-browser.mjs';
import { abortNextDocumentWrite, checkShortcutSettings } from '../tests/shortcut-settings-browser.mjs';
import { checkRestPush } from '../tests/rest-push-browser.mjs';
import { checkPlanLayout } from '../tests/plan-layout-browser.mjs';
import { checkPlanDrag } from '../tests/plan-drag-browser.mjs';
import { checkHistoryCharts } from '../tests/history-charts-browser.mjs';
import { checkExerciseList } from '../tests/exercise-list-browser.mjs';
import { runStorageChecks } from '../tests/storage-browser-check.mjs';
import { legacyState } from '../tests/fixtures.mjs';
import { checkSaveSpeed } from '../tests/save-speed-browser.mjs';
import { checkDialogPositions } from '../tests/dialog-position-browser.mjs';
import { checkUsability } from '../tests/usability-browser.mjs';
import { checkFiveFeatures } from '../tests/five-features-browser.mjs';
import { checkSecondRound } from '../tests/second-round-browser.mjs';
import { checkPlansAndTargets } from '../tests/plans-targets-browser.mjs';
import { checkPlanTemplates } from '../tests/plan-templates-browser.mjs';
import { checkDayNames } from '../tests/day-names-browser.mjs';
import { checkThirdRound } from '../tests/third-round-browser.mjs';
import { checkUsageFixes } from '../tests/usage-fixes-browser.mjs';
import { checkUnitFix } from '../tests/unit-fix-browser.mjs';
import { checkRescue } from '../tests/rescue-browser.mjs';
import { createCloudFixture } from '../tests/browser-cloud-fixture.mjs';
import { checkAiExport } from '../tests/ai-export-browser.mjs';
import { checkProgression } from '../tests/progression-browser.mjs';
import { checkBackfill } from '../tests/progression-backfill-browser.mjs';
import { checkProgressFlows, createUpdateFixture } from '../tests/progress-browser.mjs';
import { checkArchiveSafety, checkTabSafety } from '../tests/data-safety-browser.mjs';
import { checkGoogleReturns } from '../tests/google-return-browser.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
// 隔離測試副本路徑較長時可指定短路徑，避免 Windows CacheStorage 路徑上限。
const output = path.join(process.env.BROWSER_CHECK_OUTPUT_ROOT || path.join(root, '.local'), `browser-${Date.now()}`);
await mkdir(output, { recursive: true });
const candidates = [process.env.BROWSER_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(Boolean);
let executable;
for (const candidate of candidates) { try { await access(candidate); executable = candidate; break; } catch {} }
if (!executable) throw new Error('請設定 BROWSER_PATH 指向已安裝的 Chrome 或 Edge。');
let updateVersion = false;
let shortcutShareFixture = null;
let blockFigureRequests = false;
// 既有檢查以重量留白的舊預設課表編寫；檢查內建課表時才改用正式的起始資料。
let blankStart = true;
const progressWorker = createUpdateFixture();
const updateRequests = [];
const server = createServer({ transform(name, data) {
  if (updateVersion) updateRequests.push(name);
  const testVersion = progressWorker.transform(name, data);
  if (testVersion) return testVersion;
  if (blockFigureRequests && name.startsWith('figures/')) throw new Error('動作圖離線驗收已斷開圖檔來源');
  if (name === 'src/app.mjs' && blankStart) data = Buffer.from(data.toString()
    .replaceAll('createStartState(localDate())', 'core.createState(localDate())').replace('let planChoiceDone = false;', 'let planChoiceDone = true;').replace('rememberPlanChoice(false); return', 'return'));
  if (name === 'src/app.mjs' && shortcutShareFixture !== null) {
    return data.toString().replace(/^const SHORTCUT_SHARE_URL = .*;$/m, `const SHORTCUT_SHARE_URL = ${JSON.stringify(shortcutShareFixture)};`);
  }
  return name === 'sw.js' && updateVersion ? Buffer.from(data.toString().replace(/const CACHE_NAME = '[^']+';/, "const CACHE_NAME = 'training-notebook-acceptance-update';")) : data;
} });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = spawn(executable, [
  '--headless=new', '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${path.join(output, 'profile')}`,
  '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-default-apps',
  '--no-first-run', '--no-default-browser-check', '--disable-domain-reliability', '--disable-breakpad',
  '--disable-client-side-phishing-detection', '--disable-features=OptimizationHints,MediaRouter,AutofillServerCommunication',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1', 'about:blank',
], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let socket;
const errors = [];
const workerErrors = [];
const results = [];
let sessionId;
let cloudFixture = null;
let workerRegistrationId;
// 檢查結束時由框架自己關掉的頁面；之後才送達的回應沒有對象，不算 App 錯誤。
const closedSessions = new Set();
const pageLoads = new Map();
const heldCloudRequests = [];
const heldAssets = new Map();
function holdAsset(pathname) {
  let release;
  const gate = { received: false, deliveries: [], result: new Promise(resolve => { release = resolve; }),
    release(fail = false) { heldAssets.delete(pathname); release(fail); return Promise.all(gate.deliveries); } };
  heldAssets.set(pathname, gate);
  return gate;
}
// 指定回覆由測試手動放行，穩定檢查登入與同步的中間畫面。
const holdNextCloudRequest = (pathname, method = 'POST') => {
  let release;
  const hold = { pathname, method, received: false, resume: new Promise(resolve => { release = resolve; }) };
  hold.release = release;
  heldCloudRequests.push(hold);
  return hold;
};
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
  let checkName = '';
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
    } else if (message.method === 'Page.frameNavigated' && !message.params.frame.parentId) {
      pageLoads.set(message.sessionId, (pageLoads.get(message.sessionId) ?? 0) + 1);
    } else if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    } else if (message.method === 'ServiceWorker.workerErrorReported') {
      workerErrors.push(message.params.errorMessage);
    } else if (message.method === 'ServiceWorker.workerRegistrationUpdated') {
      for (const registration of message.params.registrations) {
        if (registration.scopeURL === origin + '/' && !registration.isDeleted) workerRegistrationId = registration.registrationId;
      }
    } else if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      const url = new URL(request.url);
      const operation = checkName;
      // 重新整理會取消還沒回覆的請求，回覆時已沒有對象；頁面沒換過才算錯誤。
      const loads = pageLoads.get(message.sessionId) ?? 0;
      const interceptionError = async error => {
        if (error.message === 'Invalid InterceptionId.') await new Promise(resolve => setTimeout(resolve, 500));
        const replaced = error.message === 'Invalid InterceptionId.' && (pageLoads.get(message.sessionId) ?? 0) > loads;
        if (!closedSessions.has(message.sessionId) && !replaced) errors.push(`${operation} · ${request.method} ${url.pathname} · ${error.message}`);
      };
      const gate = url.origin === origin && heldAssets.get(url.pathname);
      if (gate) {
        gate.received = true;
        gate.deliveries.push(gate.result.then(fail => send(fail ? 'Fetch.failRequest' : 'Fetch.continueRequest',
          { requestId, ...(fail ? { errorReason: 'Failed' } : {}) }, message.sessionId)).catch(interceptionError));
        return;
      }
      if (cloudFixture && new URL(request.url).origin === 'https://qdpiguoxuchtuzbdcohz.supabase.co') {
        const index = heldCloudRequests.findIndex(hold => hold.pathname === new URL(request.url).pathname && hold.method === request.method);
        const hold = index < 0 ? null : heldCloudRequests.splice(index, 1)[0];
        if (hold) hold.received = true;
        (async () => {
          if (hold) await hold.resume;
          const response = cloudFixture.response(request);
          await send('Fetch.fulfillRequest', {
            requestId, responseCode: response.status,
            responseHeaders: Object.entries(response.headers).map(([name, value]) => ({ name, value })),
            body: Buffer.from([204, 302].includes(response.status) ? '' : JSON.stringify(response.body)).toString('base64'),
          }, message.sessionId);
        })().catch(interceptionError);
        return;
      }
      const local = request.url.startsWith(`${origin}/`) || /^(about:|data:|blob:)/.test(request.url);
      if (!local) errors.push(`拒絕非本機請求：${request.url}`);
      send(local ? 'Fetch.continueRequest' : 'Fetch.failRequest', { requestId, ...(!local ? { errorReason: 'BlockedByClient' } : {}) }, message.sessionId).catch(interceptionError);
    } else if (message.method === 'Page.javascriptDialogOpening') {
      send('Page.handleJavaScriptDialog', { accept: true }, message.sessionId).catch(error => errors.push(error.message));
    }
  };
  const target = await send('Target.createTarget', { url: 'about:blank' }, null);
  ({ sessionId } = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true }, null));
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('ServiceWorker.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  const evaluate = async expression => {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    return response.result.value;
  };
  const waitFor = async (expression, timeout = 15000) => {
    const until = Date.now() + timeout;
    while (Date.now() < until) {
      if (await (typeof expression === 'function' ? expression() : evaluate(expression))) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`等待畫面逾時：${expression}`);
  };
  const check = async (name, operation) => {
    checkName = name;
    try { await operation(); results.push(name); console.log(`PASS ${name}`); }
    catch (error) {
      await screenshot('failure.png');
      await writeFile(path.join(output, 'failure.json'), JSON.stringify({ name, error: error.message, results, errors, workerErrors,
        workers: await evaluate("(async()=>{const r=await navigator.serviceWorker.getRegistration();return {installing:r?.installing?.state,waiting:r?.waiting?.state,active:r?.active?.state,controller:!!navigator.serviceWorker.controller,caches:await caches.keys()};})()"),
        page: await evaluate('document.body.innerText') }, null, 2));
      console.log(`失敗證據：${output}`);
      throw error;
    }
  };
  // 測試資料用固定日期；超過 4 週沒練就不建議加重，所以頁面日期也固定。
  const onFixtureDate = async operation => {
    const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const Real = Date, shift = Real.parse('2026-12-10T12:00:00+08:00') - Real.now();
      Date = class extends Real { constructor(...args) { args.length ? super(...args) : super(Real.now() + shift); } static now() { return Real.now() + shift; } };
    })()` });
    try { return await operation(); }
    finally {
      await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
      await send('Page.reload');
      await waitFor("document.querySelector('#start-form, .hero')");
    }
  };
  const screenshot = async name => {
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(path.join(output, name), Buffer.from(shot.data, 'base64'));
  };
  const expandParent = selector => evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    const body = element?.closest('.plan-card-body[hidden]');
    if (body) body.closest('[data-item]').querySelector('[data-action=expand-card]').click();
    const tools = element?.closest('.plan-tools:not([open])');
    if (tools && element.tagName === 'BUTTON') tools.querySelector('summary').click();
  })()`);
  const click = async selector => {
    await expandParent(selector);
    return evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  };
  const fill = async (selector, value) => { await expandParent(selector); return evaluate(`(() => { const input=document.querySelector(${JSON.stringify(selector)}); input.value=${JSON.stringify(String(value))}; input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true})); })()`); };
  const readState = () => evaluate("(async()=>{const s=await (await import('./src/storage.mjs')).openStore();const state=await s.load();s.close();return state;})()");
  const saved = () => waitFor("document.querySelector('#save-status').textContent === '本機已存'");
  const openSetting = async section => {
    if (section === 'ai') {
      // P309：本週訓練報告只從紀錄頁進入。
      await click('[data-tab=history]');
      await waitFor("document.querySelector('[data-action=open-history-ai]')");
      await click('[data-action=open-history-ai]');
      await waitFor("document.querySelector('#settings-back').hidden === false");
      return;
    }
    await click('[data-tab=profile]');
    const row = `[data-action=open-setting][data-section="${section}"]`;
    await waitFor(`document.querySelector(${JSON.stringify(row)})`);
    await click(row);
    await waitFor("document.querySelector('#settings-back').hidden === false");
  };
  const finishCountedSession = async () => {
    await click('[data-action=end-session]'); await saved();
    await waitFor("document.querySelector('#session-summary')?.open");
    await click('[data-action=close-summary]');
    await waitFor("document.querySelector('#start-form')");
  };
  const openDetails = async selector => {
    if (!await evaluate(`document.querySelector(${JSON.stringify(selector)}).open`)) await click(`${selector} > summary`);
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(selector)}).open`), true);
  };
  const assertSimplifiedPage = async () => {
    assert.doesNotMatch(await evaluate('document.body.innerText'), /訓練日[一二三四五六七]|我的練習簿|我的訓練記錄|今天，練一點更好|按下每組確認，記下這一次|我的課表|照第\s*1～N\s*天循環|一週幾練\s*N|第\s*2\s*天與第\s*4\s*天可各自修改|週一到週日，把完成的每一組整理好|訓練背景、匯出提問與本機備份|第\s*[1-7]\s*天/);
    assert.equal(await evaluate('scroller.scrollWidth <= innerWidth'), true);
  };
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: `${origin}/` });
  await waitFor("document.querySelector('#start-form') !== null");
  // 既有檢查用重新整理當作「回到乾淨畫面」，所以開頁前先清掉上一步留下的草稿；草稿接回由 rescue 部分專門檢查。
  const clearDrafts = () => send('Page.addScriptToEvaluateOnNewDocument', { source: `try { for (const name of Object.keys(localStorage)) if (name.startsWith('training-notebook-draft-v1:')) localStorage.removeItem(name); } catch { /* about:blank 沒有儲存空間。 */ }` });
  let keepDrafts = false;
  await clearDrafts();
  const fresh = async (operation, { cold = false } = {}) => {
    const previous = sessionId;
    const { browserContextId } = await send('Target.createBrowserContext', {}, null);
    try {
      const { targetId } = await send('Target.createTarget', { browserContextId, url:'about:blank' }, null);
      ({ sessionId } = await send('Target.attachToTarget', {targetId, flatten:true}, null));
      await send('Page.enable'); await send('Runtime.enable');
      if (!keepDrafts) await clearDrafts();
      await send('Fetch.enable', { patterns:[{urlPattern:'*'}] });
      if (cold) {
        await send('Network.enable');
        await send('Network.setCacheDisabled', { cacheDisabled: true });
        await send('Network.setBypassServiceWorker', { bypass: true });
        await send('Page.addScriptToEvaluateOnNewDocument', { source: "navigator.serviceWorker.register = () => new Promise(() => {});" });
      }
      await send('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});
      await send('Page.addScriptToEvaluateOnNewDocument', {source:"sessionStorage.setItem('progress-test-loads', String(Number(sessionStorage.getItem('progress-test-loads')) + 1));"});
      await send('Page.navigate', {url:origin + '/'}); await waitFor("document.querySelector('#start-form')");
      await operation();
    } catch (error) {
      await screenshot('progress-failure.png');
      await writeFile(path.join(output,'progress-failure.txt'), await evaluate('document.body.innerText'));
      throw error;
    } finally {
      closedSessions.add(sessionId);
      sessionId = previous;
      await send('Target.disposeBrowserContext',{browserContextId},null);
    }
  };
  async function secondWindow(url, operation) {
    const previous = sessionId;
    const { targetInfo } = await send('Target.getTargetInfo');
    const { targetId } = await send('Target.createTarget', { browserContextId: targetInfo.browserContextId, url: 'about:blank' }, null);
    try {
      ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }, null));
      await send('Page.enable'); await send('Runtime.enable');
      await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
      await send('Page.addScriptToEvaluateOnNewDocument', { source: "navigator.serviceWorker.register = () => new Promise(() => {});" });
      await send('Page.navigate', { url });
      // 參數可暫時切回第一個分頁操作，用來檢查兩分頁互動。
      await operation(async inFirst => {
        const second = sessionId;
        sessionId = previous;
        try { return await inFirst(); } finally { sessionId = second; }
      });
      await waitFor("document.readyState === 'complete'");
    } finally {
      closedSessions.add(sessionId);
      sessionId = previous;
      await send('Target.closeTarget', { targetId }, null);
    }
  }
  // 不設 BROWSER_CHECK_PART 時全部依序執行；archive、tabs、rescue、speed、usability、features、templates、units、cards、login、main 十一部分互不相依，可同時各跑一份。
  const part = process.env.BROWSER_CHECK_PART;
  if (part && !['archive', 'tabs', 'rescue', 'speed', 'usability', 'features', 'templates', 'units', 'cards', 'login', 'main'].includes(part)) throw new Error(`沒有這個檢查部分：${part}`);
  const runs = name => !part || part === name;
  cloudFixture = createCloudFixture(origin + '/');
  if (runs('archive')) await checkArchiveSafety({ check, fresh, evaluate, send, click, fill, waitFor, saved, readState, screenshot });
  if (runs('tabs')) await checkTabSafety({ check, fresh, secondWindow, evaluate, send, click, fill, waitFor, saved, readState, screenshot, origin });
  keepDrafts = true;
  if (runs('rescue')) await checkRescue({ check, fresh, secondWindow, evaluate, send, click, fill, waitFor, saved, readState, screenshot, origin, fixture: cloudFixture });
  if (runs('speed')) await checkSaveSpeed({ check, fresh, evaluate, send, click, waitFor, readState });
  keepDrafts = false;
  if (runs('usability')) {
    await checkUsability({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot, holdAsset });
    await checkDialogPositions({ check, fresh, evaluate, send, click, waitFor });
  }
  if (runs('features')) {
    await checkFiveFeatures({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot });
    await checkSecondRound({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot });
    await checkPlansAndTargets({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot });
    await checkThirdRound({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot });
    await checkDayNames({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot });
    await checkUsageFixes({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot });
  }
  if (runs('templates')) {
    blankStart = false;
    try { await checkPlanTemplates({ check, fresh, evaluate, send, click, waitFor, readState, screenshot, fixture: cloudFixture }); } finally { blankStart = true; }
  }
  if (runs('units')) await checkUnitFix({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot });
  if (runs('cards')) {
  await onFixtureDate(() => checkBeginnerCards({check,fresh,evaluate,send,click,fill,waitFor,readState,saved,screenshot}));
  await checkHistoryCharts({ check, fresh, send, evaluate, click, fill, waitFor, readState, openSetting, screenshot, fixture: cloudFixture });
  }
  if (runs('login')) {
  cloudFixture = createCloudFixture(origin + '/');
  await checkGoogleReturns({ check, fresh, secondWindow, evaluate, click, send, waitFor, screenshot,
    hold: holdNextCloudRequest, holdAsset, fixture: cloudFixture, origin });
  cloudFixture = createCloudFixture(origin + '/');
  await checkProgressFlows({check, fresh, evaluate, click, fill, send, waitFor, screenshot, hold:holdNextCloudRequest,
    fixture:cloudFixture, worker:progressWorker});
  }
  cloudFixture = null;
  if (runs('main')) { // 這部分沿用同一份資料依序檢查，不能再拆。
  await check('全 App 限制雙指縮放並保留雙向捲動', async () => {
    const directives = await evaluate("document.querySelector('meta[name=viewport]').content.split(',').map(value => value.trim())");
    for (const directive of ['width=device-width', 'initial-scale=1', 'maximum-scale=1', 'user-scalable=no', 'viewport-fit=cover']) {
      assert.ok(directives.includes(directive), directive);
    }
    assert.equal(await evaluate('getComputedStyle(document.documentElement).touchAction'), 'pan-x pan-y');
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      assert.equal(await evaluate(`document.body.dispatchEvent(new Event('${type}', { bubbles: true, cancelable: true }))`), false);
    }
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const fingers = span => [{ x: 195 - span, y: 320, id: 1 }, { x: 195 + span, y: 320, id: 2 }];
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(25) });
    for (const span of [35, 50, 75, 100, 125]) {
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(span) });
    }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    assert.equal(await evaluate('visualViewport.scale'), 1);
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  });
  await check('手機畫面沒有水平溢出', async () => {
    assert.equal(await evaluate('document.title'), '健身紀錄');
    assert.equal(await evaluate("document.querySelector('[name=apple-mobile-web-app-title]').content"), '健身紀錄');
    assert.equal(await evaluate("document.querySelector('.brand-mark')"), null);
    assert.equal(await evaluate("document.querySelector('#page-title').textContent"), '訓練');
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.bottom-nav button'), button => [button.textContent.trim(), Boolean(button.querySelector('svg'))])"), [
      ['訓練', true], ['課表', true], ['紀錄', true], ['設定', true],
    ]);
    const manifest = await evaluate("fetch(document.querySelector('link[rel=manifest]').href).then(response=>response.json())");
    assert.equal(manifest.name, '健身紀錄'); assert.equal(manifest.short_name, '健身紀錄');
    assert.equal(await evaluate("document.querySelector('.hero .eyebrow')"), null);
    assert.equal(await evaluate("document.querySelector('.hero h2').textContent"), '訓練一');
    await assertSimplifiedPage();
    assert.equal(await evaluate('scroller.scrollWidth <= innerWidth'), true);
    await screenshot('mobile.png');
  });
  await onFixtureDate(() => checkBackfill({ check, evaluate, send, waitFor, click, fill, saved, readState }));
  await onFixtureDate(() => checkProgression({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot }));
  await checkAiExport({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot, openSetting });
  await onFixtureDate(() => checkLanguages({ check, evaluate, send, waitFor, click, fill, readState, screenshot }));
  await checkTheme({ check, evaluate, send, waitFor, click, screenshot });
  await checkRedesignedHome({ check, evaluate, send, waitFor, click, fill, readState, screenshot });
  await onFixtureDate(() => checkTrainingGroups({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot }));
  await checkDeleteSession({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot });
  await check('增減重量可填負數輔助，槓鈴與單顆啞鈴拒絕負數', async () => {
    const original = await readState();
    const legacy = structuredClone(original);
    const item = legacy.programs.find(plan => plan.id === legacy.currentProgramId).days[0].items.at(-1);
    const move = legacy.exercises.find(entry => entry.id === item.exerciseId);
    assert.equal(move.weightBasis, 'bodyweight');
    move.weightBasis = 'added';
    const load = async state => {
      await evaluate(`(async () => { const store = await (await import('./src/storage.mjs')).openStore(); try { await store.save(${JSON.stringify(state)}); } finally { store.close(); } })()`);
      await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    };
    await load(legacy);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    const extra = '[data-action=toggle-weight]';
    assert.equal(await evaluate("document.querySelector('[data-action=toggle-weight]').closest('.session-heading').querySelector('[data-actual=weight]')"), null);
    await click(extra);
    await click('[data-action=open-dumbbell]');
    await click('#dumbbell-picker [data-action=manual-dumbbell]');
    const acceptsNegative = await evaluate(`Array.from(document.querySelectorAll('.session-heading'), group => {
      const weight = group.querySelector('[data-actual="weight"]');
      weight.value = '-20';
      return weight.validity.valid;
    })`);
    assert.deepEqual(acceptsNegative, [false, false, false, true]);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.session-heading'), group => group.querySelector('[data-action=open-plates]')?.textContent.trim() ?? null)"), ['槓片', '槓片', null, null]);
    assert.equal(await evaluate("document.querySelector('.session-title [data-action=open-plates]')"), null);
    assert.equal(await evaluate("document.querySelector('[data-row] [data-action=open-plates]')"), null);
    await click('[data-action="leave-session"]');
    assert.equal((await readState()).sessions.length, 0);
    await load(original);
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
    // 此操作案例從空組數開始；首頁檢查仍使用實際內建課表。
    await evaluate(`(async () => {
      const core = await import('./src/core.mjs');
      const store = await (await import('./src/storage.mjs')).openStore();
      const state = await store.load();
      for (const day of core.currentProgram(state).days) for (const item of day.items) item.sets = [];
      await store.save(state); store.close();
    })()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form') !== null");
    await click('[data-tab="plan"]');
    await click('[data-action="add-set"]');
    await assertSimplifiedPage();
    assert.equal(await evaluate("document.querySelectorAll('[data-plan-field=warmup]').length"), 0);
    await fill('[data-plan-field="value"]', '5');
    await fill('[data-plan-field="weight"]', '100');
    assert.equal(await evaluate("document.querySelector('[data-plan-field=rpe]')"), null);
    await click('[data-action="save-plan"]'); await saved();
    assert.equal((await readState()).programs.length, 2);
    await click('[data-tab="training"]');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await assertSimplifiedPage();
    assert.equal(await evaluate("document.querySelectorAll('[data-row-warmup]').length"), 0);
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
    assert.equal(state.sessions[0].rows[0].target.rpe, null);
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
    // P303：確認後同動作還沒填、還沒勾的組帶入同重量。
    const carried = (await readState()).sessions[0].rows;
    const left = carried.find(r => r.id === row.id), right = carried.find(r => r.side === 'right' && r.itemId === row.itemId);
    assert.deepEqual(right.actual.weight, left.actual.weight); assert.ok(left.actual.weight > 0);
    assert.equal(await evaluate(`document.querySelector('[data-row="${right.id}"] [data-actual="weight"]').value`),
      await evaluate(`document.querySelector('[data-row="${row.id}"] [data-actual="weight"]').value`));
    // P305：已確認過的加做組不能移除；新加、未勾的組可以移除（左右一起）。
    assert.equal(await evaluate(`document.querySelector('[data-row="${row.id}"] [data-action="remove-session-set"]')`), null);
    await click(`[data-action="add-session-set"][data-id="${row.itemId}"]`);
    await waitFor("document.querySelectorAll('[data-row]').length === 5");
    await click('[data-action="remove-session-set"]'); await saved();
    await waitFor("document.querySelectorAll('[data-row]').length === 3");
    await finishCountedSession();
  });
  await check('重新載入後歷史與排程保留，舊訓練修改不再計次', async () => {
    await send('Page.reload'); await waitFor("document.querySelector('#start-form') !== null");
    assert.equal(await evaluate("document.querySelector('#start-form [name=day]').value"), '2');
    await click('[data-tab="history"]');
    await openDetails('#history-list');
    await click('#history-list [data-action="open-session"]');
    await fill('[data-actual="weight"]', '105'); await saved();
    const state = await readState();
    assert.equal(state.sessions.length, 1); assert.equal(state.progress.lastDay, 1);
    assert.equal(state.sessions[0].rows[0].actual.weight, 105);
    await click('[data-action="leave-session"]');
  });
  await check('週報完整且複製失敗時選取純文字', async () => {
    await click('[data-tab="history"]');
    await assertSimplifiedPage();
    await click('[data-action=open-history-ai]');
    const markdown = await evaluate("document.querySelector('#weekly-markdown').value");
    assert.match(markdown, /低背槓深蹲/); assert.match(markdown, /尚未設定組數/);
    assert.match(markdown, /訓練一/); assert.doesNotMatch(markdown, /第\s*[1-7]\s*天/);
    await evaluate("Object.defineProperty(navigator, 'clipboard', {configurable:true,value:{writeText:async()=>{throw new Error('acceptance denied')}}})");
    await click('[data-action="copy-week"]');
    await waitFor("document.querySelector('#notice').textContent.includes('已選取')");
    assert.equal(await evaluate("document.querySelector('#weekly-markdown').selectionEnd"), markdown.length);
    assert.equal(await evaluate("document.querySelector('#week-export').open"), true);
    await screenshot('mobile-week.png');
  });
  await check('透過畫面 JSON 匯入、錯誤拒絕與找回備份', async () => {
    await openSetting('backups');
    await assertSimplifiedPage();
    assert.equal(await evaluate("document.querySelector('#backup-restore details').open"), false);
    assert.equal(await evaluate("document.querySelector('#page-title').textContent"), '備份與還原');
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
  const withOfflineFigures = async operation => {
    await waitFor("navigator.serviceWorker.controller?.state === 'activated'");
    await send('Network.clearBrowserCache');
    blockFigureRequests = true;
    try {
      await send('Network.emulateNetworkConditions', { offline:true, latency:0, downloadThroughput:0, uploadThroughput:0 });
      await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
      assert.equal(await evaluate('navigator.onLine'), false);
      await operation();
    } finally {
      blockFigureRequests = false;
      await send('Network.emulateNetworkConditions', { offline:false, latency:0, downloadThroughput:-1, uploadThroughput:-1 });
    }
  };
  await check('Service Worker 安裝後斷網，重新開啟可讀取縮圖與三格動作圖', async () => {
    await withOfflineFigures(async () => {
      await click('[data-tab=plan]'); await click('[data-action=exercise-list]');
      await fill('#exercise-search', '安德森前蹲');
      const entry = '[data-action=exercise-detail][data-id=exercise-10]';
      const decodedFiles = selector => evaluate(`(async () => Promise.all(Array.from(document.querySelectorAll(${JSON.stringify(selector)}), async img => {
        await img.decode();
        return img.naturalWidth > 0 && img.naturalHeight > 0 ? new URL(img.currentSrc).pathname : null;
      })))()`);
      assert.deepEqual(await decodedFiles(entry + ' img'), ['/figures/anderson-front-squat-3.svg']);
      await click(entry);
      assert.deepEqual(await decodedFiles('.exercise-frames img'), [1, 2, 3].map(n => `/figures/anderson-front-squat-${n}.svg`));
    });
    await click('[data-tab=training]');
  });
  await check('換版後離線同時讀得到舊課表的胸靠划船與新課表的反向划船', async () => {
    const files = slug => ['1', '2', '3'].map(frame => './figures/' + slug + '-' + frame + '.svg');
    const previous = files('chest-supported-row');
    await evaluate(`(async () => {
      const old = await caches.open('training-notebook-acceptance-old-plan');
      const runtime = await caches.open('training-notebook-figures-v1');
      for (const url of ${JSON.stringify(previous)}) {
        await old.add(url);
        await runtime.delete(url);
      }
    })()`);
    await withOfflineFigures(async () => {
      const both = [...previous, ...files('inverted-row')];
      const widths = await evaluate(`Promise.all(${JSON.stringify(both)}.map(async url => {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img.naturalWidth;
      }))`);
      assert.ok(widths.every(width => width > 0));
    });
    await evaluate("caches.delete('training-notebook-acceptance-old-plan')");
  });
  await check('PWA 新版安裝與套用更新保留原資料', async () => {
    await waitFor("navigator.serviceWorker.controller !== null");
    await evaluate('window.acceptanceBeforeUpdate=true');
    const staleFigure = './figures/chest-supported-row-2.svg';
    const staleCache = 'training-notebook-' + '0'.repeat(64);
    await evaluate(`(async () => {
      const old = await caches.open('${staleCache}');
      await old.add('${staleFigure}');
      await (await caches.open('training-notebook-figures-v1')).delete('${staleFigure}');
    })()`);
    const previousVersion = await evaluate("caches.keys().then(keys => keys.find(key => /^training-notebook-[0-9a-f]{64}$/.test(key) && !key.endsWith('0'.repeat(64))))");
    assert.ok(previousVersion);
    updateVersion = true;
    await evaluate("(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();})()");
    await waitFor("document.querySelector('#apply-update') !== null");
    await click('#apply-update');
    await waitFor("window.acceptanceBeforeUpdate === undefined && document.querySelector('#start-form') !== null");
    assert.equal((await readState()).sessions.length, 1);
    assert.equal(await evaluate("caches.has('training-notebook-acceptance-update')"), true);
    // 換版後刪掉舊版程式快取，舊快取裡的動作圖先搬進圖檔快取。
    assert.equal(await evaluate(`caches.has('${previousVersion}')`), false);
    assert.equal(await evaluate(`caches.has('${staleCache}')`), false);
    assert.equal(await evaluate(`caches.open('training-notebook-figures-v1').then(c => c.match('${staleFigure}')).then(Boolean)`), true);
    assert.equal(await evaluate("caches.has('training-notebook-figures-v1')"), true);
    // 程式檔內容沒變，換版只重抓 sw.js，其餘從前版快取複製。
    assert.ok(updateRequests.includes('sw.js'));
    assert.deepEqual(updateRequests.filter(name => name !== 'sw.js'), []);
  });
  await check('離線重新開啟、記錄、保存與再次讀取', async () => {
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await send('Page.reload'); await waitFor("document.querySelector('#start-form') !== null");
    await fill('#start-form [name="day"]', '1');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await click('[data-action="confirm-row"]'); await saved();
    assert.equal((await readState()).sessions.length, 2);
    assert.match(await evaluate("document.querySelector('#offline-status').textContent"), /離線/);
    await finishCountedSession();
    await send('Page.reload'); await waitFor("document.querySelector('#start-form') !== null");
    assert.equal((await readState()).sessions.length, 2);
    await screenshot('mobile-offline.png');
    await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  });
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 950, deviceScaleFactor: 1, mobile: false });
  await check('桌面動作清單、新名建動作、重複項目、逐組新增、記錄與歷史快照', async () => {
    await click('[data-tab="plan"]'); await click('[data-action="exercise-list"]');
    await openDetails('.exercise-group[data-muscle="股四頭"]');
    await click('[data-action="exercise-detail"][data-id="exercise-1"]');
    await click('[data-action="edit-exercise"][data-id="exercise-1"]');
    assert.deepEqual(await evaluate("Array.from(document.querySelector('#exercise-form [name=weightBasis]').options, o=>o.value)"), ['barbell']);
    await fill('#exercise-form [name="name"]', '更名深蹲');
    await fill('#exercise-form [name="note"]', '握距 81 cm');
    await fill('#exercise-form [name="restSeconds"]', 135);
    await fill('#exercise-form [name="muscle"]', '臀');
    await fill('#exercise-form [name="mode"]', 'distance');
    await evaluate("document.querySelector('#exercise-form').requestSubmit()");
    await waitFor("!document.querySelector('#exercise-dialog').open"); await saved();
    assert.equal(await evaluate("document.querySelector('#page-title').textContent"), '更名深蹲');
    assert.equal(await evaluate("document.querySelector('.exercise-frames')"), null);
    await click('[data-tab="history"]'); await openDetails('#history-list'); await click('#history-list [data-action="open-session"]');
    assert.match(await evaluate("document.querySelector('.session-heading').textContent"), /低背槓深蹲/);
    assert.doesNotMatch(await evaluate("document.querySelector('.session-heading').textContent"), /更名深蹲/);
    await click('[data-action="leave-session"]');
    await click('[data-tab="plan"]');
    await click('[data-action=choose-plan-exercise]');
    await fill('#exercise-search', '測試臂屈伸');
    await click('[data-action=create-plan-exercise]');
    await waitFor("document.querySelector('#exercise-dialog').open");
    await fill('#exercise-form [name="note"]', '手肘靠近身體');
    await fill('#exercise-form [name="muscle"]', '三頭');
    await fill('#exercise-form [name="weightBasis"]', 'dumbbell');
    await evaluate("document.querySelector('#exercise-form').requestSubmit()");
    await waitFor("!document.querySelector('#exercise-dialog').open"); await saved();
    await click('[data-action=choose-plan-exercise]');
    await fill('#exercise-search', '測試臂屈伸');
    await click('[data-action=pick-exercise]');
    assert.equal(await evaluate("document.querySelector('#exercise-dialog').open"), false);
    const itemId = await evaluate("[...document.querySelectorAll('.plan-item')].find(item=>item.querySelector('h3').textContent.includes('測試臂屈伸')).dataset.item");
    for (let set = 0; set < 3; set++) await click(`[data-item="${itemId}"] [data-action="add-set"]`);
    await click('[data-action="save-plan"]'); await saved();
    const state = await readState();
    const move = state.exercises.find(e => e.name === '測試臂屈伸');
    const items = state.programs.find(p => p.id === state.currentProgramId).days[0].items.filter(i => i.exerciseId === move.id);
    assert.equal(move.note, '手肘靠近身體');
    assert.equal(move.restSeconds, 180);
    assert.equal(state.exercises.find(e => e.name === '更名深蹲').restSeconds, 135);
    assert.equal(items.length, 2); assert.notEqual(items[0].id, items[1].id);
    assert.deepEqual(items.map(item => item.sets.length), [6, 3]);
    await screenshot('desktop-plan.png');
    await click('[data-tab="training"]'); await fill('#start-form [name="day"]', '1');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    assert.match(await evaluate("document.querySelector('.session-heading').textContent"), /握距 81 cm/);
    await click('[data-action="confirm-row"]'); await saved();
    assert.equal((await readState()).sessions.length, 3);
    await screenshot('desktop-recording.png');
    await finishCountedSession();
    await click('[data-tab="history"]');
    assert.equal(await evaluate("document.querySelectorAll('#history-list [data-action=\"open-session\"]').length"), 3);
    await click('[data-tab="training"]');
  });
  await check('個人槓重、槓片庫存與捷徑設定可儲存並重讀', async () => {
    const before = (await readState()).profile;
    await openSetting('equipment');
    await fill('[name=barWeight]', 15);
    assert.equal(await evaluate("(async () => (await import('./src/app.mjs')).prepareForUpdate())()"), false);
    await click('[data-action=add-plate]');
    await fill('[data-plate]:last-of-type [name=plateWeight]', 0.75);
    await fill('[data-plate]:last-of-type [name=platePairs]', 2);
    await evaluate("document.querySelector('#profile-form').requestSubmit()"); await saved();
    const equipment = (await readState()).profile;
    const plates = [...before.plates, { weight: .75, pairs: 2 }];
    const rackWeights = plates.map(plate => plate.weight);
    assert.deepEqual(equipment, { ...before, barWeight: 15, plates, equipmentZones: {
      squat: rackWeights, bench: rackWeights,
      lb: Array.from({length:20}, (_, i) => 5 * (i + 1)),
      kg: Array.from({length:25}, (_, i) => 2 * (i + 1)),
    } });
    await openSetting('shortcut');
    await click('[name=shortcutEnabled]');
    await fill('[name=shortcutName]', '我的休息');
    await evaluate("document.querySelector('#profile-form').requestSubmit()");
    await saved();
    const {profile} = await readState();
    assert.equal(profile.barWeight, 15);
    assert.equal(profile.shortcutEnabled, true);
    assert.equal(profile.shortcutName, '我的休息');
    assert.ok(profile.plates.some(plate => plate.weight === 0.75 && plate.pairs === 2));
    assert.equal(await evaluate("(async () => (await import('./src/app.mjs')).prepareForUpdate())()"), true);
    await click('[data-tab=training]');
  });
  await check('桌面畫面沒有水平溢出', async () => {
    assert.equal(await evaluate('scroller.scrollWidth <= innerWidth'), true);
    await screenshot('desktop.png');
  });
  await check('歷史五個主項依序顯示、極值標記、點擊與鍵盤詳情、舊熱身資料保留', async () => {
    await evaluate(`(async () => {
      const core = await import('./src/core.mjs');
      const store = await (await import('./src/storage.mjs')).openStore();
      let state = core.createState('2026-11-23');
      for (const day of core.currentProgram(state).days) for (const item of day.items) item.sets = [];
      // 沿用既有圖表樣例的徒手引體口徑；懸吊已是預建動作。
      state.exercises.find(exercise => exercise.name === '引體向上').weightBasis = 'bodyweight';
      for (let index = 0; index < 3; index++) {
        let session = core.startSession(state, 1, '2026-11-' + (23 + index));
        const add = (name, weight, value, options = {}) => {
          const move = state.exercises.find(exercise => exercise.name === name);
          const before = session.rows.length;
          session = core.addExtraRows(session, move);
          for (let rowIndex = before; rowIndex < session.rows.length; rowIndex++) {
            let row = session.rows[rowIndex];
            row = core.updateRow(row, { weight: row.side === 'right' ? (options.rightWeight ?? weight) : weight, value, rpe: options.rpe ?? null }, options.confirmed ?? true);
            if (options.warmup) row.warmup = true;
            session.rows[rowIndex] = row;
          }
        };
        add('低背槓深蹲', [100, 105, 102.5][index], [5, 3, 5][index], {rpe: index === 1 ? 8 : null});
        add('低背槓深蹲', 90, 10); // 當次多組仍只有最佳組的一點。
        add('引體向上', null, [8, 10, 9][index]);
        add('硬舉', 140, 5);
        if (index === 0) {
          add('槓鈴站姿肩推', 50, 5);
          add('安德森前蹲', 999, 5, {warmup: true});
        }
        if (index < 2) {
          add('單側農夫走路', index === 0 ? 24 : 26, 30, {rightWeight: 24});
          add('懸吊', index === 0 ? null : 10, index === 0 ? 40 : 25);
          add('槓鈴臥推', index === 0 ? null : 80, 5);
        }
        session.ended = true;
        state = core.saveSession(state, session);
      }
      await store.importJSON(JSON.stringify(state)); store.close();
    })()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form') !== null");
    await click('[data-tab="history"]');
    await fill('#week-date', '2026-11-25');
    assert.equal(await evaluate("document.querySelectorAll('#week-muscles th').length"), 3);
    assert.equal(await evaluate("document.querySelector('#week-export')"), null);
    assert.equal(await evaluate("document.querySelector('#week-muscles').open"), false);
    await click('[data-action=review-weeks][data-weeks="0"]');
    const weightedCharts = await evaluate("Array.from(document.querySelectorAll('[data-metric=highest]'), button => [button.dataset.id, button.ariaPressed])");
    assert.ok(weightedCharts.length);
    for (const [id, pressed] of weightedCharts) {
      assert.equal(pressed, 'true', '負重計次圖預設訓練重量');
      const selector = `[data-action=chart-metric][data-id="${id}"]`;
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${selector}'), b=>b.dataset.metric)`), ['highest','estimate','volume']);
      if (id === weightedCharts[0][0]) {
        await evaluate(`document.querySelector('${selector}').closest('article').scrollIntoView({block:'center',behavior:'instant'})`);
        await screenshot('194-history-highest.png');
      }
      await click(selector+'[data-metric=volume]');
      assert.equal(await evaluate(`document.querySelector('${selector}').closest('article').querySelector('.chart-unit')`), null);
      assert.doesNotMatch(await evaluate(`document.querySelector('${selector}').closest('article').innerText`), /每組.*重量.*次數|重量.*[××].*次數/);
      if (id === weightedCharts[0][0]) await screenshot('194-history-volume.png');
      await click(`[data-action=chart-metric][data-id="${id}"][data-metric=highest]`);
    }
    const charts = await evaluate(String.raw`Array.from(document.querySelectorAll('article.history-chart'), chart => ({
      name: chart.querySelector('h2').textContent.trim(),
      series: Array.from(chart.querySelectorAll('g.chart-series'), series => ({
        unit: series.dataset.unit,
        labels: Array.from(series.querySelectorAll('text.chart-extreme'), label => Number(label.dataset.value)),
        points: Array.from(series.querySelectorAll('[data-action="chart-point"]:has(.chart-dot, .pr-star)'), point => ({role:point.getAttribute('role'),tabindex:point.getAttribute('tabindex')})),
        incomplete: Array.from(series.querySelectorAll('.chart-point text'), marker => marker.textContent),
        line: (series.querySelector('polyline')?.getAttribute('points') || '').trim().split(/\s+/).filter(Boolean).map(pair => pair.split(',').map(Number)),
      })),
    }))`);
    assert.deepEqual(charts.map(chart=>chart.name), ['槓鈴臥推','低背槓深蹲','硬舉','槓鈴站姿肩推','引體向上']);
    const chart = name => { const value = charts.find(entry => entry.name === name); assert.ok(value, name); return value; };
    const oneSeries = (name, count, labels, unit) => {
      const result = chart(name); assert.equal(result.series.length, 1, name);
      const series = result.series[0];
      assert.equal(series.points.length, count, name);
      assert.equal(series.line.length, count, name);
      assert.deepEqual([...series.labels].sort((a, b) => a - b), labels, name);
      assert.equal(series.unit, unit, name);
      return series;
    };
    const squat = oneSeries('低背槓深蹲', 3, [100, 105], 'kg');
    assert.ok(squat.line[1][1] < squat.line[2][1] && squat.line[2][1] < squat.line[0][1], '深蹲三點高度 100、105、102.5');
    assert.ok(squat.line[0][0] < squat.line[1][0] && squat.line[1][0] < squat.line[2][0], '日期依序向右');
    oneSeries('引體向上', 3, [8, 10], '下');
    const deadlift = oneSeries('硬舉', 3, [140], 'kg');
    assert.equal(new Set(deadlift.line.map(point => point[1])).size, 1, '硬舉平線');
    oneSeries('槓鈴站姿肩推', 1, [50], 'kg');
    oneSeries('槓鈴臥推', 1, [80], 'kg');
    assert.deepEqual(chart('槓鈴臥推').series[0].incomplete, ['資料不完整']);
    charts.flatMap(entry => entry.series).flatMap(series => series.points).forEach(point => assert.deepEqual(point, { role:'button', tabindex:'0' }));
    // P310：上次展開或收合會被記住，重新繪製後維持。
    for (const open of [false, true]) {
      await evaluate(`document.querySelector('#history-list').open = ${open}`);
      await waitFor(`localStorage.getItem('training-notebook-history-list-open') === '${open ? 1 : 0}'`);
      await click('[data-tab="plan"]'); await click('[data-tab="history"]');
      assert.equal(await evaluate("document.querySelector('#history-list').open"), open);
    }
    assert.equal(await evaluate("Boolean(document.querySelector('article.history-chart').compareDocumentPosition(document.querySelector('#history-list')) & Node.DOCUMENT_POSITION_FOLLOWING)"), true);
    const selectSquatPoint = `Array.from(document.querySelectorAll('article.history-chart')).find(chart=>chart.querySelector('h2').textContent.trim()==='低背槓深蹲').querySelectorAll('[data-action="chart-point"]')[1]`;
    await evaluate(`(() => { const point=${selectSquatPoint}; point.scrollIntoView({block:'center'}); point.dispatchEvent(new MouseEvent('click',{bubbles:true})); })()`);
    await waitFor("document.querySelector('#chart-point-dialog')?.open");
    assert.match(await evaluate("document.querySelector('#chart-point-dialog').textContent"), /105\s*kg\s*×\s*3\s*下?\s*＠8/);
    await evaluate("document.querySelector('#chart-point-dialog').close()");
    for (const [key, code, virtualKey] of [['Enter', 'Enter', 13], [' ', 'Space', 32]]) {
      await evaluate(`(${selectSquatPoint}).focus()`);
      await send('Input.dispatchKeyEvent', { type:'keyDown', key, code, windowsVirtualKeyCode:virtualKey });
      await send('Input.dispatchKeyEvent', { type:'keyUp', key, code, windowsVirtualKeyCode:virtualKey });
      await waitFor("document.querySelector('#chart-point-dialog')?.open");
      await evaluate("document.querySelector('#chart-point-dialog').close()");
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const chartBox = await evaluate(`(() => {
      const chart = document.querySelector('.chart-scroll');
      chart.scrollIntoView({ block: 'center', behavior: 'instant' });
      const rect = chart.getBoundingClientRect();
      return { x: rect.right - 30, y: rect.top + rect.height / 2, overflow: chart.scrollWidth - chart.clientWidth };
    })()`);
    assert.ok(chartBox.overflow >= 15, '窄螢幕可橫滑圖表');
    const chartFinger = offset => [{ x: chartBox.x - offset, y: chartBox.y }];
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: chartFinger(0) });
    for (const offset of [15, 35, 70, 110]) {
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: chartFinger(offset) });
    }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await waitFor("document.querySelector('.chart-scroll').scrollLeft >= 10");
    assert.equal(await evaluate('visualViewport.scale'), 1);
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    for (const [width, height, mobile] of [[390, 844, true], [1365, 950, false]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor:1, mobile });
      await evaluate('scroller.scrollTo(0,0)');
      await assertSimplifiedPage();
      await screenshot(mobile ? 'mobile-history-charts.png' : 'desktop-history-charts.png');

    }
    const stored = await readState();
    assert.equal(stored.sessions.flatMap(session => session.rows).filter(row => row.warmup).length, 1, '舊熱身資料仍保存');
    await click('[data-tab="history"]');
    await fill('#week-date', '2026-11-23');
    await click('[data-action=open-history-ai]');
    const markdown = await evaluate("document.querySelector('#weekly-markdown').value");
    assert.doesNotMatch(markdown, /熱身|999\s*kg/, '使用者裁定：Markdown 不顯示舊熱身組');
    assert.match(markdown, /訓練一/);
    await click('[data-tab="history"]');
    await openDetails('#history-list');
    assert.equal(await evaluate("document.querySelectorAll('#history-list [data-action=\"open-session\"]').length"), 3);
    await click('#history-list [data-action="open-session"]');
    assert.equal(await evaluate("document.querySelectorAll('[data-row-warmup]').length"), 0);
    await assertSimplifiedPage();
  });
  await check('v1.1 同日左右缺側日期對齊與舊課表熱身快照相容', async () => {
    const original = await evaluate(`(async () => {
      const core = await import('./src/core.mjs');
      const storage = await import('./src/storage.mjs');
      let state = core.createState('2026-11-23');
      for (const day of core.currentProgram(state).days) for (const item of day.items) item.sets = [];
      const farmer = state.exercises.find(exercise => exercise.name === '單側農夫走路');
      state.profile.historyChartIds = [farmer.id];
      for (let index = 0; index < 3; index++) {
        let session = core.addExtraRows(core.startSession(state, 1, '2026-11-23'), farmer);
        session.rows = session.rows.map(row => core.updateRow(row, {value:30,weight:24 + index * 2,rpe:null}, index === 2 || row.side === (index === 0 ? 'left' : 'right')));
        session.ended = true;
        state = core.saveSession(state, session);
      }
      const days = structuredClone(core.currentProgram(state).days);
      days[0].items[0].sets = [
        {id:'legacy-formal',value:5,weight:100,rpe:null,warmup:false},
        {id:'legacy-warmup',value:5,weight:60,rpe:null,warmup:true},
      ];
      state = core.reviseProgram(state, days, '2026-11-24');
      const legacySession = core.startSession(state, 1, '2026-11-24');
      legacySession.rows = legacySession.rows.map(row => core.updateRow(row, row.actual, true));
      legacySession.ended = true;
      state = core.saveSession(state, legacySession);
      const store = await storage.openStore();
      await store.importJSON(storage.exportJSON(state)); store.close();
      return {sessions:state.sessions,programs:state.programs,legacySessionId:legacySession.id};
    })()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form') !== null");
    await click('[data-tab="history"]');
    const positions = await evaluate(String.raw`(() => {
      const chart = Array.from(document.querySelectorAll('article.history-chart')).find(item => item.querySelector('h2').textContent.trim() === '單側農夫走路');
      return Array.from(chart.querySelectorAll('.chart-series'), series => ({
        side: series.querySelector('.chart-unit').textContent.includes('左側') ? 'left' : 'right',
        x: series.querySelector('polyline').getAttribute('points').trim().split(/\s+/).map(pair => Number(pair.split(',')[0])),
      }));
    })()`);
    assert.equal(positions.length, 2);
    const left = positions.find(series => series.side === 'left').x;
    const right = positions.find(series => series.side === 'right').x;
    assert.equal(left.length, 2); assert.equal(right.length, 2);
    assert.ok(left[0] < left[1] && right[0] < right[1], '左右各自依同日訓練順序向右');
    assert.equal(left[1], right[1], 's3 左右共用相同日期位置');
    assert.ok(left[0] < right[0] && right[0] < left[1], '同日仍維持 s1、s2、s3 原記錄順序');
    await openDetails('#history-list');
    await click(`#history-list [data-action="open-session"][data-id="${original.legacySessionId}"]`);
    assert.equal(await evaluate("document.querySelectorAll('[data-action=confirm-row]').length"), 1, '舊熱身歷史只有唯讀數值');
    assert.equal(await evaluate("document.querySelectorAll('[data-row-warmup]').length"), 0);
    assert.match(await evaluate("document.querySelector('#main').textContent"), /60\s*kg/);
    await click('[data-action="leave-session"]');
    await click('[data-tab="plan"]');
    assert.equal(await evaluate("document.querySelectorAll('[data-plan-field=warmup]').length"), 0);
    assert.equal(await evaluate("document.querySelectorAll('[data-set=legacy-warmup]').length"), 0, '課表舊熱身組不可編輯或新增為熱身');
    assert.equal(await evaluate("document.querySelectorAll('.set-editor').length"), 1);
    await click('[data-action="add-set"]');
    assert.equal(await evaluate("document.querySelectorAll('.set-editor').length"), 2);
    await click('[data-action="save-plan"]'); await saved();
    const revised = await readState();
    const current = revised.programs.find(program => program.id === revised.currentProgramId);
    const sets = current.days[0].items[0].sets;
    assert.equal(sets.length, 3);
    assert.deepEqual(sets.filter(set => set.warmup), original.programs.at(-1).days[0].items[0].sets.filter(set => set.warmup));
    assert.equal(sets.at(-1).warmup, false, '新組只能是正式組');
    await click('[data-tab="training"]');
    await fill('#start-form [name=day]', '1');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    assert.equal(await evaluate("document.querySelectorAll('[data-row-warmup]').length"), 0);
    assert.equal(await evaluate("document.querySelectorAll('[data-action=confirm-row]').length"), 2, '新訓練只能確認兩個正式組');
    await click('[data-action="confirm-row"]'); await saved();
    const roundtrip = await evaluate(`(async () => {
      const storage = await import('./src/storage.mjs');
      const store = await storage.openStore();
      const state = await store.load(); store.close();
      return storage.parseBackup(storage.exportJSON(state));
    })()`);
    assert.equal(roundtrip.sessions.length, original.sessions.length + 1);
    assert.deepEqual(roundtrip.sessions.slice(0, original.sessions.length), original.sessions, '原有歷史完整保留');
    assert.deepEqual(roundtrip.programs.slice(0, original.programs.length), original.programs, '原課表版本完整保留');
    const latest = roundtrip.sessions.at(-1);
    assert.deepEqual(latest.plannedItems[0].sets, sets, '新訓練仍保留完整課表快照');
    const warmup = latest.rows.find(row => row.setId === 'legacy-warmup');
    assert.ok(warmup.warmup && warmup.plannedWarmup);
    assert.equal(warmup.confirmed, false, '舊熱身計畫未被確認');
    assert.equal(latest.rows.filter(row => row.confirmed && !row.warmup).length, 1);
    await finishCountedSession();
  });
  await check('階段二 IndexedDB 遷移、序號、備份失敗與原子替換', async () => {
    assert.equal(await evaluate(`(${runStorageChecks.toString()})(${JSON.stringify(legacyState('2026-11-23'))})`), true);
  });
  await onFixtureDate(() => checkPlanLayout({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot, openSetting }));
  await checkPlanDrag({ check, evaluate, send, waitFor, click, saved, readState, screenshot });
  await checkExerciseList({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot, withOfflineFigures });
  await checkSessionRepair({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot });
  await onFixtureDate(() => checkRackWorkout({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot }));
  await onFixtureDate(() => checkBodyweightWorkout({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot, openSetting }));
  const equipmentBackup = await checkEquipmentWorkout({check, evaluate, send, waitFor, click, fill, saved, readState, openSetting});
  await checkTrainingTable({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot });
  cloudFixture = createCloudFixture(origin + '/');
  const cloudIdle = () => waitFor("document.querySelector('[data-action=cloud-sync]') && !document.querySelector('[data-action=cloud-sync]').disabled");
  const cloudProfile = () => openSetting('cloud');
  const synced = () => waitFor("document.querySelector('#cloud-status')?.textContent === '已同步' && !document.querySelector('[data-action=cloud-sync]').disabled");
  const googleButton = '[data-action=cloud-google]';
  const beginGoogle = async (account = 'a') => {
    cloudFixture.googleAccount = account;
    await evaluate('window.beforeGoogleNavigation = true');
    await click(googleButton);
    await waitFor("!window.beforeGoogleNavigation && document.querySelector('#cloud-panel')");
  };
  const login = async account => {
    await beginGoogle(account);
    await cloudIdle();
  };
  const saveBackground = async (text, returnToCloud = true) => {
    await openSetting('ai');
    await openDetails('#report-profile');
    await fill('[name=background]', text);
    await click('#profile-form [type=submit]'); await saved();
    if (returnToCloud) await cloudProfile();
  };
  const readBundle = () => evaluate("(async()=>{const s=await (await import('./src/storage.mjs')).openStore();const result=await s.loadBundle();s.close();return result;})()");
  const openShortcutSettings = async url => {
    shortcutShareFixture = url;
    // 離線殼維持原版，兩種連結設定只由本機測試伺服器提供。
    await send('Network.setBypassServiceWorker', { bypass: true });
    await evaluate('window.beforeShortcutReload = true');
    await send('Page.reload', { ignoreCache: true });
    await waitFor("!window.beforeShortcutReload && document.querySelector('#start-form')");
    await openSetting('shortcut');
    await evaluate("document.querySelector('[name=shortcutEnabled]').scrollIntoView({block:'center',behavior:'instant'})");
  };
  const shortcutShareUrl = `${origin}/icons/icon.svg?fixture=shortcut&step=add`;
  await check('捷徑分享連結留空時保留休息設定並隱藏加入按鈕', async () => {
    await openShortcutSettings('');
    assert.doesNotMatch(await evaluate("document.querySelector('#profile-form').innerText"), /加入「健身休息」捷徑/);
    assert.ok(await evaluate("document.querySelector('[name=shortcutEnabled]').labels[0].textContent.includes('確認一組後同時開 iPhone 計時器')"));
    assert.ok(await evaluate("document.querySelector('[name=shortcutName]').value"));
    await screenshot('mobile-shortcut-share-empty.png');
  });
  await check('加入捷徑在開關上方並開新分頁，保留開關、未儲存名稱與本機資料', async () => {
    const url = shortcutShareUrl;
    await openShortcutSettings(url);
    const link = `#profile-form a[href="${url}"]`;
    assert.deepEqual(await evaluate(`(() => {
      const link = document.querySelector('${link}');
      const heading = document.querySelector('#page-title');
      const toggle = document.querySelector('[name=shortcutEnabled]');
      const bounds = link.getBoundingClientRect();
      return [link.textContent.trim(), link.href, link.target, link.relList.contains('noopener'),
        bounds.height > 0 && bounds.top >= heading.getBoundingClientRect().bottom && bounds.bottom <= toggle.labels[0].getBoundingClientRect().top];
    })()`), ['加入「健身休息」捷徑', url, '_blank', true, true]);
    await screenshot('mobile-shortcut-share-configured.png');
    const before = await readBundle();
    const draftName = '自訂休息秒數';
    await fill('[name=shortcutName]', draftName);
    assert.equal(await evaluate("document.querySelector('[name=shortcutEnabled]').checked"), false);
    await send('Runtime.evaluate', { expression: `document.querySelector('${link}').click()`, userGesture: true });
    const findTab = async () => (await send('Target.getTargets', {}, null)).targetInfos.find(tab => tab.type === 'page' && tab.url === url);
    await waitFor(findTab);
    await send('Target.closeTarget', { targetId: (await findTab()).targetId }, null);
    assert.equal(await evaluate("document.querySelector('[name=shortcutEnabled]').checked"), false);
    assert.equal(await evaluate("document.querySelector('[name=shortcutName]').value"), draftName);
    assert.deepEqual(await readBundle(), before);
  });
  await checkSettingsLanguages({ check, evaluate, waitFor, click, send, openSetting, readBundle, screenshot });
  await checkShortcutSettings({ check, evaluate, waitFor, click, fill, saved, readBundle, screenshot, openShortcutSettings, shortcutShareUrl });
  shortcutShareFixture = null;
  await send('Network.setBypassServiceWorker', { bypass: false });
  await send('Page.reload');
  await waitFor("document.querySelector('#start-form')");
  const attentionColors = async selector => {
    const colors = await evaluate(`(() => {
      const card = document.querySelector(${JSON.stringify(selector)});
      const style = getComputedStyle(card), ordinary = getComputedStyle(document.querySelector('.card:not(.cloud-attention)'));
      return { attention: card.classList.contains('cloud-attention'), background: style.backgroundColor,
        border: style.borderTopColor, borderWidth: parseFloat(style.borderTopWidth), text: style.color,
        ordinaryBackground: ordinary.backgroundColor, ordinaryBorder: ordinary.borderTopColor,
        buttons: Array.from(card.querySelectorAll('button:not(:disabled)'), button => {
          const buttonStyle = getComputedStyle(button);
          return { text: buttonStyle.color, background: buttonStyle.backgroundColor };
        }) };
    })()`);
    assert.equal(colors.attention, true);
    assert.notEqual(colors.background, colors.ordinaryBackground, '選擇卡片與一般卡片底色不同');
    assert.notEqual(colors.border, colors.ordinaryBorder, '選擇卡片邊框與一般卡片不同');
    assert.ok(colors.borderWidth >= 1);
    const luminance = color => {
      const rgb = color.match(/[\d.]+/g).slice(0, 3).map(value => {
        const channel = Number(value) / 255;
        return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
      });
      return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
    };
    const contrast = (first, second) => (Math.max(luminance(first), luminance(second)) + .05) / (Math.min(luminance(first), luminance(second)) + .05);
    assert.ok(contrast(colors.text, colors.background) >= 4.5, '提醒卡文字對比至少 4.5:1');
    assert.ok(contrast(colors.border, colors.background) >= 2, '提醒卡邊框清楚');
    for (const button of colors.buttons) assert.ok(contrast(button.text, button.background) >= 4.5, '選擇按鈕文字清楚');
    return colors;
  };
  await check('Google 回程在離線時從快取開啟首頁，缺少 verifier 不會變更本機資料', async () => {
    const original = await readBundle();
    await waitFor("navigator.serviceWorker.controller?.state === 'activated'");
    await send('Network.clearBrowserCache');
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    try {
      await send('Page.navigate', { url: origin + '/?code=offline-callback' });
      await waitFor("document.querySelector('#cloud-panel .cloud-error')?.textContent === 'Google 登入沒有完成，請再試一次。'");
      assert.equal(await evaluate('location.search'), '');
      assert.equal(await evaluate('performance.getEntriesByType("navigation")[0].workerStart > 0'), true);
      assert.equal(await evaluate('navigator.onLine'), false);
      await evaluate('window.offlineGooglePage = true');
      await click(googleButton);
      await waitFor("document.querySelector('#cloud-panel .cloud-error')?.textContent === '目前離線，資料仍保留在這台裝置。'");
      assert.equal(await evaluate('window.offlineGooglePage && location.href'), origin + '/');
      assert.equal(cloudFixture.calls.some(call => call.pathname === '/auth/v1/authorize'), false);
      assert.deepEqual(await readBundle(), original);
    } finally {
      await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    }
  });
  await check('Google 按鈕使用 PKCE 回程，取消或交換失敗可重試，首次登入上傳本機訓練', async () => {
    const errorMessage = "document.querySelector('#cloud-panel .cloud-error')?.textContent === 'Google 登入沒有完成，請再試一次。'";
    const verifierKey = 'training-notebook-google-pkce-v1';
    const original = await readBundle();
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#cloud-panel button'), button => button.textContent)"), ['用 Google 登入', '寄送驗證碼', '匯出本機登入診斷']);
    assert.equal(await evaluate("document.querySelector('#cloud-email-form input').type"), 'email');
    for (const account of [null, 'a']) {
      if (account) cloudFixture.failNext('/auth/v1/token', 400);
      const exchanges = cloudFixture.calls.filter(call => call.method === 'POST' && call.pathname === '/auth/v1/token').length;
      await beginGoogle(account);
      await waitFor(errorMessage);
      assert.equal(cloudFixture.calls.filter(call => call.method === 'POST' && call.pathname === '/auth/v1/token').length, exchanges + Number(!!account));
      assert.equal(await evaluate('location.search + location.hash'), '');
      assert.equal(await evaluate("localStorage.getItem(" + JSON.stringify(verifierKey) + ")"), null);
      assert.equal(await evaluate("document.querySelector('[data-action=cloud-google]').disabled"), false);
      assert.deepEqual(await readBundle(), original);
    }
    const before = original.state.sessions.length;
    await click('[data-tab=training]');
    await fill('#start-form [name=day]', '1');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await click('[data-action=confirm-row]'); await saved();
    assert.equal((await readState()).sessions.length, before + 1);
    await finishCountedSession(); await cloudProfile();
    await evaluate("history.replaceState(null, '', '?tab=settings#cloud')");
    await login('a'); await synced();
    assert.equal(await evaluate('location.search + location.hash'), '');
    assert.equal(await evaluate("localStorage.getItem(" + JSON.stringify(verifierKey) + ")"), null);
    assert.equal(await evaluate("document.querySelector('#cloud-panel .cloud-error')"), null);
    assert.equal(cloudFixture.uploads.length, 1);
    assert.equal(cloudFixture.rows.get(cloudFixture.accounts.a.id).session_count, before + 1);
    const bundle = await readBundle();
    assert.equal(bundle.sync.editSeq, bundle.sync.syncedSeq);
    assert.equal(cloudFixture.calls.some(call => ['/auth/v1/otp', '/auth/v1/verify'].includes(call.pathname)), false);
    await screenshot('desktop-cloud-synced.png');
  });
  await check('階段二假 API：寄碼、登入與同步進度及寄出回饋只在雲端同步子頁', async () => {
    await click('[data-action=cloud-logout]');
    await waitFor("document.querySelector('#cloud-email-form') !== null");
    assert.doesNotMatch(await evaluate("document.querySelector('#cloud-panel').textContent"), /待同步/, '未登入不寫待同步');
    assert.equal(await evaluate("document.querySelector('.login-help').open"), false);
    const otp = holdNextCloudRequest('/auth/v1/otp');
    await fill('#cloud-email-form [name=email]', 'a@example.test');
    await evaluate("document.querySelector('#cloud-email-form').requestSubmit()");
    await waitFor(() => otp.received);
    assert.equal(await evaluate("document.querySelector('#cloud-email-form button').textContent"), '寄送中…');
    assert.equal(await evaluate("document.querySelector('#cloud-email-form button').disabled"), true);
    assert.equal(await evaluate("document.querySelector('[data-action=cloud-google]').disabled"), true);
    await evaluate("document.querySelector('#cloud-email-form [name=email]').focus()");
    await send('Input.insertText', { text: 'changed@example.test' });
    assert.equal(await evaluate("document.querySelector('#cloud-email-form [name=email]').value"), 'a@example.test', '寄送在途不能更改收件人');
    assert.equal(await evaluate("document.querySelector('#cloud-auth-message')"), null, '尚未寄出不顯示成功');
    const noProgressOutsideProfile = async () => {
      assert.equal(await evaluate("document.querySelector('#cloud-panel')"), null);
      assert.doesNotMatch(await evaluate('document.body.innerText'), /寄送中…|登入中…|同步中…|驗證碼已寄到/);
      assert.equal(await evaluate("document.querySelector('#sync-alert').hidden"), true);
    };
    await click('[data-tab=training]'); await noProgressOutsideProfile();
    otp.release();
    await cloudProfile();
    await waitFor("document.querySelector('#cloud-auth-message')?.textContent === '驗證碼已寄到 a@example.test'");
    assert.equal(await evaluate("document.querySelector('#cloud-email-form button').textContent"), '重新寄送驗證碼');
    await click('[data-action=cloud-change-email]');
    assert.equal(await evaluate("document.querySelector('#cloud-auth-message')"), null, '更換 Email 清除已寄出訊息');
    await evaluate("document.querySelector('#cloud-email-form').requestSubmit()");
    await waitFor("document.querySelector('#cloud-code-form') !== null && !document.querySelector('#cloud-code-form button').disabled");
    await fill('#cloud-code-form [name=code]', '000000');
    await evaluate("document.querySelector('#cloud-code-form').requestSubmit()");
    await waitFor("document.querySelector('#cloud-panel .cloud-error')?.textContent.includes('驗證碼錯誤')");
    assert.equal(await evaluate("document.querySelector('#cloud-code-form button').textContent"), '登入');
    assert.equal(await evaluate("document.querySelector('#cloud-code-form button').disabled"), false, '登入失敗後可重試');
    const verify = holdNextCloudRequest('/auth/v1/verify');
    const firstSync = holdNextCloudRequest('/rest/v1/training_documents', 'GET');
    await fill('#cloud-code-form [name=code]', '123456');
    await evaluate("document.querySelector('#cloud-code-form').requestSubmit()");
    await waitFor(() => verify.received);
    assert.equal(await evaluate("document.querySelector('#cloud-code-form button').textContent"), '登入中…');
    assert.equal(await evaluate("document.querySelector('#cloud-code-form button').disabled"), true);
    await click('[data-tab=plan]'); await noProgressOutsideProfile();
    await cloudProfile();
    verify.release();
    await waitFor(() => firstSync.received);
    assert.equal(await evaluate("document.querySelector('#cloud-status').textContent"), '已登入，同步中…');
    assert.equal(await evaluate("document.querySelector('[data-action=cloud-sync]').textContent"), '同步中…');
    assert.equal(await evaluate("document.querySelector('[data-action=cloud-sync]').disabled"), true);
    await click('[data-tab=history]'); await noProgressOutsideProfile();
    await cloudProfile();
    firstSync.release(); await synced();
    assert.equal(await evaluate("document.querySelector('[data-action=cloud-sync]').textContent"), '立即同步');
    const row = cloudFixture.rows.get(cloudFixture.accounts.a.id);
    assert.equal((await readBundle()).sync.accountId, row.user_id);
    // P302：雲端上的組快照可能省略，以讀取時補回的內容比對。
    assert.deepEqual((await readState()).sessions, parseBackup(JSON.stringify(row.data)).sessions);
  });
  await check('Google 重新登入與首次同步顯示進度，失敗後保留本機並可重試', async () => {
    await click('[data-action=cloud-logout]');
    await waitFor("document.querySelector('[data-action=cloud-google]')");
    const priorAccount = (await readBundle()).sync.accountId;
    const remote = structuredClone(cloudFixture.rows.get(priorAccount).data);
    remote.profile.background = '原 Email 帳號的另一台裝置';
    const remoteRow = cloudFixture.seed('a', remote);
    const uploads = cloudFixture.uploads.length;
    const exchange = holdNextCloudRequest('/auth/v1/token');
    const firstSync = holdNextCloudRequest('/rest/v1/training_documents', 'GET');
    await beginGoogle('a');
    await waitFor(() => exchange.received);
    assert.equal(await evaluate("document.querySelector('[data-action=cloud-google]').disabled"), true);
    assert.equal(await evaluate("document.querySelector('[data-action=cloud-google]').textContent"), '登入中…');
    await evaluate(`(async () => {
      const { prepareForUpdate } = await import('./src/app.mjs');
      window.oauthUpdateReady = false;
      void prepareForUpdate().then(ready => { window.oauthUpdateReady = ready; });
      await new Promise(resolve => setTimeout(resolve, 0));
    })()`);
    assert.equal(await evaluate('window.oauthUpdateReady'), false, '換碼在途不能先重載 App');
    exchange.release();
    await waitFor('window.oauthUpdateReady === true');
    await waitFor(() => firstSync.received);
    assert.equal(await evaluate("document.querySelector('#cloud-status').textContent"), '已登入，同步中…');
    assert.equal(await evaluate("document.querySelector('[data-action=cloud-sync]').disabled"), true);
    const checkOutsideCloud = async () => {
      await click('[data-tab=history]');
      assert.equal(await evaluate("document.querySelector('#cloud-panel')"), null);
      assert.doesNotMatch(await evaluate('document.body.innerText'), /登入中…|同步中…/);
      assert.equal(await evaluate("document.querySelector('#sync-alert').hidden"), true);
      await cloudProfile();
    };
    await checkOutsideCloud();
    firstSync.release(); await synced();
    const restored = await readBundle();
    assert.equal(restored.sync.accountId, priorAccount);
    assert.equal(restored.sync.baseRevision, remoteRow.revision);
    assert.equal(restored.state.profile.background, remote.profile.background);
    assert.deepEqual(restored.state.sessions, parseBackup(JSON.stringify(remote)).sessions);
    assert.equal(cloudFixture.uploads.length, uploads, '接回原帳號時不能覆寫雲端');
    await click('[data-action=cloud-history]');
    await waitFor("document.querySelector('#cloud-history [data-action=cloud-restore]')");
    const manualSync = holdNextCloudRequest('/rest/v1/training_documents', 'GET');
    await click('[data-action=cloud-sync]');
    await waitFor(() => manualSync.received);
    assert.equal(await evaluate("document.querySelector('[data-action=cloud-sync]').textContent"), '同步中…');
    assert.equal(await evaluate("document.querySelector('[data-action=cloud-sync]').disabled"), true);
    await checkOutsideCloud();
    manualSync.release(); await synced();
    // 換發超過一分鐘的憑證被拒，更新憑證也被拒絕，才會登出。
    await evaluate('(()=>{const now=Date.now;Date.now=()=>now()+120000})()');
    cloudFixture.failNext('/rest/v1/training_documents', 401); cloudFixture.failNext('/auth/v1/token', 400);
    await click('[data-action=cloud-sync]');
    await waitFor("document.querySelector('#cloud-status').textContent === '需重新登入'");
    const retrySync = holdNextCloudRequest('/rest/v1/training_documents', 'GET');
    await beginGoogle('a');
    await waitFor(() => retrySync.received);
    assert.equal(await evaluate("document.querySelector('#cloud-status').textContent"), '已登入，同步中…');
    cloudFixture.failNext('/rest/v1/training_documents', 503);
    retrySync.release();
    await waitFor("document.querySelector('#cloud-status').textContent === '失敗'"); await cloudIdle();
    assert.ok(await evaluate("document.querySelector('#cloud-panel .cloud-error')?.textContent"));
    await click('[data-action=cloud-sync]'); await synced();
  });
  await check('設定保存失敗後丟棄草稿，可直接同步已存資料並匯入備份', async () => {
    const original = await readState();
    await openSetting('ai');
    await openDetails('#report-profile');
    await fill('[name=background]', '不應存入的設定');
    await abortNextDocumentWrite(evaluate);
    await click('#profile-form [type=submit]');
    await waitFor("document.querySelector('#save-status').textContent === '保存失敗'");
    await click('#settings-back');
    await cloudProfile();
    const read = holdNextCloudRequest('/rest/v1/training_documents', 'GET');
    await click('[data-action=cloud-sync]'); await waitFor(() => read.received);
    read.release(); await synced();
    assert.deepEqual(await readState(), original);

    await openSetting('backups');
    await evaluate(`(() => {
      const file = new File([${JSON.stringify(JSON.stringify(original))}], 'saved.json', { type: 'application/json' });
      const transfer = new DataTransfer(); transfer.items.add(file);
      const form = document.querySelector('#import-form');
      form.elements.backup.files = transfer.files; form.requestSubmit();
    })()`);
    await waitFor("document.querySelector('#notice').textContent.includes('匯入完成')");
    assert.deepEqual((await readState()).profile, original.profile);
    await cloudProfile(); await click('[data-action=cloud-sync]'); await synced();
  });
  await check('階段二假 API：三秒內連續存檔只上傳最後內容，狀態不打斷設定輸入', async () => {
    const count = cloudFixture.uploads.length;
    for (const text of ['同步測試一', '同步測試二', '同步測試三']) await saveBackground(text);
    await waitFor("document.querySelector('#cloud-status').textContent === '待同步'");
    await synced();
    assert.equal(cloudFixture.uploads.length, count + 1);
    assert.equal(cloudFixture.uploads.at(-1).data.profile.background, '同步測試三');
    await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
    assert.equal(await evaluate('scroller.scrollWidth <= innerWidth'), true);
    await screenshot('mobile-cloud-synced.png');
  });
  await check('P61／S3：目前頁首衝突、捲動與建議、深淺提醒色、儲存按鈕兩秒回饋', async () => {
    const savedFeedback = async (selector, restoredLabel) => {
      await waitFor(`document.querySelector(${JSON.stringify(selector)})?.textContent === '已儲存 ✓'`);
      const start = Date.now();
      await evaluate('new Promise(resolve => setTimeout(resolve, 1000))');
      assert.equal(await evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent`), '已儲存 ✓', '回饋至少持續一秒');
      await waitFor(`document.querySelector(${JSON.stringify(selector)})?.textContent === ${JSON.stringify(restoredLabel)}`);
      assert.ok(Date.now() - start >= 1700 && Date.now() - start < 4000, '約兩秒後恢復原按鈕文字');
    };
    await click('[data-tab=plan]');
    const originalWeight = await evaluate("document.querySelector('[data-plan-field=weight]').value");
    await click('[data-action=save-plan]'); await saved();
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), true);
    assert.equal(await evaluate("document.querySelector('#notice').textContent"), '已儲存');
    await savedFeedback('[data-action=save-plan]', '✓ 儲存課表');
    assert.equal(await evaluate("document.querySelector('[data-action=save-plan] [aria-hidden=true]').textContent.trim()"), '✓');
    await fill('[data-plan-field=weight]', '-1');
    assert.equal(await evaluate("document.querySelector('.unsaved-note').innerText"), '有未儲存的修改', '無效輸入也不能顯示已儲存');
    await fill('[data-plan-field=weight]', '123');
    assert.equal(await evaluate("document.querySelector('.unsaved-note').innerText"), '有未儲存的修改');
    await fill('[data-plan-field=weight]', originalWeight);
    await cloudProfile();
    await saveBackground('S3 儲存回饋', false);
    await savedFeedback('#profile-form button[type=submit]', '儲存個人資料');
    await cloudProfile();
    await synced();

    const remote = await readState();
    const counted = remote.sessions.filter(session => session.counted);
    assert.ok(counted.length > 0, '既有流程已建立可比較訓練');
    const fewer = structuredClone(remote);
    fewer.sessions = fewer.sessions.filter(session => session.id !== counted.at(-1).id);
    const last = fewer.sessions.at(-1);
    fewer.progress = { ...fewer.progress, lastSessionId: last?.id ?? null, lastDay: last?.day ?? null };
    cloudFixture.seed('a', fewer);
    await saveBackground('P61 保留這台修改');
    const unchanged = await readBundle();
    const uploadsBefore = cloudFixture.uploads.length;
    const read = holdNextCloudRequest('/rest/v1/training_documents', 'GET');
    await click('[data-action=cloud-sync]'); await waitFor(() => read.received);
    await click('[data-tab=plan]');
    const originalSets = await evaluate("Array.from(document.querySelectorAll('[data-action=remove-set]'), b => b.dataset.id)");
    // 精簡課表的四列可在一屏放完，加長這份未存草稿以實測從頁尾捲回衝突卡。
    for (let set = 0; set < 15; set++) await click('[data-action=add-set]');
    await fill('[data-plan-field=weight]', '123');
    await evaluate("window.p61DraftInput = document.querySelector('[data-plan-field=weight]'); scroller.scrollTo(0, scroller.scrollHeight)");
    assert.ok(await evaluate('scroller.scrollTop > 100'), '由目前頁面下方觸發');
    read.release();
    const conflictReady = () => waitFor("document.querySelector('#cloud-conflict') && !document.querySelector('[data-action=cloud-local]').disabled");
    const conflictVisible = () => waitFor("(() => { const card=document.querySelector('#cloud-conflict'); if(!card) return false; const box=card.getBoundingClientRect(); return box.top >= -1 && box.top < 80 && box.bottom < innerHeight - 60; })()");
    await conflictReady(); await conflictVisible();
    assert.equal(await evaluate("document.querySelector('#main').firstElementChild.id"), 'cloud-conflict');
    assert.equal(await evaluate("document.querySelector('#cloud-conflict > h2, #cloud-conflict > h3').textContent"), '兩台資料不同，請選一份');
    assert.equal(await evaluate("document.querySelector('[data-tab=plan]').classList.contains('active')"), true);
    assert.equal(await evaluate("window.p61DraftInput === document.querySelector('[data-plan-field=weight]') && window.p61DraftInput.value === '123'"), true, '衝突只更新卡片，不重畫課表輸入');
    const recommendations = () => evaluate("Array.from(document.querySelectorAll('#cloud-conflict .cloud-comparison > div'), side => side.querySelector('.cloud-recommendation')?.textContent || '')");
    assert.deepEqual(await recommendations(), ['建議', '']);
    await evaluate('scroller.scrollTo(0, scroller.scrollHeight)');
    await click('#sync-alert'); await conflictVisible();
    assert.equal(await evaluate("document.querySelector('[data-tab=plan]').classList.contains('active')"), true, '頁首提示留在目前頁面');
    assert.equal(await evaluate("window.p61DraftInput === document.querySelector('[data-plan-field=weight]')"), true);
    const backgrounds = [];
    for (const scheme of ['light', 'dark']) {
      await evaluate(`document.documentElement.dataset.theme = '${scheme}'`);
      await evaluate('new Promise(resolve => setTimeout(resolve, 180))'); // 等既有按鈕背景轉場完成再檢查與截圖。
      backgrounds.push((await attentionColors('#cloud-conflict')).background);
      await screenshot(`mobile-cloud-conflict-${scheme}.png`);
    }
    assert.notEqual(backgrounds[0], backgrounds[1], '深色模式有獨立提醒色');
    await evaluate("document.documentElement.dataset.theme = 'light'");
    assert.deepEqual(await readBundle(), unchanged, '只顯示建議不改本機資料與同步序號');
    assert.equal(cloudFixture.uploads.length, uploadsBefore, '建議不自動上傳');
    await click('[data-action=cloud-cancel]');
    await waitFor("document.querySelector('#cloud-conflict') === null");
    assert.deepEqual(await readBundle(), unchanged, '取消保留本機資料與待同步狀態');

    for (const more of [false, true]) {
      const next = structuredClone(remote);
      if (more) next.sessions.push({ ...structuredClone(counted[0]), id:'p61-remote-extra-session' });
      cloudFixture.seed('a', next);
      await evaluate("window.dispatchEvent(new Event('online'))"); await conflictReady(); await conflictVisible();
      assert.deepEqual(await recommendations(), more ? ['', '建議'] : ['', ''], more ? '雲端較多才標建議' : '筆數相同不標建議');
      assert.deepEqual(await readBundle(), unchanged);
      assert.equal(await evaluate("document.querySelector('[data-plan-field=weight]').value"), '123');
      if (!more) { await click('[data-action=cloud-cancel]'); await waitFor("document.querySelector('#cloud-conflict') === null"); }
    }
    await fill('[data-plan-field=weight]', originalWeight);
    const draftSets = await evaluate("Array.from(document.querySelectorAll('[data-action=remove-set]'), b => b.dataset.id)");
    for (const id of draftSets.filter(id => !originalSets.includes(id))) await click(`[data-action=remove-set][data-id="${id}"]`);
    await click('[data-tab=profile]');
    await waitFor("document.querySelector('#settings-cloud-status.cloud-error')?.textContent === '需要處理'");
    await openSetting('cloud');
    assert.equal(await evaluate("document.querySelectorAll('#cloud-conflict').length"), 1);
    await click('[data-action=cloud-local]');
    await cloudProfile(); await synced();
    assert.deepEqual((await readState()).sessions, unchanged.state.sessions, '仍可手動採用筆數較少的這台');
    assert.equal(await evaluate("document.querySelector('#cloud-conflict')"), null);
  });
  await check('階段二假 API：衝突修訂變更不取代、選雲端保留兩種副本、歷史還原成新修訂', async () => {
    const remote = await readState(); remote.profile.background = '另一台 r3';
    cloudFixture.seed('a', remote);
    await saveBackground('這台未同步的修改');
    await click('[data-action=cloud-sync]');
    await waitFor("document.querySelector('#cloud-conflict') !== null"); await cloudIdle();
    assert.equal(await evaluate("document.querySelector('#sync-alert').hidden"), false);
    await evaluate("document.querySelector('#cloud-conflict').scrollIntoView({block:'center'})");
    await screenshot('mobile-cloud-conflict.png');
    remote.profile.background = '另一台 r4'; cloudFixture.seed('a', remote);
    await click('[data-action=cloud-remote]'); await cloudIdle();
    assert.equal((await readState()).profile.background, '這台未同步的修改');
    assert.equal(await evaluate("document.querySelector('#cloud-conflict') !== null"), true);
    await click('[data-action=cloud-remote]'); await synced();
    assert.equal((await readState()).profile.background, '另一台 r4');
    const copy = cloudFixture.history.find(row => row.kind === 'conflict');
    assert.equal(copy.data.profile.background, '這台未同步的修改');
    const recovery = await evaluate("(async()=>{const s=await (await import('./src/storage.mjs')).openStore();const b=await s.listBackups();s.close();return b;})()");
    assert.ok(recovery.some(row => row.state.profile.background === copy.data.profile.background));
    await click('[data-action=cloud-history]');
    await waitFor("document.querySelector('#cloud-history') !== null");
    assert.doesNotMatch(await evaluate("document.querySelector('#cloud-history').textContent"), /Invalid Date/);
    await screenshot('mobile-cloud-history.png');
    const revision = cloudFixture.rows.get(cloudFixture.accounts.a.id).revision;
    await click(`[data-action=cloud-restore][data-id="${copy.id}"]`); await synced();
    assert.equal((await readState()).profile.background, copy.data.profile.background);
    assert.equal(cloudFixture.rows.get(cloudFixture.accounts.a.id).revision, revision + 1);
  });
  await check('階段二假 API：失敗仍存本機、下次立即同步成功', async () => {
    cloudFixture.failNext('/rest/v1/rpc/upload_training', 503);
    await saveBackground('失敗時也保留');
    await click('[data-action=cloud-sync]');
    await waitFor("document.querySelector('#cloud-status').textContent === '失敗'"); await cloudIdle();
    assert.equal((await readState()).profile.background, '失敗時也保留');
    assert.equal(await evaluate("document.querySelector('#sync-alert').hidden"), false);
    await saveBackground('失敗之後仍可繼續修改');
    await click('[data-action=cloud-sync]'); await synced();
    assert.equal(cloudFixture.rows.get(cloudFixture.accounts.a.id).data.profile.background, '失敗之後仍可繼續修改');
  });
  await check('階段二假 API：待同步不能改帳號、取消保留甲資料、回甲同步後乙從空白開始', async () => {
    await saveBackground('甲還沒有上傳');
    await click('[data-action=cloud-logout]');
    await waitFor("document.querySelector('[data-action=cloud-google]')");
    await login('b');
    await waitFor("document.querySelector('#cloud-account-choice') !== null");
    for (const scheme of ['light', 'dark']) {
      await evaluate(`document.documentElement.dataset.theme = '${scheme}'`);
      await evaluate('new Promise(resolve => setTimeout(resolve, 180))');
      await attentionColors('#cloud-account-choice');
      await evaluate("document.querySelector('#cloud-account-choice').scrollIntoView({block:'center'})");
      await screenshot(`mobile-cloud-account-${scheme}.png`);
    }
    await evaluate("document.documentElement.dataset.theme = 'light'");
    assert.equal(await evaluate("document.querySelector('[data-action=cloud-account-accept]') !== null"), false);
    assert.equal(cloudFixture.rows.has(cloudFixture.accounts.b.id), false);
    assert.equal(cloudFixture.history.some(row => row.user_id === cloudFixture.accounts.b.id), false);
    assert.equal((await readState()).profile.background, '甲還沒有上傳');
    await click('[data-action=cloud-account-cancel]');
    await waitFor("document.querySelector('[data-action=cloud-google]')");
    await login('a'); await synced();
    const ownerA = structuredClone(cloudFixture.rows.get(cloudFixture.accounts.a.id));
    await click('[data-action=cloud-logout]');
    await waitFor("document.querySelector('[data-action=cloud-google]')");
    await login('b');
    await waitFor("document.querySelector('[data-action=cloud-account-accept]') !== null");
    await click('[data-action=cloud-account-accept]'); await cloudIdle();
    const bundle = await readBundle();
    assert.equal(bundle.sync.accountId, cloudFixture.accounts.b.id);
    assert.equal(bundle.sync.editSeq, 0);
    assert.equal(bundle.state.sessions.length, 0);
    assert.equal(cloudFixture.rows.has(cloudFixture.accounts.b.id), false);
    assert.deepEqual(cloudFixture.rows.get(cloudFixture.accounts.a.id), ownerA);
    assert.equal(cloudFixture.history.some(row => row.user_id === cloudFixture.accounts.b.id), false);
  });
  await checkEquipmentSync({check, evaluate, waitFor, openSetting, click, synced, cloudFixture, readState}, equipmentBackup);
  await check('階段二假 API：登入過期仍保留本機，Supabase 回應不進離線快取', async () => {
    // 換發超過一分鐘的憑證被拒，更新憑證也被拒絕，才會登出。
    await evaluate('(()=>{const now=Date.now;Date.now=()=>now()+120000})()');
    cloudFixture.failNext('/rest/v1/training_documents', 401); cloudFixture.failNext('/auth/v1/token', 400);
    await click('[data-action=cloud-sync]');
    await waitFor("document.querySelector('#cloud-status').textContent === '需重新登入'");
    assert.equal(await evaluate("document.querySelector('[data-action=cloud-google]') !== null"), true);
    await saveBackground('登入過期仍可存');
    assert.equal((await readState()).profile.background, '登入過期仍可存');
    assert.equal(await evaluate("(async()=>{for(const name of await caches.keys()){const c=await caches.open(name);if((await c.keys()).some(r=>new URL(r.url).origin !== location.origin))return false;}return true;})()"), true);
    await screenshot('mobile-cloud-expired.png');
  });
  await checkRestPush({ check, fresh, evaluate, waitFor, send, click, fill, saved, openSetting, login, synced,
    screenshot, readState, cloudFixture, origin, getRegistrationId: () => workerRegistrationId });
  }
  assert.deepEqual(errors, [], '瀏覽器執行錯誤');
  assert.deepEqual(workerErrors, [], 'Service Worker 執行錯誤');
  await writeFile(path.join(output, 'results.json'), JSON.stringify({ origin, results, errors, workerErrors }, null, 2));
  console.log(`證據：${output}`);
  await send('Browser.close', {}, null);
} finally {
  socket?.close();
  browser.kill();
  await new Promise(resolve => server.close(resolve));
}
