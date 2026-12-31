import { inputWeightUnit, rowMode } from './card-measures.mjs';
import { dumbbellDisplayWeight } from './plates.mjs';
import { isMainRow } from './training-groups.mjs';

// 推估 PR：用一組的重量、次數與 RPE 推估單次最大重量（1RM）。
// 能做的最多次數＝次數＋（10 − RPE），RPE 留白當作做到力竭；再套 Brzycki 公式 重量 × 36 ÷ (37 − 次數)。
// 次數越多誤差越大，超過 12 次不推估。
export const ESTIMATE_MAX_REPS = 12;
const LOADED = ['barbell', 'dumbbell', 'machine', 'weighted'];
const LB_PER_KG = 2.2046226218;

export const estimable = move => move.mode === 'reps' && LOADED.includes(move.weightBasis);

// row 必須先經 interpretedRow；回傳值與該組的單位相同。額外負重連體重一起推估，再扣回體重。
export function estimateRow(row, bodyweight = null) {
  const { exercise, actual } = row;
  if (!isMainRow(row) || !row.confirmed || row.warmup || row.plannedWarmup || !estimable(exercise) || rowMode(row) !== 'reps') return null;
  if (!(actual.value > 0) || !(actual.weight > 0)) return null;
  const reps = actual.value + 10 - (actual.rpe ?? 10);
  if (reps > ESTIMATE_MAX_REPS) return null;
  const unit = inputWeightUnit(exercise, actual);
  const load = unit === 'lb' ? dumbbellDisplayWeight(actual.weight, 'lb', actual.weightLb) : actual.weight;
  let body = 0;
  if (exercise.weightBasis === 'weighted') {
    if (!(bodyweight > 0)) return null;
    body = unit === 'lb' ? bodyweight * LB_PER_KG : bodyweight;
  }
  return { value: Math.round(((load + body) * 36 / (37 - reps) - body) * 10) / 10, row, unit };
}

// 同一次訓練取推估最高的一組。
export function bestEstimate(rows, bodyweight) {
  return rows.reduce((best, row) => {
    const entry = estimateRow(row, bodyweight);
    return entry && (!best || entry.value > best.value) ? entry : best;
  }, null);
}

// 每場訓練當時的體重：當天沒量就用之前最近一次。
export function bodyweightLookup(points) {
  return date => points.findLast(point => point.date <= date)?.value ?? null;
}
