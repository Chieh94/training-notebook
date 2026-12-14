import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, saveSession, startSession, updateRow } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { createSupabaseClient } from '../src/supabase.mjs';

function dumbbellBackup() {
  const state = createState('2026-12-01');
  const move = state.exercises.find(exercise => exercise.name === '上斜啞鈴臥推');
  const session = startSession(state, 2, '2026-12-02');
  const index = session.rows.findIndex(row => row.exercise.id === move.id);
  session.rows[index] = updateRow(session.rows[index], { weight: 12, value: 5 }, true);
  session.ended = true;
  return { json: JSON.parse(exportJSON(saveSession(state, session))), index };
}

test('啞鈴紀錄單位只接受 kg、lb 或不存在', () => {
  const { json, index } = dumbbellBackup();
  const row = json.sessions[0].rows[index];
  assert.ok(['kg', 'lb'].includes(row.exercise.recordedDumbbellUnit));
  for (const unit of ['kg', 'lb']) {
    row.exercise.recordedDumbbellUnit = unit;
    assert.equal(parseBackup(JSON.stringify(json)).sessions[0].rows[index].exercise.recordedDumbbellUnit, unit);
  }
  for (const unit of ['<b>x</b>', 'KG', '', null, 5]) {
    row.exercise.recordedDumbbellUnit = unit;
    assert.throws(() => parseBackup(JSON.stringify(json)), /重量單位/);
  }
  delete row.exercise.recordedDumbbellUnit;
  assert.doesNotThrow(() => parseBackup(JSON.stringify(json)));
});

const session = { user: { id: 'a', email: 'a@example.test' }, access_token: 'access-a', refresh_token: 'refresh-a', expires_at: 9999999999 };
function client(body, status) {
  const values = new Map([['training-notebook-auth-v1', JSON.stringify(session)]]);
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  return createSupabaseClient({ storage, now: () => 100000, fetchImpl: async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }) });
}

test('超過資料庫大小上限時回傳專屬提示，其他檢查錯誤仍是一般失敗', async () => {
  for (const name of ['training_documents_data_size', 'training_history_data_size']) {
    const full = client({ code: '23514', message: `new row for relation violates check constraint "${name}"` }, 400);
    await assert.rejects(full.upload(0, {}, 'u1'), error => error.code === 'DATA_TOO_LARGE' && /10 MB/.test(error.message));
    await assert.rejects(full.saveConflict(0, {}), error => error.code === 'DATA_TOO_LARGE');
  }
  const other = client({ code: '23514', message: 'violates check constraint "other_check"' }, 400);
  await assert.rejects(other.upload(0, {}, 'u1'), error => error.code === 'REQUEST_FAILED' && /雲端請求失敗/.test(error.message));
});

test('訓練中只能移除還沒確認過的加做組，單側左右一起移除', async () => {
  const { addSetToItem, removeExtraSet } = await import('../src/core.mjs');
  const state = createState('2026-12-01');
  const session = startSession(state, 1, '2026-12-02');
  const side = session.plannedItems.find(item => item.exercise.unilateral);
  const item = side ?? session.plannedItems[0];
  const added = addSetToItem(session, item.id, state);
  const extras = added.rows.filter(row => row.added);
  assert.equal(extras.length, item.exercise.unilateral ? 2 : 1);
  assert.equal(removeExtraSet(added, extras[0].id).rows.length, session.rows.length);
  const confirmed = { ...added, rows: added.rows.map(row => row.id === extras.at(-1).id ? updateRow(row, { value: 5 }, true) : row) };
  assert.equal(removeExtraSet(confirmed, extras[0].id), confirmed);
  const planned = session.rows[0];
  assert.equal(removeExtraSet(session, planned.id), session);
});

test('P302 備份省略與課表項目相同的組動作快照，讀回逐字相同，舊格式缺快照仍拒絕', async () => {
  const { COMPACT_ROWS_VERSION: SCHEMA_VERSION } = await import('../src/core.mjs');
  let state = createState('2026-12-01');
  for (const day of [1, 2]) {
    const session = startSession(state, day, `2026-12-0${day + 1}`);
    session.rows = session.rows.map(row => updateRow(row, { value: 5, weight: 20 }, true));
    session.ended = true;
    state = saveSession(state, session);
  }
  const full = JSON.parse(exportJSON(state, { compact: true }));
  assert.ok(JSON.parse(exportJSON(state)).sessions[0].rows[0].exercise, '不壓縮時保留完整快照');
  const rows = full.sessions.flatMap(session => session.rows);
  assert.equal(full.schemaVersion, SCHEMA_VERSION);
  assert.ok(rows.length > 10 && rows.every(row => !Object.hasOwn(row, 'exercise')));
  const parsed = parseBackup(JSON.stringify(full));
  assert.equal(JSON.stringify(parsed.sessions), JSON.stringify(state.sessions));
  assert.equal(exportJSON(parsed, { compact: true }), exportJSON(state, { compact: true }));
  // 和課表項目不同的組快照保留原樣。
  parsed.sessions[0].rows[0].exercise.note = '今天換槓';
  parsed.sessions[0].rows[0].exercise = { ...parsed.sessions[0].rows[0].exercise };
  const kept = JSON.parse(exportJSON(parsed, { compact: true })).sessions[0].rows[0];
  assert.equal(kept.exercise?.note, '今天換槓');
  // 舊格式（22）不得省略快照。
  const old = structuredClone(full); old.schemaVersion = 22;
  assert.throws(() => parseBackup(JSON.stringify(old)));
  // 舊格式完整資料照常讀取。
  const legacy = structuredClone(full); legacy.schemaVersion = 22;
  legacy.sessions = structuredClone(state.sessions);
  assert.equal(JSON.stringify(parseBackup(JSON.stringify(legacy)).sessions), JSON.stringify(state.sessions));
  const before = JSON.stringify(legacy.sessions).length, after = JSON.stringify(full.sessions).length;
  assert.ok(after < before * 0.8, `${after} / ${before}`);
});
