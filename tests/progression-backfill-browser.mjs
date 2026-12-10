import assert from 'node:assert/strict';
import { currentProgram, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
import { uninitializedPlan, WEEK } from './fixtures.mjs';

// Serialized by the browser harness. All devices use real IndexedDB and one in-memory server.
export async function backfillDevices(old) {
  const { openStore, exportJSON } = await import('./src/storage.mjs');
  const { createState, currentProgram, saveProgramDraft } = await import('./src/core.mjs');
  const { createSyncController } = await import('./src/sync.mjs');
  const expect = (ok, message) => { if (!ok) throw new Error(message); };
  const name = () => 'p257-' + crypto.randomUUID();
  const stores = [], controllers = [];
  const history = structuredClone(old);
  const row = (data, revision, upload_id) => ({ data, schema_version: data.schemaVersion, revision, upload_id,
    updated_at: '2026-12-09T00:00:00Z', session_count: data.sessions.length });
  let cloud = row(old, 1, 'initial'), uploads = 0;
  const api = { getSession: () => ({ user: { id: 'owner' } }), readCloud: async () => structuredClone(cloud),
    getHistory: async () => row(history, 1, 'initial'),
    async upload(base, data, uploadId) {
      if (base !== cloud.revision) return { status: 'conflict' };
      uploads++;
      cloud = row(data, base + 1, uploadId);
      return { status: 'ok', revision: cloud.revision, upload_id: uploadId };
    } };
  async function device(date, dbName = name()) {
    const store = await openStore(dbName, () => date);
    stores.push(store);
    const controller = createSyncController({ store, api, createDefaultState: () => createState(date), online: () => true });
    controllers.push(controller);
    return { store, controller, dbName };
  }
  async function seed(device) {
    await device.store.save(old);
    await device.store.atomicSync({ editSeq: 1 }, { sync: { accountId: 'owner', baseRevision: 1, syncedSeq: 1 } });
  }
  try {
    const a = await device('2026-12-08'), b = await device('2026-12-09'), edited = await device('2026-12-09');
    for (const d of [a, b, edited]) await seed(d);
    const secondTab = await device('2026-12-08', a.dbName);
    const put = IDBObjectStore.prototype.put;
    let failed = false;
    try {
      IDBObjectStore.prototype.put = function (...args) {
        const request = put.apply(this, args);
        if (this.name === 'documents') this.transaction.abort();
        return request;
      };
      await a.store.initialize(createState('2026-12-09'));
    } catch { failed = true; }
    finally { IDBObjectStore.prototype.put = put; }
    const original = await a.store.loadBundle();
    expect(failed && original.sync.editSeq === 1 && !original.state.profile.progressionRolesInitialized, '寫入失敗應全部回滾');
    const start = d => d.store.initialize(createState('2026-12-09'));
    const [first, second] = await Promise.all([start(a), start(secondTab)]);
    expect(first.sync.editSeq === 2 && second.sync.editSeq === 2 && first.state.programs.length === 2 &&
      exportJSON(first.state) === exportJSON(second.state), '兩分頁重試應共用唯一一次修訂');
    const offline = await start(b);
    await start(edited);
    expect(offline.sync.progressionBackfillOnly === true, '離線的純補值應記錄來源');
    expect(currentProgram(offline.state).effectiveDate !== currentProgram(first.state).effectiveDate, '兩台獨立離線產生不同的修訂');
    const actualEdit = await edited.store.load();
    actualEdit.profile.background = '離線自行修改';
    await edited.store.save(actualEdit);
    expect(await a.controller.sync(), '第一台應上傳補值');
    expect(uploads === 1 && cloud.revision === 2, '第一台應只上傳一次');
    expect(await b.controller.sync(), '第二台應採用雲端修訂');
    const adopted = await b.store.loadBundle();
    expect(uploads === 1 && adopted.state.programs.length === 2 && exportJSON(adopted.state) === exportJSON(first.state) &&
      adopted.sync.editSeq === adopted.sync.syncedSeq && !adopted.sync.progressionBackfillOnly, '兩台純補值應收斂，沒有第二版或第二次上傳');
    await edited.controller.sync();
    expect(edited.controller.getSnapshot().status === '衝突' && (await edited.store.load()).profile.background === '離線自行修改',
      '另有本人修改時保留衝突與本機內容');
    const days = structuredClone(currentProgram(adopted.state).days);
    delete days[1].items[3].progression;
    await b.store.save(saveProgramDraft(adopted.state, days, '2026-12-09'), { expectedState: adopted.state });
    expect(await b.controller.sync() && await a.controller.sync(), '手動停用可同步');
    const reopened = await start(a);
    expect(!currentProgram(reopened.state).days[1].items[3].progression && reopened.state.programs.length === 3, '重開與跨裝置取回應保留手動停用');
    await a.controller.restoreHistory('old');
    expect(cloud.revision === 4 && cloud.data.profile.progressionRolesInitialized && cloud.data.programs.length === 2,
      '取回標記前的雲端歷史，在同一次手動還原補角色並同步');
    return true;
  } finally {
    for (const controller of controllers) controller.dispose();
    for (const store of stores) store.close();
  }
}

export async function checkBackfill({ check, evaluate, send, waitFor, click, fill, saved, readState }) {
  const original = await readState();
  const load = async state => {
    await evaluate(`(async()=>{const store=await (await import('./src/storage.mjs')).openStore();
      try {await store.save(${JSON.stringify(state)});} finally {store.close();}})()`);
    await reload();
  };
  const reload = async () => { await send('Page.reload'); await waitFor("document.querySelector('#start-form')"); };
  const outcome = () => evaluate(`(async()=>{const core=await import('./src/core.mjs');
    const store=await (await import('./src/storage.mjs')).openStore();
    try {const data=await store.load(); const item=core.currentProgram(data).days[1].items[0];
      const r=core.currentProgression(data,2,item.id,core.localDate()).result;
      return [r.successes,r.action,r.choices[0]?.load ?? null];} finally {store.close();}})()`);
  function benchWorkout(state, date, rpe) {
    const session = startSession(state, 2, date);
    session.rows = session.rows.map(row => updateRow(row, { rpe }, true));
    return saveSession(state, { ...session, ended: true });
  }
  try {
    await check('P257／258 舊課表開 App 補一版、六主項正確、臥推兩場成功 2 並顯示 82.5 kg，手停後重開', async () => {
      const old = benchWorkout(benchWorkout(uninitializedPlan(), WEEK, 7), '2026-11-24', 7);
      await load(old);
      const data = await readState(), plan = currentProgram(data);
      assert.equal(data.schemaVersion, 19);
      assert.equal(data.profile.progressionRolesInitialized, true);
      assert.equal(data.programs.length, old.programs.length + 1);
      assert.deepEqual(data.programs.slice(0, -1), old.programs);
      assert.deepEqual(data.sessions, old.sessions);
      const mains = new Set(['低背槓深蹲','羅馬尼亞硬舉','槓鈴臥推','硬舉','安德森前蹲','槓鈴站姿肩推']);
      const observed = new Set();
      for (const day of plan.days) for (const item of day.items) {
        const name = data.exercises.find(move => move.id === item.exerciseId).name;
        assert.equal(item.progression.role, mains.has(name) ? 'main' : 'accessory');
        if (item.progression.role === 'main') observed.add(name);
      }
      assert.deepEqual(observed, mains);
      assert.deepEqual(await outcome(), [2, 'increase', 82.5]);
      await click('[data-tab=plan]'); await click('[data-action=select-plan-day][data-day="2"]');
      const [bench,,, row] = plan.days[1].items;
      assert.match(await evaluate(`document.querySelector('[data-item="${bench.id}"] .plan-suggestion').textContent`), /82\.5/);
      const rowCard=`[data-item="${row.id}"]`;
      await click(rowCard+' .plan-menu summary'); await click(rowCard+' [data-action=progression-preferences]');
      await click('#exercise-dialog [data-action=progression-item]');
      await fill('[name=progressionRole]', 'off'); await click('#progression-form [type=submit]');
      await click('[data-action=save-plan]'); await saved(); await reload();
      assert.equal(currentProgram(await readState()).days[1].items[3].progression, undefined);
    });
    await check('P258 舊臥推 75→80 kg、RPE 8.5，啟用當下只計成功 1 次並維持', async () => {
      const old = uninitializedPlan();
      currentProgram(old).days[1].items[0].sets.forEach(set => { set.weight = 75; });
      let state = benchWorkout(old, WEEK, 8.5);
      const days = structuredClone(currentProgram(state).days);
      days[1].items[0].sets.forEach(set => { set.weight = 80; });
      state = benchWorkout(reviseProgram(state, days, '2026-11-24'), '2026-11-25', 8.5);
      await load(state);
      assert.deepEqual(await outcome(), [1, 'hold', null]);
    });
    await check('P257 全域原關，取消仍待補；按儲存才將標記與全日草稿合成一版，設定顯示定稿說明', async () => {
      const off = uninitializedPlan(); currentProgram(off).progressionDefaults.enabled = false;
      await load(off);
      const toggle = '[name=progressionEnabled]';
      const open = async () => { await click('[data-tab=profile]'); await click('[data-action=progression-defaults]'); };
      await open(); await click(toggle);
      assert.equal(await evaluate("document.querySelector('#progression-switch-hint .when-on').innerText"),
        '新加入課表的卡預設啟用。只評估已排入練習課表且啟用的卡。');
      await click('#progression-form [data-action=close-dialog]');
      assert.deepEqual(await readState(), off);
      await open(); await click(toggle); await click('#progression-form [type=submit]');
      assert.equal((await readState()).profile.progressionRolesInitialized, undefined);
      await click('[data-action=save-plan]'); await saved(); await reload();
      const after = await readState();
      assert.equal(after.profile.progressionRolesInitialized, true);
      assert.equal(after.programs.length, 2);
      assert.deepEqual(currentProgram(after).days[1].items.map(card => card.progression.role), ['main','accessory','accessory','accessory']);
    });
    await check('P257 IndexedDB 失敗重試、雙分頁、雙裝置離線補值、手停同步及歷史還原', async () => {
      assert.equal(await evaluate(`(${backfillDevices.toString()})(${JSON.stringify(uninitializedPlan())})`), true);
    });
  } finally { await load(original); }
}
