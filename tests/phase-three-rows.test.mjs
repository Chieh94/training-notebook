import test from 'node:test';
import assert from 'node:assert/strict';
import { currentProgram, exportWeekly, personalRecords, previousExercise, reviseProgram, rowStatus, saveSession, startSession, statistics, updateExercise, updateRow } from '../src/core.mjs';
import { historyCharts } from '../src/history.mjs';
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

test('槓鈴、單顆啞鈴與器械不接受負數，次數和 RPE 也不能填負數', () => {
  for (const weightBasis of ['barbell', 'dumbbell', 'machine']) {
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

test('器械留白算有做，依目標判定，排除最佳、PR 及圖表；明填零是已知重量', () => {
  const exercise = { name: '腿推', weightBasis: 'machine' };
  const targets = [{ weight: 40, value: 10 }, { value: 10 }, {}];
  const rows = targets.map(target => makeRow({ exercise, target, actual: { value: 10 }, confirmed: true }));
  assert.deepEqual(rows.map(rowStatus), ['unknown-weight', 'met', 'no-target'].map(status => ({ done: true, status })));
  const session = rowSession(rows);
  assert.equal(statistics([session]).sets, 3);
  assert.deepEqual(statistics([session]).best, []);
  assert.equal(personalRecords([session]).get(session.id).size, 0);
  assert.deepEqual(historyCharts([session]), []);
  const zero = updateRow(rows[0], { weight: 0 });
  assert.deepEqual(zero.weightInterpretation, { loadKind: 'weighted', effectiveWeight: 0 });
  assert.equal(rowStatus(zero).status, 'unmet');
  assert.equal(statistics([rowSession([zero])]).best[0].row.actual.weight, 0);
  assert.equal(historyCharts([rowSession([zero])])[0].series[0].points[0].value, 0);
});

test('槓鈴改用器械分開上次、PR、最佳及折線；週報保留兩種口徑', () => {
  let state = fixtureState();
  const barbell = startSession(state, 1, WEEK);
  barbell.rows[0] = updateRow(barbell.rows[0], { weight: 100, value: 10 }, true);
  state = saveSession(state, barbell);
  state = updateExercise(state, 'squat', { weightBasis: 'machine' });
  const machine = startSession(state, 1, '2026-11-24');
  assert.equal(previousExercise(state.sessions, machine, machine.rows[0].exercise), null);
  machine.rows[0] = updateRow(machine.rows[0], { weight: 40, value: 10 }, true);
  state = saveSession(state, machine);
  assert.equal(personalRecords(state.sessions).get(machine.id).size, 0);
  const expected = [['barbell', 100], ['machine', 40]];
  assert.deepEqual(statistics(state.sessions).best.map(best => [best.weightBasis, best.row.actual.weight]), expected);
  const [chart] = historyCharts(state.sessions);
  assert.deepEqual(chart.series.map(line => [line.weightBasis, line.points[0].value]), expected);
  assert.ok(chart.series.every(line => line.points.length === 1 && line.unit === 'kg'));
  assert.match(exportWeekly(state, WEEK, '2026-11-29'), /器械 40 kg × 10/);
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
