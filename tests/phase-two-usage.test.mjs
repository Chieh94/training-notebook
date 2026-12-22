import test from 'node:test';
import assert from 'node:assert/strict';
import { addExercise, addSetToItem, createPlanItem, createState, currentProgram, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
import { matchesExerciseName } from '../src/library.mjs';
import { compareSessions, compareStates } from '../src/differences.mjs';

const date = '2026-12-01';
function planned(name, weight, fields = {}) {
  const base = createState(date);
  const move = base.exercises.find(entry => entry.name === name);
  const days = structuredClone(currentProgram(base).days);
  const card = { ...createPlanItem(move, 'card', base), ...fields };
  card.sets = [8, 8].map((value, i) => ({ id: 's' + i, value, weight, rpe: null, warmup: false }));
  days[0].items = [card];
  return reviseProgram(base, days, date);
}

test('U10 加一組帶入同一張卡、同一側上一組的重量與次數，不帶 RPE 也不算完成', () => {
  let state = planned('槓鈴臥推', 60);
  let session = startSession(state, 1, date, 'one');
  session.rows[1] = updateRow(session.rows[1], { weight: 62.5, value: 6, rpe: 9 }, true);
  const added = addSetToItem(session, 'card', state).rows.at(-1);
  assert.deepEqual([added.actual.weight, added.actual.value, added.actual.rpe, added.confirmed, added.added], [62.5, 6, null, false, true]);
  assert.deepEqual([added.target.weight, added.target.value], [null, null], '加做組沒有課表目標');

  state = planned('單手啞鈴划船', 30);
  session = startSession(state, 1, date, 'sides');
  session.rows = session.rows.map(row => row.side === 'left' ? updateRow(row, { value: 5 }, true) : updateRow(row, { value: 9 }, true));
  assert.deepEqual(addSetToItem(session, 'card', state).rows.slice(-2).map(row => [row.side, row.actual.value]), [['left', 5], ['right', 9]]);

  state = planned('伏地挺身', null);
  session = startSession(state, 1, date, 'body');
  const body = addSetToItem(session, 'card', state).rows.at(-1);
  assert.equal(body.actual.value, 8);
  assert.equal(body.actual.weight, session.rows.at(-1).actual.weight);
});

test('U12 常用說法搜尋得到內建動作，判斷同名時不算', () => {
  const state = createState(date);
  const found = query => state.exercises.filter(move => matchesExerciseName(move, query)).map(move => move.name);
  assert.ok(found('二頭彎舉').includes('槓鈴彎舉') && !found('二頭彎舉').includes('腿彎舉'));
  assert.deepEqual(found('腿屈伸'), ['腿伸展']);
  assert.ok(found('rdl').includes('羅馬尼亞硬舉'));
  assert.deepEqual(found('坐姿划船'), ['坐姿滑輪划船']);
  for (const query of ['二頭彎舉', '腿屈伸', 'RDL', '坐姿划船']) {
    assert.equal(state.exercises.some(move => matchesExerciseName(move, query, true)), false, query);
  }
  const custom = addExercise(state, { id: 'mine', name: '我的伸展', muscle: '股四頭', mode: 'reps', weightBasis: 'machine', unilateral: false });
  assert.equal(matchesExerciseName(custom.exercises.at(-1), '腿屈伸'), false, '自訂動作只比對自己的名稱');
});

test('U9 兩份資料列出已記組數、最後一組與內容不同的組', () => {
  const state = planned('槓鈴臥推', 60);
  const session = startSession(state, 1, date, 'one');
  const confirm = (source, index, value, at) => {
    const next = structuredClone(source);
    next.rows[index] = { ...updateRow(next.rows[index], { value }, true), confirmedAt: at };
    return next;
  };
  const shared = confirm(session, 0, 8, '2026-12-01T10:00:00.000Z');
  const mine = confirm(shared, 1, 8, '2026-12-01T10:03:00.000Z');
  const theirs = confirm(shared, 1, 6, '2026-12-01T10:05:00.000Z');
  const result = compareSessions([mine], [theirs]);
  assert.deepEqual([result.mine.sets, result.theirs.sets, result.rows.length], [2, 2, 1]);
  assert.equal(result.theirs.last.row.actual.value, 6);
  assert.match(result.rows[0].label, /槓鈴臥推.*第 2 組/);
  assert.match(result.rows[0].mine, /8 下/); assert.match(result.rows[0].theirs, /6 下/);
  assert.deepEqual(compareSessions([mine], []).rows.map(row => row.theirs), ['—', '—'], '另一邊沒有這場');
  assert.equal(compareSessions([mine], [mine]).rows.length, 0);

  const left = saveSession(state, mine), right = structuredClone(left);
  right.profile.background = '不同';
  const states = compareStates(left, right);
  assert.deepEqual([states.rows.length, states.others], [0, ['設定']]);
  // 雲端資料庫會重排欄位順序，內容相同就不算不同。
  const reorder = value => Array.isArray(value) ? value.map(reorder) : value && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).reverse().map(([key, entry]) => [key, reorder(entry)])) : value;
  assert.deepEqual(compareStates(left, reorder(left)).others, []);
});
