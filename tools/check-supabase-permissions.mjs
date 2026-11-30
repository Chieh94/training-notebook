// 只在使用者完成 schema.sql 後執行。無登入、無寫入有效資料、無重新導向。
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PROJECT_URL = 'https://qdpiguoxuchtuzbdcohz.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_5UqCDK-nu-to9oKW6qkPNA_FX8Jpusq';
const ZERO = '00000000-0000-0000-0000-000000000000';
const invalidInsert = { user_id: null, data: {}, schema_version: 1, revision: 1,
  upload_id: ZERO, updated_at: '2026-12-01T00:00:00Z', session_count: 0 };

export function permissionCases() {
  return ['training_documents', 'training_history'].flatMap(table => [
    { name: `未登入讀 ${table}`, method: 'GET', route: `/rest/v1/${table}?select=*&limit=1` },
    // 即使權限誤開，user_id NOT NULL 也會使整個 INSERT 失敗，不留下測試列。
    { name: `未登入新增 ${table}`, method: 'POST', route: `/rest/v1/${table}`,
      body: table === 'training_documents' ? invalidInsert : {
        user_id: null, data: {}, schema_version: 1, revision: 1,
        created_at: '2026-12-01T00:00:00Z', session_count: 0, kind: 'conflict',
      } },
    // 永不命中的條件；若錯誤地開放 UPDATE，仍不會改到任何一列。
    { name: `未登入修改 ${table}`, method: 'PATCH',
      route: `/rest/v1/${table}?and=(user_id.eq.${ZERO},user_id.neq.${ZERO})`, body: { session_count: 0 } },
  ]).concat([
    { name: '未登入呼叫 upload_training', method: 'POST', route: '/rest/v1/rpc/upload_training',
      body: { p_base_revision: 0, p_data: { schemaVersion: 1, sessions: [] }, p_upload_id: ZERO, p_device: 'permission-check' } },
    { name: '未登入呼叫 save_training_conflict', method: 'POST', route: '/rest/v1/rpc/save_training_conflict',
      body: { p_base_revision: 1, p_data: { schemaVersion: 1, sessions: [] } } },
  ]);
}

export async function checkPermissions({ fetchImpl = globalThis.fetch, onResult = () => {} } = {}) {
  const results = [];
  for (const item of permissionCases()) {
    const response = await fetchImpl(`${PROJECT_URL}${item.route}`, {
      method: item.method,
      headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      redirect: 'error', signal: AbortSignal.timeout(20000),
      ...(item.body ? { body: JSON.stringify(item.body) } : {}),
    });
    let detail;
    try { detail = await response.json(); } catch { detail = {}; }
    const result = { name: item.name, status: response.status, code: detail.code ?? null,
      passed: [401, 403].includes(response.status) && detail.code === '42501' };
    results.push(result);
    await onResult(result);
    // 權限以外的錯誤（缺表、缺函式、金鑰無效、約束錯誤等）都不算通過。
    assert.ok(result.passed,
      `${item.name} 未收到明確權限拒絕（HTTP ${response.status}, ${detail.code ?? '無代碼'}）。已停止；請檢查 SQL 是否完整執行。`);
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const dir = path.join(root, '.local', `supabase-permissions-${Date.now()}`);
  await mkdir(dir, { recursive: true });
  const report = { project: PROJECT_URL, startedAt: new Date().toISOString(), authenticated: false, results: [] };
  let failure;
  try {
    await checkPermissions({ onResult: result => {
      report.results.push(result);
      console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.name} HTTP ${result.status} ${result.code ?? ''}`);
    } });
  } catch (error) { report.error = error.message; failure = error; }
  report.finishedAt = new Date().toISOString();
  report.passed = !failure && report.results.length === permissionCases().length;
  await writeFile(path.join(dir, 'results.json'), JSON.stringify(report, null, 2));
  console.log(`證據：${path.join(dir, 'results.json')}`);
  if (failure) throw failure;
}
