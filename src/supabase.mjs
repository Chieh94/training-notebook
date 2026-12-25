import { t } from './i18n.mjs';

// 公開設定；登入權杖只保存於這個瀏覽器，不放進訓練資料或 JSON 備份。
export const PROJECT_URL = 'https://qdpiguoxuchtuzbdcohz.supabase.co';
export const PUBLISHABLE_KEY = 'sb_publishable_5UqCDK-nu-to9oKW6qkPNA_FX8Jpusq';
export const SESSION_KEY = 'training-notebook-auth-v1';
const PKCE_KEY = 'training-notebook-google-pkce-v1';
export const ATTEMPT_KEY = 'training-notebook-google-attempt-v1';
// 使用者自己按過登出就記下來，才分得出是不是被登出。
const SIGNED_OUT_KEY = 'training-notebook-signed-out-v1';
const receiptLifetime = 120000;
// 剛換發的憑證被雲端暫時拒絕時，等一下用同一張再試。
const FRESH_TOKEN_MS = 60000;
const REJECTED_WAITS = [2000, 5000];
const googleSignInError = () => new SyncRequestError('Google 登入沒有完成，請再試一次。', 'GOOGLE_SIGN_IN_FAILED');
// 與 supabase/signup-limit.sql 回傳的代碼一致。
const SIGNUP_FULL = 'SIGNUP_FULL';
const signupFullError = () => new SyncRequestError('目前名額已滿，暫時無法註冊。', SIGNUP_FULL, 403);

export class SyncRequestError extends Error {
  constructor(messageKey, code = 'REQUEST_FAILED', status = 0) {
    super(t(messageKey));
    this.messageKey = messageKey;
    this.code = code;
    this.status = status;
    // 伺服器忙線、逾時或連不上，過一會再試可能就好。
    this.transient = status >= 500 || status === 408 || status === 429;
  }
}
export class StaleRequestError extends SyncRequestError {
  constructor() { super('帳號已變更，這次回應不再使用。', 'STALE_REQUEST'); }
}
function browserStorage() { try { return globalThis.localStorage; } catch { return null; } }
function validSession(value) {
  return value && typeof value.access_token === 'string' && typeof value.refresh_token === 'string'
    && typeof value.user?.id === 'string' && typeof value.user?.email === 'string';
}

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function digestText(text) {
  return base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

function browserClaim(claim) {
  if (navigator.locks) return navigator.locks.request(PKCE_KEY, claim);
  // Older standalone browsers can still serialize two windows through an IndexedDB read-write transaction.
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('training-notebook-google-lock', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('claims');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction('claims', 'readwrite');
      let result;
      tx.objectStore('claims').get('google').onsuccess = () => {
        try { result = claim(); } catch { tx.abort(); }
      };
      tx.onabort = () => { db.close(); reject(googleSignInError()); };
      tx.oncomplete = () => { db.close(); resolve(result); };
    };
  });
}

function googleCallback(href) {
  if (!href) return null;
  const url = new URL(href), fragment = new URLSearchParams(url.hash.slice(1));
  const errorFields = ['error', 'error_description', 'error_code'];
  const fields = ['code', ...errorFields];
  const inFragment = fields.some(key => fragment.has(key));
  if (!inFragment && !fields.some(key => url.searchParams.has(key))) return null;
  const code = url.searchParams.get('code') ?? fragment.get('code');
  const failed = errorFields.some(key => url.searchParams.has(key) || fragment.has(key));
  const full = [url.searchParams, fragment].some(params => params.get('error_description') === SIGNUP_FULL);
  for (const key of fields) {
    url.searchParams.delete(key);
    fragment.delete(key);
  }
  if (inFragment) url.hash = fragment.toString();
  return { code, failed, full, cleanUrl: url.href };
}

export function hasGoogleCallback(href) { return googleCallback(href) !== null; }

export function createSupabaseClient({ fetchImpl = globalThis.fetch?.bind(globalThis), storage = browserStorage(),
  location = globalThis.location, history = globalThis.history, now = () => Date.now(), timeoutMs = 15000,
  online = () => globalThis.navigator?.onLine !== false, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  let session = null, generation = 0, refreshPromise = null, googleOwner = null, joinedAttempt = null, issued = null;
  function savedSession() {
    const saved = JSON.parse(storage?.getItem(SESSION_KEY) || 'null');
    return validSession(saved) ? saved : null;
  }
  function adoptSession(saved) {
    const changed = saved?.user.id !== session?.user.id;
    if (changed || saved?.refresh_token !== session?.refresh_token) {
      generation++;
      refreshPromise = null;
    }
    session = saved;
    return changed;
  }
  function reloadSession() {
    try { return adoptSession(savedSession()); } catch { return false; }
  }
  reloadSession();
  function googleAttempt() {
    try {
      const value = JSON.parse(storage?.getItem(ATTEMPT_KEY) || 'null');
      return typeof value?.id === 'string' ? value : null;
    } catch { return null; }
  }
  function previousGoogleCode() {
    const attempt = googleAttempt();
    if (attempt?.digest && attempt.until > now()) return { digest: attempt.digest, until: attempt.until };
    return attempt?.previous?.until > now() ? attempt.previous : null;
  }
  function forgetGoogle() {
    const previous = previousGoogleCode();
    storage?.removeItem(PKCE_KEY);
    if (previous) {
      // Keep only a short-lived rejection fingerprint so an old return cannot consume a new verifier.
      storage.setItem(ATTEMPT_KEY, JSON.stringify({ id: crypto.randomUUID(), previous }));
    } else storage?.removeItem(ATTEMPT_KEY);
  }
  const isCurrent = (epoch, userId) => generation === epoch && (session?.user.id ?? null) === userId;
  function storeSession(value) {
    if (value && !validSession(value)) throw new SyncRequestError('登入回應不完整，請重新登入。', 'AUTH_EXPIRED');
    // 到期時間以這台的時鐘計算；手機時間不準時才不會誤判。
    if (value && (value.expires_in || !value.expires_at)) value = { ...value, expires_at: Math.floor(now() / 1000) + Number(value.expires_in || 3600) };
    try {
      if (value) storage?.setItem(SESSION_KEY, JSON.stringify(value));
      else storage?.removeItem(SESSION_KEY);
    } catch { throw new SyncRequestError('無法保存登入狀態，請確認瀏覽器還有儲存空間。'); }
    session = value;
    issued = value && { token: value.access_token, at: now() };
    try { storage?.removeItem(SIGNED_OUT_KEY); } catch { /* 只影響提醒。 */ }
  }
  function clearSession() {
    generation++;
    session = null;
    try { storage?.removeItem(SESSION_KEY); forgetGoogle(); } catch {}
  }
  async function request(path, { method = 'GET', body, token, auth = false, keepalive = false } = {}) {
    if (!online()) throw new SyncRequestError('目前離線，資料仍保留在這台裝置。');
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(`${PROJECT_URL}${path}`, {
        method, headers: { apikey: PUBLISHABLE_KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: abort.signal,
        ...(keepalive ? { keepalive: true } : {}),
        cache: 'no-store', credentials: 'omit', redirect: 'error',
      });
      let data = null;
      try { const text = await response.text(); data = text ? JSON.parse(text) : null; } catch { throw new SyncRequestError('雲端回應無法讀取，請稍後再試。'); }
      if (!response.ok) {
        if (data?.msg === SIGNUP_FULL) throw signupFullError();
        const expired = auth && response.status === 401;
        if (data?.code === '23514' && /_data_size\b/.test(String(data.message))) {
          throw new SyncRequestError('雲端空間已達上限（10 MB），這次沒有上傳；本機資料仍保留，請先匯出 JSON 備份。', 'DATA_TOO_LARGE', response.status);
        }
        const message = expired ? '登入已過期，請重新登入。' : response.status === 429 ? '請求太頻繁，請稍後再試。' : '雲端請求失敗，請稍後再試。';
        throw new SyncRequestError(message, expired ? 'AUTH_EXPIRED' : 'REQUEST_FAILED', response.status);
      }
      return data;
    } catch (error) {
      if (error instanceof SyncRequestError) throw error;
      throw Object.assign(new SyncRequestError(abort.signal.aborted ? '連線逾時，請稍後再試。' : '無法連線，資料仍保留在這台裝置。'), { transient: true });
    } finally { clearTimeout(timer); }
  }
  // 同一個帳號在另一個視窗已換過憑證時直接沿用，不拿舊的去換，也不刪掉新的登入。
  function newerSession(userId, refreshToken) {
    try {
      const saved = savedSession();
      if (saved?.user.id !== userId || saved.refresh_token === refreshToken) return false;
      session = saved;
      return true;
    } catch { return false; }
  }
  // rejected：雲端剛拒絕的憑證，不論到期時間都要換一張。
  async function accessToken(rejected = null) {
    if (!session) throw new SyncRequestError('請重新登入。', 'AUTH_EXPIRED');
    const epoch = generation, userId = session.user.id;
    const usable = () => session.access_token !== rejected && Number(session.expires_at) * 1000 > now() + 30000;
    if (usable() || (newerSession(userId, session.refresh_token) && usable())) return session.access_token;
    if (!refreshPromise) {
      const refreshToken = session.refresh_token;
      const pending = (async () => {
        try {
          const fresh = await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: refreshToken } });
          if (!isCurrent(epoch, userId)) throw new StaleRequestError();
          if (fresh?.user?.id !== userId) throw new SyncRequestError('登入回應不符，請重新登入。', 'AUTH_EXPIRED');
          storeSession(fresh);
          return session.access_token;
        } catch (error) {
          if (!isCurrent(epoch, userId)) throw new StaleRequestError();
          if (error.status === 400 || error.status === 401 || error.code === 'AUTH_EXPIRED') {
            if (newerSession(userId, refreshToken)) return session.access_token;
            clearSession(); throw new SyncRequestError('登入已過期，請重新登入。', 'AUTH_EXPIRED');
          }
          throw error;
        }
      })();
      refreshPromise = pending;
      pending.finally(() => { if (refreshPromise === pending) refreshPromise = null; }).catch(() => {});
    }
    const token = await refreshPromise;
    if (!isCurrent(epoch, userId)) throw new StaleRequestError();
    return token;
  }
  async function authenticated(path, options = {}) {
    const epoch = generation, userId = session?.user.id ?? null;
    let token = await accessToken(), renewed = false;
    const waits = [...REJECTED_WAITS];
    while (true) {
      if (!isCurrent(epoch, userId)) throw new StaleRequestError();
      try {
        const data = await request(path, { ...options, token, auth: true });
        if (!isCurrent(epoch, userId)) throw new StaleRequestError();
        return data;
      } catch (error) {
        if (!isCurrent(epoch, userId)) throw new StaleRequestError();
        if (error.code !== 'AUTH_EXPIRED') throw error;
      }
      // 資料介面說憑證無效不代表登入失效；只有換憑證被拒絕才登出（accessToken 內處理）。
      const fresh = issued?.token === token && Math.abs(now() - issued.at) < FRESH_TOKEN_MS;
      if (!fresh && !renewed) {
        renewed = true;
        token = await accessToken(token);
      } else if (waits.length) {
        await wait(waits.shift());
        if (!isCurrent(epoch, userId)) throw new StaleRequestError();
        token = await accessToken();
      } else throw Object.assign(new SyncRequestError('雲端暫時無法確認登入，稍後會再試。', 'TOKEN_REJECTED', 401), { transient: true });
    }
  }
  async function readOne(path) {
    const rows = await authenticated(path);
    if (!Array.isArray(rows) || rows.length > 1) throw new SyncRequestError('雲端資料回應不正確，請稍後再試。');
    return rows[0] || null;
  }
  async function repeatedGoogle(code, attemptId, deadline) {
    const digest = await digestText(code);
    // A second window can arrive after the verifier was claimed but before the session was saved.
    while (attemptId && googleAttempt()?.id === attemptId && storage.getItem(PKCE_KEY) === 'exchange:' + attemptId) {
      if (Date.now() >= deadline) throw googleSignInError();
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const receipt = googleAttempt(), saved = savedSession();
    if (!attemptId || receipt?.id !== attemptId || receipt.digest !== digest || !(receipt.until > now())
      || !saved || saved.user.id !== receipt.userId || !saved.access_token || !saved.refresh_token
      || !(Number(saved.expires_at) * 1000 > now())) throw googleSignInError();
    adoptSession(saved);
    return structuredClone(session);
  }
  return {
    getSession: () => session ? structuredClone(session) : null,
    reloadSession,
    matchesStoredAccount(userId) {
      try { return savedSession()?.user.id === userId; } catch { return false; }
    },
    pendingGoogleSync() {
      const attempt = googleAttempt();
      return Boolean(attempt?.digest && attempt.userId === session?.user.id && attempt.id !== googleOwner &&
        !attempt.syncResult && attempt.until > now());
    },
    async waitForGoogleSync(stopped, until = Date.now() + 60000) {
      const attemptId = joinedAttempt ?? googleAttempt()?.id;
      const userId = session?.user.id;
      while (attemptId && userId && !stopped() && Date.now() < until) {
        const attempt = googleAttempt();
        if (attempt?.id !== attemptId || !(attempt.until > now()) || attempt.userId !== userId || savedSession()?.user.id !== userId) break;
        if (attempt.syncResult) return attempt.syncResult;
        await new Promise(resolve => setTimeout(resolve, 150));
      }
      return 'interrupted';
    },
    finishGoogleSync(result) {
      const attempt = googleAttempt();
      if (googleOwner && attempt?.id === googleOwner && !attempt.syncResult && attempt.userId === session?.user.id) {
        try { storage.setItem(ATTEMPT_KEY, JSON.stringify({ ...attempt, syncResult: result })); } catch { /* A peer can still recover by reopening. */ }
      }
    },
    clearSession,
    async signInWithGoogle({ first = false } = {}) {
      if (!online()) throw new SyncRequestError('目前離線，資料仍保留在這台裝置。');
      try {
        const epoch = generation;
        const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
        const challenge = await digestText(verifier);
        if (epoch !== generation) throw new StaleRequestError();
        // index.html 與主畫面圖示都返回同一個已登記的 App 目錄。
        const redirect = new URL('./', location.href);
        const authorize = new URL('/auth/v1/authorize', PROJECT_URL);
        authorize.search = new URLSearchParams({
          provider: 'google', redirect_to: redirect.href,
          code_challenge: challenge, code_challenge_method: 's256',
        }).toString();
        const previous = previousGoogleCode();
        storage.setItem(ATTEMPT_KEY, JSON.stringify({ id: crypto.randomUUID(), first, until: now() + 15 * 60000, previous }));
        try { storage.setItem(PKCE_KEY, verifier); location.assign(authorize.href); }
        catch (error) { forgetGoogle(); throw error; }
      } catch { throw googleSignInError(); }
    },
    async completeGoogleSignIn({ onDuplicate, deadline = Date.now() + 60000 } = {}) {
      const callback = googleCallback(location?.href);
      if (!callback) return null;
      let exchangeId;
      try {
        history.replaceState(history.state, '', callback.cleanUrl);
        let attempt = googleAttempt();
        if (!callback.code || callback.failed) {
          if (!storage?.getItem(PKCE_KEY)?.startsWith('exchange:') && !attempt?.digest) forgetGoogle();
          throw callback.full ? signupFullError() : googleSignInError();
        }
        if (attempt?.previous?.until > now() && attempt.previous.digest === await digestText(callback.code)) throw googleSignInError();
        function claimVerifier() {
          if (googleAttempt()?.id !== attempt?.id) throw googleSignInError();
          const verifier = storage?.getItem(PKCE_KEY);
          if (!verifier || verifier.startsWith('exchange:')) return null;
          if (!attempt) {
            // A login started on an older version has only the PKCE verifier.
            attempt = { id: crypto.randomUUID(), first: false };
            storage.setItem(ATTEMPT_KEY, JSON.stringify(attempt));
          }
          exchangeId = 'exchange:' + attempt.id;
          storage.setItem(PKCE_KEY, exchangeId);
          return verifier;
        }
        const verifier = globalThis.window ? await browserClaim(claimVerifier) : claimVerifier();
        if (!verifier) {
          const existing = await repeatedGoogle(callback.code, attempt?.id, deadline);
          joinedAttempt = attempt.id;
          onDuplicate?.();
          return existing;
        }
        if (storage.getItem(PKCE_KEY) !== exchangeId) throw googleSignInError();
        const epoch = ++generation;
        const token = request('/auth/v1/token?grant_type=pkce', {
          method: 'POST', body: { auth_code: callback.code, code_verifier: verifier },
        });
        const [fresh, digest] = await Promise.all([token, digestText(callback.code)]);
        if (epoch !== generation || storage.getItem(PKCE_KEY) !== exchangeId || !validSession(fresh)) throw googleSignInError();
        const { provider_token, provider_refresh_token, ...appSession } = fresh;
        storeSession(appSession);
        googleOwner = attempt.id;
        try {
          storage.setItem(ATTEMPT_KEY, JSON.stringify({ id: attempt.id, first: attempt.first, digest, userId: session.user.id, until: now() + receiptLifetime }));
        } catch { /* The authenticated session is durable. A duplicate without a receipt must fail. */ }
        return structuredClone(session);
      } catch (error) { throw error?.code === SIGNUP_FULL ? error : googleSignInError(); }
      finally {
        if (exchangeId && storage.getItem(PKCE_KEY) === exchangeId) {
          storage.removeItem(PKCE_KEY);
          if (!googleAttempt()?.digest) storage.removeItem(ATTEMPT_KEY);
        }
      }
    },
    async requestOTP(email) {
      const epoch = generation;
      try {
        await request('/auth/v1/otp', { method: 'POST', body: { email: email.trim(), create_user: true } });
        if (epoch !== generation) throw new StaleRequestError();
      } catch (error) {
        if (epoch !== generation) throw new StaleRequestError();
        if (error.status === 400 || error.status === 422) throw new SyncRequestError('驗證碼寄送失敗，請確認 Email 後重試。');
        throw error;
      }
    },
    async verifyOTP(email, token) {
      if (!/^\d{6}$/.test(token)) throw new SyncRequestError('請填寫 6 位數驗證碼。');
      const epoch = ++generation;
      try {
        const fresh = await request('/auth/v1/verify', { method: 'POST', body: { type: 'email', email: email.trim(), token } });
        if (epoch !== generation) throw new StaleRequestError();
        storeSession(fresh);
        forgetGoogle();
        return structuredClone(session);
      } catch (error) {
        if (epoch !== generation) throw new StaleRequestError();
        if (error.status === 400 || error.status === 403) throw new SyncRequestError('驗證碼錯誤或已過期，請重新取得驗證碼。');
        throw error;
      }
    },
    // 這台是不是由使用者自己按了登出。
    signedOutByUser() {
      try { return storage?.getItem(SIGNED_OUT_KEY) === '1'; } catch { return true; }
    },
    async signOut({ byUser = true } = {}) {
      const token = session?.access_token;
      clearSession();
      try { if (byUser) storage?.setItem(SIGNED_OUT_KEY, '1'); } catch { /* 只影響提醒。 */ }
      if (token) await request('/auth/v1/logout?scope=local', { method: 'POST', token, auth: true });
    },
    readCloudMeta() { return readOne(`/rest/v1/training_documents?user_id=eq.${encodeURIComponent(session?.user.id || '')}&select=revision,upload_id,updated_at,session_count,schema_version`); },
    readCloud() { return readOne(`/rest/v1/training_documents?user_id=eq.${encodeURIComponent(session?.user.id || '')}&select=*`); },
    readRestPush(deviceId) {
      return readOne(`/rest/v1/rest_push_subscriptions?user_id=eq.${encodeURIComponent(session?.user.id || '')}&device_id=eq.${encodeURIComponent(deviceId)}&select=active,last_version`);
    },
    registerRestPush(deviceId, subscription) {
      return authenticated('/rest/v1/rpc/register_rest_push', { method: 'POST', body: { p_device_id: deviceId, p_subscription: subscription } });
    },
    disableRestPush(deviceId) {
      return authenticated('/rest/v1/rpc/disable_rest_push', { method: 'POST', body: { p_device_id: deviceId } });
    },
    setRestPushSchedule(deviceId, version, deadline) {
      return authenticated('/rest/v1/rpc/set_rest_push_schedule', {
        method: 'POST', keepalive: true,
        body: { p_device_id: deviceId, p_version: version, p_deadline: deadline },
      });
    },
    upload(baseRevision, data, uploadId, device = '') {
      return authenticated('/rest/v1/rpc/upload_training', { method: 'POST', body: { p_base_revision: baseRevision, p_data: data, p_upload_id: uploadId, p_device: device.slice(0, 200) } });
    },
    saveConflict(baseRevision, data) {
      return authenticated('/rest/v1/rpc/save_training_conflict', { method: 'POST', body: { p_base_revision: baseRevision, p_data: data } });
    },
    async listHistory() {
      const rows = await authenticated('/rest/v1/training_history?select=id,revision,created_at,session_count,kind,schema_version&order=created_at.desc,id.desc&limit=10');
      if (!Array.isArray(rows)) throw new SyncRequestError('雲端歷史回應不正確，請稍後再試。');
      return rows;
    },
    getHistory(id) {
      if (!/^\d+$/.test(String(id))) throw new SyncRequestError('找不到這份雲端歷史。');
      return readOne(`/rest/v1/training_history?id=eq.${encodeURIComponent(id)}&select=*`);
    },
  };
}
