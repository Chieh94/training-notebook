// P312／P316：逐組紀錄保留最近 52 週（加上本週），更早且已結束的訓練壓成每週摘要。
// 本機與雲端是同一份資料，所以裁切後兩邊一致；完整舊資料請用「下載備份檔」自行保存。
import { ARCHIVE_VERSION, addDays, recordRows, personalRecords, weekStart } from './core.mjs';
import { sessionChartPoints } from './history.mjs';
import { expandArchive, packArchive } from './archive.mjs';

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

export function archiveOldSessions(state, today) {
  const before = archiveBefore(today);
  const old = archivableSessions(state, today);
  if (!old.length) return state;
  const previous = expandArchive(state.archive);
  const records = personalRecords(old, previous.records);
  const weekly = new Map();
  for (const entry of [...previous.points, ...sessionChartPoints(old, records)]) {
    const key = JSON.stringify([entry.exerciseId, entry.line.key, weekStart(entry.point.date)]);
    if (better(entry, weekly.get(key), entry.line)) weekly.set(key, entry);
  }
  const points = [...weekly.values()].sort((a, b) => a.point.date.localeCompare(b.point.date));
  const bodyweights = new Map(previous.bodyweights.map(entry => [weekStart(entry.date), entry]));
  for (const session of [...old].sort((a, b) => a.date.localeCompare(b.date))) {
    if (session.bodyweight == null) continue;
    const week = weekStart(session.date);
    if (!bodyweights.has(week) || bodyweights.get(week).date <= session.date) bodyweights.set(week, { date: session.date, value: session.bodyweight });
  }
  const archived = new Set(old.map(session => session.id));
  const archive = packArchive(state.archive && state.archive.before > before ? state.archive.before : before, {
    points, records: recordRows(old, previous.records),
    bodyweights: [...bodyweights.values()].sort((a, b) => a.date.localeCompare(b.date)),
  });
  return { ...state, schemaVersion: Math.max(state.schemaVersion, ARCHIVE_VERSION),
    sessions: state.sessions.filter(session => !archived.has(session.id)), archive };
}

// 封存寫入前的核對：場次、逐組紀錄與摘要都要對得起來，任何一項不符就丟出錯誤，由呼叫端整筆回滾。
export function verifyArchive(previous, next, today) {
  const check = (valid, reason) => {
    if (!valid) throw Object.assign(new Error(`Archive check failed: ${reason}`), { code: 'ARCHIVE_CHECK_FAILED' });
  };
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  const removed = archivableSessions(previous, today);
  const removedIds = new Set(removed.map(session => session.id));
  const rowCount = sessions => sessions.reduce((sum, session) => sum + session.rows.length, 0);
  check(next.sessions.length === previous.sessions.length - removed.length, 'session count');
  check(rowCount(next.sessions) === rowCount(previous.sessions) - rowCount(removed), 'set count');
  check(same(next.sessions, previous.sessions.filter(session => !removedIds.has(session.id))), 'kept sessions');
  const rest = ({ sessions, archive, schemaVersion, ...others }) => others;
  check(same(rest(next), rest(previous)), 'other data');

  const before = expandArchive(previous.archive), after = expandArchive(next.archive);
  const weekKey = entry => JSON.stringify([entry.exerciseId, entry.line.key, weekStart(entry.point.date)]);
  const summaries = new Map(after.points.map(entry => [weekKey(entry), entry]));
  check(summaries.size === after.points.length, 'duplicate summary');
  const sources = [...before.points, ...sessionChartPoints(removed, personalRecords(removed, before.records))];
  for (const entry of sources) {
    const kept = summaries.get(weekKey(entry));
    check(kept && (same(kept.point.value, entry.point.value) || better(kept, entry, entry.line)), 'weekly summary');
  }
  check(summaries.size === new Set(sources.map(weekKey)).size, 'summary count');
  const best = state => recordRows(state.sessions, expandArchive(state.archive).records).map(({ exercise, side, actual }) =>
    JSON.stringify([exercise.id, exercise.mode, exercise.weightBasis, side ?? null, actual.weight, actual.weightLb ?? null, actual.value])).sort();
  check(same(best(previous), best(next)), 'personal records');
  const weights = new Set(after.bodyweights.map(entry => weekStart(entry.date)));
  const weighed = [...before.bodyweights, ...removed.filter(session => session.bodyweight != null)];
  check(weighed.every(entry => weights.has(weekStart(entry.date))), 'bodyweights');
}
