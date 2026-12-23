import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createState, currentProgram, currentProgression, deleteSession, exportWeekly, initializeProgressionRoles,
  reviseProgram, saveProgramDraft, saveSession, startSession, updateRow } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { dumbbellWeightFields } from '../src/plates.mjs';
import { legacyState, uninitializedPlan, WEEK } from './fixtures.mjs';

const asOf = '2026-11-29';
const card = (state, index = 0) => currentProgram(state).days[1].items[index];
const preview = (state, index = 0, cutoff = asOf) => currentProgression(state, 2, card(state, index).id, cutoff);
const adopt = state => initializeProgressionRoles(state, asOf);
function workout(state, date, { day = 2, rpe = 7, values = {}, ended = true, lightDay = false } = {}) {
  const session = startSession(state, day, date);
  session.rows = session.rows.map(row => updateRow(row, { rpe, ...values[row.itemId] }, true));
  if (lightDay) session.lightDay = true;
  return saveSession(state, { ...session, ended });
}
function editDay(state, change) {
  const days = structuredClone(currentProgram(state).days);
  change(days[1].items);
  return reviseProgram(state, days, WEEK);
}
const load = (state, kg) => editDay(state, items => items[0].sets.forEach(set => { set.weight = kg; }));

test('P257 首次採用補訓練二至四、六主項及其餘輔助，只新增一版並保留舊組和歷史', () => {
  let old = uninitializedPlan();
  old = workout(old, WEEK);
  currentProgram(old).days[2].items[0].sets[0].rpe = 8; // a legacy target on another training day
  const before = structuredClone(old);
  const next = adopt(old);
  assert.deepEqual(old, before);
  assert.equal(next.schemaVersion, 19);
  assert.equal(next.profile.progressionRolesInitialized, true);
  assert.equal(next.programs.length, old.programs.length + 1);
  assert.equal(currentProgram(next).effectiveDate, asOf);
  const main = new Set(['低背槓深蹲','羅馬尼亞硬舉','槓鈴臥推','硬舉','安德森前蹲','槓鈴站姿肩推']);
  for (const day of currentProgram(next).days) for (const [i, item] of day.items.entries()) {
    const prior = currentProgram(old).days[day.day - 1].items[i];
    assert.deepEqual(item.progression, { role: main.has(next.exercises.find(m => m.id === item.exerciseId).name) ? 'main' : 'accessory', overrides: {} });
    assert.equal(item.progressionSince, prior.progressionSince ?? next.currentProgramId);
    assert.deepEqual(item.sets, prior.sets);
    assert.equal(item.id, prior.id);
  }
  assert.deepEqual(next.programs.slice(0, -1), before.programs);
  assert.deepEqual(next.sessions, before.sessions);
  const stopped = editDay(next, items => { delete items[3].progression; });
  const backup = parseBackup(exportJSON(stopped));
  assert.equal(adopt(backup), backup);
  assert.equal(card(backup, 3).progression, undefined);
});

test('P257 缺全域設定採預設；已全數啟用只標記；全域關閉待實際儲存再一次補草稿', () => {
  assert.ok(currentProgram(adopt(legacyState(WEEK))).progressionDefaults);
  const fresh = createState(WEEK);
  assert.equal(fresh.schemaVersion, 19);
  assert.equal(adopt(fresh), fresh);
  const all = structuredClone(fresh);
  all.schemaVersion = 16;
  delete all.profile.progressionRolesInitialized;
  assert.deepEqual(adopt(all).programs, all.programs);
  const old = uninitializedPlan();
  currentProgram(old).progressionDefaults.enabled = false;
  assert.equal(adopt(old), old);
  const draft = structuredClone(currentProgram(old).days);
  draft[1].items[1].restSeconds = 48;
  const next = saveProgramDraft(old, draft, asOf, { ...currentProgram(old).progressionDefaults, enabled: true });
  assert.equal(draft[1].items[0].progression, undefined);
  assert.equal(old.profile.progressionRolesInitialized, undefined);
  assert.equal(next.programs.length, 2);
  assert.equal(card(next, 1).restSeconds, 48);
  assert.deepEqual(currentProgram(next).days[1].items.map(i => i.progression.role), ['main','accessory','accessory','accessory']);
  assert.deepEqual(parseBackup(exportJSON(next)), next);
  for (const [schemaVersion, value] of [[18,true],[19,false],[19,1]]) {
    assert.throws(() => parseBackup(JSON.stringify({ ...all, schemaVersion, profile:{ ...all.profile, progressionRolesInitialized: value } })));
  }
});

test('P258 兩場舊臥推成功 2、82.5 kg；啟用後第一場成功 3，週報當時規則與原始記錄保留', () => {
  let old = workout(workout(uninitializedPlan(), WEEK), '2026-11-24');
  const history = structuredClone(old.sessions);
  const next = adopt(old);
  const result = preview(next).result;
  assert.deepEqual([result.successes, result.action, result.choices[0].load], [2, 'increase', 82.5]);
  const third = workout(next, '2026-11-26');
  assert.equal(preview(third).result.successes, 3);
  assert.equal(preview(deleteSession(third, old.sessions[0].id)).result.successes, 2);
  const report = exportWeekly(next, WEEK, asOf);
  assert.match(report, /槓鈴臥推[^\n]*連續達標 2 次/);
  assert.match(report, /項目 1 槓鈴臥推：當時未啟用升降重/);
  assert.deepEqual(parseBackup(exportJSON(next)).sessions, history);
});

test('P258 75→80 及 80→75→80 都只能計最後一場，最近 75 也不能跳過', () => {
  const middle = workout(load(workout(uninitializedPlan(), WEEK), 75), '2026-11-24', { rpe: 8.5 });
  const restored = load(middle, 80);
  assert.equal(preview(adopt(restored)).result, null);
  for (const state of [restored, deleteSession(restored, middle.sessions[0].id)]) {
    const result = preview(adopt(workout(state, '2026-11-26', { rpe: 8.5 }))).result;
    assert.deepEqual([result.successes, result.action], [1, 'hold']);
  }
});

test('P258 略過其他訓練日、輕量、暫停和空場；同日依首次計次順序與截止判斷未結束', () => {
  let state = workout(uninitializedPlan(), WEEK, { ended: false });
  state = workout(state, '2026-11-24', { day: 4 });
  state = workout(state, '2026-11-25', { lightDay: true });
  const program = currentProgram(state);
  state = workout(reviseProgram(state, program.days, WEEK, { ...program.progressionDefaults, enabled: false }), '2026-11-26');
  state = reviseProgram(state, currentProgram(state).days, WEEK, program.progressionDefaults);
  state = workout(state, asOf, { ended: false });
  assert.equal(preview(adopt(state), 0, WEEK).ongoing, true);
  assert.equal(preview(adopt(state), 0, '2026-11-25').result.successes, 1);
  assert.equal(preview(adopt(state)).ongoing, true);
  const later = workout(state, asOf);
  assert.equal(preview(adopt(later)).result.successes, 3);
  const empty = structuredClone(later.sessions.at(-1));
  empty.rows = empty.rows.map(row => updateRow(row, {}, false));
  assert.equal(preview(adopt(saveSession(later, empty))).result.successes, 2);
});

test('P258 同日缺卡、換動作、每組輔助目標或器材口徑變更都中斷', () => {
  const old = workout(uninitializedPlan(), WEEK);
  const original = structuredClone(card(old));
  for (const alter of [
    items => { items[0].id = 'replacement'; },
    items => { items[0].exerciseId = items[1].exerciseId; },
    items => { items[0].sets.at(-1).value++; },
    items => { items[0].sets.pop(); },
  ]) {
    const different = workout(editDay(old, alter), '2026-11-24');
    const restored = editDay(different, items => { items[0] = structuredClone(original); });
    assert.equal(preview(adopt(restored)).result, null);
    assert.equal(preview(adopt(workout(restored, asOf))).result.successes, 1);
  }
  const reps = editDay(old, items => { items[2].sets[0].value = 10; });
  assert.equal(preview(adopt(reps), 2).result, null);
  const unit = structuredClone(old);
  unit.exercises.find(move => move.id === card(unit, 2).exerciseId).equipmentZone = 'kg';
  assert.equal(preview(adopt(unit), 2).result, null);
  const zone = structuredClone(old);
  zone.exercises.find(move => move.id === card(zone).exerciseId).equipmentZone = 'squat';
  assert.equal(preview(adopt(zone)).result, null);
});

test('P258 25 lb 輔助啟用當下選 30 lb，組序對回現有 ID，保留現行熱身與遞減設定', () => {
  const old = workout(uninitializedPlan(), WEEK, { rpe: 8 });
  const changed = editDay(old, items => {
    const sets = items[2].sets;
    for (const set of sets) set.id = 'rebuilt-' + set.id;
    sets[1].dropCount = 1;
    sets.unshift({ ...sets[0], warmup: true, id: 'new-warmup', ...dumbbellWeightFields(10, 'lb') });
  });
  const result = preview(adopt(changed), 2).result;
  assert.equal(result.successes, 1);
  const choice = result.choices.find(entry => entry.load === 30);
  assert.ok(choice);
  assert.deepEqual(choice.sets.map(s => s.id), card(changed, 2).sets.map(s => s.id));
  assert.deepEqual(choice.sets[0], card(changed, 2).sets[0]);
  assert.equal(choice.sets[2].dropCount, 1);
  assert.equal(choice.sets[2].weightLb, 30);
});

test('P258 只缺 RPE 保留累計，實績短少照計失敗；連續兩次可降載', () => {
  const first = workout(uninitializedPlan(), WEEK);
  const blank = workout(first, '2026-11-24', { rpe: null });
  assert.equal(preview(adopt(blank)).result.successes, 1);
  const short = { rpe: null, values: { [card(first).id]: { value: 3 } } };
  const incomplete = workout(blank, '2026-11-25', short);
  const one = preview(adopt(incomplete)).result;
  assert.deepEqual([one.successes, one.failures], [0, 1]);
  const two = preview(adopt(workout(incomplete, '2026-11-26', short))).result;
  assert.deepEqual([two.failures, two.action], [2, 'deload']);
});

test('P258 處方重量留白依當場實績分段，既知槓鈴總重可用今日庫存計算', () => {
  let state = load(uninitializedPlan(), null);
  const bench = card(state).id;
  for (const [date, weight] of [[WEEK,75],['2026-11-24',80],['2026-11-25',80]]) {
    state = workout(state, date, { rpe: 8.5, values: { [bench]: { weight } } });
  }
  state.profile.plates = [{ weight: 2.5, pairs: 30 }];
  const result = preview(adopt(state)).result;
  assert.deepEqual([result.successes, result.baseWeight, result.choices[0].load], [2, 80, 85]);
});

test('P258 訓練先開後存的自動清 RPE 副本，依原處方追溯啟用邊界', () => {
  const old = uninitializedPlan();
  card(old).sets[0].rpe = 8;
  const open = startSession(old, 2, WEEK);
  open.rows = open.rows.map(row => updateRow(row, { rpe: 7 }, true));
  const next = saveSession(adopt(old), { ...open, ended: true });
  assert.equal(next.programs.at(-1).autoClearedRpe, true);
  assert.equal(next.sessions[0].programId, next.programs.at(-1).id);
  assert.notEqual(next.currentProgramId, next.sessions[0].programId);
  assert.equal(preview(parseBackup(exportJSON(next))).result.successes, 1);
});

test('P258 同公斤的不同原生磅值不能合併；不同機械級距、單雙側或記錄模式均中斷', () => {
  const old = uninitializedPlan();
  for (const set of card(old, 2).sets) Object.assign(set, dumbbellWeightFields(25.001, 'lb'));
  let recorded = workout(old, WEEK);
  const other = editDay(recorded, items => {
    for (const set of items[2].sets) Object.assign(set, dumbbellWeightFields(25.002, 'lb'));
  });
  assert.equal(card(other, 2).sets[0].weight, card(recorded, 2).sets[0].weight);
  assert.equal(preview(adopt(other), 2).result, null);
  const machine = uninitializedPlan();
  card(machine).exerciseId = machine.exercises.find(move => move.name === '腿彎舉').id;
  machine.exercises.find(move => move.id === card(machine).exerciseId).machineStep = 5;
  recorded = workout(machine, WEEK);
  for (const patch of [{ machineStep: 10 }, { unilateral: true }, { mode: 'seconds' }]) {
    const different = structuredClone(recorded);
    Object.assign(different.exercises.find(move => move.id === card(different).exerciseId), patch);
    assert.equal(preview(adopt(different)).result, null);
  }
});

test('P363 超過 4 週沒練同一動作先不建議加重，別天練過或練完一次就恢復；降重不受影響', () => {
  const squat = card(createState(WEEK));
  const plan = state => load(adopt(state), 80);
  const passed = workout(plan(createState(WEEK)), '2026-11-30');
  const at = (state, date) => preview(state, 0, date).result;
  const raise = at(passed, '2026-12-28');
  assert.ok(raise.choices.length && raise.action !== 'hold');
  const paused = at(passed, '2026-12-29');
  assert.equal(paused.action, 'hold');
  assert.deepEqual(paused.choices, []);
  assert.match(paused.reason, /超過 4 週沒練/);
  assert.ok(at(workout(passed, '2026-12-29'), '2026-12-29').choices.length);

  const other = structuredClone(passed.sessions[0]);
  Object.assign(other, { id: 'other-day', day: 3, date: '2026-12-20' });
  const elsewhere = { ...passed, sessions: [...passed.sessions, other] };
  assert.ok(at(elsewhere, '2026-12-29').choices.length);
  other.rows = other.rows.map(row => ({ ...row, confirmed: false }));
  assert.deepEqual(at(elsewhere, '2026-12-29').choices, []);

  const miss = { values: { [squat.id]: { value: 1 } } };
  const failed = workout(workout(plan(createState(WEEK)), '2026-11-30', miss), '2026-12-02', miss);
  assert.equal(at(failed, '2026-12-03').action, 'deload');
  assert.equal(at(failed, '2027-02-01').action, 'deload');
});
