// 成就頁、五級明細、結算畫面與操作類成就的提示（討論紀錄_278）。長度用 SVG 屬性畫，不寫 style。
import { medal } from './achievement-icons.mjs';
import { ONCE, TOTAL, TROPHIES, actionsInState, nearest } from './achievements.mjs';
import { formatRow, localDate } from './core.mjs';
import { bar } from './home-growth.mjs';
import { esc, formatDate, t } from './i18n.mjs';
import { displayExerciseName } from './library.mjs';

const tierCount = (row, tier) => Math.round(tier * row.scale * 1000) / 1000;
const fill = (key, row, tier) => t(key, { count: tierCount(row, tier), ...row.lift ? { lift: t(row.lift) } : {} });
const goalText = (row, tier) => fill(row.goal, row, tier);
const ruleText = (row, tier) => fill(row.rule, row, tier);
const amountText = row => [row.ratio ? Math.floor(row.value * row.scale * 100 + 1e-6) / 100 : Math.floor(row.value), ...row.next === null ? [] : [tierCount(row, row.next)]].join('／') + (row.percent ? '%' : '');

export const achievementTitle = model => `${t('nav.achievements')} ${model.count}／${TOTAL}`;
export function achievementsPage(model) {
  const rows = model.rows.map(row => `<li><button type="button" data-action="achievement" data-id="${row.id}" aria-haspopup="dialog">${medal(row.id, row.level)}
    <span class="achievement-name"><strong>${t(row.name)}</strong>${bar(row.part)}</span><span class="achievement-side">${amountText(row)}</span></button></li>`).join('');
  // 做一次就完成的與獎盃：還沒拿到也寫出條件。
  const single = (entry, side = '') => `<li data-once="${entry.id}"><div>${medal(entry.id, entry.date ? 'once' : 0)}<span class="achievement-name"><strong>${t(entry.name)}</strong><small>${t(entry.rule)}</small></span><span class="achievement-side">${entry.date ? esc(formatDate(entry.date, { short: true })) : side}</span></div></li>`;
  const list = group => model.once.filter(entry => entry.group === group).map(entry => single(entry)).join('')
    + model.trophies.filter(entry => entry.group === group).map(entry => single(entry, `${entry.done}／${entry.total}`)).join('');
  return `<section class="achievements"><h2>${t('訓練成就')}</h2><ul class="achievement-list">${rows}${list('training')}</ul>
    <h2>${t('App 功能成就')}</h2><ul class="achievement-list">${list('app')}</ul></section>`;
}
export function achievementDialog(model, id) {
  const row = model.rows.find(entry => entry.id === id);
  const left = row.left ? t('還差 {weight} kg', { weight: row.left }) : (row.ratio || row.percent) && model.needsWeight ? t('先填體重') : row.ratio ? '' : amountText(row);
  return `<div class="achievement-detail">${medal(id, row.level)}<h2 id="exercise-dialog-title">${t(row.name)}</h2></div><ol class="achievement-tiers">${row.tiers.map((tier, index) =>
    `<li class="${row.dates[index] ? '' : 'ahead'}">${medal(id, row.dates[index] ? index + 1 : 0)}<b>${ruleText(row, tier)}</b><span>${row.dates[index] ? esc(formatDate(row.dates[index])) : index === row.level ? left : ''}</span></li>`).join('')}</ol>`;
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
  const rows = fresh.slice(0, SHOWN).map(entry => `<div class="finish-medal">${medal(entry.id, entry.tier ?? 'once')}<div><small>${t(entry.total ? '獎盃' : entry.tier ? '新徽章' : '新成就')}</small><strong>${t(entry.name)}${entry.tier ? ` · ${goalText(entry, entry.tiers[entry.tier - 1])}` : ''}</strong></div></div>`).join('');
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
const KEY = 'training-notebook-achievements';
// trophies 回傳現在拿到的獎盃代號；獎盃拿到後就存下來，不再收回。
export function createClaims({ owner, storage = globalThis.localStorage, show, trophies = () => [] }) {
  let memory = null;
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
    for (const id of ids) {
      const trophy = TROPHIES.find(entry => entry.id === id), { name } = trophy ?? ONCE.find(entry => entry.id === id);
      show(`${medal(id, 'once')}<span><small>${t(trophy ? '獎盃' : '新成就')}</small><strong>${t(name)}</strong></span>`);
    }
  }
  // 記下還沒拿過的，回傳這次新記的。
  function note(ids, profile) {
    const dates = pending(profile), fresh = ids.filter(id => !Object.hasOwn(profile.achievements ?? {}, id) && !Object.hasOwn(dates, id));
    if (fresh.length) write({ ...dates, ...Object.fromEntries(fresh.map(id => [id, localDate()])) });
    return fresh;
  }
  const noteAll = (ids, profile) => { const fresh = note(ids, profile); return fresh.length ? [...fresh, ...note(trophies(), profile)] : fresh; };
  return {
    pending, note, announce,
    claim: (id, profile) => announce(noteAll([id], profile)),
    // 從資料看得出做過的也一起記下。
    noteState: state => noteAll(actionsInState(state, { ...state.profile.achievements, ...pending(state.profile) }), state.profile),
    withPending(profile) {
      const dates = pending(profile);
      return Object.keys(dates).length ? { ...profile, achievements: { ...profile.achievements, ...dates } } : profile;
    },
    settle(profile) { if (Object.keys(read()).length && !Object.keys(pending(profile)).length) write({}); },
  };
}
