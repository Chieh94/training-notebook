import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPACT_ROWS_VERSION } from "../src/core.mjs";
import { currentProgram, reviseProgram, startSession, updateExercise, updateRow, saveSession, deleteSession, SCHEMA_VERSION } from '../src/core.mjs';
import { legacyEquipmentRevision, asFormat2Backup, asFormat3Backup, asFormat4Backup, asV6Backup, bodyweightPlan, legacyState, recordBodyweightSets } from './fixtures.mjs';
import { initialSync, matchesSync, parseBackup, exportJSON } from '../src/storage.mjs';
import { dumbbellWeightFields, nativeWeightFields } from '../src/plates.mjs';
import { createSyncController, decideSync, withSyncLock } from '../src/sync.mjs';
import { SyncRequestError } from '../src/supabase.mjs';
import { createProgress } from '../src/progress.mjs';

const clone = value => structuredClone(value);
const time = '2026-12-01T00:00:00.000Z';
const state = label => { const value = legacyState('2026-12-01'); value.profile.background = label; return value; };
const clean = value => parseBackup(exportJSON(value));
const row = (label, revision = 1, uploadId = `upload-${revision}`) => {
  const data = state(label);
  return { user_id: 'a', data, schema_version: data.schemaVersion, revision, upload_id: uploadId, updated_at: time, session_count: 0, device: 'test' };
};
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
function memoryStore(label = 'local', metadata = {}) {
  let value = { state: state(label), sync: { ...initialSync(state(label)), ...metadata } };
  const backups = [];
  return {
    backups, failBackup: false, beforeAtomic: null,
    loadBundle: async () => clone(value),
    async atomicSync(expected, change, guard = () => true) {
      if (this.beforeAtomic) await this.beforeAtomic(expected, change);
      if (!guard() || !matchesSync(value.sync, expected)) return null;
      const next = { state: change.state ? clean(change.state) : clone(value.state), sync: { ...value.sync, ...clone(change.sync) } };
      if (change.backup) { if (this.failBackup) throw new Error('disk full'); backups.push(clone(value.state)); }
      value = next; return clone(value);
    },
    async save(next) { value = { state: clean(next), sync: { ...value.sync, editSeq: value.sync.editSeq + 1, modifiedAt: time } }; return clone(value.state); },
    async importJSON(text) { backups.push(clone(value.state)); return this.save(parseBackup(text)); },
    setSync(patch) { Object.assign(value.sync, patch); },
  };
}
function fakeServer() {
  const documents = new Map(), histories = new Map();
  let nextId = 1;
  const calls = { upload: [], copy: [], read: 0, meta: 0 };
  const history = (id, document, kind) => {
    const values = histories.get(id) || [];
    values.push({ ...clone(document), id: String(nextId++), kind, created_at: time });
    const selected = values.filter(value => value.kind === kind);
    const keep = new Set(selected.slice(-20).map(value => value.id));
    histories.set(id, values.filter(value => value.kind !== kind || keep.has(value.id)));
  };
  const server = {
    documents, histories, calls, beforeRead: null, afterRead: null, beforeUpload: null, afterUpload: null, beforeCopy: null,
    client(user = 'a') {
      let session = user ? { user: { id: user, email: `${user}@example.test` } } : null, signedOut = false;
      const api = {
        signedOutByUser: () => signedOut,
        getSession: () => clone(session), clearSession: () => { session = null; },
        async requestOTP() {},
        async verifyOTP(email, token) { if (token !== '123456') throw new SyncRequestError('驗證碼錯誤或已過期'); session = { user: { id: email[0], email } }; signedOut = false; return clone(session); },
        async signOut({ byUser = true } = {}) { session = null; signedOut = byUser; },
        async readCloudMeta() {
          const id = session?.user.id; if (!id) throw new SyncRequestError('expired', 'AUTH_EXPIRED');
          calls.meta++; if (server.beforeRead) await server.beforeRead(id);
          const result = clone(documents.get(id) || null);
          if (server.afterRead) await server.afterRead(id, result);
          if (!result) return null;
          const { data, ...meta } = result;
          return meta;
        },
        async readCloud() {
          const id = session?.user.id; if (!id) throw new SyncRequestError('expired', 'AUTH_EXPIRED');
          calls.read++; if (server.beforeRead) await server.beforeRead(id);
          const result = clone(documents.get(id) || null);
          if (server.afterRead) await server.afterRead(id, result);
          return result;
        },
        async upload(base, data, uploadId) {
          const id = session.user.id;
          calls.upload.push({ id, base, data: clone(data), uploadId });
          if (server.beforeUpload) await server.beforeUpload(id);
          const previous = documents.get(id);
          if ((previous?.revision || 0) !== base) return { status: 'conflict', ...clone(previous) };
          if (previous) history(id, previous, 'normal');
          const next = { user_id: id, data: clone(data), schema_version: data.schemaVersion, revision: base + 1, upload_id: uploadId, updated_at: time, session_count: data.sessions.filter(s => s.counted).length };
          documents.set(id, next);
          if (server.afterUpload) await server.afterUpload(id, next);
          return { ...clone(next), status: 'ok' };
        },
        async saveConflict(base, data) {
          const id = session.user.id;
          calls.copy.push({ id, base, data: clone(data) });
          if (server.beforeCopy) await server.beforeCopy(id);
          const cloud = documents.get(id);
          if (cloud?.revision !== base) return { status: 'conflict', ...clone(cloud) };
          history(id, { ...clone(cloud), data: clone(data), schema_version: data.schemaVersion }, 'conflict');
          return { status: 'ok', ...clone(cloud) };
        },
        async listHistory() { return clone(histories.get(session.user.id) || []); },
        async getHistory(id) { return clone((histories.get(session.user.id) || []).find(value => value.id === String(id)) || null); },
      };
      return api;
    },
    publish(id, label, revision) {
      const previous = documents.get(id);
      if (previous) history(id, previous, 'normal');
      documents.set(id, { ...row(label, revision), user_id: id });
    },
  };
  return server;
}
function setup({ store = memoryStore('local', { editSeq: 1 }), server = fakeServer(), user = 'a', ...options } = {}) {
  let uploads = 0;
  const events = { conflicts: [], switches: [], data: [], statuses: [] };
  const timers = { entries: new Map(), sequence: 0, delays: [], setTimeout(callback, delay) { const id = ++this.sequence; this.delays.push(delay); this.entries.set(id, callback); return id; }, clearTimeout(id) { this.entries.delete(id); }, flush() { const callbacks = [...this.entries.values()]; this.entries.clear(); callbacks.forEach(callback => callback()); } };
  const api = server.client(user);
  const controller = createSyncController({ store, api, timers, now: () => time, newUploadId: () => `id-${++uploads}`, createDefaultState: () => state('default'), onConflict: value => events.conflicts.push(value), onAccountSwitch: value => events.switches.push(value), onData: value => events.data.push(value), onStatus: value => events.statuses.push(value), ...options });
  return { controller, store, server, api, events, timers };
}

function loginFixture(options = {}) {
  const frames = [];
  const progress = createProgress(frame => frames.push(frame?.value ?? null));
  const setupLogin = () => progress.open('login');
  return { ...setup({ user: null, store: memoryStore(), onFirstLogin: setupLogin, ...options }), frames, progress, setupLogin };
}
const nextTurn = () => new Promise(resolve => setImmediate(resolve));

for (const action of ['empty', 'download', 'upload']) {
  test(`首次登入 ${action} 的驗碼、讀取、交易與完成均對應真實完成點`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const a = loginFixture();
    if (action === 'download') a.server.publish('a', '雲端原文', 2);
    if (action === 'upload') await a.store.save(state('本機原文'));
    const auth = deferred(), read = deferred(), write = deferred();
    const verify = a.api.verifyOTP; a.api.verifyOTP = async (...args) => { await auth.promise; return verify(...args); };
    a.server.beforeRead = () => read.promise;
    a.store.beforeAtomic = (_, change) => {
      if (action !== 'upload' || change.sync.baseRevision) return write.promise;
    };
    await a.controller.requestOTP('a@example.test'); assert.deepEqual(a.frames, []);
    const done = a.controller.verifyOTP('a@example.test','123456'); await nextTurn();
    assert.deepEqual(a.frames,[0]); auth.resolve(); await nextTurn(); assert.deepEqual(a.frames,[0,25]);
    read.resolve(); await nextTurn(); assert.deepEqual(a.frames,[0,25,60]);
    write.resolve(); await nextTurn(); assert.deepEqual(a.frames,[0,25,60,90,100]);
    t.mock.timers.tick(399); assert.equal(a.frames.at(-1),100);
    t.mock.timers.tick(1); await done; assert.equal(a.frames.at(-1),null);
    const bundle = await a.store.loadBundle();
    assert.equal(bundle.sync.accountId,'a'); assert.equal(a.server.calls.upload.length, Number(action === 'upload'));
    if (action === 'download') { assert.equal(bundle.state.profile.background,'雲端原文'); assert.equal(a.store.backups.length,1); }
    if (action === 'empty') assert.equal(a.controller.getSnapshot().status,'待同步');
    const first = a.frames.slice(); await a.controller.sync(); assert.deepEqual(a.frames,first);
  });
}

for (const fault of ['code', 'offline', 'format', 'newer', '401', 'conflict', 'upload-conflict', 'backup', 'dirty-input', 'lost-response']) {
  test(`首次登入 ${fault} 立即讓出遮罩，無成功段且保留本機內容`, async () => {
    const a = loginFixture({ online: () => fault !== 'offline',
      beforeReplace: () => { if (fault === 'dirty-input') throw new Error('未存輸入'); } });
    if (['format','newer','conflict','backup','dirty-input'].includes(fault)) a.server.publish('a','雲端',1);
    if (['conflict','upload-conflict','lost-response'].includes(fault)) await a.store.save(state('原本訓練'));
    if (fault === 'format') a.server.documents.get('a').data = {};
    if (fault === 'newer') a.server.documents.get('a').schema_version = SCHEMA_VERSION + 1;
    if (fault === 'backup') a.store.failBackup = true;
    if (fault === '401') a.server.beforeRead = () => { throw new SyncRequestError('expired','AUTH_EXPIRED'); };
    if (fault === 'upload-conflict') a.server.beforeUpload = () => a.server.publish('a','競爭寫入',1);
    if (fault === 'lost-response') a.server.afterUpload = () => { throw new SyncRequestError('逾時'); };
    const original = await a.store.loadBundle();
    const done = a.controller.verifyOTP('a@example.test',fault === 'code' ? '000000' : '123456');
    if (fault === 'code') await assert.rejects(done); else await done;
    if (fault === 'offline') assert.deepEqual(a.frames, []); else assert.equal(a.frames.at(-1),null);
    assert.ok(!a.frames.includes(90) && !a.frames.includes(100));
    assert.deepEqual((await a.store.loadBundle()).state,original.state);
    if (fault === 'lost-response') {
      assert.ok((await a.store.loadBundle()).sync.inFlight);
      await a.controller.sync(); assert.equal(a.server.calls.upload.length,1);
      assert.equal((await a.store.loadBundle()).sync.inFlight,null); assert.ok(!a.frames.includes(100));
    }
  });
}
test('驗碼期間由另一分頁先綁定，依同步前的綁定停止首次進度', async () => {
  const a = loginFixture(), auth = deferred();
  const verify = a.api.verifyOTP; a.api.verifyOTP = async (...args) => { await auth.promise; return verify(...args); };
  const done = a.controller.verifyOTP('a@example.test','123456'); await nextTurn();
  a.store.setSync({accountId:'b'}); auth.resolve(); await done;
  assert.ok(a.events.switches.at(-1)); assert.deepEqual(a.frames,[0,25,null]); assert.equal(a.server.calls.upload.length,0);
});
test('已綁定重登、帳號切換、自動同步與手動重試皆沿用既有畫面', async () => {
  const a = loginFixture({store:memoryStore('甲', {accountId:'a', editSeq:1})});
  await a.controller.start(); await a.controller.sync(); await a.controller.verifyOTP('b@example.test','123456');
  assert.ok(a.events.switches.at(-1).blocked); assert.equal(a.server.calls.read,0);
  await a.controller.verifyOTP('a@example.test','123456'); assert.deepEqual(a.frames,[]);
  await a.controller.verifyOTP('b@example.test','123456'); assert.equal(a.events.switches.at(-1).blocked,false);
  assert.deepEqual(a.frames,[]);
});
test('首次登入讀取在途時登出，遲到回應不取代資料也不推進遮罩', async () => {
  const a = loginFixture(), read = deferred(); a.server.publish('a','舊請求',1); a.server.beforeRead = () => read.promise;
  const done = a.controller.verifyOTP('a@example.test','123456'); await nextTurn();
  assert.deepEqual(a.frames,[0,25]); await a.controller.logout(true); assert.equal(a.frames.at(-1),null);
  read.resolve(); await done; assert.deepEqual(a.frames,[0,25,null]); assert.equal((await a.store.loadBundle()).sync.accountId,null);
});

test('純判斷表：首次、正常同步、修訂倒退、帳號與在途辨認', () => {
  const base = { ...initialSync(state('x')), accountId: 'a', baseRevision: 7, editSeq: 4, syncedSeq: 4 };
  for (const [dirty, newer, expected] of [[false, false, 'idle'], [true, false, 'upload'], [false, true, 'download'], [true, true, 'conflict']]) {
    assert.equal(decideSync({ ...base, editSeq: dirty ? 5 : 4 }, row('cloud', newer ? 8 : 7), 'a'), expected);
  }
  assert.equal(decideSync(initialSync(state('x')), row('cloud'), 'a'), 'download');
  assert.equal(decideSync(initialSync(state('x')), null, 'a'), 'empty');
  assert.equal(decideSync({ ...initialSync(state('x')), editSeq: 1 }, row('cloud'), 'a'), 'conflict');
  assert.equal(decideSync(base, row('cloud', 6), 'a'), 'invalid-revision');
  assert.equal(decideSync(base, null, 'b'), 'switch-account');
  assert.equal(decideSync({ ...base, editSeq: 5 }, null, 'b'), 'blocked-account');
  assert.equal(decideSync({ ...base, inFlight: { uploadId: 'own', editSeq: 4 } }, row('cloud', 8, 'own'), 'a'), 'acknowledge');
});

test('首次本機有資料：上傳為修訂 1、綁帳號；真正空的兩端不假稱已同步', async () => {
  const a = setup(); await a.controller.start();
  assert.equal(a.server.documents.get('a').revision, 1);
  assert.equal(a.controller.getSnapshot().status, '已同步');
  assert.equal((await a.store.loadBundle()).sync.accountId, 'a');
  const b = setup({ store: memoryStore('default') }); await b.controller.start();
  assert.equal(b.server.calls.upload.length, 0);
  assert.equal(b.controller.getSnapshot().status, '待同步');
  assert.equal((await b.store.loadBundle()).sync.editSeq, 0);
});

test('格式 5 的四區清單與動作選區經 JSON 匯出匯入、實際上傳及第二台下載後保留', async () => {
  const original = state('器材分區');
  const zones = { squat: [20, 10, 2.5], bench: [], lb: [25, 35], kg: [12] };
  original.profile.equipmentZones = zones;
  const squat = original.exercises.find(move => move.name === '低背槓深蹲');
  const incline = original.exercises.find(move => move.name === '上斜啞鈴臥推');
  squat.equipmentZone = 'bench';
  incline.equipmentZone = 'kg';
  const a = setup();
  await a.store.importJSON(exportJSON(original));
  await a.controller.sync();
  const b = setup({ store: memoryStore('第二台'), server: a.server });
  await b.controller.sync();
  assert.equal(a.server.calls.upload.length, 1);
  assert.equal(b.controller.getSnapshot().status, '已同步');
  for (const data of [a.server.documents.get('a').data, (await b.store.loadBundle()).state]) {
    assert.equal(data.schemaVersion, 5);
    assert.deepEqual(data.profile.equipmentZones, zones);
    assert.equal(data.exercises.find(move => move.id === squat.id).equipmentZone, 'bench');
    assert.equal(data.exercises.find(move => move.id === incline.id).equipmentZone, 'kg');
  }
});

test('課表覆寫器材與休息後，更新過的裝置下載同一課表，格式 5 裝置停止同步', async () => {
  const a = setup();
  const original = state('課表');
  const days = structuredClone(currentProgram(original).days);
  Object.assign(days[1].items[0], { weightBasis: 'dumbbell', restSeconds: 90 });
  const revised = reviseProgram(legacyEquipmentRevision(original, days, 6, '2026-12-01'), days, '2026-12-01');
  await a.store.save(revised);
  await a.controller.sync();
  assert.equal(a.server.documents.get('a').schema_version, 6);

  const store = memoryStore('第二台');
  const before = await store.loadBundle();
  const oldDevice = setup({ server: a.server, store, supportedVersion: 5 });
  await oldDevice.controller.sync();
  assert.equal(oldDevice.controller.getSnapshot().status, '請更新 App');
  assert.deepEqual(await store.loadBundle(), before);
  oldDevice.controller.dispose();
  const updated = setup({ server: a.server, store });
  await updated.controller.sync();
  const downloaded = (await store.loadBundle()).state;
  assert.deepEqual(downloaded, revised);
  const row = startSession(downloaded, 2, '2026-12-03').rows[0];
  assert.equal(row.exercise.weightBasis, 'dumbbell');
  assert.equal(row.exercise.restSeconds, 90);
  assert.equal(a.server.calls.upload.length, 1);
});

test('格式 16 掛重計秒可同步，格式 15 裝置提示更新且保留本機與雲端', async () => {
  const original = state('掛重計秒');
  const hold = original.exercises.find(move => move.name === '懸吊');
  const set = {id:'hold-1',value:30,...nativeWeightFields(5,'lb','weighted'),rpe:null,warmup:false};
  const next = reviseProgram(original,[{items:[{id:'hold',exerciseId:hold.id,weightBasis:'weighted',externalUnit:'lb',sets:[set]}]}],'2026-12-07');
  const uploader = setup();
  await uploader.store.save(next);
  await uploader.controller.sync();
  assert.equal(uploader.server.documents.get('a').schema_version,16);
  const store = memoryStore('第二台');
  const before = await store.loadBundle();
  const older = setup({store,server:uploader.server,supportedVersion:15});
  await older.controller.sync();
  assert.equal(older.controller.getSnapshot().status,'請更新 App');
  assert.deepEqual(await store.loadBundle(),before);
  older.controller.dispose();
  const reader = setup({store,server:uploader.server});
  await reader.controller.sync();
  assert.deepEqual((await store.loadBundle()).state,next);
  assert.equal(uploader.server.calls.upload.length,1);
});

test('逐組槓位隨格式 7 課表同步，格式 6 裝置先提示更新並保留本機資料', async () => {
  const original = state('逐組孔位');
  const move = original.exercises.find(exercise => exercise.name === '反向划船');
  const days = structuredClone(currentProgram(original).days);
  const item = days[0].items[0];
  item.exerciseId = move.id;
  item.weightBasis = 'added';
  Object.assign(item.sets[0], { weight: 5, rackPosition: 8 });
  Object.assign(item.sets[1], { weight: 7.5, rackPosition: 6 });
  const changed = reviseProgram(legacyEquipmentRevision(original, days, 7, '2026-12-03'), days, '2026-12-03');
  const a = setup();
  await a.store.save(changed);
  await a.controller.sync();
  assert.equal(a.server.documents.get('a').schema_version, 7);
  const store = memoryStore('第二台');
  const before = await store.loadBundle();
  const oldClient = setup({ server: a.server, store, supportedVersion: 6 });
  await oldClient.controller.sync();
  assert.equal(oldClient.controller.getSnapshot().status, '請更新 App');
  assert.deepEqual(await store.loadBundle(), before);
  oldClient.controller.dispose();
  const updated = setup({ server: a.server, store });
  await updated.controller.sync();
  assert.deepEqual((await store.loadBundle()).state, changed);
  assert.equal(a.server.calls.upload.length, 1);
});

test('組合與遞減快照以格式 18 同步，格式 17 舊端保留資料並停止上下載', async () => {
  const base = state('組合練法');
  const days = structuredClone(currentProgram(base).days);
  const [first, second] = days[0].items;
  Object.assign(first, { group: 'A', transitionSeconds: 15, roundRestSeconds: 120 });
  second.group = 'A';
  first.sets[0].dropCount = 2;
  const program = reviseProgram(base, days, '2026-12-01');
  const session = startSession(program, 1, '2026-12-01');
  session.rows[0] = updateRow(session.rows[0], { value: 10 }, true);
  const source = saveSession(program, session);
  const writer = setup();
  await writer.store.save(source); await writer.controller.sync();
  const store = memoryStore('17');
  const before = await store.loadBundle(), remote = clone(writer.server.documents.get('a'));
  const older = setup({ server:writer.server, store, supportedVersion:17 });
  await older.controller.sync();
  assert.equal(older.controller.getSnapshot().status, '請更新 App');
  assert.deepEqual(await store.loadBundle(), before);
  assert.deepEqual(writer.server.documents.get('a'), remote);
  assert.equal(writer.server.calls.upload.length, 1);
  const updated = setup({ server:writer.server, store });
  await updated.controller.sync();
  assert.deepEqual((await store.loadBundle()).state, { ...source, schemaVersion: COMPACT_ROWS_VERSION });
  for (const device of [writer, older, updated]) device.controller.dispose();
});

test('特殊槓設定以格式 17 同步，格式 16 裝置提示更新並保留本機與遠端', async () => {
  const source = state('各支空槓實重');
  source.schemaVersion = 17;
  source.profile.specialBarWeights = {'library-biceps-02':12.5};
  const writer = setup();
  await writer.store.save(source);
  await writer.controller.sync();
  const store = memoryStore('格式 16');
  const before = await store.loadBundle();
  const older = setup({server:writer.server,store,supportedVersion:16});
  await older.controller.sync();
  assert.equal(older.controller.getSnapshot().status,'請更新 App');
  assert.deepEqual(await store.loadBundle(),before);
  older.controller.dispose();
  const updated = setup({server:writer.server,store});
  await updated.controller.sync();
  assert.deepEqual((await store.loadBundle()).state,source);
  assert.equal(writer.server.calls.upload.length,1);
});

test('無法從公斤還原的課表磅數以格式 8 同步，格式 7 裝置保留本機資料並提示更新', async () => {
  const original = state('精確磅數');
  const days = structuredClone(currentProgram(original).days);
  const move = original.exercises.find(exercise => exercise.name === '上斜啞鈴臥推');
  const item = days[1].items.find(entry => entry.exerciseId === move.id);
  Object.assign(item.sets[0], dumbbellWeightFields(12.25, 'lb'));
  const changed = reviseProgram(original, days, '2026-12-03');
  const a = setup();
  await a.store.save(changed);
  await a.controller.sync();
  assert.equal(a.server.documents.get('a').schema_version, 8);
  const store = memoryStore('舊裝置');
  const before = await store.loadBundle();
  const older = setup({ server: a.server, store, supportedVersion: 7 });
  await older.controller.sync();
  assert.equal(older.controller.getSnapshot().status, '請更新 App');
  assert.deepEqual(await store.loadBundle(), before);
  older.controller.dispose();
  const updated = setup({ server: a.server, store });
  await updated.controller.sync();
  assert.deepEqual((await store.loadBundle()).state, changed);
  assert.equal(a.server.calls.upload.length, 1);
});

test('P178 尚無升降重規則的輔助機原始磅數同步至新版，格式 9 裝置保留原資料並拒絕覆寫', async () => {
  let source = updateExercise(state('無規則輔助機原始磅數'), 'exercise-11', { weightBasis: 'assisted', machineUnit: 'lb', machineStep: 5 });
  const session = startSession(source, 3, '2026-12-03');
  const index = session.rows.findIndex(row => row.exercise.id === 'exercise-11');
  session.rows[index] = updateRow(session.rows[index], { ...nativeWeightFields(12.25, 'lb', 'assisted'), value: 8 }, true);
  source = saveSession(source, session);
  const first = setup();
  await first.store.save(source);
  await first.controller.sync();
  const remote = first.server.documents.get('a');
  assert.equal(remote.schema_version, COMPACT_ROWS_VERSION);
  assert.equal(currentProgram(remote.data).progressionDefaults, undefined);
  const store = memoryStore('舊裝置');
  const before = await store.loadBundle();
  const oldClient = setup({ server: first.server, store, supportedVersion: 9 });
  await oldClient.controller.sync();
  assert.equal(oldClient.controller.getSnapshot().status, '請更新 App');
  assert.deepEqual(await store.loadBundle(), before);
  oldClient.controller.dispose();
  const second = setup({ server: first.server, store });
  await second.controller.sync();
  const latest = (await store.loadBundle()).state;
  assert.deepEqual(latest.sessions[0], source.sessions[0]);
  assert.equal(latest.sessions[0].rows[index].actual.weightLb, 12.25);
  assert.equal(first.server.calls.upload.length, 1);
});

test('格式 15 雙槓單卡器材和原始輔助磅數可模擬同步，格式 14 裝置保留本機資料', async () => {
  const machine = { unit: 'lb', step: 5 };
  const source = recordBodyweightSets(bodyweightPlan('雙槓撐體（三頭）', {
    card: { weightBasis: 'assisted', availableAssistance: machine, assistanceMachine: machine }, weight: 10.125,
  }));
  const writer = setup();
  await writer.store.save(source);
  await writer.controller.sync();
  assert.equal(writer.server.documents.get('a').schema_version, COMPACT_ROWS_VERSION);
  const store = memoryStore('格式 14');
  const before = await store.loadBundle();
  const older = setup({ server: writer.server, store, supportedVersion: 14 });
  await older.controller.sync();
  assert.equal(older.controller.getSnapshot().status, '請更新 App');
  assert.deepEqual(await store.loadBundle(), before);
  older.controller.dispose();
  const reader = setup({ server: writer.server, store });
  await reader.controller.sync();
  const after = (await store.loadBundle()).state;
  assert.deepEqual(after, { ...source, schemaVersion: COMPACT_ROWS_VERSION });
  assert.deepEqual(currentProgram(after).days[0].items[0].availableAssistance, machine);
  assert.equal(after.sessions[0].rows[0].actual.weightLb, 10.125);
  assert.equal(writer.server.calls.upload.length, 1);
});

test('格式 14 單卡機台原始磅數可模擬同步，格式 13 裝置保留本機資料', async () => {
  const machine = { weightBasis: 'assisted', assistanceMachine: { unit: 'lb', step: 5 } };
  const source = recordBodyweightSets(bodyweightPlan('反手引體向上', { card: machine, weight: 10.125 }));
  const writer = setup();
  await writer.store.save(source);
  await writer.controller.sync();
  assert.equal(writer.server.documents.get('a').schema_version, COMPACT_ROWS_VERSION);
  const store = memoryStore('格式 13');
  const before = await store.loadBundle();
  const older = setup({ server: writer.server, store, supportedVersion: 13 });
  await older.controller.sync();
  assert.equal(older.controller.getSnapshot().status, '請更新 App');
  assert.deepEqual(await store.loadBundle(), before);
  older.controller.dispose();
  const reader = setup({ server: writer.server, store });
  await reader.controller.sync();
  const after = (await store.loadBundle()).state;
  assert.deepEqual(after, { ...source, schemaVersion: COMPACT_ROWS_VERSION });
  assert.equal(after.sessions[0].rows[0].actual.weightLb, 10.125);
  assert.equal(writer.server.calls.upload.length, 1);
});

test('格式 13 單卡選用與外加原始磅數可離線模擬同步，舊裝置顯示請更新且不寫入', async () => {
  let source = bodyweightPlan('板凳撐體', { card: { loadPrompt: true, weightBasis: 'weighted', externalUnit: 'lb' } });
  source = recordBodyweightSets(source, { loads: [5.125, 5.125, 5.125] });
  const writer = setup();
  await writer.store.save(source);
  await writer.controller.sync();
  assert.equal(writer.server.documents.get('a').schema_version, COMPACT_ROWS_VERSION);
  const store = memoryStore('格式 12');
  const before = await store.loadBundle();
  const older = setup({ server: writer.server, store, supportedVersion: 12 });
  await older.controller.sync();
  assert.equal(older.controller.getSnapshot().status, '請更新 App');
  assert.deepEqual(await store.loadBundle(), before);
  older.controller.dispose();
  const reader = setup({ server: writer.server, store });
  await reader.controller.sync();
  const after = (await store.loadBundle()).state;
  assert.deepEqual(after, { ...source, schemaVersion: COMPACT_ROWS_VERSION });
  assert.equal(after.sessions[0].rows[0].actual.weightLb, 5.125);
  assert.equal(writer.server.calls.upload.length, 1);
});

test('格式 12 多階覆寫與輕量日可模擬同步，格式 11 裝置保留本機並提示更新', async () => {
  let source = state('多階加重');
  const days = clone(currentProgram(source).days);
  days[0].items[0].progression = {role:'main',overrides:{maxSteps:4,preferredIncreasePct:6}};
  source = reviseProgram(source, days, '2026-12-02');
  const lift = startSession(source,1,'2026-12-03');
  lift.rows[0] = updateRow(lift.rows[0],{weight:100,rpe:6},true);
  source = saveSession(source,{...lift,ended:true,lightDay:true});
  const writer = setup();
  await writer.store.save(source);
  await writer.controller.sync();
  assert.equal(writer.server.documents.get('a').schema_version,COMPACT_ROWS_VERSION);
  const store = memoryStore('較舊的裝置');
  const before = await store.loadBundle();
  const older = setup({server:writer.server,store,supportedVersion:11});
  await older.controller.sync();
  assert.equal(older.controller.getSnapshot().status,'請更新 App');
  assert.deepEqual(await store.loadBundle(),before);
  older.controller.dispose();
  const reader = setup({server:writer.server,store});
  await reader.controller.sync();
  assert.deepEqual((await store.loadBundle()).state,{ ...source, schemaVersion: COMPACT_ROWS_VERSION });
  assert.equal(writer.server.calls.upload.length,1);
});

test('刪除已同步的訓練作為一般修改，第二台下載刪除，有離線修改的裝置保留衝突選擇', async () => {
  const a = setup();
  let first = state('原始紀錄');
  for (const day of [2, 3]) {
    const session = startSession(first, day, '2026-12-01');
    session.rows[0] = updateRow(session.rows[0], session.rows[0].actual, true);
    first = saveSession(first, session);
  }
  await a.store.save(first);
  await a.controller.sync();
  const b = setup({ server: a.server, store: memoryStore('第二台') });
  const c = setup({ server: a.server, store: memoryStore('有離線修改的裝置') });
  for (const device of [b, c]) {
    await device.controller.sync();
    assert.deepEqual((await device.store.loadBundle()).state.sessions, first.sessions);
  }
  const offlineEdit = (await c.store.loadBundle()).state;
  offlineEdit.profile.background = '離線修改';
  await c.store.save(offlineEdit);
  const remaining = deleteSession((await a.store.loadBundle()).state, first.sessions[1].id);
  await a.store.save(remaining);
  await a.controller.sync();
  const remote = a.server.documents.get('a');
  assert.deepEqual([remote.revision, remote.schema_version, remote.session_count], [2, COMPACT_ROWS_VERSION, 1]);
  await b.controller.sync();
  const second = await b.store.loadBundle();
  assert.deepEqual(second.state.sessions, [first.sessions[0]]);
  assert.deepEqual(second.state.progress, { lastDay: 2, lastSessionId: first.sessions[0].id });
  assert.equal(second.sync.baseRevision, 2);
  await c.controller.sync();
  assert.equal(c.controller.getSnapshot().status, '衝突');
  assert.deepEqual((await c.store.loadBundle()).state, offlineEdit);
  assert.equal(c.events.conflicts.at(-1).cloud.session_count, 1);
  assert.equal(a.server.calls.upload.length, 2);
});

test('首次本機空會下載並保存恢復副本；零訓練但有修改則顯示衝突', async () => {
  const server = fakeServer(); server.publish('a', 'cloud', 3);
  const empty = setup({ server, store: memoryStore('default') }); await empty.controller.sync();
  assert.equal((await empty.store.loadBundle()).state.profile.background, 'cloud');
  assert.equal(empty.store.backups.length, 1);
  assert.equal(empty.controller.getSnapshot().status, '已同步');
  const edited = setup({ server }); await edited.controller.sync();
  assert.equal(edited.controller.getSnapshot().status, '衝突');
  assert.equal(edited.events.conflicts.at(-1).local.sessionCount, 0);
  assert.equal(edited.events.conflicts.at(-1).cloud.revision, 3);
  assert.equal((await edited.store.loadBundle()).state.profile.background, 'local');
});

test('下載 v6 雲端與還原 v6 雲端歷史，各自升版補值並保存原記錄', async () => {
  const server = fakeServer();
  let old = state('v6');
  const session = startSession(old, 1, '2026-12-01');
  session.rows[0] = updateRow(session.rows[0], { value: 4, weight: 100 }, true);
  old = asV6Backup(saveSession(old, session));
  server.documents.set('a', { ...row('v6'), data: old, schema_version: 1, session_count: 1 });
  const a = setup({ server, store: memoryStore('empty') });
  const expected = parseBackup(JSON.stringify(old));
  await a.controller.sync();
  assert.deepEqual((await a.store.loadBundle()).state, expected);
  assert.equal(expected.sessions[0].rows[0].confirmedAt, null);
  assert.equal(expected.sessions[0].rows[0].failed, false);
  assert.equal(expected.sessions[0].rows[0].actual.weight, 100);
  await a.store.save(state('新版修改')); await a.controller.sync();
  const [history] = await a.controller.listHistory();
  assert.equal(history.schema_version, 1);
  await a.controller.restoreHistory(history.id);
  assert.deepEqual((await a.store.loadBundle()).state, expected);
  assert.equal(server.documents.get('a').schema_version, COMPACT_ROWS_VERSION);
});

for (const [version, asBackup] of [[2, asFormat2Backup], [3, asFormat3Backup], [4, asFormat4Backup]]) {
  test(`格式 ${version} 的 r8 在各裝置升版後維持 r8，實際修改才上傳 r9；無待傳下載、有待傳衝突`, async () => {
    const server = fakeServer();
    const old = asBackup(state('舊裝置 r8'));
    server.documents.set('a', { ...row('r8', 8), schema_version: version, data: old });
    const devices = ['A', 'B', 'C'].map(label => setup({ server, store: memoryStore(label) }));
    const [a, b, c] = devices;
    const expected = parseBackup(JSON.stringify(old));
    for (const device of devices) {
      await device.controller.sync();
      const bundle = await device.store.loadBundle();
      assert.deepEqual(bundle.state, expected);
      assert.deepEqual([bundle.sync.editSeq, bundle.sync.syncedSeq, bundle.sync.baseRevision], [0, 0, 8]);
      await device.controller.sync();
      assert.equal(device.controller.getSnapshot().status, '已同步');
    }
    assert.deepEqual(server.documents.get('a').data, old);
    assert.equal(server.calls.upload.length, 0);
    const changed = structuredClone(expected);
    changed.profile.setPresets.push({ sets: 4, reps: 8 });
    changed.exercises.find(move => move.name === '地板臥推').name = '我的地板臥推';
    changed.exercises = changed.exercises.filter(move => move.name !== '暫停臥推');
    await a.store.importJSON(exportJSON(changed));
    await c.store.save(state('離線修改'));
    await a.controller.sync();
    assert.equal(server.documents.get('a').revision, 9);
    assert.equal(server.documents.get('a').schema_version, changed.schemaVersion);
    await b.controller.sync();
    assert.deepEqual((await b.store.loadBundle()).state, changed);
    assert.equal(b.controller.getSnapshot().status, '已同步');
    assert.equal(b.events.conflicts.filter(Boolean).length, 0);
    assert.equal(server.calls.copy.length, 0);
    await c.controller.sync();
    assert.equal(c.controller.getSnapshot().status, '衝突');
    assert.equal((await c.store.loadBundle()).state.profile.background, '離線修改');
    assert.equal(server.calls.upload.length, 1);
    const [prior] = await b.controller.listHistory();
    assert.equal(prior.schema_version, version);
    await b.controller.restoreHistory(prior.id);
    const restored = await b.store.loadBundle();
    assert.deepEqual(restored.state, expected);
    assert.equal(restored.sync.editSeq, 1, '還原歷史算一次本機修改');
  });
}

test('新版 JSON 與兩台新版同步保留輔助、失敗、首次確認時間及手動時長；舊版遇新版先停止，更新後下載', async () => {
  const a = setup();
  const source = state('新版資料');
  Object.assign(source.profile, { height: 175, birthYear: 1990, sex: 'male', bodyFat: 19.5 });
  source.bodyweights = [
    { id: 'w1', date: '2026-11-29', value: 80.7, createdAt: '2026-11-30T02:00:00Z' },
    { id: 'w2', date: '2026-12-01', value: 80.5, createdAt: '2026-12-01T01:00:00Z' },
  ];
  const pull = source.exercises.find(move => move.name === '引體向上');
  Object.assign(pull, { weightBasis: 'added', trackRack: true });
  const session = startSession(source, 2, '2026-12-01');
  const index = session.rows.findIndex(row => row.exercise.name === '引體向上');
  session.rows[index] = { ...updateRow(session.rows[index], { value: 8, weight: -20 }, true), confirmedAt: time, failed: true };
  session.rackPositions[session.rows[index].itemId] = 8;
  session.manualDuration = 100;
  const expected = saveSession(source, session);
  assert.deepEqual(parseBackup(exportJSON(expected)), expected);
  await a.store.save(expected); await a.controller.sync();
  assert.equal(a.server.documents.get('a').data.schemaVersion, COMPACT_ROWS_VERSION);
  const store = memoryStore('舊版裝置');
  const before = await store.loadBundle();
  for (const supportedVersion of [1, 2, 3, 4]) {
    const oldClient = setup({ server: a.server, store, supportedVersion });
    await oldClient.controller.sync();
    assert.equal(oldClient.controller.getSnapshot().status, '請更新 App');
    assert.deepEqual(await store.loadBundle(), before);
    assert.equal(a.server.calls.upload.length, 1);
    oldClient.controller.dispose();
  }
  const updated = setup({ server: a.server, store });
  await updated.controller.sync();
  assert.deepEqual((await store.loadBundle()).state, { ...expected, schemaVersion: COMPACT_ROWS_VERSION });
  assert.equal(updated.controller.getSnapshot().status, '已同步');
});

test('兩台同時首次上傳：只有一份成功，另一台衝突', async () => {
  const server = fakeServer();
  const arrived = deferred(), release = deferred(); let readers = 0;
  server.afterRead = async () => { if (++readers === 2) arrived.resolve(); if (readers <= 2) await release.promise; };
  const a = setup({ server, store: memoryStore('A', { editSeq: 1 }) });
  const b = setup({ server, store: memoryStore('B', { editSeq: 1 }) });
  const running = Promise.all([a.controller.sync(), b.controller.sync()]);
  await arrived.promise; release.resolve(); await running;
  assert.equal(server.documents.get('a').revision, 1);
  assert.deepEqual([a.controller.getSnapshot().status, b.controller.getSnapshot().status].sort(), ['已同步', '衝突'].sort());
  assert.equal((await a.store.loadBundle()).state.profile.background, 'A');
  assert.equal((await b.store.loadBundle()).state.profile.background, 'B');
});

test('正常上傳保留舊版；已同步且雲端較新會下載', async () => {
  const server = fakeServer(); server.publish('a', 'old cloud', 7);
  const a = setup({ server, store: memoryStore('local change', { accountId: 'a', baseRevision: 7, editSeq: 2, syncedSeq: 1 }) });
  await a.controller.sync();
  assert.equal(server.documents.get('a').revision, 8);
  assert.equal(server.histories.get('a')[0].data.profile.background, 'old cloud');
  server.publish('a', 'another device', 9); await a.controller.sync();
  assert.equal((await a.store.loadBundle()).state.profile.background, 'another device');
  assert.equal(a.store.backups[0].profile.background, 'local change');
});

test('3 秒內多次本機保存只有一次上傳，未登入也可繼續保存', async () => {
  const a = setup({ user: null });
  await a.controller.start();
  for (let n = 1; n <= 3; n++) { await a.store.save(state(`edit ${n}`)); await a.controller.saved(); }
  assert.equal(a.server.calls.upload.length, 0); assert.equal(a.timers.entries.size, 0);
  await a.controller.verifyOTP('a@example.test', '123456');
  assert.equal(a.server.documents.get('a').data.profile.background, 'edit 3');
  const count = a.server.calls.upload.length;
  for (let n = 4; n <= 6; n++) { await a.store.save(state(`edit ${n}`)); await a.controller.saved(); }
  assert.equal(a.timers.entries.size, 1);
  assert.equal(a.controller.getSnapshot().status, '待同步');
  a.timers.flush(); await a.controller.sync();
  assert.equal(a.server.calls.upload.length, count + 1);
  assert.equal(a.server.documents.get('a').data.profile.background, 'edit 6');
});

for (const importDuringUpload of [false, true]) test(`S1 上傳途中${importDuringUpload ? '匯入 JSON' : '保存'} S2：不把 S2 標成已同步`, async () => {
  const a = setup(); let first = true;
  a.server.afterUpload = async () => {
    if (!first) return; first = false;
    if (importDuringUpload) await a.store.importJSON(exportJSON(state('S2'))); else await a.store.save(state('S2'));
  };
  await a.controller.sync();
  assert.equal(a.server.calls.upload.length, 2);
  assert.equal(a.server.calls.upload[0].data.profile.background, 'local');
  assert.equal(a.server.calls.upload[1].data.profile.background, 'S2');
  const states = a.events.statuses.map(value => value.status);
  assert.ok(states.includes('待同步'));
  assert.equal(a.server.documents.get('a').revision, 2);
  assert.equal((await a.store.loadBundle()).sync.syncedSeq, 2);
});

test('下載途中新增一組等價的新編輯：不取代，重新判斷成衝突', async () => {
  const server = fakeServer(); server.publish('a', 'r8', 8);
  const a = setup({ server, store: memoryStore('old local', { accountId: 'a', baseRevision: 7, editSeq: 1, syncedSeq: 1 }) });
  let once = true;
  server.afterRead = async () => { if (once) { once = false; await a.store.save(state('new local')); } };
  await a.controller.sync();
  assert.equal((await a.store.loadBundle()).state.profile.background, 'new local');
  assert.equal(a.store.backups.length, 0);
  assert.equal(a.controller.getSnapshot().status, '衝突');
});

test('畫面先編輯但尚未進 IndexedDB：beforeReplace guard 阻止下載交易', async () => {
  const server = fakeServer(); server.publish('a', 'r8', 8);
  let localVersion = 0, first = true;
  const a = setup({ server, store: memoryStore('old local', { accountId: 'a', baseRevision: 7, editSeq: 1, syncedSeq: 1 }), beforeReplace: async () => { const version = localVersion; return () => version === localVersion; } });
  a.store.beforeAtomic = async (expected, change) => {
    if (change.state && first) {
      first = false; localVersion++;
      queueMicrotask(() => { void a.store.save(state('new UI edit')); });
    }
  };
  await a.controller.sync();
  assert.equal((await a.store.loadBundle()).state.profile.background, 'new UI edit');
  assert.equal(a.store.backups.length, 0); assert.equal(a.controller.getSnapshot().status, '衝突');
});

test('未存課表阻擋下載時保留提示，恢復後可再同步', async () => {
  const server = fakeServer(); server.publish('a', 'r8', 8);
  let dirty = true;
  const a = setup({ server, store: memoryStore('old local', { accountId: 'a', baseRevision: 7, editSeq: 1, syncedSeq: 1 }), beforeReplace: async () => { if (dirty) throw new Error('請先儲存目前的課表，再同步。'); } });
  await a.controller.sync();
  assert.equal(a.controller.getSnapshot().error, '請先儲存目前的課表，再同步。');
  assert.equal(a.store.backups.length, 0);
  dirty = false; await a.controller.sync();
  assert.equal((await a.store.loadBundle()).state.profile.background, 'r8');
});

for (const change of ['none', 'remote', 'local-reopen']) test(`回應遺失後：${change}，依在途編號辨認且不重複上傳`, async () => {
  const server = fakeServer(); server.publish('a', 'r7', 7);
  const a = setup({ server, store: memoryStore('S1', { accountId: 'a', baseRevision: 7, editSeq: 2, syncedSeq: 1 }) });
  server.afterUpload = async () => { throw new Error('response lost'); };
  await a.controller.sync();
  assert.equal(server.documents.get('a').revision, 8);
  assert.equal(a.controller.getSnapshot().status, '失敗');
  assert.equal(a.controller.getSnapshot().willRetry, false);
  assert.ok((await a.store.loadBundle()).sync.inFlight);
  server.afterUpload = null;
  let controller = a.controller;
  if (change === 'remote') server.publish('a', 'r9', 9);
  if (change === 'local-reopen') { await a.store.save(state('S2')); a.controller.dispose(); controller = setup({ server, store: a.store }).controller; }
  await controller.sync();
  if (change === 'remote') {
    assert.equal(controller.getSnapshot().status, '衝突');
    assert.equal(server.calls.upload.length, 1);
    assert.equal((await a.store.loadBundle()).state.profile.background, 'S1');
  } else {
    assert.equal(controller.getSnapshot().status, '已同步');
    assert.equal(server.calls.upload.length, change === 'none' ? 1 : 2);
    assert.equal(server.documents.get('a').revision, change === 'none' ? 8 : 9);
  }
});

function conflicting() {
  const server = fakeServer(); server.publish('a', 'r8', 8);
  return setup({ server, store: memoryStore('my changes', { accountId: 'a', baseRevision: 7, editSeq: 2, syncedSeq: 1 }) });
}

for (const choice of ['local', 'cloud']) test(`衝突選 ${choice} 保留該保留的兩端副本`, async () => {
  const a = conflicting(); await a.controller.sync(); await a.controller.resolveConflict(choice);
  const local = await a.store.loadBundle();
  assert.equal(a.controller.getSnapshot().status, '已同步');
  if (choice === 'local') {
    assert.equal(a.server.documents.get('a').revision, 9);
    assert.equal(a.server.documents.get('a').data.profile.background, 'my changes');
    assert.equal(a.server.histories.get('a')[0].kind, 'normal');
  } else {
    assert.equal(local.state.profile.background, 'r8');
    assert.equal(a.server.documents.get('a').revision, 8);
    assert.equal(a.store.backups[0].profile.background, 'my changes');
    assert.equal(a.server.histories.get('a')[0].kind, 'conflict');
    assert.equal(a.server.histories.get('a')[0].data.profile.background, 'my changes');
  }
});

for (const choice of ['local', 'cloud']) test(`衝突 r8 顯示後變 r9，再選 ${choice} 只更新衝突畫面`, async () => {
  const a = conflicting(); await a.controller.sync();
  a.server.publish('a', 'r9', 9); await a.controller.resolveConflict(choice);
  assert.equal(a.controller.getSnapshot().status, '衝突');
  assert.equal(a.events.conflicts.at(-1).cloud.revision, 9);
  assert.equal(a.server.calls.upload.length, 0); assert.equal(a.server.calls.copy.length, 0);
  assert.equal((await a.store.loadBundle()).state.profile.background, 'my changes');
});

test('取消衝突不動內容或待同步序號', async () => {
  const a = conflicting(); await a.controller.sync(); const before = await a.store.loadBundle();
  a.controller.cancelConflict(); await Promise.resolve();
  assert.deepEqual(await a.store.loadBundle(), before);
  assert.equal(a.server.calls.upload.length, 0); assert.equal(a.server.calls.copy.length, 0);
});

for (const failure of ['copy', 'backup', 'local-edit', 'cloud-edit']) test(`選雲端等待期間 ${failure}：本機不被取代`, async () => {
  const a = conflicting(); await a.controller.sync();
  if (failure === 'copy') a.server.beforeCopy = async () => { throw new Error('copy denied'); };
  if (failure === 'backup') a.store.failBackup = true;
  if (failure === 'local-edit') a.server.beforeCopy = async () => { await a.store.save(state('new local')); };
  if (failure === 'cloud-edit') a.server.beforeCopy = async () => { a.server.publish('a', 'r9', 9); };
  await a.controller.resolveConflict('cloud');
  assert.equal((await a.store.loadBundle()).state.profile.background, failure === 'local-edit' ? 'new local' : 'my changes');
  assert.equal(a.store.backups.length, 0);
  assert.equal(a.controller.getSnapshot().status, ['copy', 'backup'].includes(failure) ? '失敗' : '衝突');
});

for (const invalid of ['future', 'malformed', 'wrong-version']) test(`雲端 ${invalid}：不下載、不上傳`, async () => {
  const a = setup(); const document = row('remote');
  if (invalid === 'future') document.schema_version = SCHEMA_VERSION + 1;
  if (invalid === 'malformed') document.data.profile = null;
  if (invalid === 'wrong-version') document.schema_version = 0;
  a.server.documents.set('a', document); await a.controller.sync();
  assert.equal(a.controller.getSnapshot().status, invalid === 'future' ? '請更新 App' : '失敗');
  assert.equal(a.server.calls.upload.length, 0); assert.equal(a.store.backups.length, 0);
});

test('上傳被拒或離線仍能本機保存，下次觸發重試', async () => {
  const a = setup(); a.server.beforeUpload = async () => { throw new Error('offline'); };
  await a.controller.sync(); assert.equal(a.controller.getSnapshot().status, '失敗');
  await a.store.save(state('offline edit')); await a.controller.saved();
  assert.equal((await a.store.loadBundle()).state.profile.background, 'offline edit');
  a.server.beforeUpload = null; await a.controller.sync();
  assert.equal(a.server.documents.get('a').data.profile.background, 'offline edit');
  assert.equal(a.controller.getSnapshot().status, '已同步');
});

test('待同步登出提示可取消；強制登出後舊上傳回應不得改本機 metadata', async () => {
  const a = setup(); const entered = deferred(), release = deferred();
  a.server.afterUpload = async () => { entered.resolve(); await release.promise; };
  const running = a.controller.sync(); await entered.promise;
  assert.deepEqual(await a.controller.logout(), { needsConfirmation: true });
  assert.ok(a.api.getSession());
  const before = await a.store.loadBundle(); await a.controller.logout(true);
  release.resolve(); await running;
  assert.deepEqual(await a.store.loadBundle(), before);
  assert.equal(a.api.getSession(), null);
  assert.equal(a.controller.getSnapshot().status, '待同步');
});

test('衝突選這台的回應遺失後新增 S2，重試辨認 S1 並清舊衝突繼續上傳 S2', async () => {
  const a = conflicting(); await a.controller.sync();
  a.server.afterUpload = async () => { throw new Error('response lost'); };
  await a.controller.resolveConflict('local');
  assert.equal(a.server.documents.get('a').revision, 9);
  assert.equal(a.controller.getSnapshot().status, '失敗');
  await a.store.save(state('S2 after conflict'));
  a.server.afterUpload = null; await a.controller.sync();
  assert.equal(a.server.documents.get('a').revision, 10);
  assert.equal(a.server.documents.get('a').data.profile.background, 'S2 after conflict');
  assert.equal(a.controller.getSnapshot().status, '已同步');
  assert.equal(a.events.conflicts.at(-1), null);
});

test('離線觸發不送 API，恢復連線後上傳本機修改', async () => {
  let online = false;
  const a = setup({ online: () => online });
  await a.controller.sync(); await a.store.save(state('offline edit')); await a.controller.saved();
  assert.equal(a.server.calls.read, 0); assert.equal(a.server.calls.upload.length, 0);
  online = true; await a.controller.sync();
  assert.equal(a.server.documents.get('a').data.profile.background, 'offline edit');
});

test('綁甲且待同步登入乙：不讀寫乙、不寫衝突副本，取消後可回甲同步', async () => {
  const a = setup({ user: null, store: memoryStore('A private', { accountId: 'a', baseRevision: 1, editSeq: 2, syncedSeq: 1 }) });
  a.server.publish('a', 'old A', 1);
  await a.controller.verifyOTP('b@example.test', '123456');
  assert.equal(a.events.switches.at(-1).blocked, true);
  assert.equal(a.server.calls.read, 0); assert.equal(a.server.calls.upload.length, 0); assert.equal(a.server.calls.copy.length, 0);
  const before = await a.store.loadBundle();
  await a.controller.resolveAccountSwitch('accept');
  assert.deepEqual(await a.store.loadBundle(), before);
  await a.controller.resolveAccountSwitch('cancel'); assert.equal(a.api.getSession(), null);
  await a.controller.verifyOTP('a@example.test', '123456');
  assert.equal(a.server.documents.get('a').data.profile.background, 'A private');
  assert.equal(a.server.documents.has('b'), false);
});

for (const hasCloud of [true, false]) for (const accept of [true, false]) test(`甲已同步登入乙（雲端${hasCloud ? '有' : '空'}、${accept ? '接受' : '取消'}）`, async () => {
  const store = memoryStore('A private', { accountId: 'a', baseRevision: 7, editSeq: 3, syncedSeq: 3 });
  const a = setup({ store, user: null }); a.server.publish('a', 'A private', 7);
  if (hasCloud) a.server.publish('b', 'B private', 4);
  const before = await store.loadBundle();
  await a.controller.verifyOTP('b@example.test', '123456');
  assert.equal(a.events.switches.at(-1).blocked, false);
  await a.controller.resolveAccountSwitch(accept ? 'accept' : 'cancel');
  const after = await store.loadBundle();
  assert.equal(a.server.calls.upload.length, 0); assert.equal(a.server.calls.copy.length, 0);
  assert.equal(a.server.documents.get('a').data.profile.background, 'A private');
  assert.equal((a.server.histories.get('b') || []).length, 0);
  if (accept) {
    assert.equal(after.state.profile.background, hasCloud ? 'B private' : 'default');
    assert.equal(after.sync.accountId, 'b');
    assert.equal(after.sync.baseRevision, hasCloud ? 4 : 0);
    assert.equal(store.backups[0].profile.background, 'A private');
    if (!hasCloud) assert.equal(after.sync.editSeq, 0);
  } else { assert.deepEqual(after, before); assert.equal(a.api.getSession(), null); }
});

test('登入過期顯示重新登入，驗證碼錯誤不動本機', async () => {
  const a = setup(); a.api.readCloud = a.api.readCloudMeta = async () => { a.api.clearSession(); throw new SyncRequestError('expired', 'AUTH_EXPIRED'); };
  const before = await a.store.loadBundle(); await a.controller.sync();
  assert.equal(a.controller.getSnapshot().status, '需重新登入');
  await assert.rejects(a.controller.verifyOTP('a@example.test', '000000'));
  assert.deepEqual(await a.store.loadBundle(), before);
  await a.store.save(state('still recording')); assert.equal((await a.store.loadBundle()).sync.editSeq, 2);
});

test('從雲端歷史還原先存本機恢復副本，作新修改上傳，修訂只增', async () => {
  const a = setup(); await a.controller.sync();
  await a.store.save(state('S2')); await a.controller.sync();
  const history = await a.controller.listHistory(); assert.equal(history.length, 1);
  await a.controller.restoreHistory(history[0].id);
  assert.equal(a.server.documents.get('a').revision, 3);
  assert.equal(a.server.documents.get('a').data.profile.background, 'local');
  assert.equal(a.store.backups[0].profile.background, 'S2');
  assert.equal((await a.store.loadBundle()).sync.editSeq, 3);
});

test('當前雲端版本較新時，還原舊歷史也不能改本機或上傳', async () => {
  const a = setup(); await a.controller.sync(); await a.store.save(state('S2')); await a.controller.sync();
  const history = await a.controller.listHistory();
  const before = await a.store.loadBundle(); a.server.documents.get('a').schema_version = SCHEMA_VERSION + 1;
  await a.controller.restoreHistory(history[0].id);
  assert.deepEqual(await a.store.loadBundle(), before);
  assert.equal(a.store.backups.length, 0); assert.equal(a.server.calls.upload.length, 2);
  assert.equal(a.controller.getSnapshot().status, '請更新 App');
});

test('已同步匯入舊 JSON 保留綁定與依據，雲端已變則衝突', async () => {
  const a = setup(); await a.controller.sync();
  const imported = { ...state('old JSON'), sync: { accountId: 'b', baseRevision: 100 } };
  imported.meta.cloudRevision = 100; imported.meta.syncStatus = 'synced';
  await a.store.importJSON(JSON.stringify(imported));
  a.server.publish('a', 'new remote', 2); await a.controller.sync();
  const local = await a.store.loadBundle();
  assert.equal(local.sync.accountId, 'a'); assert.equal(local.sync.baseRevision, 1);
  assert.equal(local.state.meta.cloudRevision, null); assert.equal(local.state.sync, undefined);
  assert.equal(a.controller.getSnapshot().status, '衝突');
});

test('第 21 次上傳後保留 20 版，衝突副本另外保留 20 版（假伺服器契約）', async () => {
  const a = setup(); await a.controller.sync();
  for (let n = 2; n <= 22; n++) { await a.store.save(state(`v${n}`)); await a.controller.sync(); }
  assert.equal(a.server.documents.get('a').revision, 22);
  assert.equal(a.server.histories.get('a').filter(value => value.kind === 'normal').length, 20);
  for (let n = 0; n < 21; n++) await a.api.saveConflict(22, state(`conflict${n}`));
  assert.equal(a.server.histories.get('a').filter(value => value.kind === 'normal').length, 20);
  assert.equal(a.server.histories.get('a').filter(value => value.kind === 'conflict').length, 20);
});

test('P314：雲端沒有變動時只讀版本資訊，不下載整份資料', async () => {
  const a = setup(); await a.controller.start();
  const server = a.server;
  assert.ok(server.documents.get('a'), '第一次上傳完成');
  const reads = server.calls.read, metas = server.calls.meta;
  await a.controller.sync(); await a.controller.sync();
  assert.equal(server.calls.read, reads, '沒有變動不應下載整份');
  assert.ok(server.calls.meta >= metas + 2);
  await a.store.save(state('second')); await a.controller.sync();
  assert.equal(server.calls.read, reads, '只有本機修改時直接上傳，不需下載整份');
  const b = setup({ store: memoryStore('default'), server }); await b.controller.start();
  assert.equal((await b.store.loadBundle()).state.profile.background, 'second');
  assert.ok(server.calls.read > reads, '另一台裝置需要下載時才讀整份');
});

// 行為和瀏覽器的 Web Locks 相同：同名的鎖一次只給一個，其餘依序等。
function fakeLocks() {
  let queue = Promise.resolve();
  return { request(name, options, operation) {
    const run = queue.then(() => { options.signal.throwIfAborted(); return operation(); });
    queue = run.catch(() => {});
    return run;
  } };
}

test('R4 兩個分頁同時同步 20 次：假衝突 0 次，內容只上傳一次', async () => {
  const locks = fakeLocks(), lock = operation => withSyncLock(operation, locks);
  const store = memoryStore('local', { editSeq: 1 }), server = fakeServer();
  // 兩個分頁的上傳編號不同，和真實情況一樣。
  const [a, b] = ['a', 'b'].map(tab => { let n = 0; return setup({ store, server, lock, newUploadId: () => `${tab}-${++n}` }); });
  // 每次往返的等待長短不一，兩頁的步驟會以各種順序交錯。
  let step = 0;
  const wander = async () => { for (let n = step++ * 7 % 5; n > 0; n--) await nextTurn(); };
  server.beforeRead = server.afterRead = server.beforeUpload = server.afterUpload = store.beforeAtomic = wander;
  for (let i = 0; i < 20; i++) {
    await store.save(state(`第 ${i} 次`));
    await Promise.all([a.controller.sync(), b.controller.sync()]);
    assert.equal(server.documents.get('a').data.profile.background, `第 ${i} 次`);
  }
  for (const tab of [a, b]) {
    assert.deepEqual(tab.events.conflicts.filter(Boolean), []);
    assert.equal(tab.controller.getSnapshot().status, '已同步');
  }
  assert.equal(server.calls.upload.length, 20);
  assert.equal(server.documents.get('a').revision, 20);
});

test('R4 有同步鎖時，其他裝置先上傳仍要二選一；一頁選好後另一頁收起選項', async () => {
  const locks = fakeLocks(), lock = operation => withSyncLock(operation, locks);
  const store = memoryStore('local', { editSeq: 1 }), server = fakeServer();
  server.publish('a', '另一台裝置', 1);
  const [a, b] = ['a', 'b'].map(tab => { let n = 0; return setup({ store, server, lock, newUploadId: () => `${tab}-${++n}` }); });
  await Promise.all([a.controller.sync(), b.controller.sync()]);
  for (const tab of [a, b]) {
    assert.equal(tab.controller.getSnapshot().status, '衝突');
    assert.ok(tab.events.conflicts.at(-1));
  }
  assert.equal(server.documents.get('a').data.profile.background, '另一台裝置', '選擇前雲端不變');
  await a.controller.resolveConflict('local');
  assert.equal(server.documents.get('a').data.profile.background, 'local');
  Object.assign(b.api, { reloadSession: () => false, pendingGoogleSync: () => false });
  await b.controller.resume(false);
  assert.equal(b.events.conflicts.at(-1), null);
  assert.equal(b.controller.getSnapshot().status, '已同步');
});

test('R4 沒有 Web Locks 或等不到鎖時照常同步一次', async t => {
  let runs = 0;
  assert.equal(await withSyncLock(async () => ++runs, undefined), 1);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stuck = { request: (name, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason))) };
  const waiting = withSyncLock(async () => ++runs, stuck);
  t.mock.timers.tick(20000);
  assert.equal(await waiting, 2);
  // 拿到鎖之後的錯誤要照原樣丟出，不能再做第二次。
  await assert.rejects(withSyncLock(async () => { runs++; throw new Error('同步錯誤'); }, fakeLocks()), /同步錯誤/);
  assert.equal(runs, 3);
});

const serverBusy = () => new SyncRequestError('雲端請求失敗，請稍後再試。', 'REQUEST_FAILED', 503);
async function runRetry(a) { a.timers.flush(); await a.controller.sync({ retry: true }); }

test('R8 前兩次伺服器錯誤、第三次成功時最後顯示已同步', async () => {
  const a = setup();
  let failures = 2;
  a.server.beforeRead = () => { if (failures-- > 0) throw serverBusy(); };
  await a.controller.start();
  assert.equal(a.controller.getSnapshot().status, '失敗');
  assert.deepEqual(a.timers.delays, [10_000]);
  await runRetry(a);
  assert.equal(a.controller.getSnapshot().status, '失敗');
  assert.deepEqual(a.timers.delays, [10_000, 30_000]);
  await runRetry(a);
  assert.equal(a.controller.getSnapshot().status, '已同步');
  assert.equal(a.timers.entries.size, 0);
  assert.equal(a.server.calls.upload.length, 1);
});
test('R8 持續失敗最多自動重試三次，手動同步後重新計算', async () => {
  const a = setup();
  a.server.beforeRead = () => { throw serverBusy(); };
  await a.controller.start();
  for (let n = 0; n < 3; n++) await runRetry(a);
  assert.deepEqual(a.timers.delays, [10_000, 30_000, 120_000]);
  assert.equal(a.server.calls.meta, 4);
  assert.equal(a.timers.entries.size, 0);
  await a.controller.sync();
  assert.deepEqual(a.timers.delays, [10_000, 30_000, 120_000, 10_000]);
  assert.equal((await a.store.loadBundle()).sync.editSeq, 1);
});
test('R8 上傳回應遺失後重試，不會重複上傳', async () => {
  const a = setup();
  a.server.afterUpload = () => { a.server.afterUpload = null; throw serverBusy(); };
  await a.controller.start();
  assert.equal(a.controller.getSnapshot().status, '失敗');
  await runRetry(a);
  assert.equal(a.controller.getSnapshot().status, '已同步');
  assert.equal(a.server.calls.upload.length, 1);
});
test('R8 登入過期、容量已滿、格式不符不自動重試；登出後取消重試', async () => {
  for (const error of [
    new SyncRequestError('expired', 'AUTH_EXPIRED', 401),
    new SyncRequestError('滿了', 'DATA_TOO_LARGE', 400),
    new SyncRequestError('雲端回應無法讀取，請稍後再試。'),
  ]) {
    const a = setup();
    a.server.beforeRead = () => { throw error; };
    await a.controller.start();
    assert.equal(a.timers.entries.size, 0);
  }
  const a = setup();
  a.server.beforeRead = () => { throw serverBusy(); };
  await a.controller.start();
  assert.equal(a.timers.entries.size, 1);
  await a.controller.logout(true);
  assert.equal(a.timers.entries.size, 0);
});
test('R8 在背景時不重試', async () => {
  const a = setup({ visible: () => false });
  a.server.beforeRead = () => { throw serverBusy(); };
  await a.controller.start();
  const reads = a.server.calls.meta;
  a.timers.flush(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(a.server.calls.meta, reads);
});

test('P391 被登出後重開仍提醒重新登入；自己登出或沒登入過則不提醒', async () => {
  const synced = memoryStore('S1', { accountId: 'a', baseRevision: 1, editSeq: 1, syncedSeq: 1 });
  const reopened = setup({ store: synced, user: null }); await reopened.controller.sync();
  assert.equal(reopened.controller.getSnapshot().status, '需重新登入');
  await synced.save(state('S2')); await reopened.controller.sync();
  assert.equal(reopened.controller.getSnapshot().status, '需重新登入');
  await reopened.controller.verifyOTP('a@example.test', '123456');
  assert.notEqual(reopened.controller.getSnapshot().status, '需重新登入');
  await reopened.controller.logout(true); await reopened.controller.sync();
  assert.notEqual(reopened.controller.getSnapshot().status, '需重新登入');
  const never = setup({ user: null }); await never.controller.sync();
  assert.notEqual(never.controller.getSnapshot().status, '需重新登入');
});

test('P391 換帳號按取消會登出，並繼續提醒重新登入', async () => {
  const a = setup({ store: memoryStore('S1', { accountId: 'a', baseRevision: 1, editSeq: 1, syncedSeq: 1 }), user: 'b' });
  await a.controller.sync(); assert.equal(a.events.switches.at(-1).blocked, false);
  await a.controller.resolveAccountSwitch('cancel');
  assert.equal(a.api.getSession(), null);
  assert.equal(a.controller.getSnapshot().status, '需重新登入');
});

test('P391 登入到沒有雲端紀錄的帳號會標示，雲端有紀錄則不標示', async () => {
  for (const local of [memoryStore(), memoryStore('S1', { editSeq: 1 })]) {
    const a = setup({ store: local }); await a.controller.sync();
    assert.equal(a.controller.getSnapshot().emptyCloud, true);
    await a.controller.logout(true); assert.equal(a.controller.getSnapshot().emptyCloud, false);
  }
  const b = setup({ store: memoryStore() }); b.server.publish('a', 'cloud', 2); await b.controller.sync();
  assert.equal(b.controller.getSnapshot().emptyCloud, false);
});
