import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addExercise, createState, createPlanItem, currentProgram, currentProgression, planExercise, reviseProgram,
  startSession, updateRow, saveSession, setRowRackPosition, exportWeekly,
} from '../src/core.mjs';
import { evaluateProgression, validateProgressionSnapshot } from '../src/progression.mjs';
import { nativeWeightFields, snapshotWeightUnit } from '../src/plates.mjs';
import { isMainRow, linkNext } from '../src/training-groups.mjs';
import { resolveBodyweightChoice } from '../src/bodyweight.mjs';
import { legacyProgressionDefaults } from './fixtures.mjs';

const date = '2026-12-01', slot = 'decision-card';
const fullStock = [25, 20, 15, 10, 5, 2.5, 1.25].map(weight => ({ weight, pairs: 3 }));
const microStock = [{ weight:20, pairs:2 }, { weight:2.5, pairs:1 }, { weight:0.1, pairs:1 }];
const repeat = (n, value) => Array(n).fill(value);

function plan(name, { load = 105, count = 5, reps = 3, role, overrides = {}, global = {}, stock = fullStock,
  weights, machineStep, machineUnit, fields = {}, rack, group = false, drop = false, state = createState(date) } = {}) {
  state.profile.plates = stock;
  if (weights) state.profile.equipmentZones = { lb: weights };
  const move = state.exercises.find(exercise => exercise.name === name);
  assert.ok(move, name);
  if (machineStep != null) move.machineStep = machineStep;
  if (machineUnit) move.machineUnit = machineUnit;
  const card = Object.assign(createPlanItem(move, slot, state), fields);
  card.progression = { role: role ?? card.progression.role, overrides };
  const exercise = planExercise(move, card, state);
  const unit = snapshotWeightUnit(exercise);
  const targets = Array.isArray(reps) ? reps : repeat(count, reps);
  card.sets = targets.map((value, index) => ({
    id: 'work-' + index, value, warmup: false, rpe: null, ...nativeWeightFields(load, unit, exercise.weightBasis),
    ...(rack == null ? {} : { rackPosition: rack }), ...(drop ? { dropCount: 1 } : {}),
  }));
  const items = [card];
  if (group) {
    items.push({ ...card, id:'companion', sets:card.sets.map(set => ({ ...set, id:'other-' + set.id })) });
    linkNext(items, 0, 90);
  }
  const defaults = structuredClone(currentProgram(state).progressionDefaults);
  Object.assign(defaults[card.progression.role], global);
  return reviseProgram(state, [{day:1, items}], date, defaults);
}

function train(state, { done, rpe = 7.5, actual, unchecked, rack, dropReps = 1 } = {}) {
  const trainingDate = '2026-12-' + String(state.sessions.length + 2).padStart(2, '0');
  let session = startSession(state, 1, trainingDate);
  let index = 0;
  for (const [position, row] of session.rows.entries()) {
    if (row.itemId !== slot) continue;
    if (!isMainRow(row)) {
      session.rows[position] = updateRow(row, {value:dropReps, weight:5}, true);
      continue;
    }
    const value = Array.isArray(done) ? done[index] : done ?? row.target.value;
    const patch = { value, rpe:Array.isArray(rpe) ? rpe[index] : rpe };
    if (actual != null) Object.assign(patch, nativeWeightFields(actual, snapshotWeightUnit(row.exercise), row.exercise.weightBasis));
    session.rows[position] = updateRow(row, patch, index !== unchecked);
    if (rack != null) session = setRowRackPosition(session, row.id, rack);
    index++;
  }
  return saveSession(state, {...session, ended:true});
}

const latest = state => currentProgression(state, 1, slot, '2026-12-09').result;
function apply(state, choice) {
  const days = structuredClone(currentProgram(state).days);
  days[0].items[0].sets = choice.sets;
  return reviseProgram(state, days, state.sessions.at(-1).date);
}
const counts = choice => choice.sets.filter(set => !set.warmup).map(set => set.value);
const loads = result => result.choices.filter(c => c.load != null).map(c => c.load);
const schemes = result => result.choices.filter(c => c.repScheme).map(counts);
const squat = options => plan('低背槓深蹲', options);
const bench = options => plan('槓鈴臥推', options);
const dumbbell = (options = {}) => plan('上斜啞鈴臥推', { load:25, count:3, reps:12, weights:[25,30], ...options });
const curl = (options = {}) => plan('腿彎舉', { load:40, count:3, reps:8, machineStep:10, ...options });
const reshape = [[4,4,4,3],[4,4,4,4]];

test('#1–#4 深蹲與臥推，完整／微量庫存的全部首選、備選及實績總量', () => {
  for (const [build, stock, expected, first] of [
    [squat, fullStock, [110,107.5], 110], [squat, microStock, [], undefined],
    [bench, microStock, [], undefined], [bench, fullStock, [107.5], 107.5],
  ]) {
    const result = latest(train(build({ stock })));
    assert.deepEqual(loads(result), expected);
    assert.equal(result.choices[0].load, first);
    assert.deepEqual(schemes(result), reshape);
    assert.equal(result.choices.length, expected.length + 2);
    if (!expected.length) assert.match(result.reason, /0.2 kg.*1.25 kg/);
    const [even, plus] = result.choices.slice(-2);
    assert.match(even.workSummary, /15 → 15.*1575 → 1575 kg·下（0，0%）/);
    assert.match(plus.workSummary, /15 → 16.*1575 → 1680 kg·下（\+105，\+6.67%）/);
    if (first === 110) {
      assert.match(result.choices[0].workSummary, /1575 → 1650 kg·下（\+75，\+4.76%）/);
      assert.match(result.choices[1].workSummary, /1575 → 1612.5 kg·下（\+37.5，\+2.38%）/);
    }
  }
});

test('#5–#8 直接、連續、高 RPE 與漏填保留，補登重算', () => {
  const once = train(squat(), { rpe:8.5 });
  assert.deepEqual([latest(once).action, latest(once).successes], ['hold',1]);
  const repeated = latest(train(once, { rpe:8.5 }));
  assert.deepEqual(loads(repeated), [107.5,110]);
  assert.deepEqual(schemes(repeated), reshape);
  const high = latest(train(once, { rpe:9.5 }));
  assert.deepEqual([high.action, high.successes, high.failures, high.choices], ['hold',0,0,[]]);
  const missing = train(once, { rpe:[8.5,8.5,null,8,8] });
  assert.deepEqual([latest(missing).successes, latest(missing).choices], [1,[]]);
  assert.match(latest(missing).reason, /4／5.*保留前次 1/);
  const third = train(missing, {rpe:8.5});
  assert.deepEqual([latest(third).successes, loads(latest(third))], [2,[107.5,110]]);
  for (const patch of [{ done:2 }, { rpe:[8.5,null,9,8,8] }, { unchecked:0 }]) {
    assert.equal(latest(train(once, {rpe:[null,8,8,8,8], ...patch})).successes, 0);
  }
  const revised = structuredClone(third.sessions[1]);
  revised.rows[2] = updateRow(revised.rows[2], {rpe:9.5}, true);
  assert.equal(latest(saveSession(third, revised)).successes, 1);
});

test('#9–#10 單顆 lb 按生效加幅篩選，普通單階只列一顆', () => {
  for (const overrides of [{}, {increment:0.1}]) {
    const result = latest(train(dumbbell({count:5,weights:[25,25.1,27,30],overrides})));
    assert.deepEqual(loads(result), [27]);
    assert.deepEqual(counts(result.choices[0]), repeat(5,8));
    assert.equal(result.choices[0].sets[0].weightLb, 27);
  }
});

test('#11–#14 配不出降幅時保留直接選項優先，較輕一格須手選', () => {
  const twice = (state, done) => latest(train(train(state, {done,rpe:9}), {done,rpe:9}));
  const multiple = twice(curl(),7), single = twice(curl({count:1}),7);
  assert.deepEqual(multiple.choices.map(counts), [[8,8],[8,8,8]]);
  assert.deepEqual(multiple.choices.map(c => [c.load,!!c.manual]), [[undefined,false],[30,true]]);
  assert.match(multiple.choices[1].label, /−25%/);
  assert.deepEqual(single.choices.map(c => [c.load,!!c.manual,counts(c)]), [[30,true,[8]]]);
  const regular = twice(squat(),2);
  assert.deepEqual(loads(regular),[95,97.5]);
  assert.equal(counts(regular.choices.at(-1)).length,4);
  const dead = twice(plan('硬舉',{load:140,count:1,stock:[{weight:20,pairs:3}]}),2);
  assert.deepEqual(dead.choices.map(c => [c.load,!!c.manual,counts(c)]), [[140,false,[2]],[100,true,[3]]]);
  assert.match(dead.choices[1].label,/−28.57%/);
  const bottom = twice(squat({load:20,count:1,reps:1,stock:[]}),0);
  assert.deepEqual([bottom.choices, bottom.showReason], [[],true]);
});

test('#15 單側逐組依較弱側，缺側與未達下限的正式列不進階', () => {
  const state = plan('啞鈴保加利亞分腿蹲',{load:25,count:3,reps:10,weights:[25,30]});
  const a = latest(train(state,{done:[12,12,12,11,11,10],rpe:8}));
  assert.deepEqual(counts(a.choices[0]), [12,12,12]);
  assert.ok(a.choices[0].sets.every(s=>s.weightLb===25));
  const alternating = latest(train(state,{done:[10,12,12,9,12,11],rpe:8}));
  assert.deepEqual(counts(alternating.choices[0]), [11,10,12]);
  for (const opts of [{unchecked:2}, {done:[12,12,12,7,12,12]}, {rpe:[8,8,8,8,8,9.5]}]) {
    assert.deepEqual(latest(train(state,{done:12,...opts})).choices, []);
  }
  assert.equal(latest(train(state,{done:12,rpe:9})).choices[0].load,30);
});

test('#16–#19 引體減輔助、明確零、卸重後再累計、划船實體孔序', () => {
  const assist = plan('引體向上',{load:20,count:4,reps:12,machineStep:5});
  const reduced = latest(train(assist,{rpe:8})).choices[0];
  assert.deepEqual([reduced.load, counts(reduced), !!reduced.manual], [15,repeat(4,8),false]);
  const zero = train(assist,{actual:0,rpe:8});
  const source = currentProgression(zero,1,slot,'2026-12-03');
  assert.equal(source.result.choices[0].kind, 'externalLoad');
  assert.throws(()=>resolveBodyweightChoice(source.item,source.result.choices[0],{}));
  const weighted = plan('引體向上',{load:5,count:4,reps:8,fields:{weightBasis:'weighted',externalUnit:'kg'}});
  const fail = state => train(state,{done:7,rpe:9});
  const first = fail(fail(weighted));
  assert.deepEqual(latest(first).choices.map(c=>c.kind??counts(c).length), ['unload',3]);
  assert.equal(latest(first).choices[0].load,0);
  const unloaded = fail(apply(first,latest(first).choices[0]));
  assert.deepEqual([latest(unloaded).failures,latest(unloaded).choices],[1,[]]);
  assert.equal(latest(fail(unloaded)).choices[0].kind,'machineAssistance');
  const row = plan('反向划船',{load:null,count:4,reps:12,rack:5,fields:{rackOrder:[7,5,3]}});
  const rack = latest(train(row,{rpe:8,rack:5})).choices;
  assert.deepEqual(rack.map(c=>c.kind),['lowerRack','externalLoad']);
  assert.equal(rack[0].nextHole,3);
});

test('#20–#23 採認實績優先，器械主項與組合、遞減的正式主列', () => {
  const performed=latest(train(bench({load:100}),{actual:102.5}));
  assert.deepEqual([performed.action,loads(performed)],['matchActual',[105,102.5]]);
  for (const [count,reps,expected] of [[4,6,[]],[5,3,reshape]]) {
    const press=latest(train(plan('腿推',{load:100,count,reps,role:'main',machineStep:5})));
    assert.deepEqual(loads(press),[105]);
    assert.deepEqual(schemes(press),expected);
  }
  for (const [count,reps] of [[4,4],[5,3]]) {
    const grouped=latest(train(bench({count,reps,group:true})));
    assert.deepEqual([loads(grouped),schemes(grouped)],[[107.5],[]]);
  }
  const leg = plan('腿伸展',{load:50,machineStep:2.5,role:'main',drop:true});
  const drops = latest(train(leg,{rpe:7.5,dropReps:1}));
  assert.deepEqual([loads(drops),schemes(drops)],[[52.5],[]]);
  assert.equal(latest(train(leg,{done:[2,3,3,3,3],dropReps:10})).failures,1);
  assert.equal(latest(train(plan('腿伸展',{load:50,machineStep:2.5,drop:true}),{done:2,dropReps:10})).failures,1);
});

test('#24、P224 步數、秒數、純計時與自訂距離：P517 走路、P518 計秒加 5，跳繩只列當次數字', () => {
  const distance = addExercise(createState(date), { name: '負重行走距離', mode: 'distance', weightBasis: 'dumbbell' });
  for (const [name, load, unit, state, none] of [
    ['單側農夫走路', 25, '步'], ['懸吊', null, '秒'], ['跳繩', null, '秒', undefined, true], ['負重行走距離', 25, '公尺', distance],
  ]) {
    const trained = train(plan(name, { state, load, count: 3, reps: 60 }));
    const result = latest(trained);
    assert.deepEqual([result.choices.map(choice => choice.sets.map(set => set.value)), result.failures, result.successes], [none ? [] : [[65, 65, 65]], 0, 0]);
    if (none) assert.match(result.reason, /未設定次數進階/);
    assert.match(exportWeekly(trained, date, '2026-12-07'), new RegExp('60 ' + unit));
  }
});

test('#25–#26 歷史 v1 照舊，舊 lb 器械缺級距提示補填', () => {
  const state=train(squat({stock:microStock}),{rpe:7});
  const session=structuredClone(state.sessions[0]);
  const snap=session.plannedItems[0].progression;
  snap.version=1;
  snap.rule={role:'main',...legacyProgressionDefaults().main};
  validateProgressionSnapshot(snap);
  const result=evaluateProgression([session],session,slot);
  assert.deepEqual(loads(result),[105.2]);
  assert.equal(result.choices.length,1);
  const missing=latest(train(curl({machineUnit:'lb',machineStep:null,reps:12})));
  assert.deepEqual(missing.choices,[]);
  assert.match(missing.reason,/磅制器材級距未設定/);
});

test('#27–#29 同重到頂或低於半幅，換庫存後重練沿用 4×6', () => {
  const four=latest(train(squat({count:4,reps:4,stock:microStock})));
  assert.deepEqual(schemes(four),[repeat(4,5)]);
  assert.match(four.choices[0].workSummary,/16 → 20.*1680 → 2100.*\+25%/);
  const atSix=train(squat({count:4,reps:6,stock:microStock}));
  const stop=latest(atSix);
  assert.deepEqual(stop.choices,[]);
  assert.match(stop.reason,/105.2 kg.*0.2 kg.*1.25 kg.*6 下/);
  const refilled={...atSix,profile:{...atSix.profile,plates:fullStock}};
  assert.equal(latest(refilled),null);
  const result=latest(train(refilled));
  assert.deepEqual(loads(result),[110,107.5]);
  assert.ok(result.choices.every(c=>counts(c).every(n=>n===6) && counts(c).length===4));
  const capped=latest(train(squat({count:4,reps:6,stock:microStock.slice(0,2)})));
  assert.match(capped.reason,/庫存沒有高於 105 kg.*6 下/);
  assert.deepEqual(capped.choices,[]);
});

test('#30–#32 輔助超幅首選、升後失敗降載、機台原生 lb 相鄰格等距取輕', () => {
  const db=latest(train(dumbbell(),{rpe:8})).choices;
  assert.deepEqual(db.map(c=>[c.load,c.percent,!!c.manual,counts(c)]),[[30,20,false,[8,8,8]]]);
  assert.match(db[0].workSummary,/900 → 720 單顆 lb·下.*-20%/);
  const up=train(curl({reps:12}),{rpe:8});
  const heavier=latest(up).choices;
  assert.deepEqual(heavier.map(c=>[c.load,c.percent,!!c.manual,counts(c)]),[[50,25,false,[8,8,8]]]);
  const next=apply(up,heavier[0]);
  const down=latest(train(train(next,{done:7}),{done:7})).choices;
  assert.deepEqual(down.map(c=>[c.sets[0].weight,counts(c),!!c.manual]),[[40,[12,12,12],false],[50,[8,8],false]]);
  assert.match(down[0].workSummary, /21 → 36.*1050 → 1440 kg·下/);
  assert.match(down[1].workSummary, /21 → 16.*1050 → 800 kg·下（-250，-23.81%）/);
  const partial = train(train(next, { done: 7 }), { done: 7, unchecked: 0 });
  assert.ok(latest(partial).choices.every(choice => choice.workSummary == null));
  const machine=latest(train(curl({load:100,role:'main',reps:6,machineUnit:'lb',machineStep:2,overrides:{increment:5}})));
  assert.deepEqual(loads(machine),[104]);
  assert.equal(machine.choices[0].sets[0].weightLb,104);
});

test('P340 輔助課表次數低於下限時，做滿就是完成；沒做滿仍算未完成', () => {
  const press = options => plan('腿推', { load:100, count:3, reps:6, machineStep:2.5, role:'accessory', ...options });
  const once = train(press(), { rpe:7 }), twice = train(once, { rpe:7 });
  for (const state of [once, twice]) {
    const result = latest(state);
    assert.deepEqual([result.action, result.failures, result.choices.map(counts)], ['reps', 0, [[7,7,7]]]);
    assert.equal(result.choices[0].sets[0].weight, 100);
  }
  const short = latest(train(train(press(), { done:5 }), { done:5 }));
  assert.deepEqual([short.action, short.failures], ['deload', 2]);
  // 課表在區間內時照舊：低於處方但達到下限不算未完成。
  assert.equal(latest(train(press({ reps:10 }), { done:9 })).failures, 0);
  assert.equal(latest(train(press({ reps:10 }), { done:7 })).failures, 1);
  // 一路照建議加到上限，才加重並回到下限。
  let state = press();
  for (const reps of [7,8,9,10,11,12]) { state = train(state, { rpe:8 }); const [choice] = latest(state).choices; assert.deepEqual(counts(choice), [reps,reps,reps]); state = apply(state, choice); }
  const up = latest(train(state, { rpe:8 })).choices[0];
  assert.deepEqual([up.load, counts(up)], [102.5, [8,8,8]]);
  assert.match(exportWeekly(once, date, '2026-12-07'), /課表次數低於下限時以課表次數判斷/);
  const session = structuredClone(twice.sessions[0]), old = session.plannedItems[0].progression;
  old.version = 1;
  old.rule = { role:'accessory', ...legacyProgressionDefaults().accessory };
  assert.equal(evaluateProgression([session], session, slot).failures, 1, '舊版快照照當時的規則');
});

test('P341 剛越過大格就失敗先退回加重前的處方，減組後仍可退回；一般加重不受影響', () => {
  const raise = plan('啞鈴側平舉', { load:15, count:3, reps:12, weights:[15,20,25] });
  const good = train(raise, { rpe:8 });
  const heavier = apply(good, latest(good).choices[0]);
  assert.equal(latest(train(heavier, { done:5 })).choices.length, 0, '第一次失敗仍先維持');
  const failed = train(train(heavier, { done:5 }), { done:5 });
  const choices = latest(failed).choices;
  assert.deepEqual(choices.map(c => [c.sets[0].weightLb, counts(c), !!c.manual]), [[15,[12,12,12],false],[20,[8,8],false]]);
  const fewer = train(train(apply(failed, choices[1]), { done:5 }), { done:5 });
  assert.deepEqual(latest(fewer).choices.map(c => [c.sets[0].weightLb, counts(c)]), [[15,[12,12]],[20,[8]]]);
  // 退回後重新達標，連續未完成從頭算起。
  const back = latest(train(apply(failed, choices[0]), { rpe:8 }));
  assert.deepEqual([back.failures, back.choices.length], [0, 0]);
  // 加重前那場沒做滿，就沒有可退回的處方。
  const unfinished = train(raise, { done:7 });
  const forced = apply(unfinished, latest(good).choices[0]);
  assert.equal(latest(train(train(forced, { done:5 }), { done:5 })).choices[0].sets[0].weightLb, 20);
  // 10% 以內的加重仍用原本的降重。
  const small = train(plan('腿推', { load:100, count:3, reps:12, machineStep:2.5, role:'accessory' }), { rpe:8 });
  const next = apply(small, latest(small).choices[0]);
  assert.deepEqual(loads(latest(train(train(next, { done:5 }), { done:5 }))).every(load => load >= 92 && load < 102.5), true);
});

test('P349 退回後連續兩次達標才再建議同一大格；中斷要重算，再失敗一次仍可退回', () => {
  const raise = plan('啞鈴側平舉', { load:15, count:3, reps:12, weights:[15,20,25] });
  const good = train(raise, { rpe:8 });
  assert.equal(latest(good).choices[0].load, 20, '第一次試大格不受影響');
  const failed = train(train(apply(good, latest(good).choices[0]), { done:5 }), { done:5 });
  const once = train(apply(failed, latest(failed).choices[0]), { rpe:8 });
  assert.equal(latest(once).action, 'hold');
  assert.match(latest(once).reason, /1／2/);
  const twice = train(once, { rpe:8 });
  assert.equal(latest(twice).choices[0].load, 20);
  assert.equal(latest(train(train(once, { done:9 }), { rpe:8 })).choices.length, 0, '中間沒達標就從頭算');
  const again = train(train(apply(twice, latest(twice).choices[0]), { done:5 }), { done:5 });
  assert.equal(latest(again).choices[0].sets[0].weightLb, 15);
  const backAgain = train(apply(again, latest(again).choices[0]), { rpe:8 });
  assert.equal(latest(backAgain).choices.length, 0);
});

test('#33–#35 重排接固定組、主項大格只手選、輔助高 RPE 擋加重', () => {
  let state=train(squat({stock:microStock}));
  for(const next of [[4,4,4,3],[5,5,5],[6,6,6]]) {
    const first=latest(state).choices[0];
    assert.deepEqual(counts(first),next);
    state=train(apply(state,first));
  }
  assert.deepEqual(latest(state).choices,[]);
  assert.match(latest(state).reason,/6 下/);
  const main=opts=>latest(train(curl({role:'main',...opts})));
  const six=main({reps:6}).choices;
  assert.deepEqual(six.map(c=>[c.load,c.manual,counts(c)]),[[50,true,[6,6,6]]]);
  const five=main({reps:5}).choices;
  assert.deepEqual(five.map(c=>[c.sets[0].weight,!!c.manual,counts(c)]),[[40,false,[6,6,6]],[50,true,[5,5,5]]]);
  const high=latest(train(dumbbell(),{rpe:9.5}));
  assert.deepEqual([high.action,high.choices,high.failures],['hold',[],0]);
});

test('P219 半幅、5% 與 10% 成對邊界，低 RPE 多個細格仍按原基準限階', () => {
  const only = weights => latest(train(dumbbell({load:100,weights})));
  assert.deepEqual(loads(only([100,101.2499])),[]);
  assert.deepEqual(loads(only([100,101.2499,101.25])),[]);
  assert.deepEqual(loads(only([100,101.25,101.5])),[101.5]);
  const many = weights => latest(train(dumbbell({load:100,weights,overrides:{maxSteps:6}}), {rpe:6}));
  const within = many([100,100.2,100.8,101.25,103,105,110,110.001]);
  assert.deepEqual(within.choices.map(c => [c.load,c.steps]), [[105,2],[103,1],[110,3]]);
  const abovePreferred = many([100,102,105.001,105.5]);
  assert.deepEqual(loads(abovePreferred),[102,105.5]);
  assert.equal(abovePreferred.choices[1].percent,5.5);
  assert.equal(only([100,110]).choices[0].oversized,undefined);
  assert.deepEqual(loads(only([100,110.001])),[]);
  const over = only([100,110.001,110.5]).choices[0];
  assert.deepEqual([over.oversized,over.percent,!!over.manual],[true,10.5,false]);
  const mixed = latest(train(dumbbell({weights:[25,25.1,30]})));
  assert.deepEqual(loads(mixed),[30]);
  assert.deepEqual(loads(latest(train(dumbbell({weights:[25,25.1]})))),[]);
  const jump = latest(train(dumbbell({weights:[25,30,35],overrides:{maxSteps:3}}),{rpe:6}));
  assert.deepEqual(loads(jump),[30]);
});

test('P226、P229 全域上限可越一格，單卡明訂含同值須手選，高 RPE／低側／不足次數阻擋', () => {
  const db = {load:100,weights:[100,109],global:{maxIncreasePct:8}};
  const inherited = train(dumbbell(db));
  const first = latest(inherited).choices[0];
  assert.deepEqual([first.load,first.oversized,!!first.manual],[109,true,false]);
  const days = structuredClone(currentProgram(inherited).days);
  days[0].items[0].progression.overrides.maxIncreasePct = 8;
  const pinned = reviseProgram(inherited,days,'2026-12-03');
  const manual = latest(pinned).choices[0];
  assert.deepEqual([manual.load,manual.oversized,manual.manual],[109,true,true]);
  assert.match(latest(pinned).reason,/\+9%.*本卡上限 8%/);
  assert.equal(latest(train(dumbbell({...db,overrides:{maxIncreasePct:9}}))).choices[0].manual, undefined);
  const extreme = latest(train(dumbbell({load:5,weights:[5,10],overrides:{minReps:12,maxReps:12}}))).choices[0];
  assert.deepEqual([extreme.load,extreme.percent,!!extreme.manual,counts(extreme)],[10,100,false,[12,12,12]]);
  assert.equal(latest(train(dumbbell({overrides:{topRpe:8}}),{rpe:8.5})).action,'hold');
  const twice = train(dumbbell({overrides:{successCount:2}}),{rpe:9});
  assert.deepEqual([latest(twice).successes,latest(twice).choices],[1,[]]);
  const gap = train(twice,{rpe:[9,null,9]});
  assert.deepEqual([latest(gap).successes,latest(gap).choices],[1,[]]);
  assert.deepEqual(loads(latest(train(gap,{rpe:9}))),[30]);
  assert.equal(latest(train(twice,{done:[12,11,12],rpe:[9,null,9]})).successes,0);
  assert.equal(latest(train(twice,{actual:30,rpe:[9,null,9]})).successes,0);
  assert.deepEqual(loads(latest(train(dumbbell({weights:[25,30,35]}),{actual:30,rpe:8}))),[35,30]);
  const grouped = latest(train(dumbbell({ group: true, drop: true }), { rpe: 8, dropReps: 2 }));
  assert.deepEqual(grouped.choices.map(c => [c.load, !!c.manual, counts(c)]), [[30, false, [8,8,8]]]);
});

test('P221 同值覆寫立即用於目前課表，週報的舊場仍以當時繼承的 +5 kg 排序', () => {
  const before = train(squat());
  assert.deepEqual(loads(latest(before)),[110,107.5]);
  const days = structuredClone(currentProgram(before).days);
  days[0].items[0].progression.overrides.increment = 2.5;
  const after = reviseProgram(before,days,'2026-12-03');
  assert.deepEqual(loads(latest(after)),[107.5]);
  const report = exportWeekly(after,date,'2026-12-07');
  const [current, historical] = report.split('・當時規則');
  assert.match(current,/可選處方：107\.5 kg/);
  assert.match(historical,/可選處方：110 kg/);
  assert.deepEqual(after.sessions,before.sessions);
  assert.equal(after.schemaVersion,before.schemaVersion);
});

test('P228、P230 從處方逐組加一，超做、混合次數、原本高於 6、等量重排優先', () => {
  const main = (reps,done=reps) => latest(train(squat({reps,count:4,stock:microStock}),{done}));
  const overperformed=main(4,5);
  assert.deepEqual(schemes(overperformed),[[5,5,5,5]]);
  assert.match(overperformed.choices[0].workSummary,/20 → 20.*2100 → 2100.*0%/);
  assert.deepEqual(schemes(main([6,5,5,4])),[[6,6,6,5]]);
  assert.deepEqual(schemes(main([8,5,4])),[[8,6,5]]);
  assert.deepEqual(schemes(main(repeat(7,6))),[repeat(6,7)]);
  assert.deepEqual(main(repeat(3,8)).choices,[]);
  for (const settings of [{group:true},{drop:true}]) {
    const blocked=latest(train(bench({reps:4,count:4,stock:microStock,...settings})));
    assert.deepEqual(schemes(blocked),[]);
  }
  const oneSide=latest(train(plan('啞鈴保加利亞分腿蹲',{role:'main',load:25,count:4,reps:4,weights:[25,30]})));
  assert.deepEqual(schemes(oneSide),[]);
  assert.equal(oneSide.choices[0].manual,true);
  for(const planState of [
    dumbbell({role:'main',load:100,count:5,reps:3,weights:[100,105]}),
    plan('引體向上',{role:'main',load:100,fields:{weightBasis:'weighted',externalUnit:'lb'},overrides:{step:5}}),
  ]) assert.deepEqual(schemes(latest(train(planState))),reshape);
});

test('v1 漏 RPE、單側文字、大格與單組降載仍照當場舊規則', () => {
  function archived(state, role) {
    return structuredClone(state.sessions).map(session => {
      const snap=session.plannedItems[0].progression;
      snap.version=1;
      snap.rule={role,...legacyProgressionDefaults()[role]};
      snap.overridden=[];
      validateProgressionSnapshot(snap);
      return session;
    });
  }
  const series=train(train(squat(),{rpe:8}),{rpe:[8,null,8,8,8]});
  const old=archived(series,'main');
  assert.equal(evaluateProgression(old,old.at(-1),slot).successes,0);
  const split=archived(train(plan('啞鈴保加利亞分腿蹲',{load:25,count:3,reps:10}),{done:[8,10,10,11,9,9]}),'accessory');
  assert.match(evaluateProgression(split,split[0],slot).reason,/左右側下次目標不同/);
  const big=archived(train(dumbbell()),'accessory');
  const oldStep=evaluateProgression(big,big[0],slot).choices[0];
  assert.deepEqual([oldStep.load,oldStep.percent,oldStep.oversized],[30,undefined,undefined]);
  const one=plan('硬舉',{load:140,count:1,stock:[{weight:20,pairs:3}]});
  const misses=archived(train(train(one,{done:2}),{done:2}),'main');
  assert.deepEqual(evaluateProgression(misses,misses.at(-1),slot).choices,[]);
});
