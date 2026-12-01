import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCrossAccount, projectRequester, parseArgs, containsPrivilegedKey, PROJECT_URL } from '../tools/check-cross-account.mjs';

const ownerId = '11111111-1111-4111-8111-111111111111';
const accountId = '22222222-2222-4222-8222-222222222222';
const email = 'test-b@example.invalid';
const accessToken = 'memory-only-access-value';
const code = '123456';
const response = (data, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status });
const clone = value => structuredClone(value);

function fixture(override = () => undefined) {
  const calls = [], history = [];
  let document = null, nextId = 1;
  const fetchImpl = async (url, options) => {
    const parsed = new URL(url), body = options.body ? JSON.parse(options.body) : undefined;
    const call = { url: parsed, options, body }; calls.push(call);
    assert.equal(parsed.origin, PROJECT_URL);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.cache, 'no-store');
    assert.ok(options.signal instanceof AbortSignal);
    assert.notEqual(options.method, 'DELETE');
    const customized = await override(call, { document, history });
    if (customized !== undefined) return customized;
    if (parsed.pathname.endsWith('/otp')) return response({});
    if (parsed.pathname.endsWith('/verify')) {
      assert.equal(body.token, code);
      return response({ access_token: accessToken, refresh_token: 'memory-only-refresh-value', user: { id: accountId, email } });
    }
    if (parsed.pathname.endsWith('/logout')) {
      assert.equal(parsed.searchParams.get('scope'), 'local');
      return response(null, 204);
    }
    if (!options.headers.Authorization) return response({ code: '42501' }, 401);
    assert.equal(options.headers.Authorization, `Bearer ${accessToken}`);
    const table = parsed.pathname.split('/').at(-1);
    if (!parsed.pathname.includes('/rpc/')) {
      if (options.method !== 'GET') {
        assert.equal(body.data, null, '即使權限誤開也不寫入有效資料');
        return response({ code: '42501' }, 403);
      }
      const who = parsed.searchParams.get('user_id');
      if (who === `eq.${ownerId}`) return response([]);
      assert.equal(who, `eq.${accountId}`);
      return response(table === 'training_documents' ? document ? [document] : [] : history);
    }
    if (Object.hasOwn(body, 'user_id') || Object.hasOwn(body, 'p_user_id')) {
      assert.equal(body.p_data, null);
      assert.equal(body.p_base_revision, -1);
      return response({ code: 'PGRST202' }, 404);
    }
    if (table === 'upload_training') {
      assert.equal(body.p_base_revision, document?.revision ?? 0);
      if (document) history.push({ id: nextId++, user_id: accountId, data: clone(document.data), revision: document.revision, kind: 'normal' });
      document = { user_id: accountId, data: clone(body.p_data), revision: body.p_base_revision + 1,
        upload_id: body.p_upload_id, updated_at: '2026-12-01T00:00:00Z', session_count: 0 };
      return response({ status: 'ok', revision: document.revision, upload_id: body.p_upload_id });
    }
    assert.equal(table, 'save_training_conflict');
    assert.equal(body.p_base_revision, document.revision);
    history.push({ id: nextId++, user_id: accountId, data: clone(body.p_data), revision: document.revision, kind: 'conflict' });
    return response({ status: 'ok', revision: document.revision });
  };
  return { calls, history, fetchImpl, run: (options = {}) => checkCrossAccount({ ownerId, email,
    readCode: async () => code, checkRepo: async () => true, fetchImpl, ...options }) };
}
const validWrites = calls => calls.filter(call => call.url.pathname.includes('/rpc/') && call.options.headers.Authorization && call.body.p_data !== null);

test('P60：逐列驗權限、正常乙資料與兩種歷史；報表沒有登入資訊或識別碼', async () => {
  const server = fixture();
  const report = await server.run();
  assert.equal(report.passed, true);
  assert.equal(report.results.length, 39);
  assert.ok(report.results.every(item => item.passed));
  assert.equal(server.history.length, 2);
  assert.equal(validWrites(server.calls).length, 3);
  assert.equal(server.calls.at(-1).url.pathname, '/auth/v1/logout');
  for (const value of [ownerId, accountId, email, accessToken, 'memory-only-refresh-value', code]) {
    assert.equal(JSON.stringify(report).includes(value), false);
  }
  assert.ok(report.limitations.some(text => text.includes('前後快照')));
});

test('P60：甲乙相同帳號即停止，已取得 session 仍登出', async () => {
  const server = fixture();
  const report = await server.run({ ownerId: accountId });
  assert.equal(report.passed, false);
  assert.equal(validWrites(server.calls).length, 0);
  assert.equal(server.calls.at(-1).url.pathname, '/auth/v1/logout');
});

test('P60：乙已有資料即停止，不覆寫，仍登出', async () => {
  const server = fixture(call => call.options.headers.Authorization && call.url.pathname.endsWith('/training_documents')
    && call.options.method === 'GET' ? response([{ user_id: accountId }]) : undefined);
  const report = await server.run();
  assert.equal(report.passed, false);
  assert.match(report.stoppedReason, /乙已有/);
  assert.equal(validWrites(server.calls).length, 0);
  assert.equal(server.calls.at(-1).url.pathname, '/auth/v1/logout');
});

for (const [status, body] of [[204, null], [400, { code: '23502' }], [404, { code: 'PGRST205' }]]) {
  test(`P60：直接寫表 HTTP ${status} 不是權限成功，停止後不呼叫寫入函式`, async () => {
    const server = fixture(call => call.options.headers.Authorization && call.url.pathname.endsWith('/training_documents')
      && call.options.method === 'POST' ? response(body, status) : undefined);
    const report = await server.run();
    assert.equal(report.passed, false);
    assert.equal(validWrites(server.calls).length, 0);
    assert.equal(server.calls.at(-1).url.pathname, '/auth/v1/logout');
  });
}

test('P60：讀到甲資料即停止；不得靠後續步驟掩蓋洩漏', async () => {
  const server = fixture(call => call.url.searchParams.get('user_id') === `eq.${ownerId}`
    ? response([{ user_id: ownerId, private: 'must-not-be-reported' }]) : undefined);
  const report = await server.run();
  assert.equal(report.passed, false);
  assert.equal(validWrites(server.calls).length, 0);
  assert.equal(JSON.stringify(report).includes('must-not-be-reported'), false);
});

test('P60：函式意外接受頂層甲 id 即停止；探測參數本身不可產生有效資料', async () => {
  const server = fixture(call => call.options.headers.Authorization && Object.hasOwn(call.body || {}, 'p_user_id')
    ? response({ status: 'ok' }) : undefined);
  const report = await server.run();
  assert.equal(report.passed, false);
  assert.equal(validWrites(server.calls).length, 0);
});

test('P60：函式根本不存在不能把頂層參數拒絕誤當全部通過', async () => {
  const server = fixture(call => call.options.headers.Authorization && call.url.pathname.includes('/rpc/')
    ? response({ code: 'PGRST202' }, 404) : undefined);
  const report = await server.run();
  assert.equal(report.passed, false);
  assert.equal(validWrites(server.calls).length, 1);
  assert.equal(server.calls.at(-1).url.pathname, '/auth/v1/logout');
});

test('P60：連線錯誤不洩漏原文，登入後失敗仍登出', async () => {
  const server = fixture(call => {
    if (call.options.headers.Authorization && call.url.pathname.endsWith('/training_documents')) throw new Error(`${email} ${accessToken}`);
  });
  const report = await server.run();
  assert.equal(report.passed, false);
  assert.match(report.stoppedReason, /連線失敗/);
  assert.equal(JSON.stringify(report).includes(accessToken), false);
  assert.equal(JSON.stringify(report).includes(email), false);
  assert.equal(server.calls.at(-1).url.pathname, '/auth/v1/logout');
});

test('P60：登出失敗不標全部通過', async () => {
  const server = fixture(call => call.url.pathname.endsWith('/logout') ? response({ code: '42501' }, 403) : undefined);
  const report = await server.run();
  assert.equal(report.passed, false);
  assert.equal(report.logoutFailed, true);
});

test('P60：未登入測試失敗或 repo 有秘密都在寄信前停止', async () => {
  const server = fixture(call => !call.options.headers.Authorization ? response({ code: '23502' }, 400) : undefined);
  assert.equal((await server.run()).passed, false);
  assert.equal(server.calls.length, 1);
  const second = fixture();
  assert.equal((await second.run({ checkRepo: async () => false })).passed, false);
  assert.equal(second.calls.length, 0);
});

test('P60：固定來源、固定路徑，拒絕外站、繞徑及 DELETE 而不發請求', async () => {
  let calls = 0;
  const request = projectRequester(async () => { calls++; });
  for (const route of ['https://example.invalid', '//example.invalid/rest/v1/training_documents', '/auth/v1/admin/users', '/rest/v1/training_documents/../../outside', '/rest/v1/training_documents\\@example.invalid']) {
    await assert.rejects(request(route));
  }
  await assert.rejects(request('/rest/v1/training_documents', { method: 'DELETE' }));
  assert.equal(calls, 0);
});

test('P60：只接受非機密 CLI 選項，拒絕 argv 憑證及自訂 host', () => {
  assert.deepEqual(parseArgs(['--help']), { help: true });
  assert.deepEqual(parseArgs(['--owner-id', ownerId, '--report', '.local/new-report.json']), { ownerId, reportPath: '.local/new-report.json' });
  for (const flag of ['--email', '--code', '--token', '--host']) assert.throws(() => parseArgs([flag, 'value']));
  assert.throws(() => parseArgs(['--owner-id', 'not-a-uuid']));
  assert.throws(() => parseArgs(['--report', 'a', '--report', 'b']));
});

test('P60：本機掃描區分實際高權限金鑰與文件中的權限用語', () => {
  assert.equal(containsPrivilegedKey('service_role / secret key are forbidden'), false);
  assert.equal(containsPrivilegedKey('sb_publishable_public-only-value'), false);
  assert.equal(containsPrivilegedKey('sb_' + 'secret_' + 'sample-value-123456789'), true);
  const jwt = role => [Buffer.from('{"alg":"HS256"}').toString('base64url'), Buffer.from(JSON.stringify({ role })).toString('base64url'), 'signature'].join('.');
  assert.equal(containsPrivilegedKey(jwt('service_role')), true);
  assert.equal(containsPrivilegedKey(jwt('anon')), false);
});
