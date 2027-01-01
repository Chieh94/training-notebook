import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeActivePlan, addExercise, addExtraRows, addSetToItem, createState, createPlanItem, currentProgram, currentProgression, deleteExercise, exportPlan, exportWeekly, personalRecords, statistics, planEquipmentChoices, planExercise, reviseProgram, saveSession, setRowRackPosition, startSession, updateExercise, updateRow } from '../src/core.mjs';
import { historyCharts } from '../src/history.mjs';
import { appendLibraryExercises } from '../src/library.mjs';
import { applyCardPrescription, bodyweightOptions, confirmableBodyweightOrigins } from '../src/bodyweight.mjs';
import { libraryEquipmentId, measureLabel, unknownBarWeight, weightBasisLabel } from '../src/plan-equipment.mjs';
import { kettlebellWeights, nativeWeightFields } from '../src/plates.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { recordBodyweightSets } from './fixtures.mjs';

const date = '2026-12-07';
const names = (state, name) => state.exercises.find(move => move.name === name);
const roundTrip = state => parseBackup(exportJSON(state));
const bases = (state, move) => Object.keys(planEquipmentChoices(move, {}, state.exercises)).sort();
const working = (id, weight, value, unit, basis) => ({
  id, value, ...nativeWeightFields(weight, unit, basis), rpe: null, warmup: false,
});

test('167 個內建動作逐項檢查；四日範本 12 張固定、5 張可切換', () => {
  const state = createState(date);
  const options = new Map();
  function group(kind, ids) { for (const id of ids.split(' ')) options.set('library-' + id, kind.split(' ').sort()); }
  group('bodyweight weighted', 'back-03 back-16 back-17 chest-09 chest-10 triceps-08 triceps-09 triceps-10 hamstrings-12 hamstrings-13 hamstrings-14 glutes-10 calves-11 core-01 core-02 core-07 core-08 core-09 forearms-04 forearms-05 forearms-06');
  group('bodyweight weighted assisted', 'back-01 back-02');
  group('dumbbell bodyweight', 'shoulders-10 quads-09 quads-10 glutes-09');
  const special = new Set('back-06 shoulders-04 core-13 hamstrings-07 core-14 forearms-03 forearms-09 forearms-13 forearms-14'.split(' ').map(id => 'library-' + id));
  assert.equal(state.exercises.length, 167);
  for (const move of state.exercises) {
    const id = libraryEquipmentId(move, state.exercises);
    assert.ok(id, move.name);
    const card = createPlanItem(move, 'new', state.exercises);
    const expected = special.has(id) ? ['machine'] : options.get(id) ?? [move.weightBasis];
    assert.deepEqual(bases(state, move), expected, move.name);
    assert.ok(expected.includes(card.weightBasis ?? move.weightBasis), move.name);
    assert.equal(Boolean(card.loadEquipment), special.has(id), move.name);
  }
  assert.equal(options.size, 27);
  assert.deepEqual(currentProgram(state).days.map(day => day.items.filter(card =>
    bases(state, state.exercises.find(move => move.id === card.exerciseId)).length > 1).length), [1,2,0,2]);
  assert.equal(measureLabel(names(state, '握力器')), '握合次數');
  assert.ok(['library-biceps-02','library-quads-07','library-glutes-05'].every(id => unknownBarWeight(state.exercises.find(move => move.id === id))));
  assert.ok(['library-chest-11','library-quads-13','library-calves-08'].every(id => weightBasisLabel(state.exercises.find(move => move.id === id)) === '史密斯機重量'));
});

test('撞 ID、改名與自訂的單卡徒手進階各用自己的設定', () => {
  let state = createState(date);
  state = deleteExercise(state, 'exercise-8');
  state = addExercise(state, { name:'胸靠划船', weightBasis:'bodyweight' });
  const reused = state.exercises.find(move => move.id === 'exercise-8');
  assert.equal(libraryEquipmentId(reused, state.exercises), null);
  assert.deepEqual(bases(state, reused), ['bodyweight']);
  assert.deepEqual(Object.keys(planEquipmentChoices(reused, {rackProgression:true}, state.exercises)), ['bodyweight','weighted']);
  const id = 'library-quads-08';
  const original = state.exercises.find(m => m.id === id);
  const occupied = {...original, name:'我的徒手練習', weightBasis:'bodyweight'};
  delete occupied.equipmentOrigin; // The older custom movement predates recorded origins.
  const catalog = appendLibraryExercises([occupied]);
  const built = catalog.find(m => m.name === original.name);
  assert.equal(built.id, id + '-b');
  assert.equal(libraryEquipmentId(occupied, catalog), null);
  const oldState = { ...state, exercises: [...state.exercises.filter(move => move.id !== id), occupied, built] };
  const edited = roundTrip(updateExercise(oldState, occupied.id, { note:'已編輯' }));
  assert.equal(edited.exercises.find(move => move.id === occupied.id).customLibraryId, true);
  assert.equal(oldState.exercises.find(move => move.id === occupied.id).customLibraryId, undefined);
  assert.equal(libraryEquipmentId({...built, name:'已改名'}, catalog), id);
  state = updateExercise(state, 'library-back-03', {name:'低槓反向划船'});
  const row = roundTrip(state).exercises.find(m => m.id === 'library-back-03');
  assert.deepEqual(bases(state, row), ['bodyweight','weighted']);
});

test('exercise-4 改名懸吊後沿用已記來源，另一支懸吊仍能辨識，同族撞號維持待確認', () => {
  const base = createState(date);
  const renamedHang = updateExercise(base, 'library-forearms-04', {name:'我的握力懸吊'});
  const state = roundTrip(updateExercise(renamedHang, 'exercise-4', {name:'懸吊'}));
  const kneeRaise = names(state, '懸吊');
  const hang = names(state, '我的握力懸吊');
  assert.equal(state.schemaVersion, base.schemaVersion);
  assert.equal(kneeRaise.equipmentOrigin, 'library-core-01');
  assert.equal(libraryEquipmentId(kneeRaise, state), 'library-core-01');
  assert.deepEqual(bases(state, kneeRaise), ['bodyweight', 'weighted']);
  assert.equal(libraryEquipmentId(hang, state), 'library-forearms-04');
  const oldRow = {exercise:{id:kneeRaise.id, name:'懸吊'}};
  assert.equal(libraryEquipmentId(kneeRaise, {...state, sessions:[{rows:[oldRow]}]}), 'library-core-01');

  const duplicate = {...kneeRaise, id:'library-core-01', name:'另一筆抬腿'};
  const catalog = [kneeRaise, duplicate, hang];
  assert.equal(libraryEquipmentId(kneeRaise, catalog), null);
  assert.equal(libraryEquipmentId(duplicate, catalog), null);
  assert.equal(libraryEquipmentId(hang, catalog), 'library-forearms-04');
});

test('依同編號場次找回身分時，計畫與實績快照均只採已記來源', () => {
  const move = {id:'exercise-4', name:'我的練習'};
  for (const [origin, renamed] of [
    ['library-core-01', '懸吊'],
    ['library-forearms-04', '懸垂屈膝抬腿'],
  ]) {
    for (const field of ['plannedItems', 'rows']) {
      const snapshot = {...move, name:renamed, equipmentOrigin:origin};
      const state = {exercises:[move], sessions:[{[field]:[{exercise:snapshot}]}]};
      assert.equal(libraryEquipmentId(move, state), origin, field + ' ' + origin);
      const otherOrigin = origin === 'library-core-01' ? 'library-forearms-04' : 'library-core-01';
      const current = {...move, equipmentOrigin:otherOrigin};
      assert.equal(libraryEquipmentId(snapshot, [current]), origin);
    }
  }
});

test('特殊器材依各卡實際級距，級距未知與特殊槓均不產生升降重量', () => {
  const base = createState(date);
  base.profile.kettlebellWeights = {kg:[], lb:[]};
  base.schemaVersion = Math.max(base.schemaVersion, 20);
  function result(name, weight, step, failed = false) {
    const move = names(base,name);
    const card = createPlanItem(move,'main',base.exercises);
    if (step) card.loadEquipment.step = step;
    card.progression = { role:'main', overrides:{ failCount:1 } };
    card.sets = [working('s',weight,5,'kg',card.weightBasis ?? move.weightBasis)];
    let state = reviseProgram(base,[{items:[card]}],date);
    const session = startSession(state,1,date);
    session.rows = session.rows.map(row => updateRow(row,{value:failed ? 1 : 5, rpe:7},true));
    session.ended = true;
    state = saveSession(state,session);
    return currentProgression(roundTrip(state),1,'main',date).result;
  }
  for (const [name,weight] of [['壺鈴擺盪',16],['T 槓划船',15]]) {
    assert.deepEqual(result(name,weight).choices, [], name);
    assert.deepEqual(result(name,weight,null,true).choices, [], name);
    const choices = result(name,weight,4).choices;
    assert.deepEqual(choices.map(c=>[c.sets[0].weight,c.sets[0].value,!!c.manual]),[[weight,6,false],[weight+4,5,true]]);
  }
  for (const id of ['library-biceps-02','library-quads-07','library-glutes-05']) {
    const name = base.exercises.find(m => m.id === id).name;
    assert.deepEqual(result(name,100).choices, []);
    assert.deepEqual(result(name,100,null,true).choices, []);
  }
});

test('改名未練的徒手動作由本人確認，撞號、已標自訂或錯選來源都不能認領', () => {
  const state = createState(date);
  const move = names(state, '伏地挺身');
  move.name = '我的推';
  delete move.equipmentOrigin;
  assert.equal(bodyweightOptions(move, {}, state).load, false);
  assert.deepEqual(confirmableBodyweightOrigins(move, state), [{key:move.id,name:'伏地挺身'}]);
  assert.throws(() => updateExercise(state,move.id,{equipmentOrigin:'library-back-01'}), /無法確認/);
  const confirmed = roundTrip(updateExercise(state,move.id,{equipmentOrigin:move.id}));
  const restored = confirmed.exercises.find(entry => entry.id === move.id);
  assert.equal(restored.name,'我的推');
  assert.equal(bodyweightOptions(restored,{},confirmed).load,true);
  assert.deepEqual(confirmed.sessions,[]);
  for (const [data, offersWeight] of [[state, false], [confirmed, true]]) {
    const exercise = data.exercises.find(entry => entry.id === move.id);
    const card = createPlanItem(exercise, 'push', data);
    card.sets = [1, 2, 3].map(n => working('push-' + n, null, 12, 'kg', 'bodyweight'));
    const planned = reviseProgram(data, [{items:[card]}], date);
    const trained = roundTrip(recordBodyweightSets(planned, {date, bodyweight:70}));
    const choices = currentProgression(trained, 1, 'push', date).result.choices;
    assert.equal(choices.some(choice => choice.kind === 'externalLoad'), offersWeight);
  }
  const claimed = {...move, id:move.id+'-b', name:'伏地挺身'};
  const conflict = {...state,exercises:[...state.exercises,claimed]};
  assert.deepEqual(confirmableBodyweightOrigins(move,conflict),[]);
  assert.throws(() => updateExercise(conflict,move.id,{equipmentOrigin:move.id}),/無法確認/);
  assert.deepEqual(confirmableBodyweightOrigins({...move,customLibraryId:true},state),[]);
});

test('三支特殊槓各取設定的實重，開訓與加重依快照，改設定、清空與舊紀錄各自獨立', () => {
  let state = createState(date);
  const weights = {'library-biceps-02':10,'library-quads-07':20,'library-glutes-05':30};
  const cards = Object.keys(weights).map((id,i) => {
    const move = state.exercises.find(entry => entry.id === id);
    return {...createPlanItem(move,'bar'+i,state), progression:{role:'main',overrides:{}},
      sets:[working('s'+i,40,5,'kg','barbell')]};
  });
  state = reviseProgram(state,[{items:cards}],date);
  const old = startSession(state,1,date);
  assert.ok(old.plannedItems.every(item => unknownBarWeight(item.exercise,state)));
  state = {...state,profile:{...state.profile,specialBarWeights:weights,plates:[{weight:5,pairs:10}]}};
  const session = startSession(state,1,date);
  for (const item of session.plannedItems) {
    assert.equal(item.exercise.specialBarWeight,weights[item.exercise.id]);
    assert.equal(item.progression.equipment.bar,weights[item.exercise.id]);
    assert.equal(unknownBarWeight(item.exercise,state),false);
  }
  session.rows = session.rows.map(row=>updateRow(row,{value:5,rpe:7},true));
  session.ended = true;
  state = roundTrip(saveSession(state,session));
  const choices = currentProgression(state,1,'bar0',date).result.choices;
  assert.deepEqual(choices.map(c=>[c.sets[0].weight,c.sets[0].value,!!c.manual]),[[40,6,false],[50,5,true]]);
  const updated = {...state,profile:{...state.profile,specialBarWeights:{'library-biceps-02':12.5}}};
  const extra = addExtraRows(old, state.exercises.find(move => move.id === 'library-biceps-02'), 1, state);
  const last = extra.rows.at(-1);
  assert.equal(last.exercise.specialBarWeight, 10);
  assert.equal(addSetToItem(extra, last.itemId, updated).rows.at(-1).exercise.specialBarWeight, 10);
  const later = startSession(updated,1,date);
  assert.equal(later.plannedItems[0].exercise.specialBarWeight,12.5);
  assert.equal(unknownBarWeight(later.plannedItems[1].exercise,updated),true);
  assert.equal(currentProgression(updated,1,'bar0',date).result,null);
  assert.equal(roundTrip(updated).sessions[0].rows[0].exercise.specialBarWeight,10);
  assert.equal(unknownBarWeight(old.plannedItems[0].exercise,updated),true);
  for (const bad of [{'library-biceps-02':0},{'library-back-03':15}]) {
    assert.throws(()=>roundTrip({...state,profile:{...state.profile,specialBarWeights:bad}}),/槓重/);
  }
  const corrupt = structuredClone(state);
  corrupt.sessions[0].rows[0].exercise.specialBarWeight = 30;
  assert.throws(()=>roundTrip(corrupt),/快照/);
});

test('純計時衝突在目前課表與草稿的兩個儲存入口都擋下，單卡覆寫與封存快照照存', () => {
  const base = createState(date);
  const specials = base.exercises.filter(move => createPlanItem(move,'test',base).loadEquipment);
  assert.equal(specials.length,9);
  for (const move of specials) {
    const card = createPlanItem(move,'test',base);
    card.loadEquipment = {...card.loadEquipment,unit:'lb',step:4};
    card.sets = [working('s',16,5,'lb','machine')];
    const days = [{items:[card]}];
    const state = reviseProgram(base,days,date);
    assert.throws(()=>updateExercise(state,move.id,{mode:'time'}),/單卡器材/);
    assert.throws(()=>updateExercise(base,move.id,{mode:'time'},days),/單卡器材/);
    const empty = reviseProgram(base,[{items:[]}],date);
    const timer = updateExercise(empty,move.id,{mode:'time',weightBasis:'machine'});
    assert.throws(()=>reviseProgram(timer,days,date),/單卡器材/);
    const edited = updateExercise(state,move.id,{weightBasis:'machine',machineUnit:'kg',machineStep:2,note:'測試'});
    const session = startSession(edited,1,date);
    session.rows = session.rows.map(r=>updateRow(r,{value:5,rpe:7},true));
    session.ended = true;
    const saved = roundTrip(saveSession(edited,session));
    const archived = reviseProgram(saved,[{items:[]}],date);
    const after = roundTrip(updateExercise(archived,move.id,{mode:'time'}));
    assert.equal(after.sessions[0].plannedItems[0].exercise.machineStep,4);
    assert.equal(after.sessions[0].rows[0].actual.weightLb,16);
  }
  for (const name of ['懸吊','單手懸吊','毛巾懸吊']) {
    const move = names(base,name);
    const card = {...createPlanItem(move,'h',base),weightBasis:'weighted',externalUnit:'lb',sets:[working('s',5,30,'lb','weighted')]};
    const days = [{items:[card]}];
    assert.throws(()=>updateExercise(reviseProgram(base,days,date),move.id,{mode:'time'}),/只記秒數/);
    assert.throws(()=>reviseProgram(updateExercise(base,move.id,{mode:'time'}),days,date),/只記秒數/);
  }
});

test('器械採本身單位與級距，兩個方向都不受舊啞鈴區影響', () => {
  const base = createState(date), kb = names(base,'壺鈴擺盪');
  for (const [zone,unit,step] of [['lb','kg',4],['kg','lb',5]]) {
    const state = updateExercise(base,kb.id,{equipmentZone:zone,weightBasis:'machine',machineUnit:unit,machineStep:step});
    const card = createPlanItem(names(state,kb.name),'kb',state);
    assert.deepEqual(card.loadEquipment,{id:kb.id,unit,step});
    card.sets = [working('s',16,5,unit,'machine')];
    const next = roundTrip(reviseProgram(state,[{items:[card]}],date));
    assert.equal(startSession(next,1,date).plannedItems[0].exercise.machineUnit ?? 'kg',unit);
    assert.ok(exportPlan(next).includes('16 '+unit));
  }
});

test('同族衝突、倒序與無歷史只保留可證實的來源，已標記自訂照常進階', () => {
  const base = createState(date);
  const row = names(base,'反向划船'), bar = names(base,'EZ 槓彎舉');
  for (const move of [row,bar]) {
    const occupant = {...move,id:move.id+'-b',name:'我的動作'};
    const real = {...move};
    delete real.equipmentOrigin;
    for (const catalog of [[real,occupant],[occupant,real]]) {
      for (const entry of catalog) assert.equal(libraryEquipmentId(entry,catalog),null);
      if (move === bar) assert.ok(catalog.every(entry=>unknownBarWeight(entry,catalog)));
      else {
        assert.ok(catalog.every(entry=>!planEquipmentChoices(entry,{},catalog).weighted));
        const session = {rows:[{id:'r',exercise:real,target:{},actual:{}}]};
        assert.throws(()=>setRowRackPosition(session,'r',3,catalog),/找不到/);
      }
      const marked = {...occupant,customLibraryId:true};
      delete marked.equipmentOrigin;
      assert.equal(libraryEquipmentId(real,[marked,real]),real.id);
      assert.equal(unknownBarWeight(marked,[marked,real]),false);
    }
    delete occupant.equipmentOrigin;
    for (const catalog of [[real,occupant],[occupant,real]]) {
      assert.equal(libraryEquipmentId(real,catalog),move.id);
      assert.equal(libraryEquipmentId(occupant,catalog),null);
      assert.equal(unknownBarWeight(occupant,catalog),false);
    }
  }
  for (const marked of [false,true]) {
    const kb = names(base,'壺鈴擺盪');
    const move = {...kb, name:'我的單手重量', equipmentZone:'kg', ...(marked?{customLibraryId:true}:{})};
    delete move.equipmentOrigin;
    const state = {...base,exercises:base.exercises.map(e=>e.id===kb.id?move:e)};
    const card = createPlanItem(move,'kb',state);
    card.sets = [working('s',16,5,'kg','dumbbell')];
    card.progression = {role:'main',overrides:{failCount:1}};
    const planned = reviseProgram(state,[{items:[card]}],date);
    const session = startSession(planned,1,date);
    session.rows = session.rows.map(r=>updateRow(r,{value:5,rpe:7},true));
    session.ended = true;
    const result = currentProgression(roundTrip(saveSession(planned,session)),1,'kb',date).result;
    assert.deepEqual(result.choices.map(c=>[c.sets[0].weight,c.sets[0].value,!!c.manual]),marked ? [[16,6,false],[18,5,true]] : []);
  }
});

test('舊器械與單卡器材各自建立 PR、單側最佳、歷史圖及週報，換級距沿用同口徑', () => {
  for (const name of ['T 槓划船','單手屈肘壺鈴行走']) {
    let state = createState(date);
    const move = names(state,name);
    state = updateExercise(state,move.id,{mode:'seconds',weightBasis:'machine'});
    for (const [i,load] of [10,15,20].entries()) {
      const card = createPlanItem(names(state,name),'c'+i,state);
      if (card.loadEquipment) card.loadEquipment.step = i===1 ? 5 : 2.5;
      card.sets = [working('s'+i,load,5,'kg','machine')];
      state = reviseProgram(state,[{items:[card]}],date);
      if (!i) state = updateExercise(state,move.id,{mode:move.mode});
      const session = startSession(state,1,date);
      session.rows = session.rows.map(row=>updateRow(row,{value:5,rpe:7},true));
      session.ended=true;
      state=roundTrip(saveSession(state,session));
    }
    const records=personalRecords(state.sessions), sides=move.unilateral?2:1;
    assert.deepEqual(state.sessions.map(s=>records.get(s.id).size),[0,0,sides]);
    const stats=statistics(state.sessions);
    assert.equal(stats.best.length,2*sides);
    const series=historyCharts(state.sessions).find(c=>c.exerciseId===move.id).series;
    assert.deepEqual(series.map(s=>s.points.map(p=>p.value)),sides===1?[[10],[15,20]]:[[5],[5],[5,5],[5,5]]);
    if (move.unilateral) {
      assert.deepEqual(stats.sides.map(s=>s.sets),[1,1,2,2]);
      assert.match(exportWeekly(state,date,date),/單顆壺鈴）.*左組數 2/);
    }
  }
});

test('同場同器材的兩種單位各留圖點，公斤卡可由備份取回原始磅數', () => {
  const base = createState(date);
  const row = names(base,'T 槓划船'), hold = names(base,'懸吊');
  const cards = [['kg',15],['lb',45]].map(([unit,load],i) => {
    const card = createPlanItem(row,'tbar-'+unit,base);
    card.loadEquipment.unit = unit;
    card.sets = [working('w'+i,load,5,unit,'machine')];
    return card;
  });
  cards.push({id:'hang',exerciseId:hold.id,weightBasis:'weighted',externalUnit:'kg',
    sets:[{id:'w2',value:30,weight:7.77,weightLb:17.125,warmup:false}]});
  const state = roundTrip(reviseProgram(base,[{items:cards}],date));
  const session = startSession(state,1,date);
  session.rows = session.rows.map(r => updateRow(r,{value:r.target.value,rpe:7},true));
  session.ended = true;
  const after = roundTrip(saveSession(state,session));
  const actual = after.sessions[0].rows.at(-1).actual;
  assert.deepEqual([actual.weight,actual.weightLb,actual.weightUnit,actual.inputWeightBasis],[7.77,17.125,undefined,undefined]);
  const charts = historyCharts(after.sessions);
  const points = charts.find(chart=>chart.exerciseId === row.id).series.map(line => [line.unit,line.points[0].value]);
  assert.deepEqual(points,[['kg',15],['lb',45]]);
  assert.equal(statistics(after.sessions).best.filter(best=>best.exerciseId === row.id).length,2);
});

test('單卡改器材單位保留熱身、其他日及原始磅數，計秒照 P518 加秒數', () => {
  let state = createState(date);
  const move = names(state,'壺鈴擺盪'), hang = names(state,'懸吊');
  const kettle = createPlanItem(move,'kb',state.exercises);
  kettle.loadEquipment = { ...kettle.loadEquipment, unit:'lb', step:3 };
  kettle.sets = [working('work',17.125,8,'lb','machine'), {...working('warm',10.125,5,'lb','machine'),warmup:true}];
  const second = createPlanItem(move,'other',state.exercises);
  const timed = { ...createPlanItem(hang,'hang',state.exercises), weightBasis:'weighted', externalUnit:'lb',
    sets:[working('hold',5,30,'lb','weighted')] };
  state = reviseProgram(state,[{items:[kettle,timed]},{items:[second]}],date);
  const session = startSession(state,1,date);
  session.rows = session.rows.map(row => updateRow(row,{value:row.target.value,rpe:8},true));
  session.ended = true;
  state = roundTrip(saveSession(state,session));
  assert.equal(currentProgression(state,1,'hang',date).result.choices[0].sets[0].value, 35);
  assert.match(exportPlan(state), /單顆壺鈴（lb）[^\n]*17\.125 lb/);
  assert.match(exportWeekly(state,date,date), /額外負重 5 lb × 30 秒/);
  const days = structuredClone(currentProgram(state).days);
  const card = days[0].items[0];
  applyCardPrescription(days[0].items, card, move, { weightBasis:'machine', loadEquipment:{id:card.loadEquipment.id,unit:'kg'},
    sets:card.sets.map(set => set.warmup ? set : working(set.id,16,8,'kg','machine')) },'old-warm');
  const next = roundTrip(reviseProgram(state,days,date));
  const [warm,work] = currentProgram(next).days[0].items;
  assert.deepEqual([warm.sets[0].weightLb,warm.loadEquipment.unit,work.sets[0].weight,work.loadEquipment.step], [10.125,'lb',16,undefined]);
  assert.deepEqual(next.sessions,state.sessions);
  assert.deepEqual(currentProgram(next).days[1],currentProgram(state).days[1]);
  const invalid = structuredClone(days);
  invalid[0].items[1].sets[0] = working('work',16,8,'lb','machine');
  assert.throws(() => reviseProgram(next,invalid,date), /磅數/);
  assert.equal(planExercise(move,work).machineStep,undefined);
  const edited = roundTrip(updateExercise(next, hang.id, {mode:'steps'}));
  assert.equal(edited.sessions[0].plannedItems[1].exercise.mode,'seconds');
  assert.throws(() => reviseProgram(edited,[{items:[{...timed,id:'new-hold'}]}],date));
});

test('壺鈴三種動作依單位取獨立庫存，磅數、歷史快照與備份往返正確', () => {
  const base = createState(date);
  base.schemaVersion = 20;
  base.profile.kettlebellWeights = { kg: [12, 16, 20], lb: [30, 35, 40] };
  const exercises = ['壺鈴擺盪', '單手屈肘壺鈴行走', '壺鈴倒提走', 'T 槓划船'];
  const cards = exercises.map((name, i) => {
    const card = createPlanItem(names(base, name), 'card' + i, base);
    const unit = i === 0 ? 'lb' : 'kg';
    card.loadEquipment.unit = unit;
    card.progression = { role: 'main', overrides: { failCount: 1 } };
    card.sets = [working('set' + i, unit === 'lb' ? 35 : 16, 5, unit, 'machine')];
    return card;
  });
  let state = reviseProgram(base, [{items: cards}], date);
  const session = startSession(state, 1, date);
  const stock = item => item.progression.equipment.weights;
  assert.deepEqual(session.plannedItems.map(stock), [[30,35,40], [12,16,20], [12,16,20], undefined]);
  session.rows = session.rows.map(row => updateRow(row, {value: 5, rpe: 6}, true));
  session.ended = true;
  state = roundTrip(saveSession(state, session));
  const result = currentProgression(state, 1, 'card0', date).result;
  assert.deepEqual(result.choices.filter(c => c.load > 35).map(c => [c.load, c.sets[0].weightLb, c.sets[0].inputWeightBasis]), [[40, 40, 'machine']]);
  state.profile.kettlebellWeights.lb = [];
  const next = startSession(state, 1, date);
  assert.equal(stock(next.plannedItems[0]), undefined);
  assert.deepEqual(stock(roundTrip(state).sessions.at(-1).plannedItems[0]), [30,35,40]);
  for (const invalid of [{kg:[16,16],lb:[]}, {kg:[-1],lb:[]}, {kg:[]}, {kg:[],lb:[12,8]}, {kg:[],lb:[],oz:[]}]) {
    assert.throws(() => roundTrip({...state, profile:{...state.profile, kettlebellWeights:invalid}}));
  }
  assert.throws(() => roundTrip({...state, schemaVersion:19}));
  const badSnapshot = structuredClone(state);
  badSnapshot.sessions.at(-1).plannedItems[3].progression.equipment.weights = [10, 20];
  assert.throws(() => roundTrip(badSnapshot));
});

test('三種內建壺鈴在新卡、加做與舊課表都用壺鈴，重開保留歷史與原磅數', () => {
  const base = createState(date);
  const moves = base.exercises.filter(move=>move.name.includes('壺鈴'));
  assert.equal(moves.length, 3);
  const oldCards = moves.map((move,i) => ({
    id:'old-'+i, exerciseId:move.id, stockUnit:i===0?'kg':'lb', independentWeightUnits:true,
    restSeconds:137, sets:[{id:'kg-'+i,value:10,weight:12,stockUnit:'kg',rpe:null,warmup:false},
      {id:'lb-'+i,value:8,...nativeWeightFields(17.125,'lb','dumbbell'),stockUnit:'lb',rpe:null,warmup:false}]
  }));
  base.schemaVersion = 21;
  currentProgram(base).days = [{day:1,items:oldCards}];
  let source = roundTrip(base);
  const session = startSession(source,1,date);
  session.rows[0] = updateRow(session.rows[0], {value:10}, true);
  source = saveSession(source,{...session,ended:true});
  const previous = structuredClone(source);
  const adopted = initializeActivePlan(source,date);
  assert.deepEqual(source,previous);
  assert.deepEqual(adopted.programs.slice(0,-1),source.programs);
  assert.deepEqual(adopted.sessions,source.sessions);
  assert.equal(initializeActivePlan(adopted,date),adopted);
  const stored = roundTrip(adopted);
  for (const [i,move] of moves.entries()) {
    const card = currentProgram(stored).days[0].items[i];
    const defaults = createPlanItem(move,'new',stored);
    assert.equal(defaults.loadEquipment.id,card.loadEquipment.id);
    assert.equal(card.restSeconds,137);
    assert.equal(card.loadEquipment.unit,i===0?'kg':'lb');
    assert.deepEqual(card.sets.map(set=>[set.weight,set.weightLb,set.stockUnit]),oldCards[i].sets.map(set=>[set.weight,set.weightLb,set.stockUnit]));
    const added = addExtraRows(startSession(stored,1,date),move,1,stored);
    assert.equal(added.rows.at(-1).exercise.loadEquipment.id,card.loadEquipment.id);
  }
});

test('未設定壺鈴庫存時提供兩份預設，明確的空庫存和自訂重量原樣保存', () => {
  assert.deepEqual(kettlebellWeights({},'kg'),[8,12,16,20,24,28,32]);
  assert.deepEqual(kettlebellWeights({},'lb'),[18,26,35,44,53,62,70]);
  const profile={kettlebellWeights:{kg:[],lb:[17.125]},equipmentZones:{kg:[10],lb:[13]}};
  assert.deepEqual(kettlebellWeights(profile,'kg'),[]);
  const pounds=kettlebellWeights(profile,'lb');
  pounds.push(37);
  assert.deepEqual(profile.kettlebellWeights.lb,[17.125]);
});
