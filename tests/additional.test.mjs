// §12「其他驗收」及 §6–8 中跨樣例的重要邊界。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createState, startSession, updateRow, saveSession, reviseProgram,
  rowStatus, statistics, muscleIntervals, weeklySummary, exportWeekly,
} from '../src/core.mjs';
import {
  WEEK, AFTER_WEEK, fixtureState, completeDay, makeRow, rowSession,
} from './fixtures.mjs';

test('預設第 2、4 天各有獨立項目與內容，可各自編輯', () => {
  const state = createState(WEEK);
  const program = state.programs.find(p => p.id === state.currentProgramId);
  const day2 = program.days[1];
  const day4 = program.days[3];
  assert.notStrictEqual(day2.items, day4.items);
  for (const item of day2.items) {
    const shared = day4.items.find(other => other.exerciseId === item.exerciseId);
    if (!shared) continue;
    assert.notEqual(item.id, shared.id);
    assert.notStrictEqual(item, shared);
    assert.notStrictEqual(item.sets, shared.sets);
    assert.notStrictEqual(item.sets[0], shared.sets[0]);
  }
  const fourthBefore = structuredClone(day4);
  day2.items[0].sets[0].value = 12;
  day2.items[0].sets.push({ id: 'new-set', value: 5, weight: 80, rpe: null, warmup: false });
  assert.deepEqual(day4, fourthBefore);
});

test('更改課表與動作全部設定後，舊訓練仍保留原目標、名稱與統計口徑', () => {
  let state = completeDay(fixtureState(), 1);
  const originalSession = structuredClone(state.sessions[0]);
  const originalVersion = state.currentProgramId;
  state.exercises[0] = {
    ...state.exercises[0], name: '改名計時動作', muscle: '核心',
    mode: 'seconds', weightBasis: 'added', unilateral: true,
  };
  const days = structuredClone(state.programs.find(p => p.id === originalVersion).days);
  days[0].items[0].sets[0] = { ...days[0].items[0].sets[0], value: 30, weight: null, rpe: 9 };
  state = reviseProgram(state, days, '2026-11-25');
  assert.notEqual(state.currentProgramId, originalVersion);
  assert.equal(state.programs.find(p => p.id === originalVersion).days[0].items[0].sets[0].weight, 100);
  assert.deepEqual(state.sessions[0], originalSession);
  const historic = state.sessions[0].rows[0];
  assert.equal(historic.exercise.name, '深蹲');
  assert.equal(historic.exercise.mode, 'reps');
  assert.equal(historic.exercise.weightBasis, 'barbell');
  assert.equal(historic.exercise.unilateral, false);
  assert.equal(historic.target.value, 5);
  const stats = statistics(state.sessions);
  assert.equal(stats.muscles.find(m => m.muscle === '股四頭').sets, 4);
  assert.equal(stats.muscles.find(m => m.muscle === '核心')?.sets || 0, 0);
  const fresh = startSession(state, 1, '2026-11-26');
  assert.equal(fresh.rows[0].exercise.name, '改名計時動作');
  assert.equal(fresh.rows[0].exercise.mode, 'seconds');
  assert.equal(fresh.rows[0].target.value, 30);
  assert.equal(fresh.rows.length, 8);
});

test('同動作於同一天出現兩次時各自保存目標與實際', () => {
  const state = fixtureState();
  const day = state.programs[0].days[0];
  day.items = [
    { id: 'main-item', exerciseId: 'squat', sets: [{ id: 'main-set', value: 5, weight: 100, rpe: null, warmup: false }] },
    { id: 'backoff-item', exerciseId: 'squat', sets: [{ id: 'backoff-set', value: 10, weight: 60, rpe: null, warmup: false }] },
  ];
  const session = startSession(state, 1, WEEK);
  assert.equal(session.rows.length, 2);
  assert.notEqual(session.rows[0].id, session.rows[1].id);
  assert.notEqual(session.rows[0].itemId, session.rows[1].itemId);
  session.rows[0] = updateRow(session.rows[0], { value: 5, weight: 100, rpe: 8 }, true);
  assert.equal(session.rows[1].confirmed, false);
  assert.equal(session.rows[1].target.weight, 60);
  session.rows[1] = updateRow(session.rows[1], { value: 9, weight: 60, rpe: 9 }, true);
  const saved = saveSession(state, session).sessions[0];
  assert.equal(rowStatus(saved.rows[0]).status, 'met');
  assert.equal(rowStatus(saved.rows[1]).status, 'unmet');
});

test('只有主要數值目標只比較主要值；只有重量目標仍需主要值才算有做', () => {
  const valueOnly = makeRow({ target: { value: 5 }, actual: { value: 5 }, confirmed: true });
  assert.equal(rowStatus(valueOnly).status, 'met');
  const weightOnly = makeRow({ target: { weight: 80 }, actual: { weight: 80, value: 1 }, confirmed: true });
  assert.equal(rowStatus(weightOnly).status, 'met');
  const missingValue = makeRow({ target: { weight: 80 }, actual: { weight: 100 }, confirmed: true });
  assert.equal(rowStatus(missingValue).done, false);
  const missingWeight = makeRow({ target: { weight: 80 }, actual: { value: 5 }, confirmed: true });
  assert.equal(rowStatus(missingWeight).status, 'unknown-weight');
});

test('RPE 不參與達標；都未設目標時顯示無目標', () => {
  const highRpe = makeRow({ target: { weight: 80, value: 5, rpe: 7 }, actual: { weight: 80, value: 5, rpe: 10 }, confirmed: true });
  assert.equal(rowStatus(highRpe).status, 'met');
  const noTarget = makeRow({ actual: { weight: 80, value: 5, rpe: 8 }, confirmed: true });
  assert.equal(rowStatus(noTarget).status, 'no-target');
});

test('有填 0 與未填分開；額外負重明填 0 仍依 P33 保存為加負重', () => {
  const zeroValue = makeRow({ actual: { weight: 100, value: 0 }, confirmed: true });
  assert.equal(rowStatus(zeroValue).done, true);
  const explicitZero = makeRow({ exercise: { weightBasis: 'added' }, actual: { value: 5, weight: 0 }, confirmed: true });
  assert.equal(explicitZero.actual.weight, 0);
  assert.equal(explicitZero.weightInterpretation.loadKind, 'weighted');
  const blank = makeRow({ exercise: { weightBasis: 'added' }, actual: { value: 5 }, confirmed: true });
  assert.equal(blank.actual.weight, null);
  assert.equal(blank.weightInterpretation.loadKind, 'bodyweight');
});

test('步數、負重秒數、距離最佳皆先比重量，再比主要數值', () => {
  for (const mode of ['steps', 'seconds', 'distance']) {
    const exercise = { id: mode, name: `測試${mode}`, mode };
    const rows = [
      makeRow({ exercise, actual: { weight: 20, value: 100, rpe: 7 }, confirmed: true }),
      makeRow({ exercise, actual: { weight: 24, value: 25, rpe: 8 }, confirmed: true }),
      makeRow({ exercise, actual: { weight: 24, value: 30, rpe: 9 }, confirmed: true }),
    ];
    const best = statistics([rowSession(rows)]).best;
    assert.equal(best.length, 1, mode);
    assert.deepEqual(best[0].row.actual, { weight: 24, value: 30, rpe: 9 }, mode);
  }
});

test('只記秒數取最長；不同記錄方式、重量口徑、左右側各自列最佳', () => {
  const rows = [
    makeRow({ exercise: { mode: 'time', weightBasis: 'bodyweight' }, actual: { value: 45 }, confirmed: true }),
    makeRow({ exercise: { mode: 'time', weightBasis: 'bodyweight' }, actual: { value: 60, rpe: 8 }, confirmed: true }),
    makeRow({ exercise: { mode: 'seconds', weightBasis: 'added' }, actual: { value: 40 }, confirmed: true }),
    makeRow({ exercise: { mode: 'seconds', weightBasis: 'added' }, actual: { value: 20, weight: 10 }, confirmed: true }),
    makeRow({ exercise: { mode: 'seconds', weightBasis: 'barbell' }, actual: { value: 20, weight: 10 }, confirmed: true }),
    makeRow({ exercise: { mode: 'seconds', weightBasis: 'dumbbell', unilateral: true }, side: 'left', actual: { value: 20, weight: 10 }, confirmed: true }),
    makeRow({ exercise: { mode: 'seconds', weightBasis: 'dumbbell', unilateral: true }, side: 'right', actual: { value: 30, weight: 10 }, confirmed: true }),
  ];
  const best = statistics([rowSession(rows)]).best;
  assert.equal(best.length, 5);
  assert.equal(best.find(b => b.mode === 'time').row.actual.value, 60);
  assert.equal(best.find(b => b.side === 'left').row.actual.value, 20);
  assert.equal(best.find(b => b.side === 'right').row.actual.value, 30);
});

test('單顆啞鈴未填重量排除最佳，但主要數值有填仍列正式組', () => {
  const row = makeRow({ exercise: { weightBasis: 'dumbbell' }, actual: { value: 5, rpe: 8 }, confirmed: true });
  const stats = statistics([rowSession([row])]);
  assert.equal(stats.sets, 1);
  assert.equal(stats.best.length, 0);
  assert.deepEqual(stats.rpe, { average: 8, count: 1 });
});

test('肌群間隔跨週查前次、同日去重；熱身與未確認不產生訓練日', () => {
  const done = () => makeRow({ actual: { weight: 80, value: 5 }, confirmed: true });
  const sessions = [
    { ...rowSession([done()], '2026-11-20'), id: 'fri' },
    { ...rowSession([done(), done()], '2026-11-23'), id: 'mon-a' },
    { ...rowSession([done()], '2026-11-23'), id: 'mon-b' },
    { ...rowSession([makeRow({ warmup: true, actual: { value: 5, weight: 60 }, confirmed: true })], '2026-11-24'), id: 'warmup' },
    { ...rowSession([makeRow({ actual: { value: 5, weight: 80 } })], '2026-11-25'), id: 'prefill' },
    { ...rowSession([done()], '2026-11-27'), id: 'fri-next' },
  ];
  assert.deepEqual(muscleIntervals(sessions), [
    { date: '2026-11-20', muscle: '股四頭', days: null },
    { date: '2026-11-23', muscle: '股四頭', days: 3 },
    { date: '2026-11-27', muscle: '股四頭', days: 4 },
  ]);
});

test('任一側有效正式組就記肌群訓練日，首次間隔為資料不足', () => {
  const row = makeRow({ exercise: { id: 'farmer', muscle: '握力／前臂', mode: 'steps', unilateral: true, weightBasis: 'dumbbell' }, side: 'left', actual: { weight: 24, value: 30 }, confirmed: true });
  const session = rowSession([row]);
  assert.deepEqual(muscleIntervals([session]), [{ date: WEEK, muscle: '握力／前臂', days: null }]);
  const state = fixtureState();
  state.sessions = [session];
  assert.match(exportWeekly(state, WEEK, AFTER_WEEK), /資料不足/);
});

test('週日當天仍寫尚未做，下一個週一才寫本週沒做', () => {
  const state = fixtureState();
  assert.equal(weeklySummary(state, WEEK, '2026-11-29').missingLabel, '本週尚未做');
  assert.equal(weeklySummary(state, WEEK, '2026-11-30').missingLabel, '本週沒做');
  const sunday = exportWeekly(state, WEEK, '2026-11-29');
  assert.match(sunday, /截至.*2026-11-29/);
  assert.match(sunday, /本週尚未做/);
  assert.doesNotMatch(sunday, /本週沒做/);
});
