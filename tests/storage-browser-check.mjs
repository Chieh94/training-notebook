// 由 browser-check 將函式序列化後放進實際瀏覽器執行，不使用假 IndexedDB。
export async function runStorageChecks(format2) {
  const { openStore, exportJSON, initialSync, parseBackup, MAX_BACKUPS } = await import('./src/storage.mjs');
  const { createState, initializeActivePlan } = await import('./src/core.mjs');
  const { appendLibraryExercises } = await import('./src/library.mjs');
  const check = (value, message) => { if (!value) throw new Error(message); };
  const ordered = value => Array.isArray(value) ? value.map(ordered) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])])) : value;
  const same = (left, right, message) => check(JSON.stringify(ordered(left)) === JSON.stringify(ordered(right)), message);
  const name = `sync-storage-${crypto.randomUUID()}`;
  let store = await openStore(name);
  try {
    const initial = createState('2026-11-30');
    let bundle = await store.initialize(initial);
    check(bundle.sync.editSeq === 0 && bundle.sync.syncedSeq === 0, '新安裝必須為空');
    same((await store.initialize(createState('2026-12-01'))).state, initial, '重開不得覆蓋原資料');
    const first = { ...initial, profile: { ...initial.profile, background: '第一次本機修改' } };
    await store.save(first);
    let stale;
    try { await store.save(initial, { expectedState: initial }); } catch (error) { stale = error; }
    check(stale?.code === 'STALE_DOCUMENT', '另一分頁的修改會使舊處方確認失效');
    same(await store.load(), first, '過期處方不得覆寫較新的完整文件');
    bundle = await store.loadBundle();
    check(bundle.sync.editSeq === 1 && bundle.sync.syncedSeq === 0, '存檔增加編輯序號');
    await store.atomicSync({ editSeq: 1, accountId: null }, { sync: {
      accountId: 'account-a', baseRevision: 7, syncedSeq: 1,
      inFlight: { uploadId: 'upload-a', editSeq: 1 },
    } });
    const second = { ...first, profile: { ...first.profile, background: '匯入 JSON 新內容' } };
    const foreign = { ...second, sync: { accountId: 'account-b', baseRevision: 99, editSeq: 0, syncedSeq: 0 } };
    await store.importJSON(JSON.stringify(foreign));
    bundle = await store.loadBundle();
    check(bundle.sync.accountId === 'account-a' && bundle.sync.baseRevision === 7, '匯入不得採用外來帳號或修訂');
    check(bundle.sync.editSeq === 2 && bundle.sync.syncedSeq === 1, '匯入建立待同步修改');
    same(bundle.sync.inFlight, { uploadId: 'upload-a', editSeq: 1 }, '匯入不得遺失在途上傳');
    same((await store.listBackups())[0].state, first, '匯入先保留恢復副本');
    const before = structuredClone(bundle);
    const backupCount = (await store.listBackups()).length;
    let outcome = await store.atomicSync({ editSeq: 1 }, { state: initial, backup: true, sync: { syncedSeq: 1 } });
    check(outcome === null, '下載途中新增本機修改，舊序號必須拒絕');
    same(await store.loadBundle(), before, '舊下載結果不得改本機');
    check((await store.listBackups()).length === backupCount, '拒絕的下載不新增副本');
    outcome = await store.atomicSync({ editSeq: 2 }, { state: initial, backup: true, sync: { syncedSeq: 2 } }, () => false);
    check(outcome === null, '帳號已切換，舊請求必須拒絕');
    same(await store.loadBundle(), before, '帳號 guard 失敗不得改本機');
    let guardCalls = 0;
    outcome = await store.atomicSync({ editSeq: 2 }, { sync: { baseRevision: 8, syncedSeq: 2, inFlight: null } }, () => ++guardCalls === 1);
    check(outcome === null && guardCalls >= 2, '讀取時帳號相同但寫入完成前切換，仍須回滾');
    same(await store.loadBundle(), before, '寫入完成前 guard 失敗不得留下新同步基準');
    const originalPut = IDBObjectStore.prototype.put;
    let metadataRejected = false;
    try {
      IDBObjectStore.prototype.put = function (...args) {
        const request = originalPut.apply(this, args);
        if (this.name === 'documents') this.transaction.abort();
        return request;
      };
      await store.atomicSync({ editSeq: 2 }, { sync: { baseRevision: 8, syncedSeq: 2, inFlight: null } });
    } catch { metadataRejected = true; }
    finally { IDBObjectStore.prototype.put = originalPut; }
    check(metadataRejected, '同步資訊交易 abort 必須回報失敗');
    same(await store.loadBundle(), before, 'metadata abort 保留原修訂與在途資訊，供重試辨識');
    const originalAdd = IDBObjectStore.prototype.add;
    let rejected = false;
    try {
      IDBObjectStore.prototype.add = function (...args) {
        if (this.name === 'backups') throw new DOMException('模擬恢復副本寫入失敗', 'QuotaExceededError');
        return originalAdd.apply(this, args);
      };
      await store.atomicSync({ editSeq: 2 }, { state: initial, backup: true, sync: { baseRevision: 8, syncedSeq: 2, inFlight: null } });
    } catch { rejected = true; }
    finally { IDBObjectStore.prototype.add = originalAdd; }
    check(rejected, '恢復副本失敗必須回報錯誤');
    same(await store.loadBundle(), before, '恢復副本失敗必須回滾資料與同步資訊');
    check((await store.listBackups()).length === backupCount, '失敗交易不留下半份副本');
    guardCalls = 0;
    const replaced = await store.atomicSync({ accountId: 'account-a', editSeq: 2 }, {
      state: initial, backup: true, sync: { baseRevision: 8, syncedSeq: 2, inFlight: null, lastSyncedAt: '2026-12-01T00:00:00.000Z' },
    }, () => { guardCalls++; return true; });
    check(guardCalls >= 3, '讀取、寫入及交回結果皆檢查帳號 guard');
    check(replaced.sync.editSeq === 2 && replaced.sync.syncedSeq === 2 && replaced.sync.baseRevision === 8, '下載資料與已同步序號一起更新');
    same(replaced.state, initial, '下載資料已取代');
    const recovery = (await store.listBackups())[0];
    same(recovery.state, second, '取代前原資料可找回');
    store.close(); store = await openStore(name);
    same(await store.loadBundle(), replaced, '重開仍保留資料與同步資訊');
    await store.restoreBackup(recovery.id);
    const restored = await store.loadBundle();
    same(restored.state, second, '可還原下載前內容');
    check(restored.sync.editSeq === 3 && restored.sync.syncedSeq === 2 && restored.sync.baseRevision === 8, '還原必須是新修改且保留雲端基準');
    check(!exportJSON(restored.state).includes('baseRevision'), 'JSON 不輸出裝置同步資訊');
    // P301：連續取代 25 次，只留最近 20 份；最新一份是最後一次取代前的內容。
    for (let i = 0; i < 25; i++) {
      await store.importJSON(JSON.stringify({ ...second, profile: { ...second.profile, background: `第 ${i} 次匯入` } }));
    }
    const kept = await store.listBackups();
    check(kept.length === MAX_BACKUPS, `自動備份只留 ${MAX_BACKUPS} 份，實際 ${kept.length}`);
    check(kept[0].state.profile.background === '第 23 次匯入', '最新的備份保留');
    check(kept.every((backup, i) => i === 0 || backup.id < kept[i - 1].id), '刪掉的是最舊的備份');
  } finally { store.close(); }
  format2.profile.background = '升級前既有資料，零筆訓練';
  format2.profile.question = '舊提問，請保留原文。';
  format2.schemaVersion = 2;
  delete format2.bodyweights;
  for (const field of ['height', 'birthYear', 'sex', 'bodyFat', 'setPresets', 'trainingGoal']) delete format2.profile[field];
  format2.exercises = format2.exercises.filter(move => !move.id.startsWith('library-'));
  for (const move of format2.exercises) {
    delete move.trackRack;
    if (move.id === 'exercise-11') move.weightBasis = 'barbell';
    if (['exercise-4', 'exercise-6'].includes(move.id)) move.weightBasis = 'added';
  }
  const format3 = { ...structuredClone(format2), schemaVersion: 3, exercises: appendLibraryExercises(format2.exercises, { legacy: true }) };
  const format4 = structuredClone(format3);
  format4.schemaVersion = 4;
  format4.bodyweights = [];
  Object.assign(format4.profile, { height: null, sex: null, birthYear: null, bodyFat: null });
  const legacy = parseBackup(JSON.stringify(format4));
  const today = () => '2026-12-01';
  const adopted = initializeActivePlan(legacy, today());
  same(adopted.programs.slice(0,-1),legacy.programs,'器材與角色合併為一筆新版，保留原始課表');
  const current=adopted.programs.find(program=>program.id===adopted.currentProgramId);
  const carry=current.days.flatMap(day=>day.items).find(card=>card.exerciseId==='exercise-14');
  check(carry.loadEquipment.id==='library-core-14' && carry.progressionSince===current.id,'舊壺鈴與升降重角色指向同一版');
  check(!legacy.profile.trainingGoal && legacy.profile.background === format2.profile.background && legacy.profile.question === format2.profile.question,
    '目標初始空白，舊背景和提問保留原文');
  check(legacy.schemaVersion === 5 && legacy.exercises.length === format4.exercises.length + 2, '舊資料逐版升級只加兩個握法');
  check(legacy.exercises.find(move => move.id === 'exercise-6').weightBasis === 'added', '舊引體保留額外負重');
  const v6 = structuredClone(format2);
  v6.schemaVersion = 1;
  v6.profile = { background: legacy.profile.background, question: legacy.profile.question, unit: 'kg' };
  for (const move of v6.exercises) { delete move.note; delete move.restSeconds; }
  const seedOldStore = (dbName, record, backup) => new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('documents', { keyPath: 'key' });
      request.result.createObjectStore('backups', { keyPath: 'id', autoIncrement: true });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(['documents', 'backups'], 'readwrite');
      transaction.objectStore('documents').put({ key: 'current', ...record });
      if (backup) transaction.objectStore('backups').add({ createdAt: '2026-11-29T10:00:00Z', state: backup });
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  });
  const readStoredDocument = dbName => new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('documents');
      const current = transaction.objectStore('documents').get('current');
      transaction.oncomplete = () => { db.close(); resolve(current.result); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  });
  const damaged = structuredClone(format4);
  damaged.profile.height = 10;
  const damagedName = `sync-storage-v4-damaged-${crypto.randomUUID()}`;
  const damagedRecord = { state: damaged, sync: initialSync(damaged, true) };
  await seedOldStore(damagedName, damagedRecord);
  const damagedStore = await openStore(damagedName);
  let upgradeRefused = false;
  try { await damagedStore.initialize(createState('2026-12-01')); } catch { upgradeRefused = true; }
  finally { damagedStore.close(); }
  check(upgradeRefused, '損壞的格式 4 拒絕原地升版');
  same(await readStoredDocument(damagedName), { key: 'current', ...damagedRecord }, '升版失敗時原資料與同步序號保持完整');
  const legacyName = `sync-storage-legacy-${crypto.randomUUID()}`;
  await seedOldStore(legacyName, { state: v6 });
  const oldStore = await openStore(legacyName, today);
  try {
    const migrated = await oldStore.initialize(createState('2026-12-01'));
    same(migrated.state, adopted, '升級保留舊課表並追加補值版本');
    check(migrated.sync.editSeq === 2 && migrated.sync.syncedSeq === 0, '既有本機資料與新增的角色修訂都待同步');
    check((await oldStore.initialize(createState(today()))).sync.editSeq === 2, '重開同一份資料不再補值');
  } finally { oldStore.close(); }

  for (const [old, editSeq] of [[format2, 5], [format2, 6], [format3, 5], [format3, 6], [format4, 5], [format4, 6]]) {
    const dbName = `sync-storage-v${old.schemaVersion}-${crypto.randomUUID()}`;
    const sync = { ...initialSync(old), accountId: 'owner', baseRevision: 8, syncedSeq: 5, editSeq,
      inFlight: editSeq > 5 ? { uploadId: 'old-upload', editSeq } : null };
    await seedOldStore(dbName, { state: old, sync }, old);
    let device = await openStore(dbName, today);
    try {
      const upgraded = await device.initialize(createState('2026-12-01'));
      const migratedSync = { ...sync, editSeq: editSeq + 1, ...(editSeq === sync.syncedSeq ? { progressionBackfillOnly: true } : {}) };
      same(upgraded, { state: adopted, sync: migratedSync }, '舊格式開啟時在 r8 之上保留待傳角色修訂');
      same(await readStoredDocument(dbName), { key: 'current', state: adopted, sync: migratedSync }, '角色、帳號、在途編號與編輯序號一併寫入');
      const modified = structuredClone(upgraded.state);
      modified.exercises.find(e => e.name === '地板臥推').name = '我的地板臥推';
      modified.exercises = modified.exercises.filter(e => e.name !== '暫停臥推');
      modified.profile.height = 175;
      modified.profile.trainingGoal = '維持力量與活動度';
      modified.bodyweights.push(
        { id: 'bw1', date: '2026-11-30', value: 80.7, createdAt: '2026-12-01T09:00:00Z' },
        { id: 'bw2', date: '2026-12-01', value: 80.5, createdAt: '2026-12-01T09:01:00Z' },
      );
      await device.importJSON(exportJSON(modified));
      device.close(); device = await openStore(dbName, today);
      const beforeInvalid = await device.loadBundle();
      same(beforeInvalid.state, modified, '格式 5 重開保留非空身體資料與自訂動作');
      check(beforeInvalid.sync.editSeq === migratedSync.editSeq + 1, '匯入另算一次修改');
      const invalid = structuredClone(modified);
      invalid.bodyweights[1].id = invalid.bodyweights[0].id;
      let refused = false;
      try { await device.importJSON(JSON.stringify(invalid)); } catch { refused = true; }
      check(refused, '損壞的身體資料必須拒絕匯入');
      same(await device.loadBundle(), beforeInvalid, '損壞的體重資料不可取代舊檔');
      await device.restoreBackup(1);
      same((await device.loadBundle()).state, adopted, '本機副本還原舊格式時補一次角色');
      await device.importJSON(JSON.stringify(old));
      const imported = await device.loadBundle();
      same(imported.state, adopted, 'JSON 匯入舊格式時補一次角色');
      check(imported.sync.editSeq === migratedSync.editSeq + 3 && imported.sync.baseRevision === 8, '還原與匯入各增加一次編輯，保留雲端修訂');
    } finally { device.close(); }
  }
  return true;
}
