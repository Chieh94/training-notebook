import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { appendDrop, createState, createPlanItem, currentProgram, currentProgression, planEquipmentChoices, exportPlan, exportWeekly, formatRow, reviseProgram, rowRackPosition, saveSession, setRowRackPosition, startSession, updateExercise, updateRow } from '../src/core.mjs';
import { dumbbellWeightFields, equipmentZone, nativeWeightFields } from '../src/plates.mjs';
import { libraryEquipmentId, unknownBarWeight } from '../src/plan-equipment.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { asFormat2Backup, legacyState, legacyEquipmentRevision, legacyProgressionDefaults } from './fixtures.mjs';
import { initializeProgressionRoles } from '../src/core.mjs';

async function loadRelease(t, release, extraFiles = []) {
  const dir = await mkdtemp(join(tmpdir(), 'training-notebook-release-'));
  const files = ['core', 'storage', 'plates', 'library', 'i18n', 'i18n-app', 'i18n-settings', 'i18n-cloud', 'i18n-plan', 'exercise-figures', ...extraFiles];
  t.after(async () => {
    await Promise.all(files.map(name => rm(join(dir, name + '.mjs'), { force: true })));
    await rmdir(dir);
  });
  for (const name of files) {
    const source = execFileSync('git', ['show', release + ':src/' + name + '.mjs'], { cwd: new URL('../', import.meta.url), windowsHide: true });
    await writeFile(join(dir, name + '.mjs'), source);
  }
  return {
    oldCore: await import(pathToFileURL(join(dir, 'core.mjs'))),
    oldStorage: await import(pathToFileURL(join(dir, 'storage.mjs'))),
  };
}

async function assertImportRejectedBeforeWrite(t, oldStorage, backup) {
  const transaction = t.mock.fn(() => assert.fail('舊版拒絕新版時不應開啟資料庫交易'));
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: { open() {
    const request = { result: { transaction, close() {} } };
    queueMicrotask(() => request.onsuccess());
    return request;
  } } });
  try {
    const store = await oldStorage.openStore('previous-format-import');
    try {
      await assert.rejects(async () => store.importJSON(backup), /不支援的資料格式版本/);
      assert.equal(transaction.mock.callCount(), 0);
    } finally { store.close(); }
  } finally {
    if (previous) Object.defineProperty(globalThis, 'indexedDB', previous);
    else delete globalThis.indexedDB;
  }
}

test('fd21788 可往返原檔，首次補角色後的格式 19 在舊讀取器開交易前即拒絕', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, 'fd21788', ['rest-bell','progression','bodyweight','plan-equipment','training-groups']);
  const old = oldCore.createState('2026-12-01');
  const oldCard = old.programs[0].days[1].items[0];
  delete oldCard.progression;
  delete oldCard.progressionSince;
  const backup = oldStorage.exportJSON(old);
  assert.deepEqual(oldStorage.parseBackup(backup), parseBackup(backup));
  const upgraded = initializeProgressionRoles(parseBackup(backup), '2026-12-09');
  assert.equal(upgraded.schemaVersion, 19);
  assert.equal(currentProgram(upgraded).days[1].items[0].progression.role, 'main');
  await assertImportRejectedBeforeWrite(t, oldStorage, exportJSON(upgraded));
});

test('格式 17 備份一般開訓往返仍為 17，首次臨時接遞減升 18，舊版拒絕該備份', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, 'f02ada4', ['rest-bell','progression','bodyweight','plan-equipment']);
  const date = '2026-12-08';
  const old = oldCore.createState(date);
  old.schemaVersion = 17;
  old.profile.specialBarWeights = { 'library-biceps-02': 12.5 };
  const imported = parseBackup(oldStorage.exportJSON(old));
  const session = startSession(imported, 1, date);
  session.rows[0] = updateRow(session.rows[0], { value: 5 }, true);
  const ordinary = saveSession(imported, session);
  assert.equal(ordinary.schemaVersion, 17);
  assert.deepEqual(oldStorage.parseBackup(exportJSON(ordinary)), ordinary);
  const dropped = saveSession(ordinary, appendDrop(ordinary.sessions[0], session.rows[0].id));
  assert.equal(dropped.schemaVersion, 18);
  const backup = exportJSON(dropped);
  assert.deepEqual(parseBackup(backup), dropped);
  assert.throws(() => oldStorage.parseBackup(backup), /不支援的資料格式版本/);
  await assertImportRejectedBeforeWrite(t, oldStorage, backup);
  assert.deepEqual(oldStorage.parseBackup(oldStorage.exportJSON(ordinary)), ordinary);
  assert.deepEqual(dropped.programs, ordinary.programs);
});

test('階段一懸吊依唯一原名找回，讀舊檔維持格式，改新卡與場次才擋格式 16 舊端', async t => {
  const date = '2026-12-07';
  const source = execFileSync('git', ['show', '3096eb7:src/core.mjs'], { cwd: new URL('../', import.meta.url), windowsHide: true });
  const v1 = await import('data:text/javascript;base64,' + source.toString('base64'));
  const { oldStorage } = await loadRelease(t, '2a04bf6', ['rest-bell','progression','bodyweight','plan-equipment']);
  const old = v1.createState(date);
  old.programs[0].days[0].items[3].sets = [{ id:'s-hang', weight:-5, value:30, rpe:null, warmup:false }];
  const state = parseBackup(JSON.stringify(old));
  const move = state.exercises.find(entry => entry.id === 'exercise-4');
  assert.equal(libraryEquipmentId(move, state), 'library-forearms-04');
  assert.equal(state.schemaVersion, 5);
  assert.equal(move.equipmentOrigin, undefined);
  assert.deepEqual(Object.keys(planEquipmentChoices(move, {}, state)).sort(), ['bodyweight','weighted']);
  assert.equal(oldStorage.parseBackup(exportJSON(state)).programs[0].days[0].items[3].sets[0].weight, -5);
  const duplicate = {...move, id:'library-forearms-04'};
  for (const catalog of [[move, duplicate], [duplicate, move]]) {
    assert.equal(libraryEquipmentId(move, catalog), null);
    assert.equal(libraryEquipmentId(duplicate, catalog), null);
  }
  const custom = {...move,customLibraryId:true};
  assert.equal(libraryEquipmentId(custom,[custom]),null);
  const days = structuredClone(currentProgram(state).days);
  Object.assign(days[0].items[3], {weightBasis:'weighted',externalUnit:'kg'});
  days[0].items[3].sets[0].weight = 5;
  const next = reviseProgram(state,days,date);
  assert.equal(next.schemaVersion,17);
  let session = startSession(next,1,date);
  session.rows = session.rows.map(row => updateRow(row,{value:30},true));
  const saved = parseBackup(exportJSON(saveSession(next,session)));
  assert.equal(saved.sessions[0].plannedItems[3].exercise.equipmentOrigin,'library-forearms-04');
  assert.equal(saved.programs[0].days[0].items[3].sets[0].weight,-5);
  const format17 = exportJSON(saved);
  assert.throws(() => oldStorage.parseBackup(format17), /不支援的資料格式版本/);
  await assertImportRejectedBeforeWrite(t, oldStorage, format17);
  const renamed = updateExercise(state,move.id,{name:'我的握力練習'});
  assert.equal(renamed.schemaVersion,17);
  assert.equal(libraryEquipmentId(parseBackup(exportJSON(renamed)).exercises.find(e=>e.id===move.id),renamed),'library-forearms-04');
});

test('格式 16 舊器械可往返舊版，缺單卡級距時不升降重、不採認新重量，仍可進階次數或減組', async t => {
  const {oldCore, oldStorage} = await loadRelease(t, 'e6f88e3', ['rest-bell','progression','bodyweight','plan-equipment']);
  const date = '2026-12-07';
  const base = oldCore.createState(date);
  const kb = base.exercises.find(m => m.name === '壺鈴擺盪');
  // This release could explicitly write an ordinary machine card, even if the shared mode later went back to reps.
  const seconds = oldCore.updateExercise(base, kb.id, {mode:'seconds', weightBasis:'machine', machineStep:2.5});
  for (const explicit of [true, false]) {
    const card = {id:'old', exerciseId:kb.id, ...(explicit ? {weightBasis:'machine'} : {}),
      progression:{role:'main', overrides:{failCount:1}}, sets:[1,2].map(i => ({id:'s'+i,value:5,weight:16,warmup:false}))};
    const old = oldCore.updateExercise(oldCore.reviseProgram(seconds, [{items:[card]}], date), kb.id, {mode:'reps'});
    let state = parseBackup(oldStorage.exportJSON(old));
    state = reviseProgram(state, currentProgram(state).days, date);
    assert.deepEqual(oldStorage.parseBackup(exportJSON(state)), state);
    function run(source, reps, load) {
      const session = startSession(source, 1, date);
      session.rows = session.rows.map(row => updateRow(row, {value:reps, weight:load, rpe:7}, true));
      session.ended = true;
      const saved = parseBackup(exportJSON(saveSession(source, session)));
      return currentProgression(saved, 1, 'old', date).result;
    }
    assert.deepEqual(run(state,5,16).choices, []);
    assert.deepEqual(run(state,5,20).choices, []);
    const deload = run(state,1,16);
    assert.equal(deload.choices.length,1);
    assert.equal(deload.choices[0].sets.length,1);
    const days = structuredClone(currentProgram(state).days);
    days[0].items[0].progression = {role:'accessory', overrides:{}};
    days[0].items[0].sets.forEach(s => { s.value = 8; });
    const reps = run(reviseProgram(state,days,date),8,16);
    assert.equal(reps.action, 'reps');
    assert.ok(reps.choices[0].sets.every(set => set.value === 9 && set.weight === 16));
    assert.throws(() => reviseProgram(state,[{items:[{...card, id:'new', weightBasis:'machine'}]}],date), /動作設定/);
  }
});

test('前版改名以完整 ID 的場次找回，讀檔保留原資料，實際編輯才補記來源', async t => {
  const {oldCore, oldStorage} = await loadRelease(t, 'f85805c', ['rest-bell','progression','bodyweight']);
  const date = '2026-12-07';
  let old = oldCore.createState(date);
  const moves = ['反向划船','EZ 槓彎舉','壺鈴擺盪'].map(name => old.exercises.find(m=>m.name === name));
  const cards = moves.map((move,i) => ({id:'c'+i,exerciseId:move.id,sets:[{id:'s'+i,value:5,weight:i?40:null,warmup:false}]}));
  old = oldCore.reviseProgram(old, [{items:cards}], date);
  const session = oldCore.startSession(old,1,date);
  session.rows = session.rows.map(row=>oldCore.updateRow(row,{value:5,rpe:7},true));
  session.ended=true;
  old = oldCore.saveSession(old,session);
  for (const move of moves) old = oldCore.updateExercise(old,move.id,{name:'我的'+move.name});
  const state = parseBackup(oldStorage.exportJSON(old));
  assert.deepEqual(state,old);
  const [row,ez,kb] = moves.map(m=>state.exercises.find(e=>e.id===m.id));
  assert.deepEqual(Object.keys(planEquipmentChoices(row,{},state.exercises)).sort(), ['bodyweight','weighted']);
  assert.equal(unknownBarWeight(ez, state),true);
  assert.equal(createPlanItem(kb,'new', state).loadEquipment.id,kb.id);
  const edited = updateExercise(state,kb.id,{note:'確認'});
  assert.equal(edited.exercises.find(e=>e.id===kb.id).equipmentOrigin,kb.id);
  assert.equal(libraryEquipmentId(row,structuredClone(state)),row.id);
  assert.deepEqual(edited.sessions,old.sessions);
});

test('f85805c 的舊卡原樣續練；首次寫入新的懸吊掛重或單端掛片才升格式 16', async t => {
  const { oldCore, oldStorage } = await loadRelease(t,'f85805c',['rest-bell','progression','bodyweight']);
  const date = '2026-12-07';
  const old = oldStorage.parseBackup(JSON.stringify(asFormat2Backup(legacyState(date))));
  assert.equal(old.exercises.filter(move => move.weightBasis === 'added').length,19);
  const byName = name => old.exercises.find(move => move.name === name).id;
  const card = (id, name, weights, basis) => ({ id, exerciseId:byName(name), ...(basis ? {weightBasis:basis} : {}),
    sets:weights.map((w,i) => ({id:id+i,value:30,weight:w,rpe:null,warmup:false})) });
  const signed = card('hang','懸吊',[-5,0,null,5]);
  const squat = card('squat','低背槓深蹲',[null],'dumbbell');
  Object.assign(squat.sets[0],dumbbellWeightFields(17.125,'lb'));
  const timers = ['棒式','側棒式','L 坐撐','跳繩','原地彈跳'].map((name,i) => {
    const timer = card('timer'+i,name,[null],'dumbbell');
    Object.assign(timer.sets[0],dumbbellWeightFields(17.125,'lb'));
    return timer;
  });
  const previous = oldCore.reviseProgram(old,[{items:[signed,squat,...timers]}],date);
  const restored = parseBackup(oldStorage.exportJSON(previous));
  const unchanged = reviseProgram(restored,currentProgram(restored).days,date);
  assert.equal(unchanged.schemaVersion,previous.schemaVersion);
  assert.deepEqual(oldStorage.parseBackup(exportJSON(unchanged)),unchanged);
  const session = startSession(unchanged,1,date);
  assert.deepEqual(session.plannedItems[0].sets.map(s => s.weight),[-5,0,null,5]);
  assert.ok(session.plannedItems.slice(2).every(c => c.exercise.mode === 'seconds' && c.sets[0].weightLb === 17.125));
  session.rows = session.rows.map(row => updateRow(row,{value:30},true));
  const saved = parseBackup(exportJSON(saveSession(unchanged,session)));
  assert.deepEqual(saved.sessions[0].rows.map(r => r.target.weight),session.rows.map(r => r.target.weight));
  for (const fresh of [card('bad','低背槓深蹲',[10],'dumbbell'),card('bad','反向划船',[5],'added')]) {
    assert.throws(() => reviseProgram(saved,[{items:[fresh]}],date), /動作設定/);
  }
  const weighted = card('weighted','懸吊',[null],'weighted');
  weighted.externalUnit = 'lb';
  Object.assign(weighted.sets[0],nativeWeightFields(5,'lb','weighted'));
  const singleEnd = card('plates','T 槓划船',[10],'machine');
  singleEnd.loadEquipment = {id:byName('T 槓划船'),unit:'kg'};
  for (const fresh of [weighted,singleEnd]) {
    const days = [{items:[fresh]}];
    assert.throws(() => oldCore.reviseProgram(saved,days,date),/動作設定/);
    const changed = reviseProgram(saved,days,date);
    assert.equal(changed.schemaVersion,16);
    const json = exportJSON(changed);
    assert.deepEqual(parseBackup(json),changed);
    assert.deepEqual(changed.sessions,saved.sessions);
    assert.throws(() => oldStorage.parseBackup(json),/不支援的資料格式版本/);
    assert.throws(() => parseBackup(exportJSON({...changed,schemaVersion:15})));
  }
});

test('9a6e28c 可雙向讀寫原格式 14，確認新器材才升到 15 並防止舊版覆寫', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '9a6e28c', ['rest-bell', 'progression', 'bodyweight']);
  let baseline = oldCore.createState('2026-12-01');
  const cardFor = (name, id) => oldCore.createPlanItem(baseline.exercises.find(move => move.name === name), id);
  const pull = cardFor('反手引體向上', 'pull');
  Object.assign(pull, { weightBasis: 'assisted', assistanceMachine: { unit: 'lb', step: 5 } });
  const dip = cardFor('雙槓撐體（三頭）', 'dip');
  baseline = oldCore.reviseProgram(baseline, [{ day: 1, items: [pull, dip] }], '2026-12-01');
  const restored = parseBackup(oldStorage.exportJSON(baseline));
  currentProgression(restored, 1, 'dip', '2026-12-02');
  const unchanged = reviseProgram(restored, currentProgram(restored).days, '2026-12-02');
  assert.equal(unchanged.schemaVersion, 14);
  assert.deepEqual(oldStorage.parseBackup(exportJSON(unchanged)), unchanged);
  const days = structuredClone(currentProgram(unchanged).days);
  days[0].items[1].availableAssistance = {};
  const oldEdit = oldCore.reviseProgram(baseline, days, '2026-12-02');
  assert.equal(oldCore.currentProgram(oldEdit).days[0].items[1].availableAssistance, undefined);
  const changed = reviseProgram(unchanged, days, '2026-12-03');
  assert.equal(changed.schemaVersion, 15);
  assert.deepEqual(parseBackup(exportJSON(changed)), changed);
  assert.throws(() => oldStorage.parseBackup(exportJSON(changed)), /不支援的資料格式版本/);
  assert.throws(() => parseBackup(exportJSON({ ...changed, schemaVersion: 14 })), /不支援的資料格式版本/);
});

test('d4cb6b1 可讀寫原格式 13，首次儲存反手引體的單卡機台設定才升到 14', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, 'd4cb6b1', ['rest-bell', 'progression', 'bodyweight']);
  let baseline = oldCore.createState('2026-12-01');
  const move = baseline.exercises.find(entry => entry.name === '反手引體向上');
  const card = oldCore.createPlanItem(move, 'chin');
  card.weightBasis = 'weighted';
  card.externalUnit = 'lb';
  baseline = oldCore.reviseProgram(baseline, [{ day: 1, items: [card] }], '2026-12-01');
  const restored = parseBackup(oldStorage.exportJSON(baseline));
  currentProgression(restored, 1, 'chin', '2026-12-02');
  assert.equal(restored.schemaVersion, 13);
  assert.deepEqual(oldStorage.parseBackup(exportJSON(restored)), baseline);
  const days = structuredClone(currentProgram(restored).days);
  const work = days[0].items[0];
  delete work.externalUnit;
  work.weightBasis = 'assisted';
  work.assistanceMachine = { unit: 'lb', step: 5 };
  assert.throws(() => oldCore.reviseProgram(baseline, days, '2026-12-02'), /動作設定不完整/);
  const next = reviseProgram(restored, days, '2026-12-02');
  assert.equal(next.schemaVersion, 14);
  assert.deepEqual(parseBackup(exportJSON(next)), next);
  assert.throws(() => oldStorage.parseBackup(exportJSON(next)), /不支援的資料格式版本/);
});

test('59bbd03 開啟與預覽保留格式 12，首次儲存引體單卡負重後舊版拒絕覆寫', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '59bbd03', ['rest-bell', 'progression']);
  const old = oldCore.createState('2026-12-01');
  const restored = parseBackup(oldStorage.exportJSON(old));
  const days = structuredClone(currentProgram(restored).days);
  const card = days[1].items.find(entry => entry.exerciseId === 'exercise-6');
  startSession(restored, 2, '2026-12-02');
  currentProgression(restored, 2, card.id, '2026-12-02');
  assert.deepEqual(oldStorage.parseBackup(exportJSON(restored)), old);
  card.weightBasis = 'weighted';
  const changed = reviseProgram(restored, days, '2026-12-02');
  assert.equal(changed.schemaVersion, 13);
  assert.deepEqual(parseBackup(exportJSON(changed)), changed);
  assert.throws(() => oldStorage.parseBackup(exportJSON(changed)), /不支援的資料格式版本/);
});

test('ba42bf5 備份保留原場次與規則；新場次採用新版門檻，格式 12 防止舊版覆寫', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, 'ba42bf5', ['rest-bell','progression']);
  const date = '2026-12-03';
  let old = oldCore.createState(date);
  const days = structuredClone(oldCore.currentProgram(old).days);
  const card = days[0].items[0];
  for (const set of card.sets) set.weight = 60;
  days[0].items[1].progression.overrides = { increment:5, easyRpe:7 };
  old = oldCore.reviseProgram(old, days, date);
  const first = oldCore.startSession(old, 1, date, 'old');
  for (const row of first.rows.filter(row => row.itemId === card.id)) { row.confirmed = true; row.actual.rpe = 8; }
  old = oldCore.saveSession(old, { ...first, ended:true });
  const restored = parseBackup(oldStorage.exportJSON(old));
  assert.deepEqual(restored,old);
  assert.equal(currentProgression(restored,1,card.id,date).result,null);
  const next = startSession(restored,1,'2026-12-04','new');
  const [main,custom,aux] = next.plannedItems.map(item=>item.progression.rule);
  assert.deepEqual([main.easyRpe,main.repeatRpe,main.maxSteps,aux.topRpe],[8,8.5,2,9]);
  assert.deepEqual([custom.increment,custom.easyRpe],[5,7]);
  for (const row of next.rows.filter(row=>row.itemId === card.id)) { row.confirmed = true; row.actual.rpe = 8; }
  const saved = parseBackup(exportJSON(saveSession(restored,{...next,ended:true})));
  assert.equal(saved.schemaVersion,12);
  assert.deepEqual(saved.programs,old.programs);
  assert.deepEqual(saved.sessions[0],old.sessions[0]);
  assert.deepEqual(saved.sessions.map(s=>s.plannedItems[0].progression.version),[1,2]);
  const result = currentProgression(saved,1,card.id,'2026-12-04').result;
  assert.deepEqual([result.successes,result.choices[0].load],[1,62.5]);
  const report = exportWeekly(saved,date,'2026-12-05');
  assert.match(report,/連續達標 1／2 次，維持處方/);
  assert.match(report,/可選最多 2 階/);
  assert.throws(()=>oldStorage.parseBackup(exportJSON(saved)),/不支援的資料格式版本/);
  for (const corrupt of [
    state => {state.schemaVersion=11;},
    state => {state.sessions[1].plannedItems[0].progression.rule.maxSteps=3;},
    state => {delete state.sessions[1].plannedItems[0].progression.rule.preferredIncreasePct;},
    state => {state.sessions[0].plannedItems[0].progression.version=2;},
  ]) {
    const copy=structuredClone(saved); corrupt(copy);
    assert.throws(()=>parseBackup(JSON.stringify(copy)));
  }
  const customDays = structuredClone(currentProgram(restored).days);
  customDays[0].items[1].progression.overrides = { repeatRpe:7.5, increment:5 };
  const narrow = oldCore.reviseProgram(restored, customDays, date);
  const nextSession = startSession(narrow,1,'2026-12-05');
  const [unrelated,privateCard] = nextSession.plannedItems;
  assert.deepEqual([unrelated.progression.rule.easyRpe,unrelated.progression.rule.repeatRpe],[8,8.5]);
  assert.deepEqual([privateCard.progression.rule.easyRpe,privateCard.progression.rule.repeatRpe],[7,7.5]);
  nextSession.rows[0].confirmed = true; nextSession.rows[0].actual.rpe = 7;
  const withNewSession = parseBackup(exportJSON(saveSession(narrow,nextSession)));
  const revision = reviseProgram(withNewSession,currentProgram(withNewSession).days,'2026-12-06');
  const pinned = currentProgram(parseBackup(exportJSON(revision))).days[0].items[1];
  assert.deepEqual(pinned.progression.overrides,{ easyRpe:7, repeatRpe:7.5, increment:5 });
});

test('正式前版既有課表與私有肩推覆寫可原樣匯入，全域暫停的資料會阻止舊版覆寫', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '9f78e74', ['rest-bell', 'progression']);
  const date = '2026-12-06';
  let old = oldCore.createState(date);
  const days = structuredClone(oldCore.currentProgram(old).days);
  days[3].items[1].progression = { role: 'main', overrides: { increment: 1 } };
  old = oldCore.reviseProgram(old, days, date);
  const imported = parseBackup(oldStorage.exportJSON(old));
  assert.deepEqual(imported, old);
  assert.deepEqual(currentProgram(imported).days[3].items[1].progression.overrides, { increment: 1 });
  const fresh = createState(date);
  assert.throws(() => oldStorage.parseBackup(exportJSON(fresh)), /不支援的資料格式版本/);
  assert.deepEqual(oldStorage.parseBackup(exportJSON(imported)), imported);
  const program = currentProgram(imported);
  const disabled = reviseProgram(imported, program.days, date, { ...program.progressionDefaults, enabled: false });
  assert.throws(() => oldStorage.parseBackup(exportJSON(disabled)), /不支援的資料格式版本/);
  assert.deepEqual(parseBackup(exportJSON(disabled)), disabled);
});

test('正式前版 93d9548 保留原資料，拒絕重存格式 9 的規則或格式 10 的器械原始磅數', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '93d9548', ['rest-bell']);
  const date = '2026-12-05';
  const initial = oldCore.createState(date);
  const legacy = oldStorage.exportJSON(initial);
  const withRules = reviseProgram(initial, currentProgram(initial).days, date, legacyProgressionDefaults());
  const machine = initial.exercises.find(exercise => exercise.weightBasis === 'machine');
  const withPounds = updateExercise(initial, machine.id, { machineUnit: 'lb', machineStep: 5 });
  for (const [state, version] of [[withRules, 9], [withPounds, 10]]) {
    const json = exportJSON(state);
    assert.equal(parseBackup(json).schemaVersion, version);
    assert.throws(() => oldStorage.parseBackup(json), /不支援的資料格式版本/);
  }
  assert.equal(oldStorage.exportJSON(initial), legacy);
});

test('1573989 未填磅制級距的格式 10 備份可原樣讀回，週報與新場次均停用重量調整', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '1573989', ['rest-bell', 'progression']);
  const date = '2026-12-05';
  let old = oldCore.createState(date);
  const id = old.exercises.find(move => move.weightBasis === 'machine').id;
  old = oldCore.updateExercise(old, id, { machineUnit: 'lb' });
  const sets = [{ value: 5, weight: null, warmup: false }];
  old = oldCore.reviseProgram(old, [{ items: [{ id: 'slot', exerciseId: id, progression: { role: 'main' }, sets }] }], date);
  const first = oldCore.startSession(old, 1, date);
  const actual = { value: 5, rpe: 7, ...dumbbellWeightFields(40, 'lb'), weightUnit: 'lb', inputWeightBasis: 'machine' };
  first.rows[0] = oldCore.updateRow(first.rows[0], actual, true);
  first.ended = true;
  old = oldCore.saveSession(old, first);
  const restored = parseBackup(oldStorage.exportJSON(old));
  assert.deepEqual(restored.sessions, old.sessions);
  assert.equal(restored.sessions[0].plannedItems[0].progression.equipment.step, 2.5);
  const annotated = updateExercise(restored, id, { note: '靠墊二格', restSeconds: 75 });
  const move = annotated.exercises.find(move => move.id === id);
  assert.deepEqual([move.note, move.restSeconds, move.machineUnit, move.machineStep], ['靠墊二格', 75, 'lb', undefined]);
  assert.throws(() => updateExercise(annotated, id, { machineUnit: 'lb' }), /級距/);
  assert.throws(() => updateExercise(annotated, id, { machineStep: null }), /級距/);
  const second = startSession(annotated, 1, date);
  second.rows[0] = updateRow(second.rows[0], actual, true);
  second.ended = true;
  const next = parseBackup(exportJSON(saveSession(annotated, second)));
  const report = exportWeekly(next, date, date);
  assert.match(report, /級距未設定/);
  assert.doesNotMatch(report, /2\.5 lb|可選處方/);
  assert.deepEqual(next.sessions[0], old.sessions[0]);
});

test('3154c83 在訓練中從磅切到公斤的舊紀錄沿用實際公斤，開訓設定不能代表最後使用分區', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '3154c83', ['rest-bell']);
  let state = oldCore.createState('2026-12-01');
  const move = state.exercises.find(exercise => exercise.name === '上斜啞鈴臥推');
  state = oldCore.updateExercise(state, move.id, { equipmentZone: 'lb' });
  const session = oldCore.startSession(state, 2, '2026-12-02');
  state = oldCore.updateExercise(state, move.id, { equipmentZone: 'kg' });
  const index = session.rows.findIndex(row => row.exercise.id === move.id);
  session.rows[index] = oldCore.updateRow(session.rows[index], { weight: 12, value: 5 }, true);
  session.ended = true;
  const imported = parseBackup(oldStorage.exportJSON(oldCore.saveSession(state, session)));
  const row = imported.sessions[0].rows[index];
  assert.equal(row.exercise.equipmentZone, 'lb');
  assert.equal(row.actual.weight, 12);
  assert.match(formatRow(row), /^12 kg/);
});

test('3154c83 可重存 25 lb 課表；12.25 lb 須用格式 8，後續處理逐組槓位仍保留格式 8', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '3154c83', ['rest-bell']);
  const date = '2026-12-02';
  let state = oldCore.createState(date);
  const days = structuredClone(currentProgram(state).days);
  const db = state.exercises.find(move => move.name === '上斜啞鈴臥推');
  const set = days[1].items.find(item => item.exerciseId === db.id).sets[0];
  Object.assign(set, dumbbellWeightFields(25, 'lb'));
  state = reviseProgram(state, days, date);
  assert.equal(state.schemaVersion, 5);
  let legacy = oldStorage.parseBackup(exportJSON(state));
  const oldDays = structuredClone(oldCore.currentProgram(legacy).days);
  oldDays[0].items[0].sets[0].value = 9;
  legacy = oldCore.reviseProgram(legacy, oldDays, date);
  const restored = parseBackup(oldStorage.exportJSON(legacy));
  const oldSet = currentProgram(restored).days[1].items.find(item => item.exerciseId === db.id).sets[0];
  assert.equal(oldSet.weightLb, undefined);
  assert.equal(oldSet.weight, 11.34);
  assert.match(exportPlan(restored), /上斜啞鈴臥推[^\n]*25 lb/);

  Object.assign(set, dumbbellWeightFields(12.25, 'lb'));
  state = reviseProgram(state, days, date);
  const json = exportJSON(state);
  assert.equal(state.schemaVersion, 8);
  assert.match(exportPlan(parseBackup(json)), /上斜啞鈴臥推[^\n]*12\.25 lb/);
  assert.throws(() => oldStorage.parseBackup(json), /不支援的資料格式版本/);
  assert.throws(() => parseBackup(JSON.stringify({ ...state, schemaVersion: 7 })), /不支援的資料格式版本/);

  const rack = state.exercises.find(move => move.name === '反向划船（正手）');
  Object.assign(set, dumbbellWeightFields(null, 'lb'));
  days[0].items[0].exerciseId = rack.id;
  days[0].items[0].sets[0].rackPosition = 4;
  state = reviseProgram(state, days, date);
  assert.equal(state.schemaVersion, 8);
  state = updateExercise(state, rack.id, { name: '反向划船自訂' });
  assert.equal(state.schemaVersion, 8);
  const session = startSession(state, 1, date);
  session.rows[0] = updateRow(session.rows[0], { value: 5 }, true);
  assert.equal(saveSession(state, session).schemaVersion, 8);
});

test('與正式版 72bceb8 互讀：舊版編輯動作、帶入上次、加組，再由新版重開保持分區及公斤數', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '72bceb8b85499bf9c1b0002090c85410f17bbe06');
  const fromPrevious = parseBackup(oldStorage.exportJSON(oldCore.createState('2026-12-01')));
  assert.deepEqual(fromPrevious.profile.plates, createState('2026-12-01').profile.plates);
  assert.equal(equipmentZone(fromPrevious.exercises.find(move => move.name === '上斜啞鈴臥推')), 'lb');

  const zones = { squat: [20, 10, 5, 2.5], bench: [25, 15], kg: [12], lb: [25] };
  fromPrevious.profile.equipmentZones = zones;
  const move = fromPrevious.exercises.find(ex => ex.name === '上斜啞鈴臥推');
  move.equipmentZone = 'lb';
  const first = startSession(fromPrevious, 2, '2026-12-02');
  const index = first.rows.findIndex(row => row.exercise.id === move.id);
  const actual = { ...dumbbellWeightFields(25.01, 'lb'), value: 7, rpe: 8 };
  first.rows[index] = updateRow(first.rows[index], actual, true);
  const newBackup = exportJSON(saveSession(fromPrevious, first));

  let legacy = oldStorage.parseBackup(newBackup);
  legacy = oldCore.updateExercise(legacy, move.id, { restSeconds: 90 });
  let second = oldCore.startSession(legacy, 2, '2026-12-03');
  const row = second.rows[index];
  const previous = oldCore.previousExercise(legacy.sessions, second, row.exercise).byRowId.get(row.id);
  second.rows[index] = oldCore.updateRow(row, previous.actual, false);
  second.rows[index] = oldCore.updateRow(second.rows[index], {}, true);
  second = oldCore.addSetToItem(second, row.itemId, legacy);
  const addedIndex = second.rows.findIndex(entry => entry.itemId === row.itemId && entry.added);
  assert.equal(second.rows[addedIndex].actual.weight, null);
  second.rows[addedIndex] = oldCore.updateRow(second.rows[addedIndex], { weight: 12, value: 6 }, true);

  const reopened = parseBackup(oldStorage.exportJSON(oldCore.saveSession(legacy, second)));
  assert.equal(reopened.schemaVersion, 5);
  assert.deepEqual(reopened.profile.equipmentZones, zones);
  const edited = reopened.exercises.find(ex => ex.id === move.id);
  assert.equal(edited.equipmentZone, 'lb');
  assert.equal(edited.restSeconds, 90);
  for (const session of reopened.sessions) assert.deepEqual(session.rows[index].actual, actual);
  assert.equal(reopened.sessions[1].rows[addedIndex].actual.weight, 12);
  assert.match(formatRow(reopened.sessions[0].rows[index]), /25\.01 lb/);
  assert.match(exportWeekly(reopened, '2026-12-03', '2026-12-03'), /25\.01 lb/);

  const oldSession = legacy.sessions[0];
  oldSession.rows[index] = oldCore.updateRow(oldSession.rows[index], { weight: 12 });
  const overwritten = parseBackup(oldStorage.exportJSON(oldCore.saveSession(legacy, oldSession)));
  assert.equal(overwritten.sessions[0].rows[index].actual.weightLb, 25.01);
  assert.match(formatRow(overwritten.sessions[0].rows[index]), /26\.46 lb/);
});

test('1a3afe7 與新版互讀未覆寫器材及休息的格式 5，遇到任一覆寫的格式 6 會拒絕匯入', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '1a3afe7d119f33c50c31bf64b0515588dae858a3');
  const oldState = oldCore.createState('2026-12-01');
  const state = parseBackup(oldStorage.exportJSON(oldState));
  assert.equal(state.schemaVersion, 5);
  assert.deepEqual(currentProgram(state), oldCore.currentProgram(oldState));

  const draft = structuredClone(currentProgram(state).days);
  draft[0].items[0].sets[0].value = 12;
  const revised = reviseProgram(state, draft, '2026-12-02');
  const oldCopy = oldStorage.parseBackup(exportJSON(revised));
  assert.equal(oldCopy.schemaVersion, 5);
  const expected = structuredClone(draft);
  for (const day of expected) for (const item of day.items) for (const set of item.sets) set.rpe = null;
  assert.deepEqual(oldCore.currentProgram(oldCopy).days, expected);
  const oldDraft = structuredClone(oldCore.currentProgram(oldCopy).days);
  oldDraft[0].items[0].sets[0].weight = 100;
  const reopened = parseBackup(oldStorage.exportJSON(oldCore.reviseProgram(oldCopy, oldDraft, '2026-12-03')));
  assert.deepEqual(currentProgram(reopened).days, oldDraft);

  for (const override of [{ weightBasis: 'dumbbell' }, { restSeconds: 0 }]) {
    const plan = structuredClone(currentProgram(reopened).days);
    Object.assign(plan[0].items[0], override);
    const previous = override.weightBasis ? legacyEquipmentRevision(reopened, plan, 6, '2026-12-03') : reopened;
    const backup = exportJSON(reviseProgram(previous, plan, '2026-12-03'));
    const restored = parseBackup(backup);
    assert.equal(restored.schemaVersion, 6);
    assert.deepEqual(currentProgram(restored).days, plan);
    assert.throws(() => oldStorage.parseBackup(backup), /不支援的資料格式版本/);
  }
});

test('449bbed 的格式 6 反向划船沿用整場架位，首次記逐組孔位才升 7，舊版拒絕匯入', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '449bbed916f753c270d485e86ce5a6a15bb1acf7');
  let legacy = oldCore.createState('2026-12-03');
  const move = legacy.exercises.find(ex => ex.name === '反向划船（正手）');
  const days = structuredClone(oldCore.currentProgram(legacy).days);
  const item = days[0].items[0];
  item.exerciseId = move.id;
  item.restSeconds = 120;
  legacy = oldCore.reviseProgram(legacy, days, '2026-12-03');
  let original = oldCore.startSession(legacy, 1, '2026-12-03');
  original = oldCore.setRackPosition(original, item.id, 8);
  original.rows[0] = oldCore.updateRow(original.rows[0], { value: 6 }, true);
  legacy = oldCore.saveSession(legacy, original);

  const imported = parseBackup(oldStorage.exportJSON(legacy));
  assert.deepEqual(oldStorage.parseBackup(exportJSON(imported)), { ...legacy, profile: { ...legacy.profile, trainingGoal: '' } });
  const training = startSession(imported, 1, '2026-12-04');
  assert.equal(rowRackPosition(training, training.rows[1]), 8);
  let edited = setRowRackPosition(training, training.rows[0].id, 4);
  edited = setRowRackPosition(edited, edited.rows[1].id, null);
  edited.rows[0] = updateRow(edited.rows[0], { value: 7 }, true);
  const backup = exportJSON(saveSession(imported, edited));
  assert.throws(() => oldStorage.parseBackup(backup), /不支援的資料格式版本/);
  const restored = parseBackup(backup);
  assert.equal(restored.schemaVersion, 7);
  assert.deepEqual(restored.sessions[0], legacy.sessions[0]);
  const last = restored.sessions.at(-1);
  assert.deepEqual(last.rows.slice(0, 3).map(row => rowRackPosition(last, row)), [4, null, 8]);
});

test('P157 週報排除自動清 RPE 的日期，保留同日或另日的手動改課日期', () => {
  const legacy = createState('2026-11-29');
  currentProgram(legacy).days[0].items[0].sets[0].rpe = 8;
  const trainingDate = '2026-12-01';
  const session = startSession(legacy, 1, trainingDate);
  session.rows[0] = updateRow(session.rows[0], { weight: 80 }, true);
  const restored = parseBackup(exportJSON(saveSession(legacy, session)));
  assert.equal(restored.programs.length, legacy.programs.length + 1);
  assert.equal(restored.schemaVersion, legacy.schemaVersion);
  assert.doesNotMatch(exportWeekly(restored, trainingDate, trainingDate), /本週課表改動日期/);

  const days = structuredClone(currentProgram(restored).days);
  days[0].items[0].sets[0].value += 1;
  for (const editDate of [trainingDate, '2026-12-02']) {
    const edited = reviseProgram(restored, days, editDate);
    assert.ok(exportWeekly(edited, trainingDate, editDate).includes(`本週課表改動日期：${editDate}。`));
  }
});

test('P151 與 3724dc2 雙向讀寫格式 5、6、7，保留舊計畫、歷史及週報', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '3724dc28517ce1426f70994bbb1d314c79db6609');
  const oldDate = '2026-12-01', newDate = '2026-12-02';
  for (const version of [5, 6, 7]) {
    await t.test(`格式 ${version}`, () => {
      let legacy = oldCore.createState(oldDate);
      const squat = {
        id: 'squat', exerciseId: legacy.exercises[0].id,
        sets: [{ id: 'squat-1', value: 5, weight: 80, rpe: 8, warmup: false }],
      };
      if (version >= 6) squat.restSeconds = 90;
      const items = [squat];
      if (version === 7) {
        const move = legacy.exercises.find(exercise => exercise.name === '反向划船（正手）');
        items.push({ id: 'rack', exerciseId: move.id,
          sets: [{ id: 'rack-1', value: 8, weight: null, rpe: null, warmup: false, rackPosition: 4 }] });
      }
      legacy = oldCore.reviseProgram(legacy, [{ items }], oldDate);
      const original = oldCore.startSession(legacy, 1, oldDate);
      original.rows[0] = oldCore.updateRow(original.rows[0], { rpe: 9 }, true);
      legacy = oldCore.saveSession(legacy, original);
      const oldReport = oldCore.exportWeekly(legacy, oldDate, oldDate);

      let state = parseBackup(oldStorage.exportJSON(legacy));
      assert.equal(state.schemaVersion, version);
      assert.deepEqual(state, { ...legacy, profile: { ...legacy.profile, trainingGoal: '' } });
      const report = exportWeekly(state, oldDate, oldDate);
      for (const section of [/^## 本週 \d[\s\S]*?(?=^## 體重與備註|^## 統計)/m, /^## 統計[\s\S]*?(?=^## 結尾提問|^## 希望得到的回饋)/m]) {
        // 舊版週報結尾另有提問，新版沒有，統計取到最後。
        assert.equal(report.match(section)?.[0].trimEnd() ?? report.slice(report.search(/^## 統計/m)).trimEnd(), oldReport.match(section)[0].trimEnd());
      }
      state.profile.trainingGoal = '提升臥推重量';
      for (const invalid of [false, 'false']) {
        const malformed = structuredClone(legacy);
        malformed.sessions[0].planIncludesRpe = invalid;
        assert.throws(() => parseBackup(JSON.stringify(malformed)), /計畫組快照/);
      }
      const oldSession = state.sessions[0];
      state = saveSession(state, structuredClone(oldSession));
      assert.deepEqual(state.sessions[0], legacy.sessions[0]);
      const draft = currentProgram(state).days;
      const revised = reviseProgram(state, draft, newDate);
      assert.deepEqual(revised.programs.slice(0, -1), legacy.programs);
      for (const item of currentProgram(revised).days[0].items) {
        assert.ok(item.sets.every(set => set.rpe === null));
      }
      assert.equal(revised.schemaVersion, version);
      assert.deepEqual(oldStorage.parseBackup(exportJSON(revised)), revised);

      // 使用仍含目標 RPE 的舊課表直接開訓，不需先編輯課表。
      const next = startSession(state, 1, newDate);
      for (const item of next.plannedItems) assert.ok(item.sets.every(set => set.rpe === null));
      assert.ok(next.rows.every(row => row.target.rpe === null && row.actual.rpe === null));
      next.rows[0] = updateRow(next.rows[0], { rpe: 7.5 }, true);
      state = saveSession(state, next);
      assert.deepEqual(state.programs.slice(0, legacy.programs.length), legacy.programs);
      const savedPlans = structuredClone(state.programs);
      state = saveSession(state, next);
      assert.deepEqual(state.programs, savedPlans);
      const olderClient = oldStorage.parseBackup(exportJSON(state));
      assert.deepEqual(olderClient, state);
      assert.equal(olderClient.schemaVersion, version);
      assert.deepEqual(olderClient.sessions[0], oldSession);
      const reopened = structuredClone(olderClient.sessions[1]);
      reopened.notes = '由舊版補寫';
      const edited = oldCore.saveSession(olderClient, reopened);
      const restored = parseBackup(oldStorage.exportJSON(edited));
      assert.deepEqual(restored, edited);
      assert.equal(restored.profile.trainingGoal, '提升臥推重量');
      const mixedReport = exportWeekly(restored, newDate, newDate);
      const [older, newer] = mixedReport.split('### ' + newDate + ' 訓練一');
      assert.match(older, /計畫（含目標 RPE）/);
      assert.match(older, /\| 80 kg × 5 下＠8 \| 80 kg × 5 下＠9 \|/);
      assert.doesNotMatch(newer, /目標 RPE/);
      assert.match(newer, /\| 80 kg × 5 下 \| 80 kg × 5 下＠7\.5 \|/);
    });
  }
});

test('d1c9d4f 可繼續讀原資料，首次寫入雙記法的格式 21 在舊端交易前拒絕', async t => {
  const {oldCore,oldStorage} = await loadRelease(t,'d1c9d4f',['i18n-exercises','rest-bell','progression','bodyweight','plan-equipment','training-groups']);
  const old = oldCore.createState('2026-12-10');
  const current = parseBackup(oldStorage.exportJSON(old));
  assert.equal(current.schemaVersion,old.schemaVersion);
  const days=structuredClone(currentProgram(current).days);
  const card=days.flatMap(day=>day.items).find(item=>current.exercises.find(move=>move.id===item.exerciseId)?.mode==='steps');
  const {switchPlanWalk}=await import('../src/card-measures.mjs');
  switchPlanWalk(card,'steps','distance');
  const upgraded=reviseProgram(current,days,'2026-12-10');
  const backup=exportJSON(upgraded);
  assert.equal(upgraded.schemaVersion,21);
  assert.deepEqual(parseBackup(backup),upgraded);
  await assertImportRejectedBeforeWrite(t,oldStorage,backup);
  assert.deepEqual(oldStorage.parseBackup(oldStorage.exportJSON(old)),old);
});
