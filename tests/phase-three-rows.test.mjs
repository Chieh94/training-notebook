import test from 'node:test';
import assert from 'node:assert/strict';
import { addExtraRows, currentProgram, exportWeekly, formatRow, personalRecords, previousExercise, rackPosition, reviseProgram, rowStatus, saveSession, setRackPosition, startSession, statistics, updateExercise, updateRow } from '../src/core.mjs';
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
  assert.equal(historyCharts([session])[0].series[0].points[0].volume, null);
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

test('輔助、負重與對應的增減重量合線，輔助越少越好、同重比次數', () => {
  let state = fixtureState();
  const cases = [
    ['added', -20, 8], ['added', 0, 5], ['added', 5, 4],
    ['assisted', 20, 8], ['assisted', 10, 6], ['assisted', 10, 7], ['assisted', 12, 10],
    ['weighted', 5, 8], ['weighted', 10, 5], ['bodyweight', null, 8],
  ];
  for (const [weightBasis, weight, value] of cases) {
    state = updateExercise(state, 'squat', { weightBasis });
    const session = startSession(state, 1, WEEK);
    if (!state.sessions.some(s => s.rows[0].exercise.weightBasis === weightBasis)) {
      const previous = previousExercise(state.sessions, session, session.rows[0].exercise);
      if (!state.sessions.length) assert.equal(previous, null);
      else assert.ok(previous?.rows.every(row => row.exercise.weightBasis === 'added'));
    }
    session.rows[0] = updateRow(session.rows[0], { weight, value }, true);
    state = saveSession(state, session);
  }
  assert.deepEqual(statistics(state.sessions).best.map(result => [result.weightBasis, result.row.actual.weight, result.row.actual.value]),
    [['added', 5, 4], ['assisted', 10, 7], ['weighted', 10, 5], ['bodyweight', null, 8]]);
  assert.deepEqual([...personalRecords(state.sessions).values()].map(marks => marks.size), [0,0,0,0,1,1,0,1,1,1]);
  assert.deepEqual(historyCharts(state.sessions)[0].series.map(line => [line.weightBasis, line.points.map(p => p.value)]),
    [['assisted', [20,20,10,10,12]], ['bodyweight', [5,8]], ['weighted', [5,5,10]]]);
  const report = exportWeekly(state, WEEK, WEEK);
  for (const result of ['輔助 20 kg × 8 下', '輔助 10 kg × 6 下', '負重 10 kg × 5 下', '徒手 × 8 下']) assert.ok(report.includes(result));
});

test('新公斤口徑留白先判重量未填、明填 0 可比；純計時拒絕新口徑', () => {
  for (const weightBasis of ['assisted', 'weighted']) {
    const exercise = { weightBasis, mode: 'seconds' };
    for (const target of [{}, { value: 30 }, { value: 30, weight: 20 }]) {
      const blank = makeRow({ exercise, target, actual: { value: 30 }, confirmed: true });
      assert.deepEqual(rowStatus(blank), { done: true, status: 'unknown-weight' });
      assert.deepEqual(statistics([rowSession([blank])]).best, []);
      assert.equal(historyCharts([rowSession([blank])]).length, 0);
      const zero = updateRow(blank, { weight: 0 });
      assert.equal(statistics([rowSession([zero])]).best[0].row.actual.weight, 0);
      assert.throws(() => updateRow(blank, { weight: -1 }), /負數/);
    }
    assert.throws(() => updateExercise(fixtureState(), 'squat', { mode: 'time', weightBasis }), /只記秒數/);
  }
  const assisted = makeRow({ exercise: { weightBasis: 'assisted' }, target: { weight: 20, value: 6 }, actual: { weight: 10, value: 6 }, confirmed: true });
  assert.equal(rowStatus(assisted).status, 'met');
  assert.equal(rowStatus(updateRow(assisted, { weight: 21 })).status, 'unmet');
  assert.equal(rowStatus(updateRow(assisted, { value: 5 })).status, 'unmet');
  assert.match(formatRow(assisted), /輔助 10 kg × 6 下/);
});

test('未存課表負數阻擋口徑變更', () => {
  const state = updateExercise(fixtureState(), 'squat', { weightBasis: 'added' });
  const draft = structuredClone(currentProgram(state).days);
  draft[3].items[0].sets[0].weight = -20;
  assert.throws(() => updateExercise(state, 'squat', { weightBasis: 'assisted' }, draft), /負數/);
  assert.equal(updateExercise(state, 'squat', { note: '握法' }, draft).exercises[0].weightBasis, 'added');
});

test('架位依場與項目帶入、可清空、週報每項一次，不改 PR', () => {
  let state = updateExercise(fixtureState(), 'squat', { trackRack: true });
  const days = structuredClone(currentProgram(state).days);
  days[0].items[0].id = '__proto__';
  days[0].items.push({ id: 'constructor', exerciseId: 'squat', sets: [] });
  state = reviseProgram(state, days, WEEK);
  let session = startSession(state, 1, WEEK);
  assert.equal(rackPosition(session, '__proto__'), null);
  session = setRackPosition(session, '__proto__', 8);
  session = setRackPosition(session, 'constructor', 4);
  session = addExtraRows(session, state.exercises[0]);
  session = setRackPosition(session, 'extra-item-1', 2);
  assert.throws(() => setRackPosition(session, 'extra-item-1', -1));
  session.rows[0] = updateRow(session.rows[0], {}, true);
  state = saveSession(state, session);
  const report = exportWeekly(state, WEEK, WEEK);
  for (const rack of [8, 4, 2]) assert.equal(report.split('架位 ' + rack).length, 2);
  let next = startSession(state, 1, WEEK);
  assert.deepEqual(next.rackPositions, { ['__proto__']: 8, ['constructor']: 4 });
  next = addExtraRows(next, state.exercises[0], 1, state.sessions);
  assert.equal(rackPosition(next, 'extra-item-1'), 2);
  next = setRackPosition(next, '__proto__', null);
  next.rows[0] = updateRow(next.rows[0], {}, true);
  state = saveSession(state, next);
  assert.equal(rackPosition(startSession(state, 1, WEEK), '__proto__'), null);
  assert.equal(personalRecords(state.sessions).get(next.id).size, 0);
  assert.deepEqual(startSession(state, 1, '2026-11-22').rackPositions, {});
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
