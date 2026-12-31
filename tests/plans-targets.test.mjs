import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/core.mjs';
import { parseBackup } from '../src/storage.mjs';
import { mergeStates } from '../src/merge.mjs';
import { PLANS_VERSION, activePlanId, planList, planProgram } from '../src/plans.mjs';
import { copyPlan, removePlan, renamePlan, switchPlan } from '../src/plan-switch.mjs';
import { planVersions } from '../src/plan-versions.mjs';
import { archiveBefore, archiveOldSessions, verifyArchive } from '../src/retention.mjs';
import { historyCharts } from '../src/history.mjs';
import { removeTarget, setTarget, targetLines, targetStatus, validTargets } from '../src/lift-targets.mjs';
import { longReview, reviewMarkdown } from '../src/review.mjs';

function train(state, date, day, id, { weight = 100, value } = {}) {
  let session = core.startSession(state, day, date, id), time = 0;
  session.rows = session.rows.map(row => core.updateRow(row, { value: value ?? (row.target.value || 5), weight, rpe: 8 }, true, new Date(Date.parse(`${date}T10:00:00Z`) + (time += 200000)).toISOString()));
  return core.saveSession(state, { ...session, ended: true });
}
const roundTrip = state => parseBackup(JSON.stringify(state));
const days = state => core.currentProgram(state).days;
const progress = state => days(state).map(day => day.items.map(item => core.currentProgression(state, day.day, item.id, '2026-11-20').result?.action ?? null));

function twoPlans() {
  let state = train(core.createState('2026-11-01'), '2026-11-02', 1, 'a');
  state = train(state, '2026-11-04', 2, 'b');
  return state;
}

test('備用課表：複製後各自記住練到第幾天，切換來回內容與升降重結果不變', () => {
  const before = twoPlans(), actions = progress(before);
  let state = roundTrip(copyPlan(before, '出差', '2026-11-05'));
  assert.equal(state.schemaVersion, PLANS_VERSION);
  assert.deepEqual([planList(state).length, core.nextDay(state), core.nextDay(state, 'plan-1')], [2, 1, 3]);
  assert.ok(progress(state).flat().every(action => action === null), '新的一份沒有練過，不沿用原本的升降重');
  const ids = new Set(before.programs.flatMap(program => program.days.flatMap(day => day.items.map(item => item.id))));
  assert.ok(days(state).every(day => day.items.every(item => !ids.has(item.id))));
  state = core.reviseProgram(state, days(state).slice(0, 2), '2026-11-05');
  assert.equal(activePlanId(state), 'plan-2');
  state = train(state, '2026-11-06', 1, 'c');
  assert.equal(core.nextDay(state), 2);
  state = roundTrip(switchPlan(state, 'plan-1', '2026-11-09'));
  assert.deepEqual([activePlanId(state), core.nextDay(state), core.nextDay(state, 'plan-2')], ['plan-1', 3, 2]);
  assert.deepEqual(days(state), days(before));
  assert.deepEqual(progress(state), actions);
  assert.equal(planProgram(state, 'plan-2').days.length, 2);
  assert.deepEqual(roundTrip(state).plans, state.plans);
});

test('備用課表：以前的版本、週報與課表匯出都只看同一份，並寫明名稱', () => {
  let state = copyPlan(twoPlans(), '出差', '2026-11-05');
  assert.deepEqual(planVersions(state, '2020-01-01'), []);
  state = train(state, '2026-11-06', 1, 'c');
  assert.match(core.exportPlan(state), /目前課表「出差」/);
  const week = core.exportWeekly(state, '2026-11-06', '2026-11-06');
  assert.match(week, /2026-11-02 「自訂」/);
  assert.match(week, /2026-11-06 「出差」/);
  assert.deepEqual(core.weeklySummary(state, '2026-11-06', '2026-11-06').missingDays, [2, 3, 4], '另一份的訓練日不算這一份練過');
  assert.doesNotMatch(core.exportWeekly(twoPlans(), '2026-11-04', '2026-11-04'), /「自訂」/);
});

test('備用課表：改名、刪除、同名與正在使用的限制；刪除後紀錄仍認得名稱', () => {
  let state = train(copyPlan(twoPlans(), '出差', '2026-11-05'), '2026-11-06', 1, 'c');
  assert.throws(() => copyPlan(state, '出差', '2026-11-06'));
  assert.throws(() => copyPlan(state, '自訂', '2026-11-06'));
  assert.throws(() => copyPlan(state, '  ', '2026-11-06'));
  // 刪正在用的那一份就換到另一份；只剩一份時不能刪。
  const back = roundTrip(removePlan(state, 'plan-2', '2026-11-07'));
  assert.deepEqual([activePlanId(back), planList(back).map(plan => plan.id), core.nextDay(back)], ['plan-1', ['plan-1'], 3]);
  assert.deepEqual([days(back), back.sessions], [days(twoPlans()), state.sessions]);
  assert.throws(() => removePlan(back, 'plan-1', '2026-11-07'));
  state = renamePlan(state, 'plan-2', '旅館');
  state = roundTrip(removePlan(switchPlan(state, 'plan-1', '2026-11-07'), 'plan-2', '2026-11-07'));
  assert.deepEqual(planList(state).map(plan => plan.id), ['plan-1']);
  assert.match(core.exportWeekly(state, '2026-11-06', '2026-11-08'), /2026-11-06 「旅館」/);
  assert.equal(activePlanId(roundTrip(copyPlan(state, '旅館', '2026-11-09'))), 'plan-3');
});

test('備用課表：備用那一份用到的動作不能刪除；只在備用那一份的負重卡也擋下不合的改法', () => {
  const base = core.createState('2026-11-01'), original = days(base)[0].items[0], { id } = base.exercises.find(move => move.id === original.exerciseId);
  let state = copyPlan(base, '出差', '2026-11-02');
  assert.throws(() => roundTrip({ ...state, plans: [] }));
  state = core.reviseProgram(state, [{ day: 1, items: [] }], '2026-11-02');
  assert.throws(() => core.deleteExercise(state, id));
  const standby = structuredClone(state);
  Object.assign(planProgram(standby, 'plan-1').days[0].items[0], { weightBasis: 'weighted' });
  assert.throws(() => core.updateExercise(standby, id, { mode: 'time' }));
  assert.ok(core.updateExercise(state, id, { mode: 'time', weightBasis: 'bodyweight' }));
});

test('備用課表：封存一年前的紀錄後，備用那一份仍完整', () => {
  let state = twoPlans();
  for (let index = 0; index < 4; index++) {
    state = copyPlan(state, `第${index}份`, '2026-11-08');
    state = switchPlan(state, 'plan-1', '2026-11-08');
  }
  state = train(state, '2028-03-01', 3, 'late');
  const today = '2028-03-02', next = archiveOldSessions(state, today);
  verifyArchive(state, next, today);
  assert.ok(next.programs.length < state.programs.length);
  const read = roundTrip(next);
  for (const plan of planList(state)) assert.deepEqual(planProgram(read, plan.id).days, planProgram(state, plan.id).days);
  assert.ok(archiveBefore(today) > '2026-11-08');
});

test('備用課表：兩個分頁各自修改後合併，資料仍讀得回來', () => {
  const base = twoPlans(), copied = copyPlan(base, '出差', '2026-11-05'), trained = train(base, '2026-11-05', 3, 'c');
  const { state, conflicts } = mergeStates(base, copied, trained);
  assert.deepEqual(conflicts, []);
  assert.deepEqual([activePlanId(roundTrip(state)), core.nextDay(state, 'plan-1')], ['plan-2', 4]);
  // 兩邊都換了目前課表：列為衝突，選哪一邊都要讀得回來。
  const revised = core.reviseProgram(base, days(base).slice(0, 3), '2026-11-05');
  for (const [mine, theirs] of [[copied, revised], [revised, copied]]) {
    const first = mergeStates(base, theirs, mine);
    assert.ok(first.conflicts.length);
    const accepted = mergeStates(base, theirs, mine, first.conflicts);
    assert.deepEqual(accepted.conflicts, []);
    roundTrip(accepted.state);
  }
  const other = switchPlan(copied, 'plan-1', '2026-11-06'), renamed = renamePlan(copied, 'plan-2', '旅館');
  roundTrip(mergeStates(copied, other, renamed).state);
});

function charted() {
  let state = core.createState('2026-11-01');
  const exerciseId = days(state)[0].items[0].exerciseId;
  state = train(state, '2026-11-02', 1, 'a', { weight: 100, value: 5 });
  const lines = source => targetLines(historyCharts(source.sessions, source.archive).find(chart => chart.exerciseId === exerciseId))[0];
  const put = (source, target, date) => ({ ...source, schemaVersion: core.SCHEMA_VERSION, profile: { ...source.profile, liftTargets: setTarget(source.profile.liftTargets, exerciseId, lines(source), target, date) } });
  const status = source => targetStatus(source.profile.liftTargets?.[exerciseId], lines(source));
  return { state, exerciseId, lines, put, status };
}

test('目標重量：重量與次數同一組都做到才算達成，只算設定當天起', () => {
  let { state, put, status } = charted();
  assert.equal(status(put(state, { weight: 90, value: 5 }, '2026-11-03')).reached, null, '設定前做過的不算');
  assert.equal(status(put(state, { weight: 100, value: 5 }, '2026-11-02')).reached.date, '2026-11-02', '當天的算');
  state = roundTrip(put(state, { weight: 110, value: 3 }, '2026-11-03'));
  state = train(state, '2026-11-09', 1, 'b', { weight: 120, value: 2 });
  state = train(state, '2026-11-16', 1, 'c', { weight: 105, value: 8 });
  assert.equal(status(state).reached, null);
  assert.equal(status(state).best.actual.weight, 120);
  state = train(state, '2026-11-23', 1, 'd', { weight: 110, value: 3 });
  state = train(state, '2026-11-30', 1, 'e', { weight: 115, value: 3 });
  assert.deepEqual(status(state).reached, { sessionId: 'd', date: '2026-11-23' });
});

test('目標重量：達成後填下一個會留下達成日期；未達成就直接換掉；可刪除', () => {
  let { state, exerciseId, lines, put, status } = charted();
  state = put(state, { weight: 110, value: 3 }, '2026-11-03');
  state = put(state, { weight: 112.5, value: 3 }, '2026-11-04');
  assert.equal(state.profile.liftTargets[exerciseId].length, 1);
  state = train(state, '2026-11-09', 1, 'b', { weight: 112.5, value: 3 });
  state = roundTrip(put(state, { weight: 120, value: 3 }, '2026-11-10'));
  const now = status(state);
  assert.deepEqual([now.active.weight, now.reached, now.done.map(target => [target.weight, target.doneAt])], [120, null, [[112.5, '2026-11-09']]]);
  const review = reviewMarkdown(longReview(state, { weeks: 4, today: '2026-11-20' }));
  assert.match(review, /112\.5 kg × 3 \| 2026-11-04 \| 2026-11-09 \|/);
  assert.match(review, /120 kg × 3 \| 2026-11-10 \| 尚未 \|/);
  assert.equal(removeTarget(state.profile.liftTargets, exerciseId, lines(state))[exerciseId].length, 1);
  assert.deepEqual(removeTarget(put({ ...state, profile: { ...state.profile, liftTargets: {} } }, { weight: 1, value: 1 }, '2026-11-11').profile.liftTargets, exerciseId, lines(state)), {});
});

test('目標重量與備用課表需要新格式，內容不合就拒絕', () => {
  const { state, put, exerciseId } = charted(), next = put(state, { weight: 110, value: 3 }, '2026-11-03');
  assert.throws(() => roundTrip({ ...next, schemaVersion: core.SWAP_VERSION }));
  const target = next.profile.liftTargets[exerciseId][0];
  for (const patch of [{ weight: 0 }, { value: 1.5 }, { unit: 'x' }, { setAt: 'x' }, { weightBasis: 'bodyweight' }]) assert.equal(validTargets({ [exerciseId]: [{ ...target, ...patch }] }), false);
  assert.equal(validTargets({ [exerciseId]: [target, target] }), false);
  const plans = copyPlan(state, '出差', '2026-11-05');
  assert.throws(() => roundTrip({ ...plans, schemaVersion: core.SWAP_VERSION }));
  assert.ok(core.createState('2026-11-01').schemaVersion < core.SCHEMA_VERSION, '沒用到就不升格式');
});
