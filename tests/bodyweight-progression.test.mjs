import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, currentProgram, currentProgression, deleteExercise, exportWeekly, formatRow, planEquipmentChoices, reviseProgram, startSession, updateExercise } from '../src/core.mjs';
import { applyCardPrescription, bodyweightOptions, resolveBodyweightChoice } from '../src/bodyweight.mjs';
import { planSuggestion } from '../src/progression-ui.mjs';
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
function apply(state, choice, input) {
  const { item } = preview(state);
  const days = structuredClone(currentProgram(state).days);
  const [card] = days[0].items;
  const move = state.exercises.find(exercise => exercise.id === card.exerciseId);
  applyCardPrescription(days[0].items, card, move, resolveBodyweightChoice(item, choice, input), 'warmup-item');
  return reviseProgram(state, days, '2026-12-02');
}
const defaults = ['雙槓撐體（胸）', '伏地挺身', '雙槓撐體（三頭）', '鑽石伏地挺身', '45 度背伸展',
  '臀腿抬升', '單腿臀推', '階梯提踵', '懸垂屈膝抬腿', '懸垂直腿抬腿'];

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
  assert.match(formatRow(after.sessions[1].rows.find(r => !r.warmup)), /外加 5.125 lb/);
  assert.match(exportWeekly(after, '2026-12-01', '2026-12-06'), /外加 5.125 lb/);
  assert.ok(historyCharts(after.sessions).find(c => c.exerciseId === work.exerciseId).series.some(s => s.unit === 'lb' && s.points[0].value === 5.125));
  const pure = recordBodyweightSets(bodyweightPlan('伏地挺身'), { bodyweight: 70 });
  const first = preview(pure);
  assert.equal(first.result.choices[0].base, 0);
  const weighted = apply(pure, first.result.choices[0], { load: 2.5, unit: 'kg' });
  assert.equal(startSession(weighted, 1, '2026-12-04').rows[0].actual.weight, 2.5);
  assert.match(exportWeekly(weighted, '2026-12-01', '2026-12-06'), /徒手 70 kg/);
});
