import assert from 'node:assert/strict';
import test from 'node:test';
import * as core from '../src/core.mjs';
import { bestEstimate, estimateRow } from '../src/estimate.mjs';
import { chartSince, historyCharts, metricSeries } from '../src/history.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';

const row = (weightBasis, actual, extra = {}) => ({ id: 'r', side: null, confirmed: true, warmup: false, plannedWarmup: false,
  exercise: { id: 'x', name: 'x', mode: 'reps', weightBasis, ...extra.exercise }, actual: { rpe: null, ...actual } });

test('推估 PR：Brzycki 加 RPE 剩餘次數，單次力竭等於原重量', () => {
  assert.equal(estimateRow(row('barbell', { weight: 100, value: 1, rpe: 10 })).value, 100);
  assert.equal(estimateRow(row('barbell', { weight: 100, value: 5, rpe: 8 })).value, 120);
  assert.equal(estimateRow(row('barbell', { weight: 100, value: 5 })).value, 112.5, '沒填 RPE 當作力竭');
  assert.equal(estimateRow(row('barbell', { weight: 100, value: 10, rpe: 8 })).value, 144, '12 次仍推估');
  assert.equal(estimateRow(row('barbell', { weight: 100, value: 10, rpe: 7.5 })), null, '超過 12 次不推估');
});

test('推估 PR：額外負重連體重推估再扣回；沒有體重、徒手、輔助、熱身、未完成都不推估', () => {
  assert.equal(estimateRow(row('weighted', { weight: 20, value: 5, rpe: 8 }), 80).value, 40);
  assert.equal(estimateRow(row('weighted', { weight: 20, value: 5, rpe: 8 })), null);
  assert.equal(estimateRow(row('bodyweight', { weight: 80, value: 5 }), 80), null);
  assert.equal(estimateRow(row('assisted', { weight: 20, value: 5 }), 80), null);
  assert.equal(estimateRow({ ...row('barbell', { weight: 100, value: 5 }), warmup: true }), null);
  assert.equal(estimateRow({ ...row('barbell', { weight: 100, value: 5 }), confirmed: false }), null);
});

test('同一次訓練取推估最高的一組，不一定是最重的', () => {
  const heavy = row('barbell', { weight: 100, value: 1, rpe: 10 }), light = row('barbell', { weight: 95, value: 5, rpe: 9 });
  assert.deepEqual([bestEstimate([heavy, light]).value, bestEstimate([heavy, light]).row], [110.3, light]);
  assert.equal(bestEstimate([]), null);
});

const START = '2026-10-01';
function trained(dates) {
  let state = core.createState(START);
  dates.forEach((date, index) => {
    const session = core.startSession(state, 1, date, `s-${index}`);
    session.rows = session.rows.map(entry => core.updateRow(entry, { value: 5, weight: 100 + index, rpe: 8 }, true, `${date}T10:00:00.000Z`));
    state = core.saveSession(state, { ...session, bodyweight: 70, ended: true });
  });
  return parseBackup(exportJSON(state));
}

test('圖表：推估 PR 逐場一點；期間只留範圍內的點，最高最低重算，整條線仍保留', () => {
  const state = trained(['2026-10-05', '2026-11-05', '2026-12-05']), id = state.sessions[0].rows[0].exercise.id;
  const chart = historyCharts(state.sessions).find(entry => entry.exerciseId === id);
  assert.deepEqual(metricSeries(chart.series[0], 'estimate').points.map(point => point.value), [120, 121.2, 122.4]);
  const recent = chartSince(chart, '2026-11-01');
  assert.deepEqual([recent.series[0].points.length, recent.series[0].min, recent.series[0].max, recent.full.series[0].points.length], [2, 101, 102, 3]);
  assert.deepEqual(chartSince(chart, '2026-12-06').series, []);
});

test('刪除圖表上的一筆：只清掉那個動作，資料仍通過檢查，復原後完全相同', () => {
  const before = trained(['2026-10-05', '2026-11-05']), session = before.sessions[0], id = session.rows[0].exercise.id;
  const point = historyCharts(before.sessions).find(entry => entry.exerciseId === id).series[0].points[0];
  const after = core.deleteRecordedRows(before, session.id, point.rows.map(entry => entry.id));
  assert.deepEqual(parseBackup(exportJSON(after)).sessions, after.sessions);
  const rows = after.sessions[0].rows;
  assert.ok(rows.filter(entry => entry.exercise.id === id).every(entry => !entry.confirmed && entry.confirmedAt === null && entry.actual.value === null));
  assert.deepEqual(rows.filter(entry => entry.exercise.id !== id), session.rows.filter(entry => entry.exercise.id !== id));
  assert.equal(historyCharts(after.sessions).find(entry => entry.exerciseId === id).series[0].points.length, 1);
  assert.deepEqual(after.progress, before.progress);
  assert.deepEqual(core.restoreRecordedRows(after, session.id, before, after), before);
  const edited = { ...after, sessions: after.sessions.map(entry => entry.id === session.id ? { ...entry, notes: '改過' } : entry) };
  assert.equal(core.restoreRecordedRows(edited, session.id, before, after), edited, '之後又改過就不復原');
  assert.equal(core.deleteRecordedRows(before, 'archive-2026-01-01', ['x']), before);
});

test('刪掉一場最後一個完成的動作時整場刪除，復原後順序與進度相同', () => {
  const before = trained(['2026-10-05', '2026-11-05']), last = before.sessions[1];
  const after = core.deleteRecordedRows(before, last.id, last.rows.map(entry => entry.id));
  assert.deepEqual(after.sessions.map(entry => entry.id), ['s-0']);
  assert.equal(after.progress.lastSessionId, 's-0');
  assert.deepEqual(core.restoreRecordedRows(after, last.id, before, after), before);
});
