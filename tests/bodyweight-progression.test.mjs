import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, currentProgram, currentProgression, deleteExercise, exportWeekly, formatRow, planEquipmentChoices, reviseProgram, saveSession, startSession, updateExercise, updateRow } from '../src/core.mjs';
import { applyCardPrescription, assistanceTargets, bodyweightOptions, currentAssistanceChanges, resolveBodyweightChoice } from '../src/bodyweight.mjs';
import { planSuggestion } from '../src/progression-ui.mjs';
import { evaluateProgression } from '../src/progression.mjs';
import { historyCharts } from '../src/history.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { asFormat2Backup, bodyweightPlan, legacyState, recordBodyweightSets } from './fixtures.mjs';

const preview = state => currentProgression(state, 1, 'bw-slot', '2026-12-06');
const resultOf = (state, options) => preview(recordBodyweightSets(state, options)).result;
function configure(state, changes) {
  const days = structuredClone(currentProgram(state).days);
  Object.assign(days[0].items[0], changes);
  return reviseProgram(state, days, '2026-12-02');
}
function apply(state, choice, input, date = '2026-12-02') {
  const { item } = preview(state);
  const days = structuredClone(currentProgram(state).days);
  const card = days[0].items.find(entry => entry.id === item.id);
  const move = state.exercises.find(exercise => exercise.id === card.exerciseId);
  applyCardPrescription(days[0].items, card, move, resolveBodyweightChoice(item, choice, input), 'warmup-' + state.programs.length);
  return reviseProgram(state, days, date);
}
const defaults = ['雙槓撐體（胸）', '伏地挺身', '雙槓撐體（三頭）', '鑽石伏地挺身', '45 度背伸展',
  '臀腿抬升', '單腿臀推', '階梯提踵', '懸垂屈膝抬腿', '懸垂直腿抬腿'];

const miss = { reps: [8, 8, 7] };
test('P199 同單位只改本卡級距，選擇套用才會在達標後從 20 lb 建議到 10 lb', () => {
  const active = { unit: 'lb', step: 5 }, next = { unit: 'lb', step: 10 };
  const state = bodyweightPlan('雙槓撐體（胸）', { weight: 20, warmup: 30.125, target: 12,
    card: { weightBasis: 'assisted', assistanceMachine: active, availableAssistance: active } });
  const previous = currentProgram(state).days[0].items[0];
  const presetOnly = configure(state, { availableAssistance: next });
  const changes = currentAssistanceChanges(previous.sets, 'lb', next, []);
  assert.ok(!Object.hasOwn(changes, 'sets'));
  const applied = configure(presetOnly, changes);
  for (const [plan, expectedLoad] of [[presetOnly, 15], [applied, 10]]) {
    const card = currentProgram(plan).days[0].items[0];
    assert.deepEqual(card.sets, previous.sets);
    assert.deepEqual(currentProgram(plan).days[1], currentProgram(state).days[1]);
    assert.deepEqual(startSession(plan, 1, '2026-12-03').rows.map(r => r.target.weightLb), [30.125, 20, 20, 20]);
    assert.equal(resultOf(plan, { date: '2026-12-03' }).choices[0].load, expectedLoad);
  }
});

test('P199 換機台重填各種原輔助量，往返 kg、lb 保留分組、原始磅數、既有訓練與其他日', () => {
  const active = { unit: 'lb', step: 5 }, metric = { unit: 'kg', step: 2.5 };
  const initial = bodyweightPlan('雙槓撐體（胸）', { weight: 20, warmup: 30.125, target: 12,
    card: { weightBasis: 'assisted', assistanceMachine: active, availableAssistance: active } });
  const ended = recordBodyweightSets(initial);
  const ongoing = startSession(ended, 1, '2026-12-02');
  ongoing.rows[1] = updateRow(ongoing.rows[1], { value: 9, rpe: 8 }, true);
  const before = saveSession(ended, ongoing);
  const sets = currentProgram(before).days[0].items[0].sets;
  assert.deepEqual(assistanceTargets(sets, 'lb'), [30.125, 20]);
  for (const invalid of [[15], [null, 10], [15, -1], [15, NaN]]) {
    assert.throws(() => currentAssistanceChanges(sets, 'lb', metric, invalid));
  }
  const changed = configure(before, { ...currentAssistanceChanges(sets, 'lb', metric, [15, 10]), availableAssistance: metric });
  const after = currentProgram(changed).days[0].items[0];
  assert.deepEqual(after.sets.map(s => [s.id, s.warmup, s.value]), sets.map(s => [s.id, s.warmup, s.value]));
  assert.deepEqual(after.sets.map(s => [s.weight, s.weightLb, s.inputWeightBasis]), [15,10,10,10].map(n => [n, undefined, undefined]));
  const session = startSession(changed, 1, '2026-12-03');
  assert.deepEqual(session.rows.map(r => r.target.weight), [15, 10, 10, 10]);
  assert.deepEqual(session.plannedItems[0].progression.equipment, { kind: 'assisted', unit: 'kg', step: 2.5 });
  const back = configure(changed, { ...currentAssistanceChanges(after.sets, 'kg', active, [22.125, 10.125]), availableAssistance: active });
  const restored = parseBackup(exportJSON(back));
  assert.deepEqual(restored, back);
  assert.deepEqual(restored.sessions, before.sessions);
  assert.deepEqual(restored.sessions[0].rows.filter(r => !r.warmup).map(r => r.actual.weightLb), [20, 20, 20]);
  assert.equal(restored.sessions[1].ended, false);
  assert.deepEqual(currentProgram(restored).days[1], currentProgram(initial).days[1]);
  assert.deepEqual(startSession(restored, 1, '2026-12-04').rows.map(r => [r.target.weightLb, r.target.weightUnit, r.target.inputWeightBasis]),
    [22.125, 10.125, 10.125, 10.125].map(n => [n, 'lb', 'assisted']));
});

test('P199 換單位保留未填目標，明確填零可用，全空卡須輸入新值', () => {
  const machine = { unit: 'lb', step: 5 };
  const sets = [{ weight: null }, { weight: 0 }, { weight: 10 }];
  const update = loads => currentAssistanceChanges(sets, 'kg', machine, loads);
  assert.deepEqual(assistanceTargets(sets, 'kg'), [null, 0, 10]);
  assert.deepEqual(update([null, 0, 20]).sets.map(s => s.weightLb), [null, 0, 20]);
  assert.throws(() => update([null, null, 20]));
  assert.throws(() => currentAssistanceChanges([sets[0]], 'kg', machine, [null]));
  assert.equal(currentAssistanceChanges([sets[0]], 'kg', machine, [10]).sets[0].weightLb, 10);
  assert.throws(() => currentAssistanceChanges([], 'kg', machine, []));
});

function missTwice(state, data = {}) {
  const first = recordBodyweightSets(state, { ...miss, ...data, date: '2026-12-01' });
  assert.equal(preview(first).result.choices.length, 0);
  return recordBodyweightSets(first, { ...miss, ...data, date: '2026-12-02' });
}

test('P197 十二項依各卡確認的器材提示，雙槓無預設機台，個人體重及加負重開關獨立', () => {
  const names = [...defaults, '板凳撐體', '北歐腿彎舉'];
  for (const name of names) {
    const state = bodyweightPlan(name, { card: { loadPrompt: false } });
    const ready = missTwice(state, { bodyweight: 70, reps: [8, 8, 7, 8, 8, 8] });
    const previous = preview(ready).result.choices;
    assert.equal(previous.length, 1, name);
    assert.equal(previous[0].sets.length, 2, name);
    const configured = configure(ready, { availableAssistance: {} });
    const { item, result } = preview(configured);
    assert.deepEqual(result.choices.map(choice => choice.kind ?? 'sets'), ['machineAssistance', 'sets'], name);
    assert.deepEqual([result.choices[0].unit, result.choices[0].step, result.choices[1].sets.length], [null, null, 2], name);
    assert.equal(planSuggestion(item, result, result.choices).reduction, true, name);
    assert.equal(currentProgram(configured).days[1].items[0].availableAssistance, undefined);
    assert.deepEqual(configured.sessions, ready.sessions);
    const past = evaluateProgression(configured.sessions, configured.sessions.at(-1), 'bw-slot');
    assert.ok(past.choices.every(choice => choice.kind !== 'machineAssistance'), name);
    const success = resultOf(configured, { date: '2026-12-03' });
    assert.ok(success.choices.every(choice => choice.kind !== 'externalLoad'), name);
  }
  const unrelated = bodyweightPlan('反向划船');
  assert.throws(() => configure(unrelated, { availableAssistance: {} }));
  for (const machine of [false, [], { step: 5 }, { unit: 'g' }, { unit: 'kg', step: 0 }]) {
    assert.throws(() => configure(bodyweightPlan('雙槓撐體（胸）'), { availableAssistance: machine }));
  }
});

test('P197 掛重卸至零重新累計，沿用外加單位、優先採用機台單位，保留熱身和原始正式組', () => {
  const card = { weightBasis: 'weighted', externalUnit: 'lb', loadPrompt: false,
    progression: { role: 'accessory', overrides: { step: 5 } } };
  const initial = bodyweightPlan('雙槓撐體（胸）', { card, target: 9, weight: 5, warmup: 2.5 });
  const hanging = missTwice(configure(initial, { availableAssistance: {} }));
  assert.ok(preview(hanging).result.choices.every(choice => !choice.kind));
  const sets = currentProgram(hanging).days[0].items[0].sets.map(s => s.warmup ? s : { ...s, weight: 0, weightLb: 0 });
  const zero = configure(hanging, { sets });
  const once = recordBodyweightSets(zero, { ...miss, date: '2026-12-03' });
  const other = recordBodyweightSets(once, { ...miss, day: 2, date: '2026-12-03' });
  const light = recordBodyweightSets(other, { ...miss, light: true, date: '2026-12-04' });
  assert.deepEqual([preview(light).result.failures, preview(light).result.choices.length], [1, 0]);
  const ready = recordBodyweightSets(light, { ...miss, date: '2026-12-05' });
  const firstMachine = preview(ready).result.choices[0];
  assert.deepEqual([firstMachine.kind, firstMachine.unit, firstMachine.step], ['machineAssistance', 'lb', null]);
  const days = structuredClone(currentProgram(ready).days);
  days[0].items[0].availableAssistance = { unit: 'kg', step: 2.5 };
  const known = reviseProgram(ready, days, '2026-12-05');
  const { item, result } = preview(known);
  const choice = result.choices[0];
  assert.deepEqual([choice.unit, choice.step], ['kg', 2.5]);
  for (const input of [{}, { load: 0, unit: 'kg' }, { load: 10, unit: '' }]) {
    assert.throws(() => resolveBodyweightChoice(item, choice, input));
  }
  const next = apply(known, choice, { load: 10.125, unit: 'lb', step: 5 }, '2026-12-05');
  const [warm, work] = currentProgram(next).days[0].items;
  assert.equal(next.schemaVersion, 15);
  assert.deepEqual([warm.weightBasis, warm.sets[0], warm.availableAssistance], ['weighted', sets[0], undefined]);
  assert.deepEqual(work.availableAssistance, { unit: 'lb', step: 5 });
  assert.deepEqual(work.assistanceMachine, work.availableAssistance);
  assert.equal(work.loadPrompt, false);
  assert.deepEqual(work.sets.map(s => [s.id, s.value, s.weightLb, s.inputWeightBasis]),
    sets.filter(s => !s.warmup).map(s => [s.id, 9, 10.125, 'assisted']));
  assert.deepEqual(currentProgram(next).days[1], currentProgram(initial).days[1]);
  const trained = recordBodyweightSets(next, { date: '2026-12-06' });
  assert.deepEqual(trained.sessions.slice(0, ready.sessions.length), ready.sessions);
  assert.deepEqual(parseBackup(exportJSON(trained)), trained);
  const week = exportWeekly(trained, '2026-12-01', '2026-12-06');
  assert.match(week, /額外負重 5 lb/);
  assert.match(week, /輔助 10\.125 lb/);
});

test('P197 純徒手卡沿用本卡最後實際外加單位，已取消的器材與其他日各自保存', () => {
  const initial = bodyweightPlan('雙槓撐體（三頭）', {
    card: { weightBasis: 'weighted', externalUnit: 'lb', availableAssistance: {} }, weight: 5,
  });
  const first = recordBodyweightSets(initial);
  const days = structuredClone(currentProgram(first).days);
  const card = days[0].items[0];
  delete card.weightBasis;
  delete card.externalUnit;
  card.sets = card.sets.map(({ id, value, warmup, rpe }) => ({ id, value, warmup, rpe, weight: null }));
  const other = days[1].items[0];
  other.externalUnit = 'kg';
  other.sets = other.sets.map(({ id, value, warmup, rpe }) => ({ id, value, warmup, rpe, weight: 5 }));
  let state = reviseProgram(first, days, '2026-12-02');
  state = recordBodyweightSets(state, { day: 2, date: '2026-12-02' });
  state = recordBodyweightSets(state, { ...miss, date: '2026-12-03' });
  state = recordBodyweightSets(state, { ...miss, date: '2026-12-04' });
  const choice = preview(state).result.choices[0];
  assert.deepEqual([choice.kind, choice.unit, choice.step], ['machineAssistance', 'lb', null]);
  const next = apply(state, choice, { load: 10, unit: 'lb', step: 5 }, '2026-12-04');
  const currentDays = structuredClone(currentProgram(next).days);
  delete currentDays[0].items[0].availableAssistance;
  const without = reviseProgram(next, currentDays, '2026-12-05');
  const trained = recordBodyweightSets(without, { date: '2026-12-06' });
  assert.deepEqual(parseBackup(exportJSON(trained)), trained);
  assert.deepEqual(currentProgram(trained).days[0].items[0].assistanceMachine, { unit: 'lb', step: 5 });
  assert.equal(trained.sessions.at(-1).rows[0].actual.weightLb, 10);
  assert.deepEqual(currentProgram(trained).days[1], currentProgram(state).days[1]);
});

test('P197 跳過輕量日，要求完整左右側、明確外加零及該卡設定的退階次數', () => {
  const state = bodyweightPlan('單腿臀推', { card: { availableAssistance: {}, weightBasis: 'weighted', externalUnit: 'kg',
    progression: { role: 'accessory', overrides: { failCount: 3 } } }, weight: 0 });
  const missRight = { reps: [8, 8, 8, 8, 8, 7] };
  for (const middle of [{ unchecked: 1 }, { loads: [0, 0, null, 0, 0, 0] }, { loads: [0, 0, 5, 0, 0, 0] }]) {
    let progress = recordBodyweightSets(state, missRight);
    progress = recordBodyweightSets(progress, { ...missRight, ...middle, date: '2026-12-02' });
    progress = recordBodyweightSets(progress, { ...missRight, date: '2026-12-03' });
    assert.ok(preview(progress).result.choices.every(choice => choice.kind !== 'machineAssistance'));
  }
  let ready = missTwice(state, missRight);
  assert.ok(preview(ready).result.choices.every(choice => choice.kind !== 'machineAssistance'));
  ready = recordBodyweightSets(ready, { light: true, date: '2026-12-03' });
  ready = recordBodyweightSets(ready, { ...missRight, date: '2026-12-04' });
  assert.deepEqual([preview(ready).result.failures, preview(ready).result.choices[0].kind], [3, 'machineAssistance']);
});

test('P195 徒手升回實體上一孔，保留次數、熱身與其他日，缺孔可預覽補填', () => {
  for (const [order, higher] of [[[10, 8, 6, 4], 8], [[2, 4, 6, 8], 4], [undefined, null]]) {
    const card = order ? { rackOrder: order } : {};
    const initial = bodyweightPlan('反向划船', { card, target: 10, warmup: 1 });
    const state = missTwice(initial, { holes: [6, 6, 6], bodyweight: 70 });
    const { item, result } = preview(state);
    const [choice, fewer] = result.choices;
    assert.deepEqual([choice.kind, choice.hole, choice.nextHole, fewer.sets.length], ['raiseRack', 6, higher, 3]);
    assert.equal(planSuggestion(item, result, result.choices).reduction, true);
    assert.match(planSuggestion(item, result, result.choices).title, /升高一孔/);
    if (higher == null) {
      for (const hole of [undefined, 6, -1, 2.5]) assert.throws(() => resolveBodyweightChoice(item, choice, { hole }));
    }
    const next = apply(state, choice, { hole: 9 });
    const [updated] = currentProgram(next).days[0].items;
    assert.ok(updated.sets.filter(set => !set.warmup).every(set => set.rackPosition === (higher ?? 9) && set.value === 10 && set.weight === null));
    assert.deepEqual(updated.sets[0], currentProgram(initial).days[0].items[0].sets[0]);
    assert.deepEqual(currentProgram(next).days[1], currentProgram(initial).days[1]);
    assert.deepEqual(parseBackup(exportJSON(next)), next);
  }
});

test('P195 外加 0 可升孔，掛重、混孔、最高孔及資料不足只沿用既有選項', () => {
  const rack = { rackOrder: [10, 8, 6, 4] };
  const weighted = { ...rack, weightBasis: 'weighted', externalUnit: 'lb', progression: { role: 'accessory', overrides: { step: 5 } } };
  const fixture = weight => bodyweightPlan('反向划船', { card: weighted, weight });
  const sameHole = { holes: [6, 6, 6] };
  const zero = fixture(0);
  assert.equal(preview(missTwice(zero, sameHole)).result.choices[0].kind, 'raiseRack');
  for (const [initial, data] of [[fixture(5), sameHole], [zero, { holes: [10, 10, 10] }],
    [zero, { holes: [6, 8, 6] }], [zero, {}], [zero, { ...sameHole, loads: [0, null, 0] }]]) {
    const { result } = preview(missTwice(initial, data));
    assert.equal(result.choices.length, 1);
    assert.equal(result.choices[0].sets.length, 2);
    if (data.holes?.every(h => h === 10)) assert.match(result.reason, /最高可用孔位/);
    if (!data.holes || data.holes[1] === 8) assert.match(result.reason, /同一孔位/);
  }
  const unclear = recordBodyweightSets(zero, { ...miss, ...sameHole, unchecked: 1 });
  const clear = recordBodyweightSets(unclear, { ...miss, ...sameHole, date: '2026-12-02' });
  assert.ok(preview(clear).result.choices.every(choice => choice.kind !== 'raiseRack'));
});

test('P196 負重、外加零與機台輔助分段累計，保留原磅數、熱身、備份與週報', () => {
  const card = { weightBasis: 'weighted', externalUnit: 'lb', loadPrompt: false,
    progression: { role: 'accessory', overrides: { step: 5 } } };
  const initial = bodyweightPlan('反手引體向上', { card, weight: 5, warmup: 2.5, target: 9 });
  const hanging = missTwice(initial);
  const { result } = preview(hanging);
  assert.deepEqual(result.choices.map(c => c.kind ?? 'sets'), ['unload', 'sets']);
  const zero = apply(hanging, result.choices[0]);
  assert.equal(zero.schemaVersion, 13);
  assert.ok(currentProgram(zero).days[0].items[0].sets.filter(s => !s.warmup).every(s => s.weightLb === 0 && s.value === 9));
  assert.equal(preview(zero).result, null);
  let state = recordBodyweightSets(zero, { ...miss, date: '2026-12-03' });
  assert.deepEqual([preview(state).result.failures, preview(state).result.choices.length], [1, 0]);
  state = recordBodyweightSets(state, { ...miss, date: '2026-12-03', day: 2 });
  assert.equal(preview(state).result.failures, 1);
  state = recordBodyweightSets(state, { ...miss, date: '2026-12-04', light: true });
  state = recordBodyweightSets(state, { ...miss, date: '2026-12-05' });
  const { item, result: assisted } = preview(state);
  const [choice] = assisted.choices;
  assert.deepEqual([choice.kind, choice.unit, choice.step], ['machineAssistance', 'lb', null]);
  for (const input of [{ load: 0, unit: 'lb' }, { load: 10, unit: 'g' }, { load: 10, unit: 'lb', step: -5 }])
    assert.throws(() => resolveBodyweightChoice(item, choice, input));
  const next = apply(state, choice, { load: 10.125, unit: 'kg', step: 2.5 }, '2026-12-05');
  const [warm, work] = currentProgram(next).days[0].items;
  assert.equal(next.schemaVersion, 14);
  assert.deepEqual([warm.weightBasis, warm.externalUnit, warm.sets[0].weightLb], ['weighted', 'lb', 2.5]);
  assert.deepEqual([work.weightBasis, work.externalUnit, work.loadPrompt, work.assistanceMachine],
    ['assisted', undefined, false, { unit: 'kg', step: 2.5 }]);
  assert.ok(work.sets.every(s => s.weight === 10.125 && s.value === 9 && !s.inputWeightBasis));
  assert.deepEqual(currentProgram(next).days[1], currentProgram(initial).days[1]);
  const trained = recordBodyweightSets(next, { date: '2026-12-06' });
  assert.deepEqual(parseBackup(exportJSON(trained)), trained);
  assert.deepEqual(trained.sessions.slice(0, state.sessions.length), state.sessions);
  assert.equal(trained.sessions.at(-1).plannedItems.at(-1).progression.equipment.step, 2.5);
  const week = exportWeekly(trained, '2026-12-01', '2026-12-06');
  assert.match(week, /額外負重 5 lb/);
  assert.match(week, /輔助 10\.125 kg/);
  const series = historyCharts(trained.sessions).find(chart => chart.exerciseId === work.exerciseId).series;
  assert.ok(series.some(line => line.weightBasis === 'weighted' && line.unit === 'lb'));
  assert.ok(series.some(line => line.weightBasis === 'assisted' && line.unit === 'kg'));
});

test('P196 徒手引體可直接累計，原機台使用原單位級距，其他動作維持原規則', () => {
  const pure = bodyweightPlan('反手引體向上');
  const ready = missTwice(pure, { bodyweight: 70 });
  const [choice] = preview(ready).result.choices;
  assert.equal(choice.kind, 'machineAssistance');
  const next = apply(ready, choice, { unit: 'lb', load: 10.125, step: 5 });
  const trained = recordBodyweightSets(next, { date: '2026-12-03' });
  assert.deepEqual(parseBackup(exportJSON(trained)), trained);
  assert.match(formatRow(trained.sessions.at(-1).rows[0]), /輔助 10\.125 lb/);
  const machine = bodyweightPlan('引體向上', { exercise: { machineUnit: 'lb', machineStep: 5 }, weight: 0 });
  const native = preview(missTwice(machine)).result.choices;
  assert.deepEqual(native.map(c => c.kind ?? c.load ?? 'sets'), [5, 'sets']);
  const history = recordBodyweightSets(machine, { loads: [0, 0, 0] });
  const hanging = apply(history, preview(history).result.choices[0], { load: 5, unit: 'lb' });
  const zeros = configure(hanging, { sets: currentProgram(hanging).days[0].items[0].sets.map(s => ({ ...s, weight: 0, weightLb: 0 })) });
  const again = recordBodyweightSets(recordBodyweightSets(zeros, { ...miss, date: '2026-12-03' }), { ...miss, date: '2026-12-04' });
  const known = preview(again).result.choices[0];
  assert.deepEqual([known.kind, known.unit, known.step], ['machineAssistance', 'lb', 5]);
  for (const name of ['伏地挺身', '雙槓撐體（胸）']) {
    assert.ok(preview(missTwice(bodyweightPlan(name))).result.choices.every(c => !c.kind));
  }
});

test('P194 十張預設卡、單側、輕量日、未達上限與缺 RPE', () => {
  for (const name of defaults) {
    const state = bodyweightPlan(name);
    const { result, item } = preview(recordBodyweightSets(state, { bodyweight: 70 }));
    assert.deepEqual(result.choices.map(c => [c.kind, c.base, c.unit]), [['externalLoad', 0, null]], name);
    assert.equal(planSuggestion(item, result, result.choices).reduction, false);
    const early = resultOf(state, { bodyweight: 70, reps: [12, 12, 11, 11, 11, 11] });
    assert.equal(early.action, 'reps', name);
    assert.equal(early.bodyweightNotice, undefined, name);
    assert.ok(early.choices.every(c => c.sets.every(s => s.weight == null)));
  }
  const single = bodyweightPlan('單腿臀推');
  const { item, result } = preview(recordBodyweightSets(single, { reps: [12, 11, 12, 11, 12, 11] }));
  assert.equal(result.action, 'reps');
  assert.equal(result.bodyweightNotice, undefined);
  assert.equal(result.choices.length, 1);
  const [choice] = result.choices;
  assert.equal(choice.kind, undefined);
  assert.deepEqual(choice.sets, item.sets.map(set => ({ ...set, value: 12 })));
  assert.equal(planSuggestion(item, result, result.choices).title, '建議各組目標 12／12／12 下');
  const push = bodyweightPlan('伏地挺身');
  assert.equal(resultOf(push, { light: true }), null);
  assert.equal(resultOf(push, { rpes: [8, 9.5, 8] }).action, 'hold');
  assert.equal(resultOf(push, { rpes: [8, null, 8] }).action, 'insufficient');
  assert.equal(currentProgression(recordBodyweightSets(push), 2, 'other-day', '2026-12-06').result, null);
});

test('板凳與北歐逐卡選用；P194 關閉、備份還原及重開', () => {
  for (const name of ['板凳撐體', '北歐腿彎舉']) {
    let state = recordBodyweightSets(bodyweightPlan(name));
    assert.equal(state.schemaVersion, 12);
    assert.equal(preview(state).result.action, 'hold');
    state = configure(state, { loadPrompt: true });
    assert.equal(state.schemaVersion, 13);
    assert.equal(preview(state).result.action, 'bodyweight');
    const muted = parseBackup(exportJSON(configure(state, { loadPrompt: false })));
    assert.equal(preview(muted).result.choices.length, 0);
    assert.equal(currentProgram(muted).days[1].items[0].loadPrompt, undefined);
    assert.equal(preview(configure(muted, { loadPrompt: true })).result.action, 'bodyweight');
  }
  const move = createState('2026-12-01').exercises.find(e => e.name === '伏地挺身');
  assert.equal(bodyweightOptions({ ...move, id: move.id + '-b', name: '新名字' }).load, true);
  const custom = { ...move, id: 'custom-111' };
  assert.equal(bodyweightOptions(custom).load, false);
  assert.equal(planEquipmentChoices(custom).weighted, undefined);
  assert.ok(planEquipmentChoices(custom, { loadPrompt: true }).weighted);
  assert.equal(bodyweightOptions({ ...move, mode: 'time' }).eligible, false);
});

test('P191／192 零輔助、留白、部分輔助、舊負數與連續次數', () => {
  const pull = bodyweightPlan('引體向上', { exercise: { machineUnit: 'lb', machineStep: 5 }, weight: 5, target: 9 });
  assert.match(resultOf(pull, { loads: [0, 0, 0], reps: [8, 8, 8] }).bodyweightNotice, /0 lb/);
  const same = resultOf(bodyweightPlan('引體向上', {weight:0, target:9}), { loads:[0,0,0], reps:[8,8,8] });
  assert.equal(same.choices.length, 0);
  assert.match(planSuggestion(null, same, []).title, /外加 0 kg/);
  const lastStep = resultOf(pull);
  assert.equal(lastStep.choices[0].load, 0);
  assert.match(lastStep.reason, /下次可試徒手/);
  const allZero = { loads: [0, 0, 0] };
  assert.equal(resultOf(pull, allZero).choices[0].unit, 'lb');
  for (const loads of [[null, 0, 0], [0, 5, 0]]) {
    const result = resultOf(pull, { loads });
    assert.deepEqual([result.failures, result.successes, result.choices.length], [0, 0, 0]);
  }
  assert.equal(resultOf(pull, { loads: [0, 5, 0], reps: [12, 7, 12] }).failures, 1);
  assert.equal(resultOf(pull, { loads: [0, 10, 0] }).failures, 1);
  assert.equal(resultOf(pull, { ...allZero, unchecked: 1 }).failures, 1);
  const twice = configure(pull, { progression: { role: 'accessory', overrides: { successCount: 2 } } });
  const first = recordBodyweightSets(twice, allZero);
  assert.equal(preview(first).result.choices.length, 0);
  assert.equal(resultOf(first, { ...allZero, date: '2026-12-03' }).action, 'bodyweight');
  const signed = bodyweightPlan('引體向上', { exercise: { weightBasis: 'added' }, weight: -2.5 });
  assert.equal(resultOf(signed, allZero).choices[0].unit, 'kg');
  const repeat = configure(signed, { progression: { role: 'accessory', overrides: { successCount: 2 } } });
  for (const loads of [[null, null, null], [0, null, 0]]) {
    const missing = recordBodyweightSets(repeat, { loads });
    const result = preview(missing).result;
    assert.deepEqual([result.action, result.successes, result.failures, result.choices.length], ['insufficient', 0, 0, 0]);
    const once = recordBodyweightSets(missing, { ...allZero, date: '2026-12-03' });
    assert.equal(preview(once).result.successes, 1);
    assert.equal(preview(once).result.choices.length, 0);
    assert.equal(resultOf(once, { ...allZero, date: '2026-12-04' }).action, 'bodyweight');
  }
  for (const [base, weights] of [[bodyweightPlan('引體向上'), [10, 5, 2.5]], [signed, [-10, -5, -2.5]]]) {
    const sets = currentProgram(base).days[0].items[0].sets.map((set, i) => ({ ...set, weight: weights[i] }));
    const varied = configure(base, { sets });
    assert.equal(resultOf(varied, allZero).action, 'bodyweight');
    assert.match(resultOf(varied, { ...allZero, reps: [9, 10, 11] }).bodyweightNotice, /外加 0 kg/);
    assert.equal(resultOf(varied, { ...allZero, reps: [12, 12, 7] }).failures, 1);
    assert.equal(resultOf(varied, { ...allZero, rpes: [8, null, 8] }).choices.length, 0);
  }
});

test('舊備份佔用庫存 ID，改名後的庫存卡沿用預設，原卡仍須單卡開啟', () => {
  const backup = asFormat2Backup(legacyState('2026-11-30'));
  const key = 'library-chest-10';
  const ref = backup.exercises.find(e => e.id === 'exercise-4');
  backup.exercises.push({ ...ref, id: key, name: '自訂一' }, { ...ref, id: key + '-b', name: '自訂二' });
  const migrated = parseBackup(JSON.stringify(backup));
  const official = key + '-c';
  assert.equal(migrated.exercises.find(e => e.id === official).name, '伏地挺身');
  const renamed = parseBackup(exportJSON(updateExercise(migrated, official, { name: '我的伏地挺身' })));
  function checkDefaults(state, id, enabled) {
    const move = state.exercises.find(e => e.id === id);
    const card = { id: 'collision-card', exerciseId: id, progression: { role: 'accessory' }, sets: [] };
    const revised = reviseProgram(state, [{ day: 1, items: [card] }], '2026-12-01');
    assert.equal(Boolean(startSession(revised, 1, '2026-12-02').plannedItems[0].bodyweightPolicy), enabled);
    assert.equal(Boolean(planEquipmentChoices(move, {}, state.exercises).weighted), enabled);
    assert.equal(bodyweightOptions(move, { loadPrompt: true }, state.exercises).load, true);
  }
  checkDefaults(renamed, key, false);
  checkDefaults(renamed, key + '-b', false);
  checkDefaults(renamed, official, true);
  const removed = parseBackup(exportJSON(deleteExercise(renamed, official)));
  checkDefaults(removed, key, false);
  checkDefaults(removed, key + '-b', false);
});

test('反向划船全組同孔、跳號、反向編號、最低孔、缺孔和原掛重', () => {
  const name = '反向划船';
  const rack = bodyweightPlan(name, { card: { rackOrder: [10, 8, 6, 4] } });
  const state = recordBodyweightSets(rack, { holes: [8, 8, 8] });
  const { result, item } = preview(state);
  const [lower, load] = result.choices;
  assert.deepEqual([lower.nextHole, load.hole], [6, 8]);
  assert.match(planSuggestion(item, result, result.choices).title, /降一孔或加負重/);
  assert.match(result.reason, /第 8 孔，3 × 12/);
  assert.deepEqual(resolveBodyweightChoice(item, lower).sets.map(s => [s.rackPosition, s.value]), [[6, 8], [6, 8], [6, 8]]);
  assert.deepEqual(resolveBodyweightChoice(item, load, { load: 5, unit: 'lb' }).sets.map(s => s.rackPosition), [8, 8, 8]);
  assert.equal(preview(apply(state, lower)).result, null);
  assert.deepEqual(resultOf(rack, { holes: [4, 4, 4] }).choices.map(c => c.kind), ['externalLoad']);
  assert.match(resultOf(rack, { holes: [8, 6, 8] }).reason, /補記/);
  assert.match(resultOf(rack).reason, /補記/);
  const reversed = bodyweightPlan(name, { card: { rackOrder: [2, 4, 8] } });
  assert.equal(resultOf(reversed, { holes: [4, 4, 4] }).choices[0].nextHole, 8);
  const unknown = preview(recordBodyweightSets(bodyweightPlan(name), { holes: [8, 8, 8] }));
  assert.match(planSuggestion(unknown.item, unknown.result, unknown.result.choices).title, /同孔加負重/);
  assert.throws(() => resolveBodyweightChoice(unknown.item, unknown.result.choices[0], { hole: 8 }));
  assert.equal(resolveBodyweightChoice(unknown.item, unknown.result.choices[0], { hole: 5 }).sets[0].rackPosition, 5);
  const loaded = bodyweightPlan(name, { exercise: { weightBasis: 'added' }, card: { rackOrder: [8, 4] } });
  const withWeight = preview(recordBodyweightSets(loaded, { holes: [8, 8, 8], loads: [5, 5, 5] }));
  assert.ok(resolveBodyweightChoice(withWeight.item, withWeight.result.choices[0]).sets.every(s => s.weight === 5 && s.rackPosition === 4));
});

test('P193 熱身留在輔助模式，另一天沿用原課表，磅數原值與徒手體重各自保存', () => {
  const pull = bodyweightPlan('引體向上', { exercise: { machineUnit: 'lb', machineStep: 5 }, weight: 5, warmup: 15 });
  const state = recordBodyweightSets(pull, { loads: [0, 0, 0] });
  const { item, result } = preview(state);
  const [choice] = result.choices;
  for (const input of [{ load: 0, unit: 'lb' }, { load: 5, unit: 'kg' }])
    assert.throws(() => resolveBodyweightChoice(item, choice, input));
  const next = apply(state, choice, { load: 5.125, unit: 'lb' });
  const [warm, work] = currentProgram(next).days[0].items;
  assert.deepEqual(warm.sets, item.sets.filter(s => s.warmup));
  assert.equal(warm.progression, undefined);
  assert.deepEqual([work.weightBasis, work.externalUnit], ['weighted', 'lb']);
  assert.ok(work.sets.every(s => s.value === 8 && s.weight === 2.32 && s.weightLb === 5.125 && s.inputWeightBasis === 'weighted'));
  assert.deepEqual(currentProgram(next).days[1], currentProgram(state).days[1]);
  const after = recordBodyweightSets(next, { date: '2026-12-03' });
  assert.deepEqual(parseBackup(exportJSON(after)), after);
  assert.deepEqual(after.sessions[0], state.sessions[0]);
  assert.match(formatRow(after.sessions[1].rows.find(r => !r.warmup)), /額外負重 5.125 lb/);
  assert.match(exportWeekly(after, '2026-12-01', '2026-12-06'), /額外負重 5.125 lb/);
  assert.ok(historyCharts(after.sessions).find(c => c.exerciseId === work.exerciseId).series.some(s => s.unit === 'lb' && s.points[0].value === 5.125));
  const pure = recordBodyweightSets(bodyweightPlan('伏地挺身'), { bodyweight: 70 });
  const first = preview(pure);
  assert.equal(first.result.choices[0].base, 0);
  const weighted = apply(pure, first.result.choices[0], { load: 2.5, unit: 'kg' });
  assert.equal(startSession(weighted, 1, '2026-12-04').rows[0].actual.weight, 2.5);
  assert.match(exportWeekly(weighted, '2026-12-01', '2026-12-06'), /徒手 70 kg/);
});
