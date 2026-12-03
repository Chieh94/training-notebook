import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createCloudFixture } from './browser-cloud-fixture.mjs';
import { createState } from '../src/core.mjs';

const url = 'https://qdpiguoxuchtuzbdcohz.supabase.co';
const request = (fixture, pathname, { method = 'GET', body, user = 'a' } = {}) => fixture.response({
  url: `${url}${pathname}`, method, headers: { Authorization: `Bearer access-${user}`, Origin: 'http://127.0.0.1:1234' },
  ...(body ? { postData: JSON.stringify(body) } : {}),
});

test('browser fixture：Google 授權只回本機、PKCE 配對與代碼一次性、OPTIONS 提供 CORS', () => {
  const fixture = createCloudFixture();
  const verifier = 'a'.repeat(43);
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const redirect = 'http://127.0.0.1:1234/';
  const authorize = redirect_to => request(fixture, '/auth/v1/authorize?' + new URLSearchParams({
    provider: 'google', redirect_to, code_challenge: challenge, code_challenge_method: 's256',
  }));
  const exchange = (auth_code, code_verifier) => request(fixture, '/auth/v1/token?grant_type=pkce', {
    method: 'POST', body: { auth_code, code_verifier },
  });
  assert.equal(authorize('https://example.invalid/').status, 400);
  const callback = authorize(redirect);
  assert.equal(callback.status, 302);
  const returned = new URL(callback.headers.Location);
  assert.equal(returned.origin + returned.pathname, redirect);
  assert.equal(exchange(returned.searchParams.get('code'), 'b'.repeat(43)).status, 400);
  const code = new URL(authorize(redirect).headers.Location).searchParams.get('code');
  const session = exchange(code, verifier);
  assert.equal(session.status, 200);
  assert.equal(session.body.user.id, fixture.accounts.a.id);
  assert.equal(session.body.access_token, 'access-a');
  assert.equal(exchange(code, verifier).status, 400);
  const preflight = request(fixture, '/rest/v1/training_documents', { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers['Access-Control-Allow-Origin'], 'http://127.0.0.1:1234');
});

test('browser fixture：OTP 錯誤不登入、正確提供同帳號 token、OPTIONS 提供 CORS', () => {
  const fixture = createCloudFixture();
  const verify = token => request(fixture, '/auth/v1/verify', { method: 'POST', body: { email: 'a@example.test', type: 'email', token } });
  assert.equal(verify('000000').status, 403);
  const session = verify('123456');
  assert.equal(session.status, 200);
  assert.equal(session.body.user.id, fixture.accounts.a.id);
  assert.equal(session.body.access_token, 'access-a');
  const preflight = request(fixture, '/rest/v1/training_documents', { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers['Access-Control-Allow-Origin'], 'http://127.0.0.1:1234');
});

test('browser fixture：首次 CAS、冪等重送、衝突副本與正常歷史互相獨立', () => {
  const fixture = createCloudFixture();
  const first = createState('2026-12-01');
  const upload = (revision, data, id) => request(fixture, '/rest/v1/rpc/upload_training', {
    method: 'POST', body: { p_base_revision: revision, p_data: data, p_upload_id: id, p_device: 'browser' },
  });
  assert.equal(upload(0, first, 'first').body.revision, 1);
  assert.equal(upload(0, first, 'first').body.revision, 1);
  assert.equal(fixture.uploads.length, 1);
  assert.equal(upload(0, first, 'second').body.status, 'conflict');
  const local = structuredClone(first);
  local.profile.background = 'different local';
  assert.equal(request(fixture, '/rest/v1/rpc/save_training_conflict', { method: 'POST',
    body: { p_base_revision: 1, p_data: local } }).body.status, 'ok');
  assert.equal(fixture.history[0].kind, 'conflict');
  assert.deepEqual(fixture.rows.get(fixture.accounts.a.id).data, first);
  for (let index = 1; index <= 22; index++) {
    const data = structuredClone(first);
    data.profile.background = `revision ${index + 1}`;
    assert.equal(upload(index, data, `upload-${index}`).body.revision, index + 1);
  }
  assert.equal(fixture.history.filter(item => item.kind === 'normal').length, 20);
  assert.equal(fixture.history.filter(item => item.kind === 'conflict').length, 1);
  assert.equal(fixture.rows.get(fixture.accounts.a.id).revision, 23);
});

test('browser fixture：帳號分開、故障只作用指定路由一次', () => {
  const fixture = createCloudFixture();
  fixture.seed('a', createState('2026-12-01'));
  assert.deepEqual(request(fixture, '/rest/v1/training_documents', { user: 'b' }).body, []);
  assert.deepEqual(request(fixture, `/rest/v1/training_documents?user_id=eq.${fixture.accounts.a.id}`, { user: 'b' }).body, []);
  fixture.failNext('/rest/v1/training_documents');
  assert.equal(request(fixture, '/rest/v1/training_history').status, 200);
  assert.equal(request(fixture, '/rest/v1/training_documents').status, 503);
  assert.equal(request(fixture, '/rest/v1/training_documents').status, 200);
  assert.throws(() => fixture.response({ url: 'https://example.test/' }), /unknown origin/);
});
