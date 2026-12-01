// 由 browser-check 將函式序列化後放進實際瀏覽器執行，不使用假 IndexedDB。
export async function runStorageChecks() {
  const { openStore, exportJSON } = await import('./src/storage.mjs');
  const { createState } = await import('./src/core.mjs');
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
  } finally { store.close(); }
  const legacyName = `sync-storage-legacy-${crypto.randomUUID()}`;
  const legacy = createState('2026-11-23');
  legacy.profile.background = '升級前既有資料，零筆訓練';
  const v6 = structuredClone(legacy);
  v6.schemaVersion = 1;
  v6.profile = { background: legacy.profile.background, question: legacy.profile.question, unit: 'kg' };
  for (const move of v6.exercises) { delete move.note; delete move.restSeconds; }
  await new Promise((resolve, reject) => {
    const request = indexedDB.open(legacyName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('documents', { keyPath: 'key' });
      request.result.createObjectStore('backups', { keyPath: 'id', autoIncrement: true });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('documents', 'readwrite');
      transaction.objectStore('documents').put({ key: 'current', state: v6 });
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  });
  const oldStore = await openStore(legacyName);
  try {
    const migrated = await oldStore.initialize(createState('2026-12-01'));
    same(migrated.state, legacy, '升級保留既有資料');
    check(migrated.sync.editSeq === 1 && migrated.sync.syncedSeq === 0, '舊資料即使零筆訓練也不是空裝置');
    check((await oldStore.loadBundle()).sync.editSeq === 1, '遷移只增加一次序號');
  } finally { oldStore.close(); }
  return true;
}
