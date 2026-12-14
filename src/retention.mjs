// P312／P316：逐組紀錄保留最近 52 週（加上本週），更早且已結束的訓練壓成每週摘要。
// 本機與雲端是同一份資料，所以裁切後兩邊一致；完整舊資料請用「下載備份檔」自行保存。
import { ARCHIVE_VERSION, addDays, recordRows, personalRecords, weekStart } from './core.mjs';
import { sessionChartPoints } from './history.mjs';
import { expandArchive, packArchive } from './archive.mjs';

export const RETENTION_WEEKS = 52;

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

export function archiveOldSessions(state, today) {
  const before = archiveBefore(today);
  const old = state.sessions.filter(session => session.counted && session.ended && session.date < before
    && session.id !== state.progress.lastSessionId);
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
