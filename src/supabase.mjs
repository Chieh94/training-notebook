import { t } from './i18n.mjs';

// 公開設定；登入權杖只保存於這個瀏覽器，不放進訓練資料或 JSON 備份。
export const PROJECT_URL = 'https://qdpiguoxuchtuzbdcohz.supabase.co';
export const PUBLISHABLE_KEY = 'sb_publishable_5UqCDK-nu-to9oKW6qkPNA_FX8Jpusq';
const SESSION_KEY = 'training-notebook-auth-v1';
const PKCE_KEY = 'training-notebook-google-pkce-v1';
const googleSignInError = () => new SyncRequestError('Google 登入沒有完成，請再試一次。', 'GOOGLE_SIGN_IN_FAILED');

export class SyncRequestError extends Error {
  constructor(messageKey, code = 'REQUEST_FAILED', status = 0) {
    super(t(messageKey));
    this.messageKey = messageKey;
    this.code = code;
    this.status = status;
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

function googleCallback(href) {
  if (!href) return null;
  const url = new URL(href), fragment = new URLSearchParams(url.hash.slice(1));
  const errorFields = ['error', 'error_description', 'error_code'];
  const fields = ['code', ...errorFields];
  const inFragment = fields.some(key => fragment.has(key));
  if (!inFragment && !fields.some(key => url.searchParams.has(key))) return null;
  const code = url.searchParams.get('code') ?? fragment.get('code');
  const failed = errorFields.some(key => url.searchParams.has(key) || fragment.has(key));
  for (const key of fields) {
    url.searchParams.delete(key);
    fragment.delete(key);
  }
  if (inFragment) url.hash = fragment.toString();
  return { code, failed, cleanUrl: url.href };
}

export function hasGoogleCallback(href) { return googleCallback(href) !== null; }

export function createSupabaseClient({ fetchImpl = globalThis.fetch?.bind(globalThis), storage = browserStorage(),
  location = globalThis.location, history = globalThis.history, now = () => Date.now(), timeoutMs = 15000,
  online = () => globalThis.navigator?.onLine !== false } = {}) {
  let session = null, generation = 0, refreshPromise = null;
  try { const saved = JSON.parse(storage?.getItem(SESSION_KEY) || 'null'); if (validSession(saved)) session = saved; } catch {}
  const isCurrent = (epoch, userId) => generation === epoch && (session?.user.id ?? null) === userId;
  function storeSession(value) {
    if (value && !validSession(value)) throw new SyncRequestError('登入回應不完整，請重新登入。', 'AUTH_EXPIRED');
    if (value && !value.expires_at) value = { ...value, expires_at: Math.floor(now() / 1000) + Number(value.expires_in || 3600) };
    try {
      if (value) storage?.setItem(SESSION_KEY, JSON.stringify(value));
      else storage?.removeItem(SESSION_KEY);
    } catch { throw new SyncRequestError('無法保存登入狀態，請確認瀏覽器還有儲存空間。'); }
    session = value;
  }
  function clearSession() {
    generation++;
    session = null;
    try { storage?.removeItem(SESSION_KEY); storage?.removeItem(PKCE_KEY); } catch {}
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
        const expired = auth && response.status === 401;
        const message = expired ? '登入已過期，請重新登入。' : response.status === 429 ? '請求太頻繁，請稍後再試。' : '雲端請求失敗，請稍後再試。';
        throw new SyncRequestError(message, expired ? 'AUTH_EXPIRED' : 'REQUEST_FAILED', response.status);
      }
      return data;
    } catch (error) {
      if (error instanceof SyncRequestError) throw error;
      throw new SyncRequestError(abort.signal.aborted ? '連線逾時，請稍後再試。' : '無法連線，資料仍保留在這台裝置。');
    } finally { clearTimeout(timer); }
  }
  async function accessToken() {
    if (!session) throw new SyncRequestError('請重新登入。', 'AUTH_EXPIRED');
    const epoch = generation, userId = session.user.id;
    if (Number(session.expires_at) * 1000 > now() + 30000) return session.access_token;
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
    const token = await accessToken();
    if (!isCurrent(epoch, userId)) throw new StaleRequestError();
    try {
      const data = await request(path, { ...options, token, auth: true });
      if (!isCurrent(epoch, userId)) throw new StaleRequestError();
      return data;
    } catch (error) {
      if (!isCurrent(epoch, userId)) throw new StaleRequestError();
      throw error;
    }
  }
  async function readOne(path) {
    const rows = await authenticated(path);
    if (!Array.isArray(rows) || rows.length > 1) throw new SyncRequestError('雲端資料回應不正確，請稍後再試。');
    return rows[0] || null;
  }
  return {
    getSession: () => session ? structuredClone(session) : null,
    clearSession,
    async signInWithGoogle() {
      if (!online()) throw new SyncRequestError('目前離線，資料仍保留在這台裝置。');
      try {
        const epoch = generation;
        const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
        if (epoch !== generation) throw new StaleRequestError();
        // index.html 與主畫面圖示都返回同一個已登記的 App 目錄。
        const redirect = new URL('./', location.href);
        const authorize = new URL('/auth/v1/authorize', PROJECT_URL);
        authorize.search = new URLSearchParams({
          provider: 'google', redirect_to: redirect.href,
          code_challenge: base64Url(new Uint8Array(digest)), code_challenge_method: 's256',
        }).toString();
        storage.setItem(PKCE_KEY, verifier);
        try { location.assign(authorize.href); }
        catch (error) { storage.removeItem(PKCE_KEY); throw error; }
      } catch { throw googleSignInError(); }
    },
    async completeGoogleSignIn() {
      const callback = googleCallback(location?.href);
      if (!callback) return null;
      let exchangeId;
      try {
        history.replaceState(history.state, '', callback.cleanUrl);
        const verifier = storage?.getItem(PKCE_KEY);
        if (!verifier || verifier.startsWith('exchange:')) throw googleSignInError();
        if (!callback.code || callback.failed) {
          storage?.removeItem(PKCE_KEY);
          throw googleSignInError();
        }
        // 換碼前消耗 verifier。其他頁面登出或改用 Email 後，此回應也要作廢。
        const epoch = ++generation;
        exchangeId = 'exchange:' + crypto.randomUUID();
        storage.setItem(PKCE_KEY, exchangeId);
        const fresh = await request('/auth/v1/token?grant_type=pkce', {
          method: 'POST', body: { auth_code: callback.code, code_verifier: verifier },
        });
        if (epoch !== generation || storage.getItem(PKCE_KEY) !== exchangeId || !validSession(fresh)) throw googleSignInError();
        const { provider_token, provider_refresh_token, ...appSession } = fresh;
        storeSession(appSession);
        return structuredClone(session);
      } catch { throw googleSignInError(); }
      finally {
        if (exchangeId && storage.getItem(PKCE_KEY) === exchangeId) storage.removeItem(PKCE_KEY);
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
        storage?.removeItem(PKCE_KEY);
        return structuredClone(session);
      } catch (error) {
        if (epoch !== generation) throw new StaleRequestError();
        if (error.status === 400 || error.status === 403) throw new SyncRequestError('驗證碼錯誤或已過期，請重新取得驗證碼。');
        throw error;
      }
    },
    async signOut() {
      const token = session?.access_token;
      clearSession();
      if (token) await request('/auth/v1/logout?scope=local', { method: 'POST', token, auth: true });
    },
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
      const rows = await authenticated('/rest/v1/training_history?select=id,revision,created_at,session_count,kind,schema_version&order=created_at.desc,id.desc&limit=40');
      if (!Array.isArray(rows)) throw new SyncRequestError('雲端歷史回應不正確，請稍後再試。');
      return rows;
    },
    getHistory(id) {
      if (!/^\d+$/.test(String(id))) throw new SyncRequestError('找不到這份雲端歷史。');
      return readOne(`/rest/v1/training_history?id=eq.${encodeURIComponent(id)}&select=*`);
    },
  };
}
