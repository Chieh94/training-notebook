import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, MUSCLES } from '../src/core.mjs';
import { appendLibraryExercises } from '../src/library.mjs';

test('預建動作十一部位各 15 個，名稱、固定 id 唯一，沿用預設備註與休息', () => {
  const library = appendLibraryExercises([]);
  assert.equal(new Set(library.map(move => move.name)).size, 165);
  assert.equal(new Set(library.map(move => move.id)).size, 165);
  assert.deepEqual([...new Set(library.map(move => move.muscle))], MUSCLES);
  for (const muscle of MUSCLES) assert.equal(library.filter(move => move.muscle === muscle).length, 15);
  assert.ok(library.every(move => move.note === '' && move.restSeconds === 180));
  assert.deepEqual(library.filter(move => move.mode === 'time').map(move => [move.name, move.weightBasis, move.unilateral]), [
    ['跳繩', 'bodyweight', false], ['原地彈跳', 'bodyweight', false], ['棒式', 'bodyweight', false],
    ['側棒式', 'bodyweight', true], ['L 坐撐', 'bodyweight', false],
  ]);
  assert.deepEqual(library.filter(move => move.mode === 'seconds').map(move => move.name),
    ['懸吊', '單手懸吊', '毛巾懸吊', '槓鈴靜態握持', '捏片']);
  assert.equal(library.find(move => move.name === '腿彎舉').weightBasis, 'machine');
  const fresh = createState('2026-12-01');
  assert.deepEqual(new Set(fresh.exercises.map(move => move.name)), new Set(library.map(move => move.name)));
  assert.equal(fresh.exercises.find(move => move.name === '腿彎舉').id, 'exercise-11');
});

test('補建跳過去空白後完全同名的動作，保留兩筆同名、舊設定、舊 id 與原順序', () => {
  const existing = [
    { id: 'mine', name: ' 引體向上 ', weightBasis: 'barbell', restSeconds: 10, note: 'A' },
    { id: 'also-mine', name: '引體向上', weightBasis: 'dumbbell', restSeconds: 20, note: 'B' },
    { id: 'leg', name: '腿彎舉', weightBasis: 'barbell' },
    { id: 'custom', name: '我的划船' },
    { id: 'space', name: '引 體向上' },
    { id: 'library-chest-01', name: '保留原 id' },
    { id: 'library-chest-01-b', name: '保留尾碼 b' },
  ];
  const result = appendLibraryExercises(existing);
  assert.deepEqual(result.slice(0, existing.length), existing);
  assert.equal(result.length, existing.length + 163);
  assert.deepEqual(result.filter(move => move.name.trim() === '引體向上').map(move => move.id), ['mine', 'also-mine']);
  assert.equal(result.find(move => move.name === '腿彎舉').weightBasis, 'barbell');
  assert.equal(result[existing.length].name, '槓鈴臥推');
  assert.equal(result[existing.length].id, 'library-chest-01-c');
  assert.equal(result[existing.length + 1].id, 'library-chest-02');
  assert.deepEqual(appendLibraryExercises(structuredClone(existing)), result);
});
