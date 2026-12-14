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
    await assert.rejects(full.upload(0, {}, 'u1'), error => error.code === 'DATA_TOO_LARGE' && /50 MB/.test(error.message));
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
