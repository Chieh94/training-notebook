import test from 'node:test';
import assert from 'node:assert/strict';
import { previousExercise, rowStatus, sessionSummary, startSession, updateRow } from '../src/core.mjs';
import { farmerRows, fixtureState, makeRow, rowSession, WEEK } from './fixtures.mjs';

const session = (id, date, rows) => ({ ...rowSession(rows, date), id });
const squat = (value, rpe = null, options = {}) => makeRow({
  actual: { value, weight: 100, rpe }, confirmed: true, ...options,
});
const previous = (history, current) => previousExercise(history, current, current.rows[0].exercise);

test('上次四組依序顯示 100×5＠8、100×5＠8.5、100×4＠9、空；套用第二組不計入完成', () => {
  const last = session('last', '2026-11-23', [squat(5, 8), squat(5, 8.5), squat(4, 9), squat(null)]);
  const current = startSession(fixtureState(), 1, '2026-11-24');
  const { byRowId, date, rows } = previous([last], current);
  assert.equal(date, last.date);
  assert.deepEqual(rows, last.rows.slice(0, 3));
  assert.deepEqual(current.rows.map(row => byRowId.get(row.id)?.actual), [
    { weight: 100, value: 5, rpe: 8 }, { weight: 100, value: 5, rpe: 8.5 },
    { weight: 100, value: 4, rpe: 9 }, undefined,
  ]);
  const second = current.rows[1];
  const filled = updateRow(second, byRowId.get(second.id).actual, false);
  assert.deepEqual(filled.actual, { weight: 100, value: 5, rpe: 8.5 });
  assert.equal(rowStatus(filled).done, false);
});

test('上次跳過口徑或方式變更、全未做、熱身、未計次以及晚於本場的訓練', () => {
  const matching = session('matched', '2026-11-21', [squat(5)]);
  const current = session('current', '2026-11-25', [squat(null)]);
  const history = [
    session('later', '2026-11-26', [squat(8)]),
    session('oldest', '2026-11-20', [squat(3)]),
    session('basis', '2026-11-22', [squat(8, 7, { exercise: { weightBasis: 'dumbbell' } })]),
    matching,
    session('mode', '2026-11-23', [squat(10, 8, { exercise: { mode: 'seconds' } })]),
    session('warmup', '2026-11-24', [squat(5, 8, { warmup: true }), squat(null)]),
    { ...session('uncounted', '2026-11-24', [squat(6)]), counted: false },
  ];
  assert.equal(previous(history, current).session.id, 'matched');
  assert.equal(previous([history[0]], current), null);
});

test('同日以場次建立順序界定上次，新開的場次接在當日已存的場次後面', () => {
  const first = session('first', WEEK, [squat(5)]);
  const second = session('second', WEEK, [squat(3)]);
  const third = session('third', WEEK, [squat(2)]);
  const history = [first, second, third];
  assert.equal(previous(history, first), null);
  assert.equal(previous(history, second).byRowId.get(second.rows[0].id), first.rows[0]);
  assert.equal(previous(history, session('new', WEEK, [squat(1)])).session.id, 'third');
});

test('缺中間組不會前移，重複動作與加做列各自取原順序的那組', () => {
  const last = session('last', WEEK, [
    squat(7, 7, { warmup: true }), squat(6), squat(null),
    squat(4, 9, { itemId: 'repeat' }), squat(3, 9, { itemId: 'extra', added: true }),
  ]);
  const current = session('current', WEEK, [
    squat(null), squat(null), squat(null, null, { itemId: 'another' }),
    squat(null, null, { itemId: 'bonus', added: true }),
  ]);
  const { byRowId } = previous([last], current);
  assert.deepEqual(current.rows.map(row => byRowId.get(row.id)?.actual.value), [6, undefined, 4, 3]);
});

test('單側農夫走路從同場配對，左 24×30、右 26×30；那場缺右側就留白', () => {
  const rows = farmerRows();
  rows[1] = updateRow(rows[1], { weight: 26 });
  const last = session('last', WEEK, rows);
  const current = session('current', WEEK, farmerRows());
  const matching = previous([last], current).byRowId;
  assert.deepEqual(current.rows.map(row => matching.get(row.id).actual.weight), [24, 26]);
  const missing = session('next', WEEK, farmerRows(false));
  assert.equal(previous([last, missing], current).byRowId.get(current.rows[1].id), undefined);
});

test('預填 100×5＠8 只把重量和下數寫入實際欄，目標 RPE 留給提示', () => {
  const state = fixtureState();
  state.programs[0].days[0].items[0].sets[0].rpe = 8;
  const row = startSession(state, 1, WEEK).rows[0];
  assert.deepEqual(row.actual, { weight: 100, value: 5, rpe: null });
  assert.equal(row.target.rpe, 8);
  assert.equal(rowStatus(row).done, false);
});

test('計畫 4、做 3 並加做 1，進度是 3／4；只完成單側兩筆是 1／2', () => {
  const both = rowSession([squat(5), squat(5), squat(5), squat(null), squat(5, null, { added: true })]);
  const leftOnly = rowSession([...farmerRows(false), ...farmerRows(false)]);
  const progress = training => {
    const { planned, incomplete } = sessionSummary(training);
    return [planned - incomplete, planned];
  };
  assert.deepEqual(progress(both), [3, 4]);
  assert.deepEqual(progress(leftOnly), [1, 2]);
});
