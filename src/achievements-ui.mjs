// 成就頁、五級明細、結算畫面與操作類成就的提示（討論紀錄_278）。長度用 SVG 屬性畫，不寫 style。
import { HIDDEN, TOTAL, actionsInState, nearest } from './achievements.mjs';
import { formatRow, localDate } from './core.mjs';
import { bar } from './home-growth.mjs';
import { esc, formatDate, t } from './i18n.mjs';
import { displayExerciseName } from './library.mjs';

const s = (d, width = 3.4) => `<path class="s" d="${d}" stroke-width="${width}"/>`, f = d => `<path class="f" d="${d}"/>`, c = (x, y, r) => `<circle class="f" cx="${x}" cy="${y}" r="${r}"/>`, o = (x, y, r) => `<circle class="s" cx="${x}" cy="${y}" r="${r}" stroke-width="3"/>`;
const LINK = s('M28 36l8-8M26 30l-5 5a7 7 0 0 0 10 10l5-5M38 34l5-5a7 7 0 0 0-10-10l-5 5', 4);
const BACK = s('M19 26a15 15 0 1 1-1 12M18 16v11h11', 4);
const STAR = 'M32 13l5.6 12 13.1 1.6-9.7 9 2.6 13L32 42.2 20.4 48.6l2.6-13-9.7-9L26.4 25z';
const ICONS = {
  streak: f('M33 12c2 8 12 12 12 25a13 13 0 0 1-26 0c0-6 3-9 5-12 1 4 2 5 4 6 2-6 1-12 5-19z') + '<path class="cut" d="M32 35c1 4 5 5 5 9a5 5 0 0 1-10 0c0-4 4-5 5-9z"/>',
  count: s('M17 20h30v28H17zM17 28h30M25 15v8M39 15v8', 3.2) + s('M25 38l5 5 9-9'),
  pr: s('M14 46l12-13 8 7 15-20M38 19h12v12', 4),
  full: f(STAR),
  squat: c(32, 16, 4.5) + s('M13 23h38', 3) + f('M12 17h3.5v12H12zM48.5 17H52v12h-3.5z') + s('M32 24l-3 12 10 3-3 11M29 36', 4.2),
  bench: s('M12 42h40M18 42v8M46 42v8', 3.2) + c(17, 36, 4.2) + s('M23 37h16l7 5', 4.2) + s('M28 36V23M16 21h24', 3) + f('M14 14h3.5v14H14zM38.5 14H42v14h-3.5z'),
  deadlift: c(41, 18, 4.5) + s('M37 23L24 31l6 8-3 9M36 25v18', 4) + s('M20 46h32', 3) + f('M17 39h3.5v14H17zM50 39h3.5v14H50z'),
  pullup: s('M13 15h38', 3.6) + c(32, 23, 4.5) + s('M23 16l3 13 6 2 6-2 3-13M32 31v11M32 42l-5 9M32 42l5 9', 3.6),
  target: o(32, 32, 17) + o(32, 32, 9.5) + c(32, 32, 3.5),
  superset: LINK,
  triset: c(32, 18, 6) + c(19, 42, 6) + c(45, 42, 6) + s('M29 23l-7 13M35 23l7 13M25 42h14'),
  drop: f('M15 16h8v32h-8zM28 25h8v23h-8zM41 34h8v14h-8z'),
  start: f('M24 17l24 15-24 15z'),
  early: f('M20 42a12 12 0 0 1 24 0z') + s('M12 48h40M32 16v7M16 24l5 5M48 24l-5 5'),
  moon: f('M38 14a19 19 0 1 0 12 27A16 16 0 0 1 38 14z') + c(46, 20, 1.8) + c(51, 29, 1.4),
  comeback: BACK,
  deload: s('M14 18l12 13 8-7 8 9M50 46V33H37', 4) + s('M42 33l8 13', 4),
  farmer: c(32, 16, 4.5) + s('M32 22v16M32 38l-6 12M32 38l6 12M32 25l-13 9M32 25l13 9') + f('M12 34h13v7H12zM39 34h13v7H39z'),
  graduate: f('M32 17l22 10-22 10-22-10z') + s('M19 33v9c6 6 20 6 26 0v-9M52 28v13'),
  gravity: s('M32 50V16M20 28l12-13 12 13', 4.6),
  swap: s('M16 25h30M38 16l9 9-9 9M48 41H18M26 32l-9 9 9 9', 3.6),
  triple: `<g transform="translate(16 7) scale(.5)">${f(STAR)}</g><g transform="translate(5 28) scale(.5)">${f(STAR)}</g><g transform="translate(27 28) scale(.5)">${f(STAR)}</g>`,
  newyear: s('M32 50V34M32 34L20 16M32 34l12-18M32 30V13M24 32L13 27M40 32l11-5'),
  valentine: f('M32 50C10 35 13 17 23 17c5 0 8 4 9 7 1-3 4-7 9-7 10 0 13 18-9 33z'),
  honest: s('M18 33l10 10 19-22', 5),
  editor: f('M16 48l3-11 21-21 8 8-21 21z'),
  plans: s('M32 14l18 9-18 9-18-9zM14 32l18 9 18-9M14 41l18 9 18-9', 3.2),
  flag: s('M20 14v38', 4) + f('M22 16h25l-7 9 7 9H22z'),
  ranks: f('M32 11c2 14 7 19 21 21-14 2-19 7-21 21-2-14-7-19-21-21 14-2 19-7 21-21z'),
  undo: BACK,
  plates: o(32, 32, 18) + o(32, 32, 10) + c(32, 32, 4),
  ai: s('M14 17h36v24H33l-10 9v-9h-9z') + c(25, 29, 2) + c(32, 29, 2) + c(39, 29, 2),
  backup: s('M32 14v20M23 26l9 9 9-9M16 39v10h32V39', 4),
  dark: o(32, 32, 17) + f('M32 15a17 17 0 0 1 0 34z'),
  unknown: s('M25 26a7 7 0 1 1 10 6.5c-2 1-3 2.5-3 5.5', 4) + c(32, 46, 2.6),
};
const EDGE = Array.from({ length: 48 }, (_, index) => { const angle = index * Math.PI / 24, radius = index % 2 ? 28.2 : 31.3; return `${(32 + radius * Math.sin(angle)).toFixed(1)} ${(32 - radius * Math.cos(angle)).toFixed(1)}`; }).join('L');
// tier 1–5 是銅銀金綠紫，hidden 是隱藏成就，0 是還沒拿到。
const medal = (icon, tier) => `<svg class="medal medal-${tier}" viewBox="0 0 64 74" aria-hidden="true">${tier ? '<path class="ribbon" d="M20 50l-5 22 9-4 6 5 2-15 2 15 6-5 9 4-5-22z"/>' : ''}<path class="face" d="M${EDGE}Z"/><circle class="rim" cx="32" cy="32" r="24.5"/><g transform="translate(5.8 5.8) scale(.82)">${ICONS[icon]}</g></svg>`;
const goalText = (row, tier) => t(row.goal, { count: tier });
const amountText = row => row.ratio ? String(Math.floor(row.value * 100 + 1e-6) / 100) : row.next === null ? String(row.value) : `${row.value}／${row.next}`;

export const achievementTitle = model => `${t('nav.achievements')} ${model.count}／${TOTAL}`;
export function achievementsPage(model) {
  const rows = model.rows.map(row => `<li><button type="button" data-action="achievement" data-id="${row.id}" aria-haspopup="dialog">${medal(row.id, row.level)}
    <span class="achievement-name"><strong>${t(row.name)}</strong><small>${row.next === null ? t('五級都拿到了') : t('下一枚 {goal}', { goal: goalText(row, row.next) })}</small>${bar(row.part)}</span><span class="achievement-side">${amountText(row)}</span></button></li>`).join('');
  const found = model.hidden.map(entry => `<li><div>${medal(entry.id, 'hidden')}<span class="achievement-name"><strong>${t(entry.name)}</strong><small>${t(entry.rule)}</small></span><span class="achievement-side">${esc(formatDate(entry.date, { short: true }))}</span></div></li>`).join('');
  const left = HIDDEN.length - model.hidden.length;
  return `<section class="achievements"><ul class="achievement-list">${rows}</ul>
    <h2>${t('隱藏成就')} <span>${model.hidden.length}／${HIDDEN.length}</span></h2><ul class="achievement-list">${found}${left ? `<li class="unknown"><div>${medal('unknown', 0)}<span class="achievement-name"><strong>${t('還有 {count} 個隱藏成就', { count: left })}</strong><small>${t('拿到才會揭曉')}</small></span></div></li>` : ''}</ul></section>`;
}
export function achievementDialog(model, id) {
  const row = model.rows.find(entry => entry.id === id);
  const left = row.left ? t('還差 {weight} kg', { weight: row.left }) : row.ratio && model.needsWeight ? t('先填體重') : row.ratio ? '' : amountText(row);
  return `<div class="achievement-detail">${medal(id, row.level)}<h2 id="exercise-dialog-title">${t(row.name)}</h2></div><ol class="achievement-tiers">${row.tiers.map((tier, index) =>
    `<li class="${row.dates[index] ? '' : 'ahead'}">${medal(id, row.dates[index] ? index + 1 : 0)}<b>${goalText(row, tier)}</b><span>${row.dates[index] ? esc(formatDate(row.dates[index])) : index === row.level ? left : ''}</span></li>`).join('')}</ol>`;
}

const DOTS = 7;
function weekLine(week) {
  if (!week?.sessions) return '';
  const total = Math.min(DOTS, Math.max(week.target, week.sessions)), filled = Math.min(total, week.sessions);
  return `<div class="finish-box finish-week"><span>${t('本週')}</span><span class="finish-dots" aria-hidden="true">${Array.from({ length: total }, (_, index) => `<i class="${index + 1 === filled ? 'now' : index < filled ? 'done' : ''}">${index < filled ? '✓' : ''}</i>`).join('')}</span>
    <span>${week.met ? t('本週達標') : t('再 {count} 次達標', { count: week.target - week.sessions })}</span></div>`;
}
function ring({ done, total, part }) {
  const length = 2 * Math.PI * 56, text = `${done}／${total}`;
  return `<svg class="finish-ring${part === 1 ? ' complete' : ''}" viewBox="0 0 132 132" role="img" aria-label="${esc(t('完成 {done}／{total}', { done, total }))}"><circle cx="66" cy="66" r="56"/>${part ? `<circle class="filled" cx="66" cy="66" r="56" stroke-dasharray="${(length * part).toFixed(1)} ${length.toFixed(1)}" transform="rotate(-90 66 66)"/>` : ''}
    <text x="66" y="71" font-size="${text.length > 6 ? 20 : 25}">${text}</text><text class="unit" x="66" y="90" font-size="13">${t('finish.sets')}</text></svg>`;
}
function gainText(gain) {
  if (!gain) return '';
  const value = gain.weight ?? gain.reps, sign = value > 0 ? '+' : '−';
  return gain.weight === undefined ? sign + Math.abs(value) : `${sign}${Math.abs(value)} ${gain.unit}`;
}
const SHOWN = 3;
function freshBox(model, fresh) {
  if (!fresh.length) {
    const row = nearest(model);
    return row ? `<div class="finish-box finish-medal">${medal(row.id, 0)}<div><small>${t('下一枚徽章')}</small><strong>${t(row.name)} · ${goalText(row, row.next)}</strong>${bar(row.part)}<span>${row.left ? t('還差 {weight} kg', { weight: row.left }) : amountText(row)}</span></div></div>` : '';
  }
  const rows = fresh.slice(0, SHOWN).map(entry => `<div class="finish-medal">${medal(entry.id, entry.tier ?? 'hidden')}<div><small>${t(entry.tier ? '新徽章' : '隱藏成就')}</small><strong>${t(entry.name)}${entry.tier ? ` · ${goalText(entry, entry.tiers[entry.tier - 1])}` : ''}</strong></div></div>`).join('');
  return `<div class="finish-box finish-fresh">${rows}${fresh.length > SHOWN ? `<small>${t('還有 {count} 枚', { count: fresh.length - SHOWN })}</small>` : ''}</div>`;
}
// 只放這次的收穫；時長修改、組間時間等收在「詳細」。
export function finishScreen({ title, minutes, progress, gains, fresh, model, growth, week, adjustable, details }) {
  const shown = gains.records.slice(0, SHOWN);
  const stats = [[minutes ?? '—', '分鐘', 'summary-minutes'], [gains.improved, '動作進步'], ...gains.records.length ? [[gains.records.length, '破紀錄']] : []];
  return `<div class="finish"><h2 id="summary-title" tabindex="-1" autofocus>${t('訓練完成')}</h2><p class="finish-day">${esc(title)}</p>${ring(progress)}
    <div class="finish-stats">${stats.map(([value, label, id]) => `<span><b${id ? ` id="${id}"` : ''}>${value}</b><small>${t(label)}</small></span>`).join('')}</div>
    ${freshBox(model, fresh)}
    ${shown.length ? `<ul class="finish-box finish-records" aria-label="${t('破紀錄')}">${shown.map(({ row, gain }) => `<li><span>${esc(displayExerciseName(row.exercise))}</span><b>${esc(formatRow(row, false, t, false))}</b><em>${gainText(gain)}</em></li>`).join('')}</ul>` : ''}
    ${growth}${weekLine(week)}
    <div class="finish-foot">${adjustable}<details class="finish-details"><summary>${t('詳細')}</summary><div>${details}</div></details></div>
    <button type="button" class="primary" data-action="close-summary">${t('好')}</button></div>`;
}

// 操作類成就先記在這台裝置，下一次存檔時一起寫進資料，不為了它另外同步一次。
const KEY = 'training-notebook-achievements', SHOW_MS = 4500;
export function createClaims({ owner, storage = globalThis.localStorage, toast }) {
  let memory = null, timer;
  const read = () => {
    let saved = memory;
    try { saved = JSON.parse(storage.getItem(KEY)) ?? memory; } catch { /* 讀不到時用這次開啟期間記得的。 */ }
    return saved && (saved.owner === null || saved.owner === owner()) ? saved.dates : {};
  };
  const write = dates => {
    memory = { owner: owner(), dates };
    try { storage.setItem(KEY, JSON.stringify(memory)); } catch { /* 私密模式只記到關閉頁面。 */ }
  };
  const pending = profile => Object.fromEntries(Object.entries(read()).filter(([id]) => !Object.hasOwn(profile.achievements ?? {}, id)));
  function announce(ids) {
    if (!ids.length) return;
    clearTimeout(timer);
    toast.innerHTML = ids.map(id => `<div>${medal(id, 'hidden')}<span><small>${t('隱藏成就')}</small><strong>${t(HIDDEN.find(entry => entry.id === id).name)}</strong></span></div>`).join('');
    toast.hidden = false;
    // 重新開啟才會蓋在剛打開的彈窗上面。
    try { toast.hidePopover?.(); toast.showPopover?.(); } catch { /* 舊瀏覽器照一般方式顯示。 */ }
    timer = setTimeout(() => { try { toast.hidePopover?.(); } catch { /* 同上。 */ } toast.hidden = true; }, SHOW_MS);
  }
  // 記下還沒拿過的，回傳這次新記的。
  function note(ids, profile) {
    const dates = pending(profile), fresh = ids.filter(id => !Object.hasOwn(profile.achievements ?? {}, id) && !Object.hasOwn(dates, id));
    if (fresh.length) write({ ...dates, ...Object.fromEntries(fresh.map(id => [id, localDate()])) });
    return fresh;
  }
  return {
    pending, note, announce,
    claim: (id, profile) => announce(note([id], profile)),
    // 從資料看得出做過的也一起記下。
    noteState: state => note(actionsInState(state, { ...state.profile.achievements, ...pending(state.profile) }), state.profile),
    withPending(profile) {
      const dates = pending(profile);
      return Object.keys(dates).length ? { ...profile, achievements: { ...profile.achievements, ...dates } } : profile;
    },
    settle(profile) { if (Object.keys(read()).length && !Object.keys(pending(profile)).length) write({}); },
  };
}
