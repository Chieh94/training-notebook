import { planExercise } from './core.mjs';
import { inputWeightUnit, physicalStock } from './card-measures.mjs';
import { dumbbellDisplayWeight, nativeWeightFields, snapshotWeightUnit } from './plates.mjs';
import { nearestLoad } from './progression.mjs';

export const validPercent = value => Number.isInteger(value) && value >= 10 && value <= 200 && value !== 100;

// 少一組：從最後一組拿掉，接了遞減的那組留著；只剩一組就不動。
function withoutLastSet(sets) {
  const formal = sets.filter(set => !set.warmup);
  if (formal.length < 2) return sets;
  const removed = formal.findLast(set => !set.dropCount) ?? formal.at(-1);
  return sets.filter(set => set !== removed);
}

const scalable = (set, move) => !set.warmup && set.weight > 0 && move.mode !== 'time' && !['assisted', 'bodyweight'].includes(move.weightBasis);
export const hasScalableWeight = (days, { state, exerciseOf }) => days.some(day => day.items.some(card => {
  const move = planExercise(exerciseOf(card.exerciseId), card, state);
  return card.sets.some(set => scalable(set, move));
}));

// 重量乘上百分比後，取這張卡的器材配得出來、最接近的重量。輔助與徒手不動。
function scaledSet(set, move, card, percent, profile, defaults) {
  if (!scalable(set, move)) return set;
  const unit = physicalStock(move) || set.weightUnit ? inputWeightUnit(move, set) : snapshotWeightUnit(move);
  const base = dumbbellDisplayWeight(set.weight, unit, set.weightLb);
  const load = nearestLoad(base, base * percent / 100, { move, config: card.progression, defaults, profile, unit });
  if (load === base) return set;
  const { weightLb, weightUnit, inputWeightBasis, ...rest } = set, fields = nativeWeightFields(load, unit, move.weightBasis);
  if (fields.weightLb == null) delete fields.weightLb;
  return { ...rest, ...fields };
}

// 整份課表一次調整，只產生新的內容，不改原本的。change 是 { type: 'sets' } 或 { type: 'weight', percent }。
export function adjustedDays(days, change, { state, exerciseOf, defaults }) {
  return structuredClone(days).map(day => ({ ...day, items: day.items.map(card => {
    if (change.type === 'sets') return { ...card, sets: withoutLastSet(card.sets) };
    const move = planExercise(exerciseOf(card.exerciseId), card, state);
    return { ...card, sets: card.sets.map(set => scaledSet(set, move, card, change.percent, state.profile, defaults)) };
  }) }));
}
