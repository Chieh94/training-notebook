import { parseBackup, exportJSON } from './storage.mjs';
import { SCHEMA_VERSION } from './core.mjs';
import { compareStates } from './differences.mjs';
import { SyncRequestError, StaleRequestError } from './supabase.mjs';

export const pendingChanges = sync => sync.editSeq > sync.syncedSeq;
export const sessionCount = state => state.sessions.filter(session => session.counted).length;
export function decideSync(sync, cloud, accountId) {
  if (sync.accountId && sync.accountId !== accountId) return pendingChanges(sync) ? 'blocked-account' : 'switch-account';
  if (cloud && sync.inFlight?.uploadId === cloud.upload_id) return 'acknowledge';
  if (!sync.accountId) {
    if (!sync.editSeq) return cloud ? 'download' : 'empty';
    return cloud ? 'conflict' : 'upload';
  }
  const revision = cloud?.revision ?? 0;
  if (revision < sync.baseRevision) return 'invalid-revision';
  if (revision > sync.baseRevision) {
    if (sync.progressionBackfillOnly === true && sync.editSeq === sync.syncedSeq + 1 && cloud.data?.profile?.progressionRolesInitialized === true) return 'download';
    return pendingChanges(sync) ? 'conflict' : 'download';
  }
  return pendingChanges(sync) ? 'upload' : 'idle';
}
function readCloudData(row, formatError, supportedVersion) {
  if (row.schema_version > supportedVersion || row.data?.schemaVersion > supportedVersion) throw new SyncRequestError('請重新開啟 App 以更新。', 'APP_UPDATE');
  if (row.schema_version !== row.data?.schemaVersion) throw new SyncRequestError(formatError);
  try { return parseBackup(JSON.stringify(row.data)); }
  catch { throw new SyncRequestError(formatError); }
}
// P314：同步先只讀版本資訊，確定要下載或比對時才讀整份資料。
const META_KEYS = ['revision', 'upload_id', 'updated_at', 'session_count', 'schema_version'];
function checkedMeta(row, supportedVersion) {
  if (!row) return null;
  if (row.schema_version > supportedVersion) throw new SyncRequestError('請重新開啟 App 以更新。', 'APP_UPDATE');
  if (!Number.isSafeInteger(row.revision) || row.revision < 1 || !Number.isInteger(row.schema_version)
      || typeof row.updated_at !== 'string' || typeof row.upload_id !== 'string'
      || !Number.isInteger(row.session_count) || row.session_count < 0) throw new SyncRequestError('雲端資料格式不正確，本機資料未被取代。');
  return Object.fromEntries(META_KEYS.map(key => [key, row[key]]));
}
const META_ACTIONS = new Set(['idle', 'upload', 'acknowledge', 'empty', 'invalid-revision']);
export function checkedCloud(row, supportedVersion = SCHEMA_VERSION) {
  if (!row) return null;
  const data = readCloudData(row, '雲端資料格式不正確，本機資料未被取代。', supportedVersion);
  if (!Number.isSafeInteger(row.revision) || row.revision < 1
      || typeof row.updated_at !== 'string' || typeof row.upload_id !== 'string'
      || !Number.isInteger(row.session_count) || row.session_count < 0) throw new SyncRequestError('雲端資料格式不正確，本機資料未被取代。');
  return { ...row, data };
}
// 同一瀏覽器一次只讓一個分頁和雲端同步，避免兩分頁搶同一個修訂號而誤判成跨裝置衝突。
// 等太久（例如另一頁被系統凍結）就照常進行；雲端的修訂號檢查仍會擋下真正的衝突。
const LOCK_WAIT = 20000;
export async function withSyncLock(operation, locks = globalThis.navigator?.locks) {
  if (!locks?.request) return operation();
  let started = false;
  const waiting = new AbortController(), timer = setTimeout(() => waiting.abort(), LOCK_WAIT);
  try {
    return await locks.request('training-notebook-sync', { signal: waiting.signal }, () => { started = true; clearTimeout(timer); return operation(); });
  } catch (error) {
    if (started) throw error;
    return operation();
  } finally { clearTimeout(timer); }
}
// 寫入時核對：這份資料從讀取到現在都沒有別人改過。
const unchanged = ({ editSeq, accountId, baseRevision }) => ({ editSeq, accountId, baseRevision });
const localStatus = sync => sync.baseRevision > 0 && !pendingChanges(sync) ? '已同步' : '待同步';

// 暫時連不上時自動再試的間隔；用完後等下一次存檔、連網或手動同步。
export const RETRY_DELAYS = [10_000, 30_000, 120_000];

export function createSyncController({ store, api, createDefaultState, supportedVersion = SCHEMA_VERSION, beforeReplace = async () => {}, beforeLogout, onFirstLogin, onStatus = () => {}, onData = () => {}, onConflict = () => {}, onAccountSwitch = () => {}, now = () => new Date().toISOString(), newUploadId = () => crypto.randomUUID(), device = globalThis.navigator?.platform || '', timers = globalThis, online = () => globalThis.navigator?.onLine !== false, lock = withSyncLock, visible = () => !globalThis.document?.hidden } = {}) {
  let epoch = 0, disposed = false, debounce = null, operationQueue = Promise.resolve(), syncPromise = null, rerun = false, retries = 0;
  let conflict = null, accountSwitch = null;
  let view = { status: '待同步', lastSyncedAt: null, account: api.getSession()?.user || null, busy: false, error: null, emptyCloud: false };
  const accountId = () => api.getSession()?.user.id ?? null;
  const capture = () => ({ epoch, accountId: accountId() });
  let loginTask = null, confirmedLogin = null, bindingCheck, loginFinished, finishWaiting;
  const current = token => !disposed && token.epoch === epoch && token.accountId === accountId()
    && (!confirmedLogin || api.matchesStoredAccount?.(token.accountId) !== false);
  const guard = token => () => current(token);
  function trackLogin(task) {
    loginTask = task;
    if (task) loginFinished = new Promise(resolve => { finishWaiting = resolve; });
  }
  function closeLogin() {
    loginTask?.close();
    loginTask = null;
    confirmedLogin = null;
    finishWaiting?.();
    finishWaiting = loginFinished = null;
  }
  async function syncAfterLogin(task, beforeSync) {
    const login = { ...capture(), task, checkedBinding: false, written: false };
    if (task) {
      confirmedLogin = login;
      task.advance(25, 60);
    }
    try {
      await beforeSync();
      if (!current(login)) return;
      const completed = await sync();
      if (completed && confirmedLogin === login && login.written && current(login)) await task.finish();
      return completed;
    } finally {
      if (task && task === loginTask) closeLogin();
    }
  }
  function wroteLoginData(token) {
    if (token.login) {
      token.login.written = true;
      token.login.task.advance(90);
    }
  }
  function emit(patch = {}) { view = { ...view, ...patch, account: api.getSession()?.user || null }; onStatus(structuredClone(view)); }
  function clearConflict() { conflict = null; onConflict(null); }
  function clearSwitch() { accountSwitch = null; onAccountSwitch(null); }
  function syncSoon() { debounce = timers.setTimeout(() => { debounce = null; void sync(); }, 3000); }
  function cancelTimer() { if (debounce !== null) timers.clearTimeout(debounce); debounce = null; }
  // 登入過的裝置沒有登入、也不是使用者自己登出：重開後仍要提醒，新紀錄不會上傳。
  const needsLogin = sync => !accountId() && Boolean(sync.accountId) && api.signedOutByUser?.() === false;
  async function showLocalStatus(preserveError = false) {
    const token = capture();
    const bundle = await store.loadBundle();
    if (!current(token)) return;
    const kept = accountId() ? ['失敗', '衝突', '請更新 App'] : ['失敗', '衝突', '需重新登入', '請更新 App'];
    const status = needsLogin(bundle.sync) ? '需重新登入' : preserveError && kept.includes(view.status) ? view.status : localStatus(bundle.sync);
    emit({ status, lastSyncedAt: bundle.sync.lastSyncedAt, ...(!preserveError ? { error: null } : {}) });
  }
  function fail(error, token) {
    if (error.code === 'STALE_REQUEST' || token.epoch !== epoch || disposed) return;
    // 更新權杖失敗可由 client 先清登入；仍需顯示重新登入，而非忽略此錯誤。
    if (error.code === 'AUTH_EXPIRED') {
      closeLogin();
      epoch++; api.clearSession(); clearConflict(); clearSwitch();
      emit({ status: '需重新登入', error: '登入已過期，請重新登入。', busy: false });
    } else if (current(token)) emit({ status: error.code === 'APP_UPDATE' ? '請更新 App' : '失敗', willRetry: Boolean(error.transient), error: error instanceof SyncRequestError ? error.messageKey : '同步失敗，本機資料仍保留，請稍後再試。' });
  }
  function exclusive(operation) {
    const token = capture();
    const result = operationQueue.catch(() => {}).then(async () => {
      if (!current(token)) return null;
      emit({ busy: true });
      try { return await lock(() => current(token) ? operation(token) : null); }
      catch (error) { fail(error, token); return null; }
      finally { if (token.epoch === epoch && !disposed) emit({ busy: false }); }
    });
    operationQueue = result;
    return result;
  }
  function retryLater(error, token) {
    if (!error.transient || !current(token) || retries >= RETRY_DELAYS.length) return;
    debounce = timers.setTimeout(() => {
      debounce = null;
      // 背景不重試；回到前景時會重新核對雲端。
      if (visible()) void sync({ retry: true });
    }, RETRY_DELAYS[retries++]);
  }
  async function readCloud(token) {
    const cloud = await api.readCloud();
    if (!current(token)) throw new StaleRequestError();
    return checkedCloud(cloud, supportedVersion);
  }
  async function readCloudMeta(token) {
    const meta = await (api.readCloudMeta ? api.readCloudMeta() : api.readCloud());
    if (!current(token)) throw new StaleRequestError();
    return checkedMeta(meta, supportedVersion);
  }
  function presentConflict(bundle, cloud, token) {
    if (!current(token)) return;
    conflict = { token, cloud, localSeq: bundle.sync.editSeq };
    emit({ status: '衝突', error: null, lastSyncedAt: bundle.sync.lastSyncedAt });
    onConflict({ local: { modifiedAt: bundle.sync.modifiedAt, sessionCount: sessionCount(bundle.state) }, cloud: structuredClone(cloud), differences: compareStates(bundle.state, cloud.data) });
  }
  function presentSwitch(bundle, cloud, token) {
    if (!current(token)) return;
    const blocked = pendingChanges(bundle.sync);
    accountSwitch = { token, cloud, localSeq: bundle.sync.editSeq };
    emit({ status: blocked ? '待同步' : localStatus(bundle.sync), error: blocked ? '這台有原帳號還沒上傳的修改，請先用原帳號登入同步。' : null });
    onAccountSwitch({ blocked, cloud: structuredClone(cloud), accountId: token.accountId, boundAccountId: bundle.sync.accountId });
  }
  function showSynced(sync, token) {
    emit({ status: localStatus(sync), lastSyncedAt: sync.lastSyncedAt, error: null });
    wroteLoginData(token);
  }
  async function acknowledge(bundle, cloud, token) {
    const result = await store.atomicSync({ accountId: bundle.sync.accountId, baseRevision: bundle.sync.baseRevision, inFlightUploadId: bundle.sync.inFlight.uploadId }, { sync: { accountId: token.accountId, baseRevision: cloud.revision, syncedSeq: bundle.sync.inFlight.editSeq, inFlight: null, lastSyncedAt: now() } }, guard(token));
    if (!current(token)) return false;
    if (!result) return true;
    clearConflict();
    showSynced(result.sync, token);
    return pendingChanges(result.sync);
  }
  async function replacementGuard(token) {
    let localGuard;
    try { localGuard = await beforeReplace(); }
    catch (error) { throw new SyncRequestError(error.message || '請先儲存目前的修改，再同步。'); }
    return () => current(token) && (typeof localGuard !== 'function' || localGuard());
  }
  async function replace(bundle, cloud, token, extraSync = {}) {
    const canReplace = await replacementGuard(token);
    if (!current(token)) return false;
    const result = await store.atomicSync(unchanged(bundle.sync), { state: cloud.data, backup: true, sync: { accountId: token.accountId, baseRevision: cloud.revision, syncedSeq: bundle.sync.editSeq, inFlight: null, lastSyncedAt: now(), modifiedAt: cloud.updated_at, ...extraSync } }, canReplace);
    if (!current(token)) return false;
    if (!result) return true;
    clearConflict(); clearSwitch(); onData(result.state);
    showSynced(result.sync, token);
    if (pendingChanges(result.sync)) rerun = true;
    return false;
  }
  async function upload(bundle, baseRevision, token) {
    if (bundle.sync.accountId && bundle.sync.accountId !== token.accountId) throw new StaleRequestError();
    const uploadId = newUploadId();
    const marked = await store.atomicSync(unchanged(bundle.sync), { sync: { accountId: token.accountId, inFlight: { uploadId, editSeq: bundle.sync.editSeq } } }, guard(token));
    if (!current(token)) return false;
    if (!marked) return true;
    const response = await api.upload(baseRevision, JSON.parse(exportJSON(marked.state, { compact: true })), uploadId, device);
    if (!current(token)) return false;
    if (response?.status === 'conflict') {
      const cloud = await readCloud(token);
      const latest = await store.loadBundle();
      if (!cloud) throw new SyncRequestError('雲端修訂號不一致，本機資料仍保留。');
      // 另一個分頁剛完成同步時本機基底已前進，重新判斷即可。
      if (latest.sync.baseRevision !== marked.sync.baseRevision) return true;
      if (latest.sync.progressionBackfillOnly && decideSync(latest.sync, cloud, token.accountId) === 'download') return true;
      presentConflict(latest, cloud, token); return false;
    }
    if (response?.status !== 'ok' || !Number.isSafeInteger(response.revision) || response.revision !== baseRevision + 1 || response.upload_id !== uploadId) throw new SyncRequestError('上傳回應不完整，稍後會重新核對雲端。');
    const result = await store.atomicSync({ accountId: token.accountId, baseRevision: marked.sync.baseRevision, inFlightUploadId: uploadId }, { sync: { baseRevision: response.revision, syncedSeq: marked.sync.editSeq, inFlight: null, lastSyncedAt: now() } }, guard(token));
    if (!current(token)) return false;
    if (!result) return true;
    clearConflict();
    showSynced(result.sync, token);
    return pendingChanges(result.sync);
  }
  async function step(token) {
    if (!token.accountId || !online()) { await showLocalStatus(true); return null; }
    // 讀雲端之前記下編輯序號；讀取期間的本機新增不能被下載覆蓋。
    const bundle = await store.loadBundle();
    if (!current(token)) return false;
    // A second tab may already have linked this device during authentication.
    if (token.login && !token.login.checkedBinding) {
      token.login.checkedBinding = true;
      if (bundle.sync.accountId) {
        token.login.task.close();
        confirmedLogin = token.login = null;
      }
    }
    if (bundle.sync.accountId && bundle.sync.accountId !== token.accountId && pendingChanges(bundle.sync)) {
      presentSwitch(bundle, null, token); return false;
    }
    let cloud = await readCloudMeta(token);
    if (!current(token)) return false;
    let action = decideSync(bundle.sync, cloud, token.accountId);
    if (!META_ACTIONS.has(action)) {
      cloud = await readCloud(token);
      if (!current(token)) return false;
      action = decideSync(bundle.sync, cloud, token.accountId);
    }
    token.login?.task.advance(60, 90);
    switch (action) {
      case 'blocked-account': case 'switch-account': presentSwitch(bundle, cloud, token); return false;
      case 'acknowledge': return acknowledge(bundle, cloud, token);
      case 'download': return replace(bundle, cloud, token);
      case 'upload':
        // 登入時雲端是空的：上傳後仍說明，用錯帳號的人才看得到。
        if (!cloud) emit({ emptyCloud: true });
        return upload(bundle, bundle.sync.baseRevision, token);
      case 'conflict': {
        const latest = await store.loadBundle();
        if (latest.sync.baseRevision !== bundle.sync.baseRevision) return true;
        presentConflict(latest, cloud, token); return false;
      }
      case 'invalid-revision': throw new SyncRequestError('雲端修訂號比這台裝置舊，本機資料仍保留。');
      case 'empty': {
        const result = await store.atomicSync({ editSeq: 0, accountId: null }, { sync: { accountId: token.accountId } }, guard(token));
        if (!current(token)) return false;
        if (!result) return true;
        wroteLoginData(token);
        emit({ status: '待同步', error: null, lastSyncedAt: result.sync.lastSyncedAt, emptyCloud: true }); return false;
      }
      default: {
        const latest = await store.loadBundle();
        if (!current(token)) return false;
        clearConflict();
        emit({ status: localStatus(latest.sync), error: null, lastSyncedAt: latest.sync.lastSyncedAt, emptyCloud: view.emptyCloud || !cloud });
        return pendingChanges(latest.sync);
      }
    }
  }
  function sync({ retry = false } = {}) {
    cancelTimer();
    if (!retry) retries = 0;
    if (syncPromise) { rerun = true; return syncPromise; }
    const result = exclusive(async token => {
      if (confirmedLogin && current(confirmedLogin)) token.login = confirmedLogin;
      let again = true, iterations = 0;
      while (current(token) && (again || rerun) && iterations++ < 20) {
        rerun = false;
        try { again = await step(token); }
        catch (error) { retryLater(error, token); throw error; }
        if (conflict || accountSwitch) break;
      }
      if (again && current(token) && !conflict && !accountSwitch) syncSoon();
      return again === false && !rerun && current(token) && !conflict && !accountSwitch;
    });
    syncPromise = result;
    result.finally(() => { if (syncPromise === result) syncPromise = null; }).catch(() => {});
    return result;
  }
  // 處理期間又有修改時，接著再同步一次。
  function syncAgain() { if (rerun) { rerun = false; return sync(); } }
  return {
    getSnapshot: () => structuredClone(view),
    async waitForFirstLogin() { await bindingCheck; await loginFinished; },
    async start({ syncCloud = true, firstLogin = null } = {}) {
      if (!syncCloud) return showLocalStatus();
      trackLogin(firstLogin);
      return syncAfterLogin(firstLogin, showLocalStatus);
    },
    async signInWithGoogle() {
      const { sync: binding } = await store.loadBundle();
      return api.signInWithGoogle({ first: !binding.accountId });
    },
    interruptFirstLogin() {
      if (!loginTask) return;
      epoch++; rerun = false; cancelTimer(); closeLogin();
      emit({ busy: false });
    },
    async resume(checkCloud = true) {
      const changed = api.reloadSession();
      if (changed) {
        epoch++; cancelTimer(); rerun = false; closeLogin(); clearConflict(); clearSwitch();
        emit({ busy: false, error: null });
        await operationQueue.catch(() => {});
      }
      if (syncPromise || loginTask || view.busy) return;
      if (conflict) {
        // 這個衝突已由另一個分頁選好時，收起這一頁的選項。
        const { sync: latest } = await store.loadBundle();
        if (conflict && latest.accountId === accountId() && latest.baseRevision >= conflict.cloud.revision) { clearConflict(); emit({ status: localStatus(latest), error: null }); }
      }
      if (conflict || accountSwitch) { emit(); return; }
      await showLocalStatus(true);
      if ((changed || checkCloud) && accountId() && online() && !api.pendingGoogleSync() && !syncPromise) return sync();
    },
    async requestOTP(email) { return api.requestOTP(email); },
    async verifyOTP(email, code) {
      const attempt = ++epoch; cancelTimer(); clearConflict(); clearSwitch();
      closeLogin();
      let task;
      try {
        if (onFirstLogin) {
          bindingCheck = store.loadBundle().then(({ sync: metadata }) => {
            if (attempt === epoch && !disposed && !metadata.accountId && online()) {
              task = onFirstLogin();
              trackLogin(task);
            }
          }, () => {}); // If the binding cannot be read, keep the existing login and sync error handling.
          await bindingCheck;
          if (attempt !== epoch || disposed) return;
        }
        await api.verifyOTP(email, code);
        if (attempt !== epoch || disposed) return;
        await syncAfterLogin(task, async () => {
          emit({ error: null });
          // Wait for the old account's request to be discarded before starting the new account.
          await operationQueue.catch(() => {});
        });
      } catch (error) { if (attempt !== epoch || error.code === 'STALE_REQUEST') return; throw error; }
      finally { if (task && loginTask === task) closeLogin(); }
    },
    async logout(force = false, { byUser = true } = {}) {
      const token = capture();
      const bundle = await store.loadBundle();
      if (!current(token)) return;
      if (!force && pendingChanges(bundle.sync)) return { needsConfirmation: true };
      if (beforeLogout) await beforeLogout();
      if (!current(token)) return;
      closeLogin();
      epoch++; cancelTimer(); rerun = false; clearConflict(); clearSwitch();
      const request = api.signOut({ byUser }); // client 在任何 await 前清除登入，使舊回應失效。
      emit({ status: needsLogin(bundle.sync) ? '需重新登入' : localStatus(bundle.sync), error: null, busy: false, emptyCloud: false });
      await request.catch(() => {});
      return { loggedOut: true };
    },
    sync,
    async saved() {
      await showLocalStatus(true); cancelTimer();
      if (accountId()) syncSoon();
    },
    cancelConflict() { clearConflict(); void showLocalStatus(); },
    resolveConflict(choice) {
      const displayed = conflict;
      if (!displayed || !['local', 'cloud'].includes(choice)) return Promise.resolve();
      return exclusive(async token => {
        if (!current(displayed.token)) return;
        let bundle = await store.loadBundle();
        if (bundle.sync.accountId && bundle.sync.accountId !== token.accountId) { presentSwitch(bundle, null, token); return; }
        const cloud = await readCloud(token);
        if (!cloud || cloud.revision !== displayed.cloud.revision) { if (cloud) presentConflict(bundle, cloud, token); return; }
        if (choice === 'local') {
          if (await upload(bundle, cloud.revision, token)) { clearConflict(); rerun = true; }
        } else {
          // 驗證已在 readCloud 完成；先寫衝突副本，再以同交易核對序號與存恢復副本。
          const copy = await api.saveConflict(cloud.revision, JSON.parse(exportJSON(bundle.state, { compact: true })));
          if (!current(token)) return;
          if (copy?.status !== 'ok' && copy?.status !== 'conflict') throw new SyncRequestError('衝突副本保存失敗，本機資料未被取代。');
          const latestCloud = await readCloud(token);
          if (!latestCloud || latestCloud.revision !== cloud.revision || copy.status === 'conflict') { if (latestCloud) presentConflict(await store.loadBundle(), latestCloud, token); return; }
          if (await replace(bundle, latestCloud, token)) { clearConflict(); rerun = true; }
        }
      }).then(syncAgain);
    },
    resolveAccountSwitch(choice) {
      const displayed = accountSwitch;
      if (!displayed) return Promise.resolve();
      if (choice !== 'accept') return this.logout(true, { byUser: false });
      return exclusive(async token => {
        if (!current(displayed.token)) return;
        const bundle = await store.loadBundle();
        if (pendingChanges(bundle.sync)) { presentSwitch(bundle, displayed.cloud, token); return; }
        const cloud = await readCloud(token);
        if (cloud) {
          if (await replace(bundle, cloud, token)) presentSwitch(await store.loadBundle(), cloud, token);
        } else {
          const data = createDefaultState();
          const canReplace = await replacementGuard(token);
          if (!current(token)) return;
          const result = await store.atomicSync(unchanged(bundle.sync), { state: data, backup: true, sync: { accountId: token.accountId, baseRevision: 0, editSeq: 0, syncedSeq: 0, inFlight: null, modifiedAt: data.meta.updatedAt, lastSyncedAt: null } }, canReplace);
          if (!current(token)) return;
          if (!result) { presentSwitch(await store.loadBundle(), null, token); return; }
          clearSwitch(); clearConflict(); onData(result.state); emit({ status: '待同步', lastSyncedAt: null, error: null });
        }
      }).then(syncAgain);
    },
    listHistory() {
      return exclusive(async token => {
        const bundle = await store.loadBundle();
        if (!token.accountId || bundle.sync.accountId !== token.accountId) throw new SyncRequestError('請先完成帳號確認。');
        const rows = await api.listHistory();
        return current(token) ? rows : null;
      });
    },
    restoreHistory(id) {
      return exclusive(async token => {
        let bundle = await store.loadBundle();
        if (!token.accountId || bundle.sync.accountId !== token.accountId) throw new SyncRequestError('請先完成帳號確認。');
        // 當前雲端已由新版 App 改寫時，不以舊歷史繞過版本保護。
        await readCloud(token);
        const row = await api.getHistory(id);
        if (!current(token)) return;
        if (!row) throw new SyncRequestError('找不到這份雲端歷史。');
        const data = readCloudData(row, '雲端歷史格式不正確，本機資料未被取代。', supportedVersion);
        const canReplace = await replacementGuard(token);
        if (!current(token)) return;
        const result = await store.atomicSync({ editSeq: bundle.sync.editSeq, accountId: token.accountId }, { state: data, backup: true, sync: { editSeq: bundle.sync.editSeq + 1, modifiedAt: now() } }, canReplace);
        if (!current(token)) return;
        if (!result) throw new SyncRequestError('本機資料剛有修改，請重新選擇要還原的歷史。');
        clearConflict(); onData(result.state); emit({ status: '待同步', error: null }); rerun = true;
      }).then(syncAgain);
    },
    dispose() { disposed = true; epoch++; cancelTimer(); closeLogin(); },
  };
}
