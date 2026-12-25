import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, createPlanItem, currentProgram, planExercise, previousExercise, reviseProgram, rowStatus, saveSession, sessionItemExercise, startSession, updateExercise, updateRow, allRecords } from '../src/core.mjs';
import { switchSessionMeasure } from '../src/card-measures.mjs';
import { historyCharts } from '../src/history.mjs';
import { mergeStates } from '../src/merge.mjs';
import { nativeWeightFields } from '../src/plates.mjs';
import { evaluateProgression } from '../src/progression.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { correctUnits, unitFixSessions } from '../src/unit-fix.mjs';

const checked = state => parseBackup(exportJSON(state));
const moveNamed = (state, name) => state.exercises.find(move => move.name === name);

// 一張卡 40 kg × 10 × 3 組，前後兩天各一張，另一天是別的動作。
function plan(name, { basis = 'machine', card: patch = {}, exercise = {} } = {}) {
  let state = createState('2026-12-01');
  const move = moveNamed(state, name);
  if (Object.keys(exercise).length) state = updateExercise(state, move.id, exercise);
  const make = id => {
    const card = Object.assign(createPlanItem(moveNamed(state, name), id, state), patch);
    card.sets = [1, 2, 3].map(i => ({ id: `${id}-${i}`, value: 10, weight: 40, rpe: null, warmup: false }));
    return card;
  };
  const other = currentProgram(state).days[0].items[0];
  state = reviseProgram(state, [{ day: 1, items: [make('a')] }, { day: 2, items: [make('b')] }, { day: 3, items: [other] }], '2026-12-01');
  assert.equal(planExercise(moveNamed(state, name), currentProgram(state).days[0].items[0], state).weightBasis, basis);
  return { state: checked(state), target: { exerciseId: move.id, weightBasis: basis, to: 'lb' } };
}
function train(state, date, unit = 'kg', { load = 40, day = 1, itemId = 'a' } = {}) {
  let session = startSession(state, day, date);
  const move = sessionItemExercise(session, itemId);
  if (unit === 'lb') session = switchSessionMeasure(session, itemId, move, 'weightUnit', 'lb');
  session.rows = session.rows.map(row => updateRow(row, { value: 10, rpe: 7, ...nativeWeightFields(load, unit, move.weightBasis) }, true));
  session.ended = true;
  return checked(saveSession(state, session));
}
const loads = session => session.rows.map(row => [row.actual.weightUnit ?? 'kg', row.actual.weightLb ?? row.actual.weight, row.target.weightUnit ?? 'kg', row.target.weightLb ?? row.target.weight, rowStatus(row).status].join());
const series = (state, id) => historyCharts(state.sessions).find(chart => chart.exerciseId === id).series.map(line => [line.unit, line.points.map(point => point.value)]);

const kinds = [
  ['腿彎舉', 'machine', {}],
  ['腿彎舉', 'machine', { exercise: { machineStep: 5 } }],
  ['引體向上', 'assisted', { card: { weightBasis: 'assisted', assistanceMachine: { unit: 'kg', step: 5 } } }],
  ['引體向上', 'weighted', { card: { weightBasis: 'weighted', externalUnit: 'kg' } }],
  ['反手引體向上', 'assisted', { exercise: { weightBasis: 'assisted' } }],
];
for (const [name, basis, options] of kinds) {
  test(`P408 ${name}・${basis}：數字不變改成磅，課表、舊紀錄、圖表與下次目標一致，還能改回公斤`, () => {
    let { state, target } = plan(name, { basis, ...options });
    state = train(state, '2026-12-11'); state = train(state, '2026-12-18'); state = train(state, '2026-12-25', 'lb');
    const listed = unitFixSessions(state, target);
    assert.deepEqual(listed.map(({ session }) => session.date), ['2026-12-25', '2026-12-18', '2026-12-11']);
    const before = structuredClone(state);
    const fixed = checked(correctUnits(state, target, listed.map(({ session }) => session.id)).state);
    assert.deepEqual(state, before, '不改動原本的資料');
    for (const session of fixed.sessions) assert.deepEqual(loads(session), Array(3).fill('lb,40,lb,40,met'));
    assert.deepEqual(series(fixed, target.exerciseId), [['lb', [40, 40, 40]]]);
    assert.equal(unitFixSessions(fixed, target).length, 0);
    for (const day of [1, 2]) {
      const next = startSession(fixed, day, '2027-01-01'), itemId = day === 1 ? 'a' : 'b';
      assert.ok(next.rows.every(row => row.target.weightUnit === 'lb' && row.target.weightLb === 40));
      if (day === 1) assert.equal(previousExercise(fixed.sessions, next, sessionItemExercise(next, itemId)).byRowId.size, 3);
      train(fixed, '2027-01-01', 'kg', { day, itemId });
    }
    checked(reviseProgram(fixed, structuredClone(currentProgram(fixed).days), '2027-01-02'));
    const back = checked(correctUnits(fixed, { ...target, to: 'kg' }, fixed.sessions.map(session => session.id)).state);
    for (const session of back.sessions) assert.deepEqual(loads(session), Array(3).fill('kg,40,kg,40,met'));
  });
}

test('P408 只勾部分場次：沒勾的完全不變，勾的改用更正後的課表版本', () => {
  let { state, target } = plan('腿彎舉');
  state = train(state, '2026-12-11'); state = train(state, '2026-12-18');
  state = checked(reviseProgram(state, currentProgram(state).days.map((day, i) => i ? day : { ...day, items: [{ ...day.items[0], sets: day.items[0].sets.map(set => ({ ...set, weight: 45 })) }] }), '2026-12-20'));
  state = train(state, '2026-12-25', 'kg', { load: 45 });
  const [first, second, third] = state.sessions;
  const fixed = checked(correctUnits(state, target, [second.id]).state);
  assert.deepEqual(fixed.sessions[0], first);
  assert.deepEqual(fixed.sessions[2], third);
  assert.deepEqual(loads(fixed.sessions[1]), Array(3).fill('lb,40,lb,40,met'));
  assert.equal(currentProgram(fixed).days[0].items[0].sets[0].weightLb, 45);
  assert.equal(fixed.programs.at(-1).id, fixed.currentProgramId);
  const rest = checked(correctUnits(fixed, target, [first.id, third.id]).state);
  assert.deepEqual(series(rest, target.exerciseId), [['lb', [40, 40, 45]]]);
});

test('P409 進行中、還沒計次的訓練一起改，之後能正常存檔；別天的訓練不受影響', () => {
  let { state, target } = plan('腿彎舉');
  state = train(state, '2026-12-11'); state = train(state, '2026-12-12', 'kg', { day: 3, itemId: currentProgram(state).days[2].items[0].id });
  const session = startSession(state, 1, '2026-12-25');
  const { state: fixed, session: draft } = correctUnits(state, target, [], session);
  assert.deepEqual(fixed.sessions, state.sessions);
  assert.ok(draft.rows.every(row => row.target.weightUnit === 'lb' && row.actual.weightLb === 40));
  draft.rows = draft.rows.map(row => updateRow(row, { value: 10 }, true));
  assert.ok(checked(saveSession(checked(fixed), draft)).sessions.at(-1).rows.every(row => rowStatus(row).status === 'met'));
});

test('P408 更正後連續達標次數與個人紀錄照磅數重算，和一開始就用磅記相同', () => {
  let { state, target } = plan('腿彎舉', { exercise: { machineStep: 5 } });
  state = train(state, '2026-12-11'); state = train(state, '2026-12-18', 'kg', { load: 45 }); state = train(state, '2026-12-25', 'kg', { load: 45 });
  const suggestion = data => { return evaluateProgression(data.sessions, data.sessions.at(-1), 'a', undefined, undefined, undefined, data); };
  const fixed = checked(correctUnits(state, target, state.sessions.map(session => session.id)).state);
  const records = data => [...allRecords(data)].map(([id, rows]) => [id, [...rows]]);
  assert.deepEqual(records(fixed), records(state));
  assert.equal(suggestion(fixed).successes, suggestion(state).successes);
  assert.equal(suggestion(fixed).failures, suggestion(state).failures);
  assert.equal(suggestion(fixed).baseWeight, suggestion(state).baseWeight);
});

test('P408 重量目標在全部更正時一起改單位', () => {
  let { state, target } = plan('腿彎舉');
  state = train(state, '2026-12-11'); state = train(state, '2026-12-18');
  const goal = { weightBasis: 'machine', equipmentId: sessionItemExercise(state.sessions[0], 'a').loadEquipment?.id, unit: 'kg', weight: 50, value: 10, setAt: '2026-12-01' };
  if (!goal.equipmentId) delete goal.equipmentId;
  state = checked({ ...state, schemaVersion: 27, profile: { ...state.profile, liftTargets: { [target.exerciseId]: [goal] } } });
  const ids = state.sessions.map(session => session.id);
  assert.equal(checked(correctUnits(state, target, ids.slice(1)).state).profile.liftTargets[target.exerciseId][0].unit, 'kg');
  assert.deepEqual(checked(correctUnits(state, target, ids).state).profile.liftTargets[target.exerciseId], [{ ...goal, unit: 'lb' }]);
});

test('P408 一邊更正單位、另一邊同時多練一場：合併後兩邊都在，資料通過檢查，漏掉的那場可再更正', () => {
  let { state, target } = plan('腿彎舉');
  state = train(state, '2026-12-11');
  const theirs = train(state, '2026-12-25');
  const mine = checked(correctUnits(state, target, [state.sessions[0].id]).state);
  for (const [left, right] of [[theirs, mine], [mine, theirs]]) {
    const { state: merged, conflicts } = mergeStates(state, left, right);
    assert.equal(conflicts.length, 0);
    const result = checked(merged);
    assert.deepEqual(result.sessions.map(session => loads(session)[0]).sort(), ['kg,40,kg,40,met', 'lb,40,lb,40,met']);
    assert.equal(currentProgram(result).days[0].items[0].sets[0].weightLb, 40);
    assert.deepEqual(unitFixSessions(result, target).map(({ session }) => session.date), ['2026-12-25']);
    checked(correctUnits(result, target, [unitFixSessions(result, target)[0].session.id]).state);
  }
});

test('訓練日取名後（格式 28）更正單位，名稱與格式都保留', () => {
  let { state, target } = plan('腿彎舉');
  const days = structuredClone(currentProgram(state).days); days[0].name = '腿';
  state = train(reviseProgram(state, days, '2026-12-02'), '2026-12-03');
  const fixed = checked(correctUnits(state, target, state.sessions.map(session => session.id)).state);
  assert.equal(fixed.schemaVersion, 28);
  assert.deepEqual(currentProgram(fixed).days.map(day => day.name), ['腿', undefined, undefined]);
  assert.equal(fixed.programs.find(program => program.id === fixed.sessions[0].programId).days[0].name, '腿');
  assert.deepEqual(loads(fixed.sessions[0]), ['lb,40,lb,40,met', 'lb,40,lb,40,met', 'lb,40,lb,40,met']);
});
