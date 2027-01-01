import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, addExercise, createState, currentProgram, currentProgression, exportPlan, saveProgramDraft, saveSession, startSession, updateExercise, updateRow } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { TEMPLATES, addTemplatePlan, availableTemplates, createStartState, needsPlanChoice, startWithTemplate, templateSetCount } from '../src/plan-templates.mjs';
import { activePlanId, planList, planName } from '../src/plans.mjs';
import { copyPlan, removePlan, renamePlan, switchPlan } from '../src/plan-switch.mjs';

const date = '2026-12-31';
const lines = state => exportPlan(state).split('\n').filter(line => /^\d+\. /.test(line));
const roundTrip = state => assert.deepEqual(parseBackup(exportJSON(state)), state);
const names = state => planList(state).map(plan => plan.name);

test('新安裝預設是標準課表，只有一版且帶起始重量', () => {
  const state = createStartState(date), program = currentProgram(state);
  assert.deepEqual([state.programs.length, program.id, needsPlanChoice(state)], [1, 'program-1', true]);
  assert.deepEqual(program.days.map(day => day.items.length), [4, 4, 4, 5]);
  assert.match(lines(state)[0], /低背槓深蹲.*3 組 × 5 下 @ 40 kg；休息 3:00/);
  assert.match(lines(state)[9], /高腳杯深蹲.*3 組 × 8 下 @ 25 lb/);
  assert.match(lines(state)[16], /手提箱走路.*3 組 × 40 步 @ 20 lb/);
  roundTrip(state);
});

test('三種課表的卡片數、組數與留白', () => {
  assert.deepEqual(Object.keys(TEMPLATES).map(templateSetCount), [61, 57, 82]);
  const beginner = startWithTemplate(createStartState(date), 'beginner', date);
  assert.equal(lines(beginner).length, 24);
  assert.ok(lines(beginner).every(line => / @ \d+ (?:kg|lb)；/.test(line)));
  const advanced = startWithTemplate(createStartState(date), 'advanced', date);
  assert.equal(lines(advanced).length, 25);
  assert.ok(currentProgram(advanced).days.flatMap(day => day.items).flatMap(item => item.sets).every(set => set.weight === null && !Object.hasOwn(set, 'rackPosition')));
  const text = exportPlan(advanced);
  assert.equal(text.match(/\*\*三連組 A（組內 15 秒、輪間 90 秒）\*\*/g).length, 2);
  assert.match(text, /\*\*超級組 A（組內 0 秒、輪間 90 秒）\*\*/);
  assert.match(text, /\*\*超級組 B（組內 15 秒、輪間 90 秒）\*\*/);
  assert.match(text, /反向划船.*第 1 組 11 下，槓位未設定；第 2–4 組 10 下/);
  const ranges = currentProgram(advanced).days[1].items.map(item => item.progression.overrides.minReps);
  assert.deepEqual(ranges, [undefined, 5, 5, undefined, undefined, 12, undefined]);
  for (const state of [beginner, advanced]) roundTrip(state);
});

test('第一次選過後不再詢問；選標準不另外命名', () => {
  const fresh = createStartState(date);
  for (const key of Object.keys(TEMPLATES)) assert.equal(needsPlanChoice(startWithTemplate(fresh, key, date)), false);
  assert.deepEqual(names(startWithTemplate(fresh, 'standard', date)), ['']);
  assert.deepEqual(names(startWithTemplate(fresh, 'beginner', date)), ['新手']);
  // 舊版安裝後沒動過的資料也會問，改過課表就不問。
  const old = createState(date);
  assert.equal(needsPlanChoice(old), true);
  assert.equal(needsPlanChoice(saveProgramDraft(old, structuredClone(currentProgram(old).days), date)), false);
});

test('加入內建課表成另外一份，原本的課表與紀錄不變，同名時加編號', () => {
  let state = createStartState(date);
  const original = structuredClone(currentProgram(state).days);
  for (const key of ['standard', 'beginner', 'beginner']) { state = addTemplatePlan(state, key, date); roundTrip(state); }
  assert.deepEqual(names(state), ['', '標準 2', '新手', '新手 2']);
  assert.equal(state.programs.length, 4);
  assert.equal(activePlanId(state), 'plan-4');
  const back = switchPlan(state, 'plan-1', date);
  assert.deepEqual(currentProgram(back).days, original);
  roundTrip(back);
});

test('沒改名的課表：內建標準叫標準，使用者自己的叫自訂；內建清單只列還沒加入的', () => {
  const labels = state => planList(state).map(plan => planName(state, plan));
  const fresh = createStartState(date);
  assert.deepEqual([labels(fresh), availableTemplates(fresh)], [['標準'], ['beginner', 'advanced']]);
  let own = createState(date);
  assert.deepEqual([labels(own), availableTemplates(own)], [['自訂'], ['beginner', 'standard', 'advanced']]);
  own = addTemplatePlan(own, 'standard', date);
  assert.deepEqual([labels(own), availableTemplates(own)], [['自訂', '標準'], ['beginner', 'advanced']]);
  // 改過名就是使用者自己的，內建那份再列出來；刪掉也一樣。
  assert.deepEqual(labels(renamePlan(own, 'plan-1', '我的')), ['我的', '標準']);
  assert.deepEqual(availableTemplates(renamePlan(own, 'plan-2', '減脂期')), ['beginner', 'standard', 'advanced']);
  const removed = removePlan(own, 'plan-2', date);
  assert.deepEqual([labels(removed), activePlanId(removed), availableTemplates(removed).length], [['自訂'], 'plan-1', 3]);
  // 自己取名叫「進階」的課表不會擋掉內建進階。
  assert.ok(availableTemplates(copyPlan(own, '進階', date)).includes('advanced'));
  roundTrip(removed);
});

test('器材改成另一種單位時換算成配得出來的重量', () => {
  let state = createStartState(date);
  const move = name => state.exercises.find(entry => entry.name === name);
  state = updateExercise(state, move('腿推').id, { machineUnit: 'lb', machineStep: 10 });
  state = updateExercise(state, move('高腳杯深蹲').id, { equipmentZone: 'kg' });
  const next = addTemplatePlan(state, 'beginner', date);
  assert.match(lines(next)[0], /腿推.* @ \d+ lb/);
  assert.match(lines(next)[12], /高腳杯深蹲.* @ 4 kg/);
  roundTrip(next);
});

test('自訂同名動作不會取代內建動作；改過名的內建動作仍認得', () => {
  let state = createStartState(date);
  const press = state.exercises.find(entry => entry.name === '機械坐姿推胸');
  state = updateExercise(state, press.id, { name: '我的推胸機' });
  state = addExercise(state, { name: '自訂機器', weightBasis: 'machine' });
  const next = addTemplatePlan(state, 'beginner', date);
  assert.equal(currentProgram(next).days[1].items[0].exerciseId, press.id);
  roundTrip(next);
});

function train(key, weeks, fill = () => ({})) {
  let state = startWithTemplate(createStartState('2026-01-05'), key, '2026-01-05');
  const actions = new Map();
  for (let week = 0; week < weeks; week++) for (let day = 1; day <= 4; day++) {
    const today = addDays('2026-01-05', week * 7 + day - 1), session = startSession(state, day, today);
    session.rows = session.rows.map(row => updateRow(row, { value: row.target.value, rpe: 7, ...(row.target.weight == null ? fill(row) : {}) }, true));
    state = saveSession(state, { ...session, counted: true, ended: true });
    const days = structuredClone(currentProgram(state).days);
    for (const item of days[day - 1].items) {
      const { result } = currentProgression(state, day, item.id, today);
      actions.set(item.id, [...actions.get(item.id) ?? [], result?.action]);
      if (result?.choices?.[0]?.sets) item.sets = structuredClone(result.choices[0].sets);
    }
    state = saveProgramDraft(state, days, today);
  }
  roundTrip(state);
  return actions;
}

test('新手課表每次達標時，每張卡六週內都會建議加重', () => {
  const actions = [...train('beginner', 6).values()];
  assert.equal(actions.length, 24);
  assert.ok(actions.every(list => list.includes('increase')), JSON.stringify(actions));
});

test('進階課表第一次自填重量後，有重量的卡都接得上升降重', () => {
  const actions = train('advanced', 2, row => row.exercise.name === '反向划船' ? { rackPosition: 6 } : ({ barbell: { weight: 60 }, machine: { weight: 20 }, assisted: { weight: 30 }, dumbbell: { weight: 9.07, weightLb: 20 } })[row.exercise.weightBasis] ?? {});
  const stuck = [...actions].filter(([, list]) => !['increase', 'reps', 'matchActual', 'bodyweight'].includes(list[1])).map(([id]) => id);
  // 兩張壺鈴行走與一張農夫走路按步數記，沒有自動規則。
  assert.deepEqual(stuck, ['advanced-2-7', 'advanced-3-6', 'advanced-4-7']);
});
