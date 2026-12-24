// 模擬使用測試（225）找到的問題，施工 226。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/core.mjs';
import { parseBackup } from '../src/storage.mjs';
import { copyPlan, removePlan, switchPlan } from '../src/plan-switch.mjs';
import { archiveOldSessions, verifyArchive } from '../src/retention.mjs';
import { historyCharts } from '../src/history.mjs';
import { removeTarget, reachedTargets, setTarget, targetLines, targetStatus, validTargets } from '../src/lift-targets.mjs';
import { hasScalableWeight } from '../src/plan-adjust.mjs';
import { planDifferences, planVersions } from '../src/plan-versions.mjs';
import { parsePlanReply, planReplyChanges } from '../src/plan-import.mjs';
import { similarExercises } from '../src/library.mjs';
import { writebackOptions } from '../src/session-card-settings.mjs';
import { restAfterRow } from '../src/training-groups.mjs';

function train(state, date, day, id, actual = {}) {
  const session = core.startSession(state, day, date, id);
  session.rows = session.rows.map(row => core.updateRow(row, { value: 5, weight: 50, rpe: 8, ...actual }, true, `${date}T10:00:00Z`));
  return core.saveSession(state, { ...session, ended: true });
}
const named = (state, name) => state.exercises.find(move => move.name === name);

test('N1：倒數後才改做或改回，重新算下一組會指到現在要做的動作', () => {
  let state = core.createState('2026-12-14');
  const session = core.startSession(state, 1, '2026-12-14', 's'), [first, second] = [...new Set(session.rows.map(row => row.itemId))];
  session.rows = session.rows.map(row => row.itemId === first ? core.updateRow(row, { value: 5, weight: 60 }, true, '2026-12-14T10:00:00Z') : row);
  const source = session.rows.findLast(row => row.itemId === first), before = restAfterRow(session, source).nextRowId;
  assert.equal(session.rows.find(row => row.id === before).itemId, second);
  const swapped = core.swapExercise(session, second, named(state, '腿彎舉'), state);
  const next = swapped.rows.find(row => row.id === restAfterRow(swapped, source).nextRowId);
  assert.equal(next.exercise.name, '腿彎舉');
  assert.equal(restAfterRow(core.revertSwap(swapped, next.itemId), source).nextRowId, before);
});

const bench = state => named(state, '槓鈴臥推').id;
const lines = state => targetLines(historyCharts(state.sessions, state.archive).find(chart => chart.exerciseId === bench(state)))[0];
const status = state => targetStatus(state.profile.liftTargets?.[bench(state)], lines(state));
const lift = (state, date, day, weight, value) => train(state, date, day, `s${date}`, { weight, value });

test('N2：做到目標的那場封存後，達成日期不變；同週更重的一場不會蓋掉它', () => {
  let state = core.createState('2025-10-06');
  state = lift(state, '2025-10-07', 2, 60, 12);
  state = lift(state, '2025-10-10', 4, 80, 3);
  state = lift(state, '2026-11-02', 2, 80, 3);
  state = lift(state, '2026-11-04', 4, 80, 3);
  state = { ...state, profile: { ...state.profile, liftTargets: { [bench(state)]: [{ weightBasis: 'barbell', unit: 'kg', weight: 60, value: 12, setAt: '2025-10-06' }] } }, schemaVersion: core.SCHEMA_VERSION };
  assert.equal(status(state).reached.date, '2025-10-07');
  const next = archiveOldSessions(state, '2026-11-20');
  verifyArchive(state, next, '2026-11-20');
  assert.ok(next.archive);
  assert.equal(status(next).reached.date, '2025-10-07');
  assert.deepEqual(reachedTargets(next, next.sessions.at(-1)), [], '之後的訓練不會再說一次達成');
  assert.deepEqual(parseBackup(JSON.stringify(next)).profile.liftTargets, next.profile.liftTargets);
  // 其他內容若一起變動，核對仍會擋下。
  assert.throws(() => verifyArchive(state, { ...next, profile: { ...next.profile, height: 1 } }, '2026-11-20'), /other data/);
  // 填下一個目標時，日期照舊留在歷史。
  const targets = setTarget(next.profile.liftTargets, bench(next), lines(next), { weight: 90, value: 3 }, '2026-11-20');
  assert.deepEqual(targets[bench(next)][0], { weightBasis: 'barbell', unit: 'kg', weight: 60, value: 12, setAt: '2025-10-06', doneAt: '2025-10-07' });
  assert.equal(validTargets(targets), true);
  assert.equal(validTargets({ x: [{ ...next.profile.liftTargets[bench(next)][0], reachedAt: '昨天' }] }), false);
});

test('N2：還在一年內的達成不先存日期，取消勾選仍會回到未達成', () => {
  let state = core.createState('2025-10-06');
  state = lift(state, '2025-10-07', 2, 50, 5);
  state = lift(state, '2026-11-02', 2, 60, 12);
  state = lift(state, '2026-11-04', 4, 50, 5);
  state = { ...state, profile: { ...state.profile, liftTargets: { [bench(state)]: [{ weightBasis: 'barbell', unit: 'kg', weight: 60, value: 12, setAt: '2026-11-01' }] } }, schemaVersion: core.SCHEMA_VERSION };
  const next = archiveOldSessions(state, '2026-11-20');
  assert.equal(next.sessions.length, 2);
  assert.equal(next.profile, state.profile);
  assert.equal(status({ ...next, sessions: next.sessions.slice(1) }).reached, null);
});

test('N9：已達成的目標可以單獨刪除，正在追的留著', () => {
  const state = lift(core.createState('2026-11-02'), '2026-11-03', 2, 60, 5), id = bench(state), base = { weightBasis: 'barbell', unit: 'kg' };
  const done = { ...base, weight: 55, value: 5, setAt: '2026-11-02', doneAt: '2026-11-03' }, active = { ...base, weight: 70, value: 5, setAt: '2026-11-04' };
  const targets = { [id]: [done, active] };
  assert.deepEqual(removeTarget(targets, id, lines(state), done), { [id]: [active] });
  assert.deepEqual(removeTarget(targets, id, lines(state)), { [id]: [done] });
  assert.deepEqual(removeTarget({ [id]: [done] }, id, lines(state), done), {});
});

test('N3：同一週用了兩份課表，次數分開算，週報標明每場是哪一份', () => {
  let state = core.createState('2026-12-01');
  state = train(train(state, '2026-12-14', 1, 'a'), '2026-12-15', 2, 'b');
  const single = core.exportWeekly(state, '2026-12-14', '2026-12-16');
  assert.match(single, /\n預計 4 次；實際 2／4 次。\n依序訓練：2026-12-14 訓練一、2026-12-15 訓練二。/);
  state = copyPlan(state, '出差', '2026-12-16');
  state = core.reviseProgram(state, core.currentProgram(state).days.slice(0, 2), '2026-12-16');
  state = train(state, '2026-12-17', 1, 'c');
  const now = core.weeklySummary(state, '2026-12-14', '2026-12-18');
  assert.deepEqual([now.actualCount, now.expectedCount, now.missingDays, now.otherPlans], [1, 2, [2], [{ planId: 'plan-1', count: 2 }]]);
  const text = core.exportWeekly(state, '2026-12-14', '2026-12-18');
  assert.match(text, /「出差」預計 2 次；實際 1／2 次。另外用其他課表練了：「平常」2 次。/);
  assert.match(text, /依序訓練：2026-12-14 「平常」訓練一、2026-12-15 「平常」訓練二、2026-12-17 「出差」訓練一。/);
  assert.match(text, /「出差」本週尚未做：訓練二。/);
  assert.match(text, /### 2026-12-15 「平常」訓練二\n/);
  assert.match(text, /### 「出差」訓練二：本週尚未做/);
  assert.match(text, /目前課表「出差」自 2026-12-16 起/);
  assert.doesNotMatch(text, /已從/, '別份課表的動作不算移除');
});

test('N3：別份課表少了動作才標移除；整份刪掉就不標', () => {
  let state = train(core.createState('2026-12-01'), '2026-12-14', 1, 'a');
  const days = structuredClone(core.currentProgram(state).days);
  days[0].items.pop();
  state = copyPlan(core.reviseProgram(state, days, '2026-12-15'), '出差', '2026-12-16');
  assert.equal(core.exportWeekly(state, '2026-12-14', '2026-12-18').match(/已從那份課表移除/g).length, 1);
  assert.doesNotMatch(core.exportWeekly(removePlan(state, 'plan-1', '2026-12-17'), '2026-12-14', '2026-12-18'), /已從/);
});

test('N8：訓練屬於另一份課表時說明原因，換回來就能修改', () => {
  let state = core.createState('2026-12-14');
  const session = core.startSession(state, 1, '2026-12-14', 's'), id = session.plannedItems[0].id;
  state = copyPlan(core.saveSession(state, session), '出差', '2026-12-14');
  const other = writebackOptions(state, session, id, false);
  assert.match(other.reason, /這場用的是「\{plan\}」課表/);
  assert.equal(other.target, undefined);
  assert.equal(writebackOptions(switchPlan(state, 'plan-1', '2026-12-14'), session, id, false).reason, '');
});

test('N4：課表沒有可以乘的重量時認得出來', () => {
  const state = core.createState('2026-12-14'), exerciseOf = id => state.exercises.find(move => move.id === id);
  const days = structuredClone(core.currentProgram(state).days);
  for (const set of days.flatMap(day => day.items).flatMap(item => item.sets)) set.weight = null;
  assert.equal(hasScalableWeight(days, { state, exerciseOf }), false);
  days[0].items[0].sets.findLast(set => !set.warmup).weight = 100;
  assert.equal(hasScalableWeight(days, { state, exerciseOf }), true);
});

test('N5：清單沒有同名動作時列出相近的，選好才能套用', () => {
  const state = core.createState('2026-12-14'), days = core.currentProgram(state).days;
  const exerciseOf = id => state.exercises.find(move => move.id === id);
  let number = 0;
  const changes = entries => planReplyChanges(entries, { days, state, exerciseOf, newId: () => `n${++number}` });
  const names = query => similarExercises(state.exercises, query).map(move => move.name);
  for (const name of ['啞鈴側平舉', '機械側平舉', '滑輪側平舉']) assert.ok(names('側平舉').includes(name), name);
  assert.ok(names('三頭下壓').includes('繩索下壓'));
  assert.ok(names('羅馬尼亞硬拉').includes('羅馬尼亞硬舉'));
  assert.ok(names('二頭彎舉').includes('啞鈴交替彎舉') && names('二頭彎舉').length <= 20);
  assert.deepEqual(names('游泳'), []);
  const entries = parsePlanReply('訓練二｜新增｜側平舉｜3×15｜15 lb');
  const [asked] = changes(entries);
  assert.equal(asked.status, 'error');
  assert.ok(asked.options.length > 1);
  const move = named(state, '啞鈴側平舉');
  const [chosen] = changes([{ ...entries[0], exerciseId: move.id }]);
  assert.deepEqual([chosen.status, chosen.move.id, chosen.after.sets.length, chosen.nearest], ['ready', move.id, 3, undefined]);
  const [none] = changes(parsePlanReply('訓練二｜新增｜游泳｜3×15'));
  assert.deepEqual([none.error, none.options], ['動作清單沒有這個動作', []]);
  const taken = days[1].items[0].exerciseId;
  const [twice] = changes([{ ...entries[0], name: exerciseOf(taken).name.slice(0, -1), exerciseId: taken }]);
  assert.equal(twice.error, '這天已經有這個動作');
});

test('N6：配不出來的重量照收並標出最接近的', () => {
  const state = core.createState('2026-12-14'), days = core.currentProgram(state).days;
  const change = line => planReplyChanges(parsePlanReply(line), { days, state, exerciseOf: id => state.exercises.find(move => move.id === id), newId: () => 'n' })[0];
  const squat = change('訓練一｜低背槓深蹲｜3×5｜81.3 kg');
  assert.equal(squat.status, 'ready');
  assert.equal(squat.after.sets.at(-1).weight, 81.3);
  assert.deepEqual(squat.nearest, { weight: '81.3 kg', nearest: '82.5 kg' });
  assert.equal(change('訓練一｜低背槓深蹲｜3×5｜100 kg').nearest, undefined);
  assert.deepEqual(change('訓練二｜新增｜啞鈴側平舉｜3×15｜33 lb').nearest, { weight: '33 lb', nearest: '35 lb' });
});

test('N7：同一天的幾版各自指到後來那一版，看得出改了什麼', () => {
  let state = core.createState('2026-10-01');
  for (const weight of [101.25, 102.5, 105]) {
    const days = structuredClone(core.currentProgram(state).days);
    for (const set of days[0].items[0].sets) set.weight = weight;
    state = core.reviseProgram(state, days, '2026-10-09');
  }
  const versions = planVersions(state, '2025-01-01');
  assert.equal(versions.length, 3);
  assert.deepEqual(versions.map(version => version.nextId), [state.currentProgramId, versions[0].id, versions[1].id]);
  const daysOf = id => core.clearedProgram(state.programs.find(program => program.id === id)).days;
  const weights = versions.map(({ id, nextId }) => planDifferences(daysOf(id), daysOf(nextId), () => null)
    .map(({ card, after }) => [card.sets.at(-1).weight, after.sets.at(-1).weight]));
  assert.deepEqual(weights.slice(0, 2), [[[102.5, 105]], [[101.25, 102.5]]]);
});
