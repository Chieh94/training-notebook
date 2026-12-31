// 第三輪（224）：週報的課表、輔助與徒手目標、當天備註、整份調整。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/core.mjs';
import { parseBackup } from '../src/storage.mjs';
import { copyPlan, switchPlan } from '../src/plan-switch.mjs';
import { archiveBefore, archiveOldSessions, verifyArchive } from '../src/retention.mjs';
import { historyCharts } from '../src/history.mjs';
import { cardTargets, reachedTargets, setTarget, targetLines, targetsVersion, targetStatus, targetText, validTargets } from '../src/lift-targets.mjs';
import { recentSessions } from '../src/recent-sessions.mjs';
import { adjustedDays, validPercent } from '../src/plan-adjust.mjs';
import { longReview, reviewMarkdown } from '../src/review.mjs';

const roundTrip = state => parseBackup(JSON.stringify(state));
function train(state, date, day, id, actual = {}, edit = session => session) {
  let session = core.startSession(state, day, date, id);
  session.rows = session.rows.map(row => core.updateRow(row, { value: 5, weight: 50, rpe: 8, ...actual }, true, `${date}T10:00:00Z`));
  return core.saveSession(state, edit({ ...session, ended: true }));
}

test('週報：過去的週用那一週練最多次的課表，次數相同用後練的', () => {
  let state = copyPlan(core.createState('2026-11-30'), '出差', '2026-12-14');
  for (const [i, date] of ['2026-12-14', '2026-12-15', '2026-12-17', '2026-12-18'].entries()) state = train(state, date, i + 1, `s${i}`);
  state = switchPlan(state, 'plan-1', '2026-12-20');
  const past = core.weeklySummary(state, '2026-12-15', '2026-12-21');
  assert.deepEqual([past.actualCount, past.expectedCount, past.missingDays], [4, 4, []]);
  assert.match(core.exportWeekly(state, '2026-12-15', '2026-12-21'), /沒做日使用該週練最多次的課表/);
  assert.deepEqual(core.weeklySummary(state, '2026-12-15', '2026-12-20').missingDays, [1, 2, 3, 4], '還沒過完的週照目前課表');

  let tie = copyPlan(train(core.createState('2026-11-30'), '2026-12-14', 1, 'a'), '出差', '2026-12-16');
  tie = core.reviseProgram(tie, core.currentProgram(tie).days.slice(0, 2), '2026-12-16');
  tie = train(tie, '2026-12-17', 1, 'b');
  const summary = core.weeklySummary(tie, '2026-12-14', '2026-12-28');
  assert.deepEqual([summary.expectedCount, summary.missingDays], [2, [2]]);
});

test('週報：備用課表的舊版本封存後，一年內每週週報不變', () => {
  let state = train(core.createState('2025-10-01'), '2025-10-06', 1, 'old');
  state = train(copyPlan(state, '出差', '2025-12-22'), '2025-12-23', 1, 'a');
  state = core.reviseProgram(state, core.currentProgram(state).days.slice(0, 2), '2025-12-24');
  state = switchPlan(state, 'plan-1', '2025-12-26');
  state = train(state, '2026-12-20', 1, 'z');
  const today = '2026-12-24', next = archiveOldSessions(state, today);
  assert.notEqual(next, state);
  verifyArchive(state, next, today);
  for (let week = archiveBefore(today); week <= today; week = core.addDays(week, 7)) {
    assert.equal(core.exportWeekly({ ...next, programs: state.programs }, week, today), core.exportWeekly(next, week, today), week);
  }
});

const pull = state => state.exercises.find(move => move.name === '引體向上').id;
const chartLines = (state, id) => targetLines(historyCharts(state.sessions, state.archive).find(chart => chart.exerciseId === id));
function pullUps(state, date, id, sets) {
  let session = core.startSession(state, 2, date, id), index = 0;
  const other = session.rows.find(row => row.exercise.id === pull(state)) ? 2 : 1;
  if (other === 1) session = core.startSession(state, 1, date, id);
  session.rows = session.rows.map(row => row.exercise.id === pull(state) && sets[index] ? core.updateRow(row, sets[index++], true, `${date}T10:00:00Z`) : row);
  return session;
}

test('目標：輔助重量越低越好、徒手只看單組次數，訓練中的卡與摘要當場就認得', () => {
  let state = core.createState('2026-11-01'); const id = pull(state);
  state = core.saveSession(state, pullUps(state, '2026-11-02', 'a', [{ value: 8, weight: 25, rpe: 8 }, { value: 6, weight: 20, rpe: 9 }]));
  const lines = chartLines(state, id)[0];
  assert.equal(targetStatus([], lines).best.actual.weight, 20);
  const liftTargets = setTarget({}, id, lines, { weight: 20, value: 8 }, '2026-11-03');
  assert.equal(targetsVersion(liftTargets), core.MOVE_NOTES_VERSION);
  assert.equal(targetText(liftTargets[id][0]), '輔助 20 kg × 8');
  state = roundTrip({ ...state, schemaVersion: core.MOVE_NOTES_VERSION, profile: { ...state.profile, liftTargets } });
  assert.throws(() => roundTrip({ ...state, schemaVersion: 26 }));

  const start = pullUps(state, '2026-11-04', 'b', []), rows = session => session.rows.filter(row => row.exercise.id === id);
  assert.deepEqual(cardTargets(state, start, rows(start)).map(entry => entry.reached), [null], '還沒開始也看得到目標');
  const heavier = pullUps(state, '2026-11-04', 'b', [{ value: 10, weight: 25 }, { value: 7, weight: 15 }]);
  assert.equal(cardTargets(state, heavier, rows(heavier))[0].reached, null);
  const done = pullUps(state, '2026-11-04', 'b', [{ value: 10, weight: 25 }, { value: 8, weight: 17.5 }]);
  assert.equal(cardTargets(state, done, rows(done))[0].reached.sessionId, 'b');
  assert.equal(reachedTargets(state, done).length, 1);
  state = core.saveSession(state, { ...done, ended: true });
  assert.equal(targetStatus(state.profile.liftTargets[id], chartLines(state, id)[0]).reached.sessionId, 'b');
  const later = pullUps(state, '2026-11-06', 'c', [{ value: 8, weight: 17.5 }]);
  assert.equal(reachedTargets(state, later).length, 0, '以前做到的不再列入這場');
  assert.match(reviewMarkdown(longReview(state, { weeks: 4, today: '2026-11-08' })), /輔助 20 kg × 8 \| 2026-11-03 \| 2026-11-04/);

  const reps = { weightBasis: 'bodyweight', unit: '下', value: 12, setAt: '2026-11-03' };
  assert.equal(targetText(reps), '徒手 × 12');
  assert.ok(validTargets({ [id]: [reps] }));
  assert.ok(!validTargets({ [id]: [{ ...reps, weight: 5 }] }));
  assert.ok(!validTargets({ [id]: [{ ...reps, unit: 'kg' }] }));
});

test('目標：輔助可選徒手、徒手可選額外負重；還沒有那種紀錄前掛在目前的圖上，做到就認得', () => {
  let state = core.createState('2026-11-01'); const id = pull(state);
  const put = (source, targets) => roundTrip({ ...source, schemaVersion: core.MOVE_NOTES_VERSION, profile: { ...source.profile, liftTargets: targets } });
  const flat = source => chartLines(source, id).flat(), panel = (source, basis) => chartLines(source, id).find(lines => lines[0].weightBasis === basis);
  const status = (source, basis) => targetStatus(source.profile.liftTargets[id], panel(source, basis), flat(source));
  const change = (source, basis, target, date) => put(source, setTarget(source.profile.liftTargets, id, panel(source, basis), target, date, flat(source)));
  state = core.saveSession(state, { ...pullUps(state, '2026-11-02', 'a', [{ value: 8, weight: 20 }]), ended: true });
  state = change(state, 'assisted', { weight: 10, value: 8 }, '2026-11-03');
  // 換成徒手：取代還沒達成的輔助目標，仍顯示在輔助的圖上。
  state = change(state, 'assisted', { weightBasis: 'bodyweight', value: 5 }, '2026-11-03');
  assert.deepEqual(state.profile.liftTargets[id], [{ weightBasis: 'bodyweight', unit: '下', value: 5, setAt: '2026-11-03' }]);
  assert.deepEqual([status(state, 'assisted').active.value, status(state, 'assisted').reached], [5, null]);
  const rows = session => session.rows.filter(row => row.exercise.id === id);
  const helped = pullUps(state, '2026-11-04', 'b', [{ value: 8, weight: 5 }]);
  assert.deepEqual(cardTargets(state, helped, rows(helped)).map(entry => entry.reached), [null], '練輔助時也看得到徒手目標');
  // 輔助 0 就是徒手。
  const free = pullUps(state, '2026-11-04', 'b', [{ value: 5, weight: 0 }]);
  assert.equal(reachedTargets(state, free).length, 1);
  state = core.saveSession(state, { ...free, ended: true });
  assert.equal(status(state, 'assisted').reached.sessionId, 'b');

  // 徒手的圖上改追額外負重；kg 與 lb 換算後比較。
  const as = (session, weightBasis) => ({ ...session, counted: true, ended: true, rows: session.rows.map(row => row.exercise.id === id ? { ...row, exercise: { ...row.exercise, weightBasis } } : row) });
  const seen = (sessions, targets) => {
    const all = historyCharts(sessions).find(chart => chart.exerciseId === id).series;
    return basis => targetStatus(targets, all.filter(line => line.weightBasis === basis), all);
  };
  const body = as(pullUps(state, '2026-11-05', 'c', [{ value: 8, weight: null }]), 'bodyweight');
  const all = historyCharts([body]).find(chart => chart.exerciseId === id).series;
  const targets = setTarget({}, id, all, { weightBasis: 'weighted', unit: 'lb', weight: 10, value: 5 }, '2026-11-05', all)[id];
  assert.ok(validTargets({ [id]: targets }));
  assert.equal(targetText(targets[0]), '外加 10 lb × 5');
  assert.equal(seen([body], targets)('bodyweight').active, targets[0]);
  const loaded = weight => as(pullUps(state, '2026-11-06', 'd', [{ value: 5, weight }]), 'weighted');
  assert.equal(seen([body, loaded(4)], targets)('weighted').reached, null);
  assert.equal(seen([body, loaded(5)], targets)('bodyweight').active, null, '有負重紀錄後改放在負重的圖上');
  assert.equal(seen([body, loaded(5)], targets)('weighted').reached.sessionId, 'd');
});

test('當天備註：只屬於這場的這張卡，最近紀錄與週報看得到，用到才升格式', () => {
  let state = core.createState('2026-11-01');
  state = train(state, '2026-11-02', 1, 'a', {}, session => core.setMoveNote(session, session.plannedItems[0].id, '  左肩有點緊  '));
  assert.equal(state.schemaVersion, core.MOVE_NOTES_VERSION);
  state = roundTrip(state);
  const session = state.sessions[0], item = session.plannedItems[0];
  assert.deepEqual(session.moveNotes, { [item.id]: '左肩有點緊' });
  assert.deepEqual(recentSessions(state, item.exercise.id)[0].moveNotes, ['左肩有點緊']);
  assert.deepEqual(recentSessions(state, session.plannedItems[1].exercise.id)[0].moveNotes, []);
  assert.ok(core.exportWeekly(state, '2026-11-02', '2026-11-08').includes(`・${item.exercise.name}：左肩有點緊`));
  assert.ok(!Object.hasOwn(core.setMoveNote(session, item.id, ' '), 'moveNotes'));
  assert.throws(() => roundTrip({ ...state, schemaVersion: 26 }));
  assert.throws(() => roundTrip({ ...state, sessions: [{ ...session, moveNotes: { nobody: '?' } }] }));
  assert.ok(train(core.createState('2026-11-01'), '2026-11-02', 1, 'a').schemaVersion < core.MOVE_NOTES_VERSION);
});

test('整份調整：少一組留下遞減組，百分比取配得出來的重量，原草稿不變', () => {
  let state = core.createState('2026-11-01');
  const days = structuredClone(core.currentProgram(state).days);
  const move = name => state.exercises.find(entry => entry.name === name).id;
  const card = (name, basis) => days.flatMap(day => day.items).find(item => item.exerciseId === move(name));
  const bench = card('槓鈴臥推'), chin = card('引體向上'), dumbbell = card('上斜啞鈴臥推');
  for (const set of bench.sets) set.weight = 83; // 90% 是 74.7，配得出來的是 75
  for (const set of chin.sets) set.weight = 20;
  for (const set of dumbbell.sets) Object.assign(set, { weight: 22.68, weightLb: 50 });
  bench.sets.at(-1).dropCount = 1;
  const before = structuredClone(days), context = { state, exerciseOf: id => state.exercises.find(entry => entry.id === id), defaults: core.currentProgram(state).progressionDefaults };
  const find = (list, item) => list.flatMap(day => day.items).find(entry => entry.id === item.id);

  const fewer = adjustedDays(days, { type: 'sets' }, context);
  assert.equal(find(fewer, bench).sets.length, bench.sets.length - 1);
  assert.equal(find(fewer, bench).sets.at(-1).dropCount, 1);
  const single = structuredClone(days); single[0].items[0].sets.length = 1;
  assert.equal(adjustedDays(single, { type: 'sets' }, context)[0].items[0].sets.length, 1);

  const lighter = adjustedDays(days, { type: 'weight', percent: 90 }, context);
  assert.ok(find(lighter, bench).sets.every(set => set.weight === 75));
  assert.ok(find(lighter, chin).sets.every(set => set.weight === 20), '輔助不動');
  assert.ok(find(lighter, dumbbell).sets.every(set => set.weightLb === 45 && set.weight === 20.41));
  assert.deepEqual(days, before);
  assert.doesNotThrow(() => roundTrip(core.reviseProgram(state, lighter, '2026-11-02')));
  assert.deepEqual([90, 100, 9, 201, 92.5, NaN].map(validPercent), [true, false, false, false, false, false]);
});
