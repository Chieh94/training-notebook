// 成就（討論紀錄_278）：由訓練紀錄算出，換裝置一致，刪掉訓練會跟著收回。
// 操作類成就沒有留在紀錄裡，第一次做到的日期存在 profile.achievements = { 代號: 日期 }。
// 一年前的訓練封存時，已拿到的日期與累積數存在 archive.achievements（格式 31；第 285 輪的累積數 volume 是格式 32；各動作的最高值 best 是格式 33）。
import { archivedCount, expandArchive } from './archive.mjs';
import { interpretedRow, inputWeightUnit } from './card-measures.mjs';
import { addDays, allRecords, bestResults, countedByDate, currentProgram, localDate, performanceGroup, rowStatus, sessionSummary, weekProgram, weekStart, weightInterpretation } from './core.mjs';
import { targetSummary } from './lift-targets.mjs';
import { libraryEquipmentId } from './plan-equipment.mjs';
import { planIdOf, planList } from './plans.mjs';
import { dumbbellDisplayWeight } from './plates.mjs';
import { strengthOf, weightHistory, weightOn } from './strength.mjs';
import { groupMembership, isMainRow, isReplaced, isSwapped } from './training-groups.mjs';

// 訓練類：每種五級。倍數是推估 PR ÷ 當天體重；女性的倍數乘 0.7（畫面用 scale 換回實際倍數）。
// name 是成就名稱；goal 是達成的內容，rule 是解鎖方法，{lift} 代入 lift 的動作名稱。
const RATIO = { goal: '{lift}體重 {count} 倍', rule: '{lift} PR 體重 {count} 倍', ratio: true };
export const FAMILIES = [
  { id: 'streak', name: '嚴守紀律', goal: '連續達標 {count} 週', rule: '練滿課表天數 {count} 週', tiers: [4, 8, 12, 26, 52] },
  { id: 'count', name: '一步一腳印', goal: '訓練 {count} 次', rule: '完成 {count} 次訓練', tiers: [10, 50, 100, 200, 400] },
  { id: 'pr', name: '突破自我', goal: '破紀錄 {count} 次', rule: '{count} 次訓練破紀錄', tiers: [1, 10, 25, 50, 100] },
  { id: 'full', name: '按表操課', goal: '整份做完 {count} 次', rule: '每組都做完 {count} 次', tiers: [1, 10, 25, 50, 100] },
  { id: 'squat', name: '動作之王', lift: '深蹲', tiers: [1, 1.25, 1.5, 1.75, 2], ...RATIO },
  { id: 'bench', name: '吉力急推之力', lift: '臥推', tiers: [.5, .75, 1, 1.25, 1.5], ...RATIO },
  { id: 'deadlift', name: 'The last man standing', lift: 'growth.deadlift', tiers: [1.25, 1.5, 1.75, 2, 2.5], ...RATIO },
  { id: 'press', name: '頂天立地', lift: '槓鈴站姿肩推', tiers: [.3, .45, .6, .75, .9], ...RATIO },
  { id: 'rdl', name: '遇見羅馬尼亞', lift: '羅馬尼亞硬舉', tiers: [.75, 1, 1.25, 1.5, 1.75], ...RATIO },
  { id: 'pullup', name: '地心引力抓不住我', lift: 'achievement.pullup', goal: '{lift} {count} 下', rule: '{lift}無輔助單組 {count} 下', tiers: [1, 5, 10, 15, 20] },
  { id: 'loaded', name: '帶你上月球', goal: '負重引體加體重 {count}%', rule: '引體向上加重體重的 {count}%', tiers: [10, 20, 30, 40, 50], percent: true },
  { id: 'dip', name: '有夠能撐', lift: '雙槓撐體', goal: '{lift} {count} 下', rule: '{lift}無輔助單組 {count} 下', tiers: [1, 5, 10, 15, 20] },
  { id: 'pull', name: '太划了吧', goal: '划船與下拉 {count} 組', rule: '划船或下拉累積 {count} 組', tiers: [50, 150, 400, 800, 1500] },
  { id: 'single', name: '來去保加利亞', goal: '單腿蹲類 {count} 組', rule: '分腿蹲、弓箭步或登階累積 {count} 組', tiers: [30, 100, 250, 500, 1000] },
  { id: 'balance', name: '均衡之道', goal: '全身均衡 {count} 週', rule: '一週內蹲、髖伸、推、拉都練到，共 {count} 週', tiers: [1, 4, 12, 26, 52] },
  { id: 'special', name: '專精訓練', goal: '同一動作 {count} 次', rule: '同一個多關節動作練 {count} 次', tiers: [10, 25, 50, 100, 200] },
  { id: 'months', name: '日積月累', goal: '訓練 {count} 個月', rule: '有訓練的月份累積 {count} 個月', tiers: [1, 3, 6, 12, 24] },
  { id: 'target', name: '達成目標', goal: '達成 {count} 個目標', rule: '達成 {count} 個動作目標', tiers: [1, 3, 5, 10, 20] },
];
// 做一次就完成的成就（黑金徽章），都屬於探索成就（第 288 輪）。
export const ONCE = [
  ['start', '開工大吉', '第一次完成 80% 以上的訓練'],
  ['graduate', '輔助畢業典禮', '從輔助練到徒手，或從徒手練到加重'],
  ['farmer', '農夫的一天', '第一次完成農夫走路'],
  ['deload', '退一步海闊天空', '減重後，下一次全部做到'],
  ['triple', '一石三鳥', '一次訓練有 3 個動作破紀錄'],
  ['newyear', '別人跨年我跨槓', '1 月 1 日完成訓練'],
  ['valentine', '肌肉才是真愛', '2 月 14 日完成訓練'],
  ['guide', '看完說明書', '看完首頁的使用導覽'],
  ['cloud', '雲端分身', '登入並同步到雲端'],
  ['weigh', '先上秤', '第一次填體重'],
  ['plates', '槓片數學家', '第一次打開槓片計算'],
  ['honest', '誠實納稅人', '一次訓練每組都填 RPE'],
  ['advice', '聽勸', '第一次採用加重建議'],
  ['swap', '計畫趕不上變化', '中途換動作，還是練完'],
  ['superset', '一次搞定兩件事', '第一次完成超級組'],
  ['triset', '三頭六臂', '第一次完成三連組'],
  ['drop', '減重不減志', '第一次完成遞減組'],
  ['editor', '我是編劇', '第一次自己改課表'],
  ['plans', '狡兔三窟', '同時有 3 份課表'],
  ['undo', '後悔藥', '還原以前的課表版本'],
  ['flag', '立下 Flag', '第一次設動作目標'],
  ['ai', '請 AI 指教', '第一次匯出訓練報告給 AI'],
  ['reply', '教練回信了', '第一次匯入 AI 回覆的課表修改'],
  ['review', '回頭看看', '第一次匯出長期訓練紀錄'],
  ['ranks', '踏入修行之路', '程度換成修真或煉體版'],
  ['dark', '關燈練功', '第一次切成黑色背景'],
  ['backup', '有備無患', '第一次匯出備份'],
].map(([id, name, rule]) => ({ id, name, rule }));
// 獎盃：拿到的日期也存進資料，以後新增成就不會收回（P538）。
export const TROPHIES = [
  { id: 'body', name: '煉體大成', rule: '解鎖訓練成就的全部階段', group: 'training' },
  { id: 'explorer', name: '全知者', rule: '解鎖全部探索成就', group: 'explore' },
];
const OLD_ACTIONS = ['editor', 'plans', 'flag', 'ranks', 'undo', 'plates', 'ai', 'backup', 'dark'];
export const ACTIONS = [...OLD_ACTIONS, 'guide', 'cloud', 'weigh', 'advice', 'reply', 'review'];
// 取消的成就：以前封存的資料裡可能還有。
const RETIRED = ['early', 'moon', 'comeback', 'gravity'];
const TIERS = 5;
// 一種算一個，不管有幾級（討論紀錄_281）。
export const TOTAL = FAMILIES.length + ONCE.length + TROPHIES.length;
const tierId = (id, tier) => `${id}-${tier}`;
const IDS = new Set([...FAMILIES.flatMap(({ id }) => Array.from({ length: TIERS }, (_, index) => tierId(id, index + 1))), ...ONCE.map(({ id }) => id), ...RETIRED]);
export const validDates = (dates, ids = IDS) => Object.entries(dates).every(([id, date]) => ids.has(id) && typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date));
export const ACTION_IDS = new Set([...ACTIONS, ...TROPHIES.map(({ id }) => id)]);
// 第 285 輪新增的代號要格式 32 才認得。
export const needsNewFormat = dates => Object.keys(dates ?? {}).some(id => !OLD_ACTIONS.includes(id));

// 一樣難或更難的變體也算（P531）；比較輕鬆、行程較短或架高可調的不算。
const LIFT_OF = new Map([
  ...['quads-01', 'quads-02', 'quads-03', 'quads-04', 'quads-06', 'quads-07'].map(id => [id, 'squat']),
  ...['chest-01', 'chest-02', 'chest-03', 'triceps-01'].map(id => [id, 'bench']),
  ...['glutes-01', 'glutes-02', 'glutes-03', 'glutes-04'].map(id => [id, 'deadlift']),
  ['shoulders-01', 'press'], ['hamstrings-01', 'rdl'], ['hamstrings-02', 'rdl'],
].map(([id, lift]) => [`library-${id}`, lift]));
const library = (part, ...numbers) => numbers.map(number => `library-${part}-${String(number).padStart(2, '0')}`);
const PULLUPS = new Set(library('back', 1, 2)), DIPS = new Set(['library-chest-09', 'library-triceps-08']);
const PULLS = new Set(library('back', 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14));
const SINGLE = new Set([...library('quads', 9, 10), ...library('glutes', 8, 9)]);
// 多關節動作練到的方向，用來看一週有沒有練到全身。
const PATTERN = new Map([
  ['squat', [...library('quads', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14), ...library('glutes', 8, 9)]],
  ['hinge', [...library('hamstrings', 1, 2, 3, 4, 5, 6, 7), ...library('glutes', 1, 2, 3, 4, 5, 6, 7, 10, 11, 14), ...library('back', 7)]],
  ['push', [...library('chest', 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12), ...library('shoulders', 1, 2, 4, 5, 6, 7, 11), ...library('triceps', 1, 8, 9)]],
  ['pull', [...PULLUPS, ...PULLS]],
].flatMap(([pattern, list]) => list.map(id => [id, pattern])));
const FARMERS = new Set(['library-forearms-01', 'library-forearms-02', 'library-calves-13']);
const FEMALE = .7;

const done = row => isMainRow(row) && !row.warmup && !row.plannedWarmup && rowStatus(row).done;
// 輔助、徒手、額外負重三個階段。舊資料以正負號記在同一欄，先轉成現在的口徑。
const stageOf = ({ exercise: { weightBasis } }) => ['bodyweight', 'assisted', 'weighted'].includes(weightBasis) ? weightBasis : null;
export const completion = session => {
  const { planned, incomplete, actual } = sessionSummary(session);
  return { done: planned ? planned - incomplete : actual, total: planned || actual, part: planned ? (planned - incomplete) / planned : actual ? 1 : 0, planned };
};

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
  (state.bodyweights.length || state.sessions.some(session => session.bodyweight > 0)) && 'weigh',
  currentProgram(state)?.days.some(day => day.items.some(item => item.autoProgressionSession)) && 'advice',
].filter(id => id && !Object.hasOwn(known, id));

// 累積數：封存時把舊訓練的部分留在 archive.achievements.volume，之後接著加。
const emptyVolume = () => ({ pull: 0, single: 0, balance: 0, months: 0, month: '', moves: {} });
function createVolume(saved) {
  const volume = saved ? { ...saved, moves: { ...saved.moves } } : emptyVolume();
  let week = null, trained = new Set();
  // 組數與動作次數跟著訓練走；週與月在封存時已連同沒封存的舊訓練一起算過，calendar 為 false 就不再算。
  return { volume, add(session, clean, originOf, { amounts = true, calendar = true } = {}) {
    const sets = new Map(clean.map(row => [`${row.itemId}|${row.setId}`, originOf(row)]));
    if (amounts) for (const origin of sets.values()) { if (PULLS.has(origin)) volume.pull++; if (SINGLE.has(origin)) volume.single++; }
    const now = weekStart(session.date), origins = [...new Set(sets.values())].filter(origin => PATTERN.has(origin));
    if (now !== week) { week = now; trained = new Set(); }
    const before = trained.size;
    for (const origin of origins) { trained.add(PATTERN.get(origin)); if (amounts) volume.moves[origin] = (volume.moves[origin] ?? 0) + 1; }
    if (!calendar) return volume;
    if (before < 4 && trained.size === 4) volume.balance++;
    const month = session.date.slice(0, 7);
    if (month !== volume.month) { volume.month = month; volume.months++; }
    return volume;
  } };
}
const libraryIds = state => new Map(state.exercises.map(move => [move.id, libraryEquipmentId(move, state)]));
const cleanRows = session => session.rows.filter(done);

// 一組在各動作成就的數值；倍數先不乘性別係數。
function measures(row, origin, weight) {
  const lift = LIFT_OF.get(origin), stage = stageOf(row), result = [];
  if (lift && row.exercise.weightBasis === 'barbell') {
    const strength = strengthOf(row, null);
    if (strength && weight) result.push([lift, strength / weight]);
  }
  if (!stage || stage === 'assisted' || row.exercise.mode !== 'reps' || !(row.actual.value > 0)) return result;
  if (DIPS.has(origin)) result.push(['dip', row.actual.value]);
  if (!PULLUPS.has(origin)) return result;
  result.push(['pullup', row.actual.value]);
  if (stage === 'weighted' && row.actual.weight > 0 && weight) result.push(['loaded', row.actual.weight / weight * 100]);
  return result;
}
const MEASURED = new Set([...LIFT_OF.values(), 'dip', 'pullup', 'loaded']);
export const validBest = best => Boolean(best) && typeof best === 'object' && !Array.isArray(best)
  && Object.entries(best).every(([id, amount]) => MEASURED.has(id) && Number.isFinite(amount) && amount > 0);
// 封存留下的組：每週摘要與推估創新高的組。
const archivedRows = archive => {
  const { points, strength } = expandArchive(archive);
  return [...points.map(({ point }) => ({ date: point.date, row: point.row })), ...strength.map(({ date, row }) => ({ date, row }))];
};

function build(state, today, extra) {
  const frozen = state.archive?.achievements, earned = new Map(Object.entries(frozen?.dates ?? {}));
  const give = (id, date) => { if (!earned.has(id) || date < earned.get(id)) earned.set(id, date); };
  for (const dates of [state.profile.achievements ?? {}, extra]) for (const [id, date] of Object.entries(dates)) give(id, date);

  const sessions = countedByDate(state.sessions), records = allRecords(state);
  const origins = libraryIds(state), originOf = row => origins.get(row.exercise.id);
  const weights = weightHistory(state), factor = state.profile.sex === 'female' ? FEMALE : 1;
  const families = Object.fromEntries(FAMILIES.map(family => [family.id, family])), value = Object.fromEntries(FAMILIES.map(({ id }) => [id, 0]));
  const scaled = (id, amount) => families[id].ratio ? amount / factor : amount;
  const reach = (id, amount, date) => {
    value[id] = Math.max(value[id], amount);
    families[id].tiers.forEach((tier, index) => { if (amount + 1e-9 >= tier) give(tierId(id, index + 1), date); });
  };
  // 各動作做過最輕鬆的階段：0 輔助、1 徒手、2 加重。
  const stages = new Map();
  const measure = (row, date) => {
    const stage = stageOf(row);
    for (const [id, amount] of measures(row, originOf(row), weightOn(weights, date))) reach(id, scaled(id, amount), date);
    if (!stage || row.exercise.mode !== 'reps' || !(row.actual.value > 0)) return;
    const loaded = stage === 'weighted' && row.actual.weight > 0, rank = stage === 'assisted' ? 0 : loaded ? 2 : 1, lowest = stages.get(row.exercise.id) ?? rank;
    if (rank > lowest) give('graduate', date);
    stages.set(row.exercise.id, Math.min(rank, lowest));
  };
  const measured = archivedRows(state.archive);
  // 忘了按「結束」的舊訓練不會封存，日期比封存界線早。累積數已經包含封存的部分，
  // 所以這些訓練一律當成界線前一天，才不會把成就日期提前（P547）。
  const before = state.archive?.before ?? '', lastArchived = before && addDays(before, -1);

  let count = archivedCount(state.archive), pr = frozen?.pr ?? 0, full = frozen?.full ?? 0;
  const loads = new Map(), tally = createVolume(frozen?.volume);
  const addVolume = ({ pull, single, balance, months, moves }, date) => {
    for (const [id, amount] of Object.entries({ pull, single, balance, months, special: Math.max(0, ...Object.values(moves)) })) reach(id, amount, date);
  };
  value.count = count;
  // 還沒有新訓練時，封存的累積數也要顯示；日期已經留在 dates 裡。
  if (frozen?.volume) addVolume(frozen.volume, '9999-12-31');
  for (const [id, amount] of Object.entries(frozen?.best ?? {})) reach(id, scaled(id, amount), lastArchived);
  for (const session of sessions) {
    const { date } = session, { part, planned } = completion(session), finished = part >= .8;
    const late = date < before, tallied = late ? lastArchived : date;
    reach('count', ++count, tallied);
    const broken = new Set(session.rows.filter(row => records.get(session.id)?.has(row.id)).map(row => row.exercise.id));
    if (broken.size && !(late && frozen)) reach('pr', ++pr, tallied);
    if (broken.size >= 3) give('triple', date);
    if (planned && part === 1) reach('full', ++full, tallied);
    const clean = cleanRows(session);
    addVolume(tally.add(session, clean, originOf, { calendar: !(late && frozen?.volume) }), tallied);
    for (const raw of clean) {
      const row = interpretedRow(raw);
      measured.push({ date, row });
      if (FARMERS.has(originOf(row))) give('farmer', date);
    }
    const sizes = groupSizes(session);
    if (sizes.has(2)) give('superset', date);
    if (sizes.has(3)) give('triset', date);
    if (session.rows.some(row => !isMainRow(row) && row.confirmed && row.actual.value > 0)) give('drop', date);
    if (finished) {
      give('start', date);
      if (session.rows.some(isSwapped)) give('swap', date);
      if (date.endsWith('-01-01')) give('newyear', date);
      if (date.endsWith('-02-14')) give('valentine', date);
      if (clean.every(row => row.actual.rpe != null)) give('honest', date);
    }
    if (!late) for (const [itemId, card] of plannedLoads(session)) {
      const last = loads.get(itemId);
      if (last?.exerciseId === card.exerciseId && !last.met && card.load > 0 && card.load < last.load && card.met) give('deload', date);
      loads.set(itemId, card);
    }
  }
  for (const { date, row } of measured.sort((a, b) => a.date.localeCompare(b.date))) measure(row, date);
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
      left: (family.ratio || family.percent) && goal !== null && weight && amount ? Math.max(1, Math.ceil((goal - amount) * (family.ratio ? factor : .01) * weight)) : null };
  });
  const dated = entry => ({ ...entry, date: earned.get(entry.id) ?? null });
  const singles = ONCE.map(dated);
  const trophies = TROPHIES.map(trophy => {
    const dates = trophy.group === 'training' ? rows.flatMap(row => row.dates) : singles.map(entry => entry.date);
    if (dates.every(Boolean)) give(trophy.id, [...dates].sort().at(-1));
    return { ...dated(trophy), done: dates.filter(Boolean).length, total: dates.length };
  });
  return { earned, rows, once: singles, trophies, weeks: streak.weeks, totals: { pr, full }, needsWeight: !weight,
    count: rows.filter(row => row.level).length + [...singles, ...trophies].filter(entry => entry.date).length };
}

// 畫面順序：全部完成的在前，接著是拿到一部分的，再來是還沒拿到的，同一類照原本順序。獎盃沒拿到時在最後，拿到後置頂（第 287 輪）。
export function achievementOrder(model, group) {
  const rank = entry => entry.tiers ? entry.next === null ? 0 : entry.level ? 1 : 2 : entry.date ? 0 : 2;
  const list = [...group === 'training' ? model.rows : model.once].sort((a, b) => rank(a) - rank(b));
  const trophies = model.trophies.filter(entry => entry.group === group);
  return [...trophies.filter(entry => entry.date), ...list, ...trophies.filter(entry => !entry.date)];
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
  const origins = libraryIds(state), tally = createVolume(previous?.volume);
  // 破紀錄、週與月把界線前的訓練一次算完，包含忘了按結束而留下的；上次封存已算過的不重複。
  const weights = weightHistory(state), best = { ...previous?.best }, originOf = row => origins.get(row.exercise.id);
  const fresh = session => session.date < before && !(previous && session.date < state.archive.before);
  for (const session of countedByDate(state.sessions).filter(({ date }) => date < before)) {
    tally.add(session, cleanRows(session), originOf, { amounts: removedIds.has(session.id), calendar: fresh(session) });
  }
  const kept = [...archivedRows(state.archive), ...removed.flatMap(session => cleanRows(session).map(row => ({ date: session.date, row: interpretedRow(row) })))];
  for (const { date, row } of kept) for (const [id, amount] of measures(row, originOf(row), weightOn(weights, date))) best[id] = Math.max(best[id] ?? 0, amount);
  const { count, gap } = walkWeeks(state, countedByDate(state.sessions), today, previous?.streak, before);
  return {
    dates: Object.fromEntries([...earned].filter(([id, date]) => !ACTION_IDS.has(id) && date < before).sort(([a], [b]) => a.localeCompare(b))),
    pr: (previous?.pr ?? 0) + countedByDate(state.sessions).filter(session => fresh(session) && records.get(session.id)?.size).length,
    full: (previous?.full ?? 0) + removed.filter(session => { const { planned, part } = completion(session); return planned && part === 1; }).length,
    streak: { week: before, count, gap }, volume: tally.volume, best,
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
    ...[...now.trophies, ...now.once].filter(({ id }) => fresh(id)),
  ];
}
// 最接近的下一枚；都還沒開始時是訓練次數。
export const nearest = ({ rows }) => rows.filter(row => row.next !== null).reduce((top, row) => !top || row.part > top.part ? row : top, null);
