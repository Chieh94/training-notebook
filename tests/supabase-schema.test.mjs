import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkPermissions, permissionCases, PROJECT_URL } from '../tools/check-supabase-permissions.mjs';

const sql = (await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

test('SQL：兩表 user_id 外鍵以可重貼的交易改成 ON DELETE CASCADE', () => {
  for (const table of ['training_documents', 'training_history']) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${table} \\([\\s\\S]*?user_id uuid[^\\n]*references auth\\.users\\(id\\) on delete cascade`, 'i'));
    const migration = `alter table public\\.${table}\\s+drop constraint if exists ${table}_user_id_fkey,\\s+add constraint ${table}_user_id_fkey foreign key \\(user_id\\) references auth\\.users\\(id\\) on delete cascade;`;
    assert.match(sql, new RegExp(`begin;[\\s\\S]*${migration}[\\s\\S]*commit;`, 'i'));
  }
});

test('SQL：兩表 RLS 僅本人 SELECT，App 角色沒有直接寫表權限', () => {
  for (const table of ['training_documents', 'training_history']) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, 'i'));
    assert.match(sql, new RegExp(`create policy ${table}_read_own on public\\.${table}\\s+for select to authenticated using \\(\\(select auth\\.uid\\(\\)\\) = user_id\\)`, 'i'));
  }
  assert.match(sql, /revoke all on table public\.training_documents, public\.training_history from public, anon, authenticated/i);
  assert.match(sql, /grant select on table public\.training_documents, public\.training_history to authenticated/i);
  assert.doesNotMatch(sql, /grant\s+(?:all|insert|update|delete)\s+on\s+(?:table\s+)?public\.training_(?:documents|history)/i);
});

test('SQL：兩個 API 函式自取 auth.uid、拒絕匿名、使用相同交易鎖與固定 search_path', () => {
  for (const name of ['upload_training', 'save_training_conflict']) {
    const body = sql.match(new RegExp(`create or replace function public\\.${name}\\(([\\s\\S]*?)\\$function\\$;`))[1];
    const parameters = body.slice(0, body.indexOf(')\nreturns'));
    assert.doesNotMatch(parameters, /user_id|account_id/i);
    assert.match(body, /v_uid uuid := auth\.uid\(\)/);
    assert.match(body, /if v_uid is null then[\s\S]*?errcode = '42501'/);
    assert.match(body, /security definer set search_path = ''/);
    assert.match(body, /pg_catalog\.pg_advisory_xact_lock\(pg_catalog\.hashtextextended\(v_uid::text, 938411\)\)/);
    assert.match(body, /where user_id = v_uid for update/);
    assert.match(body, /v_current\.revision <> p_base_revision/);
    assert.match(sql, new RegExp(`revoke all on function public\\.${name}\\([^;]+ from public, anon, authenticated`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${name}\\([^;]+ to authenticated`));
  }
  assert.match(sql, /if p_base_revision <> 0 then/);
  assert.match(sql, /if v_current\.upload_id = p_upload_id then[\s\S]*?return jsonb_build_object\('status', 'ok'/);
});

test('SQL：舊主表由 trigger 存一般歷史；一般歷史依 P319 整理，衝突副本留最近 5 份', () => {
  assert.match(sql, /before update on public\.training_documents/);
  assert.match(sql, /values \(old\.user_id, old\.data, old\.schema_version, old\.revision, old\.updated_at, old\.session_count, 'normal'\)/);
  assert.match(sql, /kind = 'conflict' order by id desc offset 5/);
  const trigger = sql.match(/create or replace function public\.archive_training_document\(\)[\s\S]*?\$function\$;/)[0];
  assert.ok(trigger.indexOf('insert into public.training_history') < trigger.indexOf('perform public.prune_training_history(old.user_id)'));
  const conflict = sql.slice(sql.indexOf('create or replace function public.save_training_conflict'));
  assert.doesNotMatch(conflict, /(?:insert into|update) public\.training_documents/);
});

test('未登入權限檢查：只連指定專案、無 bearer token、拒絕重新導向，8 項皆需 42501', async () => {
  const calls = [];
  const results = await checkPermissions({ fetchImpl: async (url, options) => {
    calls.push({ url, options });
    assert.equal(new URL(url).origin, PROJECT_URL);
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(options.headers.apikey.startsWith('sb_publishable_'), true);
    return new Response(JSON.stringify({ code: '42501', message: 'permission denied' }), { status: 401 });
  } });
  assert.equal(results.length, 8);
  assert.ok(results.every(result => result.passed));
  for (const item of permissionCases().filter(item => item.method === 'POST' && !item.route.includes('/rpc/'))) {
    assert.equal(item.body.user_id, null, 'INSERT 必定不能新增有效資料');
  }
  for (const item of permissionCases().filter(item => item.method === 'PATCH')) {
    assert.match(item.route, /and=\(user_id\.eq\.([^,]+),user_id\.neq\.\1\)/);
  }
  assert.equal(calls.length, 8);
});

for (const [status, code] of [[404, 'PGRST205'], [400, '23502'], [401, 'PGRST301'], [200, null]]) {
  test(`未登入權限檢查：HTTP ${status} / ${code} 不當作通過，立即停止`, async () => {
    let calls = 0;
    await assert.rejects(checkPermissions({ fetchImpl: async () => {
      calls++;
      return new Response(JSON.stringify({ code }), { status });
    } }), /未收到明確權限拒絕/);
    assert.equal(calls, 1);
  });
}

test('P315 SQL：主表與歷史表單份資料上限 10 MB，可重貼', () => {
  for (const table of ['training_documents', 'training_history']) {
    assert.match(sql, new RegExp(`alter table public\\.${table}\\s+drop constraint if exists ${table}_data_size,\\s+add constraint ${table}_data_size check \\(octet_length\\(data::text\\) <= 10485760\\);`));
  }
  assert.ok(sql.indexOf('training_history_data_size') < sql.indexOf('commit;'));
});

test('P313／P319 SQL：衝突副本留最新 5 份，兩種歷史既有多出 5 份的都清掉', () => {
  assert.equal((sql.match(/order by id desc offset 5\)/g) || []).length, 1);
  assert.doesNotMatch(sql, /offset 20/);
  assert.match(sql, /partition by user_id, kind order by id desc\) as position[\s\S]*ranked\.position > 5/);
  assert.ok(sql.indexOf('ranked.position > 5') < sql.indexOf('commit;'));
});

test('P319 SQL：最近 2 份加另外 3 個日期各最後 1 份，只整理本人的一般歷史，App 不能直接呼叫', () => {
  const body = sql.match(/create or replace function public\.prune_training_history\(p_user_id uuid\)[\s\S]*?\$function\$;/)[0];
  assert.match(body, /security definer set search_path = ''/);
  assert.match(body, /delete from public\.training_history\s+where user_id = p_user_id and kind = 'normal' and id not in/);
  assert.match(body, /position <= 2/);
  assert.match(body, /at time zone 'Asia\/Taipei'\)::date/);
  assert.match(body, /day not in \(select day from recent\)\s+group by day order by day desc limit 3/);
  assert.match(sql, /revoke all on function public\.prune_training_history\(uuid\) from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /grant execute on function public\.prune_training_history/);
  assert.doesNotMatch(body, /training_documents/);
});
