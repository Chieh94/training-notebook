import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, currentProgram, startSession } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';

test('v1.2 預設課表符合討論 10 第三部分，含左右目標、共用動作及獨立組', () => {
  // 依定案表逐列核對：名稱、肌群、方式、單側、口徑、組數、主要數值、RPE。
  const expected = [
    [
      ['低背槓深蹲', '股四頭', 'reps', false, 'barbell', 4, 4, 8],
      ['羅馬尼亞硬舉', '膕繩', 'reps', false, 'barbell', 2, 6, 7],
      ['啞鈴保加利亞分腿蹲', '臀', 'reps', true, 'dumbbell', 2, 8, 8],
      ['懸垂屈膝抬腿', '核心', 'reps', false, 'bodyweight', 3, 8, 8],
    ],
    [
      ['槓鈴臥推', '胸', 'reps', false, 'barbell', 4, 4, 8],
      ['引體向上', '背', 'reps', false, 'bodyweight', 3, 5, 8],
      ['上斜啞鈴臥推', '胸', 'reps', false, 'dumbbell', 2, 6, 8],
      ['胸靠划船', '背', 'reps', false, 'dumbbell', 3, 6, 8],
    ],
    [
      ['硬舉', '臀', 'reps', false, 'barbell', 3, 3, 8],
      ['安德森前蹲', '股四頭', 'reps', false, 'barbell', 3, 4, 7],
      ['腿彎舉', '膕繩', 'reps', false, 'machine', 2, 8, 8],
      ['單側農夫走路', '握力／前臂', 'steps', true, 'dumbbell', 2, null, 7],
    ],
    [
      ['槓鈴臥推', '胸', 'reps', false, 'barbell', 3, 6, 8],
      ['槓鈴站姿肩推', '肩', 'reps', false, 'barbell', 3, 5, 7],
      ['引體向上', '背', 'reps', false, 'bodyweight', 3, 6, 8],
      ['胸靠划船', '背', 'reps', false, 'dumbbell', 2, 8, 8],
      ['單手屈肘壺鈴行走', '核心', 'steps', true, 'dumbbell', 2, null, 7],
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
    assert.equal(session.rows.length, [13, 12, 12, 15][dayIndex]);
    for (const [itemIndex, item] of day.items.entries()) {
      const [name, muscle, mode, unilateral, weightBasis, count, value, rpe] = expected[dayIndex][itemIndex];
      const exercise = state.exercises.find(entry => entry.id === item.exerciseId);
      assert.deepEqual(exercise, { id: item.exerciseId, name, muscle, mode, unilateral, weightBasis, note: '', restSeconds: 180, trackRack: false });
      if (exerciseIds.has(name)) assert.equal(item.exerciseId, exerciseIds.get(name), `${name} 共用動作 ID`);
      exerciseIds.set(name, item.exerciseId);
      assert.equal(item.sets.length, count, `${day.day}／${name} 組數`);
      assert.equal(new Set(item.sets).size, count, '每組可獨立修改');
      for (const set of item.sets) {
        assert.deepEqual(set, { id: set.id, value, weight: null, rpe, warmup: false });
        const rows = session.rows.filter(row => row.itemId === item.id && row.setId === set.id);
        assert.deepEqual(rows.map(row => row.side), unilateral ? ['left', 'right'] : [null]);
        for (const row of rows) {
          assert.deepEqual(row.target, { value, weight: null, rpe });
          assert.deepEqual(row.actual, { value, weight: null, rpe: null });
          assert.equal(row.confirmed, false);
        }
      }
    }
  }
  assert.equal(exerciseIds.size, 14);
  assert.deepEqual(new Set(exerciseIds.values()), new Set(state.exercises.slice(0, 14).map(move => move.id)));
  // 同時驗證資料格式、所有參照、跨日組 ID 唯一與備份往返。
  assert.deepEqual(parseBackup(exportJSON(state)), state);
});
