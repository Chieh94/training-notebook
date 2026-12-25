// Browser check 專用的離線伺服器：由 CDP 在請求送出前 fulfill，不連真實 Supabase。
// 這個 fixture 驗證 UI 整合流程，不能代替 schema.sql 的實際權限驗收。
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

const PROJECT = 'https://qdpiguoxuchtuzbdcohz.supabase.co';
const clone = value => structuredClone(value);

export function createCloudFixture(redirectTo = 'http://127.0.0.1:1234/') {
  const accounts = {
    a: { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.test' },
    b: { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.test' },
  };
  const rows = new Map();
  const history = [];
  const documentReads = [];
  const uploads = [];
  const authCodes = new Map();
  const calls = [];
  const pushDevices = new Map();
  const faults = [];
  let historyId = 0;
  let clock = Date.parse('2026-12-01T00:00:00Z');
  const now = () => new Date(++clock).toISOString();
  const account = value => accounts[value] ?? Object.values(accounts).find(item => item.id === value || item.email === value);
  const keyFor = user => Object.keys(accounts).find(key => accounts[key].id === user?.id);
  const metadata = (row, status) => ({ status, revision: row?.revision ?? 0,
    upload_id: row?.upload_id ?? null, updated_at: row?.updated_at ?? null, session_count: row?.session_count ?? 0 });
  const count = data => data.sessions.filter(session => session.counted === true).length;

  function remember(row, kind, data = row.data) {
    const item = { id: ++historyId, user_id: row.user_id, data: clone(data), schema_version: data.schemaVersion,
      revision: row.revision, created_at: kind === 'normal' ? row.updated_at : now(), session_count: count(data), kind };
    history.push(item);
    const prune = history.filter(item => item.user_id === row.user_id && item.kind === kind)
      .sort((a, b) => b.id - a.id).slice(20);
    for (const item of prune) history.splice(history.indexOf(item), 1);
    return item;
  }

  // 模擬另一台成功上傳；會保存舊版並遞增修訂。user 可用 a/b、UUID 或 email。
  function seed(user, data, options = {}) {
    const owner = account(user);
    if (!owner) throw new Error(`Unknown fixture account: ${user}`);
    const old = rows.get(owner.id);
    if (old) remember(old, 'normal');
    const row = { user_id: owner.id, data: clone(data), schema_version: data.schemaVersion,
      revision: options.revision ?? (old?.revision ?? 0) + 1,
      upload_id: options.upload_id ?? randomUUID(), updated_at: options.updated_at ?? now(),
      device: options.device ?? 'fixture-other-device', session_count: count(data) };
    rows.set(owner.id, row);
    return clone(row);
  }

  const fixture = { accounts, rows, history, uploads, calls, documentReads, faults, seed, online: true, googleAccount: 'a' };
  fixture.failNext = (pathname, status = 503) => faults.push({ pathname, status });
  fixture.response = request => {
    const url = new URL(request.url);
    if (url.origin !== PROJECT) throw new Error(`Fixture refuses unknown origin: ${url.origin}`);
    const method = (request.method ?? 'GET').toUpperCase();
    const headers = Object.fromEntries(Object.entries(request.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]));
    const responseHeaders = {
      'Content-Type': 'application/json', 'Access-Control-Allow-Origin': headers.origin ?? '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, prefer, x-client-info',
      'Access-Control-Expose-Headers': 'Content-Range', 'Vary': 'Origin',
    };
    const send = (status, body) => ({ status, body: clone(body), headers: responseHeaders });
    let body;
    try {
      const raw = request.postData ?? request.body;
      body = typeof raw === 'string' ? JSON.parse(raw) : raw ?? {};
    } catch { return send(400, { code: 'PGRST102', message: 'Invalid JSON' }); }
    const token = String(headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    const user = accounts[token.replace(/^access-/, '')];
    calls.push({ method, pathname: url.pathname, search: url.search, userId: user?.id ?? null, body: clone(body) });
    if (method === 'OPTIONS') return send(204, '');
    if (!fixture.online) return send(503, { code: 'fixture_offline', message: 'Offline fixture' });
    const faultIndex = faults.findIndex(fault => fault.pathname === url.pathname && (!fault.method || fault.method === method));
    if (faultIndex >= 0) {
      const fault = faults.splice(faultIndex, 1)[0];
      return send(fault.status ?? 503, fault.body ?? { code: 'fixture_failure', message: 'Simulated failure' });
    }
    const session = owner => ({ access_token: `access-${keyFor(owner)}`, refresh_token: `refresh-${keyFor(owner)}`,
      expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer',
      user: { ...owner, aud: 'authenticated', role: 'authenticated' } });
    if (url.pathname === '/auth/v1/otp' && method === 'POST') {
      if (fixture.signupFull && !account(body.email)) return send(403, { code: 403, msg: 'SIGNUP_FULL' });
      return account(body.email) ? send(200, {}) : send(400, { msg: 'Unknown test email' });
    }
    if (url.pathname === '/auth/v1/verify' && method === 'POST') {
      const owner = account(body.email);
      return owner && body.token === '123456' && body.type === 'email'
        ? send(200, session(owner)) : send(403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
    }
    if (url.pathname === '/auth/v1/authorize' && method === 'GET') {
      const params = url.searchParams, challenge = params.get('code_challenge');
      if (params.get('provider') !== 'google' || params.get('redirect_to') !== redirectTo
        || params.get('code_challenge_method') !== 's256' || !/^[\w-]{43}$/.test(challenge ?? '')) {
        return send(400, { msg: 'Invalid Google PKCE request' });
      }
      const callback = new URL(redirectTo);
      const owner = account(fixture.googleAccount);
      if (owner) {
        const code = randomUUID();
        authCodes.set(code, { owner, challenge });
        callback.searchParams.set('code', code);
      } else {
        callback.searchParams.set('error', 'access_denied');
        callback.searchParams.set('error_description', fixture.signupFull ? 'SIGNUP_FULL' : 'Fixture sign-in cancelled');
      }
      fixture.lastGoogleReturn = callback.href;
      return { status: 302, body: '', headers: { Location: callback.href, 'Cache-Control': 'no-store' } };
    }
    if (url.pathname === '/auth/v1/token' && method === 'POST' && url.searchParams.get('grant_type') === 'pkce') {
      const entry = authCodes.get(body.auth_code);
      authCodes.delete(body.auth_code);
      const verifier = body.code_verifier;
      return entry && typeof verifier === 'string' && /^[A-Za-z0-9._~-]{43,128}$/.test(verifier)
        && createHash('sha256').update(verifier).digest('base64url') === entry.challenge
        ? send(200, session(entry.owner)) : send(400, { msg: 'Invalid authorization code or verifier' });
    }
    if (url.pathname === '/auth/v1/token' && method === 'POST' && url.searchParams.get('grant_type') === 'refresh_token') {
      const owner = accounts[String(body.refresh_token).replace(/^refresh-/, '')];
      return owner ? send(200, session(owner)) : send(401, { error_code: 'refresh_token_not_found', msg: 'Invalid refresh token' });
    }
    if (url.pathname === '/auth/v1/logout' && method === 'POST') return send(204, '');
    if (url.pathname === '/auth/v1/user' && method === 'GET') return user ? send(200, user) : send(401, { msg: 'Invalid JWT' });
    if (!user) return send(401, { code: '42501', message: 'Authentication required' });
    const rpc = '/rest/v1/rpc/';
    const deviceKey = device => `${user.id}/${device}`;
    if (url.pathname === rpc + 'register_rest_push' && method === 'POST') {
      if (!body.p_device_id || !body.p_subscription?.keys?.p256dh || !body.p_subscription?.keys?.auth)
        return send(400, { message: 'Missing device or subscription' });
      const key = deviceKey(body.p_device_id);
      pushDevices.set(key, { active: true, last_version: pushDevices.get(key)?.last_version ?? 0 });
      return send(200, true);
    }
    if (url.pathname === '/rest/v1/rest_push_subscriptions' && method === 'GET') {
      const device = url.searchParams.get('device_id')?.replace(/^eq\./, '');
      const row = pushDevices.get(deviceKey(device));
      return send(200, row ? [row] : []);
    }
    if (url.pathname === rpc + 'set_rest_push_schedule' && method === 'POST') {
      const device = pushDevices.get(deviceKey(body.p_device_id));
      if (!device?.active || body.p_version <= device.last_version) return send(200, false);
      device.last_version = body.p_version;
      return send(200, true);
    }
    if (url.pathname === rpc + 'disable_rest_push' && method === 'POST') {
      const device = pushDevices.get(deviceKey(body.p_device_id));
      if (device) device.active = false;
      return send(200, true);
    }
    if (url.pathname === '/rest/v1/training_documents' && method === 'GET') {
      const wanted = url.searchParams.get('user_id');
      const row = (!wanted || wanted === `eq.${user.id}`) ? rows.get(user.id) : null;
      const fields = url.searchParams.get('select');
      documentReads.push(fields || '*');
      return send(200, row ? [!fields || fields === '*' ? row : Object.fromEntries(fields.split(',').map(key => [key, row[key]]))] : []);
    }
    if (url.pathname === '/rest/v1/training_history' && method === 'GET') {
      const id = url.searchParams.get('id');
      const wanted = url.searchParams.get('user_id');
      const fields = url.searchParams.get('select');
      const result = history.filter(item => item.user_id === user.id && (!wanted || wanted === `eq.${user.id}`)
        && (!id || id === `eq.${item.id}`))
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
        .slice(0, Number(url.searchParams.get('limit') ?? 40))
        .map(item => !fields || fields === '*' ? item : Object.fromEntries(fields.split(',').map(key => [key, item[key]])));
      return send(200, result);
    }
    if (url.pathname === '/rest/v1/rpc/upload_training' && method === 'POST') {
      if (Object.keys(body).some(key => !['p_base_revision', 'p_data', 'p_upload_id', 'p_device'].includes(key))) {
        return send(404, { code: 'PGRST202', message: 'Unknown RPC arguments' });
      }
      const old = rows.get(user.id);
      if (old?.upload_id === body.p_upload_id) {
        return isDeepStrictEqual(old.data, body.p_data) ? send(200, metadata(old, 'ok'))
          : send(400, { code: '22023', message: 'Upload ID already used for different data' });
      }
      if ((old?.revision ?? 0) !== body.p_base_revision) return send(200, metadata(old, 'conflict'));
      const row = seed(user.id, body.p_data, { upload_id: body.p_upload_id, device: body.p_device ?? '' });
      uploads.push(clone(row));
      return send(200, metadata(row, 'ok'));
    }
    if (url.pathname === '/rest/v1/rpc/save_training_conflict' && method === 'POST') {
      if (Object.keys(body).some(key => !['p_base_revision', 'p_data'].includes(key))) {
        return send(404, { code: 'PGRST202', message: 'Unknown RPC arguments' });
      }
      const row = rows.get(user.id);
      if (!row || row.revision !== body.p_base_revision) return send(200, metadata(row, 'conflict'));
      remember(row, 'conflict', body.p_data);
      return send(200, metadata(row, 'ok'));
    }
    if (/^\/rest\/v1\/training_(documents|history)$/.test(url.pathname)) {
      return send(403, { code: '42501', message: 'Permission denied' });
    }
    return send(404, { code: 'fixture_unhandled', message: `Unhandled fixture route: ${method} ${url.pathname}` });
  };
  return fixture;
}
