import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, createState, exerciseInUse, personalRecords, saveSession, startSession, nextDay, updateRow, ARCHIVE_VERSION, COMPACT_ROWS_VERSION } from '../src/core.mjs';
import { exportJSON, parseBackup, validateState } from '../src/storage.mjs';
import { historyCharts } from '../src/history.mjs';
import { archivedRecordRows } from '../src/archive.mjs';
import { archivableSessions, archiveBefore, archiveOldSessions, AUTO_ARCHIVE_LIMIT, verifyArchive } from '../src/retention.mjs';

// 兩年、每週四練；第 10 週做出一次很重的深蹲（歷來最佳），之後都比它輕。
function twoYears(count = 416, start = '2024-12-02') {
  let state = createState(start), date = start;
  for (let i = 0; i < count; i++) {
    const session = startSession(state, nextDay(state), date);
    session.rows = session.rows.map((row, index) => updateRow(row, {
      value: row.target.value ?? 5,
      weight: row.exercise.weightBasis === 'bodyweight' ? null : (i === 40 ? 200 : 40 + (i % 13) * 2.5 + index % 3),
    }, true, `${date}T10:${String(index % 60).padStart(2, '0')}:00.000Z`));
    session.ended = true;
    if (i % 4 === 0) session.bodyweight = 70 + (i % 9) / 2;
    state = saveSession(state, session);
    date = addDays(date, i % 4 === 3 ? 4 : 1);
  }
  return { state, today: date };
}

test('P312：一年前的訓練壓成每週摘要，格式升為 24 且能通過驗證與往返', () => {
  const { state, today } = twoYears();
  const before = archiveBefore(today);
  const result = archiveOldSessions(state, today);
  assert.ok(result.sessions.length < state.sessions.length);
  assert.ok(result.sessions.every(session => session.date >= before));
  assert.equal(result.sessions.length, state.sessions.filter(session => session.date >= before).length);
  assert.equal(result.schemaVersion, ARCHIVE_VERSION);
  assert.equal(result.archive.before, before);
  validateState(structuredClone(result));
  const text = exportJSON(result, { compact: true });
  const parsed = parseBackup(text);
  assert.deepEqual(parsed.archive, result.archive);
  assert.equal(exportJSON(parsed, { compact: true }), text);
  // 已無可封存的訓練時原樣返回，不產生新的修改。
  assert.equal(archiveOldSessions(result, today), result);
  // 摘要遠小於原本的逐組紀錄。
  const removed = state.sessions.filter(session => session.date < before);
  assert.ok(JSON.stringify(result.archive).length < JSON.stringify(removed).length * 0.1);
});

test('P312：沒有一年前的訓練時不改資料，也不升格式', () => {
  const { state, today } = twoYears(100, '2026-06-01');
  assert.equal(archiveOldSessions(state, today), state);
  assert.ok(state.schemaVersion < ARCHIVE_VERSION);
  assert.equal(JSON.parse(exportJSON(state, { compact: true })).schemaVersion, COMPACT_ROWS_VERSION);
});

test('P312：歷來 PR 封存後仍是比較基準，圖表一年前每週一點且保留最佳值', () => {
  const { state, today } = twoYears();
  const result = archiveOldSessions(state, today);
  const full = personalRecords(state.sessions);
  const kept = personalRecords(result.sessions, archivedRecordRows(result));
  for (const session of result.sessions) assert.deepEqual([...kept.get(session.id)], [...full.get(session.id)], session.date);
  // 沒有封存基準時，現存訓練會把較輕的重量誤標為 PR。
  const naive = personalRecords(result.sessions);
  assert.ok(result.sessions.some(session => naive.get(session.id).size > full.get(session.id).size));

  const squat = state.sessions[0].rows[0].exercise.id;
  const before = historyCharts(state.sessions).find(chart => chart.exerciseId === squat);
  const after = historyCharts(result.sessions, result.archive).find(chart => chart.exerciseId === squat);
  const line = after.series[0], original = before.series.find(entry => entry.key === line.key);
  const archived = line.points.filter(point => point.archived);
  const weeks = new Set(state.sessions.filter(session => session.date < result.archive.before && session.day === state.sessions[0].day).map(session => session.date));
  assert.equal(archived.length, weeks.size);
  assert.equal(line.max, original.max, '最高值不變');
  assert.equal(archived.filter(point => point.isPR).length, original.points.filter(point => point.isPR && point.date < result.archive.before).length);
  assert.ok(archived.every(point => point.sets > 0 && point.rows.length === 0));
  const kept2 = line.points.filter(point => !point.archived);
  assert.deepEqual(kept2.map(point => point.value), original.points.filter(point => point.date >= result.archive.before).map(point => point.value));
  const weight = historyCharts(result.sessions, result.archive)[0];
  assert.equal(weight.kind, 'bodyweight');
  assert.ok(weight.series[0].points.some(point => point.archived));
});

test('P312：再過一段時間封存時與既有摘要合併，同一週不重複', () => {
  const { state, today } = twoYears();
  const first = archiveOldSessions(state, addDays(today, -70));
  const second = archiveOldSessions(first, today);
  const direct = archiveOldSessions(state, today);
  assert.equal(second.sessions.length, direct.sessions.length);
  assert.equal(second.archive.points.length, direct.archive.points.length);
  assert.deepEqual(second.archive.records, direct.archive.records);
  assert.deepEqual(second.archive.bodyweights, direct.archive.bodyweights);
  validateState(structuredClone(second));
});

test('P312：最後一次訓練與未結束的訓練不封存；只在摘要裡的動作不能刪', () => {
  const { state } = twoYears(40, '2024-01-01');
  const lonely = structuredClone(state);
  lonely.sessions.at(-2).ended = false;
  const result = archiveOldSessions(lonely, '2026-12-14');
  assert.deepEqual(result.sessions.map(session => session.id), [lonely.sessions.at(-2).id, lonely.progress.lastSessionId]);
  validateState(structuredClone(result));
  const archivedOnly = result.archive.exercises.find(move => !result.sessions.some(session => session.rows.some(row => row.exercise.id === move.id)));
  assert.ok(archivedOnly);
  const unused = { ...result, programs: result.programs.map(program => ({ ...program, days: program.days.map(day => ({ ...day, items: day.items.filter(item => item.exerciseId !== archivedOnly.id) })) })) };
  assert.equal(exerciseInUse(unused, archivedOnly.id), true);
});

test('P312：摘要資料被竄改或格式版本不足時整份拒絕', () => {
  const { state, today } = twoYears();
  const result = JSON.parse(exportJSON(archiveOldSessions(state, today), { compact: true }));
  const broken = [
    value => { value.schemaVersion = 23; },
    value => { value.archive.extra = 1; },
    value => { value.archive.points[0].l = 999; },
    value => { value.archive.points[0].row.x = -1; },
    value => { value.archive.points[0].date = value.archive.before; },
    value => { value.archive.points[0].row.actual.value = '<b>5</b>'; },
    value => { value.archive.records[0].actual.rpe = 11; },
    value => { value.archive.lines[0].mode = 'jump'; },
    value => { value.archive.exercises[0].id = 'missing'; },
    value => { value.archive.bodyweights[0].value = -1; },
    value => { delete value.archive.records; },
  ];
  for (const change of broken) {
    const copy = structuredClone(result); change(copy);
    assert.throws(() => parseBackup(JSON.stringify(copy)), String(change));
  }
});

test('P318：封存後核對場次、逐組與摘要都相符才算成功，連續封存也成立', () => {
  const { state, today } = twoYears();
  const first = archiveOldSessions(state, addDays(today, -70));
  verifyArchive(state, first, addDays(today, -70));
  verifyArchive(first, archiveOldSessions(first, today), today);
});

test('P318：核對能抓到少一場、少一組、改到保留紀錄、摘要遺漏、摘要變差、PR 與體重遺失', () => {
  const { state, today } = twoYears();
  const good = archiveOldSessions(state, today);
  const broken = {
    '少一場': value => { value.sessions.shift(); },
    '少一組': value => { value.sessions[0].rows.pop(); },
    '改到保留紀錄': value => { value.sessions[0].rows[0].actual.weight += 1; },
    '改到課表': value => { value.programs[0].days[0].items.pop(); },
    '摘要遺漏': value => { value.archive.points.pop(); },
    '摘要變差': value => { value.archive.points.find(point => point.value > 0).value = 0; },
    'PR 遺失': value => { value.archive.records = []; },
    '體重遺失': value => { value.archive.bodyweights.shift(); },
  };
  for (const [name, change] of Object.entries(broken)) {
    const copy = structuredClone(good); change(copy);
    assert.throws(() => verifyArchive(state, copy, today), { code: 'ARCHIVE_CHECK_FAILED' }, name);
  }
});

test('P318：封存只看傳入的實際今天；補登舊日期或已有未來日期的紀錄都不影響範圍', () => {
  const { state, today } = twoYears(8, '2026-11-30');
  const future = { ...startSession(state, 1, '2027-12-22', 'future'), ended: true };
  future.rows[0] = updateRow(future.rows[0], { value: 5, weight: 60 }, true);
  const saved = saveSession(state, future);
  assert.equal(archivableSessions(saved, today).length, 0);
  assert.equal(archiveOldSessions(saved, today), saved);
  assert.ok(archivableSessions(saved, '2027-12-22').length > AUTO_ARCHIVE_LIMIT, '手機日期跳一年會超過自動上限');
});
