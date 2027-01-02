// 首頁下方的成長面板（段位、經驗條與三大項數值，最下面是升級路線），以及訓練方式、性別與體重、段位表與升級動畫。
// 正式版的內容安全政策不收 style 屬性，長度一律用 SVG 屬性畫。
import { addDays } from './core.mjs';
import { esc, getLanguage, t } from './i18n.mjs';
import { RANK_STYLES, rankIcon, rankMark, rankName, stageName } from './rank-styles.mjs';
import { LEVEL_PERCENT, QUEST_REPS, QUEST_SETS, QUEST_TOTAL, STARS, starRange, TOP_RANK } from './strength.mjs';

const LIFT_NAMES = { squat: '深蹲', bench: '臥推', deadlift: 'growth.deadlift' };
const SEXES = { male: '男', female: '女' };
const SEEN_KEY = 'training-notebook-growth';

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
const stars = (count, mark = '★', label = t('{count} 顆星', { count }), lang = '') => `<span class="growth-stars" role="img" aria-label="${esc(label)}"${lang}>${Array.from({ length: STARS }, (_, index) => index + 1).map(index => `<i class="${index <= count ? 'lit' : ''}">${mark}</i>`).join('')}</span>`;
const STAGES = ['第一重', '第二重', '第三重', '第四重', '第五重'];
// 標準版是星星，其他版本是小境界。style 沒帶時（例如舊的呼叫）當標準版。
// 境界與小境界在英文、日文介面也維持繁體中文，意境才不會跑掉。
const named = (style = 'standard', rank) => style === 'standard' ? t(rankName(style, rank)) : rankName(style, rank);
const chinese = style => !style || style === 'standard' ? '' : ' lang="zh-Hant"';
// 標準版叫「程度」，修真與煉體版叫「境界」。
const worded = (style, level, realm) => t(!style || style === 'standard' ? level : realm);
const stageText = (style, rank, star) => `${STAGES[star - 1]}．${stageName(style, rank, star)}`;
// 首頁三個版本都是五格圖案；修真與煉體版的小境界名稱留給報讀。
const homeMarks = (style, rank, star) => style === 'standard' ? stars(star, rankMark(style)) : stars(star, rankMark(style), `${rankName(style, rank)}${stageText(style, rank, star)}`, chinese(style));
const progress = (style = 'standard', rank, star) => style === 'standard' ? stars(star) : `<span class="growth-stage" lang="zh-Hant">${esc(stageText(style, rank, star))}</span>`;
const percent = part => Math.min(1, Math.max(0, part)) * 100;
// before 是這次訓練前的位置，多出來的那一段另外上色。
export const bar = (part, className = '', before = part) => `<svg class="growth-bar ${className}" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="${percent(part).toFixed(1)}" height="10"/>${before < part ? `<rect class="gained" x="${percent(before).toFixed(1)}" width="${(percent(part) - percent(before)).toFixed(1)}" height="10"/>` : ''}</svg>`;
const pill = (label, action) => `<button type="button" class="growth-pill" data-action="${action}">${esc(label)} <span aria-hidden="true">⌄</span></button>`;
const number = value => Math.round(value).toLocaleString(getLanguage());

const modePill = view => pill(t(view === 'partial' ? '自由槓鈴訓練' : '器械訓練'), 'growth-mode');
const tenth = value => Math.round(value * 10) / 10;
// 經驗條：分母是這顆星（小境界）到下一顆總共要多少公斤，分子是已經推進多少；全部練滿就寫 MAX。
const points = ({ from, to }) => Math.ceil(to) - Math.ceil(from);
const gained = rank => `${Math.max(0, points(rank) - rank.left)}／${points(rank)} kg`;
const expText = rank => rank.left === null ? 'EXP MAX' : `EXP ${gained(rank)}`;
// 修真與煉體版不寫 EXP，寫這一重的修煉進度。
const realmText = amount => `修煉中：${amount}`;
// 修真與煉體版另外在兩端寫這一重與下一重的名稱，第五重的右端是下一個境界，全部練滿就沒有下一個。
function starEnds(rank, star, style) {
  return [stageName(style, rank, star), star < STARS ? stageName(style, rank, star + 1) : rank < TOP_RANK ? named(style, rank + 1) : '學無止境'];
}
const gapText = ({ style, rank, star, left }) => left === null ? '' : star < STARS || rank === TOP_RANK ? t(style === 'standard' ? '下一顆星還差 {weight} kg' : '下一重還差 {weight} kg', { weight: left })
  : t('升上{rank}還差 {weight} kg', { rank: named(style, rank + 1), weight: left });
const levelGap = ({ levelPart }) => t('再進步 {percent}% 升級', { percent: Math.max(0.1, (1 - levelPart) * LEVEL_PERCENT).toFixed(1) });
// 近 4 週比之前最好的一次多了多少；之前沒有紀錄就不寫。
function monthGain(entries, best, today) {
  const since = addDays(today, -28), before = Math.max(0, ...entries.filter(([date]) => date < since).map(([, value]) => value));
  const gain = before ? tenth(tenth(best) - tenth(before)) : 0;
  return gain > 0 ? t('近 4 週 +{gain}', { gain }) : '';
}
const stat = ({ name, value, unit = 'kg', note = '', done = false }) => `<div><span>${t(name)}</span><b>${value === null ? '—' : `${value}<small>${unit}</small>`}</b><em${done ? ' class="done"' : ''}>${note}</em></div>`;
const statRow = (label, items) => `<div class="growth-stats" role="group" aria-label="${label}">${items.map(stat).join('')}</div>`;
// 三大項各自的推估 PR，像角色的能力值；還沒做過的那一項是一條橫線。
const liftStats = ({ lifts }, today) => statRow(t('推估 PR'), Object.entries(LIFT_NAMES).map(([lift, name]) => {
  const record = lifts.records.find(entry => entry.lift === lift);
  return record ? { name, value: tenth(record.value), note: monthGain([...record.days], record.value, today) } : { name, value: null };
}));
// 新手的三格是要達標的三項器械；過關重量做到一半時寫做到第幾組。
const questStats = ({ quests }) => statRow(t('解鎖三大項'), quests.map(({ name, unit, goal, best, sets, passed }) => {
  const trying = !passed && sets > 0;
  return { name, value: trying ? goal : tenth(best), unit: trying ? ` ${unit}` : `/${goal} ${unit}`, done: passed,
    note: passed ? `✓ ${t('達標')}` : trying ? t('{done}／{total} 組', { done: sets, total: QUEST_SETS }) : t('還差 {amount}', { amount: `${tenth(goal - best)} ${unit}` }) };
}));
const machineStats = ({ machines }, today) => statRow(t('器械訓練'), machines.map(({ name, unit, loads }) => {
  if (!loads.length) return { name, value: null };
  const best = Math.max(...loads.map(entry => entry.load));
  return { name, value: tenth(best), unit, note: monthGain(loads.map(entry => [entry.date, entry.load]), best, today) };
}));

// 新手、器械、三大項都用同一個版面：槓鈴與名稱、五格圖案、經驗條、三格數值，換階段時位置不動。
// gain 寫在經驗條黃色那一段的正下方；太靠邊時往中間讓，才不會蓋到兩端的小境界名稱或超出卡片。
function board({ plates, title, lang = '', button, marks, exp, hint = '', part, before = part, gain = '', ends = ['', ''], open = '', stats, choices = '' }) {
  const edge = ends[0] || ends[1] ? 23 : 10, center = Math.min(100 - edge, Math.max(edge, (percent(before) + percent(part)) / 2));
  const label = gain && before < part ? `<svg class="growth-gain"><text x="${center.toFixed(1)}%" y="50%" text-anchor="middle" dominant-baseline="central">${gain}</text></svg>` : '';
  return `<div class="growth-rank">${open}
      ${barbell(plates)}<div class="growth-rank-name"><strong${lang}>${title}</strong>${button}</div>${marks}
      <div class="growth-next rank-${Math.max(1, plates)}"><div class="growth-row"><b class="growth-exp"${lang}>${exp}</b>${hint ? `<small>${hint}</small>` : ''}</div>
        ${bar(part, '', before)}<div class="growth-ends">${ends.map(end => `<span${lang}>${end}</span>`).join('')}${label}</div></div></div>
    ${stats}${choices}`;
}
const gainText = (value, unit) => value > 0 ? `+${value}${unit}` : '';
function questBoard(model) {
  const { points: now, pointsBefore: last } = model, size = QUEST_TOTAL / STARS, star = Math.min(STARS, Math.floor(now / size + 1e-9) + 1), from = size * (star - 1);
  const passed = model.quests.every(quest => quest.passed);
  return board({ plates: 0, title: t('新手'), button: modePill(), marks: homeMarks('standard', 0, star), exp: `EXP ${Math.floor(now - from + 1e-9)}／${size} kg`,
    hint: passed ? '' : t('每項做滿 {sets} 組 × {reps} 下', { sets: QUEST_SETS, reps: QUEST_REPS }),
    part: (now - from) / size, before: Math.max(0, last - from) / size, gain: gainText(Math.round(now - last), ' kg'), stats: questStats(model),
    choices: passed ? `<div class="growth-pick"><button type="button" data-action="growth-machine">${t('繼續器械訓練')}</button><button type="button" class="primary" data-action="growth-barbell">${t('換成自由槓鈴')}</button></div>` : '' });
}
function ownBoard(model, today) {
  const { level, levelPart, value, curve } = model, last = curve.at(-2)?.value ?? value;
  return board({ plates: Math.min(level, TOP_RANK), title: t('器械 Lv.{level}', { level }), button: modePill(), marks: homeMarks('standard', 0, Math.min(STARS, Math.floor(levelPart * STARS + 1e-9) + 1)),
    exp: `EXP ${(Math.floor(levelPart * LEVEL_PERCENT * 10 + 1e-9) / 10)}／${LEVEL_PERCENT} %`, part: levelPart, before: Math.max(0, last / LEVEL_PERCENT - (level - 1)), gain: gainText(tenth(value - last), '%'), stats: machineStats(model, today) });
}
// 還排不出程度（三大項沒做齊，或沒填性別與體重）時，先停在第一階。
function firstBoard(model, today) {
  const { done, missing } = model.lifts;
  return board({ plates: 1, title: named('standard', 1), button: missing.length ? modePill('partial') : pill(sexLabel(model), 'growth-body'), marks: homeMarks('standard', 1, 1), exp: t('三大項 {done}／3', { done: done.length }), part: done.length / 3,
    ends: [missing.length ? esc(t('還差{lifts}', { lifts: missing.map(lift => t(LIFT_NAMES[lift])).join(t('、')) })) : t('填性別與體重就能看程度'), ''], stats: liftStats(model, today) });
}
// 整塊點開都是段位表；性別與體重的按鈕疊在上面，所以點擊區另外放一顆蓋滿的按鈕。
function rankBoard(model, today) {
  const { rank, curve } = model;
  if (!rank) return firstBoard(model, today);
  const { style, from, to, left } = rank, { path } = RANK_STYLES[style], total = curve.at(-1).value, last = curve.at(-2)?.value ?? total;
  return board({ plates: rank.rank, title: path ?? named(style, rank.rank), lang: chinese(style), button: pill(sexLabel(model), 'growth-body'), marks: homeMarks(style, rank.rank, rank.star),
    exp: !path ? expText(rank) : left === null ? '圓滿大成' : realmText(gained(rank)),
    part: rank.part, before: left === null ? 1 : Math.min(rank.part, Math.max(0, (last - from) / (to - from))), gain: gainText(Math.round(total - last), ' kg'),
    ends: path ? starEnds(rank.rank, rank.star, style) : ['', ''], stats: liftStats(model, today),
    open: `<button type="button" class="growth-open" data-action="growth-ranks" aria-label="${worded(style, '程度', '境界')} ${esc(named(style, rank.rank))}"></button>` });
}

const LOCK = '<svg class="rank-lock" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 9V6.5a4 4 0 0 1 8 0V9" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="9" width="12" height="8.5" rx="2" fill="currentColor"/></svg>';
const CHECK = '<svg class="path-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5l4.5 4.5 8.5-9.5"/></svg>';
// 升級路線：走過的綠色打勾，目前位置放大圖示，下一段是淡色圖示。新手排在第一階前面。
// 只看得到下一段，更後面的上鎖（P505）。
function upgradePath({ view, rank, level, levelPart, value, points: score }) {
  const own = view === 'own', quests = view === 'quests', now = own ? level : quests ? 0 : rank?.rank ?? 1, style = rank?.style ?? 'standard';
  const first = own ? Math.max(1, now - 2) : Math.max(quests ? 0 : 1, Math.min(now - 2, TOP_RANK - 4));
  const [start, goal] = quests ? [0, QUEST_TOTAL] : rank ? rank.thresholds.slice(now - 1, now + 1) : [], total = quests ? score : value;
  const part = own ? levelPart : goal ? (total - start) / (goal - start) : 0;
  const nodes = Array.from({ length: 5 }, (_, index) => first + index).map(place => {
    const locked = place > now + 1, state = place === now ? 'now' : place < now ? 'passed' : locked ? 'locked' : 'next';
    const name = locked ? '？？？' : own ? `Lv.${place}` : place ? named(style, place) : t('新手'), left = Math.ceil(goal - total - 1e-9);
    const gap = state === 'next' && goal ? `<small>${left > 0 ? t('還差 {amount}', { amount: `${left} kg` }) : t('可以晉級')}</small>` : '';
    // 到下一段的連線頭尾被節點蓋住，進度只畫在看得到的中間那一段。
    const line = state === 'now' && (own || now < TOP_RANK) ? bar(.33 + .47 * Math.min(1, Math.max(0, part))) : '';
    const art = state === 'now' || state === 'next';
    return `<li class="${state}"${state === 'now' ? ' aria-current="step"' : ''}>${line}<i${art ? ' class="art"' : ''}>${locked ? LOCK : art ? rankIcon(style, Math.min(place, TOP_RANK)) : CHECK}</i><span${locked || own ? '' : chinese(style)}>${name}</span>${gap}</li>`;
  }).join('');
  // 有段位時整條路線也點得開段位表。
  const open = rank ? `<button type="button" class="growth-open" data-action="growth-ranks" aria-label="${t('升級路線')}"></button>` : '';
  return `<div class="growth-route">${open}<ol class="growth-path" aria-label="${t('升級路線')}">${nodes}</ol></div>`;
}

const sexLabel = ({ rank }) => rank ? t('{sex}・{weight} kg', { sex: t(SEXES[rank.sex]), weight: rank.bodyweight }) : t('性別與體重');
export function growthCards(model, today) {
  if (!model.visible) return '';
  const part = { quests: questBoard, own: ownBoard, partial: firstBoard, total: rankBoard }[model.view](model, today);
  return `<div class="home-growth"><section class="card growth-card"><div class="growth-part">${part}</div>${upgradePath(model)}</section></div>`;
}

// 結算畫面用的一格：這次訓練讓段位、級數或解鎖進度前進多少。
// 首頁還沒出現成長卡時（沒練滿兩次）這裡也不顯示。
export function finishGrowth(model, before) {
  if (!model.visible) return '';
  const box = (title, gain, part, from, note, art = '') => `<div class="finish-box finish-growth${art ? ' with-art' : ''}">${art}<span>${title}</span><b>${gain}</b>${bar(part, '', from)}<small>${note}</small></div>`;
  const { view, rank, level, levelPart, quests, lifts, curve } = model;
  if (view === 'total') {
    if (!rank) return '';
    const { style, star, part, from, to } = rank, old = before.view === view ? before.value : model.value;
    const gain = Math.round((model.value - old) * 10) / 10;
    return box(`<strong${chinese(style)}>${named(style, rank.rank)}</strong> ${progress(style, rank.rank, star)}`, gain > 0 ? `+${gain} kg` : '', part, gain > 0 ? Math.max(0, (old - from) / (to - from)) : part, gapText(rank), rankIcon(style, rank.rank));
  }
  if (view === 'own') return curve.length ? box(`<strong>Lv.${level}</strong>`, '', levelPart, before.view !== view || !before.curve?.length ? levelPart : before.level === level ? before.levelPart : before.level < level ? 0 : levelPart, levelGap(model)) : '';
  const done = view === 'quests' ? quests.filter(quest => quest.passed).length : lifts.done.length;
  return box(`<strong>${t(view === 'quests' ? '解鎖三大項' : '三大項總和')}</strong>`, `${done}／3`, done / 3, done / 3, view === 'quests' ? t('各做 {sets} 組 × {reps} 下', { sets: QUEST_SETS, reps: QUEST_REPS }) : esc(t('還差{lifts}', { lifts: lifts.missing.map(lift => t(LIFT_NAMES[lift])).join(t('、')) })));
}

export const modeDialog = () => `<h2 id="exercise-dialog-title">${t('訓練方式')}</h2><div class="growth-choices">
  <button type="button" data-action="growth-machine">${t('繼續器械訓練')}</button><button type="button" class="primary" data-action="growth-barbell">${t('換成自由槓鈴')}</button></div>`;
export const unlockDialog = () => `<div class="growth-unlock">${barbell(0)}<h2 id="exercise-dialog-title">${t('解鎖三大項')}</h2><p>${t('深蹲・臥推・硬舉')}</p></div><div class="growth-choices">
  <button type="button" class="primary" data-action="growth-barbell">${t('換成自由槓鈴')}</button><button type="button" data-action="growth-machine">${t('繼續器械訓練')}</button></div>`;
export const bodyDialog = (sex, weight) => `<h2 id="exercise-dialog-title">${t('性別與體重')}</h2><form id="growth-body-form"><div class="growth-sexes">${Object.entries(SEXES).map(([key, label]) =>
  `<label><input type="radio" name="sex" value="${key}" required ${sex === key ? 'checked' : ''}><span>${t(label)}</span></label>`).join('')}</div>
  <label class="field"><span>${t('體重 kg')}</span><input name="weight" type="number" inputmode="decimal" min="20" max="300" step="0.1" required value="${weight ?? ''}"></label>
  <div class="actions end"><button type="submit" class="primary">${t('儲存')}</button></div></form>`;
// 只列已經達到的段位與下一段，更高的先鎖起來（P505）。
export function ranksDialog(model) {
  const { rank } = model, { style } = rank, shown = Math.min(TOP_RANK, rank.rank + 1);
  const rows = rank.thresholds.slice(0, shown).map((weight, index) => ({ weight, place: index + 1 })).reverse().map(({ weight, place }) => {
    const current = place === rank.rank, state = `class="${current ? 'current' : place > rank.rank ? 'ahead' : ''}"${current ? ' aria-current="true"' : ''}`;
    const mark = reached => `<i>${reached ? '✓' : ''}</i>`, cells = stage => `${rankIcon(style, place)}<strong${chinese(style)}>${named(style, place)}${stage}</strong><span>${weight} kg</span>${mark(place <= rank.rank)}`;
    if (style === 'standard') return `<li ${state}>${cells('')}</li>`;
    // 點開看這個境界的五個小境界與各自的起點。
    const stages = STAGES.map((_, index) => index + 1).map(star => {
      const now = current && star === rank.star, reached = place < rank.rank || current && star <= rank.star;
      return `<li class="${now ? 'now' : reached ? '' : 'ahead'}"><b lang="zh-Hant">${stageText(style, place, star)}</b><span>${Math.ceil(starRange(rank.thresholds, place, star).from)} kg</span>${mark(reached)}</li>`;
    }).join('');
    // 走完的境界寫圓滿大成；進行中的寫目前小境界，展開後清單裡就有，由樣式收起。
    const done = place < rank.rank || place === TOP_RANK && current && rank.left === null;
    const note = done ? '<small>圓滿大成</small>' : current ? `<small class="at-stage">${stageText(style, place, rank.star)}</small>` : '';
    return `<li ${state}><details><summary>${cells(note)}</summary><ol>${stages}</ol></details></li>`;
  }).join('');
  const choices = Object.entries(RANK_STYLES).map(([key, { label }]) => `<option value="${key}" ${key === style ? 'selected' : ''}>${t(label)}</option>`).join('');
  return `<div class="rank-head"><h2 id="exercise-dialog-title">${worded(style, '程度', '境界')}</h2><select id="rank-style" aria-label="${t('名稱版本')}">${choices}</select></div><p class="hint">${esc(sexLabel(model))}</p>
    ${shown < TOP_RANK ? `<p class="rank-hidden">${LOCK}<strong>${worded(style, '隱藏程度', '隱藏境界')}</strong><span>${t('晉級後逐一解鎖')}</span></p>` : ''}<ol class="growth-ranks${style === 'standard' ? '' : ' with-icon'}">${rows}</ol>`;
}

// 得到一顆星：進度條先跑滿，星星亮起，再從頭開始。畫面本來就是最後的樣子，動畫中斷也不會停在半途。
const FILL = 900, POP = 700, REFILL = 600;
function playStar(card, { rank: { rank, star, thresholds, part, style } }, before) {
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const box = card?.querySelector('.growth-rank'), light = box?.querySelectorAll('.growth-stars i')[star - 1];
  if (!light || reduced) return;
  const fill = box.querySelector('.growth-next rect'), exp = box.querySelector('.growth-exp'), gain = box.querySelector('.growth-gain'), ends = style === 'standard' ? [] : [...box.querySelectorAll('.growth-ends span')];
  const old = starRange(thresholds, rank, star - 1), start = Math.min(1, Math.max(0, (before - old.from) / (old.to - old.from)));
  const total = FILL + POP + REFILL, at = time => time / total, after = exp.textContent, width = fill.getAttribute('width');
  exp.textContent = style === 'standard' ? `EXP ${points(old)}／${points(old)} kg` : realmText(`${points(old)}／${points(old)} kg`);
  const write = place => ends.forEach((end, index) => { end.textContent = starEnds(rank, place, style)[index]; });
  write(star - 1);
  fill.setAttribute('width', '100');
  light.classList.remove('lit');
  gain?.animate([{ opacity: 0 }, { opacity: 0, offset: at(FILL + POP) }, { opacity: 1 }], total);
  const run = fill.animate([
    { transform: `scaleX(${start})`, easing: 'ease-out' }, { transform: 'scaleX(1)', offset: at(FILL) },
    { transform: 'scaleX(1)', offset: at(FILL + POP) }, { transform: 'scaleX(0)', offset: at(FILL + POP) }, { transform: `scaleX(${part})` },
  ], total);
  setTimeout(() => { light.classList.add('lit', 'earned'); }, FILL);
  setTimeout(() => { exp.textContent = after; write(star); }, FILL + POP);
  const settle = () => fill.setAttribute('width', width);
  run.finished.then(settle, settle);
}

// 這台裝置上次看到的段位與級數；升級時才播動畫。改紀錄往下掉時跟著更新，不提示。
export function createGrowthMoments(box, storage = globalThis.localStorage) {
  box.addEventListener('click', event => { if (event.target.closest('button')) box.close(); });
  let memory = null;
  const read = () => { try { return JSON.parse(storage.getItem(SEEN_KEY)) ?? memory; } catch { return memory; } };
  const write = value => { memory = value; try { storage.setItem(SEEN_KEY, JSON.stringify(value)); } catch { /* 私密模式只記到關閉頁面。 */ } };
  function celebrate({ rank: { rank, star, style = 'standard' }, value }) {
    const next = rank < TOP_RANK ? `<div class="rank-reveal"><p>${worded(style, '解鎖隱藏程度', '解鎖隱藏境界')}</p>${rankIcon(style, rank + 1)}<b${chinese(style)}>${named(style, rank + 1)}</b></div>` : '';
    box.innerHTML = `<div class="rank-up"><p class="rank-up-label">${t('升級')}</p>${style === 'standard' ? barbell(rank, 'rank-up-bar', true) : rankIcon(style, rank, 'rank-up-bar')}<h2 id="rank-up-title"${chinese(style)}>${named(style, rank)}</h2>${progress(style, rank, star)}<p class="rank-up-total">${t('三大項總和')} ${number(value)} kg</p>${next}<button type="button" class="primary">${t('繼續')}</button></div>`;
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
      if (before.level && model.level > before.level) card()?.querySelector('.growth-stars i')?.classList.add('earned');
    }
    if (model.view === 'quests' && model.quests.every(quest => quest.passed) && !before.unlocked) { next.unlocked = true; result = 'unlock'; }
    if (JSON.stringify(next) !== JSON.stringify(saved)) write(next);
    if (result === 'rank') celebrate(model);
    return result;
  };
}
