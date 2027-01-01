import test from 'node:test';
import assert from 'node:assert/strict';
import {
  progressionDefaults, effectiveProgression, makeProgressionSnapshot, validateProgressionDefaults,
  validateItemProgression, validateProgressionSnapshot, evaluateProgression, sameProgressionPlan, stepFields,
} from '../src/progression.mjs';
import { dumbbellWeightFields } from '../src/plates.mjs';
import { planSuggestion } from '../src/progression-ui.mjs';

const profile = { barWeight: 20, plates: [1.25, 2.5, 5, 10, 20].map(weight => ({ weight, pairs: 4 })) };
function attempt(id, options = {}) {
  const { role = 'main', kind = 'barbell', unit = 'kg', loads = [60, 60, 60], actual = loads, reps = [4, 4, 4],
    done = reps, rpes = [8, 8, 8], overrides = {}, ended = true, day = 1, date = '2026-12-05',
    unilateral = false, equipment = profile, machineStep, marker = 'period1' } = options;
  const exercise = { id: 'lift', name: '測試', unilateral, mode: 'reps', weightBasis: kind };
  if (unit === 'lb' && kind === 'dumbbell') Object.assign(exercise, { equipmentZone: 'lb', recordedDumbbellUnit: 'lb' });
  if (unit === 'lb' && ['machine','assisted'].includes(kind)) exercise.machineUnit = 'lb';
  if (machineStep != null) exercise.machineStep = machineStep;
  const config = { role, overrides };
  const progression = makeProgressionSnapshot(progressionDefaults(), config, exercise, equipment);
  function loadFields(value) {
    const fields = dumbbellWeightFields(value, unit);
    if (unit === 'lb' && value != null && ['machine','assisted'].includes(kind)) Object.assign(fields, { weightUnit:unit, inputWeightBasis:kind });
    return fields;
  }
  const sets = reps.map((value, i) => ({ id: 'set-' + i, value, warmup: false, rpe: null, ...loadFields(loads[i]) }));
  const item = { id: 'slot', exercise, sets, progression, progressionSince: marker };
  const rows = sets.flatMap((set, i) => (unilateral ? ['left','right'] : [null]).map((side, j) => ({
    itemId: 'slot', setId: set.id, exercise, target: { ...set },
    actual: { value: Array.isArray(done[i]) ? done[i][j] : done[i], rpe: rpes[i], ...loadFields(actual[i]) },
    side, confirmed: true, added: false, warmup: false, plannedWarmup: false,
  })));
  return { id, date, day, ended, counted: true, plannedItems: [item], rows };
}
function evaluation(history, current = history.at(-1)) { return evaluateProgression(history, current, 'slot'); }

test('低 RPE 按器材逐階選重，5% 與 10% 包含邊界，三階以上沿用同一基準', () => {
  function optionsAt(weight, overrides = {}, rpe = 6, extra = {}) {
    const entry = attempt('card', { loads:[weight], reps:[4], rpes:[rpe], overrides, ...extra });
    return evaluation([entry]).choices;
  }
  const preferred = optionsAt(100);
  assert.deepEqual(preferred.map(c => [c.load,c.steps,c.percent]), [[105,2,5],[102.5,1,2.5]]);
  assert.deepEqual(optionsAt(60).map(c => c.load), [62.5,65]);
  assert.deepEqual(optionsAt(50).map(c => c.percent), [5,10]);
  assert.deepEqual(optionsAt(40).map(c => c.load), [42.5]);
  assert.deepEqual(optionsAt(100,{maxSteps:5,preferredIncreasePct:7.5}).map(c => c.load), [107.5,102.5,105,110]);
  assert.deepEqual(optionsAt(100,{},6.5).map(c => c.load), [102.5]);
  assert.deepEqual(optionsAt(100,{maxSteps:1}).map(c => c.load), [102.5]);
  assert.deepEqual(optionsAt(60,{increment:10},7).map(c => [c.load,Boolean(c.manual)]), [[65,false]]);
  const single = optionsAt(25,{maxSteps:4},6,{reps:[6],kind:'dumbbell',unit:'lb',equipment:{...profile,equipmentZones:{lb:[25,30,35,40]}}});
  assert.deepEqual(single.map(c => [c.load,c.manual,c.percent,c.sets[0].weightLb]), [[30,true,20,30]]);
  const irregular = optionsAt(50,{maxSteps:4},6,{kind:'dumbbell',unit:'lb',equipment:{...profile,equipmentZones:{lb:[50,51,54,57]}}});
  assert.deepEqual(irregular.map(c => [c.load,c.percent]), [[54,8]]);
  assert.deepEqual(optionsAt(60,{},6,{kind:'machine',machineStep:1.25}).map(c => c.load), [63,61.5]);
  assert.deepEqual(optionsAt(60,{},6,{kind:'assisted'}).map(c => c.load), [57.5]);
  assert.deepEqual(optionsAt(60,{},6,{rpes:[null]}), []);
});

test('輔助先逐組加次數、達頂才選重量；只有超幅首格時預選一格並回到下限', () => {
  const opts = {role:'accessory',kind:'dumbbell',unit:'lb',loads:[25,25,25],rpes:[8,8.5,9],reps:[12,12,11]};
  const below = evaluation([attempt('db',{...opts,done:[12,12,11]})]);
  assert.equal(below.action,'reps');
  assert.deepEqual(below.choices[0].sets.map(s=>[s.value,s.weightLb]),[[12,25],[12,25],[12,25]]);
  const top = evaluation([attempt('db',{...opts,done:[12,12,12]})]);
  assert.deepEqual(top.choices.map(c=>[Boolean(c.manual),c.percent,c.load,c.sets[0].value]), [[false,20,30,8]]);
  assert.match(top.choices[0].label, /30 lb.*8.*20%/);
  const custom = attempt('db',{...opts,loads:[100,100,100],rpes:[6,6,6],done:[12,12,12],
    overrides:{maxSteps:3},equipment:{...profile,equipmentZones:{lb:[100,102,105,107.5]}}});
  assert.deepEqual(evaluation([custom]).choices.map(c=>[c.load,c.steps,c.sets[0].value]),[[105,2,8],[102,1,8],[107.5,3,8]]);
});

test('同重實做高於處方時只採認實績，保留熱身；2 組同一較重重量也採認，缺 RPE 或未達次數跳過', () => {
  const options = {actual:[65,65,65],rpes:[6,6,6]};
  const entry = attempt('heavy',options);
  const item = entry.plannedItems[0];
  item.sets.unshift({id:'warm',warmup:true,value:10,weight:20,rpe:null});
  const result = evaluation([entry]);
  assert.equal(result.action,'matchActual');
  assert.deepEqual(result.choices.map(c=>c.sets.map(s=>s.weight)),[[20,67.5,67.5,67.5],[20,70,70,70],[20,65,65,65]]);
  assert.deepEqual(item.sets.map(s=>s.weight),[20,60,60,60]);
  const mixed = evaluation([attempt('mixed',{...options,actual:[65,65,60]})]);
  assert.deepEqual([mixed.action, mixed.choices.at(-1).load],['matchActual',65]);
  assert.equal(evaluation([attempt('once',{...options,actual:[60,60,65]})]).action,'insufficient');
  assert.equal(evaluation([attempt('missing',{...options,rpes:[6,6,null]})]).action,'insufficient');
  assert.equal(evaluation([attempt('miss',{...options,done:[4,4,3]})]).action,'incomplete');
  const assist = evaluation([attempt('pull',{...options,kind:'assisted',actual:[50,50,50]})]);
  assert.deepEqual([assist.action,assist.choices.map(c => c.load)],['matchActual',[47.5,50]]);
});

test('課表卡依實際可套用的處方顯示磅數、輔助方向、逐組次數或減組', () => {
  function suggestion(options, count = 1) {
    const history = Array.from({length: count}, (_, i) => attempt(String(i), options));
    const result = evaluation(history);
    return planSuggestion(history.at(-1).plannedItems[0], result, result.choices);
  }
  assert.equal(suggestion({rpes:[8,8,8.5]}), null); // Only one of two required successes.
  assert.equal(suggestion({ ended:false }), null);
  assert.equal(suggestion({ rpes:[9,9,9] }), null);
  assert.equal(suggestion({ rpes:[7,null,7] }), null);
  assert.equal(suggestion({ role:'accessory', unilateral:true, reps:[8], done:[[8,10]], loads:[60], rpes:[7] }).title, '增加反覆');
  assert.equal(suggestion({ kind:'dumbbell', unit:'lb', loads:[100], reps:[6], rpes:[7] }).title, '維持目前處方');
  assert.equal(suggestion({ kind:'dumbbell', unit:'lb', loads:[5], reps:[5], done:[4], rpes:[9] }, 2).title, '5 lb，每組 4 下');
  assert.equal(suggestion({ kind:'machine', unit:'lb', machineStep:5, loads:[12.25], reps:[6], rpes:[7] }).title, '下一個重量 17.5 lb');
  assert.equal(suggestion({ role:'accessory', reps:[8,9,10], done:[8,9,10] }).title, '增加反覆');
  assert.equal(suggestion({ kind:'assisted', loads:[20], reps:[5], rpes:[7] }).title, '減少輔助量至 17.5 kg');
  assert.equal(suggestion({ kind:'added', loads:[-20], reps:[5], done:[4], rpes:[9] }, 2).title, '增加輔助量至 22.5 kg');
  assert.equal(suggestion({ kind:'assisted', done:[3,4,4] }, 2).title, '增加輔助量或減一組');
  assert.equal(suggestion({ kind:'dumbbell', unit:'lb', loads:[5,5,5], done:[3,4,4] }, 2).title, '從 3 組減為 2 組');
  assert.equal(suggestion({ loads:[60], reps:[4], done:[3], rpes:[9] }, 2).title, '降重至 55 kg');
  assert.equal(suggestion({ loads:[100], reps:[4], done:[3], rpes:[9] }, 2).title, '降重（3 個可用重量）');
  assert.deepEqual(suggestion({ done:[3,4,4] }, 2), { title:'降重或減一組', reduction:true });
});

test('規則欄位可覆寫，還原繼承及儲存快照的值不互相污染', () => {
  const defaults = progressionDefaults();
  validateProgressionDefaults(defaults);
  for (const changes of [{ successCount: 0 }, { deloadMin: 11 }, { holdRpe: 8 }, { step: Infinity }, { name: 2 },
    {maxSteps:0}, {maxSteps:2.5}, {maxSteps:41}, {multiStepRpe:8.5}, {multiStepRpe:6.1},
    {preferredIncreasePct:-1}, {maxIncreasePct:4}, {maxIncreasePct:Infinity}]) {
    assert.throws(() => validateItemProgression({ role: 'main', overrides: changes }, defaults));
  }
  assert.throws(() => validateItemProgression({ role: 'accessory', overrides: { maxReps: 7 } }));
  assert.throws(() => validateItemProgression({ role: 'accessory', overrides: { topRpe: 8.25 } }));
  assert.equal(effectiveProgression(defaults, null), null);
  const item = attempt('1', { kind: 'machine', machineStep: 10, overrides: { step: 5 } }).plannedItems[0];
  assert.equal(item.progression.equipment.step, 5);
  assert.deepEqual(item.progression.overridden, ['step']);
  validateProgressionSnapshot(item.progression);
  assert.throws(() => validateProgressionSnapshot({ ...item.progression, equipment: { kind: 'machine', unit: 'lb', step: 0 } }));
  assert.equal(defaults.main.step, 2.5);
});

test('主項逐組最高 RPE 的各邊界、即時與連續門檻，失敗標記獨立', () => {
  for (const [highest, result] of [[6.5,'increase'], [7,'increase'], [7.5,'increase'], [8,'increase'], [8.5,'hold'], [9,'hold'], [9.5,'hold'], [10,'hold']]) {
    const entry = attempt('1', { rpes: [6, highest, 6.5] });
    entry.rows[0].failed = true;
    const r = evaluation([entry]);
    assert.equal(r.action, result);
    assert.equal(r.maxRpe, highest);
    assert.equal(r.failures, 0);
    assert.equal(r.choices[0]?.sets[0].weight, highest <= 8 ? 62.5 : undefined);
  }
  const rpes = [8, 8, 8.5];
  const h = [attempt('prior', { date: '2026-11-29', rpes }), attempt('first', { rpes }), attempt('later', { ended: false })];
  assert.equal(evaluation(h, h[1]).successes, 2);
  assert.equal(evaluation(h, h[1]).action, 'increase');
  assert.equal(evaluation(h).action, 'ongoing');
  const repaired = structuredClone(h);
  repaired[0].rows[1].actual.rpe = 9;
  assert.equal(evaluation(repaired, repaired[1]).action, 'hold');
});

test('同日依首次保存順序，課表日、有效版本、組次及已更換的負荷分隔連續次數', () => {
  const a = attempt('a'), b = attempt('b');
  assert.equal(evaluation([a,b], a).successes, 1);
  assert.equal(evaluation([a,b]).successes, 2);
  for (const prior of [attempt('q',{ day: 2 }), attempt('q',{ reps: [3,3,3] }), attempt('q',{ marker:'other' }),
    attempt('q',{ loads:[62.5,62.5,62.5] }), attempt('q',{ overrides:{ successCount:3 } })]) {
    assert.equal(evaluation([prior,b]).successes, 1);
  }
  const previous = attempt('legacy');
  delete previous.plannedItems[0].progression;
  assert.equal(evaluation([a,previous,b]).successes, 1);
  assert.equal(evaluation([previous]).action, 'disabled');
  assert.equal(evaluation([a,attempt('open',{ ended:false }),b]).successes, 3);
  assert.equal(evaluation([a,attempt('day2',{ day:2 }),b]).successes, 2);
});

test('P181 A：同課表日下一場才讓未結束場次計入，實績截至該場，不改原始紀錄', () => {
  const first = attempt('first', { ended: false });
  first.rows[0].confirmed = false;
  const otherDay = attempt('other', { day: 2 });
  const draft = attempt('draft', { ended: false });
  draft.counted = false;
  assert.equal(evaluation([first, otherDay, draft], first).action, 'ongoing');

  const second = attempt('second', { ended: false });
  second.rows[1].confirmed = false;
  const history = [first, otherDay, second];
  const original = structuredClone(history);
  assert.equal(evaluation(history, first).action, 'incomplete');
  assert.equal(evaluation(history, first).failures, 1);
  assert.equal(evaluation(history, second).action, 'ongoing');
  assert.deepEqual(history, original);

  const third = attempt('third', { date: '2026-12-07' });
  // 補登時來源陣列不必按日期排列。同日期依首次保存順序，不讓第三場成績進入第二場。
  const backfilled = [third, ...history];
  assert.equal(evaluation(backfilled, second).action, 'deload');
  assert.equal(evaluation(backfilled, second).failures, 2);
  assert.equal(evaluation(backfilled, third).successes, 1);
  assert.equal(evaluation(backfilled, third).failures, 0);
});

test('正式組優先、單側缺一側計一次，不因加做或缺 RPE 抵銷；全場零確認免計', () => {
  const a = attempt('a', { unilateral:true, loads:[100,100,100], rpes:[null,7,7] });
  a.rows[1].confirmed = false;
  a.rows.push({ ...a.rows[0], added:true, confirmed:true }, { ...a.rows[0], plannedWarmup:true, warmup:true });
  const b = structuredClone(a); b.id = 'b'; b.rows[2].confirmed = false;
  const r = evaluation([a,b]);
  assert.equal(r.expectedRows, 6);
  assert.equal(r.failures, 2);
  assert.equal(r.action, 'deload');
  assert.deepEqual(r.choices.slice(0,-1).map(c => c.sets[0].weight), [90,92.5,95]);
  assert.equal(r.choices.at(-1).sets.length, 2);
  const empty = attempt('empty'); empty.counted = false; empty.rows.forEach(row => { row.confirmed = false; });
  assert.equal(evaluation([empty]).failures, 0);
  assert.equal(evaluation([a,empty,b]).failures, 2);
  // 已計次的舊場次在補改時可能清空主要數值；只有仍有實績的場次能進入新規則。
  const cleared = attempt('cleared');
  cleared.rows.forEach(row => { row.actual.value = null; });
  assert.equal(evaluation([cleared]).failures, 0);
  assert.equal(evaluation([a,cleared,b]).failures, 2);
  cleared.rows[1].actual.value = 4;
  assert.equal(evaluation([cleared]).failures, 1);
  const confirmedZero = attempt('zero',{ done:[0,4,4] });
  assert.equal(evaluation([confirmedZero]).failures, 1);
});

test('缺 RPE 或負荷時不加重；空白處方只採完全確認且同重實績', () => {
  assert.equal(evaluation([attempt('noRpe',{ rpes:[6,null,6] })]).action, 'insufficient');
  assert.equal(evaluation([attempt('highAndMissing',{ rpes:[9.5,null,6] })]).action, 'hold');
  const actual = attempt('actual',{ loads:[null,null,null],actual:[60,60,60],rpes:[7,7,7] });
  assert.equal(evaluation([actual]).baseSource, 'actual');
  assert.equal(evaluation([actual]).choices[0].sets[0].weight, 62.5);
  actual.rows[1].actual.weight = 62.5;
  assert.equal(evaluation([actual]).action, 'insufficient');
  const mixed = attempt('mixed',{ loads:[60,65,60],rpes:[7,7,7] });
  assert.equal(evaluation([mixed]).action, 'insufficient');
});

test('P179 P180：依 RPE 各組都做得到就統一次數，否則各加一下；上下限、RPE、短少與停止進階分開', () => {
  const options = { role:'accessory',reps:[8,8,8],done:[12,11,10] };
  const first = attempt('a', options);
  assert.deepEqual(evaluation([first]).choices[0].sets.map(s => s.value), [12,12,12]);
  assert.deepEqual(evaluation([attempt('hard', { ...options, rpes:[8,8,9] })]).choices[0].sets.map(s => s.value), [12,12,11]);
  const split = attempt('split', { ...options, unilateral: true, done: [[8, 10], [12, 11], [9, 9]] });
  split.rows.reverse();
  assert.deepEqual(evaluation([split]).choices[0].sets.map(s => s.value), [9,12,10]);
  const next = attempt('b', { ...options, reps:[12,12,11], done:[12,11,11] });
  assert.equal(evaluation([first,next]).failures, 0);
  assert.deepEqual(evaluation([first,next]).choices[0].sets.map(s => s.value), [12,12,12]);
  const unmet = attempt('c', { ...options, done:[7,11,12] });
  assert.equal(evaluation([unmet]).failures, 1);
  const top = attempt('d', { ...options, done:[12,12,12] });
  assert.deepEqual(evaluation([top]).choices[0].sets.map(s => [s.weight,s.value]), [[62.5,8],[62.5,8],[62.5,8]]);
  top.rows[1].actual.rpe=9;
  assert.equal(evaluation([top]).action, 'increase');
  top.rows[1].actual.rpe=9.5;
  assert.equal(evaluation([top]).action, 'hold');
  const blank = attempt('blank', { ...options, loads:[null,null,null],actual:[60,60,60] });
  assert.equal(evaluation([blank]).choices[0].sets[1].weight, 60);
});

test('磅制機械和啞鈴使用原值，正值與負值輔助循正確方向，徒手不動體重', () => {
  const machine = attempt('m', { kind:'machine',unit:'lb',machineStep:5,loads:[12.25,12.25,12.25],reps:[6,6,6],rpes:[7,7,7] });
  let r = evaluation([machine]);
  assert.equal(r.choices[0].sets[0].weightLb,17.5);
  assert.equal(r.choices[0].sets[0].weight,7.94);
  assert.equal(r.choices[0].sets[0].weightUnit,'lb');
  assert.equal(r.choices[0].sets[0].inputWeightBasis,'machine');
  delete machine.rows[0].actual.weightUnit;
  delete machine.rows[0].actual.inputWeightBasis;
  assert.equal(evaluation([machine]).action, 'insufficient');
  machine.rows[0].actual.weight = 4;
  assert.equal(evaluation([machine]).action, 'incomplete');
  const db = attempt('db', {kind:'dumbbell',unit:'lb', loads:[25,25,25],rpes:[7,7,7],
    reps:[6,6,6],equipment:{...profile,equipmentZones:{lb:[25,30]}}});
  assert.equal(evaluation([db]).choices[0].sets[0].weightLb,30);
  for (const [kind, weight, up, down] of [['assisted',20,17.5,22.5],['added',-20,-17.5,-22.5]]) {
    const a = attempt('a', { kind, loads:[weight,weight,weight],rpes:[7,7,7] });
    assert.equal(evaluation([a]).choices[0].sets[0].weight,up);
    a.rows[0].confirmed=false;
    const b = structuredClone(a); b.id='b';
    assert.equal(evaluation([a,b]).choices[0].sets[0].weight,down);
  }
  const body = attempt('bw', {kind:'bodyweight',role:'accessory',reps:[8,8,8],done:[8,9,9],loads:[null,null,null],actual:[80,80,80]});
  r=evaluation([body]);
  assert.deepEqual(r.choices[0].sets.map(s=>[s.weight,s.value]),[[null,10],[null,10],[null,10]]);
});

test('已選槓片庫存缺少預設幅度時找下一個真的可配總重', () => {
  const e = attempt('e', {loads:[60,60,60],reps:[6,6,6],rpes:[7,7,7],equipment:{barWeight:20, plates:[{weight:10,pairs:4}]}});
  assert.equal(evaluation([e]).choices[0].sets[0].weight,80);
  assert.ok(evaluation([e]).choices[0].manual);
  assert.match(evaluation([e]).reason, /33.33%.*10%/);
  const max = attempt('max', {loads:[100,100,100],reps:[6,6,6],rpes:[7,7,7],equipment:{barWeight:20, plates:[{weight:10,pairs:4}]}});
  assert.equal(evaluation([max]).choices.length,0);
  const pre = structuredClone(e.plannedItems[0]);
  assert.equal(sameProgressionPlan(pre,e.plannedItems[0]),true);
  pre.sets[0].weight = 80;
  assert.equal(sameProgressionPlan(pre,e.plannedItems[0]),false);
});

test('P233、P235 器械與外加重量用原單位進半格，加反覆及採認實績保留原值', () => {
  for (const [kind, unit, base, target] of [['machine','kg',52.3,55], ['machine','lb',58.8,61.5], ['weighted','kg',52.3,55]]) {
    const options = { kind, unit, machineStep:2.5, loads:[null], actual:[base], reps:[6], rpes:[7] };
    const entry = attempt('up', options);
    const result = evaluation([entry]);
    const chosen = result.choices[0];
    assert.equal(chosen.load, target);
    assert.equal(unit === 'lb' ? chosen.sets[0].weightLb : chosen.sets[0].weight, target);
    assert.equal(planSuggestion(entry.plannedItems[0], result, result.choices).title, `加重至 ${target} ${unit}`);
    const again = attempt('again', { ...options, loads:[target], actual:[target] });
    assert.equal(evaluation([again]).choices[0].load, target + 2.5);
  }
  const reps = attempt('reps', {kind:'machine', role:'accessory', loads:[52.3], reps:[10], rpes:[7]});
  assert.equal(evaluation([reps]).choices[0].sets[0].weight,52.3);
  const performed = attempt('performed', {kind:'machine', loads:[50], actual:[52.3], reps:[6], rpes:[7]});
  assert.equal(evaluation([performed]).action,'matchActual');
  assert.deepEqual(evaluation([performed]).choices.map(c => c.load),[55,52.3]);
});

test('P234 槓片 106.3 往上補到 107.5，微型片沒有半格時只列同重反覆', () => {
  const build = plates => attempt('bar', {equipment:{barWeight:105,plates}, overrides:{increment:1.3},
    loads:Array(5).fill(105), reps:Array(5).fill(3), rpes:Array(5).fill(7)});
  const full = evaluation([build([{weight:0.65,pairs:1},{weight:1.25,pairs:1}])]);
  assert.deepEqual(full.choices.filter(c => c.load != null).map(c => c.load),[107.5]);
  const below = { weight:0.5, pairs:1 }; // 106 is available below the 106.3 target.
  const gap = evaluation([build([below,{weight:1.25,pairs:1}])]);
  assert.deepEqual(gap.choices.filter(c => c.load != null).map(c => c.load),[107.5]);
  assert.ok(evaluation([build([below])]).choices.every(c => c.repScheme));
  const micro = build([{weight:0.1,pairs:1}]);
  micro.plannedItems[0].progression.rule.increment = 0.2;
  const result = evaluation([micro]);
  assert.ok(result.choices.length && result.choices.every(c => c.repScheme));
  assert.ok(result.choices.every(c => c.sets.every(s => s.weight === 105)));
});

test('P234 補到可配半格後才判超幅，主項與單卡上限須手選，輔助全域上限可預選', () => {
  for (const [role, overrides, manual] of [['main',{},true],['accessory',{},false],['accessory',{maxIncreasePct:10},true]]) {
    const entry = attempt('over',{role,kind:'dumbbell',unit:'lb',loads:[100],reps:[12],rpes:[7],
      equipment:{...profile,equipmentZones:{lb:[100,109.9,110.5]}},overrides:{increment:9.9,...overrides}});
    const choice = evaluation([entry]).choices.find(c => c.load != null);
    assert.deepEqual([choice.load,choice.percent,choice.oversized,!!choice.manual],[110.5,10.5,true,manual]);
  }
});

test('P235 降重 93.3 取 93、庫存向下補、輔助 17.3 依方向取 17 或 17.5', () => {
  const reduced = options => evaluation(['a','b'].map(id => attempt(id,{reps:[5],done:[4],rpes:[9],...options})));
  const machine = reduced({kind:'machine',loads:[98.3],machineStep:5});
  assert.deepEqual(machine.choices.map(c => c.load),[93]);
  for (const [kind,equipment] of [['barbell',{barWeight:90,plates:[{weight:1.65,pairs:1},{weight:1.25,pairs:1}]}],
    ['dumbbell',{...profile,equipmentZones:{lb:[92.5,93.3,100]}}]]) {
    const result = reduced({kind,unit:kind==='barbell'?'kg':'lb',loads:[100],equipment});
    assert.deepEqual(result.choices.map(c => c.load),kind === 'barbell' ? [90,92.5] : [92.5]);
  }
  for (const [kind,sign] of [['assisted',1],['added',-1]]) {
    const success = attempt('assist',{kind,loads:[sign*19.8],reps:[5],rpes:[7]});
    assert.equal(evaluation([success]).choices[0].load,sign*17);
    assert.equal(reduced({kind,loads:[sign*14.8]}).choices[0].load,sign*17.5);
  }
});

test('深蹲 105 kg、最高 RPE 7.5，普通加重以設定的目標選槓片', () => {
  const plates = [{ weight: 20, pairs: 3 }, { weight: 2.5, pairs: 2 }, { weight: 1, pairs: 1 }, { weight: 0.1, pairs: 1 }];
  function squat(overrides = {}, stock = plates) {
    return attempt('squat', {
      loads: Array(5).fill(105), reps: Array(5).fill(3), rpes: [7, 7, 7, 7.5, 7.5],
      equipment: { barWeight: 20, plates: stock }, overrides,
    });
  }
  const result = evaluation([squat()]);
  assert.equal(result.choices[0].load, 110);
  assert.deepEqual(result.choices[0].sets.map(set => [set.weight, set.value]), Array(5).fill([110, 3]));
  assert.equal(evaluation([squat({}, [...plates, { weight: 1.25, pairs: 1 }])]).choices[0].load, 107.5);
  assert.equal(evaluation([squat({ increment: 0.2 })]).choices[0].load, 107);
  assert.equal(evaluation([squat({ increment: 4.4 })]).choices[0].load, 110);
  assert.equal(evaluation([squat({ increment: 3.6 })]).choices[0].load, 110);
  const over = evaluation([squat({ increment: 4.4, preferredIncreasePct: 4, maxIncreasePct: 4.5 })]).choices.find(c => c.manual);
  assert.equal(over.load, 110);

  const archived = squat();
  const snapshot = archived.plannedItems[0].progression;
  snapshot.version = 1;
  for (const field of stepFields) delete snapshot.rule[field];
  validateProgressionSnapshot(snapshot);
  assert.equal(evaluation([archived]).choices[0].load, 105.2);
});

test('深蹲優先可配的 5 kg，低於半幅只顯示原因，單卡幅度、增幅上限與 RPE 仍生效', () => {
  function namedSquat(options = {}) {
    const session = attempt('squat', { loads: Array(5).fill(105), reps: Array(5).fill(3), rpes: Array(5).fill(7.5), ...options });
    Object.assign(session.plannedItems[0].exercise, { id: 'exercise-1', name: '低背槓深蹲' });
    return session;
  }
  const progression = evaluation([namedSquat()]);
  assert.equal(progression.choices[0].load, 110);
  assert.equal(progression.choices[0].percent, 4.76);
  assert.deepEqual(progression.choices.filter(choice => choice.repScheme).map(choice => choice.sets.map(set => set.value)), [[4,4,4,3], [4,4,4,4]]);
  assert.equal(evaluation([namedSquat({ overrides: { increment: 2.5 } })]).choices[0].load, 107.5);
  assert.equal(evaluation([namedSquat({ overrides: { preferredIncreasePct: 2 } })]).choices[0].load, 107.5);
  assert.deepEqual(evaluation([namedSquat({ rpes: Array(5).fill(9) })]).choices, []);
  assert.deepEqual(evaluation([namedSquat({ done: [3,3,3,3,2] })]).choices, []);
  const tinyStock = { barWeight: 20, plates: [{weight: 20, pairs: 2}, {weight: 2.5, pairs: 1}, {weight: 0.1, pairs: 1}] };
  const tiny = evaluation([namedSquat({ equipment: tinyStock })]);
  assert.ok(tiny.choices[0].repScheme);
  assert.ok(tiny.choices.every(choice => choice.load !== 105.2));
  assert.match(tiny.reason, /0.2 kg.*1.25 kg/);
  const requestedFive = evaluation([namedSquat({ equipment: tinyStock, overrides: { increment: 5 } })]);
  assert.ok(requestedFive.choices[0].repScheme);
  assert.ok(requestedFive.choices.every(choice => choice.load !== 105.2));
  const requestedMicro = evaluation([namedSquat({ equipment: tinyStock, overrides: { increment: 0.2 } })]);
  assert.ok(requestedMicro.choices.length && requestedMicro.choices.every(choice => choice.repScheme));
  const oneSet = evaluation([namedSquat({ equipment: tinyStock, loads: [105], reps: [3], rpes: [7.5] })]);
  assert.equal(oneSet.choices[0].repScheme, true);
  assert.deepEqual(oneSet.choices[0].sets.map(set => [set.weight, set.value]), [[105,4]]);
});

test('同重重排保留熱身、可採同重實績；組合與遞減組、額外實作量及缺 RPE 不重排', () => {
  const entry = attempt('squat', { loads: Array(5).fill(null), actual: Array(5).fill(105),
    reps: Array(5).fill(2), done: Array(5).fill(3), rpes: [7,7,7,7.5,7.5] });
  const item = entry.plannedItems[0];
  const warmup = { id: 'warm', warmup: true, weight: 40, value: 8, rpe: null };
  item.sets.unshift(warmup);
  const reps = evaluation([entry]).choices.filter(choice => choice.repScheme);
  assert.deepEqual(reps.map(choice => choice.sets[0]), [warmup, warmup]);
  assert.deepEqual(reps[0].sets.slice(1).map(set => set.weight), Array(4).fill(105));
  assert.deepEqual(reps[0].sets.slice(1).map(set => set.value), [4,4,4,3]);
  for (const patch of [{group: 'one'}, {sets: item.sets.map(s => ({...s, dropCount: 1}))}]) {
    const activeItem = { ...item, ...patch };
    const result = evaluateProgression([entry], entry, item.id, undefined, undefined, undefined, undefined, activeItem);
    assert.ok(!result.choices.some(choice => choice.repScheme));
  }
  entry.rows.push({ ...entry.rows[0], added: true });
  assert.ok(!evaluation([entry]).choices.some(choice => choice.repScheme));
  entry.rows.pop();
  entry.rows[0].actual.rpe = null;
  assert.deepEqual(evaluation([entry]).choices, []);
});

test('機械級距從實際可用基準計算，非整倍數與小數比例均保留原始負荷', () => {
  const options = { kind: 'machine', unit: 'lb', machineStep: 2.5, loads: [32.25, 32.25, 32.25], rpes: [7,7,7] };
  const a = attempt('a', options);
  const next = evaluation([a]).choices[0].sets[0];
  assert.equal(next.weightLb, 35);
  assert.equal(next.weight, 15.88);
  a.rows[0].confirmed = false;
  const b = structuredClone(a); b.id = 'b';
  const reductions = evaluation([a,b]).choices;
  assert.deepEqual(reductions.slice(0,-1).map(c => c.sets[0].weightLb), [29.5]);
  const small = attempt('v', { kind:'weighted', loads:[1.25,1.25,1.25], rpes:[7,7,7], overrides:{ increment:0.1,step:0.1 } });
  assert.equal(evaluation([small]).choices.find(choice => choice.manual).load, 1.5);
  small.rows[0].confirmed = false;
  const two = structuredClone(small); two.id = 'two';
  assert.deepEqual(evaluation([small,two]).choices.map(c => [c.load, !!c.manual]), [[undefined, false], [1, true]]);
});

test('舊磅制器材缺級距不能用全域值調整重量，手填同值及個別覆寫仍有效', () => {
  for (const kind of ['machine', 'assisted']) {
    const options = { kind, unit: 'lb', rpes: [7, 7, 7] };
    const legacy = attempt('legacy', options);
    const result = evaluation([legacy]);
    assert.match(result.reason, /級距未設定/);
    assert.deepEqual(result.choices, []);
    const expected = kind === 'machine' ? 62.5 : 57.5;
    for (const setting of [{ machineStep: 2.5 }, { overrides: { step: 2.5 } }]) {
      const explicit = attempt('configured', { ...options, ...setting });
      assert.equal(evaluation([legacy, explicit]).successes, 1);
      assert.equal(evaluation([explicit]).choices[0].sets[0].weightLb, expected);
      assert.equal(sameProgressionPlan(legacy.plannedItems[0], explicit.plannedItems[0]), false);
    }
    legacy.rows[0].confirmed = false;
    const second = structuredClone(legacy);
    second.id = 'second';
    const reduction = evaluation([legacy, second]);
    assert.deepEqual(reduction.choices.map(choice => choice.label), ['減為 2 個正式組']);
  }
});

test('小重量槓片支援小數上下界，庫存能配出半公斤亦能找到第一個可用級距', () => {
  const equipment = {barWeight:0.5, plates:[{weight:0.125,pairs:2}, {weight:0.25,pairs:4}]};
  const a = attempt('1', { equipment, loads:[0.75,0.75,0.75], reps:[6,6,6],rpes:[7,7,7], overrides:{increment:0.01} });
  assert.equal(evaluation([a]).choices[0].sets[0].weight, 1);
  const b = attempt('2', { equipment:{barWeight:0.1,plates:[{weight:0.05,pairs:8}]}, loads:[0.3,0.3,0.3], reps:[6,6,6],rpes:[7,7,7],overrides:{increment:0.1} });
  assert.equal(evaluation([b]).choices[0].sets[0].weight,0.5);
});

test('左右側缺 RPE 時列實績筆數；一側已知超標或未完成會先阻止加重', () => {
  const a = attempt('a', {unilateral:true, rpes:[7,7,7]});
  a.rows[0].actual.rpe = null;
  assert.equal(evaluation([a]).rpeCount,5);
  assert.equal(evaluation([a]).action,'insufficient');
  a.rows[1].actual.rpe = 9.5;
  assert.equal(evaluation([a]).action,'hold');
  a.rows[2].confirmed = false;
  assert.equal(evaluation([a]).action,'incomplete');
  const b = structuredClone(a); b.id = 'b';
  assert.equal(evaluation([a,b]).action,'deload');
});
