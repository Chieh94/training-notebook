import { formatRow, MOVE_NOTES_VERSION, UNITS } from './core.mjs';
import { expandArchive } from './archive.mjs';
import { convertedStep, inputWeightUnit, interpretedRow, sessionMeasure } from './card-measures.mjs';
import { historyCharts } from './history.mjs';
import { sourceText } from './i18n.mjs';
import { PLANS_VERSION } from './plans.mjs';
import { isMainRow } from './training-groups.mjs';
import { dumbbellDisplayWeight } from './plates.mjs';

// 目標（格式 26；輔助與徒手是格式 27），存在 profile.liftTargets：
// { 動作 id: [{ weightBasis, equipmentId?, unit, weight?, value, setAt, doneAt?, reachedAt? }] }
// 同一動作換了器材或單位各有各的目標；輔助重量越低越好，徒手只看單組次數、沒有 weight。
// 輔助 → 徒手 → 額外負重是同一條進步路線：可以先設下一階段的目標，還沒有那種紀錄前掛在目前的圖上。
// doneAt 是填下一個目標時記下的達成日期，正在追的那個由紀錄即時推算；
// 做到的那場被封存成每週摘要前，先把達成日期存成 reachedAt，之後就以它為準。
const LINE_FIELDS = ['weightBasis', 'equipmentId', 'unit'];
const LOADED = ['barbell', 'dumbbell', 'machine', 'weighted'];
const BASES = [...LOADED, 'assisted', 'bodyweight'];
const lineOf = source => Object.fromEntries(LINE_FIELDS.filter(key => source[key] != null).map(key => [key, source[key]]));
const sameLine = (left, right) => LINE_FIELDS.every(key => (left[key] ?? null) === (right[key] ?? null));
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');
export const repsOnly = line => line.weightBasis === 'bodyweight';

const validLoad = target => repsOnly(target) ? target.unit === UNITS.reps && !Object.hasOwn(target, 'weight')
  : ['kg', 'lb'].includes(target.unit) && Number.isFinite(target.weight) && target.weight > 0;
export function validTargets(targets) {
  return targets !== null && typeof targets === 'object' && !Array.isArray(targets) && Object.values(targets).every(list =>
    Array.isArray(list) && list.length > 0 && list.every((target, index) => target && typeof target === 'object' && BASES.includes(target.weightBasis)
      && validLoad(target) && (target.equipmentId === undefined || typeof target.equipmentId === 'string')
      && Number.isSafeInteger(target.value) && target.value > 0
      && isDate(target.setAt) && (target.reachedAt === undefined || isDate(target.reachedAt)) && (target.doneAt === undefined ? !list.slice(0, index).some(other => other.doneAt === undefined && sameLine(other, target)) : isDate(target.doneAt))));
}
export const targetsVersion = targets => Object.values(targets).flat().some(target => !LOADED.includes(target?.weightBasis)) ? MOVE_NOTES_VERSION : PLANS_VERSION;

const rowsOf = (point, line) => (point.rows?.length ? point.rows : [point.row])
  .filter(row => isMainRow(row) && row.actual.value > 0 && (repsOnly(line) || row.actual.weight != null));
const weightIn = (row, line) => repsOnly(line) ? 0 : line.unit === 'lb' ? dumbbellDisplayWeight(row.actual.weight, 'lb', row.actual.weightLb) : row.actual.weight;
const STAGE = { assisted: 0, bodyweight: 1, weighted: 2 };
// 徒手與額外負重的目標看實際負荷：輔助 0 算徒手，外加重量也算做到徒手；kg 與 lb 換算後比較。
const byLoad = target => STAGE[target.weightBasis] > 0 && !target.equipmentId;
const counts = (line, target) => sameLine(line, target) || byLoad(target) && Object.hasOwn(STAGE, line.weightBasis);
function outerLoad(row, unit) {
  const { weightBasis } = row.exercise;
  if (weightBasis === 'bodyweight') return 0;
  if (row.actual.weight == null) return -Infinity;
  const own = inputWeightUnit(row.exercise, row.actual);
  const load = convertedStep(weightIn(row, { weightBasis, unit: own }), own, unit);
  return (weightBasis === 'assisted' ? -load : load) + (own === unit ? 0 : .01);
}
const meets = (row, target) => row.actual.value >= target.value && (repsOnly(target) ? outerLoad(row, inputWeightUnit(row.exercise, row.actual)) >= 0
  : byLoad(target) ? outerLoad(row, target.unit) >= target.weight
  : target.weightBasis === 'assisted' ? weightIn(row, target) <= target.weight : weightIn(row, target) >= target.weight);
const mainRows = point => (point.rows?.length ? point.rows : [point.row]).filter(row => isMainRow(row) && row.actual.value > 0);

const frozenReach = target => target?.reachedAt ? { sessionId: `archive-${target.reachedAt}`, date: target.reachedAt } : null;

const latest = line => line.points.at(-1)?.date ?? '';
// 目標顯示在哪條折線：有自己的就放自己的，否則放在離它最近的前一階段。
function hostLine(target, shown) {
  const own = shown.find(line => sameLine(line, target));
  if (own || !byLoad(target)) return own;
  const stage = line => STAGE[line.weightBasis] ?? Infinity;
  return shown.filter(line => targetable(line) && stage(line) <= STAGE[target.weightBasis])
    .sort((a, b) => stage(b) - stage(a) || latest(b).localeCompare(latest(a)))[0];
}
function reachedAt(target, all) {
  const first = all.filter(line => targetable(line) && counts(line, target)).flatMap(line => line.points)
    .filter(point => point.date >= target.setAt && mainRows(point).some(row => meets(row, target)))
    .reduce((found, point) => !found || point.date < found.date ? point : found, null);
  return frozenReach(target) ?? (first && { sessionId: first.sessionId, date: first.date });
}

// lines 是同一個動作裡能設目標的折線，all 是這個動作的所有折線，shown 是畫面上有的。只算設定當天起的訓練。
export function targetStatus(targets, lines, all = lines, shown = all) {
  const line = lines[0], own = (targets ?? []).filter(target => {
    const host = hostLine(target, shown);
    return host && sameLine(host, line);
  });
  const waiting = own.filter(target => target.doneAt === undefined);
  const active = waiting.find(target => sameLine(target, line)) ?? waiting[0] ?? null;
  const points = lines.flatMap(entry => entry.points).sort((a, b) => a.date.localeCompare(b.date));
  const lighter = line.weightBasis === 'assisted' ? -1 : 1;
  let best = null;
  for (const point of points) for (const row of rowsOf(point, line)) {
    const gain = best ? (weightIn(row, line) - weightIn(best, line)) * lighter || row.actual.value - best.actual.value : 1;
    if (gain > 0) best = row;
  }
  return { active, reached: active && reachedAt(active, all), best, done: own.filter(target => target.doneAt !== undefined) };
}
export const targetable = line => line.mode === 'reps' && BASES.includes(line.weightBasis);

// 訓練中的一組屬於哪條折線：還沒填的看課表目標，單位看這張卡目前選的。
function rowLine(session, row) {
  const planned = row.actual.weight == null && !row.confirmed, { exercise } = interpretedRow(row, planned);
  const values = planned ? row.target : row.actual;
  return exercise.mode === 'reps' ? { weightBasis: exercise.weightBasis, equipmentId: exercise.loadEquipment?.id,
    unit: repsOnly(exercise) ? UNITS.reps : values.weight == null || planned ? sessionMeasure(session, row.itemId, row.exercise).weightUnit : inputWeightUnit(exercise, values) } : {};
}
const formal = row => isMainRow(row) && !row.warmup && !row.plannedWarmup;

function firstReach(state, session, exerciseId, target) {
  if (target.reachedAt) return frozenReach(target);
  // 目標設在封存界線之前才需要看封存的每週最佳。
  const archived = state.archive && target.setAt < state.archive.before ? expandArchive(state.archive).points.find(entry =>
    entry.exerciseId === exerciseId && entry.line.mode === 'reps' && counts(entry.line, target) && entry.point.date >= target.setAt && mainRows(entry.point).some(row => meets(row, target))) : null;
  if (archived) return { sessionId: archived.point.sessionId, date: archived.point.date };
  const found = [...state.sessions.filter(entry => entry.id !== session.id), session].filter(entry => entry.date >= target.setAt)
    .sort((a, b) => a.date.localeCompare(b.date)).find(entry => entry.rows.some(raw => raw.exercise.id === exerciseId && raw.confirmed && formal(raw)
      && counts(rowLine(entry, raw), target) && mainRows({ row: interpretedRow(raw) }).some(row => meets(row, target))));
  return found ? { sessionId: found.id, date: found.date } : null;
}

// 用輔助或徒手練時，也看得到下一階段的目標。
const towards = (line, target) => sameLine(line, target) || byLoad(target) && STAGE[line.weightBasis] < STAGE[target.weightBasis];
// 這張卡正在追的目標；rows 是卡上的組。結束後的訓練只留當場做到的。
export function cardTargets(state, session, rows) {
  const id = rows[0]?.exercise.id;
  const active = (state.profile.liftTargets?.[id] ?? []).filter(target => target.doneAt === undefined
    && rows.some(row => formal(row) && towards(rowLine(session, row), target)));
  return active.map(target => ({ target, reached: firstReach(state, session, id, target) }))
    .filter(({ reached }) => !session.ended || reached?.sessionId === session.id);
}

// 這場第一次做到的目標，結束摘要用。
export function reachedTargets(state, session) {
  const moves = new Map();
  for (const row of session.rows) moves.set(row.exercise.id, [...(moves.get(row.exercise.id) ?? []), row]);
  return [...moves.values()].flatMap(rows => cardTargets(state, session, rows).filter(({ reached }) => reached?.sessionId === session.id)
    .map(({ target }) => ({ exercise: rows[0].exercise, target })));
}

// 達成後再填，前一個連同達成日期留著；還沒達成就直接換掉。
const withoutReach = ({ reachedAt, ...target }) => target;
export function setTarget(targets, exerciseId, lines, { weightBasis = lines[0].weightBasis, unit, weight, value }, date, all = lines, shown = all) {
  const line = weightBasis === lines[0].weightBasis ? lineOf(lines[0]) : { weightBasis, unit: repsOnly({ weightBasis }) ? UNITS.reps : unit };
  const list = targets?.[exerciseId] ?? [], { active } = targetStatus(list, lines, all, shown);
  const kept = list.flatMap(target => {
    if (target !== active && (target.doneAt !== undefined || !sameLine(target, line))) return [target];
    const reached = reachedAt(target, all);
    return reached ? [{ ...withoutReach(target), doneAt: reached.date }] : [];
  });
  return { ...targets, [exerciseId]: [...kept, { ...line, ...(repsOnly(line) ? {} : { weight }), value, setAt: date }] };
}
// 沒指定就是正在追的那個；已達成的由清單指定。
export function removeTarget(targets, exerciseId, lines, chosen = targetStatus(targets?.[exerciseId], lines).active) {
  const next = { ...targets };
  next[exerciseId] = next[exerciseId].filter(target => target !== chosen);
  if (!next[exerciseId].length) delete next[exerciseId];
  return next;
}

export function targetText({ weightBasis, weight, unit, value }, translate = sourceText) {
  if (weightBasis === 'bodyweight') return translate('徒手 × {value}', { value });
  const load = `${weight} ${unit} × ${value}`;
  return weightBasis === 'assisted' ? translate('輔助 {load}', { load }) : weightBasis === 'weighted' ? translate('外加 {load}', { load }) : load;
}

// 折線依器材與單位分開；左右或其他細分併在同一個目標。
export function targetLines(chart) {
  const groups = [];
  for (const line of chart.series ?? []) {
    if (!targetable(line)) continue;
    const group = groups.find(entries => sameLine(entries[0], line));
    if (group) group.push(line); else groups.push([line]);
  }
  return groups;
}

// 長期回顧用：每個動作正在追的與已達成的目標。
export function targetSummary(state) {
  const targets = state.profile.liftTargets;
  if (!targets) return [];
  return historyCharts(state.sessions, state.archive).filter(chart => targets[chart.exerciseId]).flatMap(chart =>
    targetLines(chart).map((lines, index, groups) => ({ exerciseId: chart.exerciseId, name: chart.name, lines, ...targetStatus(targets[chart.exerciseId], lines, groups.flat()) }))
      .filter(entry => entry.active || entry.done.length));
}

// 封存前呼叫：做到目標的那場即將只剩每週最佳，先把達成日期存進目標。removedIds 是要封存的場次。
export function freezeReached(state, removedIds) {
  const dates = new Map(targetSummary(state).filter(({ active, reached }) => active && reached && !active.reachedAt
    && (removedIds.has(reached.sessionId) || !state.sessions.some(session => session.id === reached.sessionId))).map(({ active, reached }) => [active, reached.date]));
  if (!dates.size) return state.profile;
  return { ...state.profile, liftTargets: Object.fromEntries(Object.entries(state.profile.liftTargets).map(([id, list]) =>
    [id, list.map(target => dates.has(target) ? { ...target, reachedAt: dates.get(target) } : target)])) };
}
export const bestText = (row, translate) => formatRow(row, false, translate, false);
