import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteSession, exportWeekly, restoreSession, nextDay, personalRecords, previousExercise, saveSession, startSession, updateRow, weeklySummary } from '../src/core.mjs';
import { historyCharts } from '../src/history.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { completeDays, fixtureState } from './fixtures.mjs';

test('P104 刪除排程依據後依建立順序回推，即使前一場是補登舊日期', () => {
  const before = completeDays([1, 2, 3], fixtureState(), ['2026-12-01', '2026-11-30', '2026-12-02']);
  const [one, two, three] = before.sessions;
  const restored = deleteSession(before, three.id);
  assert.equal(nextDay(restored), 3);
  assert.deepEqual(restored.progress, { lastDay: 2, lastSessionId: two.id });
  assert.deepEqual(restored.sessions, [one, two]);
  assert.deepEqual(before.sessions, [one, two, three]);
  assert.equal(deleteSession(restored, three.id), restored);
  assert.deepEqual(parseBackup(exportJSON(restored)).progress, restored.progress);
});

test('P104 刪除過去已結束的場次保留排程，刪除最後僅存的一場回到訓練一', () => {
  let state = completeDays([2, 3], fixtureState(), ['2026-11-30', '2026-12-02']);
  const [older, latest] = state.sessions;
  state = saveSession(state, { ...older, ended: true });
  const remaining = deleteSession(state, older.id);
  assert.deepEqual(remaining.sessions, [latest]);
  assert.equal(remaining.progress, state.progress);
  assert.equal(nextDay(remaining), 4);
  const empty = deleteSession(remaining, latest.id);
  assert.deepEqual(empty.sessions, []);
  assert.deepEqual(empty.progress, { lastDay: null, lastSessionId: null });
  assert.equal(nextDay(empty), 1);
  assert.equal(parseBackup(exportJSON(empty)).schemaVersion, 5);
});

test('P104 刪除中間的誤開高重量後，週報、圖表、PR、上次數值都以剩餘場次重算', () => {
  let state = fixtureState();
  for (const [date, weight] of [['2026-11-30', 100], ['2026-12-01', 140], ['2026-12-02', 110]]) {
    const session = startSession(state, 1, date);
    session.rows[0] = updateRow(session.rows[0], { weight, value: 5 }, true);
    state = saveSession(state, session);
  }
  const [one, wrong, three] = state.sessions;
  assert.equal(personalRecords(state.sessions).get(three.id).size, 0);
  const remaining = deleteSession(state, wrong.id);
  const summary = weeklySummary(remaining, three.date, three.date);
  assert.equal(summary.actualCount, 2);
  assert.equal(summary.actual, 2);
  assert.doesNotMatch(exportWeekly(remaining, three.date, three.date), /140 kg/);
  const points = historyCharts(remaining.sessions)[0].series[0].points;
  assert.deepEqual(points.map(point => point.value), [100, 110]);
  assert.equal(points[1].isPR, true);
  assert.equal(previousExercise(remaining.sessions, three, three.rows[0].exercise).session.id, one.id);
});

test('S2 復原刪除後場次順序、排程、逐組、備註與 PR 都和刪除前相同', () => {
  let before = completeDays([1, 2, 3], fixtureState(), ['2026-12-01', '2026-11-30', '2026-12-02']);
  before = saveSession(before, { ...before.sessions[1], note: '膝蓋有點緊' });
  for (const session of before.sessions) {
    const restored = restoreSession(deleteSession(before, session.id), session, before);
    assert.deepEqual(restored.sessions, before.sessions);
    assert.deepEqual(restored.progress, before.progress);
    assert.deepEqual(personalRecords(restored.sessions), personalRecords(before.sessions));
    assert.equal(exportJSON(restored), exportJSON(before));
    assert.equal(restoreSession(restored, session, before), restored);
  }
});

test('S2 刪除後又完成新的一場再復原：兩場都在，排程以新的那場為準', () => {
  const before = completeDays([1, 2], fixtureState(), ['2026-12-01', '2026-12-02']);
  const removed = before.sessions[1];
  const later = completeDays([2], deleteSession(before, removed.id), ['2026-12-03']);
  later.sessions.at(-1).id = later.progress.lastSessionId = 'session-new';
  const added = later.sessions.at(-1);
  const restored = restoreSession(later, removed, before);
  assert.deepEqual(restored.sessions, [before.sessions[0], removed, added]);
  assert.deepEqual(restored.progress, later.progress);
  parseBackup(exportJSON(restored));
});
