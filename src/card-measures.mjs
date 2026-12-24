import { usesKettlebell } from './plan-equipment.mjs';
import { dumbbellDisplayWeight, snapshotWeightUnit } from './plates.mjs';

export const CARD_MEASURES_VERSION = 21;
export const isWalk = mode => mode === 'steps' || mode === 'distance';
export const isWeightUnit = unit => unit === 'kg' || unit === 'lb';
export const physicalStock = move => move.weightBasis === 'dumbbell' || usesKettlebell(move);
export const selectableWeight = move => move.mode !== 'time' && (physicalStock(move) || ['machine', 'assisted', 'weighted'].includes(move.weightBasis));
export const rowMode = row => row.actual.walkMode ?? row.exercise.mode;
export const walkTarget = row => rowMode(row) === row.exercise.mode ? row.target.value : row.target.otherWalkValue ?? null;

export function switchPlanWalk(card, defaultMode, mode) {
  const from = card.walkMode ?? defaultMode;
  if (!isWalk(from) || !isWalk(mode) || from === mode) return;
  for (const set of card.sets) {
    const old = set.value ?? null;
    set.value = set.otherWalkValue ?? null;
    set.otherWalkValue = old;
  }
  card.walkMode = mode;
}

export function inputWeightUnit(move, values) {
  if (values.stockUnit) return values.stockUnit;
  if (values.weightLb != null && (physicalStock(move) || values.weightUnit === 'lb')) return 'lb';
  if (move.weightBasis === 'dumbbell') return snapshotWeightUnit(move);
  return values.weightUnit ?? 'kg';
}

// 課表上的一組還沒選過單位時，看這張卡目前的單位。
export const planWeightUnit = (move, set) => physicalStock(move) || set.weightUnit ? inputWeightUnit(move, set) : snapshotWeightUnit(move);

export function convertedStep(value, from, to) {
  if (value == null || from === to) return value;
  return Number((to === 'lb' ? value / 0.45359237 : value * 0.45359237).toFixed(6));
}

export function originalWeight(move, values) {
  if (values.weight == null) return '';
  const unit = inputWeightUnit(move, values);
  return `${dumbbellDisplayWeight(values.weight, unit, values.weightLb)} ${unit}`;
}

export function sessionMeasure(session, itemId, move) {
  const prefs = session.cardMeasures?.[itemId];
  return { walkMode: prefs?.walkMode ?? move.mode, weightUnit: prefs?.weightUnit ?? snapshotWeightUnit(move) };
}

export function switchSessionMeasure(session, itemId, move, key, value) {
  const before = sessionMeasure(session, itemId, move);
  if (before[key] === value) return session;
  if (key === 'walkMode' ? !isWalk(move.mode) || !isWalk(value) : key !== 'weightUnit' || !selectableWeight(move) || !isWeightUnit(value)) throw new Error('無效的欄位單位');
  const cardMeasures = { ...session.cardMeasures, [itemId]: { ...session.cardMeasures?.[itemId], [key]: value } };
  const rows = session.rows.map(row => {
    if (row.itemId !== itemId) return row;
    if (key === 'weightUnit') {
      if (!physicalStock(move) || row.actual.weight == null || row.actual.stockUnit) return row;
      return { ...row, actual: { ...row.actual, stockUnit: inputWeightUnit(row.exercise, row.actual) } };
    }
    if (row.confirmed) return row;
    const actual = { ...row.actual, walkMode: value };
    actual.value = walkTarget({ ...row, actual });
    return { ...row, actual };
  });
  return { ...session, rows, cardMeasures };
}

// A read-only view lets signed records participate in the corresponding modern series.
export function interpretedRow(row, planned = false) {
  const values = planned ? row.target : row.actual;
  const mode = planned ? row.exercise.mode : rowMode(row);
  if (row.exercise.weightBasis !== 'added' || mode === 'time') {
    return mode === row.exercise.mode ? row : { ...row, exercise: { ...row.exercise, mode } };
  }
  const weight = values.weight;
  const weightBasis = weight < 0 ? 'assisted' : weight > 0 ? 'weighted' : 'bodyweight';
  return { ...row, exercise: { ...row.exercise, mode, weightBasis },
    [planned ? 'target' : 'actual']: { ...values, weight: weight == null ? null : Math.abs(weight) } };
}
