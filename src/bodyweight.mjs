import { equipmentIdentity, libraryFamilyId, unclaimedLibraryOrigins } from './library.mjs';
import { clearGroup, insertBeforeGroup } from './training-groups.mjs';
import { t } from './i18n.mjs';
import { dumbbellDisplayWeight, nativeWeightFields, snapshotWeightUnit } from './plates.mjs';

const rows = new Set(['library-back-03', 'library-back-16', 'library-back-17']);
const pulling = new Set(['library-back-01', 'library-back-02']);
const loadable = new Set(['library-chest-09', 'library-chest-10',
  'library-triceps-08', 'library-triceps-09', 'library-hamstrings-13', 'library-hamstrings-14',
  'library-glutes-10', 'library-calves-11', 'library-core-01', 'library-core-02']);
const optional = new Set(['library-triceps-10', 'library-hamstrings-12']);
const eligibleBases = ['bodyweight', 'assisted', 'added', 'weighted'];

// Older writers could assign a family policy by ID alone. Only backup validation uses that interpretation.
export function storedBodyweightOptions(move, card = {}, catalog) {
  const key = libraryFamilyId(move.id);
  // Formats 13–15 used the last occupant when assigning a library family.
  const oldOwner = catalog && move.id.startsWith('library-') && catalog.findLast(entry =>
    !entry.customLibraryId && libraryFamilyId(entry.id) === key);
  return optionsForId(move, card, move.customLibraryId || (oldOwner && oldOwner.id !== move.id) ? null : key);
}

export function hasCustomLibraryId(move, catalog) {
  return Boolean(move.customLibraryId || (libraryFamilyId(move.id) && equipmentIdentity(move, catalog) === null));
}

export function bodyweightOptions(move, card = {}, catalog) {
  return optionsForId(move, card, equipmentIdentity(move, catalog));
}

export function confirmableBodyweightOrigins(move, state) {
  if (!optionsForId(move, {}, null).eligible) return [];
  return unclaimedLibraryOrigins(move, state).filter(({ key }) => optionsForId(move, {}, key).selectable);
}

function optionsForId(move, card, id) {
  const rack = rows.has(id) || card.rackProgression === true;
  const usual = rack || pulling.has(id) || loadable.has(id);
  return { eligible: move.mode === 'reps' && eligibleBases.includes(move.weightBasis),
    configurableAssistance: loadable.has(id) || optional.has(id),
    rack, load: card.loadPrompt ?? usual, pull: pulling.has(id), earlyNotice: !rack && !loadable.has(id) && !optional.has(id),
    selectable: usual || optional.has(id) || typeof card.loadPrompt === 'boolean' && (card.loadPrompt || card.weightBasis === 'weighted') };
}

export function cardBodyweightPolicy(move, card, catalog, options = bodyweightOptions(move, card, catalog)) {
  const { eligible, rack, load, configurableAssistance } = options;
  const equipment = configurableAssistance && card.availableAssistance;
  if (!eligible || card.progression?.role !== 'accessory' || (!rack && !load && !equipment)) return null;
  return { rack, load, ...(rack && card.rackOrder?.length ? { holes: [...card.rackOrder] } : {}),
    ...(equipment ? { availableAssistance: { ...equipment } } : {}) };
}

export function validHoleOrder(order) {
  return Array.isArray(order) && order.length > 0 && new Set(order).size === order.length &&
    order.every(hole => Number.isSafeInteger(hole) && hole >= 0);
}

function validAssistanceEquipment(machine, requireUnit) {
  if (!machine || typeof machine !== 'object' || Array.isArray(machine) ||
      Object.keys(machine).some(key => !['unit','step'].includes(key))) return false;
  if (!Object.hasOwn(machine, 'unit')) return !requireUnit && !Object.hasOwn(machine, 'step');
  return ['kg','lb'].includes(machine.unit) &&
    (!Object.hasOwn(machine, 'step') || (Number.isFinite(machine.step) && machine.step > 0));
}

export function validateBodyweightCard(card, move, catalog, stored = false) {
  for (const key of ['loadPrompt', 'rackProgression']) {
    if (Object.hasOwn(card, key) && typeof card[key] !== 'boolean') throw new Error(t('動作設定不完整'));
  }
  if (Object.hasOwn(card, 'rackOrder') && !validHoleOrder(card.rackOrder)) throw new Error(t('可用孔位請由高到低填寫，相同孔位只填一次。'));
  if (Object.hasOwn(card, 'externalUnit') && (card.weightBasis !== 'weighted' || !['kg', 'lb'].includes(card.externalUnit))) throw new Error(t('重量單位'));
  if (Object.hasOwn(card, 'assistanceMachine') &&
      (card.weightBasis !== 'assisted' || !validAssistanceEquipment(card.assistanceMachine, true))) {
    throw new Error(t('請確認機台輔助量、單位與級距。'));
  }
  if (Object.hasOwn(card, 'availableAssistance') && (!validAssistanceEquipment(card.availableAssistance, false) ||
      (move && !(stored ? storedBodyweightOptions(move) : bodyweightOptions(move, {}, catalog)).configurableAssistance))) {
    throw new Error(t('請確認機台輔助量、單位與級距。'));
  }
}

export function usesConfirmedAssistanceFormat(card, move, catalog) {
  return Object.hasOwn(card, 'availableAssistance') ||
    (card.weightBasis === 'assisted' && bodyweightOptions(move, {}, catalog).configurableAssistance);
}

export function assistanceTargets(sets, unit) {
  return [...new Set(sets.map(set => dumbbellDisplayWeight(set.weight, unit, set.weightLb) ?? null))];
}

export function currentAssistanceChanges(sets, oldUnit, machine, newLoads) {
  const changes = { weightBasis: 'assisted', assistanceMachine: { ...machine } };
  validateBodyweightCard(changes);
  if (oldUnit === machine.unit) return changes;
  const targets = assistanceTargets(sets, oldUnit);
  if (!targets.length) throw new Error(t('請先新增一組，再更換輔助機單位。'));
  if (newLoads.length !== targets.length) throw new Error(t('請依新機台標示填寫實際輔助量。'));
  const replacements = new Map();
  for (const [i, target] of targets.entries()) {
    const load = newLoads[i];
    const keepBlank = load === null && target === null && targets.length > 1;
    if (!keepBlank && (!Number.isFinite(load) || load < 0)) throw new Error(t('請依新機台標示填寫實際輔助量。'));
    replacements.set(target, load);
  }
  changes.sets = sets.map(set => {
    const previous = dumbbellDisplayWeight(set.weight, oldUnit, set.weightLb) ?? null;
    const { weightUnit, inputWeightBasis, ...next } = set;
    return { ...next, ...nativeWeightFields(replacements.get(previous), machine.unit, 'assisted') };
  });
  return changes;
}

export const usesBodyweightFormat = card => ['loadPrompt','rackProgression','rackOrder','externalUnit'].some(key => Object.hasOwn(card, key)) || card.weightBasis === 'weighted';

// A preview can describe a choice before the user supplies their actual plate or next hole.
export function bodyweightChoices(item, policy, hole, base, translate) {
  const choices = [];
  const holes = policy.holes ?? [];
  const index = holes.indexOf(hole);
  if (policy.rack && (index < 0 || index + 1 < holes.length)) {
    choices.push({ kind: 'lowerRack', hole, base, nextHole: index < 0 ? null : holes[index + 1],
      label: translate('降低一個可用孔位') });
  }
  if (policy.load) {
    const unit = snapshotWeightUnit(item.exercise);
    choices.push({ kind: 'externalLoad', hole, base,
      unit: item.exercise.weightBasis === 'bodyweight' ? null : unit,
      label: translate(policy.rack ? '同孔位增加負重' : '轉負重') });
  }
  return choices;
}

export function resolveBodyweightChoice(item, choice, input = {}) {
  if (choice.kind === 'rackLoadStep') return { sets: choice.sets.map(s => s.warmup ? { ...s } : { ...s, rackPosition: choice.hole }) };
  if (choice.sets) return { sets: choice.sets.map(set => ({ ...set })) };
  const next = { sets: item.sets.map(s => ({ ...s })) };
  if (choice.kind === 'lowerRack' || choice.kind === 'raiseRack') {
    const raising = choice.kind === 'raiseRack';
    const hole = choice.nextHole ?? input.hole;
    if (!Number.isSafeInteger(hole) || hole < 0 || hole === choice.hole) throw new Error(t(raising ? '請填下一個較高的實體孔位。' : '請填下一個較低的實體孔位。'));
    for (const set of next.sets.filter(s => !s.warmup)) {
      if (!raising) set.value = item.progression.rule.minReps;
      set.rackPosition = hole;
      if (['weighted', 'added', 'assisted'].includes(item.exercise.weightBasis))
        Object.assign(set, nativeWeightFields(choice.base, snapshotWeightUnit(item.exercise), item.exercise.weightBasis));
    }
    return next;
  }
  const { load, unit } = input;
  const assisted = choice.kind === 'machineAssistance';
  const error = assisted ? '請確認機台輔助量、單位與級距。' : '請選擇實際使用的外加重量與單位。';
  if (!['kg','lb'].includes(unit) || !Number.isFinite(load) || load <= (choice.base ?? 0) ||
      (!assisted && choice.unit && unit !== choice.unit)) throw new Error(t(error));
  next.weightBasis = assisted ? 'assisted' : 'weighted';
  if (assisted) {
    next.assistanceMachine = { unit };
    if (input.step != null) next.assistanceMachine.step = input.step;
    validateBodyweightCard(next);
  } else next.externalUnit = unit;
  const fields = nativeWeightFields(load, unit, next.weightBasis);
  if (!(fields.weight > 0)) throw new Error(t(error));
  for (const set of next.sets.filter(s => !s.warmup)) {
    delete set.weightLb;
    delete set.weightUnit;
    delete set.inputWeightBasis;
    Object.assign(set, fields);
    if (!assisted) set.value = choice.range?.minReps ?? item.progression.rule.minReps;
    if (choice.hole != null) set.rackPosition = choice.hole;
  }
  return next;
}

// Move existing warm-ups into their own card before changing what their numbers mean.
export function applyCardPrescription(items, card, exercise, patch, warmupId) {
  const previousBasis = card.weightBasis ?? exercise.weightBasis;
  const warmups = card.sets.filter(set => set.warmup);
  let companion = null;
  const changed = patch.weightBasis && (patch.weightBasis !== previousBasis ||
    patch.loadEquipment && patch.loadEquipment.unit !== card.loadEquipment?.unit ||
    patch.externalUnit && patch.externalUnit !== (card.externalUnit ?? exercise.externalUnit ?? 'kg'));
  if (changed && warmups.length) {
    companion = { ...card, id: warmupId, sets: warmups };
    clearGroup(companion);
    delete companion.progression;
    delete companion.progressionSince;
    delete companion.autoProgression;
    delete companion.autoProgressionSession;
    delete companion.availableAssistance;
    insertBeforeGroup(items, card, companion);
    patch = { ...patch, sets: patch.sets.filter(set => !set.warmup) };
  }
  if (changed) {
    delete card.loadEquipment;
    delete card.externalUnit;
    delete card.assistanceMachine;
    // A hanging-weight step is expressed in the previous equipment's unit.
    if ((patch.assistanceMachine || patch.loadEquipment || patch.externalUnit) && card.progression?.overrides && Object.hasOwn(card.progression.overrides, 'step')) {
      const overrides = { ...card.progression.overrides };
      delete overrides.step;
      card.progression = { ...card.progression, overrides };
    }
  }
  Object.assign(card, patch);
  if (patch.assistanceMachine && card.availableAssistance) card.availableAssistance = { ...patch.assistanceMachine };
  return companion;
}
