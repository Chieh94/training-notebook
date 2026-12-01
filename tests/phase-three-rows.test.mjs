import test from 'node:test';
import assert from 'node:assert/strict';
import { currentProgram, reviseProgram, rowStatus, startSession, statistics, updateExercise, updateRow } from '../src/core.mjs';
import { WEEK, fixtureState, makeRow, rowSession } from './fixtures.mjs';

test('額外負重目標 −20×8、實際 −10×8 達標，輔助與徒手共同比較', () => {
  const state = updateExercise(fixtureState(), 'squat', { weightBasis: 'added' });
  const days = structuredClone(currentProgram(state).days);
  Object.assign(days[0].items[0].sets[0], { weight: -20, value: 8 });
  const revised = reviseProgram(state, days, WEEK);
  const row = startSession(revised, 1, WEEK).rows[0];
  const rows = [[-20, 8], [-10, 8], [null, 6]].map(([weight, value]) => updateRow(row, { weight, value }, true));
  assert.deepEqual(rowStatus(rows[1]), { done: true, status: 'met' });
  const best = statistics([rowSession(rows)]).best;
  assert.equal(best.length, 1);
  assert.equal(best[0].row.actual.value, 6);
  assert.equal(best[0].row.weightInterpretation.effectiveWeight, 0);
  assert.throws(() => updateExercise(revised, 'squat', { weightBasis: 'barbell' }), /負數/);
});

test('槓鈴與單顆啞鈴不接受負數，次數和 RPE 也不能填負數', () => {
  for (const weightBasis of ['barbell', 'dumbbell']) {
    const state = updateExercise(fixtureState(), 'squat', { weightBasis });
    const row = startSession(state, 1, WEEK).rows[0];
    assert.throws(() => updateRow(row, { weight: -20 }, true), /負數/);
    const days = structuredClone(currentProgram(state).days);
    days[0].items[0].sets[0].weight = -20;
    assert.throws(() => reviseProgram(state, days, WEEK), /負數/);
  }
  for (const key of ['value', 'rpe']) {
    assert.throws(() => makeRow({ exercise: { weightBasis: 'added' }, actual: { [key]: -1 } }), /負數/);
  }
});

test('失敗標記與 E4、E5、組數及最佳結果分開；0 下可有效確認，空白不可', () => {
  const row = { ...startSession(fixtureState(), 1, WEEK).rows[0], failed: true };
  for (const value of [3, 0, null]) {
    const updated = updateRow(row, { value, weight: 100 }, true);
    assert.equal(updated.failed, true);
    const done = value !== null;
    assert.deepEqual(rowStatus(updated), { done, status: done ? 'unmet' : 'not-done' });
    const stats = statistics([rowSession([updated])]);
    assert.equal(stats.sets, Number(done));
    assert.equal(stats.best.length, Number(done));
    if (done) assert.equal(stats.best[0].row.actual.value, value);
  }
});

test('空白確認後預填仍未確認；首次有效確認保存時刻，之後更新、清空均保留', () => {
  const row = startSession(fixtureState(), 1, WEEK).rows[0];
  const blank = updateRow(row, { value: null }, true);
  const draft = updateRow(blank, { value: 5 });
  assert.equal(draft.confirmed, false);
  assert.equal(draft.confirmedAt, null);
  const firstAt = '2026-12-01T02:00:00.000Z';
  const first = updateRow(draft, {}, true, firstAt);
  assert.equal(first.confirmedAt, firstAt);
  const edited = updateRow(first, { value: 3 }, true, '2026-12-01T03:40:00.000Z');
  assert.equal(edited.confirmedAt, firstAt);
  assert.equal(updateRow(edited, { value: null }).confirmedAt, firstAt);
  assert.equal(updateRow({ ...first, confirmedAt: null }, { value: 4 }, true).confirmedAt, null);
});
