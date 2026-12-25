import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ATTEMPT_KEY, SESSION_KEY, createSupabaseClient, SyncRequestError, hasGoogleCallback, PROJECT_URL, PUBLISHABLE_KEY } from '../src/supabase.mjs';

const storage = () => {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key), values };
};
const auth = (id = 'a', expiry = 9999999999) => ({ user: { id, email: `${id}@example.test` }, access_token: `access-${id}`, refresh_token: `refresh-${id}`, expires_at: expiry });
const response = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
function setup(handler = () => response({}), options = {}) {
  const saved = storage(), calls = [];
  const client = createSupabaseClient({ ...options, storage: saved, now: () => 100000, fetchImpl: async (url, options) => { calls.push({ url, options }); return handler(url, options); } });
  return { client, saved, calls };
}

const appUrl = 'https://app.example.test/fitness/';
const pkceKey = 'training-notebook-google-pkce-v1';
function googleBrowser(handler) {
  const location = { href: appUrl, assign(url) { this.href = url; } };
  const history = { state: { tab: 'settings' }, replaceState(state, title, url) {
    assert.deepEqual(state, { tab: 'settings' });
    assert.equal(title, '');
    location.href = url;
  } };
  return { ...setup(handler, { location, history }), location };
}
const googleFailed = error => error.code === 'GOOGLE_SIGN_IN_FAILED' && error.message === 'Google 登入沒有完成，請再試一次。';

test('Google 登入以全頁跳轉傳 S256 challenge，verifier 留在本機，每次產生新值', async () => {
  const { client, location, saved, calls } = googleBrowser();
  const verifiers = new Set();
  for (const entry of ['', 'index.html']) {
    location.href = appUrl + entry + '?from=settings#cloud';
    await client.signInWithGoogle();
    const verifier = saved.getItem(pkceKey);
    assert.match(verifier, /^[A-Za-z0-9_-]{43,128}$/);
    verifiers.add(verifier);
    const authorize = new URL(location.href);
    assert.equal(authorize.origin + authorize.pathname, PROJECT_URL + '/auth/v1/authorize');
    assert.deepEqual(Object.fromEntries(authorize.searchParams), {
      provider: 'google', redirect_to: appUrl, code_challenge_method: 's256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    });
    assert.ok(!location.href.includes(verifier));
  }
  assert.equal(verifiers.size, 2);
  assert.equal(calls.length, 0);
});

test('Google 回程只換一次 token，保存 App session、清理網址，重開可續用', async () => {
  const { client, location, saved, calls } = googleBrowser(() => response({
    ...auth(), provider_token: 'google-token', provider_refresh_token: 'google-refresh',
  }));
  await client.signInWithGoogle();
  const verifier = saved.getItem(pkceKey);
  location.href = appUrl + '?from=home&code=ticket%2B1#settings';
  assert.ok(hasGoogleCallback(location.href));
  assert.deepEqual(await client.completeGoogleSignIn(), auth());
  assert.equal(saved.getItem(pkceKey), null);
  assert.equal(location.href, appUrl + '?from=home#settings');
  assert.equal(await client.completeGoogleSignIn(), null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, PROJECT_URL + '/auth/v1/token?grant_type=pkce');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.apikey, PUBLISHABLE_KEY);
  assert.deepEqual(JSON.parse(calls[0].options.body), { auth_code: 'ticket+1', code_verifier: verifier });
  assert.deepEqual(createSupabaseClient({ storage: saved }).getSession(), auth());
  location.href = appUrl + '?code=ticket%2B1';
  let repeated = false;
  assert.deepEqual(await client.completeGoogleSignIn({ onDuplicate: () => { repeated = true; } }), auth());
  assert.equal(repeated, true);
  assert.equal(calls.length, 1);
  assert.equal(client.getSession().user.id, 'a');
});

test('一般開啟保留可能在途的 verifier，回程缺碼、缺 verifier 或 query/hash 錯誤皆清理而不換 token', async () => {
  const { client, location, saved, calls } = googleBrowser();
  location.href = appUrl + '?lang=en#settings';
  saved.setItem(pkceKey, 'pending');
  assert.equal(hasGoogleCallback(location.href), false);
  assert.equal(await client.completeGoogleSignIn(), null);
  assert.equal(saved.getItem(pkceKey), 'pending');
  const cases = [
    ['?code=', true, ''],
    ['?code=ticket', false, ''],
    ['?error=denied&error_description=private&error_code=oops#settings', true, '#settings'],
    ['?code=ignore#error_description=private&error_code=denied', true, ''],
    ['?lang=en#error=denied&error_description=private', true, '?lang=en'],
  ];
  for (const [suffix, hasVerifier, remainder] of cases) {
    if (hasVerifier) saved.setItem(pkceKey, 'pending');
    location.href = appUrl + suffix;
    assert.ok(hasGoogleCallback(location.href));
    await assert.rejects(client.completeGoogleSignIn(), googleFailed);
    assert.equal(location.href, appUrl + remainder);
    assert.equal(saved.getItem(pkceKey), null);
    assert.equal(client.getSession(), null);
  }
  assert.equal(calls.length, 0);
});

test('名額已滿時 Google 與 Email 都說明原因，仍可再登入', async () => {
  const full = error => error.code === 'SIGNUP_FULL' && error.messageKey === '目前名額已滿，暫時無法註冊。' && !error.transient;
  const query = 'error=access_denied&error_code=&error_description=SIGNUP_FULL';
  for (const suffix of [`?${query}`, `#${query}`, `?${query}#${query}`]) {
    const { client, location, saved } = googleBrowser();
    saved.setItem(pkceKey, 'pending');
    location.href = appUrl + suffix;
    await assert.rejects(client.completeGoogleSignIn(), full);
    assert.equal(location.href, appUrl);
    assert.equal(saved.getItem(pkceKey), null);
  }
  const { client } = googleBrowser(() => response({ code: 403, msg: 'SIGNUP_FULL' }, 403));
  await assert.rejects(client.requestOTP('new@example.test'), full);
  const other = googleBrowser(() => response({ code: 403, msg: 'Forbidden' }, 403));
  await assert.rejects(other.client.requestOTP('new@example.test'), error => error.code === 'REQUEST_FAILED');
});

test('兩個視窗收到同碼時共用在途結果，先完成換碼不等於同步完成', async () => {
  const gate = deferred(), first = googleBrowser(() => gate.promise);
  await first.client.signInWithGoogle({ first: true });
  first.location.href = appUrl + '?code=two-windows';
  const owner = first.client.completeGoogleSignIn();
  const location = { href: appUrl + '#code=two-windows' };
  const peer = createSupabaseClient({ storage: first.saved, location, history: { replaceState() {} }, now: () => 100000, timeoutMs: 10,
    fetchImpl: () => assert.fail('duplicate exchange') });
  let duplicate = false;
  const joined = peer.completeGoogleSignIn({ onDuplicate: () => { duplicate = true; } });
  // The observer makes no HTTP request. Its wait is bounded by the document deadline, even if the owner was suspended.
  await new Promise(resolve => setTimeout(resolve, 160));
  gate.resolve(response(auth()));
  assert.deepEqual(await owner, auth());
  assert.deepEqual(await joined, auth());
  assert.equal(duplicate, true);
  assert.equal(peer.pendingGoogleSync(), true);
  first.client.finishGoogleSync('complete');
  assert.equal(await peer.waitForGoogleSync(() => false), 'complete');
  assert.equal(first.calls.length, 1);
  assert.ok(!first.saved.getItem(ATTEMPT_KEY).includes('two-windows'));
});

test('首筆換碼失敗時，同碼等待者不能借用先前同帳號的有效登入', async () => {
  const gate = deferred();
  const first = googleBrowser(url => url.endsWith('/verify') ? response(auth()) : gate.promise);
  await first.client.verifyOTP('a@example.test', '123456');
  await first.client.signInWithGoogle();
  first.location.href = appUrl + '?code=denied';
  const owner = first.client.completeGoogleSignIn();
  const peer = createSupabaseClient({ storage: first.saved, location: { href: appUrl + '?code=denied' },
    history: { replaceState() {} }, fetchImpl: () => assert.fail('second exchange') });
  const joined = peer.completeGoogleSignIn();
  const rejected = Promise.all([assert.rejects(owner, googleFailed), assert.rejects(joined, googleFailed)]);
  gate.resolve(response({}, 400));
  await rejected;
  assert.deepEqual(peer.getSession(), auth());
  assert.equal(first.calls.filter(c => c.url.includes('grant_type=pkce')).length, 1);
});

test('另碼、舊登入、換帳號、登出、過期、重啟登入及隔離儲存都不能採認舊回程', async () => {
  for (const mismatch of ['code', 'receipt', 'account', 'logout', 'session-expired', 'receipt-expired', 'new-attempt', 'isolated']) {
    const { client, location, saved, calls } = googleBrowser(() => response(auth()));
    await client.signInWithGoogle({ first: true });
    location.href = appUrl + '?code=ticket'; await client.completeGoogleSignIn();
    if (mismatch === 'receipt') saved.removeItem(ATTEMPT_KEY);
    if (mismatch === 'account') saved.setItem(SESSION_KEY, JSON.stringify(auth('b')));
    if (mismatch === 'logout') await client.signOut();
    if (mismatch === 'session-expired') saved.setItem(SESSION_KEY, JSON.stringify(auth('a', 1)));
    if (mismatch === 'receipt-expired') saved.setItem(ATTEMPT_KEY, JSON.stringify({ ...JSON.parse(saved.getItem(ATTEMPT_KEY)), until: 1 }));
    if (mismatch === 'new-attempt') { await client.signOut(); await client.signInWithGoogle(); }
    const pendingVerifier = saved.getItem(pkceKey);
    const before = calls.length;
    location.href = appUrl + '?code=' + (mismatch === 'code' ? 'other' : 'ticket');
    const peer = createSupabaseClient({ storage: mismatch === 'isolated' ? storage() : saved, location,
      now: () => 100000, history: { replaceState() {} }, fetchImpl: () => assert.fail('duplicate exchange') });
    await assert.rejects(peer.completeGoogleSignIn(), googleFailed, mismatch);
    assert.equal(calls.length, before);
    if (mismatch === 'new-attempt') assert.equal(saved.getItem(pkceKey), pendingVerifier);
    if (mismatch === 'account') assert.equal(peer.getSession().user.id, 'b');
  }
});

test('Google 換碼遭拒或回傳不完整時，清理回程並保留既有登入與本機資料', async () => {
  for (const result of [() => response({ message: 'private' }, 400), () => response(null), () => response({ expires_in: 3600 })]) {
    const { client, location, saved } = googleBrowser(url => url.endsWith('/verify') ? response(auth()) : result());
    await client.verifyOTP('a@example.test', '123456');
    saved.setItem('local-data', 'keep');
    await client.signInWithGoogle();
    location.href = appUrl + '?code=ticket';
    await assert.rejects(client.completeGoogleSignIn(), googleFailed);
    assert.equal(saved.getItem(pkceKey), null);
    assert.equal(saved.getItem('local-data'), 'keep');
    assert.deepEqual(client.getSession(), auth());
    assert.equal(location.href, appUrl);
  }
});

test('Google 換碼期間登出，延遲回程無法恢復登入', async () => {
  const pending = deferred();
  const { client, location, saved } = googleBrowser(() => pending.promise);
  await client.signInWithGoogle();
  const verifier = saved.getItem(pkceKey);
  location.href = appUrl + '?code=ticket';
  const exchange = client.completeGoogleSignIn();
  assert.equal(location.href, appUrl);
  assert.notEqual(saved.getItem(pkceKey), verifier);
  await client.signOut();
  pending.resolve(response(auth()));
  await assert.rejects(exchange, googleFailed);
  assert.equal(client.getSession(), null);
});

test('另一分頁以 Email 登入或登出後，延遲的 Google 回程不能蓋掉新狀態', async () => {
  for (const phase of ['before-callback', 'during-exchange']) {
    for (const action of ['email', 'logout']) {
      const pending = deferred();
      const { client, location, saved, calls } = googleBrowser(() => pending.promise);
      const otherTab = createSupabaseClient({ storage: saved, fetchImpl: async () => response(auth('b')) });
      if (action === 'logout') await otherTab.verifyOTP('b@example.test', '123456');
      await client.signInWithGoogle();
      location.href = appUrl + '?code=ticket';
      const inFlight = phase === 'during-exchange' ? client.completeGoogleSignIn() : null;
      if (action === 'email') await otherTab.verifyOTP('b@example.test', '123456');
      else await otherTab.signOut();
      pending.resolve(response(auth('a')));
      await assert.rejects(inFlight ?? client.completeGoogleSignIn(), googleFailed);
      assert.equal(calls.length, phase === 'during-exchange' ? 1 : 0);
      assert.equal(saved.getItem(pkceKey), null);
      assert.deepEqual(createSupabaseClient({ storage: saved }).getSession(), action === 'email' ? auth('b') : null);
    }
  }
});

test('Email OTP 只送固定專案，publishable key 不當作 Bearer；未登入不呼叫資料 API', async () => {
  const a = setup();
  assert.equal(a.client.getSession(), null); assert.equal(a.calls.length, 0);
  await a.client.requestOTP(' a@example.test ');
  const call = a.calls[0];
  assert.equal(call.url, `${PROJECT_URL}/auth/v1/otp`);
  assert.deepEqual(JSON.parse(call.options.body), { email: 'a@example.test', create_user: true });
  assert.equal(call.options.headers.apikey, PUBLISHABLE_KEY);
  assert.equal(call.options.headers.Authorization, undefined);
  assert.equal(call.options.redirect, 'error'); assert.equal(call.options.cache, 'no-store');
  await assert.rejects(a.client.readCloud(), error => error.code === 'AUTH_EXPIRED');
  assert.equal(a.calls.length, 1);
});

test('6 位數驗證與 session 持久保存，重新建立 client 可使用已存登入', async () => {
  const a = setup(() => response(auth()));
  await assert.rejects(a.client.verifyOTP('a@example.test', '12345'));
  assert.equal(a.calls.length, 0);
  await a.client.verifyOTP('a@example.test', '123456');
  assert.deepEqual(JSON.parse(a.calls[0].options.body), { type: 'email', email: 'a@example.test', token: '123456' });
  assert.equal(a.client.getSession().user.id, 'a');
  const reloaded = createSupabaseClient({ storage: a.saved, fetchImpl: () => { throw new Error('should not fetch'); } });
  assert.equal(reloaded.getSession().user.email, 'a@example.test');
});

test('驗證碼錯誤/過期回應保留中文可操作訊息、不保存登入', async () => {
  for (const status of [400, 403]) {
    const a = setup(() => response({ message: 'Token expired secret internals' }, status));
    await assert.rejects(a.client.verifyOTP('a@example.test', '123456'), /驗證碼錯誤或已過期/);
    assert.equal(a.client.getSession(), null); assert.equal(a.saved.getItem(SESSION_KEY), null);
  }
});

test('建立與取消螢幕鎖定推播排程會要求背景傳送，訓練上傳維持一般請求', async () => {
  const a = setup(url => url.endsWith('/verify') ? response(auth()) : response(true));
  await a.client.verifyOTP('a@example.test', '123456');
  const deadline = '2026-12-04T01:46:00.000Z';
  await a.client.setRestPushSchedule('device', 1, deadline);
  await a.client.setRestPushSchedule('device', 2, null);
  await a.client.upload(0, {}, 'upload-id');

  const [login, scheduled, cancelled, uploaded] = a.calls;
  for (const [call, version, end] of [[scheduled, 1, deadline], [cancelled, 2, null]]) {
    assert.ok(call.url.endsWith('/rpc/set_rest_push_schedule'));
    assert.equal(call.options.method, 'POST');
    assert.equal(call.options.keepalive, true);
    assert.equal(call.options.headers.Authorization, 'Bearer access-a');
    assert.deepEqual(JSON.parse(call.options.body), { p_device_id: 'device', p_version: version, p_deadline: end });
  }
  assert.equal(login.options.keepalive, undefined);
  assert.equal(uploaded.options.keepalive, undefined);
});

test('登入驗證途中登出，舊驗證回應不得恢復登入', async () => {
  const pending = deferred(), a = setup(() => pending.promise);
  const request = a.client.verifyOTP('a@example.test', '123456');
  await a.client.signOut(); pending.resolve(response(auth()));
  await assert.rejects(request, error => error.code === 'STALE_REQUEST');
  assert.equal(a.client.getSession(), null); assert.equal(a.saved.getItem(SESSION_KEY), null);
});

test('兩個過期權杖請求共用一次 refresh，資料請求使用新 token', async () => {
  const entered = deferred(), release = deferred();
  const a = setup(async url => {
    if (url.endsWith('/verify')) return response(auth('a', 90));
    if (url.includes('/token?')) { entered.resolve(); await release.promise; return response({ ...auth(), access_token: 'fresh-access' }); }
    return response([]);
  });
  await a.client.verifyOTP('a@example.test', '123456');
  const read = a.client.readCloud(), history = a.client.listHistory(); await entered.promise;
  assert.equal(a.calls.filter(call => call.url.includes('/token?')).length, 1);
  release.resolve(); await Promise.all([read, history]);
  const dataCalls = a.calls.filter(call => call.url.includes('/rest/'));
  assert.equal(dataCalls.length, 2);
  for (const call of dataCalls) assert.equal(call.options.headers.Authorization, 'Bearer fresh-access');
  assert.equal(a.client.getSession().access_token, 'fresh-access');
});

test('refresh 途中登出，舊回應不寫 session，也不送資料請求', async () => {
  const entered = deferred(), release = deferred();
  const a = setup(async url => {
    if (url.endsWith('/verify')) return response(auth('a', 90));
    if (url.includes('/token?')) { entered.resolve(); await release.promise; return response(auth()); }
    return response(null);
  });
  await a.client.verifyOTP('a@example.test', '123456');
  const reading = a.client.readCloud(); await entered.promise;
  const signingOut = a.client.signOut(); assert.equal(a.client.getSession(), null);
  release.resolve(); await signingOut;
  await assert.rejects(reading, error => error.code === 'STALE_REQUEST');
  assert.equal(a.calls.filter(call => call.url.includes('/rest/')).length, 0);
  assert.equal(a.saved.getItem(SESSION_KEY), null);
});

test('refresh 被拒需重新登入；離線 refresh 不清除可稍後重試的登入', async () => {
  const rejected = setup(url => url.endsWith('/verify') ? response(auth('a', 90)) : response({}, 400));
  await rejected.client.verifyOTP('a@example.test', '123456');
  await assert.rejects(rejected.client.readCloud(), error => error.code === 'AUTH_EXPIRED');
  assert.equal(rejected.client.getSession(), null);
  const offline = setup(url => { if (url.endsWith('/verify')) return response(auth('a', 90)); throw new Error('offline'); });
  await offline.client.verifyOTP('a@example.test', '123456');
  await assert.rejects(offline.client.readCloud(), /無法連線/);
  assert.equal(offline.client.getSession().user.id, 'a');
});

test('資料請求途中切帳號，舊回應被丟棄', async () => {
  const entered = deferred(), release = deferred();
  const a = setup(async (url, options) => {
    if (url.endsWith('/verify')) return response(auth(JSON.parse(options.body).email[0]));
    if (url.includes('training_documents')) { entered.resolve(); await release.promise; return response([{ data: 'A private' }]); }
    return response(null);
  });
  await a.client.verifyOTP('a@example.test', '123456');
  const reading = a.client.readCloud(); await entered.promise;
  await a.client.signOut(); await a.client.verifyOTP('b@example.test', '123456');
  release.resolve(); await assert.rejects(reading, error => error.code === 'STALE_REQUEST');
  assert.equal(a.client.getSession().user.id, 'b');
});

test('RPC 與歷史路徑只傳資料與依據，絕不傳使用者 id 參數', async () => {
  const a = setup(url => url.endsWith('/verify') ? response(auth()) : response([]));
  await a.client.verifyOTP('a@example.test', '123456');
  await a.client.upload(7, { schemaVersion: 1 }, 'uuid', 'device');
  await a.client.saveConflict(7, { schemaVersion: 1 });
  await a.client.getHistory('42');
  const upload = a.calls.find(call => call.url.endsWith('/rpc/upload_training'));
  assert.deepEqual(JSON.parse(upload.options.body), { p_base_revision: 7, p_data: { schemaVersion: 1 }, p_upload_id: 'uuid', p_device: 'device' });
  const copy = a.calls.find(call => call.url.endsWith('/rpc/save_training_conflict'));
  assert.deepEqual(JSON.parse(copy.options.body), { p_base_revision: 7, p_data: { schemaVersion: 1 } });
  assert.ok(a.calls.some(call => call.url.endsWith('/training_history?id=eq.42&select=*')));
  assert.throws(() => a.client.getHistory('42&user_id=eq.other'), /找不到/);
  assert.ok(a.calls.every(call => call.url.startsWith(`${PROJECT_URL}/`)));
});

// 沿用已存的登入開啟 App；憑證不是這次換發的。
function signedIn(handler, { session = auth() } = {}) {
  const waits = [], saved = storage(), calls = [];
  saved.setItem(SESSION_KEY, JSON.stringify(session));
  const client = createSupabaseClient({ storage: saved, now: () => 100000, wait: async ms => { waits.push(ms); },
    fetchImpl: async (url, options) => { const kind = url.includes('/token?') ? 'refresh' : 'data'; calls.push([kind, kind === 'data' ? options.headers.Authorization : JSON.parse(options.body).refresh_token]); return handler(kind, calls.length, saved, options); } });
  return { client, saved, calls, waits };
}
const renewedAuth = { ...auth(), access_token: 'access-new', refresh_token: 'refresh-new', expires_in: 3600, expires_at: 1 };

test('P391 雲端回一次 401：換新憑證重試，登入保留', async () => {
  const a = signedIn((kind, count) => kind === 'refresh' ? response(renewedAuth) : count === 1 ? response({ code: 'PGRST303' }, 401) : response([]));
  assert.equal(await a.client.readCloud(), null);
  assert.deepEqual(a.calls.map(call => call[0]), ['data', 'refresh', 'data']);
  assert.equal(a.calls[2][1], 'Bearer access-new');
  assert.equal(a.client.getSession().expires_at, 3700, '到期時間以這台的時鐘計算');
  assert.deepEqual(a.waits, []);
});

test('P391 剛換發的憑證被拒：等一下用同一張再試，不再換一次', async () => {
  const a = signedIn((kind, count) => kind === 'refresh' ? response(renewedAuth) : count < 4 ? response({ code: 'PGRST303' }, 401) : response([]), { session: auth('a', 90) });
  assert.equal(await a.client.readCloud(), null);
  assert.deepEqual(a.calls.map(call => call[0]), ['refresh', 'data', 'data', 'data']);
  assert.deepEqual(a.waits, [2000, 5000]);
});

test('P391 資料介面一直回 401：不登出，視為稍後再試；換憑證被拒絕才登出', async () => {
  const stuck = signedIn(kind => kind === 'refresh' ? response(renewedAuth) : response({}, 401));
  await assert.rejects(stuck.client.readCloud(), error => error.code === 'TOKEN_REJECTED' && error.transient === true);
  assert.equal(stuck.client.getSession().refresh_token, 'refresh-new');
  assert.equal(stuck.calls.filter(call => call[0] === 'refresh').length, 1);
  const revoked = signedIn(kind => response({}, kind === 'refresh' ? 400 : 401));
  await assert.rejects(revoked.client.readCloud(), error => error.code === 'AUTH_EXPIRED');
  assert.equal(revoked.client.getSession(), null);
  assert.equal(revoked.client.signedOutByUser(), false);
});

test('P391 換憑證時斷線或伺服器忙線：登入保留', async () => {
  for (const failure of [() => { throw new Error('offline'); }, () => response({}, 503), () => response({}, 429)]) {
    const a = signedIn(kind => kind === 'refresh' ? failure() : response({}, 401));
    await assert.rejects(a.client.readCloud(), error => error.code !== 'AUTH_EXPIRED');
    assert.equal(a.client.getSession().refresh_token, 'refresh-a');
  }
});

test('P391 另一個視窗已換過憑證：直接沿用，不刪掉新的登入', async () => {
  const other = { ...auth(), access_token: 'access-other', refresh_token: 'refresh-other' };
  const before = signedIn(() => response([]), { session: auth('a', 90) });
  before.saved.setItem(SESSION_KEY, JSON.stringify(other));
  await before.client.readCloud();
  assert.deepEqual(before.calls, [['data', 'Bearer access-other']]);
  const during = signedIn((kind, count, saved) => {
    if (kind === 'data') return response([]);
    saved.setItem(SESSION_KEY, JSON.stringify(other));
    return response({}, 400);
  }, { session: auth('a', 90) });
  await during.client.readCloud();
  assert.deepEqual(during.calls.at(-1), ['data', 'Bearer access-other']);
  assert.equal(during.client.getSession().refresh_token, 'refresh-other');
  const stranger = signedIn(kind => response({}, kind === 'refresh' ? 400 : 200), { session: auth('a', 90) });
  stranger.saved.setItem(SESSION_KEY, JSON.stringify(auth('b')));
  await assert.rejects(stranger.client.readCloud(), error => error.code === 'AUTH_EXPIRED', '別的帳號的登入不沿用');
});

test('P391 記得是不是自己按登出，重新登入後清除', async () => {
  const a = setup(url => url.endsWith('/verify') ? response(auth()) : response({}));
  assert.equal(a.client.signedOutByUser(), false);
  await a.client.verifyOTP('a@example.test', '123456');
  await a.client.signOut({ byUser: false }); assert.equal(a.client.signedOutByUser(), false);
  await a.client.verifyOTP('a@example.test', '123456');
  await a.client.signOut(); assert.equal(a.client.signedOutByUser(), true);
  await a.client.verifyOTP('a@example.test', '123456'); assert.equal(a.client.signedOutByUser(), false);
});

test('網路逾時會說明', async () => {
  const saved = storage();
  const slow = createSupabaseClient({ storage: saved, timeoutMs: 1, fetchImpl: async (url, options) => new Promise((resolve, reject) => { options.signal.addEventListener('abort', () => reject(new Error('aborted'))); }) });
  await assert.rejects(slow.requestOTP('a@example.test'), /連線逾時/);
});

test('已知離線時不呼叫 fetch', async () => {
  let requests = 0;
  const client = createSupabaseClient({ storage: storage(), online: () => false, fetchImpl: () => { requests++; throw new Error('unexpected fetch'); } });
  await assert.rejects(client.requestOTP('a@example.test'), /目前離線/);
  assert.equal(requests, 0);
});

test('R8 只有伺服器忙線、逾時與連不上算暫時錯誤', () => {
  const temporary = status => new SyncRequestError('雲端請求失敗，請稍後再試。', 'REQUEST_FAILED', status).transient;
  assert.deepEqual([500, 503, 408, 429].map(temporary), [true, true, true, true]);
  assert.deepEqual([0, 400, 401, 403, 409].map(temporary), [false, false, false, false, false]);
});
