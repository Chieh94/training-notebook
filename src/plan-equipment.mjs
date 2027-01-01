import { bodyweightOptions } from './bodyweight.mjs';
import { appendLibraryExercises, equipmentIdentity, libraryFamilyId } from './library.mjs';

export const KETTLEBELL_VERSION = 20;
export const EQUIPMENT_VERSION = 16;
export const BAR_AND_ORIGIN_VERSION = 17;
export const WEIGHT_BASES = { barbell: '槓鈴總重', dumbbell: '單顆啞鈴', machine: '器械', added: '增減重量', bodyweight: '徒手', assisted: '輔助', weighted: '額外負重' };

const library = new Map(appendLibraryExercises([]).map(move => [move.id, move]));
const specialLoads = new Map([
  ['library-back-06', '單端掛片重量'], ['library-shoulders-04', '單端掛片重量'], ['library-core-13', '單端掛片重量'],
  ['library-hamstrings-07', '單顆壺鈴'], ['library-core-14', '單顆壺鈴'], ['library-forearms-03', '單顆壺鈴'],
  ['library-forearms-09', '單手捏片總重'], ['library-forearms-13', '短柄重量'], ['library-forearms-14', '繩端懸重'],
]);
export const SPECIAL_BAR_LABELS = Object.freeze({
  'library-biceps-02': 'EZ 槓', 'library-quads-07': '安全槓', 'library-glutes-05': '六角槓',
});
const specialBars = new Set(Object.keys(SPECIAL_BAR_LABELS));

export function usesKettlebell(move) {
  return move.weightBasis === 'machine' && specialLoads.get(move.loadEquipment?.id) === '單顆壺鈴';
}

export function validSpecialBarWeights(weights) {
  return weights !== null && typeof weights === 'object' && !Array.isArray(weights) &&
    Object.entries(weights).every(([id, kg]) => specialBars.has(id) && Number.isFinite(kg) && kg > 0);
}

export function isSpecialBarOrigin(key) { return specialBars.has(key); }
const dumbbellOrBody = new Set(['library-shoulders-10','library-quads-09','library-quads-10','library-glutes-09']);
// 懸吊與撐體類計秒動作可以改成外加負重。
export const PLANK_LOAD_VERSION = 30;
const planks = new Set(['library-core-07','library-core-08','library-core-09']);
export const isPlank = (move, catalog) => planks.has(libraryEquipmentId(move, catalog));
const hangs = new Set(['library-forearms-04','library-forearms-05','library-forearms-06', ...planks]);
const bodyweightPolicies = new Map([...library].map(([key, move]) => [key, bodyweightOptions(move)]));
const signedDefaults = new Set(appendLibraryExercises([], {legacy:true}).filter(move => move.weightBasis === 'added').map(move => move.id));
const smith = new Set(['library-chest-11','library-quads-13','library-calves-08']);
const cable = new Set(['chest-14','chest-15','back-10','back-11','back-12','back-13','back-15','shoulders-13','shoulders-15',
  'biceps-12','biceps-13','biceps-14','triceps-11','triceps-12','triceps-13','triceps-14','glutes-12','glutes-14','core-10','core-12'].map(id => 'library-' + id));

export function possibleLibraryId(move) { return libraryFamilyId(move.id) !== null; }
export function matchesLibraryId(move, key) { return library.has(key) && libraryFamilyId(move.id) === key; }
export function libraryEquipmentId(move, catalog) { return equipmentIdentity(move, catalog) ?? null; }

export function standardEquipmentId(move, catalog) {
  const key = libraryEquipmentId(move, catalog), source = library.get(key);
  if (!source || move.mode !== source.mode) return null;
  const policy = bodyweightPolicies.get(key);
  if (move.weightBasis === source.weightBasis || ((signedDefaults.has(key) || policy.rack) && move.weightBasis === 'added') ||
      (policy.pull && move.weightBasis === 'assisted') || (dumbbellOrBody.has(key) && move.weightBasis === 'bodyweight') ||
      ((policy.selectable || hangs.has(key)) && move.weightBasis === 'weighted') ||
      (specialLoads.has(key) && move.weightBasis === 'machine') ||
      (key === 'library-hamstrings-08' && move.id === 'exercise-11' && move.weightBasis === 'barbell')) return key;
  return null;
}

function planDefaultBasis(move, key) {
  if (specialLoads.has(key)) return 'machine';
  if (key && (move.weightBasis === 'weighted' || (dumbbellOrBody.has(key) && move.weightBasis === 'bodyweight'))) return move.weightBasis;
  if (key === 'library-back-01' || (bodyweightPolicies.get(key)?.pull && move.weightBasis === 'assisted')) return 'assisted';
  return library.get(key)?.weightBasis ?? move.weightBasis;
}

export function newCardEquipment(move, catalog) {
  const key = standardEquipmentId(move, catalog), basis = planDefaultBasis(move, key);
  if (specialLoads.has(key)) {
    const pounds = move.weightBasis === 'machine' ? move.machineUnit === 'lb' : move.weightBasis === 'dumbbell' && move.equipmentZone === 'lb';
    const unit = pounds ? 'lb' : 'kg';
    return { weightBasis: 'machine', loadEquipment: { id: key, unit, ...(move.weightBasis === 'machine' && move.machineStep ? {step: move.machineStep} : {}) } };
  }
  return basis === move.weightBasis ? {} : { weightBasis: basis };
}

export function planEquipmentChoices(move, card = {}, catalog) {
  const key = standardEquipmentId(move, catalog);
  const basis = planDefaultBasis(move, key);
  const choices = { [basis]: WEIGHT_BASES[basis] };
  if (dumbbellOrBody.has(key)) {
    choices.dumbbell = WEIGHT_BASES.dumbbell;
    choices.bodyweight = WEIGHT_BASES.bodyweight;
  }
  if (specialLoads.has(key)) choices.machine = specialLoads.get(key);
  const policy = bodyweightPolicies.get(key);
  if (policy?.selectable || hangs.has(key)) {
    choices.bodyweight = WEIGHT_BASES.bodyweight;
    choices.weighted = WEIGHT_BASES.weighted;
    if (policy?.pull || (policy?.configurableAssistance && card.availableAssistance && card.assistanceMachine && card.weightBasis === 'assisted')) choices.assisted = '機台輔助';
  } else if (!key && move.mode === 'reps' && ['bodyweight','added','weighted','assisted'].includes(basis) &&
      (card.loadPrompt === true || card.rackProgression === true || (card.loadPrompt === false && card.weightBasis === 'weighted'))) {
    choices.bodyweight = WEIGHT_BASES.bodyweight;
    choices.weighted = WEIGHT_BASES.weighted;
  }
  return choices;
}

// Archived cards keep their explicit recording basis after shared settings are edited.
export function supportsStoredBasis(move, card, catalog) {
  if (Object.hasOwn(planEquipmentChoices(move, card, catalog), card.weightBasis)) return true;
  const source = !move.customLibraryId && library.get(libraryFamilyId(move.id));
  return Boolean(source && Object.hasOwn(planEquipmentChoices(source, card), card.weightBasis));
}

export function validateLoadEquipment(move, card) {
  const spec = card.loadEquipment;
  return spec && typeof spec === 'object' && !Array.isArray(spec) && card.weightBasis === 'machine' &&
    specialLoads.has(spec.id) && matchesLibraryId(move, spec.id) && !move.customLibraryId &&
    ['kg','lb'].includes(spec.unit) && (spec.step === undefined || Number.isFinite(spec.step) && spec.step > 0) &&
    Object.keys(spec).every(k => ['id','unit','step'].includes(k));
}

export function validCardLoad(move, values) {
  if (!move.loadEquipment && !(move.mode === 'seconds' && move.weightBasis === 'weighted' && hangs.has(move.equipmentOrigin ?? libraryFamilyId(move.id)))) return true;
  const unit = move.loadEquipment?.unit ?? move.externalUnit ?? 'kg';
  return values.weight == null || (values.weightUnit ?? 'kg') === unit &&
    (unit === 'kg' || values.inputWeightBasis === move.weightBasis && Number.isFinite(values.weightLb));
}

export function unresolvedSpecialEquipment(move, catalog) {
  if (move.specialBarWeight != null && isSpecialBarOrigin(move.equipmentOrigin)) return false;
  const key = libraryFamilyId(move.id);
  return (specialBars.has(key) || specialLoads.has(key)) && equipmentIdentity(move, catalog) === undefined;
}

export function needsCardEquipment(move, catalog) {
  return move.weightBasis === 'machine' && !move.loadEquipment && specialLoads.has(libraryEquipmentId(move, catalog));
}

export function unknownBarWeight(move, catalog) {
  if (move.weightBasis !== 'barbell') return false;
  if (!move.customLibraryId && isSpecialBarOrigin(move.equipmentOrigin)) return move.specialBarWeight == null;
  if (unresolvedSpecialEquipment(move, catalog)) return true;
  return specialBars.has(libraryEquipmentId(move, catalog)) && move.specialBarWeight == null;
}

export function weightBasisLabel(move, catalog) {
  if (move.loadEquipment) return specialLoads.get(move.loadEquipment.id) ?? WEIGHT_BASES.machine;
  if (move.weightBasis === 'machine') {
    const key = libraryEquipmentId(move, catalog);
    if (smith.has(key)) return '史密斯機重量';
    if (cable.has(key)) return '滑輪配重';
    if (key) return '機台重量';
  }
  return WEIGHT_BASES[move.weightBasis];
}

export function measureLabel(move, catalog) {
  return move.weightBasis === 'bodyweight' && libraryEquipmentId(move, catalog) === 'library-forearms-15' ? '握合次數' : null;
}
