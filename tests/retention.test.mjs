import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, createState, currentProgram, currentProgression, exerciseInUse, exportWeekly, nextProgramId, reviseProgram, personalRecords, saveSession, startSession, nextDay, updateRow, ACHIEVEMENT_VOLUME_VERSION, ARCHIVE_COUNT_VERSION, COMPACT_ROWS_VERSION } from '../src/core.mjs';
import { exportJSON, parseBackup, validateState } from '../src/storage.mjs';
import { historyCharts } from '../src/history.mjs';
import { archivedRecordRows } from '../src/archive.mjs';
import { archivableSessions, archiveBefore, archiveOldSessions, AUTO_ARCHIVE_LIMIT, prunePrograms, verifyArchive } from '../src/retention.mjs';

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

test('P312：一年前的訓練壓成每週摘要，格式升為 32 且能通過驗證與往返', () => {
  const { state, today } = twoYears();
  const before = archiveBefore(today);
  const result = archiveOldSessions(state, today);
  assert.ok(result.sessions.length < state.sessions.length);
  assert.ok(result.sessions.every(session => session.date >= before));
  assert.equal(result.sessions.length, state.sessions.filter(session => session.date >= before).length);
  assert.equal(result.schemaVersion, ACHIEVEMENT_VOLUME_VERSION);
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
  assert.ok(state.schemaVersion < ARCHIVE_COUNT_VERSION);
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

// 每隔幾場改一次課表；依序改重量、關掉再打開單卡升降重，或留下「先開後存」的清 RPE 副本。
function editedPlans(every = 6, count = 416, start = '2024-12-02') {
  let state = createState(start), date = start;
  for (let i = 0; i < count; i++) {
    const open = startSession(state, nextDay(state), date);
    if (i > 0 && i % every === 0) {
      const days = structuredClone(currentProgram(state).days), turn = i / every;
      const item = days[turn % days.length].items[turn % 3];
      // 每天前兩張卡連成一組，清理後單獨留下的第一張卡不能帶著半組設定。
      for (const { day, items: [head, next] } of days) {
        Object.assign(head, { group: `group-${day}`, transitionSeconds: 30, roundRestSeconds: 120 });
        next.group = head.group;
      }
      if (turn % 5 === 3) delete item.progression;
      else if (turn % 5 === 4) for (const day of days) for (const card of day.items) card.progression ??= { role: 'accessory', overrides: {} };
      else item.sets.forEach(set => { set.weight = 40 + turn; });
      state = reviseProgram(state, days, date);
    }
    open.rows = open.rows.map(row => updateRow(row, { value: row.target.value ?? 5, weight: row.exercise.weightBasis === 'bodyweight' ? null : row.target.weight ?? 40, rpe: 7 }, true, `${date}T10:00:00.000Z`));
    open.ended = true;
    state = saveSession(state, open);
    date = addDays(date, i % 4 === 3 ? 4 : 1);
  }
  return { state, today: addDays(date, -1) };
}
const cards = (state, today) => currentProgram(state).days.map(day => day.items.map(item => currentProgression(state, day.day, item.id, today)));

test('P325：封存時一併清理一年前且沒有用到的課表版本，現存結果完全相同', () => {
  for (const every of [3, 6, 17]) {
    const { state, today } = editedPlans(every);
    const result = archiveOldSessions(state, today), before = archiveBefore(today);
    verifyArchive(state, result, today);
    validateState(structuredClone(result));
    assert.deepEqual(parseBackup(exportJSON(result, { compact: true })).programs, result.programs);
    const full = { ...result, programs: state.programs };
    const size = programs => JSON.stringify(programs).length;
    const old = state.programs.filter((program, i) => state.programs[i + 1]?.effectiveDate < before);
    assert.ok(size(state.programs) - size(result.programs) > size(old) * 0.5, `每 ${every} 場改一次`);
    assert.deepEqual(cards(result, today), cards(full, today));
    for (let week = before; week <= today; week = addDays(week, 7)) assert.equal(exportWeekly(result, week, today), exportWeekly(full, week, today));
    const kept = new Set(result.programs);
    for (const [i, program] of state.programs.entries()) {
      if (kept.has(program)) continue;
      assert.ok(state.programs[i + 1].effectiveDate < before, '一年內還在用的版本不移除');
      assert.ok(!result.sessions.some(session => session.programId === program.id));
    }
    for (const session of result.sessions) assert.ok(kept.has(state.programs.find(program => program.id === session.programId)));
    assert.ok(kept.has(state.programs[0]) && kept.has(currentProgram(state)));
    assert.equal(archiveOldSessions(result, today), result, '沒有可封存的訓練時不動課表');
  }
});

test('P325：目前課表的升降重起算版本與前一版完整保留；其餘只被指到的版本留編號與第一張卡', () => {
  const { state, today } = editedPlans(6);
  const result = archiveOldSessions(state, today);
  const kept = new Set(result.programs), ids = new Set(result.programs.map(program => program.id));
  for (const id of new Set(currentProgram(state).days.flatMap(day => day.items.map(item => item.progressionSince)))) {
    const i = state.programs.findIndex(program => program.id === id);
    if (i < 0) continue;
    assert.ok(kept.has(state.programs[i]), id);
    const prior = state.programs.slice(0, i).findLast(program => !program.autoClearedRpe);
    if (prior) assert.ok(kept.has(prior), `${id} 的前一版`);
  }
  for (const program of result.programs) for (const day of program.days) for (const item of day.items) {
    if (item.progression) assert.ok(ids.has(item.progressionSince));
  }
  const anchors = result.programs.filter(program => !state.programs.includes(program));
  assert.ok(anchors.length);
  for (const program of anchors) {
    const original = state.programs.find(entry => entry.id === program.id);
    assert.deepEqual([program.effectiveDate, program.days.length, program.days[0].items.length], [original.effectiveDate, 1, 1]);
    assert.deepEqual(program.days[0].items[0].sets, original.days[0].items[0].sets);
  }
  assert.equal(prunePrograms(result, archiveBefore(today)), result.programs, '重複執行不再改變');
});

test('P325：清 RPE 的副本還在時，內容相同的原版不移除', () => {
  const { state, today } = twoYears();
  const [first] = state.programs, before = archiveBefore(today);
  const version = (number, change) => {
    const program = structuredClone(first);
    Object.assign(program, { id: `program-${number}`, effectiveDate: '2025-01-06' });
    change(program);
    return program;
  };
  const weight = value => program => program.days[0].items[0].sets.forEach(set => { set.weight = value; });
  const original = version(12, weight(91)), other = version(13, weight(92));
  const copy = version(14, program => { weight(91)(program); program.autoClearedRpe = true; });
  const last = version(15, weight(93));
  const sessions = state.sessions.filter(session => session.date >= before).map((session, i) => i ? session : { ...session, programId: copy.id });
  const kept = prunePrograms({ ...state, sessions, programs: [first, original, other, copy, last], currentProgramId: last.id }, before);
  assert.deepEqual(kept.map(program => program.id), [first.id, 'program-12', 'program-14', 'program-15']);
});

test('P325：核對能抓到多刪、少刪、改動或調換課表版本', () => {
  const { state, today } = editedPlans(6);
  const good = archiveOldSessions(state, today);
  const removed = state.programs.find(program => !good.programs.some(entry => entry.id === program.id));
  assert.ok(removed);
  const broken = {
    '多刪起算版本': value => { value.programs.splice(1, 1); },
    '刪掉第一版': value => { value.programs.shift(); },
    '該刪的沒刪': value => { value.programs.splice(1, 0, structuredClone(removed)); },
    '改到內容': value => { value.programs[1].days[0].items[0].sets[0].weight = 999; },
    '順序不同': value => { value.programs.reverse(); },
  };
  for (const [name, change] of Object.entries(broken)) {
    const copy = structuredClone(good); change(copy);
    assert.throws(() => verifyArchive(state, copy, today), { code: 'ARCHIVE_CHECK_FAILED' }, name);
  }
});

test('P325：清理後新課表的編號接在最大的後面，不沿用空號', () => {
  const { state, today } = editedPlans(6);
  const result = archiveOldSessions(state, today);
  const days = structuredClone(currentProgram(result).days);
  days[0].items[0].sets[0].weight = 123;
  const next = reviseProgram(result, days, today);
  assert.ok(!state.programs.some(program => program.id === next.currentProgramId));
  assert.equal(nextProgramId([{ id: 'program-v1' }]), 'program-1');
  assert.equal(nextProgramId([{ id: 'program-2' }, { id: 'program-10' }]), 'program-11');
});
