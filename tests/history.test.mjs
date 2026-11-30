// 規格總表 v5 §12 v1.1：H01–H07 對應七列歷史圖表樣例。
import test from 'node:test';
import assert from 'node:assert/strict';
import { historyCharts } from '../src/history.mjs';
import { makeRow, rowSession } from './fixtures.mjs';

function session(rows, index = 0, date = `2026-11-${23 + index}`) {
  return { ...rowSession(rows, date), id: `history-session-${index}` };
}
function record(weight, value, exercise = {}, rest = {}) {
  return makeRow({ exercise, actual: { weight, value }, confirmed: true, ...rest });
}
function sequence(values, exercise = {}) {
  return values.map(([weight, value], index) => session([record(weight, value, exercise)], index));
}
const chartSeries = sessions => historyCharts(sessions)[0].series;
const values = series => series.points.map(point => point.value);

test('H01 深蹲每次最佳 100×5、105×3、102.5×5：重量三點與最高最低，保留點選完整原始值', () => {
  const sessions = sequence([[100, 5], [105, 3], [102.5, 5]]);
  sessions[1].rows.push(record(100, 8));
  const [series] = chartSeries(sessions);
  assert.deepEqual(values(series), [100, 105, 102.5]);
  assert.deepEqual([series.min, series.max, series.unit], [100, 105, 'kg']);
  assert.deepEqual(series.points[1].row.actual, { weight: 105, value: 3, rpe: null });
  assert.equal(series.points[1].sessionId, 'history-session-1');
  assert.equal(series.points[1].date, '2026-11-24');
});

test('H02 徒手引體向上 8、10、9 下：畫次數，最高 10、最低 8', () => {
  const [series] = chartSeries(sequence([[null, 8], [null, 10], [null, 9]], {
    id: 'pull-up', name: '引體向上', weightBasis: 'bodyweight',
  }));
  assert.deepEqual(values(series), [8, 10, 9]);
  assert.deepEqual([series.min, series.max, series.unit, series.loadKind], [8, 10, '下', 'bodyweight']);
});

test('H03 硬舉三次 140×5：平線最高最低相同，畫面可只標 140', () => {
  const [series] = chartSeries(sequence([[140, 5], [140, 5], [140, 5]], { id: 'deadlift', name: '硬舉' }));
  assert.deepEqual(values(series), [140, 140, 140]);
  assert.deepEqual([series.min, series.max], [140, 140]);
});

test('H04 只有一次訓練：單點，最高最低皆為該數值', () => {
  const [series] = chartSeries(sequence([[80, 5]]));
  assert.deepEqual(values(series), [80]);
  assert.deepEqual([series.min, series.max], [80, 80]);
});

test('H05 單側農夫走路：左 24、26，右 24、24，左右獨立取最佳與極值', () => {
  const exercise = { id: 'farmer', name: '單側農夫走路', mode: 'steps', weightBasis: 'dumbbell', unilateral: true };
  const series = chartSeries([24, 26].map((weight, index) => session([
    record(weight, 30, exercise, { side: 'left' }),
    record(24, 30, exercise, { side: 'right' }),
  ], index)));
  assert.equal(series.length, 2);
  const left = series.find(entry => entry.side === 'left');
  const right = series.find(entry => entry.side === 'right');
  assert.deepEqual(values(left), [24, 26]);
  assert.deepEqual([left.min, left.max], [24, 26]);
  assert.deepEqual(values(right), [24, 24]);
  assert.deepEqual([right.min, right.max], [24, 24]);
});

test('H06 懸吊徒手 40 秒與加重 10×25 秒：分開兩條線、各自單位', () => {
  const series = chartSeries(sequence([[null, 40], [10, 25]], {
    id: 'hang', name: '懸吊', mode: 'seconds', weightBasis: 'added',
  }));
  assert.equal(series.length, 2);
  const bodyweight = series.find(entry => entry.loadKind === 'bodyweight');
  const weighted = series.find(entry => entry.loadKind === 'weighted');
  assert.deepEqual([values(bodyweight), bodyweight.unit], [[40], '秒']);
  assert.deepEqual([values(weighted), weighted.unit], [[10], 'kg']);
  assert.equal(weighted.points[0].row.actual.value, 25);
});

test('H07 槓鈴臥推重量留白：該次不畫點，亦不建立空圖', () => {
  const exercise = { id: 'bench', name: '槓鈴臥推' };
  const sessions = sequence([[80, 5], [null, 5], [85, 3]], exercise);
  const [series] = chartSeries(sessions);
  assert.deepEqual(values(series), [80, 85]);
  assert.deepEqual(series.points.map(point => point.date), ['2026-11-23', '2026-11-25']);
  assert.deepEqual(historyCharts([sessions[1]]), []);
});

test('同日期保留每次訓練各一點，按日期排序且不變更輸入資料', () => {
  const sessions = [
    session([record(110, 3)], 0, '2026-11-25'),
    session([record(100, 5)], 1, '2026-11-23'),
    session([record(105, 4)], 2, '2026-11-23'),
  ];
  const original = structuredClone(sessions);
  const [series] = chartSeries(sessions);
  assert.deepEqual(values(series), [100, 105, 110]);
  assert.deepEqual(series.points.map(point => point.sessionId), ['history-session-1', 'history-session-2', 'history-session-0']);
  assert.deepEqual(sessions, original);
  series.points[0].row.actual.weight = 999;
  assert.deepEqual(sessions, original);
});

test('相同動作變更記錄方式或重量口徑：保留當時設定，分開系列', () => {
  const sessions = [
    session([record(80, 5)], 0),
    session([record(80, 20, { mode: 'steps' })], 1),
    session([record(20, 5, { weightBasis: 'dumbbell' })], 2),
  ];
  const charts = historyCharts(sessions);
  assert.equal(charts.length, 1);
  assert.equal(charts[0].series.length, 3);
  assert.equal(new Set(charts[0].series.map(series => series.key)).size, 3);
  assert.deepEqual(charts[0].series.map(series => [series.mode, series.weightBasis]), [
    ['reps', 'barbell'], ['steps', 'barbell'], ['reps', 'dumbbell'],
  ]);
});

test('未計次、未確認、空白主要值、熱身與未知重量均不參與圖表', () => {
  const sessions = [
    { ...session([record(200, 5)], 0), counted: false },
    session([record(180, 5, {}, { confirmed: false })], 1),
    session([record(160, null)], 2),
    session([record(140, 5, {}, { warmup: true })], 3),
    session([record(null, 5)], 4),
  ];
  assert.deepEqual(historyCharts(sessions), []);
});

test('沿用 E9 同重取主要值較大者，點選保留該組 RPE；只記秒數取最長', () => {
  const sessions = [session([
    record(140, 3, {}, { actual: { weight: 140, value: 3, rpe: 9 } }),
    record(140, 5, {}, { actual: { weight: 140, value: 5, rpe: 8 } }),
    record(null, 40, { id: 'plank', name: '棒式', mode: 'time' }),
    record(null, 50, { id: 'plank', name: '棒式', mode: 'time' }),
  ])];
  const charts = historyCharts(sessions);
  assert.equal(charts.length, 2);
  assert.deepEqual(charts[0].series[0].points[0].row.actual, { weight: 140, value: 5, rpe: 8 });
  assert.deepEqual([values(charts[1].series[0]), charts[1].series[0].unit], [[50], '秒']);
});
