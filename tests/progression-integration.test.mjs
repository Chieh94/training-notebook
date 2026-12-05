import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentProgram, currentProgression, deleteSession, exportWeekly, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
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

test('規則首次存為 9，舊場次保留未知，新場次的規則、來源及級距備份往返', () => {
  const old = workout(fixtureState(), WEEK);
  const state = enable(old, '2026-11-24', { increment: 5 });
  assert.equal(old.schemaVersion, 5);
  assert.equal(state.schemaVersion, 9);
  const saved = workout(state, '2026-11-25');
  const imported = parseBackup(exportJSON(saved));
  assert.deepEqual(imported.sessions, saved.sessions);
  assert.deepEqual(imported.sessions[0], old.sessions[0]);
  const item = imported.sessions[1].plannedItems[0];
  assert.equal(item.progression.rule.increment, 5);
  assert.deepEqual(item.progression.overridden, ['increment']);
  assert.equal(item.progressionSince, currentProgram(imported).id);
  assert.throws(() => parseBackup(JSON.stringify({ ...imported, schemaVersion: 8 })));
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

test('變更無關處方持續累計，停用再啟用或變更實質門檻後需要新場次', () => {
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
  assert.equal(currentProgression(state, 1, 'item-1', WEEK).result, null);
  state = workout(state, '2026-11-24');
  assert.equal(currentProgression(state, 1, 'item-1', '2026-11-24').result.successes, 1);
  const defaults = progressionDefaults();
  defaults.main.successCount = 3;
  state = reviseProgram(state, currentProgram(state).days, '2026-11-25', defaults);
  assert.equal(currentProgression(state, 1, 'item-1', '2026-11-25').result, null);
});
