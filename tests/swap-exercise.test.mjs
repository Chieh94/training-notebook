import assert from 'node:assert/strict';
import test from 'node:test';
import * as core from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { restAfterRow, setNumber } from '../src/training-groups.mjs';
import { remainingDropSets } from '../src/session-card-settings.mjs';

const validateDocument = state => parseBackup(JSON.stringify(state));
const DATE = '2026-12-01', LATER = '2026-12-08';
const AT = '2026-12-01T10:00:00.000Z';
const moveOf = (state, name) => state.exercises.find(move => move.name === name);
function plan(state, mutate) {
  const days = structuredClone(core.currentProgram(state).days);
  mutate(days);
  return core.reviseProgram(state, days, DATE, core.currentProgram(state).progressionDefaults);
}
function base() {
  return plan(core.initializeActivePlan(core.createState(DATE), DATE), days => {
    for (const item of days[0].items) for (const set of item.sets) set.value = 5;
    const squat = days[0].items[0];
    for (const set of squat.sets) set.weight = 100;
  });
}
const confirm = (session, id, actual = {}) => ({ ...session, rows: session.rows.map(row => row.id === id
  ? core.updateRow(row, { ...row.actual, ...actual }, true, AT) : row) });
function swapped({ doneFirst = false, to = '腿推' } = {}) {
  const state = base();
  let session = core.startSession(state, 1, DATE, 'session-a');
  const item = session.plannedItems[0];
  if (doneFirst) session = confirm(session, session.rows.find(row => row.itemId === item.id).id);
  const next = core.swapExercise(session, item.id, moveOf(state, to), state);
  return { state, session, item, next, swapId: next.rows.find(row => row.replaces)?.itemId };
}

test('改做只換還沒做的組，新的組接在原卡後面、算進計畫，原本的組不算未完成', () => {
  const { session, item, next, swapId } = swapped({ doneFirst: true });
  const sets = item.sets.length;
  assert.equal(next.rows.filter(row => row.itemId === swapId).length, sets - 1);
  assert.equal(next.rows.filter(row => row.replacedBy === swapId).length, sets - 1);
  const before = core.sessionSummary(session), after = core.sessionSummary(next);
  assert.deepEqual([after.planned, after.incomplete, after.added], [before.planned, before.incomplete, 0]);
  const last = next.rows.findLastIndex(row => row.itemId === item.id);
  assert.equal(next.rows[last + 1].itemId, swapId);
  assert.equal(next.rows[last + 1].actual.value, 5);
  assert.equal(next.rows[last + 1].actual.weight, null);
  assert.deepEqual(remainingDropSets(next, item.id), []);
  assert.equal(setNumber(next.rows, next.rows[last + 1]), 1);
  const rest = restAfterRow(next, next.rows.find(row => row.confirmed));
  assert.equal(rest.nextRowId, next.rows[last + 1].id);
});

test('做完改做的組算完成、不算加做；加做一組照算加做', () => {
  const { state, next, swapId } = swapped();
  let done = next;
  for (const row of next.rows.filter(row => row.itemId === swapId)) done = confirm(done, row.id, { weight: 150 });
  const summary = core.sessionSummary(done);
  assert.equal(summary.actual, next.rows.filter(row => row.itemId === swapId).length);
  assert.equal(summary.added, 0);
  assert.equal(summary.planned - summary.incomplete, summary.actual);
  const more = core.addSetToItem(done, swapId, state), extra = more.rows.find(row => row.itemId === swapId && !row.replaces);
  assert.equal(core.sessionSummary(confirm(more, extra.id)).added, 1);
  assert.equal(core.removeExtraSet(more, more.rows.find(row => row.replaces).id), more);
  assert.equal(core.removeExtraSet(more, extra.id).rows.length, done.rows.length);
});

test('改回會完全還原；已做過改做的組、已結束或在組合中時不能改', () => {
  const { state, session, item, next, swapId } = swapped();
  assert.deepEqual(core.revertSwap(next, swapId), session);
  const started = confirm(next, next.rows.find(row => row.itemId === swapId).id, { weight: 150 });
  assert.equal(core.canRevertSwap(started, swapId), false);
  assert.equal(core.revertSwap(started, swapId), started);
  const ended = { ...session, ended: true };
  assert.equal(core.swapExercise(ended, item.id, moveOf(state, '腿推'), state), ended);
  assert.equal(core.swapExercise(next, item.id, moveOf(state, '腿伸展'), state), next);
  const grouped = structuredClone(session);
  grouped.plannedItems[0].group = grouped.plannedItems[1].group = 'group-1';
  Object.assign(grouped.plannedItems[0], { transitionSeconds: 0, roundRestSeconds: 60 });
  assert.equal(core.swapExercise(grouped, item.id, moveOf(state, '腿推'), state), grouped);
});

test('單側動作與遞減段一起改做，左右各一筆的組數不變', () => {
  let state = base();
  state = plan(state, days => { days[0].items[0].sets[0].dropCount = 2; });
  const session = core.startSession(state, 1, DATE, 'session-a'), item = session.plannedItems[0];
  const move = state.exercises.find(entry => entry.unilateral && entry.muscle === '臀');
  const next = core.swapExercise(session, item.id, move, state);
  assert.equal(next.rows.filter(row => row.itemId === item.id && !row.replacedBy).length, 0);
  assert.equal(next.rows.filter(row => row.replaces).length, item.sets.length * 2);
  assert.equal(core.sessionSummary(next).planned, core.sessionSummary(session).planned);
  const saved = core.saveSession(state, confirm(next, next.rows.find(row => row.replaces).id, { weight: 20 }));
  validateDocument(saved);
});

test('有上次紀錄的組不套用原本的次數，由上次紀錄帶入', () => {
  const state = base(), press = moveOf(state, '腿推');
  let earlier = core.addExtraRows(core.startSession(state, 2, DATE, 'earlier'), press, 1, state);
  earlier = confirm(earlier, earlier.rows.at(-1).id, { value: 12, weight: 140 });
  const later = core.saveSession(state, { ...earlier, ended: true });
  const session = core.startSession(later, 1, LATER, 'later');
  const next = core.swapExercise(session, session.plannedItems[0].id, press, later);
  const values = next.rows.filter(row => row.replaces).map(row => row.actual.value);
  assert.deepEqual(values, [null, ...Array(values.length - 1).fill(5)]);
  assert.equal(core.previousExercise(later.sessions, next, next.rows.find(row => row.replaces).exercise).rows[0].actual.value, 12);
});

test('用到改做才升格式，備份往返不變；舊格式或指向不符時拒絕', () => {
  const { state, session, next, swapId } = swapped();
  const plain = core.saveSession(state, confirm(session, session.rows[0].id));
  assert.ok(plain.schemaVersion < core.SWAP_VERSION);
  const saved = core.saveSession(state, confirm(next, next.rows.find(row => row.itemId === swapId).id, { weight: 150 }));
  assert.equal(saved.schemaVersion, core.SWAP_VERSION);
  validateDocument(saved);
  for (const compact of [false, true]) assert.deepEqual(parseBackup(exportJSON(saved, { compact })).sessions, saved.sessions);
  const broken = change => { const copy = structuredClone(saved); change(copy, copy.sessions[0].rows); return () => validateDocument(copy); };
  assert.throws(broken(copy => { copy.schemaVersion = 24; }));
  assert.throws(broken((copy, rows) => { for (const row of rows) delete row.replaces; }));
  assert.throws(broken((copy, rows) => { rows.find(row => row.replacedBy).replacedBy = 'missing'; }));
  assert.throws(broken((copy, rows) => { rows.find(row => row.replacedBy).confirmed = true; }));
  assert.throws(broken((copy, rows) => { for (const row of rows) { delete row.replaces; delete row.replacedBy; } rows.find(row => !row.added).replaces = swapId; }));
});

test('改做的那場不影響原動作的升降重，之後照前一場判定', () => {
  let state = base();
  const squat = core.startSession(state, 1, DATE, 'first');
  let first = squat;
  for (const row of squat.rows.filter(row => row.itemId === squat.plannedItems[0].id)) first = confirm(first, row.id, { rpe: 7 });
  state = core.saveSession(state, { ...first, ended: true });
  const itemId = squat.plannedItems[0].id;
  const before = core.currentProgression(state, 1, itemId, LATER);
  assert.equal(before.session.id, 'first');
  const session = core.startSession(state, 1, LATER, 'second');
  let next = core.swapExercise(session, itemId, moveOf(state, '腿推'), state);
  next = confirm(next, next.rows.find(row => row.replaces).id, { weight: 150 });
  state = core.saveSession(state, { ...next, ended: true });
  const after = core.currentProgression(state, 1, itemId, LATER);
  assert.equal(after.session.id, 'first');
  assert.deepEqual(after.result, before.result);
});

test('週報寫明改做與原計畫，不列成加做；PR 標示也寫改做', () => {
  const { state, next, swapId } = swapped({ doneFirst: true });
  const row = next.rows.find(entry => entry.itemId === swapId);
  const saved = core.saveSession(state, { ...confirm(next, row.id, { weight: 150 }), ended: true });
  const report = core.exportWeekly(saved, DATE, DATE);
  assert.match(report, /腿推・項目 2 第 1 組（改做）[^\n]*改做，原計畫 低背槓深蹲[^\n]*150 kg/);
  assert.match(report, /- 腿推：改做，原計畫 低背槓深蹲，只列實績。/);
  assert.match(report, /這次改做別的動作，不計入升降重。/);
  assert.doesNotMatch(report, /腿推：臨時加做/);
  assert.equal(report.match(/\| 低背槓深蹲・/g).length, 1);
  assert.match(core.recordSetLabel(saved.sessions[0], saved.sessions[0].rows.find(entry => entry.id === row.id)), /（改做）$/);
});
