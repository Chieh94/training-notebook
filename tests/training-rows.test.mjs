import test from 'node:test';
import assert from 'node:assert/strict';
import { addExtraRows, addSetToItem, currentProgram, exportWeekly, previousExercise, reviseProgram, rowRackPosition, rowStatus, saveSession, sessionSummary, unconfirmRow, setRowRackPosition, startSession, updateExercise, updateRow } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { legacyEquipmentRevision, farmerRows, fixtureState, legacyState, makeRow, rowSession, WEEK } from './fixtures.mjs';

test('同一動作各訓練日使用各自的器材與休息，舊紀錄及加做組沿用當場設定', () => {
  const source = fixtureState();
  const old = startSession(source, 1, WEEK);
  old.rows[0] = updateRow(old.rows[0], old.rows[0].actual, true);
  const saved = saveSession(source, old);
  const days = structuredClone(currentProgram(saved).days);
  Object.assign(days[0].items[0], { weightBasis: 'dumbbell', restSeconds: 90 });
  Object.assign(days[1].items[0], { weightBasis: 'bodyweight', restSeconds: 0 });
  const prior = legacyEquipmentRevision(saved, days, 6, WEEK);
  const revised = reviseProgram(prior, days, '2026-12-03');
  const loaded = parseBackup(exportJSON(revised));
  assert.deepEqual(loaded.sessions, saved.sessions);
  assert.deepEqual(loaded.programs[0], currentProgram(saved));
  assert.deepEqual(loaded.exercises, source.exercises);
  for (const [day, basis, rest] of [[1, 'dumbbell', 90], [2, 'bodyweight', 0], [3, 'barbell', 180]]) {
    const training = startSession(loaded, day, '2026-12-03');
    const item = training.plannedItems[0];
    assert.equal(item.exercise.weightBasis, basis);
    assert.equal(item.exercise.restSeconds, rest);
    const extra = addSetToItem(training, item.id, loaded);
    assert.ok(extra.rows.every(row => row.exercise.weightBasis === basis && row.exercise.restSeconds === rest));
    assert.equal(Object.hasOwn(extra.rows.at(-1), 'bodyweightReference'), basis === 'bodyweight');
  }
});

test('P344 取消勾選保留數字；進行中重記時間，已結束與升版前的紀錄保留原樣', () => {
  const session = startSession(fixtureState(), 1, WEEK);
  const at = '2026-11-23T10:00:00.000Z', later = '2026-11-23T10:05:00.000Z';
  const done = updateRow(session.rows[0], { value: 5, weight: 100, rpe: 8 }, true, at);
  const undone = unconfirmRow(done, false);
  assert.deepEqual([undone.confirmed, undone.confirmedAt, undone.actual], [false, null, done.actual]);
  assert.equal(updateRow(undone, {}, true, later).confirmedAt, later);
  const ended = unconfirmRow(done, true);
  assert.deepEqual([ended.confirmed, ended.confirmedAt], [false, at]);
  assert.equal(updateRow(ended, {}, true, later).confirmedAt, at);
  const old = unconfirmRow({ ...done, confirmedAt: null }, false);
  assert.deepEqual([old.confirmedBeforeTracking, updateRow(old, {}, true, later).confirmedAt], [true, null]);
});

test('儲存課表與匯入備份均拒絕無效的器材、休息秒數及有衝突的負重量', () => {
  const source = updateExercise(fixtureState(), 'squat', { weightBasis: 'added' });
  for (const patch of [{ weightBasis: 'other' }, { restSeconds: -30 }, { restSeconds: 1.5 }]) {
    const days = structuredClone(currentProgram(source).days);
    Object.assign(days[0].items[0], patch);
    assert.throws(() => reviseProgram(source, days, WEEK));
    const backup = structuredClone(source);
    backup.schemaVersion = 6;
    backup.programs[0].days = days;
    assert.throws(() => parseBackup(JSON.stringify(backup)));
  }
  const days = structuredClone(currentProgram(source).days);
  days[0].items[0].sets[0].weight = -10;
  days[0].items[0].weightBasis = 'barbell';
  const old = legacyEquipmentRevision(source, days, 6, WEEK);
  assert.throws(() => reviseProgram(old, days, WEEK), /負數/);
});

const session = (id, date, rows) => ({ ...rowSession(rows, date), id });
const squat = (value, rpe = null, options = {}) => makeRow({
  actual: { value, weight: 100, rpe }, confirmed: true, ...options,
});
const previous = (history, current) => previousExercise(history, current, current.rows[0].exercise);

test('三種反向划船的逐組架位獨立於次數、體重與外加公斤，可清除且隨備份保留', () => {
  const source = legacyState(WEEK);
  source.bodyweights.push({ id: 'weight', date: WEEK, value: 72, createdAt: WEEK + 'T08:00:00Z' });
  const names = ['反向划船', '反向划船（正手）', '反向划船（反手）'];
  const items = names.map((name, index) => ({
    id: 'row-item-' + index, exerciseId: source.exercises.find(move => move.name === name).id,
    weightBasis: index === 1 ? 'added' : 'bodyweight',
    sets: [8, 5].map((rackPosition, setIndex) => ({
      id: 'row-set-' + index + '-' + setIndex, rackPosition, value: 10 - setIndex,
      weight: index === 1 ? 5 + setIndex : null, rpe: null, warmup: false,
    })),
  }));
  const revised = reviseProgram(legacyEquipmentRevision(source, [{ items }], 7, WEEK), [{ items }], WEEK);
  assert.equal(revised.schemaVersion, 7);
  let session = startSession(revised, 1, WEEK);
  assert.deepEqual(session.rows.map(row => rowRackPosition(session, row)), [8, 5, 8, 5, 8, 5]);
  assert.deepEqual(session.rows.map(row => row.actual.weight), [72, 72, 5, 6, 72, 72]);
  session = setRowRackPosition(session, session.rows[0].id, null);
  session = setRowRackPosition(session, session.rows[2].id, 3);
  session.rows = session.rows.map(row => updateRow(row, { rpe: 8 }, true));
  const restored = parseBackup(exportJSON(saveSession(revised, session)));
  const last = restored.sessions.at(-1);
  assert.deepEqual(last.rows.map(row => rowRackPosition(last, row)), [null, 5, 3, 5, 8, 5]);
  assert.ok(last.rows.every(row => rowStatus(row).status === 'met'));
  assert.equal(currentProgram(restored).days[0].items[1].sets[0].rackPosition, 8);
  assert.match(exportWeekly(restored, WEEK, WEEK), /架位 3|槓位 3/);
  const extra = addSetToItem(last, items[1].id, restored);
  const addedRow = extra.rows.find(row => row.added);
  const edited = setRowRackPosition(extra, addedRow.id, 0);
  assert.equal(rowRackPosition(edited, edited.rows.find(row => row.id === addedRow.id)), 0);
  assert.throws(() => setRowRackPosition(session, session.rows[0].id, 1.5));
  for (const invalid of [-1, 0.5, '8']) {
    const draft = structuredClone(currentProgram(revised).days);
    draft[0].items[0].sets[0].rackPosition = invalid;
    assert.throws(() => reviseProgram(revised, draft, WEEK));
    const broken = structuredClone(restored);
    broken.sessions.at(-1).rows[1].actual.rackPosition = invalid;
    assert.throws(() => parseBackup(JSON.stringify(broken)));
  }
});

test('P83 純加一組緊接指定項目，同動作重複、空項目與自訂 id 各自保留', () => {
  const original = fixtureState();
  const set = { id: 'extra-set-1', weight: 100, value: 5, rpe: null, warmup: false };
  const state = reviseProgram(original, [{ items: [
    { id: 'first', exerciseId: 'squat', sets: [set] },
    { id: 'extra-item-1', exerciseId: 'squat', sets: [] },
    { id: 'last', exerciseId: 'squat', sets: [{ ...set, id: 'last-set' }] },
  ] }], WEEK);
  const originalSession = startSession(state, 1, WEEK);
  let training = addExtraRows(originalSession, state.exercises[0]);
  const separateId = training.rows.at(-1).itemId;
  assert.equal(separateId, 'extra-item-2');
  training = addSetToItem(training, 'first');
  training = addSetToItem(training, 'extra-item-1');
  training = addSetToItem(training, separateId);
  assert.deepEqual(training.rows.map(row => row.itemId), ['first', 'first', 'extra-item-1', 'last', separateId, separateId]);
  assert.deepEqual(training.rows.map(row => row.added), [false, true, true, false, true, true]);
  assert.deepEqual(training.rows[1].target, { weight: null, value: null, rpe: null });
  assert.deepEqual(training.plannedItems, originalSession.plannedItems);
  assert.equal(new Set(training.rows.map(row => row.id)).size, training.rows.length);
  assert.equal(new Set(training.rows.map(row => row.setId)).size, training.rows.length);
  assert.equal(originalSession.rows.length, 2);
  assert.throws(() => addSetToItem(training, 'missing'), /找不到/);
  training.rows[1] = updateRow(training.rows[1], { weight: 90, value: 5 }, true);
  assert.deepEqual(sessionSummary(training), { planned: 2, actual: 1, added: 1, incomplete: 2, unmet: 0 });
  const saved = saveSession(state, training);
  assert.deepEqual(parseBackup(exportJSON(saved)).sessions, saved.sessions);
});

test('P83 單側沿用當時動作快照，加左右兩列分開確認，計畫組數維持原值', () => {
  const state = updateExercise(fixtureState(), 'squat', { unilateral: true });
  const session = startSession(state, 1, WEEK);
  const renamed = updateExercise(state, 'squat', { name: '新名稱', unilateral: false });
  const training = addSetToItem(session, session.rows[0].itemId);
  const pair = training.rows.slice(-2);
  assert.equal(pair[0].setId, pair[1].setId);
  assert.deepEqual(pair.map(row => row.side), ['left', 'right']);
  assert.ok(pair.every(row => row.added && !row.confirmed && row.exercise.name === '深蹲'));
  for (const [count, row] of pair.entries()) {
    training.rows[session.rows.length + count] = updateRow(row, { weight: 100, value: 5 }, true);
    const { planned, incomplete, added } = sessionSummary(training);
    assert.deepEqual([planned, incomplete, added], [4, 4, (count + 1) / 2]);
  }
  const saved = saveSession(renamed, training);
  assert.deepEqual(parseBackup(exportJSON(saved)).sessions, saved.sessions);
});

test('上次四組依序對應 100×5＠8、100×5＠8.5、100×4＠9、空，保留各組實際 RPE 供參考', () => {
  const last = session('last', '2026-11-23', [squat(5, 8), squat(5, 8.5), squat(4, 9), squat(null)]);
  const current = startSession(fixtureState(), 1, '2026-11-24');
  const { byRowId, date, rows } = previous([last], current);
  assert.equal(date, last.date);
  assert.deepEqual(rows, last.rows.slice(0, 3));
  assert.deepEqual(current.rows.map(row => byRowId.get(row.id)?.actual), [
    { weight: 100, value: 5, rpe: 8 }, { weight: 100, value: 5, rpe: 8.5 },
    { weight: 100, value: 4, rpe: 9 }, undefined,
  ]);
});

test('上次跳過口徑或方式變更、全未做、熱身、未計次以及晚於本場的訓練', () => {
  const matching = session('matched', '2026-11-21', [squat(5)]);
  const current = session('current', '2026-11-25', [squat(null)]);
  const history = [
    session('later', '2026-11-26', [squat(8)]),
    session('oldest', '2026-11-20', [squat(3)]),
    session('basis', '2026-11-22', [squat(8, 7, { exercise: { weightBasis: 'dumbbell' } })]),
    matching,
    session('mode', '2026-11-23', [squat(10, 8, { exercise: { mode: 'seconds' } })]),
    session('warmup', '2026-11-24', [squat(5, 8, { warmup: true }), squat(null)]),
    { ...session('uncounted', '2026-11-24', [squat(6)]), counted: false },
  ];
  assert.equal(previous(history, current).session.id, 'matched');
  assert.equal(previous([history[0]], current), null);
});

test('同日以場次建立順序界定上次，新開的場次接在當日已存的場次後面', () => {
  const first = session('first', WEEK, [squat(5)]);
  const second = session('second', WEEK, [squat(3)]);
  const third = session('third', WEEK, [squat(2)]);
  const history = [first, second, third];
  assert.equal(previous(history, first), null);
  assert.equal(previous(history, second).byRowId.get(second.rows[0].id), first.rows[0]);
  assert.equal(previous(history, session('new', WEEK, [squat(1)])).session.id, 'third');
});

test('缺中間組不會前移，重複動作與加做列各自取原順序的那組', () => {
  const last = session('last', WEEK, [
    squat(7, 7, { warmup: true }), squat(6), squat(null),
    squat(4, 9, { itemId: 'repeat' }), squat(3, 9, { itemId: 'extra', added: true }),
  ]);
  const current = session('current', WEEK, [
    squat(null), squat(null), squat(null, null, { itemId: 'another' }),
    squat(null, null, { itemId: 'bonus', added: true }),
  ]);
  const { byRowId } = previous([last], current);
  assert.deepEqual(current.rows.map(row => byRowId.get(row.id)?.actual.value), [6, undefined, 4, 3]);
});

test('單側農夫走路從同場配對，左 24×30、右 26×30；那場缺右側就留白', () => {
  const rows = farmerRows();
  rows[1] = updateRow(rows[1], { weight: 26 });
  const last = session('last', WEEK, rows);
  const current = session('current', WEEK, farmerRows());
  const matching = previous([last], current).byRowId;
  assert.deepEqual(current.rows.map(row => matching.get(row.id).actual.weight), [24, 26]);
  const missing = session('next', WEEK, farmerRows(false));
  assert.equal(previous([last, missing], current).byRowId.get(current.rows[1].id), undefined);
});

test('沿用舊課表 100×5＠8 開訓，計畫快照與實際欄都只有重量和下數', () => {
  const state = fixtureState();
  state.programs[0].days[0].items[0].sets[0].rpe = 8;
  const session = startSession(state, 1, WEEK);
  const row = session.rows[0];
  assert.deepEqual(row.actual, { weight: 100, value: 5, rpe: null });
  assert.deepEqual(row.target, { weight: 100, value: 5, rpe: null });
  assert.equal(session.plannedItems[0].sets[0].rpe, null);
  assert.equal(state.programs[0].days[0].items[0].sets[0].rpe, 8);
  assert.equal(rowStatus(row).done, false);
});

test('開始訓練後課表另存新版，再確認舊草稿仍用開訓時的重量，不會蓋回現行課表', () => {
  const source = fixtureState();
  source.programs[0].days[0].items[0].sets[0].rpe = 8;
  const session = startSession(source, 1, WEEK);
  assert.strictEqual(saveSession(source, session), source);
  const days = structuredClone(currentProgram(source).days);
  days[0].items[0].sets[0].weight = 120;
  const changed = reviseProgram(source, days, WEEK);
  session.rows[0] = updateRow(session.rows[0], { rpe: 7 }, true);
  const restored = parseBackup(exportJSON(saveSession(changed, session)));
  assert.equal(restored.currentProgramId, changed.currentProgramId);
  assert.equal(currentProgram(restored).days[0].items[0].sets[0].weight, 120);
  assert.deepEqual(restored.sessions[0].rows[0].target, { weight: 100, value: 5, rpe: null });
  assert.deepEqual(restored.programs[0], source.programs[0]);
});

test('計畫 4、做 3 並加做 1，進度是 3／4；只完成單側兩筆是 1／2', () => {
  const both = rowSession([squat(5), squat(5), squat(5), squat(null), squat(5, null, { added: true })]);
  const leftOnly = rowSession([...farmerRows(false), ...farmerRows(false)]);
  const progress = training => {
    const { planned, incomplete } = sessionSummary(training);
    return [planned - incomplete, planned];
  };
  assert.deepEqual(progress(both), [3, 4]);
  assert.deepEqual(progress(leftOnly), [1, 2]);
});
