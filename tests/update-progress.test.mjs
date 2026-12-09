import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgress } from '../src/progress.mjs';
import { createUpdates } from '../src/update.mjs';

const turn = () => new Promise(resolve => setImmediate(resolve));
function delayed() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}
function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const frames = [], panels = [], checks = [], messages = [];
  const progress = createProgress(frame => frames.push(frame));
  const ready = delayed(), compare = delayed();
  const registration = Object.assign(new EventTarget(), { waiting: null, installing: null, update: t.mock.fn(() => compare.promise) });
  const workers = Object.assign(new EventTarget(), { controller: {} });
  const worker = Object.assign(new EventTarget(), { state: 'installing', postMessage: message => messages.push(message) });
  const reload = t.mock.fn();
  const updates = createUpdates({ registration, workers, prepare: () => ready.promise, openProgress: () => progress.open('update'),
    checking: value => checks.push(value), display: (...args) => panels.push(args), reload, online: () => true });
  function found() { registration.installing = worker; registration.dispatchEvent(new Event('updatefound')); }
  function installed() {
    registration.installing = null; registration.waiting = worker; worker.state = 'installed';
    worker.dispatchEvent(new Event('statechange'));
  }
  function claim(other = worker) { workers.controller = other; workers.dispatchEvent(new Event('controllerchange')); }
  return { frames, panels, checks, messages, progress, registration, workers, worker, ready, compare, reload, updates, found, installed, claim };
}

test('手動比對防重入、安裝與接管只接受同一個 worker，各完成點依序呈現', async t => {
  const a = setup(t);
  const done = a.updates.check(); await a.updates.check();
  assert.equal(a.registration.update.mock.callCount(), 1);
  assert.deepEqual(a.checks, [true]); assert.deepEqual(a.frames, []);
  a.found(); await turn(); assert.equal(a.frames.at(-1).value, 10);
  a.installed(); await turn(); assert.equal(a.frames.at(-1).value, 85);
  assert.deepEqual(a.messages, []); a.ready.resolve(true); await turn();
  assert.equal(a.frames.at(-1).value, 95); assert.deepEqual(a.messages, [{type:'APPLY_UPDATE'}]);
  a.claim(); a.claim(); await turn(); assert.equal(a.frames.at(-1).value, 100);
  t.mock.timers.tick(400); await done; assert.equal(a.reload.mock.callCount(), 1);
  assert.deepEqual(a.checks, [true,false]); assert.equal(a.frames.at(-1), null);
});

test('無新版、比對失敗及失去連線可再按，已 waiting 的草稿受阻保留頁首入口', async t => {
  const a = setup(t);
  const noUpdate = a.updates.check(); a.compare.resolve(); await noUpdate;
  assert.deepEqual(a.panels.at(-1), ['目前已是最新版本。', false]); assert.deepEqual(a.frames, []);
  a.registration.update = () => Promise.reject(new Error('offline')); await a.updates.check();
  assert.match(a.panels.at(-1)[0], /暫時無法/);
  a.installed(); const blocked = a.updates.check(); a.ready.resolve(false); await blocked;
  assert.deepEqual(a.panels.at(-1), [null,true]); assert.deepEqual(a.frames, []); assert.deepEqual(a.messages, []);
  a.registration.waiting = null; a.found(); const lost = a.updates.check(); await turn();
  a.updates.offline(); await lost; assert.equal(a.frames.at(-1), null); assert.equal(a.reload.mock.callCount(), 0);
});

for (const [stage, limit] of [['compare',15000], ['install',120000], ['takeover',15000]]) {
  test(`更新 ${stage} 在 ${limit} ms 解鎖，遲到事件不能重載`, async t => {
    const a = setup(t);
    if (stage === 'install') a.found();
    if (stage === 'takeover') a.installed();
    const done = a.updates.check(); a.ready.resolve(true); await turn();
    t.mock.timers.tick(limit - 1); assert.deepEqual(a.checks,[true]);
    t.mock.timers.tick(1); await done;
    assert.deepEqual(a.checks,[true,false]); assert.match(a.panels.at(-1)[0], /暫時無法/);
    assert.ok(!a.frames.at(-1)); a.found(); a.installed(); a.compare.resolve(); a.claim(); await turn();
    assert.equal(a.reload.mock.callCount(), 0); assert.deepEqual(a.panels.at(-1), [null,true]);
  });
}
test('首次安裝及背景檢查不開遮罩，背景已就緒只提供套用按鈕', async t => {
  const a = setup(t); a.workers.controller = null; a.found();
  await a.updates.check(); a.installed(); a.claim(); assert.deepEqual(a.frames, []); assert.deepEqual(a.messages, []);
  a.updates.background(); a.compare.resolve(); await turn();
  assert.deepEqual(a.panels.at(-1), [null,true]); assert.deepEqual(a.frames, []);
});
test('安裝 redundant、等待套用時被取代、其他 worker 接管，都不重載', async t => {
  const a = setup(t); a.found();
  const failed = a.updates.check(); await turn();
  a.worker.state = 'redundant'; a.worker.dispatchEvent(new Event('statechange')); await failed;
  assert.match(a.panels.at(-1)[0], /暫時無法/); assert.equal(a.frames.at(-1), null);
  a.installed(); const replaced = a.updates.check(); await turn();
  a.registration.waiting = {}; a.ready.resolve(true); await replaced;
  assert.deepEqual(a.messages, []); a.installed(); const foreign = a.updates.check(); await turn();
  a.claim({}); await foreign; assert.equal(a.reload.mock.callCount(),0);
});
test('首次登入優先顯示並停滿 400 ms，先前流程的關閉與遲到進度無效', async t => {
  const a = setup(t);
  const update = a.progress.open('update'); update.advance(10,85);
  const old = a.progress.open('login'), login = a.progress.open('login');
  old.advance(90); old.close(); login.advance(25,60); update.advance(85);
  assert.deepEqual(a.frames.at(-1), {kind:'login',value:25,next:60});
  let settled = false; const waiting = a.progress.waitForLogin().then(() => { settled = true; });
  login.advance(60,90); login.advance(90); const done = login.finish();
  t.mock.timers.tick(399); await turn(); assert.equal(settled,false); assert.equal(a.frames.at(-1).value,100);
  t.mock.timers.tick(1); await Promise.all([done,waiting]); assert.equal(a.frames.at(-1).kind,'update');
  update.close(); assert.equal(a.frames.at(-1),null);
});
