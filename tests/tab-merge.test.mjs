import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeStates, sameData } from '../src/merge.mjs';
import { addExercise, createState, currentProgram, deleteExercise, deleteSession, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';

const clean = state => parseBackup(exportJSON(state));
function record(state, id, weight, day = 1) {
  const session = startSession(state, day, '2026-12-01', id);
  session.rows[0] = updateRow(session.rows[0], { value: 5, weight }, true, '2026-12-01T10:00:00.000Z');
  return clean(saveSession(state, session));
}
const base = record(record(createState('2026-12-01'), 'a', 50), 'b', 55, 2);
const edit = (state, id, notes) => ({ ...state, sessions: state.sessions.map(entry => entry.id === id ? { ...entry, notes } : entry) });
const merge = (theirs, mine, accepted) => {
  const result = mergeStates(base, theirs, mine, accepted);
  if (!result.conflicts.length) clean(result.state);
  return result;
};

test('P320 合併：不同場次、課表、設定各自修改都保留，輸入資料不被改動', () => {
  const frozen = JSON.stringify(base);
  const days = structuredClone(currentProgram(base).days);
  days[0].items[0].sets[0].value += 1;
  const theirs = clean({ ...reviseProgram(edit(base, 'a', '對方'), days, '2026-12-02') });
  const mine = clean({ ...edit(base, 'b', '我方'), profile: { ...base.profile, background: '我的設定' } });
  const { state, conflicts } = merge(theirs, mine);
  assert.deepEqual(conflicts, []);
  assert.deepEqual(state.sessions.map(entry => entry.notes), ['對方', '我方']);
  assert.equal(state.currentProgramId, theirs.currentProgramId);
  assert.equal(state.profile.background, '我的設定');
  assert.equal(JSON.stringify(base), frozen);
});

test('P320 合併：同一場兩邊改得不同才算衝突；改成一樣不算', () => {
  assert.equal(merge(edit(base, 'a', '相同'), edit(base, 'a', '相同')).conflicts.length, 0);
  const theirs = edit(base, 'a', '對方'), mine = edit(edit(base, 'a', '我方'), 'b', '另一場');
  const { conflicts } = merge(theirs, mine);
  assert.deepEqual(conflicts.map(entry => [entry.kind, entry.id, entry.mine.notes, entry.theirs.notes]), [['session', 'a', '我方', '對方']]);
  const chosen = merge(theirs, mine, conflicts);
  assert.deepEqual(chosen.conflicts, []);
  assert.deepEqual(chosen.state.sessions.map(entry => entry.notes), ['我方', '另一場']);
  // 選好之後對方又改了，必須重新詢問。
  assert.equal(merge(edit(base, 'a', '對方再改'), mine, conflicts).conflicts.length, 1);
});

test('P320 合併：刪除對上修改要詢問；刪除對上沒改就照刪，排程跟著重算', () => {
  const removed = deleteSession(base, 'b');
  assert.equal(merge(removed, edit(base, 'b', '還在用')).conflicts[0].theirs, undefined);
  assert.equal(merge(edit(base, 'b', '還在用'), removed).conflicts[0].mine, undefined);
  const { state } = merge(removed, edit(base, 'a', '別場'));
  assert.deepEqual(state.sessions.map(entry => entry.id), ['a']);
  assert.deepEqual(state.progress, { lastDay: 1, lastSessionId: 'a' });
  const added = merge(record(base, 'c', 60, 3), removed).state;
  assert.deepEqual(added.sessions.map(entry => entry.id), ['a', 'c']);
  assert.deepEqual(added.progress, { lastDay: 3, lastSessionId: 'c' });
});

test('P320 合併：兩頁各新增一場都在；一頁刪掉動作、另一頁剛用到時保留動作', () => {
  const both = merge(record(base, 'c', 60, 3), record(base, 'd', 65, 4)).state;
  assert.deepEqual(both.sessions.map(entry => entry.id), ['a', 'b', 'c', 'd']);
  assert.equal(both.progress.lastSessionId, 'd');
  const withMove = clean(addExercise(base, { id: 'custom', name: '測試動作' }));
  const used = structuredClone(currentProgram(withMove).days);
  used[0].items.push({ id: 'new-item', exerciseId: 'custom', sets: [{ id: 'new-set', value: 5, weight: 20, rpe: null, warmup: false }] });
  const theirs = clean(reviseProgram(withMove, used, '2026-12-02'));
  const { state, conflicts } = mergeStates(withMove, theirs, clean(deleteExercise(withMove, 'custom')));
  assert.deepEqual(conflicts, []);
  assert.ok(clean(state).exercises.some(move => move.id === 'custom'));
});

test('P320 比對資料不受欄位順序影響', () => {
  assert.ok(sameData({ a: 1, b: [1, { c: null }] }, { b: [1, { c: null }], a: 1 }));
  assert.ok(!sameData({ a: 1 }, { a: 1, b: undefined }));
  assert.ok(!sameData([1, 2], [2, 1]));
});
