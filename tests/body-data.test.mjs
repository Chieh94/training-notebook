import test from 'node:test';
import assert from 'node:assert/strict';
import { addExtraRows, addSetToItem, bodyweightPoints, exportWeekly, formatRow, personalRecords, reviseProgram, rowStatus, saveSession, startSession, statistics, updateExercise, updateRow, replaceZeroBodyweight, updateSessionBodyweight, usesBodyweightReference } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { asFormat3Backup, asFormat4Backup, completeDay, fixtureState, WEEK } from './fixtures.mjs';

const weigh = (id, date, value, hour = '08') => ({ id, date, value, createdAt: `${date}T${hour}:00:00Z` });

test('新徒手列以開訓日的既有量測為參考，本場覆寫、加組、清除與備份往返', () => {
  let state = completeDay(fixtureState(), 1, WEEK);
  state.sessions[0].bodyweight = 75;
  state.bodyweights = [weigh('today', WEEK, 70), weigh('future', '2026-11-24', 80)];
  state = updateExercise(state, 'squat', { weightBasis: 'bodyweight' });
  let session = startSession(state, 1, WEEK);
  assert.equal(session.bodyweight, null);
  assert.equal(session.rows[0].bodyweightReference, 75);
  assert.equal(session.rows[0].actual.weight, 75);
  assert.equal(session.rows[0].target.weight, 100);
  assert.equal(startSession(state, 1, '2026-11-22').rows[0].actual.weight, null);
  state.bodyweights.push(weigh('another', WEEK, 76, '10'));
  session = updateSessionBodyweight(session, 72.5);
  session = addSetToItem(session, session.plannedItems[0].id, state);
  session = addExtraRows(session, state.exercises[0], 1, state.sessions, state.bodyweights);
  assert.ok(session.rows.every(row => row.actual.weight === 72.5 && row.bodyweightReference === 75));
  session.rows[0] = updateRow(session.rows[0], { weight: 65, value: 5 }, true);
  assert.equal(session.rows[0].actual.weight, 72.5);
  assert.equal(rowStatus(session.rows[0]).status, 'met');
  assert.match(formatRow(session.rows[0]), /徒手 72.5 kg × 5 下/);
  state = parseBackup(exportJSON(saveSession(state, session)));
  assert.equal(state.sessions.at(-1).rows[0].bodyweightReference, 75);
  const cleared = updateSessionBodyweight(state.sessions.at(-1), null);
  assert.ok(cleared.rows.every(row => row.actual.weight === 75));
  assert.match(exportWeekly(state, WEEK, WEEK), /徒手動作的公斤數為記錄體重/);
});

test('只記秒數按明確口徑處理，舊熱身組與未標記的舊正式組保留原判讀', () => {
  let state = updateExercise(fixtureState(), 'squat', { mode: 'time', weightBasis: 'bodyweight' });
  const days = structuredClone(state.programs[0].days);
  days[0].items[0].sets[1].warmup = true;
  state = reviseProgram(state, days, WEEK);
  const session = startSession(state, 1, WEEK);
  const [first, warmup] = session.rows;
  assert.equal(first.actual.weight, null);
  assert.equal(usesBodyweightReference(warmup), false);
  assert.equal(warmup.actual.weight, 100);
  const marked = updateRow(first, { value: 30 }, true);
  assert.equal(rowStatus(marked).status, 'met');
  assert.equal(rowStatus({ ...marked, target: { ...marked.target, value: null } }).status, 'no-target');
  session.rows[0] = marked;
  const measured = updateSessionBodyweight(session, 60);
  assert.match(formatRow(measured.rows[0]), /徒手 60 kg × 30 秒/);
  assert.equal(measured.rows[1].actual.weight, 100);
  const invalidWarmup = JSON.parse(exportJSON(saveSession(state, measured)));
  invalidWarmup.sessions[0].rows[1].bodyweightReference = 60;
  assert.throws(() => parseBackup(JSON.stringify(invalidWarmup)), /重量口徑/);
  const historical = structuredClone(marked);
  delete historical.bodyweightReference;
  historical.actual.weight = 100;
  assert.equal(rowStatus(historical).status, 'unmet');
  assert.doesNotMatch(formatRow(historical), /100 kg/);
  session.rows[0] = historical;
  assert.equal(updateSessionBodyweight(session, 66).rows[0].actual.weight, 100);
  const machine = startSession(updateExercise(state, 'squat', { weightBasis: 'machine' }), 1, WEEK);
  assert.ok(machine.rows.every(row => !usesBodyweightReference(row)));
});

test('徒手 PR 與最佳依表現；無參考也能確認，首次臨時加做可帶入同日體重', () => {
  let state = fixtureState();
  const move = { ...state.exercises[0], id: 'pull', name: '引體', weightBasis: 'bodyweight' };
  state.exercises.push(move);
  for (const [kg, reps] of [[null, 8], [78, 7], [55, 9]]) {
    let session = startSession(state, 1, WEEK);
    state.bodyweights = kg === null ? [] : [weigh('weight', WEEK, kg)];
    session = addExtraRows(session, move, 1, state.sessions, state.bodyweights);
    const index = session.rows.length - 1;
    assert.equal(session.rows[index].actual.weight, kg);
    session.rows[index] = updateRow(session.rows[index], { value: reps }, true);
    state = saveSession(state, session);
  }
  const [best] = statistics(state.sessions).best;
  assert.deepEqual([best.row.actual.weight, best.row.actual.value, best.row.weightInterpretation.effectiveWeight], [55, 9, 0]);
  assert.deepEqual([...personalRecords(state.sessions).values()].map(set => set.size), [0, 0, 1]);
  assert.ok(state.sessions.every(s => s.bodyweight === null));
  assert.deepEqual(bodyweightPoints({ ...state, bodyweights: [] }), []);
  const json = JSON.parse(exportJSON(state));
  const marked = json.sessions.at(-1).rows.at(-1);
  for (const bad of [-1, '55']) {
    marked.bodyweightReference = bad;
    assert.throws(() => parseBackup(JSON.stringify(json)), /體重/);
  }
  marked.bodyweightReference = null;
  json.sessions[0].rows[0].bodyweightReference = 75;
  assert.throws(() => parseBackup(JSON.stringify(json)), /重量口徑/);
});

test('舊格式 5 客戶端回傳的徒手列只依已保存來源校正，未標記舊組保留', () => {
  let state = updateExercise(fixtureState(), 'squat', { weightBasis: 'bodyweight' });
  state.bodyweights = [weigh('reference', WEEK, 78.5)];
  const session = startSession(state, 1, WEEK);
  session.rows[0] = updateRow(session.rows[0], { value: 8 }, true);
  state = saveSession(state, session);
  const oldClient = JSON.parse(exportJSON(state));
  const saved = oldClient.sessions[0];
  saved.rows[0].actual.weight = 66;
  delete saved.rows[1].bodyweightReference;
  saved.rows[1].actual.weight = 100;
  for (const bodyweight of [null, 83]) {
    saved.bodyweight = bodyweight;
    const reread = parseBackup(JSON.stringify(oldClient));
    const [modern, legacy] = reread.sessions[0].rows;
    assert.equal(modern.actual.weight, bodyweight ?? 78.5);
    assert.equal(modern.bodyweightReference, 78.5);
    assert.equal(legacy.actual.weight, 100);
    assert.equal(usesBodyweightReference(legacy), false);
    assert.deepEqual(reread.bodyweights, state.bodyweights);
    assert.equal(reread.sessions[0].bodyweight, bodyweight);
    assert.deepEqual(parseBackup(exportJSON(reread)), reread);
  }
});

test('格式 3 升版保留舊體重精度、捷徑及既有動作', () => {
  const old = asFormat3Backup(completeDay(completeDay(fixtureState(), 1), 2));
  old.sessions[0].bodyweight = 19;
  old.sessions[1].bodyweight = 80.55;
  old.profile.shortcutEnabled = true;
  old.profile.shortcutName = '自訂 & 休息';
  const migrated = parseBackup(JSON.stringify(old));
  assert.equal(migrated.schemaVersion, 5);
  assert.deepEqual(asFormat3Backup(migrated), old);
  assert.deepEqual(migrated.bodyweights, []);
  for (const key of ['height', 'birthYear', 'sex', 'bodyFat']) assert.equal(migrated.profile[key], null);
  assert.deepEqual(parseBackup(exportJSON(migrated)), migrated);
});

test('格式 4 與 5 的身體資料驗證相同，損壞的紀錄或遺漏欄位會拒絕', () => {
  const saved = fixtureState();
  Object.assign(saved.profile, { height: 250, birthYear: 1900, sex: 'other', bodyFat: 1.5 });
  saved.bodyweights = [weigh('min', WEEK, 20), weigh('max', WEEK, 300)];
  assert.deepEqual(parseBackup(exportJSON(saved)), saved);
  for (const corrupt of [
    state => { delete state.bodyweights; }, state => { delete state.profile.height; },
    state => { state.profile.height = 300; }, state => { state.profile.birthYear = 1990.1; },
    state => { state.profile.birthYear = new Date().getFullYear() + 1; },
    state => { state.profile.sex = '男'; }, state => { state.profile.bodyFat = 0; },
    state => { state.bodyweights[1].id = 'min'; }, state => { state.bodyweights[1].date = '2026-02-30'; },
    state => { state.bodyweights[0].createdAt = '18'; }, state => { state.bodyweights[1].value = 80.55; },
    state => { state.bodyweights[0].createdAt = '2026-02-30T07:00:00Z'; },
    state => { state.bodyweights[0].value = null; }, state => { state.bodyweights[0].value = 19; },
  ]) {
    for (const state of [structuredClone(saved), asFormat4Backup(saved)]) {
      corrupt(state);
      assert.throws(() => parseBackup(JSON.stringify(state)), /備份格式不正確/);
    }
  }
});

test('P362 每天單點以當天最後有值訓練為準，沒有才取最新手動值', () => {
  const state = completeDay(completeDay(completeDay(fixtureState(), 1), 2), 3);
  state.sessions[0].bodyweight = 80;
  state.sessions[1].bodyweight = 81;
  state.sessions[2].bodyweight = null;
  state.bodyweights = [weigh('later', WEEK, 80.5, '08'), weigh('earlier', WEEK, 80.1, '06')];
  state.sessions.push({ counted: false, date: WEEK, bodyweight: 85 });
  assert.deepEqual(bodyweightPoints(state), [{ date: WEEK, value: 81, sessionId: state.sessions[1].id }]);
  state.sessions[1].bodyweight = null;
  assert.deepEqual(bodyweightPoints(state), [{ date: WEEK, value: 80, sessionId: state.sessions[0].id }]);
  state.sessions[0].bodyweight = null;
  assert.deepEqual(bodyweightPoints(state), [{ date: WEEK, value: 80.5, manualId: 'later' }]);
  state.bodyweights = state.bodyweights.filter(entry => entry.id !== 'later');
  assert.deepEqual(bodyweightPoints(state), [{ date: WEEK, value: 80.1, manualId: 'earlier' }]);
});

test('週報只新增一段身體資料，依合併的每日點取平均，保留原有逐場體重', () => {
  const state = completeDay(completeDay(fixtureState(), 1, '2026-11-30'), 2, '2026-12-01');
  state.sessions[0].bodyweight = 80.7;
  state.sessions[1].bodyweight = 81;
  state.sessions[1].notes = '握距縮短。';
  Object.assign(state.profile, { height: 175, sex: 'male', birthYear: 1990 });
  state.bodyweights = [weigh('recent', '2026-12-01', 80.5)];
  const report = exportWeekly(state, '2026-12-01', '2026-12-01');
  const start = report.indexOf('## 身體資料');
  assert.ok(start > report.indexOf('重量單位：kg'));
  assert.equal(report.slice(start, report.indexOf('## 本週')), [
    '## 身體資料', '',
    '本週體重：81 kg（12/1，最近一筆）；本週共 2 筆，平均 80.85 kg。',
    '- 2026-11-30 訓練一：體重 80.7 kg',
    '- 2026-12-01 訓練二：體重 81 kg',
    '增減重量以負數記輔助，留白代表徒手，不含體重。', '', '',
  ].join('\n'));
  assert.doesNotMatch(report.slice(report.indexOf('## 本週')), /體重 81 kg/);
  assert.match(report, /## 訓練備註\n\n- 2026-12-01 訓練二：握距縮短。\n\n## 統計/);
  assert.equal(report.match(/## 身體資料/g).length, 1);
  assert.doesNotMatch(report, /身高|性別|出生年|體脂/);
});

test('回顧舊週或週中匯出，身體資料僅使用週末和截至日較早者以前的體重', () => {
  const state = fixtureState();
  state.bodyweights = [weigh('past', '2026-11-20', 79.8), weigh('future', '2026-12-01', 80.5)];
  assert.match(exportWeekly(state, WEEK, '2026-12-05'), /本週體重：無紀錄（最近一筆 79.8 kg，11\/20）。/);
  assert.match(exportWeekly(state, '2026-12-01', '2026-11-30'), /本週體重：無紀錄（最近一筆 79.8 kg，11\/20）。/);
  assert.doesNotMatch(exportWeekly(state, '2026-11-16', '2026-11-18'), /## 身體資料|本週體重：/);
});

test('體重 0 不算紀錄：不沿用、不進週報，舊場次改用前一筆有效體重', () => {
  let state = completeDay(completeDay(fixtureState(), 1, '2026-11-23'), 2, '2026-11-25');
  state = updateExercise(state, 'squat', { weightBasis: 'bodyweight' });
  state.sessions[0].bodyweight = 84;
  state.sessions[1].bodyweight = 0;
  state.bodyweights = [weigh('zero', '2026-11-26', 0)];
  assert.deepEqual(bodyweightPoints(state).map(point => point.value), [84]);
  const session = startSession(state, 1, '2026-11-27');
  assert.equal(session.rows[0].actual.weight, 84);
  assert.doesNotMatch(exportWeekly(state, WEEK, WEEK), /體重 0 kg/);

  const broken = { ...session, bodyweight: 0, rows: session.rows.map(row => usesBodyweightReference(row)
    ? { ...row, bodyweightReference: 0, actual: { ...row.actual, weight: 0 } } : row) };
  const fixed = replaceZeroBodyweight(broken, state);
  assert.equal(fixed.bodyweight, null);
  assert.deepEqual([fixed.rows[0].bodyweightReference, fixed.rows[0].actual.weight], [84, 84]);
  assert.equal(replaceZeroBodyweight(session, state), session);
  assert.equal(replaceZeroBodyweight({ ...broken, bodyweight: 80 }, state).rows[0].actual.weight, 80);
});
