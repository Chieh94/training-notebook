// 規格總表 v5 §12：每一測試對應一列，S02 單獨建立並接續第 1 週。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nextDay, startSession, updateRow, saveSession, reviseProgram,
  rowStatus, sessionSummary, weeklySummary, statistics, exportWeekly,
} from '../src/core.mjs';
import {
  WEEK, AFTER_WEEK, fixtureState, completeDay, completeDays,
  makeRow, rowSession, farmerRows,
} from './fixtures.mjs';

function check(actual, expected) {
  for (const [key, value] of Object.entries(expected)) {
    assert.deepEqual(actual[key], value, key);
  }
}
const week = (state, asOf = AFTER_WEEK, date = WEEK) => weeklySummary(state, date, asOf);

test('S01 第 1 週做 1、2、3：13 組，未完成 5，下一天 4', () => {
  const state = completeDays([1, 2, 3]);
  check(week(state), {
    actualCount: 3, expectedCount: 4, missingDays: [4],
    planned: 18, actual: 13, incomplete: 5, nextDay: 4,
    missingLabel: '本週沒做',
  });
});

test('S02 第 2 週接續預設做 4、1、2、3：不帶入上一週欠帳', () => {
  let state = completeDays([1, 2, 3]);
  const expected = [4, 1, 2, 3];
  const dates = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'];
  expected.forEach((day, index) => {
    assert.equal(nextDay(state), day);
    state = completeDay(state, nextDay(state), dates[index]);
  });
  check(week(state, '2026-12-07', '2026-11-30'), {
    actualCount: 4, expectedCount: 4, missingDays: [],
    planned: 18, actual: 18, incomplete: 0, nextDay: 4,
  });
});

test('S03 同週重做 1、1、2、3：計畫 22，實際 17，仍缺第 4 天', () => {
  check(week(completeDays([1, 1, 2, 3])), {
    actualCount: 4, missingDays: [4], planned: 22, actual: 17,
    incomplete: 5, nextDay: 4,
  });
});

test('S04 手動選 3 再做 1、2：下一個預設依最後計次日為 3', () => {
  check(week(completeDays([3, 1, 2])), {
    actualCount: 3, expectedCount: 4, missingDays: [4],
    planned: 18, actual: 13, incomplete: 5, nextDay: 3,
  });
});

test('S05 只確認 2 組就離開：立刻計次，週中未完成 16', () => {
  const state = completeDay(fixtureState(), 1, WEEK, 2);
  assert.equal(state.sessions.length, 1);
  check(sessionSummary(state.sessions[0]), { actual: 2, incomplete: 2 });
  check(week(state, '2026-11-25'), {
    actualCount: 1, nextDay: 2, missingDays: [2, 3, 4],
    missingLabel: '本週尚未做', planned: 18, actual: 2, incomplete: 16,
  });
  const markdown = exportWeekly(state, WEEK, '2026-11-25');
  assert.match(markdown, /截至.*2026-11-25/);
  assert.match(markdown, /本週尚未做/);
});

test('S06 沒有任何確認就離開：不計次、不推進、無記錄', () => {
  const state = fixtureState();
  const after = saveSession(state, startSession(state, 1, WEEK));
  assert.equal(after.sessions.length, 0);
  assert.equal(nextDay(after), 1);
  assert.deepEqual(after.progress, state.progress);
});

test('S07 只有空白確認：不計次、不推進、無記錄', () => {
  const state = fixtureState();
  const session = startSession(state, 1, WEEK);
  session.rows[0] = updateRow(session.rows[0], { value: null, weight: null, rpe: null }, true);
  const after = saveSession(state, session);
  assert.equal(after.sessions.length, 0);
  assert.equal(nextDay(after), 1);
  assert.deepEqual(after.progress, state.progress);
});

test('S08 有效確認後清空：保留計次與進度，該次 0 組、未完成 4', () => {
  let state = completeDay(fixtureState(), 1, WEEK, 1);
  const session = structuredClone(state.sessions[0]);
  session.rows[0] = updateRow(session.rows[0], { value: null, weight: null, rpe: null }, true);
  state = saveSession(state, session);
  assert.equal(state.sessions.length, 1);
  assert.equal(nextDay(state), 2);
  assert.equal(rowStatus(state.sessions[0].rows[0]).done, false);
  check(sessionSummary(state.sessions[0]), { actual: 0, incomplete: 4 });
  assert.equal(week(state).actualCount, 1);
});

test('S09 重開舊訓練補改不重新計次或覆蓋後來的進度', () => {
  let state = completeDays([1, 2]);
  const progressBefore = structuredClone(state.progress);
  const old = structuredClone(state.sessions[0]);
  old.rows[0] = updateRow(old.rows[0], { value: 6, weight: 105, rpe: 8 }, true);
  state = saveSession(state, old);
  assert.equal(state.sessions.length, 2);
  assert.equal(week(state).actualCount, 2);
  assert.deepEqual(state.progress, progressBefore);
  assert.equal(nextDay(state), 3);
});

test('S10 週三零次匯出：0／4，全部尚未做，未完成 18', () => {
  const state = fixtureState();
  check(week(state, '2026-11-25'), {
    actualCount: 0, expectedCount: 4, missingDays: [1, 2, 3, 4],
    missingLabel: '本週尚未做', planned: 18, actual: 0, incomplete: 18,
  });
  const markdown = exportWeekly(state, WEEK, '2026-11-25');
  assert.match(markdown, /截至.*2026-11-25/);
  assert.match(markdown, /本週尚未做/);
  assert.doesNotMatch(markdown, /本週沒做/);
});

test('S11 連續兩週零次：各自未完成 18，不累積 36，預設不變', () => {
  let state = completeDay(fixtureState(), 2, '2026-11-16');
  for (const [start, end] of [[WEEK, AFTER_WEEK], ['2026-11-30', '2026-12-07']]) {
    check(week(state, end, start), {
      actualCount: 0, expectedCount: 4, missingDays: [1, 2, 3, 4],
      missingLabel: '本週沒做', planned: 18, actual: 0, incomplete: 18, nextDay: 3,
    });
  }
});

test('S12 週中改未做日組數：舊訓練保留，計畫 17，註記改動日期', () => {
  let state = completeDay(fixtureState(), 1);
  const days = structuredClone(state.programs.find(p => p.id === state.currentProgramId).days);
  days[1].items[0].sets = days[1].items[0].sets.slice(0, 4);
  state = reviseProgram(state, days, '2026-11-25');
  assert.equal(state.sessions[0].rows.length, 4);
  check(week(state), { planned: 17, actual: 4, incomplete: 13, nextDay: 2 });
  assert.match(exportWeekly(state, WEEK, AFTER_WEEK), /2026-11-25/);
});

test('S13 做過第 4 天再縮成 2 天：舊日仍列入，計畫 14，未完成 9', () => {
  let state = completeDay(fixtureState(), 4);
  const days = structuredClone(state.programs.find(p => p.id === state.currentProgramId).days.slice(0, 2));
  state = reviseProgram(state, days, '2026-11-24');
  check(week(state), {
    actualCount: 1, expectedCount: 2, missingDays: [1, 2],
    planned: 14, actual: 5, incomplete: 9, nextDay: 1,
  });
  assert.match(exportWeekly(state, WEEK, AFTER_WEEK), /訓練日四[^\n]*已從課表移除/);
});

test('S14 做完 4 組再加做 1：該次未完成 0，整週未完成 14', () => {
  let state = completeDay(fixtureState(), 1);
  const session = structuredClone(state.sessions[0]);
  session.rows.push(makeRow({ added: true, actual: { value: 5, weight: 100 }, confirmed: true }));
  state = saveSession(state, session);
  check(sessionSummary(state.sessions[0]), { actual: 5, incomplete: 0, added: 1 });
  check(week(state), { missingDays: [2, 3, 4], planned: 18, actual: 5, incomplete: 14, added: 1 });
});

test('S15 做 3 組再加做 1：加做不抵未完成，整週未完成 15', () => {
  let state = completeDay(fixtureState(), 1, WEEK, 3);
  const session = structuredClone(state.sessions[0]);
  session.rows.push(makeRow({ added: true, actual: { value: 5, weight: 100 }, confirmed: true }));
  state = saveSession(state, session);
  check(sessionSummary(state.sessions[0]), { actual: 4, incomplete: 1, added: 1 });
  check(week(state), { planned: 18, actual: 4, incomplete: 15, added: 1 });
});

test('R01 目標 100×5、實際 100×3：有做、未達標 1 組', () => {
  const row = makeRow({ target: { weight: 100, value: 5 }, actual: { weight: 100, value: 3 }, confirmed: true });
  check(rowStatus(row), { done: true, status: 'unmet' });
  assert.equal(row.actual.value, 3);
  check(sessionSummary(rowSession([row])), { actual: 1, incomplete: 0, unmet: 1 });
});

test('R02 預填 100×5 未確認：沒做', () => {
  const row = makeRow({ target: { weight: 100, value: 5 }, actual: { weight: 100, value: 5 } });
  check(rowStatus(row), { done: false, status: 'not-done' });
});

test('R03 徒手引體向上 5 下並確認：有做', () => {
  const row = makeRow({ exercise: { id: 'pull-up', name: '引體向上', muscle: '背', weightBasis: 'bodyweight' }, actual: { value: 5 }, confirmed: true });
  assert.equal(rowStatus(row).done, true);
});

test('R04 徒手引體向上次數空白並確認：沒做', () => {
  const row = makeRow({ exercise: { id: 'pull-up', name: '引體向上', muscle: '背', weightBasis: 'bodyweight' }, confirmed: true });
  assert.equal(rowStatus(row).done, false);
});

test('R05 槓鈴臥推次數有填、重量空白：有做、無法判定、不進最佳', () => {
  const row = makeRow({ exercise: { id: 'bench', name: '槓鈴臥推', muscle: '胸' }, target: { weight: 80, value: 5 }, actual: { value: 5 }, confirmed: true });
  check(rowStatus(row), { done: true, status: 'unknown-weight' });
  assert.equal(row.actual.weight, null);
  assert.equal(statistics([rowSession([row])]).best.length, 0);
});

test('R06 只設目標 RPE：有做，顯示無目標', () => {
  const row = makeRow({ target: { rpe: 8 }, actual: { weight: 80, value: 5 }, confirmed: true });
  check(rowStatus(row), { done: true, status: 'no-target' });
});

test('R07 單側左右各 24×30＠8、9：折算 1 組，RPE 用 2 筆', () => {
  const rows = farmerRows();
  rows.forEach(row => assert.equal(rowStatus(row).done, true));
  const stats = statistics([rowSession(rows)]);
  assert.equal(stats.sets, 1);
  check(stats.sides.find(side => side.side === 'left'), { sets: 1, rpe: { average: 8, count: 1 } });
  check(stats.sides.find(side => side.side === 'right'), { sets: 1, rpe: { average: 9, count: 1 } });
  check(stats.muscles.find(muscle => muscle.muscle === '握力／前臂'), { sets: 1, rpe: { average: 8.5, count: 2 } });
});

test('R08 單側只確認左邊：0.5 組、未完成 0.5，右組數 0', () => {
  const rows = farmerRows(false);
  assert.equal(rowStatus(rows[0]).done, true);
  assert.equal(rowStatus(rows[1]).done, false);
  check(sessionSummary(rowSession(rows)), { actual: 0.5, incomplete: 0.5 });
  const stats = statistics([rowSession(rows)]);
  assert.equal(stats.sets, 0.5);
  assert.equal(stats.sides.find(side => side.side === 'left').sets, 1);
  assert.equal(stats.sides.find(side => side.side === 'right').sets, 0);
});

test('R09 舊熱身組排除合計與最佳，依 2026-11-30 裁定不出現在週報', () => {
  const row = makeRow({ warmup: true, actual: { weight: 60, value: 5, rpe: 8 }, confirmed: true });
  const session = rowSession([row]);
  check(sessionSummary(session), { planned: 0, actual: 0, incomplete: 0, unmet: 0, added: 0 });
  const stats = statistics([session]);
  assert.equal(stats.sets, 0);
  assert.equal(stats.rpe.count, 0);
  assert.equal(stats.best.length, 0);
  const state = fixtureState();
  state.sessions = [session];
  assert.doesNotMatch(exportWeekly(state, WEEK, AFTER_WEEK), /熱身|60 kg/);
  assert.deepEqual(state.sessions[0], session);
});

test('R10 兩正式組 RPE 為 8 與留白：平均 8，1 筆', () => {
  const rows = [8, null].map(rpe => makeRow({ actual: { value: 5, weight: 80, rpe }, confirmed: true }));
  const stats = statistics([rowSession(rows)]);
  assert.deepEqual(stats.rpe, { average: 8, count: 1 });
});

test('R11 懸吊留白 40 秒與加重 10×25：徒手和加重最佳分開', () => {
  const exercise = { id: 'hang', name: '懸吊', muscle: '握力／前臂', mode: 'seconds', weightBasis: 'added' };
  const rows = [
    makeRow({ exercise, actual: { value: 40 }, confirmed: true }),
    makeRow({ exercise, actual: { value: 25, weight: 10 }, confirmed: true }),
  ];
  assert.equal(rows[0].weightInterpretation.loadKind, 'bodyweight');
  assert.equal(rows[0].weightInterpretation.effectiveWeight, 0);
  assert.equal(rows[1].weightInterpretation.loadKind, 'weighted');
  const best = statistics([rowSession(rows)]).best;
  assert.equal(best.length, 2);
  assert.equal(best.find(result => result.loadKind === 'bodyweight').row.actual.value, 40);
  check(best.find(result => result.loadKind === 'weighted').row.actual, { weight: 10, value: 25 });
});

test('R12 額外負重目標 10×5、實際留白 5：徒手 0、未達標、進徒手最佳', () => {
  const row = makeRow({
    exercise: { id: 'pull-up', name: '負重引體向上', muscle: '背', weightBasis: 'added' },
    target: { weight: 10, value: 5 }, actual: { value: 5 }, confirmed: true,
  });
  check(rowStatus(row), { done: true, status: 'unmet' });
  assert.equal(row.weightInterpretation.loadKind, 'bodyweight');
  assert.equal(row.weightInterpretation.effectiveWeight, 0);
  const best = statistics([rowSession([row])]).best;
  assert.equal(best.length, 1);
  assert.equal(best[0].loadKind, 'bodyweight');
});

test('R13 深蹲同重取次數較高，保留該組原始 RPE：140×5＠8', () => {
  const rows = [
    makeRow({ actual: { weight: 140, value: 5, rpe: 8 }, confirmed: true }),
    makeRow({ actual: { weight: 140, value: 3, rpe: 9 }, confirmed: true }),
  ];
  const best = statistics([rowSession(rows)]).best;
  assert.equal(best.length, 1);
  assert.deepEqual(best[0].row.actual, { weight: 140, value: 5, rpe: 8 });
});
