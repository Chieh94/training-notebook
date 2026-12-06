import test from 'node:test';
import assert from 'node:assert/strict';
import { addExercise, addExtraRows, createState, currentProgram, exportPlan, exportWeekly, formatRow, planExercise, reviseProgram, rowStatus, saveSession, startSession, updateExercise, updateRow } from '../src/core.mjs';
import { nativeWeightFields } from '../src/plates.mjs';
import { progressionDefaults } from '../src/progression.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { legacyState } from './fixtures.mjs';

const day = '2026-12-03';
const machine = 'exercise-11';

for (const basis of ['machine', 'assisted']) {
  test(`磅制 ${basis} 新增、切換單位或修改時必須有正級距`, () => {
    const state = createState(day);
    const kg = updateExercise(state, machine, { weightBasis: basis, machineStep: 5 });
    const move = { name: '磅制器材', weightBasis: basis, machineUnit: 'lb' };
    for (const step of [undefined, null, 0, -1, NaN, Infinity]) {
      assert.throws(() => addExercise(state, { ...move, machineStep: step }), /級距/);
    }
    assert.throws(() => updateExercise(kg, machine, { machineUnit: 'lb' }), /級距/);
    const pounds = updateExercise(kg, machine, { machineUnit: 'lb', machineStep: 2.5 });
    assert.throws(() => updateExercise(pounds, machine, { machineStep: null }), /級距/);
    assert.equal(updateExercise(pounds, machine, { machineUnit: 'kg' }).exercises.find(move => move.id === machine).machineStep, undefined);
  });

  test(`P178 ${basis} 在尚無規則時保存原始 lb，往返與改課後保留當場數值`, () => {
    let state = legacyState(day);
    state = updateExercise(state, machine, { weightBasis: basis, machineUnit: 'lb', machineStep: 5 });
    assert.equal(state.schemaVersion, 10);
    const days = structuredClone(currentProgram(state).days);
    const item = days[2].items.find(entry => entry.exerciseId === machine);
    Object.assign(item.sets[0], nativeWeightFields(12.25, 'lb', basis));
    state = reviseProgram(state, days, day);
    assert.match(exportPlan(state), /12\.25 lb/);
    const session = startSession(state, 3, day);
    const index = session.rows.findIndex(row => row.exercise.id === machine);
    session.rows[index] = updateRow(session.rows[index], { value: 8, rpe: 8, ...nativeWeightFields(10.01, 'lb', basis) }, true);
    session.ended = true;
    state = parseBackup(exportJSON(saveSession(state, session)));
    const row = state.sessions[0].rows[index];
    assert.equal(row.actual.weightLb, 10.01);
    assert.equal(row.actual.weight, 4.54);
    assert.equal(row.target.weightLb, 12.25);
    assert.equal(rowStatus(row).status, basis === 'assisted' ? 'met' : 'unmet');
    assert.equal(currentProgram(state).progressionDefaults, undefined);
    assert.match(formatRow(row, true), /12\.25 lb/);
    assert.match(formatRow(row), /10\.01 lb/);
    assert.match(exportWeekly(state, day, day), /12\.25 lb[^\n]+10\.01 lb/);
    const snapshot = structuredClone(state.sessions[0]);
    state = updateExercise(state, machine, { machineUnit: 'kg', machineStep: 2 });
    assert.match(exportPlan(state), /12\.25 lb/);
    const later = startSession(state, 3, day);
    assert.equal(later.rows[index].exercise.machineUnit, undefined);
    assert.equal(later.rows[index].target.inputWeightBasis, basis);
    assert.match(formatRow(later.rows[index], true), /12\.25 lb/);
    const kgRow = updateRow(later.rows[index], { value: 8, ...nativeWeightFields(5.56, 'kg', basis) }, true);
    assert.equal(kgRow.actual.weightUnit, undefined);
    assert.match(formatRow(kgRow), /5\.56 kg/);
    state = reviseProgram(state, currentProgram(state).days, day, progressionDefaults());
    assert.equal(state.schemaVersion, 10);
    assert.deepEqual(parseBackup(exportJSON(state)).sessions[0], snapshot);
  });
}

test('P178 規則先存使用格式 9，首次新增 lb 器材設定才升 10，舊公斤歷史仍原樣', () => {
  let state = createState(day);
  const old = startSession(state, 3, day);
  const index = old.rows.findIndex(row => row.exercise.id === machine);
  old.rows[index] = updateRow(old.rows[index], { value: 8, weight: 5.56 }, true);
  state = saveSession(state, old);
  state = reviseProgram(state, currentProgram(state).days, day, progressionDefaults());
  assert.equal(state.schemaVersion, 9);
  state = addExercise(state, { name: '磅制輔助機', weightBasis: 'assisted', machineUnit: 'lb', machineStep: 5 });
  assert.equal(state.schemaVersion, 10);
  assert.equal(planExercise(state.exercises.at(-1), { weightBasis: 'barbell' }).machineUnit, undefined);
  state = updateExercise(state, machine, { machineUnit: 'lb', machineStep: 5 });
  assert.match(formatRow(parseBackup(exportJSON(state)).sessions[0].rows[index]), /5\.56 kg/);
  const lowered = { ...state, schemaVersion: 9 };
  assert.throws(() => parseBackup(JSON.stringify(lowered)));
  assert.throws(() => updateExercise(state, machine, { machineStep: 0 }));
});

test('P178 臨時加做的磅制器材實績也受格式 10 保護', () => {
  const state = createState(day);
  const move = state.exercises.find(entry => entry.id === machine);
  const session = addExtraRows(startSession(state, 1, day), { ...move, machineUnit: 'lb', machineStep: 5 });
  const row = session.rows.at(-1);
  session.rows[session.rows.length - 1] = updateRow(row, { ...nativeWeightFields(12.25, 'lb', 'machine'), value: 4 }, true);
  const saved = parseBackup(exportJSON(saveSession(state, session)));
  assert.equal(saved.schemaVersion, 10);
  assert.equal(saved.sessions[0].rows.at(-1).actual.weightLb, 12.25);
  assert.equal(saved.exercises.find(entry => entry.id === machine).machineUnit, undefined);
});

test('舊公斤處方在共用單位改為 lb 仍能辨識原輸入，包含舊版殘留的無效磅數', () => {
  let state = createState(day);
  const oldSet = currentProgram(state).days[2].items.find(item => item.exerciseId === machine).sets[0];
  Object.assign(oldSet, { weight: 5.56, weightLb: 99 });
  state = parseBackup(exportJSON(updateExercise(state, machine, { machineUnit: 'lb', machineStep: 5 })));
  const session = startSession(state, 3, day);
  const index = session.rows.findIndex(row => row.exercise.id === machine);
  const row = session.rows[index];
  assert.equal(row.exercise.machineUnit, 'lb');
  assert.equal(row.target.weightUnit, undefined);
  assert.match(formatRow(row, true), /5\.56 kg/);
  assert.match(exportPlan(state), /5\.56 kg/);
  session.rows[index] = updateRow(row, { value: 8, ...nativeWeightFields(12.25, 'lb', 'machine') }, true);
  const restored = parseBackup(exportJSON(saveSession(state, session))).sessions[0].rows[index];
  assert.match(formatRow(restored, true), /5\.56 kg/);
  assert.match(formatRow(restored), /12\.25 lb/);
});
