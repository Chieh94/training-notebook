import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlanItem, createState, currentProgram, startSession } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';

test('預設課表保留左右目標、共用動作及獨立組，每組 RPE 皆空白', () => {
  // 定稿的順序、口徑、單位、組數、目標、休息與升降角色。
  const expected = [
    [
      ['低背槓深蹲', '股四頭', 'reps', false, 'barbell', 'kg', 5, 3, 180, 'main'],
      ['羅馬尼亞硬舉', '膕繩', 'reps', false, 'barbell', 'kg', 3, 6, 180, 'main'],
      ['啞鈴保加利亞分腿蹲', '臀', 'reps', true, 'dumbbell', 'lb', 3, 10, 180, 'accessory'],
      ['懸垂屈膝抬腿', '核心', 'reps', false, 'bodyweight', 'kg', 3, 8, 90, 'accessory'],
    ],
    [
      ['槓鈴臥推', '胸', 'reps', false, 'barbell', 'kg', 4, 4, 180, 'main'],
      ['引體向上', '背', 'reps', false, 'assisted', 'kg', 4, 8, 120, 'accessory'],
      ['上斜啞鈴臥推', '胸', 'reps', false, 'dumbbell', 'lb', 3, 8, 180, 'accessory'],
      ['反向划船', '背', 'reps', false, 'bodyweight', 'kg', 4, 8, 120, 'accessory'],
    ],
    [
      ['硬舉', '臀', 'reps', false, 'barbell', 'kg', 5, 3, 180, 'main'],
      ['安德森前蹲', '股四頭', 'reps', false, 'barbell', 'kg', 3, 8, 180, 'main'],
      ['腿彎舉', '膕繩', 'reps', false, 'machine', 'kg', 3, 8, 120, 'accessory'],
      ['單側農夫走路', '握力／前臂', 'steps', true, 'dumbbell', 'lb', 3, 60, 90, 'accessory'],
    ],
    [
      ['槓鈴臥推', '胸', 'reps', false, 'barbell', 'kg', 3, 5, 180, 'main'],
      ['引體向上', '背', 'reps', false, 'assisted', 'kg', 4, 8, 120, 'accessory'],
      ['槓鈴站姿肩推', '肩', 'reps', false, 'barbell', 'kg', 4, 8, 120, 'main'],
      ['反向划船', '背', 'reps', false, 'bodyweight', 'kg', 4, 8, 120, 'accessory'],
      ['單手屈肘壺鈴行走', '核心', 'steps', true, 'dumbbell', 'kg', 3, 50, 90, 'accessory'],
    ],
  ];
  const state = createState('2026-11-30');
  const days = currentProgram(state).days;
  assert.deepEqual(days.map(day => day.day), [1, 2, 3, 4]);
  assert.equal(state.exercises.length, 167);
  assert.deepEqual(state.exercises.slice(0, 14).map(move => move.id), Array.from({ length: 14 }, (_, i) => `exercise-${i + 1}`));
  const exerciseIds = new Map();
  for (const [dayIndex, day] of days.entries()) {
    assert.equal(day.items.length, expected[dayIndex].length);
    const session = startSession(state, day.day, '2026-11-30');
    assert.equal(session.rows.length, [17, 15, 17, 21][dayIndex]);
    for (const [itemIndex, item] of day.items.entries()) {
      const [name, muscle, mode, unilateral, weightBasis, unit, count, value, restSeconds, role] = expected[dayIndex][itemIndex];
      const snapshot = session.plannedItems[itemIndex];
      const exercise = snapshot.exercise;
      assert.deepEqual([exercise.name, exercise.muscle, exercise.mode, exercise.unilateral, exercise.weightBasis, exercise.restSeconds],
        [name, muscle, mode, unilateral, weightBasis, restSeconds]);
      assert.equal(exercise.id, item.exerciseId);
      assert.equal(snapshot.progression.rule.role, role);
      assert.equal(snapshot.progression.equipment.unit, unit);
      assert.deepEqual(snapshot.progression.overridden, []);
      if (exerciseIds.has(name)) assert.equal(item.exerciseId, exerciseIds.get(name), `${name} 共用動作 ID`);
      exerciseIds.set(name, item.exerciseId);
      assert.equal(item.sets.length, count, `${day.day}／${name} 組數`);
      assert.equal(new Set(item.sets).size, count, '每組可獨立修改');
      for (const set of item.sets) {
        assert.deepEqual(set, { id: set.id, value, weight: null, rpe: null, warmup: false });
        const rows = session.rows.filter(row => row.itemId === item.id && row.setId === set.id);
        assert.deepEqual(rows.map(row => row.side), unilateral ? ['left', 'right'] : [null]);
        for (const row of rows) {
          assert.deepEqual(row.target, { value, weight: null, rpe: null });
          assert.deepEqual(row.actual, { value, weight: null, rpe: null });
          assert.equal(row.confirmed, false);
        }
      }
    }
  }
  assert.equal(exerciseIds.size, 14);
  assert.equal(exerciseIds.get('反向划船'), 'library-back-03');
  const chestRow = state.exercises.find(move => move.name === '胸靠划船');
  assert.ok(chestRow && !exerciseIds.has(chestRow.name));
  for (const exercise of state.exercises) assert.ok(createPlanItem(exercise, 'new').progression.role);
  assert.equal(days.flatMap(day => day.items).reduce((sum, item) => sum + item.sets.length, 0), 61);
  // 同時驗證資料格式、所有參照、跨日組 ID 唯一與備份往返。
  assert.deepEqual(parseBackup(exportJSON(state)), state);
});
