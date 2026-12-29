import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRestPushHandler, dispatchDue, isApplePushEndpoint } from '../supabase/functions/rest-push/dispatch.mjs';

const read = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
const [schema, cron, edge] = await Promise.all([
  read('../supabase/rest-push.sql'), read('../supabase/rest-push-cron.sql'), read('../supabase/functions/rest-push/index.ts'),
]);
function sqlFunction(name) { return schema.split(`function public.${name}(`)[1].split('end; $$;')[0]; }

test('訂閱和排程的 RLS 僅授權本人讀取；寫入 RPC 由 JWT 判定本人', () => {
  for (const table of ['rest_push_subscriptions', 'rest_push_schedules']) {
    assert.ok(schema.includes(`alter table public.${table} enable row level security`));
    assert.ok(schema.includes(`create policy ${table}_read_own on public.${table}\n  for select to authenticated using ((select auth.uid()) = user_id)`));
  }
  assert.match(schema, /revoke all on table public\.rest_push_subscriptions, public\.rest_push_schedules from public, anon, authenticated/);
  assert.doesNotMatch(schema, /grant (?:all|insert|update|delete) on table/i);
  for (const name of ['register_rest_push', 'disable_rest_push', 'set_rest_push_schedule']) {
    const body = sqlFunction(name);
    assert.doesNotMatch(body.split('returns boolean')[0], /user_id/);
    assert.match(body, /v_uid uuid := auth\.uid\(\)/);
    assert.match(body, /if v_uid is null then raise insufficient_privilege/);
    assert.match(body, /where user_id = v_uid and device_id = p_device_id/);
    assert.match(body, /security definer set search_path = ''/);
  }
  const granted = [...schema.matchAll(/grant execute on function ([\s\S]*?) to (\w+);/g)];
  assert.equal(granted.length, 2);
  assert.match(granted[0][1], /^public\.register_rest_push[\s\S]*public\.disable_rest_push[\s\S]*public\.set_rest_push_schedule/);
  assert.doesNotMatch(granted[0][1], /claim_rest_push|expire_rest_push/);
  assert.equal(granted[0][2], 'authenticated');
  assert.equal(granted[1][2], 'service_role');
  assert.match(schema, /public\.expire_rest_push\(uuid,uuid,uuid\) from public, anon, authenticated/);
});

test('排程 SQL 同裝置鎖定後比版號，建立/延長/取代只留最新截止，取消與派送立即清除', () => {
  const set = sqlFunction('set_rest_push_schedule');
  assert.match(set, /for update;[\s\S]*p_version < s\.last_version then return false/);
  assert.match(set, /if p_version = s\.last_version then\s+if p_deadline is null then\s+return not exists \(select 1 from public\.rest_push_schedules\s+where user_id = v_uid and device_id = p_device_id\);[\s\S]*return exists[\s\S]*version = p_version and deadline = p_deadline/);
  assert.match(set, /set last_version = p_version/);
  assert.match(set, /if p_deadline is null or p_deadline < clock_timestamp\(\) - interval '1 minute' then\s+delete from public\.rest_push_schedules/);
  assert.match(set, /on conflict \(user_id, device_id\) do update\s+set version = excluded.version, deadline = excluded.deadline, retry_after = '-infinity'/);
  const claim = sqlFunction('claim_rest_push');
  assert.match(claim, /for update;[\s\S]*not s.active or s.last_version <> p_version then return null/);
  assert.match(claim, /delete from public\.rest_push_schedules where user_id = p_user_id and device_id = p_device_id\s+and version = p_version and deadline <= clock_timestamp\(\)\s+and deadline >= clock_timestamp\(\) - interval '1 minute'/);
  assert.match(claim, /if not found then return null; end if;\s+return jsonb_build_object/);
  assert.doesNotMatch(sqlFunction('register_rest_push'), /set last_version/);
  assert.match(sqlFunction('expire_rest_push'), /registration_id = p_registration_id;\s+if found then\s+delete from public\.rest_push_schedules/);
});

test('單一五秒 Cron 查到期後合併呼叫；空輪不查 Vault、不叫 Edge，冷啟動期間暫緩重新分派', () => {
  assert.equal((cron.match(/cron\.schedule\(/g) || []).length, 2);
  assert.match(cron, /cron\.schedule\('purge-cron-history', '0 19 \* \* \*',\s+\$\$delete from cron\.job_run_details where end_time < now\(\) - interval '3 days'\$\$\)/);
  assert.match(cron, /cron\.schedule\('rest-push-due', '5 seconds'/);
  assert.match(cron, /delete from public\.rest_push_schedules where deadline < now\(\) - interval '1 minute'[\s\S]*and deadline >= now\(\) - interval '1 minute'[\s\S]*net\.http_post/);
  assert.match(cron, /set retry_after = now\(\) \+ interval '30 seconds'\s+where deadline <= now\(\) and retry_after <= now\(\)/);
  assert.match(cron, /jsonb_agg\(to_jsonb\(due\)\) into jobs from due;\s+if jobs is null then return; end if;[\s\S]*from vault\.decrypted_secrets[\s\S]*net\.http_post\(/);
  assert.equal((cron.match(/net\.http_post\(/g) || []).length, 1);
  assert.match(cron, /body := jsonb_build_object\('jobs', jobs\)/);
  assert.match(cron, /dispatch_due_rest_push\(\) from public, anon, authenticated, service_role/);
});

const user = '87654321-1234-4567-8901-000000000001';
const device = '87654321-1234-4567-8901-000000000002';
const subscription = { endpoint: 'https://web.push.apple.com/example' };
const now = Date.parse('2026-12-03T12:00:00Z');
const due = { user_id: user, device_id: device, version: 8, deadline: new Date(now).toISOString() };

test('Edge 只領取到期的有效版本，同批與併發重送只推播一次', async () => {
  let available = true;
  const claims = [], sent = [];
  const services = {
    now: () => now,
    async claim(job) {
      claims.push(job.version);
      if (job.version !== due.version || !available) return null;
      available = false;
      return { subscription, registration_id: 'current' };
    },
    async send(sub, payload) { assert.deepEqual(sub, subscription); sent.push(payload); return 201; },
  };
  const batches = await Promise.all([
    dispatchDue([{ ...due, version: 7 }, { ...due, deadline: new Date(now + 1).toISOString() }, due, due], services),
    dispatchDue([due], services),
  ]);
  assert.deepEqual(sent, [{ type: 'rest-ended', deviceId: device, version: 8 }]);
  assert.deepEqual(claims.sort(), [7, 8, 8, 8]);
  assert.equal(batches.reduce((sum, x) => sum + x.skipped, 0), 4);
});

test('404/410 只停用回報失效的那份訂閱，其餘裝置及暫時錯誤各自處理', async () => {
  const expired = [];
  const jobs = [404, 410, 429, 201].map(status => ({ ...due, version: status }));
  const result = await dispatchDue(jobs, {
    now: () => now, wait: async () => {},
    claim: async job => ({ subscription, registration_id: `registration-${job.version}` }),
    send: async (_, payload) => payload.version,
    expire: async (job, registration) => { expired.push([job.version, registration]); },
  });
  assert.deepEqual(expired.sort(), [[404, 'registration-404'], [410, 'registration-410']]);
  assert.deepEqual(result, { sent: 1, expired: 2, skipped: 0, failed: 1 });
});

test('超過一分鐘的舊休息不送；11 秒的延誤仍可在實機觀察，領取過久也重新檢查', async () => {
  let clock = now;
  const claimed = [], sent = [];
  const services = {
    now: () => clock,
    async claim(job) {
      claimed.push(job.version);
      if (job.version === 3) clock += 1100;
      return { subscription };
    },
    async send(_, payload) { sent.push(payload.version); return 201; },
  };
  for (const [version, lateMs] of [[1, 86400000], [2, 11000], [3, 59000]]) {
    const result = await dispatchDue([{ ...due, version, deadline: new Date(now - lateMs).toISOString() }], services);
    assert.equal(result.sent, version === 2 ? 1 : 0);
  }
  assert.deepEqual(claimed, [2, 3]);
  assert.deepEqual(sent, [2]);
});

test('Apple 推播目的地受限，導向被拒絕，VAPID 私鑰從 Edge Secret 取得', async () => {
  assert.equal(isApplePushEndpoint(subscription.endpoint), true);
  for (const endpoint of ['http://web.push.apple.com/token', 'https://push.apple.com@other.test/a',
    'https://push.apple.com.other.test/a', 'https://127.0.0.1/a', 'https://web.push.apple.com:8443/a']) {
    assert.equal(isApplePushEndpoint(endpoint), false);
  }
  let sent = 0;
  const result = await dispatchDue([due], {
    now: () => now, claim: async () => ({ subscription: { endpoint: 'https://other.test/a' } }),
    send: async () => { sent++; return 201; },
  });
  assert.equal(result.failed, 1);
  assert.equal(sent, 0);
  assert.match(edge, /fetch\(request.endpoint,[\s\S]*?redirect: 'error'/);
  assert.match(edge, /requireEnv\('VAPID_PRIVATE_KEY'\)/);
});

test('Edge 拒絕缺少 Cron 憑證的請求，授權請求一輪接收多筆，到期資料不從請求取得訂閱', async () => {
  const secret = 'offline-test-only'.repeat(3);
  const claimVersions = [];
  const handler = createRestPushHandler({
    secret, now: () => now, claim: async job => { claimVersions.push(job.version); return null; },
    send: async () => { throw new Error('no subscription'); },
  });
  const request = (key, body) => new Request('https://local.invalid', {
    method: 'POST', headers: { 'X-Rest-Cron-Secret': key }, body,
  });
  assert.equal((await handler(request('', '{}'))).status, 403);
  assert.equal((await handler(request(secret, 'invalid'))).status, 400);
  assert.equal((await handler(request(secret, '{}'))).status, 400);
  assert.deepEqual(claimVersions, []);
  const response = await handler(request(secret, JSON.stringify({ jobs: [due, { ...due, version: 9 }] })));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { sent: 0, skipped: 2, failed: 0, expired: 0 });
  assert.deepEqual(claimVersions, [8, 9]);
});

test('P298B SQL：每人最多 10 台推播裝置，以觸發器在新增時檢查', async () => {
  const { readFile } = await import('node:fs/promises');
  const pushSql = (await readFile(new URL('../supabase/rest-push.sql', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
  assert.match(pushSql, /before insert on public\.rest_push_subscriptions/);
  assert.match(pushSql, /where user_id = new\.user_id\n\s+and device_id <> new\.device_id and active\) >= 10 then/);
  assert.match(pushSql, /revoke all on function public\.limit_rest_push_devices\(\) from public, anon, authenticated/);
  assert.ok(pushSql.indexOf('rest_push_device_limit') < pushSql.lastIndexOf('commit;'));
});

test('P449 Apple 暫時忙線或斷線時再送一次；明確拒收不重送，通知保留 60 秒', async () => {
  const run = async answers => {
    const sent = [];
    const result = await dispatchDue([due], {
      now: () => now, wait: async () => {}, expire: async () => {},
      claim: async () => ({ subscription, registration_id: 'current' }),
      send: async () => { const answer = answers[sent.push(1) - 1]; if (answer instanceof Error) throw answer; return answer; },
    });
    return [sent.length, result.sent, result.failed];
  };
  assert.deepEqual(await run([503, 201]), [2, 1, 0]);
  assert.deepEqual(await run([Error('timeout'), 201]), [2, 1, 0]);
  assert.deepEqual(await run([429, 503, 201]), [2, 0, 1]);
  assert.deepEqual(await run([Error('a'), Error('b'), 201]), [2, 0, 1]);
  assert.deepEqual(await run([403, 201]), [1, 0, 1]);
  assert.match(edge, /TTL: 60,/);
});
