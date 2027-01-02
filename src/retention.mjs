// P312／P316：逐組紀錄保留最近 52 週（加上本週），更早且已結束的訓練壓成每週摘要。
// 本機與雲端是同一份資料，所以裁切後兩邊一致；完整舊資料請用「下載備份檔」自行保存。
// P325：封存時一併清理沒有任何現存資料會用到的舊課表版本。
import { ARCHIVE_STRENGTH_VERSION, addDays, clearedProgram, currentProgression, currentProgram, exportWeekly, programAt, recordRows, personalRecords, weekStart } from './core.mjs';
import { hasPlans, livePrograms, planIdOf, sessionPlans } from './plans.mjs';
import { sameProgressionConfig } from './progression.mjs';
import { groupFields } from './training-groups.mjs';
import { freezeReached } from './lift-targets.mjs';
import { sessionChartPoints } from './history.mjs';
import { strengthModel, strengthPeaks, weightHistory } from './strength.mjs';
import { frozenAchievements } from './achievements.mjs';
import { archivedCount, expandArchive, packArchive } from './archive.mjs';

export const RETENTION_WEEKS = 52;
// P318：一次最多自動封存這麼多場；超過就停下來問，避免手機日期錯誤時大量封存。
export const AUTO_ARCHIVE_LIMIT = 5;

export function archiveBefore(today) {
  return addDays(weekStart(today), -7 * RETENTION_WEEKS);
}

// 同一條折線同一週只留最好的一點；輔助重量越輕越好，其餘越大越好。同分取較晚的一次。
function better(candidate, current, line) {
  if (current === undefined) return true;
  const a = candidate.point.value, b = current.point.value;
  if (a == null) return false;
  if (b == null) return true;
  if (a !== b) return line.weightBasis === 'assisted' && line.loadKind === 'weighted' ? a < b : a > b;
  return candidate.point.date >= current.point.date;
}

// today 必須是裝置的實際今天，不可傳使用者選的訓練日期（P318）。
export function archivableSessions(state, today) {
  const before = archiveBefore(today);
  return state.sessions.filter(session => session.counted && session.ended && session.date < before
    && session.id !== state.progress.lastSessionId);
}

// 只留第一張卡、不帶升降重；讓較新版本的「從哪一版起算」仍指得到。
function anchorOnly(program) {
  if (program.days.length === 1 && program.days[0].items.length === 1 && !program.progressionDefaults) return program;
  const { progression, progressionSince, autoProgression, autoProgressionSession, ...card } = program.days[0].items[0];
  for (const key of Object.keys(groupFields(card))) delete card[key];
  const { progressionDefaults, ...rest } = program;
  return { ...rest, days: [{ ...program.days[0], items: [card] }] };
}

// 只處理一年前就被下一版取代、而且現存訓練、升降重判斷與週報都用不到的版本：
// 沒有任何版本指到它就移除；仍被當作起算版本編號時，只留編號、日期與第一張卡。
export function prunePrograms(state, before) {
  const { programs } = state;
  const index = new Map(programs.map((program, i) => [program.id, i]));
  const full = new Set();
  const visit = i => {
    if (i === undefined || i < 0 || full.has(i)) return;
    full.add(i);
    // 自動清 RPE 的副本要靠內容相同的原版判斷屬於啟用前或啟用後。
    if (programs[i].autoClearedRpe) {
      const copy = clearedProgram(programs[i]);
      programs.slice(0, i).forEach((program, j) => { if (sameProgressionConfig(clearedProgram(program), copy)) visit(j); });
    }
  };
  // 第一版是週報判斷「有沒有改課表」的起點。
  visit(0);
  const live = [...livePrograms(state)].map(id => index.get(id));
  live.forEach(visit);
  // 目前與備用課表每張卡的升降重從哪一版起算，要看那一版與它的前一版。
  for (const day of live.flatMap(i => programs[i].days)) for (const item of day.items) {
    const i = index.get(item.progressionSince);
    if (i === undefined) continue;
    visit(i);
    visit(programs.slice(0, i).findLastIndex(program => !program.autoClearedRpe && planIdOf(program) === planIdOf(programs[i])));
  }
  programs.forEach((program, i) => {
    const replaced = programs[i + 1]?.effectiveDate;
    if (!(program.effectiveDate < before && replaced < before)) visit(i);
  });
  const plans = sessionPlans(state);
  for (const session of state.sessions) {
    visit(index.get(session.programId));
    // 週報用那一週練最多次的那份課表，取該週結束時的版本。
    if (hasPlans(state)) visit(index.get(programAt(state, addDays(weekStart(session.date), 6), plans(session)).id));
  }
  const anchors = new Set([...full].flatMap(i => programs[i].days.flatMap(day => day.items.map(item => item.progressionSince))));
  const result = programs.flatMap((program, i) => full.has(i) ? [program] : anchors.has(program.id) ? [anchorOnly(program)] : []);
  return result.length === programs.length && result.every((program, i) => program === programs[i]) ? programs : result;
}

export function archiveOldSessions(state, today) {
  const before = archiveBefore(today);
  const old = archivableSessions(state, today);
  if (!old.length) return state;
  const previous = expandArchive(state.archive);
  const records = personalRecords(old, previous.records);
  const weekly = new Map();
  const added = sessionChartPoints(old, records);
  for (const entry of [...previous.points, ...added]) {
    const key = JSON.stringify([entry.exerciseId, entry.line.key, weekStart(entry.point.date)]);
    if (better(entry, weekly.get(key), entry.line)) weekly.set(key, entry);
  }
  const points = [...weekly.values()].sort((a, b) => a.point.date.localeCompare(b.point.date));
  const peaks = strengthPeaks([...previous.strength,
    ...previous.points.filter(({ line }) => line.volume).map(({ point, ...entry }) => ({ ...entry, date: point.date, row: point.row })),
    ...added.filter(({ line }) => line.volume).flatMap(({ point, ...entry }) => point.rows.map(row => ({ ...entry, date: point.date, row })))], weightHistory(state));
  // 體重每天都留：段位與倍數要用當天的體重算，資料量很小。
  const bodyweights = new Map(previous.bodyweights.map(entry => [entry.date, entry]));
  for (const session of [...old].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!(session.bodyweight > 0)) continue;
    bodyweights.set(session.date, { date: session.date, value: session.bodyweight });
  }
  const archived = new Set(old.map(session => session.id));
  const boundary = state.archive && state.archive.before > before ? state.archive.before : before;
  const archive = packArchive(boundary, {
    points, records: recordRows(old, previous.records),
    bodyweights: [...bodyweights.values()].sort((a, b) => a.date.localeCompare(b.date)),
    count: archivedCount(state.archive) + old.length, strength: peaks,
  });
  archive.achievements = frozenAchievements(state, archived, boundary, today);
  const next = { ...state, schemaVersion: Math.max(state.schemaVersion, ARCHIVE_STRENGTH_VERSION),
    sessions: state.sessions.filter(session => !archived.has(session.id)), archive, profile: freezeReached(state, archived) };
  return { ...next, programs: prunePrograms(next, before) };
}

export function checkArchive(valid, reason) {
  if (!valid) throw Object.assign(new Error(`Archive check failed: ${reason}`), { code: 'ARCHIVE_CHECK_FAILED' });
}

// 清理前後，現存訓練的課表、每張卡的升降重結果與一年內每週週報都必須相同。
function verifyPrograms(previous, next, today) {
  const before = archiveBefore(today);
  const full = { ...next, programs: previous.programs };
  checkArchive(JSON.stringify(next.programs) === JSON.stringify(prunePrograms(full, before)), 'programs');
  if (JSON.stringify(next.programs) === JSON.stringify(previous.programs)) return;
  const kept = new Set(next.programs.map(program => program.id));
  const live = [...livePrograms(next)];
  checkArchive(live.every(id => kept.has(id)) && next.sessions.every(session => kept.has(session.programId)), 'program references');
  const used = new Set([...live, ...next.sessions.map(session => session.programId)]);
  const content = programs => JSON.stringify(programs.filter(program => used.has(program.id)));
  checkArchive(content(next.programs) === content(previous.programs), 'used programs');
  const results = state => JSON.stringify(currentProgram(state).days.map(day => day.items.map(item => currentProgression(state, day.day, item.id, today))));
  checkArchive(results(full) === results(next), 'progression');
  for (let week = before; week <= today; week = addDays(week, 7)) {
    checkArchive(exportWeekly(full, week, today) === exportWeekly(next, week, today), 'weekly report');
  }
}

// 封存寫入前的核對：場次、逐組紀錄與摘要都要對得起來，任何一項不符就丟出錯誤，由呼叫端整筆回滾。
export function verifyArchive(previous, next, today) {
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  const removed = archivableSessions(previous, today);
  const removedIds = new Set(removed.map(session => session.id));
  const rowCount = sessions => sessions.reduce((sum, session) => sum + session.rows.length, 0);
  checkArchive(next.sessions.length === previous.sessions.length - removed.length, 'session count');
  checkArchive(rowCount(next.sessions) === rowCount(previous.sessions) - rowCount(removed), 'set count');
  checkArchive(same(next.sessions, previous.sessions.filter(session => !removedIds.has(session.id))), 'kept sessions');
  const rest = ({ sessions, archive, schemaVersion, programs, ...others }) => others;
  checkArchive(same(rest(next), rest({ ...previous, profile: freezeReached(previous, removedIds) })), 'other data');
  verifyPrograms(previous, next, today);

  checkArchive(next.archive.count === archivedCount(previous.archive) + removed.length, 'archived count');
  const kept = previous.archive?.achievements?.dates ?? {}, { dates } = next.archive.achievements;
  checkArchive(Object.entries(kept).every(([id, date]) => dates[id] <= date), 'achievements');
  const before = expandArchive(previous.archive), after = expandArchive(next.archive);
  const weekKey = entry => JSON.stringify([entry.exerciseId, entry.line.key, weekStart(entry.point.date)]);
  const summaries = new Map(after.points.map(entry => [weekKey(entry), entry]));
  checkArchive(summaries.size === after.points.length, 'duplicate summary');
  const sources = [...before.points, ...sessionChartPoints(removed, personalRecords(removed, before.records))];
  for (const entry of sources) {
    const kept = summaries.get(weekKey(entry));
    checkArchive(kept && (same(kept.point.value, entry.point.value) || better(kept, entry, entry.line)), 'weekly summary');
  }
  checkArchive(summaries.size === new Set(sources.map(weekKey)).size, 'summary count');
  // 徒手動作記下的體重不影響比較；同樣次數時留下哪一天的都算相符。
  const best = state => recordRows(state.sessions, expandArchive(state.archive).records).map(({ exercise, side, actual }) =>
    JSON.stringify([exercise.id, exercise.mode, exercise.weightBasis, side ?? null,
      ...exercise.weightBasis === 'bodyweight' ? [] : [actual.weight, actual.weightLb ?? null], actual.value])).sort();
  checkArchive(same(best(previous), best(next)), 'personal records');
  const weights = new Set(after.bodyweights.map(entry => entry.date));
  const weighed = [...before.bodyweights, ...removed.filter(session => session.bodyweight > 0)];
  checkArchive(weighed.every(entry => weights.has(entry.date)), 'bodyweights');
  // P547：三大項推估 PR 總和不可因封存下降。
  const total = state => strengthModel(state).lifts?.curve.at(-1)?.value ?? 0;
  checkArchive(total(next) >= total(previous) - 1e-6, 'strength total');
}
