// 成就（討論紀錄_278）：由訓練紀錄算出，換裝置一致，刪掉訓練會跟著收回。
// 操作類成就沒有留在紀錄裡，第一次做到的日期存在 profile.achievements = { 代號: 日期 }。
// 一年前的訓練封存時，已拿到的日期與累積數存在 archive.achievements（格式 31）。
import { archivedCount, expandArchive } from './archive.mjs';
import { interpretedRow, inputWeightUnit } from './card-measures.mjs';
import { addDays, allRecords, bestResults, countedByDate, currentProgram, localDate, performanceGroup, rowStatus, sessionSummary, weekProgram, weekStart, weightInterpretation } from './core.mjs';
import { targetSummary } from './lift-targets.mjs';
import { libraryEquipmentId } from './plan-equipment.mjs';
import { planIdOf, planList } from './plans.mjs';
import { dumbbellDisplayWeight } from './plates.mjs';
import { strengthOf, weightHistory, weightOn } from './strength.mjs';
import { groupMembership, isMainRow, isReplaced, isSwapped } from './training-groups.mjs';

// 每種五級。倍數是推估 PR ÷ 當天體重；女性的倍數乘 0.7（畫面用 scale 換回實際倍數）。
// rule 是解鎖方法。
export const FAMILIES = [
  { id: 'streak', name: '連續達標', goal: '{count} 週', rule: '每週練滿課表的天數，做到 {count} 週', tiers: [4, 8, 12, 26, 52] },
  { id: 'count', name: '訓練次數', goal: '{count} 次', rule: '完成 {count} 次訓練', tiers: [10, 50, 100, 200, 400] },
  { id: 'pr', name: '破紀錄', goal: '{count} 次', rule: '在 {count} 次訓練中破紀錄', tiers: [1, 10, 25, 50, 100] },
  { id: 'full', name: '整份做完', goal: '{count} 次', rule: '整份課表每組做完 {count} 次', tiers: [1, 10, 25, 50, 100] },
  { id: 'squat', name: '深蹲', goal: '體重 {count} 倍', rule: '推估 PR 達到體重 {count} 倍', tiers: [1, 1.25, 1.5, 1.75, 2], ratio: true },
  { id: 'bench', name: '臥推', goal: '體重 {count} 倍', rule: '推估 PR 達到體重 {count} 倍', tiers: [.5, .75, 1, 1.25, 1.5], ratio: true },
  { id: 'deadlift', name: 'growth.deadlift', goal: '體重 {count} 倍', rule: '推估 PR 達到體重 {count} 倍', tiers: [1.25, 1.5, 1.75, 2, 2.5], ratio: true },
  { id: 'pullup', name: 'achievement.pullup', goal: '單組 {count} 下', rule: '不用輔助，單組做到 {count} 下', tiers: [1, 5, 10, 15, 20] },
  { id: 'target', name: '達成目標', goal: '{count} 個', rule: '達成 {count} 個自己設的動作目標', tiers: [1, 3, 5, 10, 20] },
];
export const HIDDEN = [
  ['superset', '一次搞定兩件事', '第一次完成超級組'],
  ['triset', '三頭六臂', '第一次完成三連組'],
  ['drop', '減重不減志', '第一次完成遞減組'],
  ['start', '開工大吉', '第一次完成 80% 以上的訓練'],
  ['early', '早起的鳥兒有鐵吃', '早上 7 點前開始訓練'],
  ['moon', '月下獨舉', '晚上 10 點後練完'],
  ['comeback', '好久不見，槓鈴', '隔 14 天以上回來訓練'],
  ['deload', '退一步海闊天空', '減重後，下一次全部做到'],
  ['farmer', '農夫的一天', '第一次完成農夫走路'],
  ['graduate', '輔助畢業典禮', '同一動作從輔助練到徒手'],
  ['gravity', '不服地心引力', '第一次完成負重引體向上'],
  ['swap', '計畫趕不上變化', '中途換動作，還是練完'],
  ['triple', '一石三鳥', '一次訓練有 3 個動作破紀錄'],
  ['newyear', '別人跨年我跨槓', '1 月 1 日完成訓練'],
  ['valentine', '肌肉才是真愛', '西洋情人節完成訓練'],
  ['honest', '誠實納稅人', '一次訓練每組都填 RPE'],
  ['editor', '我是編劇', '第一次自己改課表'],
  ['plans', '狡兔三窟', '同時有 3 份課表'],
  ['flag', '立下 Flag', '第一次設動作目標'],
  ['ranks', '踏入修行之路', '程度換成修真或煉體版'],
  ['undo', '後悔藥', '還原以前的課表版本'],
  ['plates', '槓片數學家', '第一次打開槓片計算'],
  ['ai', '請 AI 指教', '第一次複製訓練資訊'],
  ['backup', '有備無患', '第一次匯出備份'],
  ['dark', '關燈練功', '第一次切成黑色背景'],
].map(([id, name, rule]) => ({ id, name, rule }));
export const ACTIONS = ['editor', 'plans', 'flag', 'ranks', 'undo', 'plates', 'ai', 'backup', 'dark'];
const TIERS = 5;
export const TOTAL = FAMILIES.length * TIERS + HIDDEN.length;
const tierId = (id, tier) => `${id}-${tier}`;
const IDS = new Set([...FAMILIES.flatMap(({ id }) => Array.from({ length: TIERS }, (_, index) => tierId(id, index + 1))), ...HIDDEN.map(({ id }) => id)]);
export const validDates = (dates, ids = IDS) => Object.entries(dates).every(([id, date]) => ids.has(id) && typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date));
export const ACTION_IDS = new Set(ACTIONS);

// 一樣難或更難的變體也算（P531）；比較輕鬆、行程較短或架高可調的不算。
const LIFT_OF = new Map([
  ...['quads-01', 'quads-02', 'quads-03', 'quads-04', 'quads-06', 'quads-07'].map(id => [id, 'squat']),
  ...['chest-01', 'chest-02', 'chest-03', 'triceps-01'].map(id => [id, 'bench']),
  ...['glutes-01', 'glutes-02', 'glutes-03', 'glutes-04'].map(id => [id, 'deadlift']),
].map(([id, lift]) => [`library-${id}`, lift]));
const PULLUPS = new Set(['library-back-01', 'library-back-02']);
const FARMERS = new Set(['library-forearms-01', 'library-forearms-02', 'library-calves-13']);
const FEMALE = .7, RETURN_DAYS = 14;

const done = row => isMainRow(row) && !row.warmup && !row.plannedWarmup && rowStatus(row).done;
// 輔助、徒手、額外負重三個階段。舊資料以正負號記在同一欄，先轉成現在的口徑。
const stageOf = ({ exercise: { weightBasis } }) => ['bodyweight', 'assisted', 'weighted'].includes(weightBasis) ? weightBasis : null;
export const completion = session => {
  const { planned, incomplete, actual } = sessionSummary(session);
  return { done: planned ? planned - incomplete : actual, total: planned || actual, part: planned ? (planned - incomplete) / planned : actual ? 1 : 0, planned };
};

// 補記舊訓練時，確認時刻是補記當下，不能拿來判斷早起或夜練。
function clockHours(session) {
  const next = addDays(session.date, 1);
  const times = session.rows.filter(row => row.confirmed && row.confirmedAt).map(row => new Date(row.confirmedAt)).sort((a, b) => a - b);
  if (!times.length) return null;
  const first = times[0], last = times.at(-1);
  return { early: localDate(first) === session.date && first.getHours() >= 4 && first.getHours() < 7,
    late: localDate(last) === session.date && last.getHours() >= 22 || localDate(last) === next && last.getHours() < 4 };
}
function groupSizes(session) {
  const finished = new Set(session.rows.filter(done).map(row => row.itemId)), sizes = new Set();
  for (const { members } of groupMembership(session.plannedItems ?? []).values()) if (members.every(item => finished.has(item.id))) sizes.add(members.length);
  return sizes;
}
// 各卡的計畫重量與是否全部做到，用來看減重後有沒有做回來。
function plannedLoads(session) {
  const cards = new Map();
  for (const row of session.rows) {
    if (!isMainRow(row) || row.plannedWarmup || row.added || isReplaced(row) || !['barbell', 'dumbbell', 'machine', 'weighted'].includes(row.exercise.weightBasis)) continue;
    const card = cards.get(row.itemId) ?? { exerciseId: row.exercise.id, load: 0, met: true };
    card.load = Math.max(card.load, row.target.weight ?? 0);
    card.met &&= rowStatus(row).status === 'met';
    cards.set(row.itemId, card);
  }
  return cards;
}

// 一週的目標是那一週課表的天數。連續兩週沒達標才重新算，只漏一週是暫停（P528）。
// 從 carry 接著算到 until 那一週（不含）；沒有 until 時算到今天，本週還沒達標不算漏掉。
function walkWeeks(state, sessions, today, carry, until = null) {
  const byWeek = new Map();
  for (const session of sessions) {
    const week = weekStart(session.date);
    if (!byWeek.has(week)) byWeek.set(week, []);
    byWeek.get(week).push(session);
  }
  let { count = 0, gap = 0 } = carry ?? {};
  const reached = [], weeks = [], now = weekStart(today);
  const first = [...byWeek.keys()].sort()[0];
  let week = carry?.week ?? first;
  if (!week) return { count, gap, reached, weeks };
  const end = until ?? addDays(now, 7);
  for (; week < end; week = addDays(week, 7)) {
    const list = byWeek.get(week) ?? [];
    const target = list.length || week === now ? weekProgram(state, list, addDays(week, 6), today).days.length : 1;
    const met = list.length >= target;
    if (met) { count++; gap = 0; reached.push({ count, date: list[target - 1].date }); }
    else if (week !== now && ++gap >= 2) count = 0;
    weeks.push({ week, met, sessions: list.length, target });
  }
  return { count, gap, reached, weeks };
}

// 有沒有自己改過課表：同一份課表前後兩版的動作或組數不同。自動加重只改數字，不算。
// 一開始改選另一份現成課表時整份都是新卡，也不算。
const cardIds = program => program.days.flatMap(day => day.items.map(item => item.id));
const shape = program => JSON.stringify(program.days.map(day => day.items.map(item => [item.exerciseId, item.sets.length])));
function editedPlan(state) {
  const last = new Map();
  for (const program of state.programs) {
    const plan = planIdOf(program), before = last.get(plan);
    if (before && shape(before) !== shape(program)) {
      const kept = new Set(cardIds(before));
      if (cardIds(program).some(id => kept.has(id))) return true;
    }
    last.set(plan, program);
  }
  return false;
}
// 操作類裡，從現在的資料就看得出已經做過的。
// known 是已經記下的，不必再查。
export const actionsInState = (state, known = {}) => [
  !known.editor && editedPlan(state) && 'editor', planList(state).length >= 3 && 'plans',
  Object.values(state.profile.liftTargets ?? {}).some(list => list.length) && 'flag',
  (state.profile.rankStyle ?? 'standard') !== 'standard' && 'ranks',
].filter(id => id && !Object.hasOwn(known, id));

function build(state, today, extra) {
  const frozen = state.archive?.achievements, earned = new Map(Object.entries(frozen?.dates ?? {}));
  const give = (id, date) => { if (!earned.has(id) || date < earned.get(id)) earned.set(id, date); };
  for (const dates of [state.profile.achievements ?? {}, extra]) for (const [id, date] of Object.entries(dates)) give(id, date);

  const sessions = countedByDate(state.sessions), records = allRecords(state);
  const origins = new Map(state.exercises.map(move => [move.id, libraryEquipmentId(move, state)]));
  const weights = weightHistory(state), factor = state.profile.sex === 'female' ? FEMALE : 1;
  const families = Object.fromEntries(FAMILIES.map(family => [family.id, family])), value = Object.fromEntries(FAMILIES.map(({ id }) => [id, 0]));
  const reach = (id, amount, date) => {
    value[id] = Math.max(value[id], amount);
    families[id].tiers.forEach((tier, index) => { if (amount + 1e-9 >= tier) give(tierId(id, index + 1), date); });
  };
  const assisted = new Set();
  const measure = (row, date) => {
    const origin = origins.get(row.exercise.id), lift = LIFT_OF.get(origin), stage = stageOf(row);
    if (lift && row.exercise.weightBasis === 'barbell') {
      const strength = strengthOf(row, null), weight = weightOn(weights, date);
      if (strength && weight) reach(lift, strength / weight / factor, date);
    }
    if (!stage || row.exercise.mode !== 'reps' || !(row.actual.value > 0)) return;
    if (stage === 'assisted') { assisted.add(row.exercise.id); return; }
    if (assisted.has(row.exercise.id)) give('graduate', date);
    if (PULLUPS.has(origin)) {
      reach('pullup', row.actual.value, date);
      if (stage === 'weighted' && row.actual.weight > 0) give('gravity', date);
    }
  };
  for (const { point } of expandArchive(state.archive).points) measure(point.row, point.date);

  let count = archivedCount(state.archive), pr = frozen?.pr ?? 0, full = frozen?.full ?? 0, previous = null;
  const loads = new Map();
  value.count = count;
  for (const session of sessions) {
    const { date } = session, { part, planned } = completion(session), finished = part >= .8;
    reach('count', ++count, date);
    const broken = new Set(session.rows.filter(row => records.get(session.id)?.has(row.id)).map(row => row.exercise.id));
    if (broken.size) reach('pr', ++pr, date);
    if (broken.size >= 3) give('triple', date);
    if (planned && part === 1) reach('full', ++full, date);
    const clean = session.rows.filter(done);
    for (const raw of clean) {
      const row = interpretedRow(raw);
      measure(row, date);
      if (FARMERS.has(origins.get(row.exercise.id))) give('farmer', date);
    }
    const sizes = groupSizes(session);
    if (sizes.has(2)) give('superset', date);
    if (sizes.has(3)) give('triset', date);
    if (session.rows.some(row => !isMainRow(row) && row.confirmed && row.actual.value > 0)) give('drop', date);
    const hours = clockHours(session);
    if (hours?.early) give('early', date);
    if (hours?.late) give('moon', date);
    if (previous && addDays(previous, RETURN_DAYS) <= date) give('comeback', date);
    previous = date;
    if (finished) {
      give('start', date);
      if (session.rows.some(isSwapped)) give('swap', date);
      if (date.endsWith('-01-01')) give('newyear', date);
      if (date.endsWith('-02-14')) give('valentine', date);
      if (clean.every(row => row.actual.rpe != null)) give('honest', date);
    }
    for (const [itemId, card] of plannedLoads(session)) {
      const before = loads.get(itemId);
      if (before?.exerciseId === card.exerciseId && !before.met && card.load > 0 && card.load < before.load && card.met) give('deload', date);
      loads.set(itemId, card);
    }
  }
  const streak = walkWeeks(state, sessions, today, frozen?.streak);
  for (const { count: reached, date } of streak.reached) reach('streak', reached, date);
  value.streak = streak.count;
  if (state.profile.liftTargets) {
    const dates = targetSummary(state).flatMap(({ active, reached, done: past }) => [...active && reached ? [reached.date] : [], ...past.map(target => target.doneAt)]).sort();
    dates.forEach((date, index) => reach('target', index + 1, date));
  }

  const weight = weights.at(-1)?.value ?? null;
  const rows = FAMILIES.map(family => {
    const dates = family.tiers.map((_, index) => earned.get(tierId(family.id, index + 1)) ?? null);
    const level = dates.findLastIndex(Boolean) + 1, goal = family.tiers[level] ?? null, amount = value[family.id];
    return { ...family, scale: family.ratio ? factor : 1, dates, level, next: goal, value: amount, part: goal === null ? 1 : Math.min(1, amount / goal),
      left: family.ratio && goal !== null && weight && amount ? Math.max(1, Math.ceil((goal - amount) * factor * weight)) : null };
  });
  const hidden = HIDDEN.filter(({ id }) => earned.has(id)).map(entry => ({ ...entry, date: earned.get(entry.id) })).sort((a, b) => b.date.localeCompare(a.date));
  return { earned, rows, hidden, weeks: streak.weeks, count: [...earned.keys()].filter(id => IDS.has(id)).length, totals: { pr, full }, needsWeight: !weight };
}

let kept = null;
// extra 是這台裝置剛做到、還沒跟著訓練一起存進資料的操作類成就。
export function achievementModel(state, today = localDate(), extra = {}) {
  const key = [state.sessions, state.archive, state.programs, state.currentProgramId, state.plans, state.exercises, state.bodyweights,
    state.profile.achievements, state.profile.liftTargets, state.profile.sex, today, JSON.stringify(extra)];
  if (!kept || kept.key.some((entry, index) => entry !== key[index])) kept = { key, model: build(state, today, extra) };
  return kept.model;
}

// 封存前呼叫：把 before 之前拿到的日期、累積數與連續週數留下來。
export function frozenAchievements(state, removedIds, before, today) {
  const { earned } = build(state, today, {}), previous = state.archive?.achievements, records = allRecords(state);
  const removed = state.sessions.filter(session => removedIds.has(session.id));
  const { count, gap } = walkWeeks(state, countedByDate(state.sessions), today, previous?.streak, before);
  return {
    dates: Object.fromEntries([...earned].filter(([id, date]) => !ACTION_IDS.has(id) && date < before).sort(([a], [b]) => a.localeCompare(b))),
    pr: (previous?.pr ?? 0) + removed.filter(session => records.get(session.id)?.size).length,
    full: (previous?.full ?? 0) + removed.filter(session => { const { planned, part } = completion(session); return planned && part === 1; }).length,
    streak: { week: before, count, gap },
  };
}

const shownWeight = ({ exercise, actual }) => inputWeightUnit(exercise, actual) === 'lb' ? dumbbellDisplayWeight(actual.weight, 'lb', actual.weightLb) : actual.weight;
const resultKey = row => JSON.stringify([...performanceGroup(row.exercise, row.side), inputWeightUnit(row.exercise, row.actual)]);
// 比較兩組：重量優先（輔助越輕越好），同重再比次數。
function gain(row, before) {
  const load = entry => weightInterpretation(entry.exercise, entry.actual).loadKind === 'weighted' ? shownWeight(entry) ?? 0 : 0;
  const weight = Math.round((load(row) - load(before)) * 100) / 100, lighter = row.exercise.weightBasis === 'assisted' ? -1 : 1;
  return weight ? { weight, better: weight * lighter > 0, unit: inputWeightUnit(row.exercise, row.actual) } : { reps: row.actual.value - before.actual.value, better: row.actual.value > before.actual.value };
}
// 結算畫面：這場有幾個動作比該動作上一次進步，以及每個破紀錄的動作進步多少。
export function sessionGains(state, session, prRows, seeds = []) {
  const best = rows => new Map(bestResults(rows.map(interpretedRow).filter(row => isMainRow(row)), resultKey).map(({ row }) => [resultKey(row), row]));
  const earlier = countedByDate(state.sessions.filter(entry => entry.id !== session.id && entry.date <= session.date));
  const improved = new Set(), history = earlier.map(entry => best(entry.rows)).reverse();
  for (const [key, row] of best(session.rows)) {
    const before = history.find(entry => entry.has(key))?.get(key);
    if (before && gain(row, before).better) improved.add(row.exercise.id);
  }
  const all = best([...seeds, ...earlier.flatMap(entry => entry.rows)]), records = new Map();
  for (const raw of prRows) {
    const row = interpretedRow(raw), before = all.get(resultKey(row));
    records.set(row.exercise.id, { row: raw, gain: before ? gain(row, before) : null });
  }
  return { improved: improved.size, records: [...records.values()] };
}

// 這一場帶來的新成就：和沒有這一場時相比。
export function earnedBy(state, session, today, extra = {}) {
  const now = achievementModel(state, today, extra);
  const before = build({ ...state, sessions: state.sessions.filter(entry => entry.id !== session.id) }, today, extra);
  const fresh = id => now.earned.has(id) && !before.earned.has(id);
  return [
    ...now.rows.flatMap(row => { const tier = row.tiers.findLastIndex((_, index) => fresh(tierId(row.id, index + 1))) + 1; return tier ? [{ ...row, tier }] : []; }),
    ...now.hidden.filter(({ id }) => fresh(id)),
  ];
}
// 最接近的下一枚；都還沒開始時是訓練次數。
export const nearest = ({ rows }) => rows.filter(row => row.next !== null).reduce((top, row) => !top || row.part > top.part ? row : top, null);
