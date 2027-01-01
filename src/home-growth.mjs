// 首頁下方的「力量成長」與「累積訓練」兩張卡，以及訓練方式、性別與體重、段位表與升級動畫。
// 正式版的內容安全政策不收 style 屬性，長度一律用 SVG 屬性畫。
import { addDays, formatRow, weekStart } from './core.mjs';
import { esc, formatDate, getLanguage, t } from './i18n.mjs';
import { LEVEL_PERCENT, QUEST_REPS, QUEST_SETS, STARS, starRange, TOP_RANK } from './strength.mjs';

export const RANKS = ['', '入門', '初階', '中階', '高階', '菁英', '競技選手', '頂尖選手', '世界頂尖'];
const LIFT_NAMES = { squat: '深蹲', bench: '臥推', deadlift: 'growth.deadlift' };
const SEXES = { male: '男', female: '女' };
const WEEKS = 26, SEEN_KEY = 'training-notebook-growth';

// 每升一個段位，槓鈴兩邊各多一片。fresh 時最外側新加的一片帶滑入動畫。
export function barbell(plates, className = '', fresh = false) {
  let shapes = '<rect class="bar" x="4" y="27" width="192" height="6" rx="3"/><rect class="collar" x="58" y="22" width="5" height="16" rx="2"/><rect class="collar" x="137" y="22" width="5" height="16" rx="2"/>';
  // 七片以上縮窄，兩側才放得進槓子。
  const pitch = Math.min(8.6, 50 / plates), width = pitch - 1;
  for (let index = 0; index < plates; index++) {
    const height = 28 + index * 4.2, x = 55.6 - width - (plates - 1 - index) * pitch, added = fresh && index === plates - 1;
    for (const [side, left] of [['left', x], ['right', 200 - width - x]]) {
      shapes += `<rect class="plate plate-${index + 1}${added ? ` added-${side}` : ''}" x="${left.toFixed(1)}" y="${(30 - height / 2).toFixed(1)}" width="${width.toFixed(1)}" height="${height.toFixed(1)}" rx="2.6"/>`;
    }
  }
  return `<svg class="barbell ${className}" viewBox="0 0 200 60" aria-hidden="true">${shapes}</svg>`;
}
const stars = count => `<span class="growth-stars" role="img" aria-label="${esc(t('{count} 顆星', { count }))}">${Array.from({ length: STARS }, (_, index) => index + 1).map(index => `<i class="${index <= count ? 'lit' : ''}">★</i>`).join('')}</span>`;
const bar = (part, className = '') => `<svg class="growth-bar ${className}" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="${(Math.min(1, Math.max(0, part)) * 100).toFixed(1)}" height="10"/></svg>`;
const pill = (label, action) => `<button type="button" class="growth-pill" data-action="${action}">${esc(label)} <span aria-hidden="true">⌄</span></button>`;
const head = (title, button, value, unit) => `<div class="growth-head"><h2>${t(title)}</h2>${button}${value === null ? '' : `<span class="growth-value">${value}<small>${unit}</small></span>`}</div>`;
const number = value => Math.round(value).toLocaleString(getLanguage());

// 只升不降的階梯線：從第一次訓練畫到今天。
function curveChart(curve, today, total) {
  const width = 310, height = 70, base = height - 20, day = date => Date.parse(date);
  const start = day(curve[0].date), span = Math.max(1, day(today) - start);
  const low = curve[0].value, range = curve.at(-1).value - low || 1;
  const x = date => (6 + Math.min(1, (day(date) - start) / span) * (width - 14)).toFixed(1);
  const y = value => (base - 9 - (value - low) / range * (base - 19)).toFixed(1);
  const line = `M${x(curve[0].date)} ${y(low)}${curve.slice(1).map(point => `H${x(point.date)}V${y(point.value)}`).join('')}H${x(today)}`;
  return `<button type="button" class="growth-chart" data-action="${total ? 'growth-lifts' : 'growth-history'}" aria-label="${total ? `${t('三大項總和')} ${t('推估 PR')}` : t('看紀錄圖表')}"><svg viewBox="0 0 ${width} ${height}" aria-hidden="true">
    <path class="growth-area" d="${line}V${base}H${x(curve[0].date)}Z"/><path class="growth-line" d="${line}"/>
    <line class="growth-axis" x1="0" x2="${width}" y1="${base}" y2="${base}"/><circle class="growth-dot" cx="${x(today)}" cy="${y(curve.at(-1).value)}" r="5"/>
    <text x="4" y="${height - 4}">${esc(formatDate(curve[0].date, { short: true, year: curve[0].date.slice(0, 4) !== today.slice(0, 4) }))}</text><text x="${width - 4}" y="${height - 4}" text-anchor="end">${t('今天')}</text></svg></button>`;
}

function questList({ quests }) {
  const rows = quests.map(quest => {
    const { passed, sets, best, goal, unit } = quest, partial = !passed && sets > 0;
    const amount = partial ? `<b>${goal} ${unit}</b> ${t('{done}／{total} 組', { done: sets, total: QUEST_SETS })}` : `<b>${best}</b>／${goal} ${unit}`;
    return `<li class="${passed ? 'passed' : ''}"><i>${passed ? '✓' : t(`growth.${quest.id}`)}</i><div><strong>${t(quest.name)}</strong>${bar(passed ? 1 : Math.max(best / goal, sets / QUEST_SETS))}</div><span>${amount}</span></li>`;
  }).join('');
  const button = quests.every(quest => quest.passed) ? `<button type="button" class="primary wide-button" data-action="growth-barbell">${t('晉級自由槓鈴訓練')}</button>` : '';
  return `<div class="growth-part"><div class="growth-row"><strong>${t('解鎖三大項')}</strong><span>${t('各做 {sets} 組 × {reps} 下', { sets: QUEST_SETS, reps: QUEST_REPS })}</span></div><ul class="growth-quests">${rows}</ul>${button}</div>`;
}
function ownLevel({ level, levelPart }) {
  const left = Math.max(0.1, (1 - levelPart) * LEVEL_PERCENT).toFixed(1);
  return `<div class="growth-part growth-own"><b class="growth-badge">Lv.${level}</b><div><div class="growth-row"><strong>${t('第 {level} 級', { level })}</strong><span>${t('再進步 {percent}% 升級', { percent: left })}</span></div>${bar(levelPart, 'gold')}</div></div>`;
}
function liftList({ lifts }) {
  const missing = lifts.missing.map(lift => t(LIFT_NAMES[lift])).join(t('、'));
  return `<div class="growth-part"><div class="growth-row"><strong>${t('三大項 {done}／3', { done: lifts.done.length })}</strong><span>${esc(t('還差{lifts}', { lifts: missing }))}</span></div>
    <div class="growth-lifts">${Object.entries(LIFT_NAMES).map(([lift, name]) => { const done = lifts.done.includes(lift); return `<span class="${done ? 'done' : ''}">${bar(done ? 1 : 0)}${t(name)}${done ? ' ✓' : ''}</span>`; }).join('')}</div></div>`;
}
// 進度條兩端的重量；五顆星都有了，右端就是下一個段位。
const starEnds = ({ from, to }, rank, star) => `<span>${Math.ceil(from)} kg</span><span>${star < STARS || rank === TOP_RANK ? '<i>★</i>' : esc(t(RANKS[rank + 1]))} ${Math.ceil(to)} kg</span>`;
function rankPart({ rank }) {
  if (!rank) return '';
  const next = RANKS[rank.rank + 1];
  const gap = rank.left === null ? '' : rank.star < STARS || !next ? t('下一顆星還差 {weight} kg', { weight: rank.left }) : t('升上{rank}還差 {weight} kg', { rank: t(next), weight: rank.left });
  return `<button type="button" class="growth-part growth-rank" data-action="growth-ranks">${barbell(rank.rank)}<span class="growth-rank-name"><strong>${t(RANKS[rank.rank])}</strong>${stars(rank.star)}<small>${gap}</small></span><span aria-hidden="true">›</span>
    <span class="growth-next rank-${rank.rank}">${bar(rank.part)}<span class="growth-ends">${starEnds(rank, rank.rank, rank.star)}</span></span></button>`;
}

function trainingGrid(model, today) {
  const size = 9.6, step = 11.9, monday = weekStart(today), weeks = new Map();
  for (const session of model.trained) {
    const week = weekStart(session.date);
    if (!weeks.has(week)) weeks.set(week, []);
    weeks.get(week).push(session);
  }
  const columns = Array.from({ length: WEEKS }, (_, index) => addDays(monday, -7 * (WEEKS - 1 - index)));
  const rows = Math.max(4, ...columns.map(week => weeks.get(week)?.length ?? 0));
  const month = date => new Date(`${date}T12:00:00`).toLocaleDateString(getLanguage(), { month: 'short' });
  const starts = columns.flatMap((week, index) => !index || week.slice(0, 7) !== columns[index - 1].slice(0, 7) ? [index] : []);
  const cells = columns.map((week, column) => Array.from({ length: rows }, (_, index) => {
    const session = weeks.get(week)?.[index];
    return `<rect class="${session ? session.isPR ? 'pr' : 'trained' : ''}" x="${(column * step).toFixed(1)}" y="${((rows - 1 - index) * step).toFixed(1)}" width="${size}" height="${size}" rx="2.5"/>`;
  }).join('')).join('');
  // 兩個月份靠太近，或最後一格放不下時不寫字。
  const labels = starts.filter((column, index) => column < WEEKS - 2 && (starts[index + 1] ?? WEEKS) - column > 2)
    .map(column => `<text x="${(column * step).toFixed(1)}" y="${rows * step + 11}">${esc(month(columns[column]))}</text>`).join('');
  return `<svg class="growth-grid" viewBox="0 0 ${WEEKS * step - (step - size)} ${rows * step + 14}" aria-hidden="true">${cells}${labels}</svg>`;
}

const sexLabel = ({ rank }) => rank ? t('{sex}・{weight} kg', { sex: t(SEXES[rank.sex]), weight: rank.bodyweight }) : t('性別與體重');
export function growthCards(model, today) {
  if (!model.visible) return '';
  const { view, curve, value } = model, total = view === 'total';
  const title = total ? head('三大項總和', pill(sexLabel(model), 'growth-body'), number(value), 'kg')
    : head('力量成長', pill(t(view === 'partial' ? '自由槓鈴訓練' : '器械訓練'), 'growth-mode'), curve.length ? `+${number(value)}` : null, '%');
  const part = { quests: questList, own: ownLevel, partial: liftList, total: rankPart }[view](model);
  // 還沒有能推估的動作（例如只做徒手）又選了維持器械訓練時，沒有東西可以畫。
  const growth = curve.length || view !== 'own' ? `<section class="card growth-card">${title}${curve.length ? curveChart(curve, today, total) : ''}${part}</section>` : '';
  return `<div class="home-growth">${growth}<section class="card growth-card">
    <div class="growth-head"><h2>${t('累積訓練')}</h2><span class="growth-legend"><span><i class="trained"></i>${t('有練')}</span><span><i class="pr"></i>${t('破紀錄')}</span></span><span class="growth-value">${number(model.count)}<small>${t('growth.sessions')}</small></span></div>${trainingGrid(model, today)}</section></div>`;
}

export const modeDialog = () => `<h2 id="exercise-dialog-title">${t('訓練方式')}</h2><div class="growth-choices">
  <button type="button" data-action="growth-machine">${t('維持器械訓練')}</button><button type="button" class="primary" data-action="growth-barbell">${t('晉級自由槓鈴訓練')}</button></div>`;
export const unlockDialog = () => `<div class="growth-unlock">${barbell(0)}<h2 id="exercise-dialog-title">${t('解鎖三大項')}</h2><p>${t('深蹲・臥推・硬舉')}</p></div><div class="growth-choices">
  <button type="button" class="primary" data-action="growth-barbell">${t('晉級自由槓鈴訓練')}</button><button type="button" data-action="growth-machine">${t('維持器械訓練')}</button></div>`;
export const bodyDialog = (sex, weight) => `<h2 id="exercise-dialog-title">${t('性別與體重')}</h2><form id="growth-body-form"><div class="growth-sexes">${Object.entries(SEXES).map(([key, label]) =>
  `<label><input type="radio" name="sex" value="${key}" required ${sex === key ? 'checked' : ''}><span>${t(label)}</span></label>`).join('')}</div>
  <label class="field"><span>${t('體重 kg')}</span><input name="weight" type="number" inputmode="decimal" min="20" max="300" step="0.1" required value="${weight ?? ''}"></label>
  <div class="actions end"><button type="submit" class="primary">${t('儲存')}</button></div></form>`;
// 小數與紀錄頁的推估 PR 圖一致；總和用畫面上這三個數字加，才對得起來。
export function liftsDialog({ lifts }) {
  const tenth = value => Math.round(value * 10) / 10, amount = value => `<b>${tenth(value)}<small>kg</small></b>`;
  const rows = lifts.records.map(({ lift, value, date, row }) => `<li><strong>${t(LIFT_NAMES[lift])}</strong>
    <small>${esc(formatDate(date, { short: true }))} · ${esc(formatRow(row, false, t, false))}${row.actual.rpe == null ? '' : ` · RPE ${row.actual.rpe}`}</small>${amount(value)}</li>`).join('');
  return `<h2 id="exercise-dialog-title">${t('推估 PR')}</h2><ul class="growth-lift-records">${rows}
    <li><strong>${t('三大項總和')}</strong>${amount(lifts.records.reduce((sum, { value }) => sum + tenth(value), 0))}</li></ul>`;
}
// 最上面兩段平常不顯示，升上競技選手才揭曉（P498、P501）。
const REVEAL_RANK = 6;
const LOCK = '<svg class="rank-lock" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 9V6.5a4 4 0 0 1 8 0V9" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="9" width="12" height="8.5" rx="2" fill="currentColor"/></svg>';
export function ranksDialog(model) {
  const { rank } = model, revealed = rank.rank >= REVEAL_RANK;
  const rows = rank.thresholds.slice(0, revealed ? TOP_RANK : REVEAL_RANK).map((weight, index) => ({ weight, place: index + 1 })).reverse().map(({ weight, place }) =>
    `<li class="${place === rank.rank ? 'current' : place > rank.rank ? 'ahead' : ''}"${place === rank.rank ? ' aria-current="true"' : ''}>${barbell(place)}<strong>${t(RANKS[place])}</strong><span>${weight} kg</span><i>${place <= rank.rank ? '✓' : ''}</i></li>`).join('');
  return `<h2 id="exercise-dialog-title">${t('段位')}</h2><p class="hint">${esc(sexLabel(model))}</p>${revealed ? '' : `<p class="rank-hidden">${LOCK}<strong>${t('隱藏段位')}</strong><span>${t('升上競技選手後解鎖')}</span></p>`}<ol class="growth-ranks">${rows}</ol>`;
}

// 得到一顆星：進度條先跑滿，星星亮起，再從頭開始。畫面本來就是最後的樣子，動畫中斷也不會停在半途。
const FILL = 900, POP = 700, REFILL = 600;
function playStar(card, { rank: { rank, star, thresholds, part } }, before) {
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const box = card?.querySelector('.growth-rank'), light = box?.querySelectorAll('.growth-stars i')[star - 1];
  if (!light || reduced) return;
  const fill = box.querySelector('.growth-next rect'), ends = box.querySelector('.growth-ends'), left = box.querySelector('.growth-rank-name small');
  const old = starRange(thresholds, rank, star - 1), start = Math.min(1, Math.max(0, (before - old.from) / (old.to - old.from)));
  const total = FILL + POP + REFILL, at = time => time / total, after = ends.innerHTML, width = fill.getAttribute('width');
  ends.innerHTML = starEnds(old, rank, star - 1);
  fill.setAttribute('width', '100');
  light.classList.remove('lit');
  left.animate([{ opacity: 0 }, { opacity: 0, offset: at(FILL + POP) }, { opacity: 1 }], total);
  const run = fill.animate([
    { transform: `scaleX(${start})`, easing: 'ease-out' }, { transform: 'scaleX(1)', offset: at(FILL) },
    { transform: 'scaleX(1)', offset: at(FILL + POP) }, { transform: 'scaleX(0)', offset: at(FILL + POP) }, { transform: `scaleX(${part})` },
  ], total);
  setTimeout(() => { light.classList.add('lit', 'earned'); }, FILL);
  setTimeout(() => { ends.innerHTML = after; }, FILL + POP);
  const settle = () => fill.setAttribute('width', width);
  run.finished.then(settle, settle);
}

// 這台裝置上次看到的段位與級數；升級時才播動畫。改紀錄往下掉時跟著更新，不提示。
export function createGrowthMoments(box, storage = globalThis.localStorage) {
  box.addEventListener('click', event => { if (event.target.closest('button')) box.close(); });
  let memory = null;
  const read = () => { try { return JSON.parse(storage.getItem(SEEN_KEY)) ?? memory; } catch { return memory; } };
  const write = value => { memory = value; try { storage.setItem(SEEN_KEY, JSON.stringify(value)); } catch { /* 私密模式只記到關閉頁面。 */ } };
  function celebrate({ rank, value }, from) {
    const reveal = from < REVEAL_RANK && rank.rank >= REVEAL_RANK ? `<div class="rank-reveal"><p>${t('解鎖隱藏段位')}</p>${RANKS.slice(REVEAL_RANK + 1).map((name, index) => `<span>${barbell(REVEAL_RANK + 1 + index)}<b>${t(name)}</b></span>`).join('')}</div>` : '';
    box.innerHTML = `<div class="rank-up"><p class="rank-up-label">${t('升級')}</p>${barbell(rank.rank, 'rank-up-bar', true)}<h2 id="rank-up-title">${t(RANKS[rank.rank])}</h2>${stars(rank.star)}<p class="rank-up-total">${t('三大項總和')} ${number(value)} kg</p>${reveal}<button type="button" class="primary">${t('繼續')}</button></div>`;
    box.showModal();
  }
  // 回傳 'unlock' 時由呼叫端開啟解鎖三大項的彈窗。
  return function check(model, owner, card) {
    if (!model.visible) return null;
    const saved = read(), before = saved?.owner === owner ? saved : { owner }, next = { ...before };
    let result = null;
    if (model.rank) {
      const { rank, star, sex } = model.rank, place = rank * STARS + star, last = before.ladder;
      next.ladder = { place, sex, value: model.value };
      // 只有總和變高才算升級；改性別或體重換了門檻不算。
      if (last && last.sex === sex && place > last.place && model.value > last.value) {
        if (Math.floor((place - 1) / STARS) > Math.floor((last.place - 1) / STARS)) result = 'rank';
        else playStar(card(), model, last.value);
      }
    }
    if (model.view === 'own') {
      next.level = model.level;
      if (before.level && model.level > before.level) card()?.querySelector('.growth-badge')?.classList.add('earned');
    }
    if (model.view === 'quests' && model.quests.every(quest => quest.passed) && !before.unlocked) { next.unlocked = true; result = 'unlock'; }
    if (JSON.stringify(next) !== JSON.stringify(saved)) write(next);
    if (result === 'rank') celebrate(model, Math.floor((before.ladder.place - 1) / STARS));
    return result;
  };
}
