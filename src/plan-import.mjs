import { DEFAULT_REST_SECONDS, createPlanItem, currentProgram, planExercise } from './core.mjs';
import { matchesExerciseName, similarExercises } from './library.mjs';
import { isWalk, physicalStock, planWeightUnit } from './card-measures.mjs';
import { effectiveRest, groupMembership } from './training-groups.mjs';
import { nearestLoad } from './progression.mjs';
import { dumbbellDisplayWeight, nativeWeightFields, snapshotWeightUnit } from './plates.mjs';

const START = '【課表修改】', END = '【結束】';
const MAX_SETS = 20;

// 附在週報與課表後面，讓 AI 用固定格式回覆；貼回來才認得出來。
export const REPLY_FORMAT = `## 回覆方式

請依漸進超負荷原則，檢查下週課表哪些動作要加重、減重或調整。
只回覆「【課表修改】」到「【結束】」這一段，放在程式碼區塊裡，讓我直接複製貼回 App。前後不要加說明、分析或其他建議。我另外提問時，才在這一段之後回答。
都不用改時，只回覆「這週不用修改」。

- 一行一個動作，只列要改的。依序寫：訓練日｜動作名稱｜組數×次數｜重量。動作名稱請照上面的寫法。
- 次數寫一個數字。按秒、步或公尺記的動作，次數的位置改寫那個數字。
- 重量寫數字和單位；不改就寫「重量不變」，徒手或只記秒數的動作省略。
- 要改組間休息時，在最後加「｜休息 120 秒」。
- 新增動作寫「訓練一｜新增｜動作名稱｜3×10｜20 kg」，刪除寫「訓練一｜刪除｜動作名稱」。

${START}
訓練一｜動作名稱｜5×3｜100 kg
訓練二｜動作名稱｜3×10｜重量不變｜休息 120 秒
${END}`;

export const withReplyFormat = markdown => `${markdown.trimEnd()}\n\n${REPLY_FORMAT}\n`;

const digits = '一二三四五六七';
const halfWidth = text => text.replace(/[０-９Ａ-Ｚａ-ｚ．：／（）＊＋－]/g, char => String.fromCharCode(char.charCodeAt(0) - 0xFEE0)).replace(/　/g, ' ');

function readDay(text) {
  // 取過名稱的訓練日匯出成「訓練一（胸）」，AI 常連名稱一起抄。
  const match = /^訓練\s*([一二三四五六七]|[1-7])\s*(?:\(.*\)|[·・].*)?$/.exec(text);
  return match ? digits.indexOf(match[1]) + 1 || Number(match[1]) : null;
}
const readSets = text => /^(\d+)\s*組?\s*[×xX*✕]\s*(\d+(?:\.\d+)?)\s*(?:下|次|秒|步|公尺|m)?$/.exec(text);
const looksLikeSets = text => /^\d+\s*組?\s*[×xX*✕]/.test(text);
function readRest(text) {
  const match = /^(?:組間)?休息?\s*[:：]?\s*(?:(\d+):([0-5]\d)|(\d+)\s*(秒|分鐘|分)?)$/.exec(text);
  if (!match) return null;
  if (match[1] !== undefined) return Number(match[1]) * 60 + Number(match[2]);
  return Number(match[3]) * (match[4]?.startsWith('分') ? 60 : 1);
}
const keepsWeight = text => /^(?:重量)?\s*(?:不變|維持|照舊)$/.test(text);
function readWeight(text) {
  const match = /^(輔助|外加|加重|單顆|每顆|每邊)?\s*(\d+(?:\.\d+)?)\s*(kg|公斤|lbs?|磅)?$/i.exec(text);
  if (!match) return null;
  const unit = !match[3] ? null : /^(kg|公斤)$/i.test(match[3]) ? 'kg' : 'lb';
  return { value: Number(match[2]), unit, kind: match[1] ?? '' };
}

// 逐行讀成 { line, day, action, name, … }；讀不懂的行帶 error，不猜。
export function parsePlanReply(text) {
  const source = halfWidth(String(text ?? '')).replace(/\r\n?/g, '\n');
  const from = source.lastIndexOf(START);
  const to = from < 0 ? -1 : source.indexOf(END, from);
  const body = from < 0 ? source : source.slice(from + START.length, to < 0 ? undefined : to);
  const entries = [];
  for (const raw of body.split('\n')) {
    const line = raw.replace(/^[\s>*•-]+/, '').replace(/^\d+[.、]\s*/, '').replace(/\*\*|`/g, '').replace(/^\||\|$/g, '').trim();
    if (!/[|｜]/.test(line) || !/^訓練/.test(line)) {
      // 標記之間只該有修改；其他文字也列出來，避免漏改沒發現。
      if (from >= 0 && line) entries.push({ line, error: '看不懂這一行' });
      continue;
    }
    entries.push({ line, ...readLine(line.split(/[|｜]/).map(part => part.trim()).filter(Boolean)) });
  }
  return entries;
}

// 回覆方式請 AI 在都不用改時只說這一句。
export const saysNoChanges = text => /^(?:這週|本週|這次)?(?:都|皆)?(?:不用|不需|不需要|無需)修改$/.test(String(text ?? '').replace(/[\s「」`*。.！!]/g, ''));

function readLine([dayText, ...rest]) {
  const day = readDay(dayText);
  if (!day) return { error: '看不懂訓練日' };
  const action = { 新增: 'add', 刪除: 'remove', 移除: 'remove' }[rest[0]] ?? 'change';
  if (action !== 'change') rest.shift();
  const name = rest.shift();
  if (!name || looksLikeSets(name)) return { day, action, error: '缺少動作名稱' };
  const entry = { day, action, name };
  if (action === 'remove') return rest.length ? { ...entry, error: '看不懂這一行' } : entry;
  for (const part of rest) {
    const sets = readSets(part), weight = readWeight(part), seconds = readRest(part);
    if (sets && !entry.count) Object.assign(entry, { count: Number(sets[1]), value: Number(sets[2]) });
    else if (looksLikeSets(part)) return { ...entry, error: '次數要寫一個數字' };
    else if (seconds !== null && entry.restSeconds === undefined) entry.restSeconds = seconds;
    else if (keepsWeight(part)) continue;
    else if (part === '徒手' && !entry.weight) entry.weight = { value: null, unit: null, kind: '徒手' };
    else if (weight && !entry.weight) entry.weight = weight;
    else return { ...entry, error: '看不懂這一行' };
  }
  if (action === 'add' && !entry.count) return { ...entry, error: '缺少組數和次數' };
  if (entry.count !== undefined && (entry.count < 1 || entry.count > MAX_SETS || !(entry.value > 0))) return { ...entry, error: '組數或次數不合理' };
  if (!entry.count && !entry.weight && entry.restSeconds === undefined) return { ...entry, error: '沒有寫要改什麼' };
  return entry;
}

const nameMatches = (move, name) => matchesExerciseName(move, name, true);
// 有些回覆會連肌群或口徑的括號一起抄。
const plainName = name => name.replace(/\s*[（(][^（）()]*[）)]\s*$/, '');
function findByName(list, moveOf, name) {
  const found = list.filter(entry => nameMatches(moveOf(entry), name));
  return found.length || plainName(name) === name ? found : list.filter(entry => nameMatches(moveOf(entry), plainName(name)));
}

function weightFields(move, weight) {
  const unloaded = move.mode === 'time' || move.weightBasis === 'bodyweight';
  if (weight.value === null) return unloaded ? {} : move.weightBasis === 'added' ? { fields: { weight: null } } : { error: '這張卡要寫重量' };
  if (unloaded) return { error: '這張卡不記重量' };
  const unit = snapshotWeightUnit(move);
  if (weight.unit && weight.unit !== unit) return { error: '這張卡的單位是 {unit}', values: { unit } };
  if (weight.kind === '輔助' && !['assisted', 'added'].includes(move.weightBasis)) return { error: '這張卡不是輔助重量' };
  if (['外加', '加重'].includes(weight.kind) && !['weighted', 'added'].includes(move.weightBasis)) return { error: '這張卡不是外加重量' };
  const value = weight.kind === '輔助' && move.weightBasis === 'added' ? -weight.value : weight.value;
  const fields = nativeWeightFields(value, unit, move.weightBasis);
  if (fields.weightLb == null) delete fields.weightLb;
  if (physicalStock(move)) fields.stockUnit = unit;
  return { fields };
}

// 器材配不出來的重量照收，另外標出最接近的，讓使用者自己決定。
function unavailableLoad(move, card, weight, { profile, defaults }) {
  if (!(weight?.value > 0) || move.weightBasis === 'bodyweight') return {};
  const unit = snapshotWeightUnit(move), nearest = nearestLoad(weight.value, weight.value, { move, config: card.progression, defaults, profile, unit });
  return nearest === weight.value ? {} : { nearest: { weight: `${weight.value} ${unit}`, nearest: `${nearest} ${unit}` } };
}

export const LOAD_KEYS = ['weight', 'weightLb', 'weightUnit', 'inputWeightBasis', 'stockUnit'];
function changedSets(card, entry, fields, newId) {
  let formal = card.sets.filter(set => !set.warmup).map(set => ({ ...set }));
  if (entry.count) {
    formal = formal.slice(0, entry.count);
    while (formal.length < entry.count) {
      const { dropCount, ...last } = formal.at(-1) ?? { value: null, weight: null, rpe: null, warmup: false };
      formal.push({ ...last, id: newId('set') });
    }
    for (const set of formal) set.value = entry.value;
  }
  if (fields) for (const set of formal) {
    for (const key of LOAD_KEYS) delete set[key];
    Object.assign(set, fields);
  }
  return [...card.sets.filter(set => set.warmup), ...formal];
}

// 對照目前草稿，產生可勾選的修改；status 為 ready、same（沒有變動）或 error。
// 新增的動作不在清單時附上 options（名稱相近的動作），選好後在該行填 exerciseId 再算一次。
export function planReplyChanges(entries, { days, state, exerciseOf, newId, defaults = currentProgram(state).progressionDefaults }) {
  const stock = { profile: state.profile, defaults };
  const touched = new Set();
  return entries.map(entry => {
    if (entry.error) return { ...entry, status: 'error' };
    let options;
    const fail = (error, values) => ({ ...entry, status: 'error', error, values, options });
    const day = days.find(item => item.day === entry.day);
    if (!day) return fail('課表沒有這一天');
    const cards = findByName(day.items, item => exerciseOf(item.exerciseId), entry.name);
    if (entry.action === 'add') {
      if (cards.length) return fail('這天已經有這個動作');
      let moves = findByName(state.exercises, move => move, entry.name);
      if (!moves.length) {
        options = similarExercises(state.exercises, plainName(entry.name));
        moves = options.filter(move => move.id === entry.exerciseId);
        if (!moves.length) return fail(options.length ? '動作清單沒有這個名稱，請選相近的動作' : '動作清單沒有這個動作');
        if (day.items.some(item => item.exerciseId === moves[0].id)) return fail('這天已經有這個動作');
      }
      if (moves.length > 1) return fail('有多個同名動作，請到課表頁新增');
      const key = `${entry.day}:${moves[0].id}`;
      if (touched.has(key)) return fail('同一個動作寫了兩次');
      const card = createPlanItem(moves[0], newId('item'), state), move = planExercise(moves[0], card, state);
      const load = entry.weight ? weightFields(move, entry.weight) : {};
      if (load.error) return fail(load.error, load.values);
      if (!isWalk(move.mode) && !Number.isInteger(entry.value)) return fail('組數或次數不合理');
      card.sets = changedSets(card, entry, load.fields, newId);
      if (entry.restSeconds !== undefined && entry.restSeconds !== (moves[0].restSeconds ?? DEFAULT_REST_SECONDS)) card.restSeconds = entry.restSeconds;
      touched.add(key);
      return { ...entry, status: 'ready', move, card, after: card, options, ...unavailableLoad(move, card, entry.weight, stock) };
    }
    if (!cards.length) return fail('這天沒有這個動作');
    if (cards.length > 1) return fail('這天有兩張同名的卡，請到課表頁修改');
    const card = cards[0], move = planExercise(exerciseOf(card.exerciseId), card, state);
    if (touched.has(card.id)) return fail('同一個動作寫了兩次');
    touched.add(card.id);
    if (entry.action === 'remove') return { ...entry, status: 'ready', move, card };
    const load = entry.weight ? weightFields(move, entry.weight) : {};
    if (load.error) return fail(load.error, load.values);
    if (entry.count && !isWalk(move.mode) && !Number.isInteger(entry.value)) return fail('組數或次數不合理');
    const after = { ...card, sets: entry.count || load.fields ? changedSets(card, entry, load.fields, newId) : card.sets };
    // 組合內單項休息不生效，寫了也不改，只提示要改組合。
    const group = groupMembership(day.items).get(card.id);
    const restIgnored = entry.restSeconds !== undefined && effectiveRest(card, move, group).grouped;
    if (entry.restSeconds !== undefined && !restIgnored) {
      if (entry.restSeconds === (exerciseOf(card.exerciseId).restSeconds ?? DEFAULT_REST_SECONDS)) delete after.restSeconds;
      else after.restSeconds = entry.restSeconds;
    }
    const view = item => JSON.stringify([item.restSeconds ?? null, item.sets.map(set => [set.value, setWeight(move, set)])]);
    return { ...entry, status: view(after) === view(card) ? 'same' : 'ready', move, card, after, group, cardGroup: group, restIgnored, ...unavailableLoad(move, card, entry.weight, stock) };
  });
}

// 顯示與比較都用畫面上看得到的重量，忽略換算留下的欄位差異。
export function setWeight(move, set) {
  if (set.weight == null) return null;
  const unit = planWeightUnit(move, set);
  return `${dumbbellDisplayWeight(set.weight, unit, set.weightLb)} ${unit}`;
}
