import { archivedRecordRows } from './archive.mjs';
import { personalRecords, rowStatus } from './core.mjs';
import { isMainRow } from './training-groups.mjs';

export const RECENT_SESSIONS = 5;

// 這個動作最近幾場實際做過的正式組，由新到舊；不分訓練日與課表。current 是正在看的那場，不列入，也不列比它晚的。
export function recentSessions(state, exerciseId, current = null, limit = RECENT_SESSIONS) {
  const index = current ? state.sessions.findIndex(session => session.id === current.id) : -1;
  const records = personalRecords(state.sessions, archivedRecordRows(state));
  return state.sessions.map((session, order) => ({ session, order }))
    .filter(({ session, order }) => session.counted && session.id !== current?.id
      && (!current || session.date < current.date || session.date === current.date && (index < 0 || order < index)))
    .sort((a, b) => b.session.date.localeCompare(a.session.date) || b.order - a.order)
    .flatMap(({ session }) => {
      const rows = session.rows.filter(row => row.exercise.id === exerciseId && isMainRow(row) && !row.warmup && !row.plannedWarmup && rowStatus(row).done);
      const moveNotes = [...new Set(rows.map(row => row.itemId))].map(id => session.moveNotes?.[id]).filter(Boolean);
      return rows.length ? [{ id: session.id, date: session.date, lightDay: Boolean(session.lightDay), notes: (session.notes ?? '').trim(), moveNotes,
        rows, isPR: rows.some(row => records.get(session.id)?.has(row.id)) }] : [];
    }).slice(0, limit);
}
