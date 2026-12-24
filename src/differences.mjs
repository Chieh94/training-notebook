import { t } from './i18n.mjs';
import * as core from './core.mjs';
import { displayExerciseName } from './library.mjs';
import { dropsOf, isMainRow } from './training-groups.mjs';
import { sameData } from './merge.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const LIMIT = 4;
const recorded = row => Boolean(row && core.rowStatus(row).done);
const content = row => recorded(row) ? core.formatRow(row, false, t, row.actual.rpe != null) : '—';

function setLabel(session, row) {
  if (isMainRow(row)) return core.recordSetLabel(session, row, t);
  const parent = session.rows.find(entry => entry.id === row.dropOf);
  const label = parent ? core.recordSetLabel(session, parent, t) : displayExerciseName(row.exercise);
  return label + ' · ' + t('遞減 {number}', { number: dropsOf(session.rows, row.dropOf).findIndex(entry => entry.id === row.id) + 1 });
}

function summarize(sessions) {
  let sets = 0, last = null;
  for (const session of sessions) {
    sets += core.sessionSummary(session).actual;
    for (const row of session.rows) {
      if (row.confirmedAt && recorded(row) && (!last || row.confirmedAt > last.row.confirmedAt)) last = { session, row };
    }
  }
  return { sets, last };
}

// 兩份內容各自的已記組數、最後一組，以及看得出不同的組（最近的場次在前）。
export function compareSessions(mine, theirs) {
  const others = new Map(theirs.map(session => [session.id, session]));
  const pairs = mine.map(session => [session, others.get(session.id)]);
  const known = new Set(mine.map(session => session.id));
  pairs.push(...theirs.filter(session => !known.has(session.id)).map(session => [null, session]));
  const rows = [];
  for (const [a, b] of pairs) {
    if (a && b && sameData(a.rows, b.rows)) continue;
    const ids = new Set([...(a?.rows ?? []), ...(b?.rows ?? [])].map(row => row.id));
    for (const id of ids) {
      const left = a?.rows.find(row => row.id === id), right = b?.rows.find(row => row.id === id);
      const values = [content(left), content(right)];
      if (values[0] === values[1]) continue;
      const session = recorded(left) ? a : b, row = recorded(left) ? left : right;
      rows.push({ date: session.date, label: setLabel(session, row), mine: values[0], theirs: values[1] });
    }
  }
  rows.sort((a, b) => b.date.localeCompare(a.date));
  return { mine: summarize(mine), theirs: summarize(theirs), rows };
}

export function compareStates(mine, theirs) {
  const others = [
    ['課表', state => [state.programs, state.currentProgramId, state.plans ?? null]],
    ['動作', state => state.exercises],
    ['體重', state => state.bodyweights],
    ['設定', state => state.profile],
  ].filter(([, part]) => !sameData(part(mine), part(theirs))).map(([name]) => name);
  return { ...compareSessions(mine.sessions, theirs.sessions), others };
}

const shortDate = date => date.slice(5).split('-').map(Number).join('/');

export function sideDetails({ sets, last }) {
  const time = last && new Date(last.row.confirmedAt).toLocaleString(document.documentElement.lang || 'zh-Hant',
    { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return `<p>${esc(t('已記 {count} 組', { count: sets }))}</p>${last
    ? `<p>${esc(t('最後一組 {time}', { time }))}<br>${esc(displayExerciseName(last.row.exercise))} ${esc(content(last.row))}</p>` : ''}`;
}

export function differenceList({ rows, others = [] }, mineLabel, theirsLabel) {
  const list = rows.slice(0, LIMIT).map(row => `<li><strong>${esc(shortDate(row.date))} · ${esc(row.label)}</strong>
    <span>${esc(mineLabel)}　${esc(row.mine)}</span><span>${esc(theirsLabel)}　${esc(row.theirs)}</span></li>`).join('');
  const more = rows.length - LIMIT;
  return (list ? `<h3>${t('內容不同的組')}</h3><ul class="difference-list">${list}</ul>` : '')
    + (more > 0 ? `<p>${esc(t('另有 {count} 組不同', { count: more }))}</p>` : '')
    + (others.length ? `<p>${esc(t('其他不同：{names}', { names: others.map(name => t(name)).join('、') }))}</p>` : '');
}
