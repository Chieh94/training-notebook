import { bodyweightOptions } from './bodyweight.mjs';
import { appendLibraryExercises } from './library.mjs';

export const EQUIPMENT_VERSION = 16;
export const WEIGHT_BASES = { barbell: '槓鈴總重', dumbbell: '單顆啞鈴', machine: '器械', added: '增減重量（舊）', bodyweight: '徒手', assisted: '輔助', weighted: '額外負重' };

const library = new Map(appendLibraryExercises([]).map(move => [move.id, move]));
const seeds = ['quads-01', 'hamstrings-01', 'glutes-08', 'core-01', 'chest-01', 'back-01', 'chest-07',
  'back-08', 'glutes-01', 'quads-05', 'hamstrings-08', 'forearms-01', 'shoulders-01', 'core-14'];
const seedIds = new Map(seeds.map((key, i) => [`exercise-${i + 1}`, 'library-' + key]));
const lookup = id => seedIds.get(id) ?? id?.replace(/^(library-[a-z]+-\d+)-[a-z]+$/, '$1');

const specialLoads = new Map([
  ['library-back-06', '單端掛片重量'], ['library-shoulders-04', '單端掛片重量'], ['library-core-13', '單端掛片重量'],
  ['library-hamstrings-07', '單顆壺鈴'], ['library-core-14', '單顆壺鈴'], ['library-forearms-03', '單顆壺鈴'],
  ['library-forearms-09', '單手捏片總重'], ['library-forearms-13', '短柄重量'], ['library-forearms-14', '繩端懸重'],
]);
const specialBars = new Set(['library-biceps-02','library-quads-07','library-glutes-05']);
const dumbbellOrBody = new Set(['library-shoulders-10','library-quads-09','library-quads-10','library-glutes-09']);
const hangs = new Set(['library-forearms-04','library-forearms-05','library-forearms-06']);
const bodyweightPolicies = new Map([...library].map(([key, move]) => [key, bodyweightOptions(move)]));
const signedDefaults = new Set(appendLibraryExercises([], {legacy:true}).filter(move => move.weightBasis === 'added').map(move => move.id));
const smith = new Set(['library-chest-11','library-quads-13','library-calves-08']);
const cable = new Set(['chest-14','chest-15','back-10','back-11','back-12','back-13','back-15','shoulders-13','shoulders-15',
  'biceps-12','biceps-13','biceps-14','triceps-11','triceps-12','triceps-13','triceps-14','glutes-12','glutes-14','core-10','core-12'].map(id => 'library-' + id));

export function possibleLibraryId(move) { return library.has(lookup(move.id)); }
export function matchesLibraryId(move, key) { return library.has(key) && lookup(move.id) === key; }

// 名稱只用來佐證固定 ID。遇到補建撞號時，原佔用者不能取得內建動作的器材規則。
export function libraryEquipmentId(move, catalog) {
  const key = lookup(move.id), source = library.get(key);
  if (!source || move.customLibraryId) return null;
  if (move.equipmentOrigin === key) return key;
  if (catalog && move.id.startsWith('library-')) {
    const family = catalog.filter(entry => lookup(entry.id) === key && !entry.customLibraryId && entry.id.startsWith('library-'));
    if (family.length > 1) return family.at(-1).id === move.id ? key : null;
  }
  if (move.name?.trim() !== source.name) return null;
  return key;
}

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
    const unit = move.machineUnit === 'lb' || move.equipmentZone === 'lb' ? 'lb' : 'kg';
    return { weightBasis: 'machine', loadEquipment: { id: key, unit, ...(move.machineStep ? {step: move.machineStep} : {}) } };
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
  const source = library.get(libraryEquipmentId(move, catalog));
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
  if (!move.loadEquipment && !(move.mode === 'seconds' && move.weightBasis === 'weighted' && hangs.has(lookup(move.id)))) return true;
  const unit = move.loadEquipment?.unit ?? move.externalUnit ?? 'kg';
  return values.weight == null || (values.weightUnit ?? 'kg') === unit &&
    (unit === 'kg' || values.inputWeightBasis === move.weightBasis && Number.isFinite(values.weightLb));
}

export function unknownBarWeight(move) {
  return move.weightBasis === 'barbell' && specialBars.has(libraryEquipmentId(move));
}

export function weightBasisLabel(move) {
  if (move.loadEquipment) return specialLoads.get(move.loadEquipment.id) ?? WEIGHT_BASES.machine;
  if (move.weightBasis === 'machine') {
    const key = libraryEquipmentId(move);
    if (smith.has(key)) return '史密斯機重量';
    if (cable.has(key)) return '滑輪配重';
    if (key) return '機台重量';
  }
  return WEIGHT_BASES[move.weightBasis];
}

export function measureLabel(move) {
  return move.weightBasis === 'bodyweight' && libraryEquipmentId(move) === 'library-forearms-15' ? '握合次數' : null;
}
