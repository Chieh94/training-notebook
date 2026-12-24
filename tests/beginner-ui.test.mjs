import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, createPlanItem, currentProgram, currentProgression, exportWeekly, formatRow, personalRecords, previousExercise, reviseProgram, rowStatus, saveSession, startSession, updateRow } from '../src/core.mjs';
import { inputWeightUnit, originalWeight, rowMode, switchPlanWalk, switchSessionMeasure, walkTarget } from '../src/card-measures.mjs';
import { editSessionGroup, planSessionDrops, writebackChanges, writebackDays, writebackOptions } from '../src/session-card-settings.mjs';
import { restAfterRow } from '../src/training-groups.mjs';
import { historyCharts, metricSeries } from '../src/history.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { makeRow, rowSession } from './fixtures.mjs';

const date = '2026-12-10';
function example() {
  const base = createState(date);
  const items = ['單手屈肘壺鈴行走','槓鈴臥推','腿彎舉'].map((name, index) => {
    const move = base.exercises.find(move => move.name === name);
    const item = createPlanItem(move, 'card-' + index, base);
    item.sets = [1,2].map(n => ({id:'set-' + index + '-' + n,weight:index ? 80 : 12,value:index ? 3 : 50,warmup:false}));
    return item;
  });
  return reviseProgram(base, [{items}], date);
}

test('步數、公尺的逐組目標經兩次切換與備份仍分別保留', () => {
  let state = example();
  const days = structuredClone(currentProgram(state).days), card = days[0].items[0];
  switchPlanWalk(card,'steps','distance');
  assert.deepEqual(card.sets.map(set => set.value), [null,null]);
  card.sets[0].value = 20;
  switchPlanWalk(card,'steps','steps');
  assert.deepEqual(card.sets.map(set => [set.value,set.otherWalkValue]), [[50,20],[50,null]]);
  switchPlanWalk(card,'steps','distance');
  state = reviseProgram(state,days,date);
  const copy = parseBackup(exportJSON(state));
  assert.equal(copy.schemaVersion,21);
  const session = startSession(copy,1,date);
  assert.deepEqual(session.rows.slice(0,2).map(row => [rowMode(row),walkTarget(row)]), [['distance',20],['distance',20]]);
});

test('左 50 步、右 20 公尺可獨立補記、還原、查上次及匯出週報', () => {
  let state = example(), session = startSession(state,1,date);
  const original = structuredClone(currentProgram(state));
  session.rows[0] = updateRow(session.rows[0], {value:50}, true);
  session = switchSessionMeasure(session,'card-0',session.rows[0].exercise,'walkMode','distance');
  session.rows[1] = updateRow(session.rows[1], {value:20}, true);
  session.ended = true;
  assert.deepEqual(session.rows.slice(0,2).map(row => [rowMode(row),rowStatus(row).status]), [['steps','met'],['distance','no-target']]);
  state = parseBackup(exportJSON(saveSession(state,session)));
  assert.deepEqual(currentProgram(state),original);
  const next = startSession(state,1,date), prev = previousExercise(state.sessions,next,next.rows[0].exercise);
  assert.equal(prev.byRowId.get(next.rows[0].id).actual.value,50);
  assert.equal(prev.byRowId.has(next.rows[1].id),false);
  assert.match(exportWeekly(state,date,date), /左[^\n]*50 步／右[^\n]*20 公尺/);
  const chart = historyCharts(state.sessions).find(chart => chart.exerciseId === next.rows[0].exercise.id);
  assert.deepEqual(chart.series.map(line => [line.side,line.unit,line.points[0].value]), [['left','步',50],['right','公尺',20]]);
});

test('整張行走卡只記另一種記法時不列入升降重，週報仍有實績', () => {
  let state = example(), session = startSession(state,1,date);
  session = switchSessionMeasure(session,'card-0',session.rows[0].exercise,'walkMode','distance');
  session.rows[0] = updateRow(session.rows[0],{value:15},true);
  session.ended = true; state = saveSession(state,session);
  assert.equal(currentProgression(state,1,'card-0',date).result,null);
  assert.match(exportWeekly(state,date,date), /15 公尺/);
});

test('實體器材切分區後保留已填與已確認的公斤，選磅時用原數字', () => {
  const state=example(), session=startSession(state,1,date);
  const original=session.rows[0];
  session.rows[0]=updateRow(original,{value:50},true);
  const next=switchSessionMeasure(session,original.itemId,original.exercise,'weightUnit','lb');
  assert.equal(originalWeight(original.exercise,next.rows[0].actual),'12 kg');
  assert.equal(originalWeight(original.exercise,next.rows[1].actual),'12 kg');
  assert.equal(inputWeightUnit(original.exercise,{weight:11.34,weightLb:25,stockUnit:'lb'}),'lb');
  assert.equal(parseBackup(exportJSON(saveSession(state,next))).sessions[0].rows[0].confirmed,true);
});

test('訓練中連組後維持原組與剩餘輪替，寫回分項並核對課表卡 id', () => {
  const state=example(), before=startSession(state,1,date);
  const row=before.rows.find(row => row.itemId==='card-1');
  const index=before.rows.indexOf(row);
  before.rows[index]=updateRow(row,{value:3},true);
  let next=editSessionGroup(before,'card-1','link');
  assert.deepEqual(next.rows,before.rows);
  assert.equal(restAfterRow(next,next.rows[index]).nextRowId,before.rows.find(row=>row.itemId==='card-2').id);
  const second=next.plannedItems[1].sets[1].id;
  next=planSessionDrops(next,'card-1',{[second]:2});
  const diff=(session,id)=>{ const found=writebackChanges(state,session,id,writebackOptions(state,session,id,false)); return [found.rest,found.group,found.drops.map(set=>set.id)]; };
  assert.deepEqual(diff(before,'card-1'),[false,false,[]],'沒改過就沒有可套用的項目');
  assert.deepEqual(diff(next,'card-1'),[false,true,[second]],'只列出和課表不同的項目');
  const changed=writebackDays(state,next,'card-1',false,{group:true,drops:[second]});
  assert.equal(changed[0].items[1].group,changed[0].items[2].group);
  assert.equal(changed[0].items[1].sets[1].dropCount,2);
  assert.equal(currentProgram(state).days[0].items[1].group,undefined);
  assert.match(writebackOptions(state,next,'card-1',true).reason,/草稿/);
  assert.match(writebackOptions(state,next,'extra',false).reason,/臨時加做/);
  const moved=structuredClone(currentProgram(state).days);
  moved[0].items.reverse();
  assert.match(writebackOptions(reviseProgram(state,moved,date),next,'card-1',false).groupReason,/相鄰/);
  assert.equal(editSessionGroup(next,'card-1','unlink').plannedItems[2].group,undefined);
});

test('同場總量與最高正式組重量可獨立查詢，缺重量的組保留明細', () => {
  const state=example(), session=startSession(state,1,date);
  for (const row of session.rows.filter(r=>r.itemId==='card-1')) Object.assign(row,updateRow(row,{value:3},true));
  session.ended=true;
  const chart=() => historyCharts(saveSession(state,session).sessions)[0].series[0];
  assert.equal(metricSeries(chart(),'volume').points[0].value,480);
  assert.equal(metricSeries(chart(),'highest').points[0].value,80);
  const last=session.rows.filter(r=>r.itemId==='card-1').at(-1);
  Object.assign(last,updateRow(last,{weight:null}));
  assert.equal(metricSeries(chart(),'volume').points[0].value,null);
  assert.equal(chart().points[0].rows.length,2);
});

test('舊紀錄正負重量讀作外加或輔助，留白和明填零歸為徒手且保留原值', () => {
  const base=startSession(example(),1,date).rows[0];
  for (const [weight,expected] of [[5,'外加 5 kg'],[-5,'輔助 5 kg'],[null,'徒手'],[0,'徒手']]) {
    const row={...base,exercise:{...base.exercise,loadEquipment:undefined,mode:'reps',weightBasis:'added'},actual:{weight,value:6},confirmed:true};
    const raw=structuredClone(row);
    assert.ok(formatRow(row).includes(expected));
    assert.deepEqual(row,raw);
  }
});

test('舊增減重量的 0 與留白共用徒手圖表、個人紀錄及上次欄', () => {
  const rows = [[null,6],[0,7],[-5,8],[5,9]].map(([weight,value]) =>
    makeRow({exercise:{weightBasis:'added'},actual:{weight,value},confirmed:true}));
  const history = rowSession(rows);
  const original = structuredClone(history);
  const series = historyCharts([history])[0].series.find(line => line.weightBasis === 'bodyweight');
  assert.equal(series.points[0].row.id, rows[1].id);
  assert.equal(series.points[0].isPR, false);
  assert.equal(series.points[0].value, 13);
  assert.deepEqual([...personalRecords([history]).get(history.id)], []);
  const better = makeRow({exercise:{weightBasis:'added'},actual:{weight:null,value:8},confirmed:true});
  const later = {...rowSession([better]), id:'later', date:'2099-01-01'};
  assert.deepEqual([...personalRecords([history, later]).get('later')], [better.id]);
  const bodyweightRows = rows.slice(0,2).map(() => makeRow({exercise:{weightBasis:'bodyweight'}}));
  const next = {...rowSession(bodyweightRows, date), id:'next'};
  const previous = previousExercise([history], next, bodyweightRows[0].exercise);
  assert.deepEqual(bodyweightRows.map(row => previous.byRowId.get(row.id).actual.weight), [null,0]);
  assert.deepEqual(history, original);
});
