// 規格總表 v5 §12 v1.1：H01–H07 對應七列歷史圖表樣例。
import test from 'node:test';
import assert from 'node:assert/strict';
import { featuredHistoryCharts, historyChartCandidates, historyCharts, metricSeries, stagedLanes } from '../src/history.mjs';
import { addExercise, deleteExercise, historyChartIds, saveSession, startSession, statistics, updateExercise, updateRow } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { fixtureState, makeRow, rowSession } from './fixtures.mjs';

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

test('體重圖排第一，只收 78、77.5 兩個有填體重的場次並標極值', () => {
  const sessions = [78, null, 77.5].map((bodyweight, index) => ({
    ...session([record(100, 5)], index), bodyweight,
  }));
  const [body, exercise] = historyCharts(sessions);
  assert.equal(body.kind, 'bodyweight');
  assert.equal(exercise.exerciseId, 'squat');
  const [line] = body.series;
  assert.deepEqual(line.points, [
    { sessionId: sessions[0].id, date: '2026-11-23', value: 78 },
    { sessionId: sessions[2].id, date: '2026-11-25', value: 77.5 },
  ]);
  assert.deepEqual([line.unit, line.min, line.max], ['kg', 77.5, 78]);
});

test('體重圖保留同日建立順序，未計次、未填或填 0 都不畫點', () => {
  const weight = (index, date, bodyweight) => ({ ...session([], index, date), bodyweight });
  const sessions = [
    weight(0, '2026-11-25', 80), weight(1, '2026-11-23', 78),
    weight(2, '2026-11-23', 77), weight(4, '2026-11-24', 0), { ...weight(3, '2026-11-23', 81), counted: false },
  ];
  const [chart] = historyCharts(sessions);
  assert.deepEqual(values(chart.series[0]), [78, 77, 80]);
  assert.deepEqual([chart.series[0].min, chart.series[0].max], [77, 80]);
  assert.deepEqual(historyCharts([weight(0, '2026-11-25', null)]), []);
});

test('深蹲同日兩場：首次無星、第二場最佳組有星；補改第一場後撤星，平手亦無星', () => {
  const day = '2026-11-25';
  const sessions = [
    session([record(100, 5)], 0, day),
    session([record(90, 8), record(105, 3), record(105, 3)], 1, day),
    session([record(105, 3)], 2, day),
  ];
  const points = () => chartSeries(sessions)[0].points;
  assert.deepEqual(points().map(point => point.isPR), [false, true, false]);
  assert.equal(points()[1].row.id, sessions[1].rows[1].id);
  const first = sessions[0].rows[0];
  sessions[0].rows[0] = updateRow(first, { weight: 110 });
  assert.deepEqual(points().map(point => point.isPR), [false, false, false]);
});

test('單側只有左邊當次最佳組破紀錄，右邊同場最佳點維持無星', () => {
  const exercise = { id: 'farmer', mode: 'steps', weightBasis: 'dumbbell', unilateral: true };
  const lines = chartSeries([24, 26].map((weight, index) => session([
    record(weight, 30, exercise, { side: 'left' }), record(24, 30, exercise, { side: 'right' }),
  ], index)));
  assert.deepEqual(lines.map(line => line.points.map(point => point.isPR)), [[false, true], [false, false]]);
});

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

test('H05 單側農夫走路：左右分線按步數畫圖並保留各組的重量', () => {
  const exercise = { id: 'farmer', name: '單側農夫走路', mode: 'steps', weightBasis: 'dumbbell', unilateral: true };
  const series = chartSeries([24, 26].map((weight, index) => session([
    record(weight, 30, exercise, { side: 'left' }),
    record(24, 30, exercise, { side: 'right' }),
  ], index)));
  assert.equal(series.length, 2);
  const left = series.find(entry => entry.side === 'left');
  const right = series.find(entry => entry.side === 'right');
  assert.deepEqual([values(left), values(right)], [[30,30],[30,30]]);
  assert.deepEqual([left.min,left.max,right.min,right.max,left.unit], [30,30,30,30,'步']);
  assert.deepEqual(left.points.map(point => point.row.actual.weight), [24,26]);
});

test('H06／P73 懸吊徒手 40 秒與加重 10×25 秒：依重量口徑分線，各點保留秒數', () => {
  const sessions = sequence([[null, 40], [10, 25]], {
    id: 'hang', name: '懸吊', mode: 'seconds', weightBasis: 'added',
  });
  const lines = chartSeries(sessions);
  assert.deepEqual(lines.map(line => [line.weightBasis,line.unit,values(line)]), [['bodyweight','秒',[40]],['weighted','秒',[25]]]);
  assert.deepEqual(lines.map(line => line.points[0].row.actual.weight), [null,10]);
  assert.deepEqual(statistics(sessions).best.map(best => best.row.actual), [{ weight: 10, value: 25, rpe: null }]);
});

const pullUp = { id: 'pull-up', name: '引體向上', weightBasis: 'added' };

test('v6 懸吊兩場備份匯入後保留原值與兩組，最佳與折線使用 v7 口徑', () => {
  let state = fixtureState();
  Object.assign(state.exercises[0], { name: '懸吊', mode: 'seconds', weightBasis: 'added' });
  const day = state.programs[0].days[0];
  day.items[0].sets = [{ id: 'hang-set', weight: null, value: 25, rpe: null, warmup: false }];
  for (const [date, weight, value] of [['2026-11-23', null, 40], ['2026-11-24', 10, 25]]) {
    const training = startSession(state, 1, date);
    training.rows[0] = updateRow(training.rows[0], { weight, value }, true);
    state = saveSession(state, training);
  }
  state.schemaVersion = 1;
  const newFields = new Set(['restSeconds', 'note', 'failed', 'confirmedAt', 'manualDuration',
    'barWeight', 'plates', 'shortcutName', 'shortcutEnabled']);
  const { sessions } = parseBackup(JSON.stringify(state, (key, value) => newFields.has(key) ? undefined : value));
  assert.deepEqual(sessions.map(s => s.rows[0].actual), [
    { weight: null, value: 40, rpe: null }, { weight: 10, value: 25, rpe: null },
  ]);
  const stats = statistics(sessions);
  assert.equal(stats.sets, 2);
  assert.deepEqual(stats.best.map(entry => entry.row.actual), [{ weight: 10, value: 25, rpe: null }]);
  assert.deepEqual(chartSeries(sessions).map(values), [[40],[25]]);
});

test('P73 引體向上三次 −20×8、−10×8、留白×6：最佳徒手，輔助存正值、畫成負值，徒手另按次數', () => {
  const sessions = sequence([[-20, 8], [-10, 8], [null, 6]], pullUp);
  const lines = chartSeries(sessions);
  assert.deepEqual(lines.map(line => [line.weightBasis,line.unit,values(line)]), [['assisted','kg',[20,10]],['bodyweight','下',[6]]]);
  const drawn = metricSeries(lines[0], 'highest');
  assert.deepEqual([values(drawn), drawn.min, drawn.max], [[-20,-10], -20, -10]);
  assert.equal(metricSeries(lines[1], 'highest'), lines[1]);
  assert.deepEqual(statistics(sessions).best.map(best => best.row.actual), [{ weight: null, value: 6, rpe: null }]);
});

test('P73 額外負重三次皆留白，圖表使用各次的下數 8、10、9', () => {
  const [line] = chartSeries(sequence([[null, 8], [null, 10], [null, 9]], pullUp));
  assert.deepEqual([values(line), line.unit, line.min, line.max], [[8, 10, 9], '下', 8, 10]);
});

test('P73 同動作同口徑的左右側共用 kg，其他記錄方式仍使用自己的單位', () => {
  const exercise = { ...pullUp, unilateral: true };
  const lines = chartSeries([
    session([record(0, 8, exercise, { side: 'left' }), record(-10, 9, exercise, { side: 'right' })]),
    session([record(null, 30, { ...exercise, mode: 'seconds' }, { side: 'left' })], 1),
  ]);
  assert.deepEqual(lines.map(line => [line.unit, values(line)]), [['下', [8]], ['kg', [10]], ['秒', [30]]]);
});

test('H07 槓鈴臥推重量留白：保留當日資料不完整的點', () => {
  const exercise = { id: 'bench', name: '槓鈴臥推' };
  const sessions = sequence([[80, 5], [null, 5], [85, 3]], exercise);
  const [series] = chartSeries(sessions);
  assert.deepEqual(values(series), [80, null, 85]);
  assert.deepEqual(series.points.map(point => point.date), ['2026-11-23','2026-11-24','2026-11-25']);
  assert.equal(chartSeries([sessions[1]])[0].points[0].volume, null);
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

test('未計次、未確認及熱身不入圖，缺少數值的已確認工作組標示不完整', () => {
  const sessions = [
    { ...session([record(200, 5)], 0), counted: false },
    session([record(180, 5, {}, { confirmed: false })], 1),
    session([record(160, null)], 2),
    session([record(140, 5, {}, { warmup: true })], 3),
    session([record(null, 5)], 4),
  ];
  const [line] = chartSeries(sessions);
  assert.deepEqual(line.points.map(point => [point.sessionId,point.volume]), [[sessions[2].id,null],[sessions[4].id,null]]);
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

function chartFixture() {
  const state = fixtureState();
  const names = [['a', '槓鈴臥推'], ['b', '硬舉'], ['c', '槓鈴臥推'], ['d', '上斜啞鈴臥推'], ['z', '低背槓深蹲']];
  state.exercises = names.map(([id, name]) => ({ ...state.exercises[0], id, name }));
  state.sessions = [session(state.exercises.slice(0, 4).reverse().map(move => record(80, 5, move)))];
  return state;
}
const shownIds = state => featuredHistoryCharts(state).map(chart => chart.exerciseId);

test('P264 A 改掉預設名稱前固定全部相符 ID，同名分卡、無圖點暫藏，歷史快照保留舊名', () => {
  const state = chartFixture();
  assert.deepEqual(shownIds(state), ['a', 'c', 'b']);
  const renamed = updateExercise(state, 'a', { name: '臥推' });
  assert.deepEqual(renamed.profile.historyChartIds, ['a', 'c', 'z', 'b']);
  assert.deepEqual(shownIds(renamed), ['a', 'c', 'b']);
  assert.equal(featuredHistoryCharts(renamed)[0].name, '臥推');
  assert.equal(renamed.sessions[0].rows.at(-1).exercise.name, '槓鈴臥推');
  assert.equal(Object.hasOwn(state.profile, 'historyChartIds'), false);
});

test('P264 A 改成預設名稱時也先固定；一般更名、未改名與已自訂清單維持原設定', () => {
  const state = chartFixture();
  assert.equal(updateExercise(state, 'a', { name: '槓鈴臥推' }).profile, state.profile);
  assert.equal(updateExercise(state, 'd', { name: '上斜推舉' }).profile, state.profile);
  const renamed = updateExercise(state, 'd', { name: '槓鈴站姿肩推' });
  assert.deepEqual(renamed.profile.historyChartIds, ['a', 'c', 'z', 'b']);
  assert.deepEqual(shownIds(renamed), ['a', 'c', 'b']);
  for (const ids of [[], ['d', 'b']]) {
    state.profile.historyChartIds = ids;
    const custom = updateExercise(state, 'd', { name: '槓鈴站姿肩推' });
    assert.deepEqual(shownIds(custom), ids);
    assert.equal(custom.profile, state.profile);
  }
  const noDefaults = fixtureState();
  assert.deepEqual(updateExercise(noDefaults, 'squat', { name: '硬舉' }).profile.historyChartIds, []);
});

test('P261 依各系列最後有效圖點排序，同日照動作庫；排除體重、熱身與缺少的動作', () => {
  const state = chartFixture();
  const [a, b, , d, z] = state.exercises;
  state.sessions.push(
    session([record(22, 5, { ...d, weightBasis: 'dumbbell' }), record(80, 5, b)], 1),
    session([record(75, 5, d)], 2),
    { ...session([record(85, 5, a, { warmup: true }), record(85, 5, z, { warmup: true }),
      record(85, 5, { ...z, id: 'deleted' })], 3), bodyweight: 75 },
  );
  const candidates = historyChartCandidates(state);
  assert.deepEqual([...candidates.keys()], ['d', 'b', 'a', 'c']);
  assert.equal(candidates.get('d').latestDate, '2026-11-25');
  state.profile.historyChartIds = ['z', 'deleted', 'b', 'd'];
  assert.deepEqual(shownIds(state), ['b', 'd']);
  state.sessions.push(session([record(80, 5, z)], 4));
  assert.deepEqual(shownIds(state), ['z', 'b', 'd']);
  assert.deepEqual(state.profile.historyChartIds, ['z', 'deleted', 'b', 'd']);
});

test('歷史圖表設定在備份往返可區分缺欄位、空陣列與自訂順序，拒絕無效或重複 ID', () => {
  const state = fixtureState();
  assert.equal(Object.hasOwn(parseBackup(exportJSON(state)).profile, 'historyChartIds'), false);
  for (const ids of [[], ['missing', 'squat']]) {
    state.profile.historyChartIds = ids;
    assert.deepEqual(historyChartIds(parseBackup(exportJSON(state))), ids);
  }
  for (const invalid of [null, 'squat', [''], [1], ['squat', 'squat']]) {
    state.profile.historyChartIds = invalid;
    assert.throws(() => parseBackup(JSON.stringify(state)), /歷史圖表/);
  }
});

test('刪除已選且已無紀錄的動作之後，即使新動作重用 ID 也不會沿用圖表', () => {
  const state = addExercise(fixtureState(), { name: '臨時動作' });
  const removedId = state.exercises.at(-1).id;
  state.profile.historyChartIds = [removedId, 'squat'];
  const next = addExercise(deleteExercise(state, removedId), { name: '新動作' });
  assert.equal(next.exercises.at(-1).id, removedId);
  assert.deepEqual(next.profile.historyChartIds, ['squat']);
  const older = fixtureState();
  older.profile.historyChartIds = [removedId, 'squat'];
  const reused = addExercise(parseBackup(exportJSON(older)), { name: '另一個新動作' });
  assert.equal(reused.exercises.at(-1).id, removedId);
  assert.deepEqual(reused.profile.historyChartIds, ['squat']);
});

test('P525 輔助、徒手、額外負重疊成一條線：每天一點、依日期接續，同一天畫最高的一段並保留其餘', () => {
  const sessions = sequence([[-20, 8], [-10, 8], [null, 6], [null, 10], [5, 6], [10, 5]], pullUp);
  sessions[4].rows.push(record(null, 7, pullUp));
  const [chart] = historyCharts(sessions);
  const [lane, ...rest] = stagedLanes(chart, 'highest');
  assert.equal(rest.length, 0);
  assert.deepEqual(lane.points.map(entry => [entry.stage, entry.value]), [[0, -20], [0, -10], [1, 6], [1, 10], [2, 5], [2, 10]]);
  assert.deepEqual(lane.zones.map(zone => [zone.stage, zone.unit, zone.min, zone.max]), [[0, 'kg', -20, -10], [1, '下', 6, 10], [2, 'kg', 5, 10]]);
  assert.deepEqual(lane.points.map(entry => entry.others.length), [0, 0, 0, 0, 1, 0]);
  const [other] = lane.points[4].others;
  assert.equal(chart.series[other.index].points[other.pointIndex].row.actual.value, 7);
  assert.deepEqual(stagedLanes(chart, 'volume')[0].points.map(entry => entry.value), [-20, -10, 6, 10, 30, 50]);
});

test('P525 只有一段、或不是同一條路線時不合併；混用 kg 與 lb 時換成最近用的單位', () => {
  assert.equal(stagedLanes(historyCharts(sequence([[null, 8], [null, 10]], pullUp))[0], 'highest'), null);
  assert.equal(stagedLanes(historyCharts(sequence([[100, 5], [105, 5]]))[0], 'highest'), null);
  const sessions = sequence([[null, 8], [10, 5], [10, 5]], pullUp);
  Object.assign(sessions[1].rows[0].actual, { weight: 10 * .45359237, weightLb: 10, weightUnit: 'lb' });
  const [lane] = stagedLanes(historyCharts(sessions)[0], 'highest');
  assert.deepEqual(lane.points.map(entry => entry.value), [8, 4.5, 10]);
  assert.equal(lane.zones[1].unit, 'kg');
});

test('P525 左右分記各一排，額外負重兩排都有', () => {
  const exercise = { ...pullUp, unilateral: true };
  const pair = (weight, left, right, index) => session([record(weight, left, exercise, { side: 'left' }), record(weight, right, exercise, { side: 'right' })], index);
  const lanes = stagedLanes(historyCharts([pair(null, 8, 7, 0), pair(null, 10, 9, 1), pair(5, 6, 6, 2)])[0], 'highest');
  assert.deepEqual(lanes.map(lane => [lane.side, lane.points.map(entry => entry.value)]), [['left', [8, 10, 5]], ['right', [7, 9, 5]]]);
});
