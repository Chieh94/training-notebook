import { formatRow } from './core.mjs';
import { historyCharts } from './history.mjs';
import { isMainRow } from './training-groups.mjs';
import { dumbbellDisplayWeight } from './plates.mjs';

// 主項目標重量（格式 26），存在 profile.liftTargets：
// { 動作 id: [{ weightBasis, equipmentId?, unit, weight, value, setAt, doneAt? }] }
// 同一動作換了器材或單位各有各的目標；doneAt 是填下一個目標時記下的達成日期，正在追的那個由紀錄即時推算。
const LINE_FIELDS = ['weightBasis', 'equipmentId', 'unit'];
const BASES = ['barbell', 'dumbbell', 'machine', 'weighted'];
const lineOf = source => Object.fromEntries(LINE_FIELDS.filter(key => source[key] != null).map(key => [key, source[key]]));
const sameLine = (left, right) => LINE_FIELDS.every(key => (left[key] ?? null) === (right[key] ?? null));
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');

export function validTargets(targets) {
  return targets !== null && typeof targets === 'object' && !Array.isArray(targets) && Object.values(targets).every(list =>
    Array.isArray(list) && list.length > 0 && list.every((target, index) => target && typeof target === 'object' && BASES.includes(target.weightBasis)
      && ['kg', 'lb'].includes(target.unit) && (target.equipmentId === undefined || typeof target.equipmentId === 'string')
      && Number.isFinite(target.weight) && target.weight > 0 && Number.isSafeInteger(target.value) && target.value > 0
      && isDate(target.setAt) && (target.doneAt === undefined ? !list.slice(0, index).some(other => other.doneAt === undefined && sameLine(other, target)) : isDate(target.doneAt))));
}

const rowsOf = point => (point.rows.length ? point.rows : [point.row]).filter(row => isMainRow(row) && row.actual.value != null && row.actual.weight != null);
const weightIn = (row, unit) => unit === 'lb' ? dumbbellDisplayWeight(row.actual.weight, 'lb', row.actual.weightLb) : row.actual.weight;

// lines 是同一個動作裡能設目標的折線（重量×次數，有重量）。只算設定當天起的訓練。
export function targetStatus(targets, lines) {
  const line = lines[0], own = (targets ?? []).filter(target => sameLine(target, line));
  const active = own.find(target => target.doneAt === undefined) ?? null;
  const points = lines.flatMap(entry => entry.points).sort((a, b) => a.date.localeCompare(b.date));
  let best = null, reached = null;
  for (const point of points) for (const row of rowsOf(point)) {
    const weight = weightIn(row, line.unit), value = row.actual.value;
    if (value > 0 && (!best || weight > best.weight || weight === best.weight && value > best.row.actual.value)) best = { weight, row };
    if (active && !reached && point.date >= active.setAt && weight >= active.weight && value >= active.value) reached = { sessionId: point.sessionId, date: point.date };
  }
  return { active, reached, best: best?.row ?? null, done: own.filter(target => target.doneAt !== undefined) };
}
export const targetable = line => Boolean(line.volume) && BASES.includes(line.weightBasis);

// 達成後再填，前一個連同達成日期留著；還沒達成就直接換掉。
export function setTarget(targets, exerciseId, lines, { weight, value }, date) {
  const line = lineOf(lines[0]), list = targets?.[exerciseId] ?? [], { active, reached } = targetStatus(list, lines);
  const kept = list.flatMap(target => target !== active ? [target] : reached ? [{ ...target, doneAt: reached.date }] : []);
  return { ...targets, [exerciseId]: [...kept, { ...line, weight, value, setAt: date }] };
}
export function removeTarget(targets, exerciseId, lines) {
  const { active } = targetStatus(targets?.[exerciseId], lines), next = { ...targets };
  next[exerciseId] = next[exerciseId].filter(target => target !== active);
  if (!next[exerciseId].length) delete next[exerciseId];
  return next;
}

export const targetText = ({ weight, unit, value }) => `${weight} ${unit} × ${value}`;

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
    targetLines(chart).map(lines => ({ exerciseId: chart.exerciseId, name: chart.name, lines, ...targetStatus(targets[chart.exerciseId], lines) }))
      .filter(entry => entry.active || entry.done.length));
}
export const bestText = (row, translate) => formatRow(row, false, translate, false);
