import test from 'node:test';
import assert from 'node:assert/strict';
import { addExtraRows, createState, deleteExercise, exerciseInUse, startSession, updateRow, saveSession, sessionSummary, statistics, exportWeekly, reviseProgram, updateExercise } from '../src/core.mjs';
import { WEEK, AFTER_WEEK, fixtureState } from './fixtures.mjs';

test('原計畫正式組改標實際熱身，仍保留計畫正式組與未完成；熱身不進實際統計', () => {
  let state = fixtureState();
  const session = startSession(state, 1, WEEK);
  const row = updateRow(session.rows[0], { value: 5, weight: 60, rpe: 8 }, true);
  assert.equal(row.plannedWarmup, false);
  session.rows[0] = { ...row, warmup: true };
  state = saveSession(state, session);
  assert.deepEqual(sessionSummary(session), { planned: 4, actual: 0, incomplete: 4, unmet: 0, added: 0 });
  const stats = statistics([session]);
  assert.equal(stats.muscles[0].planned, 4);
  assert.equal(stats.sets, 0);
  assert.equal(stats.rpe.count, 0);
  assert.equal(stats.best.length, 0);
  const markdown = exportWeekly(state, WEEK, AFTER_WEEK);
  assert.doesNotMatch(markdown, /熱身|60 kg/);
  assert.match(markdown, /計畫 4 組；實際 0 組；未完成 4 組/);
  assert.equal(state.programs[0].days[0].items[0].sets[0].warmup, false);
});

test('開始訓練預填主要值與重量，實際 RPE 保持空白且不納入平均', () => {
  const state = fixtureState();
  state.programs[0].days[0].items[0].sets[0].rpe = 8;
  const session = startSession(state, 1, WEEK);
  assert.deepEqual(session.rows[0].target, { value: 5, weight: 100, rpe: null });
  assert.deepEqual(session.rows[0].actual, { value: 5, weight: 100, rpe: null });
  session.rows[0] = updateRow(session.rows[0], session.rows[0].actual, true);
  assert.deepEqual(statistics([session]).rpe, { average: null, count: 0 });
  session.rows[1] = updateRow(session.rows[1], { rpe: 7.5 }, true);
  session.rows[2] = updateRow(session.rows[2], { rpe: 9.5 }, true);
  assert.deepEqual(statistics([session]).rpe, { average: 8.5, count: 2 });
});

test('課表沒有組數時，週報只列課表引用的動作與尚未設定組數', () => {
  const state = createState(WEEK);
  const items = state.programs[0].days.flatMap(day => day.items);
  for (const item of items) item.sets = [];
  const markdown = exportWeekly(state, WEEK, AFTER_WEEK);
  for (const item of items) {
    const exercise = state.exercises.find(move => move.id === item.exerciseId);
    assert.ok(markdown.includes(exercise.name), exercise.name);
  }
  assert.doesNotMatch(markdown, /上斜槓鈴臥推/);
  assert.equal((markdown.match(/尚未設定組數/g) || []).length, items.length);
  assert.equal((markdown.split('## 升降重規則與進度')[0].match(/槓鈴臥推/g) || []).length, 2);
});

test('已做訓練保留零組項目的當時名稱與設定，不受後續改動影響', () => {
  let state = createState(WEEK);
  const days = structuredClone(state.programs[0].days);
  days[0].items[0].sets = [{ id: 'one-formal-set', value: 5, weight: 100, rpe: 8, warmup: false }];
  days[0].items[1].sets = [];
  state = reviseProgram(state, days, WEEK);
  const session = startSession(state, 1, WEEK);
  session.rows[0] = updateRow(session.rows[0], session.rows[0].actual, true);
  state = saveSession(state, session);
  const item = state.sessions[0].plannedItems[1];
  assert.equal(item.exercise.name, '羅馬尼亞硬舉');
  assert.equal(item.sets.length, 0);
  state = updateExercise(state, item.exercise.id, { name: '新名稱', muscle: '核心', mode: 'time', weightBasis: 'bodyweight', unilateral: true });
  assert.equal(state.sessions[0].plannedItems[1].exercise.name, '羅馬尼亞硬舉');
  assert.equal(state.sessions[0].plannedItems[1].exercise.mode, 'reps');
  const markdown = exportWeekly(state, WEEK, AFTER_WEEK);
  assert.match(markdown, /羅馬尼亞硬舉（膕繩／重量×次數／槓鈴總重）：尚未設定組數/);
});

test('P82 所有課表版本及訓練加做保護原 id，同名的未引用動作仍可刪', () => {
  const state = createState(WEEK);
  const used = state.exercises[0];
  const library = state.exercises.find(move => move.name === '滑輪下拉');
  assert.ok(exerciseInUse(state, used.id));
  const noCurrentItems = reviseProgram(state, [{ items: [] }], WEEK);
  assert.throws(() => deleteExercise(noCurrentItems, used.id), /已用於課表或紀錄/);

  const session = addExtraRows(startSession(state, 1, WEEK), library);
  session.rows[0] = updateRow(session.rows[0], { value: 5 }, true);
  const trained = saveSession(state, session);
  assert.throws(() => deleteExercise(trained, library.id), /已用於課表或紀錄/);

  const sameName = updateExercise(state, library.id, { name: used.name });
  const remaining = deleteExercise(sameName, library.id);
  assert.deepEqual(remaining.exercises, sameName.exercises.filter(move => move.id !== library.id));
  assert.ok(remaining.exercises.some(move => move.id === used.id));
  assert.equal(remaining.programs, sameName.programs);
  assert.equal(remaining.sessions, sameName.sessions);
});

test('P82 包含零組快照，以及未儲存課表與進行中訓練所引用的動作', () => {
  const state = createState(WEEK);
  const move = state.exercises.find(item => item.name === '滑輪下拉');
  const snapshot = { id: 'empty-item', exercise: move, sets: [] };
  const activeSession = startSession(state, 1, WEEK);
  activeSession.plannedItems.push(snapshot);
  assert.throws(() => deleteExercise({ ...state, sessions: [activeSession] }, move.id), /已用於課表或紀錄/);
  assert.throws(() => deleteExercise(state, move.id, { activeSession }), /已用於課表或紀錄/);
  const planDraft = [{ items: [{ id: snapshot.id, exerciseId: move.id, sets: [] }] }];
  assert.throws(() => deleteExercise(state, move.id, { planDraft }), /已用於課表或紀錄/);
  assert.equal(exerciseInUse(state, move.id), false);
});
