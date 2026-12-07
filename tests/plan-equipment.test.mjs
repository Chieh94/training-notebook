import test from 'node:test';
import assert from 'node:assert/strict';
import { addExercise, createState, createPlanItem, currentProgram, currentProgression, deleteExercise, exportPlan, exportWeekly, personalRecords, statistics, planEquipmentChoices, planExercise, reviseProgram, saveSession, setRowRackPosition, startSession, updateExercise, updateRow } from '../src/core.mjs';
import { historyCharts } from '../src/history.mjs';
import { appendLibraryExercises } from '../src/library.mjs';
import { applyCardPrescription } from '../src/bodyweight.mjs';
import { libraryEquipmentId, measureLabel, unknownBarWeight, weightBasisLabel } from '../src/plan-equipment.mjs';
import { nativeWeightFields } from '../src/plates.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';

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
  group('bodyweight weighted', 'back-03 back-16 back-17 chest-09 chest-10 triceps-08 triceps-09 triceps-10 hamstrings-12 hamstrings-13 hamstrings-14 glutes-10 calves-11 core-01 core-02 forearms-04 forearms-05 forearms-06');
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
  assert.equal(options.size, 24);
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

test('特殊器材依各卡實際級距，級距未知與特殊槓均不產生升降重量', () => {
  const base = createState(date);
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
    assert.equal(result(name,weight,4).choices[0].load,weight+4);
  }
  for (const id of ['library-biceps-02','library-quads-07','library-glutes-05']) {
    const name = base.exercises.find(m => m.id === id).name;
    assert.deepEqual(result(name,100).choices, []);
    assert.deepEqual(result(name,100,null,true).choices, []);
  }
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
  for (const [marked,expected] of [[false,0],[true,1]]) {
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
    assert.equal(result.choices.length,expected);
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
    assert.deepEqual(series.map(s=>s.points.map(p=>p.value)),sides===1?[[10],[15,20]]:[[10],[10],[15,20],[15,20]]);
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
  assert.equal(statistics(after.sessions).best.filter(best=>best.exerciseId === row.id).length,1);
});

test('單卡改器材單位保留熱身、其他日及原始磅數，計秒無次數升降重', () => {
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
  assert.equal(currentProgression(state,1,'hang',date).result.action, 'insufficient');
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
