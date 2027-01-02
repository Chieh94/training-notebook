// 首頁下方的成長面板（段位、經驗條與三大項數值，最下面是升級路線），以及訓練方式、性別與體重、段位表與升級動畫。
// 正式版的內容安全政策不收 style 屬性，長度一律用 SVG 屬性畫。
import { addDays } from './core.mjs';
import { esc, getLanguage, t } from './i18n.mjs';
import { RANK_STYLES, rankIcon, rankMark, rankName, stageName } from './rank-styles.mjs';
import { LEVEL_PERCENT, QUEST_REPS, QUEST_SETS, STARS, starRange, TOP_RANK } from './strength.mjs';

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

const partHead = (title, button) => `<div class="growth-head"><h2>${t(title)}</h2>${button}</div>`;
const modePill = view => pill(t(view === 'partial' ? '自由槓鈴訓練' : '器械訓練'), 'growth-mode');
function questList({ quests }) {
  const rows = quests.map(quest => {
    const { passed, sets, best, goal, unit } = quest, partial = !passed && sets > 0;
    const amount = partial ? `<b>${goal} ${unit}</b> ${t('{done}／{total} 組', { done: sets, total: QUEST_SETS })}` : `<b>${best}</b>／${goal} ${unit}`;
    return `<li class="${passed ? 'passed' : ''}"><i>${passed ? '✓' : t(`growth.${quest.id}`)}</i><div><strong>${t(quest.name)}</strong>${bar(passed ? 1 : Math.max(best / goal, sets / QUEST_SETS))}</div><span>${amount}</span></li>`;
  }).join('');
  const button = quests.every(quest => quest.passed) ? `<button type="button" class="primary wide-button" data-action="growth-barbell">${t('晉級自由槓鈴訓練')}</button>` : '';
  return `${partHead('解鎖三大項', modePill())}<div class="growth-tasks"><p class="growth-note">${t('各做 {sets} 組 × {reps} 下', { sets: QUEST_SETS, reps: QUEST_REPS })}</p><ul class="growth-quests">${rows}</ul>${button}</div>`;
}
function ownLevel({ level, levelPart }) {
  return `<div class="growth-own"><b class="growth-badge">Lv.${level}</b><div class="growth-head"><h2>${t('第 {level} 級', { level })}</h2>${modePill()}</div>
    <div class="growth-next">${bar(levelPart, 'gold')}<p class="growth-note">${levelGap({ levelPart })}</p></div></div>`;
}
function liftList({ lifts }) {
  const missing = lifts.missing.map(lift => t(LIFT_NAMES[lift])).join(t('、'));
  return `<div class="growth-head"><h2>${t('三大項 {done}／3', { done: lifts.done.length })}</h2>${modePill('partial')}</div><div><p class="growth-note">${esc(t('還差{lifts}', { lifts: missing }))}</p>
    <div class="growth-lifts">${Object.entries(LIFT_NAMES).map(([lift, name]) => { const done = lifts.done.includes(lift); return `<span class="${done ? 'done' : ''}">${bar(done ? 1 : 0)}${t(name)}${done ? ' ✓' : ''}</span>`; }).join('')}</div></div>`;
}
// 經驗條：分母是這顆星（小境界）到下一顆總共要多少公斤，分子是已經推進多少；全部練滿就寫 MAX。
const points = ({ from, to }) => Math.ceil(to) - Math.ceil(from);
const gained = rank => `${Math.max(0, points(rank) - rank.left)}／${points(rank)} kg`;
const expText = rank => rank.left === null ? 'EXP MAX' : `EXP ${gained(rank)}`;
// 修真與煉體版不寫 EXP，寫境界與這一重的修煉進度。
const realmText = (style, rank, amount) => `${rankName(style, rank)} 修煉進度：${amount}`;
// 修真與煉體版另外在兩端寫這一重與下一重的名稱，第五重的右端是下一個境界，全部練滿就沒有下一個。
function starEnds(rank, star, style) {
  const next = star < STARS ? stageName(style, rank, star + 1) : rank < TOP_RANK ? named(style, rank + 1) : '學無止境';
  return `<span lang="zh-Hant">${stageName(style, rank, star)}</span><span lang="zh-Hant">${next}</span>`;
}
const gapText = ({ style, rank, star, left }) => left === null ? '' : star < STARS || rank === TOP_RANK ? t(style === 'standard' ? '下一顆星還差 {weight} kg' : '下一重還差 {weight} kg', { weight: left })
  : t('升上{rank}還差 {weight} kg', { rank: named(style, rank + 1), weight: left });
const levelGap = ({ levelPart }) => t('再進步 {percent}% 升級', { percent: Math.max(0.1, (1 - levelPart) * LEVEL_PERCENT).toFixed(1) });
// 三大項各自的推估 PR，像角色的能力值；近 4 週有進步才寫加了多少。
function liftStats({ lifts }, today) {
  const since = addDays(today, -28), tenth = value => Math.round(value * 10) / 10;
  return `<div class="growth-stats" role="group" aria-label="${t('推估 PR')}">${lifts.records.map(({ lift, value, days }) => {
    const before = Math.max(0, ...[...days].filter(([date]) => date < since).map(([, best]) => best)), gain = before ? tenth(tenth(value) - tenth(before)) : 0;
    return `<div><span>${t(LIFT_NAMES[lift])}</span><b>${tenth(value)}<small>kg</small></b><em>${gain > 0 ? t('近 4 週 +{gain}', { gain }) : ''}</em></div>`;
  }).join('')}</div>`;
}
// 整塊點開都是段位表；性別與體重的按鈕疊在上面，所以點擊區另外放一顆蓋滿的按鈕。
function rankPart(model, today) {
  const { rank, curve } = model, button = pill(sexLabel(model), 'growth-body');
  if (!rank) return `${partHead('程度', button)}${liftStats(model, today)}`;
  const { style, from, to, left } = rank, { path } = RANK_STYLES[style], total = curve.at(-1).value, last = curve.at(-2)?.value ?? total, gain = Math.round(total - last);
  return `<div class="growth-rank"><button type="button" class="growth-open" data-action="growth-ranks" aria-label="${worded(style, '程度', '境界')} ${esc(named(style, rank.rank))}"></button>
      ${barbell(rank.rank)}<div class="growth-rank-name"><strong${chinese(style)}>${path ?? named(style, rank.rank)}</strong>${button}</div>${homeMarks(style, rank.rank, rank.star)}
      <div class="growth-next rank-${rank.rank}"><div class="growth-row"><b class="growth-exp"${chinese(style)}>${path ? realmText(style, rank.rank, rank.left === null ? '圓滿大成' : gained(rank)) : expText(rank)}</b><em>${gain > 0 ? t('上次 +{gain} kg', { gain }) : ''}</em></div>
        ${bar(rank.part, '', left === null ? 1 : Math.min(rank.part, Math.max(0, (last - from) / (to - from))))}<span class="growth-ends">${path ? starEnds(rank.rank, rank.star, style) : ''}</span></div></div>
    ${liftStats(model, today)}`;
}

const LOCK = '<svg class="rank-lock" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 9V6.5a4 4 0 0 1 8 0V9" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="9" width="12" height="8.5" rx="2" fill="currentColor"/></svg>';
const CHECK = '<svg class="path-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5l4.5 4.5 8.5-9.5"/></svg>';
// 升級路線：走過的綠色打勾，目前位置放大圖示，下一段是淡色圖示。自己的級數沒有圖示，用白色節點。
// 段位只看得到下一段，更後面的上鎖（P505）；還沒進三大項時第一格就是下一段。
function upgradePath({ view, rank, level, levelPart, value }) {
  const own = view === 'own', now = own ? level : rank?.rank ?? 0, style = rank?.style ?? 'standard';
  const first = Math.max(1, own ? now - 2 : Math.min(now - 2, TOP_RANK - 4));
  const [start, goal] = rank ? rank.thresholds.slice(now - 1, now + 1) : [], part = own ? levelPart : (value - start) / (goal - start);
  const nodes = Array.from({ length: 5 }, (_, index) => first + index).map(place => {
    const locked = !own && place > now + 1, state = place === now ? 'now' : place < now ? 'passed' : locked ? 'locked' : 'next';
    const name = locked ? '？？？' : own ? `Lv.${place}` : named(style, place), gap = state === 'next' && goal ? `<small>${t('還差 {weight} kg', { weight: Math.ceil(goal - value) })}</small>` : '';
    // 到下一段的連線頭尾被節點蓋住，進度只畫在看得到的中間那一段。
    const line = state === 'now' && (own || goal && now < TOP_RANK) ? bar(.33 + .47 * Math.min(1, Math.max(0, part))) : '';
    const art = !own && (state === 'now' || state === 'next');
    return `<li class="${state}"${state === 'now' ? ' aria-current="step"' : ''}>${line}<i${art ? ' class="art"' : ''}>${locked ? LOCK : state === 'passed' ? CHECK : art ? rankIcon(style, place) : ''}</i><span${locked || own ? '' : chinese(style)}>${name}</span>${gap}</li>`;
  }).join('');
  // 有段位時整條路線也點得開段位表。
  const open = rank ? `<button type="button" class="growth-open" data-action="growth-ranks" aria-label="${t('升級路線')}"></button>` : '';
  return `<div class="growth-route">${open}<ol class="growth-path" aria-label="${t('升級路線')}">${nodes}</ol></div>`;
}

const sexLabel = ({ rank }) => rank ? t('{sex}・{weight} kg', { sex: t(SEXES[rank.sex]), weight: rank.bodyweight }) : t('性別與體重');
export function growthCards(model, today) {
  // 還沒有能推估的動作（例如只做徒手）又選了維持器械訓練時，沒有進度可看。
  if (!model.visible || model.view === 'own' && !model.curve.length) return '';
  const part = { quests: questList, own: ownLevel, partial: liftList, total: rankPart }[model.view](model, today);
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
  <button type="button" data-action="growth-machine">${t('維持器械訓練')}</button><button type="button" class="primary" data-action="growth-barbell">${t('晉級自由槓鈴訓練')}</button></div>`;
export const unlockDialog = () => `<div class="growth-unlock">${barbell(0)}<h2 id="exercise-dialog-title">${t('解鎖三大項')}</h2><p>${t('深蹲・臥推・硬舉')}</p></div><div class="growth-choices">
  <button type="button" class="primary" data-action="growth-barbell">${t('晉級自由槓鈴訓練')}</button><button type="button" data-action="growth-machine">${t('維持器械訓練')}</button></div>`;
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
  const fill = box.querySelector('.growth-next rect'), exp = box.querySelector('.growth-exp'), gain = exp.nextElementSibling, ends = style !== 'standard' && box.querySelector('.growth-ends');
  const old = starRange(thresholds, rank, star - 1), start = Math.min(1, Math.max(0, (before - old.from) / (old.to - old.from)));
  const total = FILL + POP + REFILL, at = time => time / total, after = exp.textContent, endsAfter = ends.innerHTML, width = fill.getAttribute('width');
  exp.textContent = style === 'standard' ? `EXP ${points(old)}／${points(old)} kg` : realmText(style, rank, `${points(old)}／${points(old)} kg`);
  if (ends) ends.innerHTML = starEnds(rank, star - 1, style);
  fill.setAttribute('width', '100');
  light.classList.remove('lit');
  gain.animate([{ opacity: 0 }, { opacity: 0, offset: at(FILL + POP) }, { opacity: 1 }], total);
  const run = fill.animate([
    { transform: `scaleX(${start})`, easing: 'ease-out' }, { transform: 'scaleX(1)', offset: at(FILL) },
    { transform: 'scaleX(1)', offset: at(FILL + POP) }, { transform: 'scaleX(0)', offset: at(FILL + POP) }, { transform: `scaleX(${part})` },
  ], total);
  setTimeout(() => { light.classList.add('lit', 'earned'); }, FILL);
  setTimeout(() => { exp.textContent = after; if (ends) ends.innerHTML = endsAfter; }, FILL + POP);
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
      if (before.level && model.level > before.level) card()?.querySelector('.growth-badge')?.classList.add('earned');
    }
    if (model.view === 'quests' && model.quests.every(quest => quest.passed) && !before.unlocked) { next.unlocked = true; result = 'unlock'; }
    if (JSON.stringify(next) !== JSON.stringify(saved)) write(next);
    if (result === 'rank') celebrate(model);
    return result;
  };
}
