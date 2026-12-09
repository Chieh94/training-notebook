import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addExtraRows, createPlanItem, createState, currentProgram, currentProgression, deleteSession, exportWeekly, previousExercise, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
import { progressionDefaults } from '../src/progression.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { fixtureState, WEEK } from './fixtures.mjs';

function enable(state, date = WEEK, overrides = {}) {
  const days = structuredClone(currentProgram(state).days);
  days[0].items[0].progression = { role: 'main', overrides };
  return reviseProgram(state, days, date);
}

function workout(state, date, rpe = 8) {
  const session = startSession(state, 1, date);
  session.rows = session.rows.map(row => updateRow(row, { rpe }, true, date + 'T01:00:00Z'));
  session.ended = true;
  return saveSession(state, session);
}

test('輕量日不影響連續達標與未完成，取消標記後依實績重算，備份保留標記', () => {
  let state = workout(enable(fixtureState()), WEEK, 8.5);
  const before = structuredClone(state.sessions[0]);
  const light = startSession(state,1,'2026-11-25');
  light.rows[0] = updateRow(light.rows[0],{rpe:6},true);
  state = parseBackup(exportJSON(saveSession(state,{...light,lightDay:true,ended:true})));
  const recent = currentProgression(state,1,'item-1','2026-11-25');
  assert.deepEqual([recent.session.id,recent.result.action,recent.result.successes],[before.id,'hold',1]);
  state = workout(state,'2026-11-27',8.5);
  const result = currentProgression(state,1,'item-1','2026-11-27').result;
  assert.deepEqual([result.action,result.successes,result.failures],['increase',2,0]);
  assert.match(exportWeekly(state,WEEK,'2026-11-28'),/本場為輕量日，不計入升降重/);
  assert.deepEqual(state.sessions[0],before);
  const corrected = { ...state.sessions[1] }; delete corrected.lightDay;
  assert.equal(currentProgression(saveSession(state,corrected),1,'item-1','2026-11-27').result.action,'hold');
});

test('新版規則首次存為 12，舊場次保留未知，新場次的規則、來源及級距備份往返', () => {
  const old = workout(fixtureState(), WEEK);
  const state = enable(old, '2026-11-24', { increment: 5 });
  assert.equal(old.schemaVersion, 5);
  assert.equal(state.schemaVersion, 12);
  const saved = workout(state, '2026-11-25');
  const imported = parseBackup(exportJSON(saved));
  assert.deepEqual(imported.sessions, saved.sessions);
  assert.deepEqual(imported.sessions[0], old.sessions[0]);
  const item = imported.sessions[1].plannedItems[0];
  assert.equal(item.progression.rule.increment, 5);
  assert.deepEqual(item.progression.overridden, ['increment']);
  assert.equal(item.progressionSince, currentProgram(imported).id);
  assert.throws(() => parseBackup(JSON.stringify({ ...imported, schemaVersion: 11 })));
  for (const tamper of [
    snap => { snap.rule.increment = 10; },
    snap => { snap.overridden = []; },
    snap => { snap.equipment.plates[0].pairs = -2; },
  ]) {
    const malformed = structuredClone(imported);
    tamper(malformed.sessions[1].plannedItems[0].progression);
    assert.throws(() => parseBackup(JSON.stringify(malformed)));
  }
  assert.match(exportWeekly(saved, WEEK, '2026-11-29'), /當時未記錄規則/);
  assert.match(exportWeekly(saved, WEEK, '2026-11-29'), /個別覆寫（加重幅度）/);
});

test('週報標明器械級距的實際來源，負值輔助按一格調整', () => {
  const state = fixtureState();
  Object.assign(state.exercises[0], { weightBasis: 'machine', machineStep: 5 });
  const shared = exportWeekly(enable(state), WEEK, WEEK);
  assert.match(shared, /器材級距 5 kg。.*規則來源：級距沿用共用器材設定/);
  const individual = exportWeekly(enable(state, WEEK, { step: 1 }), WEEK, WEEK);
  assert.match(individual, /器材級距 1 kg。.*規則來源：個別覆寫（器材級距）/);
  assert.doesNotMatch(individual, /級距沿用共用器材設定/);
  Object.assign(state.exercises[0], { weightBasis: 'added' });
  delete state.exercises[0].machineStep;
  const signed = exportWeekly(enable(state), WEEK, WEEK);
  assert.match(signed, /正值負重[^。]*則降 5–10% 或減組。負值輔助[^。]*則多一格輔助或減組/);
});

test('課表與週報跨週共用相同進度，歷史截止、補改與刪除會重新計算', () => {
  let state = workout(enable(fixtureState()), WEEK);
  state = workout(state, '2026-11-30');
  const first = currentProgression(state, 1, 'item-1', '2026-11-29');
  const second = currentProgression(state, 1, 'item-1', '2026-11-30');
  assert.equal(first.result.successes, 1);
  assert.equal(second.result.successes, 2);
  assert.equal(second.result.choices[0].sets[0].weight, 102.5);
  assert.equal(currentProgression(state, 2, 'item-2', '2026-11-30').result, null);
  assert.match(exportWeekly(state, WEEK, '2026-12-01'), /連續達標 1 次/);
  assert.doesNotMatch(exportWeekly(state, WEEK, '2026-12-01'), /連續達標 2 次/);
  assert.match(exportWeekly(state, '2026-11-30', '2026-12-01'), /102\.5 kg/);
  const corrected = structuredClone(state.sessions[0]);
  corrected.rows[0] = updateRow(corrected.rows[0], { rpe: 10 }, true);
  state = saveSession(state, corrected);
  assert.equal(currentProgression(state, 1, 'item-1', '2026-11-30').result.successes, 1);
  state = deleteSession(state, corrected.id);
  assert.equal(currentProgression(state, 1, 'item-1', '2026-11-30').result.successes, 1);
});

test('P181 A：目前處方與逐場週報依查詢日、週末認定下一場，保留原始結束狀態', () => {
  let state = workout(enable(fixtureState()), WEEK);
  const first = { ...state.sessions[0], ended: false };
  state = saveSession(state, first);
  state = workout(state, '2026-11-25');
  const second = state.sessions[1];
  // 下一場曾計次，補改清空後仍證明已開訓；該場自身照 P175 排除。
  state = saveSession(state, { ...second, rows: second.rows.map(row => updateRow(row, {}, false)) });
  const before = structuredClone(state);
  const through = date => exportWeekly(state, WEEK, date).split('## 升降重規則與進度')[1];
  const past = through('2026-11-24');
  assert.match(past, /最近同項訓練 2026-11-23。進行中/);
  assert.match(past, /項目 1 深蹲：規則 1。進行中/);
  const after = through('2026-11-25');
  assert.match(after, /最近同項訓練 2026-11-23。[^\n]*連續達標 1 次/);
  assert.match(after, /項目 1 深蹲：規則 1。[^\n]*連續達標 1 次/);
  assert.equal(currentProgression(state, 1, 'item-1', '2026-11-25').result.successes, 1);
  assert.deepEqual(state, before);

  state = enable(state, '2026-11-26', { increment: 5 });
  const changed = currentProgression(state, 1, 'item-1', '2026-11-26');
  assert.equal(changed.ongoing, false);
  assert.equal(changed.result, null);
  assert.match(through('2026-11-26'), /最近同項訓練 2026-11-23。當時處方或器材與目前不同/);

  state = deleteSession(state, second.id);
  state = workout(state, '2026-11-30');
  const pastWeek = through('2026-12-01');
  assert.match(pastWeek, /最近同項訓練 2026-11-23。進行中/);
  assert.match(pastWeek, /項目 1 深蹲：規則 \d+。進行中/);
  assert.equal(state.sessions[0].ended, false);
});

test('變更無關處方持續累計，停用再啟用可回看，實質門檻變更後需要新場次', () => {
  let state = workout(enable(fixtureState()), WEEK);
  const before = currentProgram(state).days[0].items[0].progressionSince;
  const days = structuredClone(currentProgram(state).days);
  days[0].items[0].restSeconds = 30;
  state = reviseProgram(state, days, WEEK);
  assert.equal(currentProgram(state).days[0].items[0].progressionSince, before);
  assert.equal(currentProgression(state, 1, 'item-1', WEEK).result.successes, 1);
  delete days[0].items[0].progression;
  state = enable(reviseProgram(state, days, WEEK));
  assert.notEqual(currentProgram(state).days[0].items[0].progressionSince, before);
  assert.equal(currentProgression(state, 1, 'item-1', WEEK).result.successes, 1);
  state = workout(state, '2026-11-24');
  assert.equal(currentProgression(state, 1, 'item-1', '2026-11-24').result.successes, 2);
  const defaults = progressionDefaults();
  defaults.main.successCount = 3;
  state = reviseProgram(state, currentProgram(state).days, '2026-11-25', defaults);
  assert.equal(currentProgression(state, 1, 'item-1', '2026-11-25').result, null);
});

test('全域暫停保留逐卡覆寫和歷史，暫停場次照常保存但不計入重新啟用後的連續次數', () => {
  const active = workout(enable(fixtureState(), WEEK, { increment: 5 }), WEEK);
  const program = currentProgram(active);
  const { days, progressionDefaults: defaults } = program;
  const off = reviseProgram(active, days, '2026-11-24', { ...defaults, enabled: false });
  assert.deepEqual(currentProgram(off).days, days);
  assert.equal(off.schemaVersion, 12);
  assert.equal(currentProgression(off, 1, 'item-1', '2026-11-24').result, null);
  const paused = parseBackup(exportJSON(workout(off, '2026-11-25', 10)));
  const session = paused.sessions.at(-1);
  assert.equal(session.progressionPaused, true);
  assert.equal(session.plannedItems[0].progression, undefined);
  assert.ok(session.rows.every(row => row.confirmed));
  assert.deepEqual(paused.sessions[0], active.sessions[0]);
  assert.match(exportWeekly(paused, WEEK, '2026-11-25'), /當時全域升降重已關閉/);
  const on = reviseProgram(paused, currentProgram(paused).days, '2026-11-26', defaults);
  assert.deepEqual(currentProgram(on).days, days);
  assert.equal(currentProgression(on, 1, 'item-1', '2026-11-26').result.successes, 1);
  const after = workout(on, '2026-11-27');
  const result = currentProgression(after, 1, 'item-1', '2026-11-27').result;
  assert.equal(result.successes, 2);
  assert.equal(result.choices[0].sets[0].weight, 105);
  assert.equal(startSession(after, 2, '2026-11-28').plannedItems[0].progression, undefined);
  for (const corrupt of [
    s => { delete s.sessions[1].progressionPaused; }, s => { s.sessions[0].progressionPaused = true; },
    s => { s.sessions[1].plannedItems[0].progression = s.sessions[0].plannedItems[0].progression; },
    s => { s.programs.at(-1).progressionDefaults.enabled = 'false'; }, s => { s.schemaVersion = 10; },
  ]) {
    const invalid = structuredClone(paused); corrupt(invalid);
    assert.throws(() => parseBackup(JSON.stringify(invalid)));
  }
});

test('課表換 A→B→A 分卡重算；上次成績可以對回同一個動作', () => {
  const finish = (state, day, date, id, weight) => {
    const session = startSession(state, day, date);
    session.rows = session.rows.map(row => row.itemId === id ? updateRow(row, { weight, rpe: 8 }, true) : row);
    return saveSession(state, { ...session, ended: true });
  };
  const replace = (state, move, id, date) => {
    const days = structuredClone(currentProgram(state).days);
    const previous = days[0].items[0];
    const replacement = createPlanItem(move, id);
    replacement.sets = previous.sets.map((set, i) => ({ ...set, id: id + '-set-' + i }));
    days[0].items[0] = replacement;
    return reviseProgram(state, days, date);
  };
  let state = createState(WEEK);
  const squat = state.exercises.find(move => move.name === '低背槓深蹲');
  const other = state.exercises.find(move => move.name === '硬舉');
  const [squatCard] = currentProgram(state).days[0].items;
  state = finish(state, 1, WEEK, squatCard.id, 60);
  const benchCard = currentProgram(state).days[1].items[0];
  const dayTwo = finish(state, 2, '2026-11-24', benchCard.id, 30);
  const sameCard = finish(dayTwo, 1, '2026-11-30', squatCard.id, 60);
  assert.equal(currentProgression(sameCard, 1, squatCard.id, '2026-11-30').result.successes, 2);
  state = replace(state, other, 'replacement', '2026-11-24');
  state = finish(state, 1, '2026-11-25', 'replacement', 80);
  state = replace(state, squat, 'returning', '2026-11-26');
  assert.equal(currentProgression(state, 1, 'returning', '2026-11-26').result, null);
  const returned = startSession(state, 1, '2026-11-27');
  const prior = previousExercise(state.sessions, returned, returned.plannedItems[0].exercise);
  assert.equal(prior.date, WEEK);
  assert.equal(prior.rows[0].actual.weight, 60);
  state = finish(state, 1, '2026-11-27', 'returning', 60);
  const result = currentProgression(state, 1, 'returning', '2026-11-27').result;
  assert.deepEqual([result.baseWeight, result.successes, result.failures], [60, 1, 0]);
});

test('當次只臨時加做 B，完成 B 不抵銷課表 A 未做的正式組', () => {
  let state = createState(WEEK);
  const extra = state.exercises.find(move => move.name === '胸靠划船');
  let session = addExtraRows(startSession(state, 1, WEEK), extra);
  session.rows = session.rows.map(row => row.added ? updateRow(row, { value: 8, weight: 12, rpe: 8 }, true) : row);
  state = saveSession(state, { ...session, ended: true });
  assert.equal(session.plannedItems.some(item => item.exercise.id === extra.id), false);
  const result = currentProgression(state, 1, session.plannedItems[0].id, WEEK).result;
  assert.deepEqual([result.successes, result.failures], [0, 1]);
  assert.match(exportWeekly(state, WEEK, WEEK), /胸靠划船：臨時加做，只列實績/);
});
