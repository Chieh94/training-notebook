import { calculatePlates, dumbbellDisplayWeight, dumbbellWeights, dumbbellWeightFields, equipmentZone, plateInventory, snapshotWeightUnit } from './plates.mjs';
import { sourceText, t } from './i18n.mjs';
import { isMainRow } from './training-groups.mjs';
import { libraryEquipmentId, needsCardEquipment, unknownBarWeight, unresolvedSpecialEquipment } from './plan-equipment.mjs';
import { bodyweightChoices, bodyweightOptions } from './bodyweight.mjs';

// The preview lists each selectable equipment step, as it does for deload weights.
export const MAX_PROGRESSION_STEPS = 40;
export const stepFields = ['multiStepRpe', 'maxSteps', 'preferredIncreasePct', 'maxIncreasePct'];
const defaultIncrement = 2.5;
export function progressionDefaults() {
  const adjustments = { increment: defaultIncrement, step: 2.5, failCount: 2, deloadMin: 5, deloadMax: 10,
    multiStepRpe: 6, preferredIncreasePct: 5, maxIncreasePct: 10 };
  return {
    main: { easyRpe: 8, repeatRpe: 8.5, holdRpe: 9, successCount: 2, ...adjustments, maxSteps: 2 },
    accessory: { minReps: 8, maxReps: 12, topRpe: 9, successCount: 1, ...adjustments, maxSteps: 1 },
  };
}

const roles = ['main', 'accessory'];
// Bilateral barbell squats and deadlifts from the exercise library.
const squatAndDeadliftOrigins = new Set([
  'library-quads-01', 'library-quads-02', 'library-quads-03', 'library-quads-04', 'library-quads-05', 'library-quads-06', 'library-quads-07',
  'library-hamstrings-01', 'library-hamstrings-02', 'library-hamstrings-03',
  'library-glutes-01', 'library-glutes-02', 'library-glutes-03', 'library-glutes-04', 'library-glutes-05',
]);
export function lowerBodyLoadPolicy(item, catalog) {
  const { rule, equipment, overridden, version } = item.progression;
  if (version !== 2 || rule.role !== 'main' || equipment.kind !== 'barbell' || item.exercise.unilateral ||
      !squatAndDeadliftOrigins.has(libraryEquipmentId(item.exercise, catalog))) return null;
  return rule.increment === defaultIncrement && !overridden.includes('increment') ? 'prefer5kg' : 'configured';
}
const positive = value => Number.isFinite(value) && value > 0;
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;
const isRpe = value => Number.isInteger(value * 2) && typeof value === 'number' && value >= 6 && value <= 10;
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const validKeys = (value, keys) => object(value) && Object.keys(value).every(key => keys.includes(key));

const orderedBands = rule => rule.easyRpe < rule.repeatRpe && rule.repeatRpe < rule.holdRpe && rule.holdRpe < 10;

// Old programs and training snapshots are immutable. Resolve the new defaults only for
// the current editor and new sessions; a v1 snapshot is always evaluated as recorded.
export function activeProgressionProgram(program) {
  const defaults = program.progressionDefaults;
  if (!defaults || defaults.main.maxSteps != null) return program;
  const preset = progressionDefaults();
  const main = { ...preset.main, ...defaults.main };
  const accessory = { ...preset.accessory, ...defaults.accessory };
  if (main.repeatRpe === 8 && preset.main.repeatRpe < main.holdRpe) main.repeatRpe = preset.main.repeatRpe;
  if (main.easyRpe === 7 && preset.main.easyRpe < main.repeatRpe) main.easyRpe = preset.main.easyRpe;
  if (accessory.topRpe === 8) accessory.topRpe = preset.accessory.topRpe;
  function updateCard(item) {
    const config = item.progression;
    if (config?.role !== 'main' || !config.overrides) return item;
    const rule = { ...main, ...config.overrides };
    if (orderedBands(rule)) return item;
    // A private repeat/hold threshold can conflict with a newly inherited band.
    // Pin only the old inherited field(s) on this card, leaving other cards independent.
    const overrides = { ...config.overrides };
    if (rule.repeatRpe >= rule.holdRpe) overrides.repeatRpe = defaults.main.repeatRpe;
    if (rule.easyRpe >= (overrides.repeatRpe ?? main.repeatRpe)) overrides.easyRpe = defaults.main.easyRpe;
    return { ...item, progression: { ...config, overrides } };
  }
  const days = program.days.map(day => ({ ...day, items: day.items.map(updateCard) }));
  return { ...program, days, progressionDefaults: { ...defaults, main, accessory } };
}

function validateRule(role, rule) {
  const multi = object(rule) && stepFields.some(key => Object.hasOwn(rule, key));
  const keys = Object.keys(progressionDefaults()[role]).filter(key => multi || !stepFields.includes(key));
  if (!validKeys(rule, keys) || keys.some(key => !Number.isFinite(rule[key]))) throw new Error(t('升降重規則欄位不完整'));
  if (![rule.successCount, rule.failCount].every(positiveInteger)) throw new Error(t('連續次數須為正整數'));
  if (![rule.increment, rule.step].every(positive)) throw new Error(t('加重幅度與器材級距須大於零'));
  if (!(rule.deloadMin > 0 && rule.deloadMin <= rule.deloadMax && rule.deloadMax < 100)) throw new Error(t('降重比例須介於 0 與 100 之間，下限不得高於上限'));
  if (role === 'main') {
    if (![rule.easyRpe, rule.repeatRpe, rule.holdRpe].every(isRpe) || !orderedBands(rule)) throw new Error(t('主項 RPE 門檻須依序遞增，維持上限須低於 10'));
  } else {
    if (![rule.minReps, rule.maxReps].every(positiveInteger) || rule.minReps > rule.maxReps) throw new Error(t('次數區間須為正整數，下限不得高於上限'));
    if (!isRpe(rule.topRpe)) throw new Error(t('RPE 請填 6–10，間隔 0.5，或留白'));
  }
  if (multi) {
    if (!isRpe(rule.multiStepRpe) || rule.multiStepRpe > (role === 'main' ? rule.easyRpe : rule.topRpe)) throw new Error(t('多階 RPE 上限不得高於一次達標即可加重的門檻。'));
    if (!positiveInteger(rule.maxSteps) || rule.maxSteps > MAX_PROGRESSION_STEPS) throw new Error(t('最多加重階數須為 1～{max} 的整數。', { max: MAX_PROGRESSION_STEPS }));
    if (rule.preferredIncreasePct < 0 || rule.maxIncreasePct < rule.preferredIncreasePct) throw new Error(t('增幅須為非負數，優先建議上限不得高於可選上限。'));
  }
}

export function validateProgressionDefaults(defaults) {
  if (!validKeys(defaults, [...roles, 'enabled']) || (Object.hasOwn(defaults, 'enabled') && typeof defaults.enabled !== 'boolean')) {
    throw new Error(t('升降重規則欄位不完整'));
  }
  for (const role of roles) validateRule(role, defaults[role]);
  if ((defaults.main.maxSteps == null) !== (defaults.accessory.maxSteps == null)) throw new Error(t('升降重規則欄位不完整'));
}

export function validateItemProgression(config, defaults = progressionDefaults()) {
  if (!validKeys(config, ['role', 'overrides']) || !roles.includes(config.role) ||
      (Object.hasOwn(config, 'overrides') && !validKeys(config.overrides, Object.keys(defaults[config.role])))) throw new Error(t('動作升降重覆寫無效'));
  validateRule(config.role, { ...defaults[config.role], ...config.overrides });
}

export function effectiveProgression(defaults, config) {
  if (!config) return null;
  const templates = defaults ?? progressionDefaults();
  validateItemProgression(config, templates);
  return { role: config.role, ...templates[config.role], ...config.overrides };
}

// 格式 10 的舊快照可能把全域 step 存在 equipment.step。以同一份快照的來源判斷有無明訂級距。
export function missingMachineStep(item, catalog) {
  if (needsCardEquipment(item.exercise, catalog)) return true;
  if (item.exercise.loadEquipment) return item.exercise.loadEquipment.step == null;
  return item.exercise.machineUnit === 'lb' && item.exercise.machineStep == null && !item.progression.overridden.includes('step');
}

export function makeProgressionSnapshot(defaults, config, exercise, profile) {
  const rule = effectiveProgression(defaults, config);
  if (!rule) return null;
  const kind = exercise.weightBasis;
  const equipment = { kind, unit: snapshotWeightUnit(exercise) };
  if (kind === 'barbell') {
    equipment.zone = equipmentZone(exercise);
    equipment.bar = exercise.specialBarWeight ?? profile.barWeight;
    equipment.plates = plateInventory(profile, equipment.zone).map(({ weight, pairs }) => ({ weight, pairs })).sort((a, b) => a.weight - b.weight);
  } else if (kind === 'dumbbell') {
    equipment.weights = dumbbellWeights(profile, equipment.unit);
  } else if (kind === 'machine' || kind === 'assisted') {
    equipment.step = exercise.loadEquipment?.step ?? config.overrides?.step ?? exercise.machineStep ?? rule.step;
  }
  return { version: rule.maxSteps == null ? 1 : 2, rule, overridden: Object.keys(config.overrides ?? {}).sort(), equipment };
}

export function validateProgressionSnapshot(snapshot) {
  const invalid = () => { throw new Error(t('訓練升降重快照無效')); };
  if (!validKeys(snapshot, ['version', 'rule', 'overridden', 'equipment']) || !object(snapshot.rule) ||
      snapshot.version !== (snapshot.rule.maxSteps == null ? 1 : 2)) invalid();
  const { role, ...rule } = snapshot.rule;
  if (!roles.includes(role)) invalid();
  validateRule(role, rule);
  const keys = Object.keys(rule);
  if (!Array.isArray(snapshot.overridden) || new Set(snapshot.overridden).size !== snapshot.overridden.length || snapshot.overridden.some(key => !keys.includes(key))) invalid();
  const e = snapshot.equipment;
  if (!object(e) || !['kg', 'lb'].includes(e.unit) || !['added','weighted','bodyweight','machine','assisted','barbell','dumbbell'].includes(e.kind)) invalid();
  if (e.unit === 'lb' && !['dumbbell', 'machine', 'assisted', 'weighted'].includes(e.kind)) invalid();
  const fields = ['kind', 'unit'];
  if (e.kind === 'barbell') {
    fields.push('zone', 'bar', 'plates');
    if (!['squat','bench'].includes(e.zone) || !Number.isFinite(e.bar) || e.bar < 0 || !Array.isArray(e.plates) ||
        e.plates.some(p => !validKeys(p, ['weight','pairs']) || !positive(p.weight) || !Number.isSafeInteger(p.pairs) || p.pairs < 0) ||
        new Set(e.plates.map(p => p.weight)).size !== e.plates.length) invalid();
  } else if (e.kind === 'dumbbell') {
    fields.push('weights');
    if (!Array.isArray(e.weights) || !e.weights.every(positive) || e.weights.some((v, i) => i && v <= e.weights[i - 1])) invalid();
  } else if (e.kind === 'machine' || e.kind === 'assisted') {
    fields.push('step');
    if (!positive(e.step)) invalid();
  }
  if (!validKeys(e, fields)) invalid();
}

function matchesEquipment(values, equipment) {
  if (values.weight == null) return true;
  if (values.inputWeightBasis && values.inputWeightBasis !== equipment.kind) return false;
  if (!['machine','assisted','weighted'].includes(equipment.kind)) return true;
  return (values.weightUnit ?? 'kg') === equipment.unit;
}

function nativeLoad(values, equipment) {
  if (equipment.kind === 'bodyweight') return null;
  if (values.weight == null) return equipment.kind === 'added' ? 0 : null;
  if (!matchesEquipment(values, equipment)) return null;
  return dumbbellDisplayWeight(values.weight, equipment.unit, values.weightLb);
}

// 匯入備份可改變物件屬性排列，欄位順序不應改變連續次數。
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  return object(value) ? Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])])) : value;
}
const same = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
export { same as sameProgressionConfig };
const official = item => item.sets.filter(set => !set.warmup);
const uniform = values => values.length && values[0] != null && values.every(v => v === values[0]) ? values[0] : null;
const confirmedResult = row => row.confirmed && Number.isFinite(row.actual.value);
export const hasProgressionRecord = session => session.counted && session.rows.some(row => isMainRow(row) && confirmedResult(row));

// P181 A：同課表日後續已計次即可證明前場結束；同日期依首次計次順序，不寫回場次。
export function isProgressionSessionEnded(sessions, session, asOf) {
  if (session.ended) return true;
  const boundary = sessions.findIndex(other => other.id === session.id);
  return sessions.some((other, index) => other.counted && other.day === session.day && (!asOf || other.date <= asOf) &&
    (other.date > session.date || (other.date === session.date && boundary >= 0 && index > boundary)));
}

function planIdentity(item, exact, catalog) {
  const { exercise, progression } = item;
  const { role } = progression.rule;
  const sets = (exact ? item.sets : official(item)).map(s => [
    exact ? s.id : null, exact ? s.warmup : false, exact || role === 'main' ? s.value : null,
    s.rackPosition ?? null, s.weight ?? null, s.weightUnit, s.inputWeightBasis, nativeLoad(s, progression.equipment),
  ]);
  return [item.id, item.progressionSince, exercise.id, exercise.mode, exercise.unilateral, exercise.weightBasis,
    progression.rule, exercise.loadEquipment, exercise.specialBarWeight, missingMachineStep(item, catalog), exact ? progression.equipment : [progression.equipment.unit, progression.equipment.zone, progression.equipment.step], sets];
}

export function sameProgressionPlan(previous, current, catalog) {
  return !!(previous?.progression && current?.progression && same(planIdentity(previous, true, catalog), planIdentity(current, true, catalog)));
}

function evidence(session, item, policy, options) {
  const { rule, equipment } = item.progression;
  const sets = official(item);
  const plannedLoad = sets.map(set => nativeLoad(set, equipment));
  const allPlanBlank = sets.every(set => set.weight == null);
  const expectedRows = sets.length * (item.exercise.unilateral ? 2 : 1);
  const rows = session.rows.filter(row => isMainRow(row) && row.itemId === item.id && !row.added && !(row.plannedWarmup ?? row.warmup));
  // Imported rows can appear in either order. Report each set in planned order and its left side first.
  const setOrder = new Map(sets.map((set, index) => [set.id, index]));
  rows.sort((a, b) => setOrder.get(a.setId) - setOrder.get(b.setId) || Number(a.side === 'right') - Number(b.side === 'right'));
  const done = rows.filter(row => !row.warmup && confirmedResult(row));
  const rpes = done.map(row => row.actual.rpe).filter(isRpe);
  const legacyAssistance = equipment.kind === 'added' && (sets.some(set => set.weight < 0) ||
    (allPlanBlank && done.some(row => row.actual.weight < 0)) ||
    (options.pull && sets.every(set => set.weight == null || set.weight <= 0)));
  // A signed assistance record needs an explicit zero. Legacy added-weight exercises
  // that use a blank for bodyweight keep their existing interpretation.
  const actualLoad = row => policy && legacyAssistance && row.actual.weight == null ? null : nativeLoad(row.actual, equipment);
  const actualLoads = done.map(actualLoad);
  const actualBase = done.length === expectedRows ? uniform(actualLoads) : null;
  const explicitZero = actualBase === 0 && done.every(row => row.actual.weight === 0);
  const zeroAssistance = policy?.load && explicitZero && (equipment.kind === 'assisted' || legacyAssistance);
  const planBase = allPlanBlank ? null : uniform(plannedLoad);
  const baseWeight = planBase ?? (allPlanBlank || zeroAssistance ? actualBase : null);
  const result = {
    baseWeight, baseSource: baseWeight == null ? null : (planBase != null ? 'plan' : 'actual'), unit: equipment.unit,
    maxRpe: rpes.length ? Math.max(...rpes) : null, rpeCount: rpes.length, expectedRows,
    successes: 0, failures: 0, action: 'insufficient', choices: [], reason: '',
  };
  const attemptLoads = rows.filter(row => !row.warmup && row.confirmed && row.actual.weight != null).map(row => nativeLoad(row.actual, equipment));
  const comparable = rows.every(row => row.exercise.weightBasis === equipment.kind && snapshotWeightUnit(row.exercise) === equipment.unit &&
    matchesEquipment(row.target, equipment) && matchesEquipment(row.actual, equipment));
  const rackSignature = rows.map(row => Object.hasOwn(row.actual, 'rackPosition')
    ? row.actual.rackPosition : row.target.rackPosition ?? session.rackPositions?.[item.id] ?? null);
  const hole = uniform(rackSignature);
  const measuredRack = policy?.rack && hole != null && rows.every(row => row.target.rackPosition == null || row.target.rackPosition === hole);
  const sameRack = measuredRack || rows.every((row, i) => row.target.rackPosition == null
    ? !Object.hasOwn(row.actual, 'rackPosition') || row.actual.rackPosition == null
    : rackSignature[i] === row.target.rackPosition);
  let incomplete = rows.some(row => !confirmedResult(row) || row.warmup);
  let unknown = !expectedRows || rows.length !== expectedRows || item.exercise.mode !== 'reps';
  for (const row of done) {
    const minimum = rule.role === 'accessory' ? rule.minReps : row.target.value;
    if (minimum == null) unknown = true;
    else if (row.actual.value < minimum) incomplete = true;
    if (row.target.weight != null && equipment.kind !== 'bodyweight') {
      const target = nativeLoad(row.target, equipment);
      const actual = actualLoad(row);
      if (actual != null && target != null && row.exercise.weightBasis === equipment.kind) {
        if (equipment.kind === 'assisted' ? actual > target : actual < target) incomplete = true;
      } else {
        // 輸入單位不同時只使用可證實的公斤差異，不從四捨五入的 kg 重建精確的 lb。
        unknown = true;
        if (row.exercise.weightBasis === equipment.kind && row.actual.weight != null &&
            (!row.target.inputWeightBasis || row.target.inputWeightBasis === equipment.kind) &&
            (equipment.kind === 'assisted' ? row.actual.weight > row.target.weight : row.actual.weight < row.target.weight)) incomplete = true;
      }
    }
  }
  if (done.length !== expectedRows || !comparable || !sameRack) unknown = true;
  const consistentLoads = equipment.kind === 'bodyweight' || (baseWeight != null && actualBase != null);
  const complete = !incomplete && !unknown && consistentLoads;
  const reps = sets.map(set => done.filter(row => row.setId === set.id).map(row => row.actual.value));
  const atTop = reps.length > 0 && reps.every(group => group.length && group.every(v => v >= rule.maxReps));
  const allRpe = rpes.length === expectedRows && expectedRows > 0;
  const threshold = rule.role === 'main' ? rule.repeatRpe : rule.topRpe;
  const qualifies = complete && allRpe && result.maxRpe <= threshold && (rule.role === 'main' || atTop) && (!policy?.rack || hole != null);
  const performedLoad = planBase != null && actualBase != null && done.every(row => row.target.value != null && row.actual.value >= row.target.value) &&
    (equipment.kind === 'assisted' ? actualBase < planBase : actualBase > planBase) ? actualBase : null;
  // For a change of difficulty, each formal row must confirm the same condition.
  // A personal bodyweight reference does not count as an external load.
  let regressionLoad = null;
  if (rule.role === 'accessory' && (policy?.rack || options.pull || options.configurableAssistance) && incomplete && !unknown &&
      (!policy?.rack || hole != null)) {
    if (equipment.kind === 'bodyweight') regressionLoad = 0;
    else if (['weighted','added'].includes(equipment.kind) && (actualBase > 0 || explicitZero) &&
        done.every(row => row.target.weight == null || nativeLoad(row.target, equipment) === actualBase)) regressionLoad = actualBase;
  }
  return { result, sets, rule, equipment, reps, complete, incomplete, qualifies, atTop, allRpe, comparable, sameRack, rackSignature, performedLoad, actualBase, explicitZero, hole, policy, legacyAssistance, zeroAssistance, options, regressionLoad,
    actualSignature: uniform(attemptLoads) ?? (attemptLoads.length ? 'mixed' : null), consistentLoads };
}

const roundLoad = value => Number(value.toPrecision(13));
const near = (a, b) => Math.abs(a - b) <= Number.EPSILON * 16 * Math.max(1, Math.abs(a), Math.abs(b));
const increasePercent = (base, load) => roundLoad((load - base) / base * 100);

function stockTotal(equipment) {
  return roundLoad(equipment.bar + equipment.plates.reduce((sum, plate) => sum + 2 * plate.weight * plate.pairs, 0));
}

function barFloor(target, equipment) {
  return calculatePlates(target, equipment.bar, equipment.plates).total;
}

// 用剩餘可配的槓片計算下一個上界，保留每一種槓片的對數限制。
function barCeiling(target, equipment, strict = false) {
  const maximum = stockTotal(equipment);
  if (!Number.isFinite(maximum) || target > maximum) return null;
  let limit = roundLoad(maximum - target + equipment.bar);
  if (strict) limit -= Number.EPSILON * Math.max(limit, 1) * 2;
  const complement = barFloor(limit, equipment);
  return complement == null ? null : roundLoad(maximum + equipment.bar - complement);
}

function nextLoad(base, rule, e) {
  if (e.kind === 'bodyweight' || (['added', 'assisted'].includes(e.kind) && base === 0)) return null;
  if (e.kind === 'assisted') return Math.max(0, roundLoad(base - e.step));
  if (e.kind === 'added' && base < 0) return Math.min(0, roundLoad(base + rule.step));
  const target = roundLoad(base + rule.increment);
  if (!Number.isFinite(target)) return null;
  if (e.kind === 'dumbbell') return e.weights.find(v => near(v, target)) ?? e.weights.find(v => v > base) ?? null;
  if (e.kind === 'barbell') {
    const { total: lower, exact } = calculatePlates(target, e.bar, e.plates);
    if (exact) return target;
    if (rule.maxSteps == null) { // Archived v1 rules used the next heavier load.
      const next = barCeiling(base, e, true);
      return next > base ? next : null;
    }
    const upper = barCeiling(target, e);
    if (lower == null || lower <= base) return upper;
    if (upper == null || (base > 0 && increasePercent(base, upper) > rule.maxIncreasePct)) return lower;
    // Choose the load nearest the intended increase. Prefer the lighter load on a tie.
    return roundLoad(target - lower) <= roundLoad(upper - target) ? lower : upper;
  }
  const step = e.step ?? rule.step;
  const ticks = rule.increment / step;
  return near(ticks, Math.round(ticks)) && Math.round(ticks) > 0 ? target : roundLoad(base + step);
}

function nextEquipmentStep(base, rule, equipment) {
  if (equipment.kind === 'barbell') return barCeiling(base, equipment, true);
  if (equipment.kind === 'dumbbell') return equipment.weights.find(weight => weight > base);
  return roundLoad(base + (equipment.step ?? rule.step));
}

function deloadWeights(base, rule, e) {
  if (e.kind === 'bodyweight' || base == null) return [];
  if (e.kind === 'assisted') return [roundLoad(base + e.step)];
  if (e.kind === 'added' && base < 0) return [roundLoad(base - rule.step)];
  if (base <= 0) return [];
  const low = roundLoad(base * (1 - rule.deloadMax / 100));
  const high = roundLoad(base * (1 - rule.deloadMin / 100));
  if (e.kind === 'dumbbell') return e.weights.filter(weight => weight >= low && weight <= high && weight < base);
  if (e.kind === 'barbell') {
    const weights = [];
    let next = barFloor(high, e);
    while (next !== null && next >= low && next < base && weights.length < 40) {
      weights.push(next);
      const below = barFloor(next - Number.EPSILON * Math.max(next, 1) * 16, e);
      if (below == null || below >= next) break;
      next = below;
    }
    if (weights.length === 40) {
      const lowest = barCeiling(low, e);
      if (lowest != null && lowest < weights.at(-1)) weights.push(lowest);
    }
    return weights.reverse();
  }
  const step = e.step ?? rule.step;
  const first = Math.max(1, Math.ceil(roundLoad((base - high) / step)));
  const last = Math.floor(roundLoad((base - low) / step));
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first > last) return [];
  const weights = [];
  for (let i = first; i <= last && weights.length < 40; i++) weights.push(roundLoad(base - i * step));
  if (last - first >= 40) weights.push(roundLoad(base - last * step));
  return weights.reverse().filter(weight => weight >= low && weight <= high && weight < base);
}

function setLoad(set, load, equipment) {
  const { unit, kind } = equipment;
  const fields = dumbbellWeightFields(load, unit);
  const next = { ...set, weight: fields.weight };
  if (unit === 'lb') next.weightLb = fields.weightLb;
  else delete next.weightLb;
  if (unit === 'lb' && ['machine','assisted','weighted'].includes(kind)) {
    next.weightUnit = unit;
    next.inputWeightBasis = kind;
  } else {
    delete next.weightUnit;
    delete next.inputWeightBasis;
  }
  return next;
}

function loadChoice(item, load, resetReps, equipment, translate) {
  const sets = item.sets.map(set => {
    if (set.warmup) return { ...set };
    const next = setLoad(set, load, equipment);
    if (resetReps != null) next.value = resetReps;
    return next;
  });
  const weight = `${load} ${equipment.unit}`;
  const label = resetReps == null ? weight : translate('{weight}，每組 {reps} 下', { weight, reps: resetReps });
  return { label, sets, load };
}

function sameWeightRepChoices(session, item, data, translate, currentItem) {
  const { equipment, rule, reps, result, sets } = data;
  if (item.progression.version !== 2 || rule.role !== 'main' || equipment.kind !== 'barbell' ||
      item.exercise.unilateral || !(result.baseWeight > 0) ||
      [item, currentItem].some(card => card && (card.group || card.sets.some(set => set.dropCount > 0)))) return [];
  if (session.rows.some(row => row.itemId === item.id && !row.warmup && (row.added || !isMainRow(row)) && confirmedResult(row))) return [];

  const completed = reps.map(group => group[0]);
  if (!completed.every(positiveInteger)) return [];
  const peak = Math.max(...completed);
  if (peak - Math.min(...completed) > 1) return [];
  const total = completed.reduce((sum, value) => sum + value, 0);
  const perSet = peak + 1;
  const count = Math.ceil(total / perSet);
  if (count < 2 || count >= sets.length) return [];

  function option(values, label) {
    const targets = new Map(sets.slice(0, count).map((set, index) => [set.id, values[index]]));
    const next = item.sets.filter(set => set.warmup || targets.has(set.id)).map(set => set.warmup ? { ...set }
      : { ...setLoad(set, result.baseWeight, equipment), value: targets.get(set.id) });
    return { repScheme: true, sets: next, label: translate(label, { weight: `${result.baseWeight} ${equipment.unit}`,
      reps: values.join('／'), count, perSet, total: values.reduce((sum, value) => sum + value, 0) }) };
  }
  const even = Math.floor(total / count);
  const balanced = Array.from({ length: count }, (_, i) => even + Number(i < total % count));
  const choices = [option(balanced, '同重 {weight}，各組 {reps} 下（共 {total} 下，與本次實做等量）')];
  if (perSet * count === total + 1) {
    choices.push(option(Array(count).fill(perSet), '同重 {weight}，{count} 組 × {perSet} 下（共 {total} 下，多 1 下）'));
  }
  return choices;
}

function preferFiveKg(choices, item, data, translate) {
  const { equipment, rule, result } = data;
  const target = roundLoad(result.baseWeight + 5);
  const percent = increasePercent(result.baseWeight, target);
  if (percent > rule.preferredIncreasePct || choices[0]?.load >= target) return;
  const index = choices.findIndex(choice => choice.load === target);
  if (index >= 0) {
    choices.unshift(...choices.splice(index, 1));
  } else if (calculatePlates(target, equipment.bar, equipment.plates).exact) {
    const choice = loadChoice(item, target, null, equipment, translate);
    choice.percent = Number(percent.toFixed(2));
    choice.label = translate('{target}（+{percent}%）', { target: choice.label, percent: choice.percent });
    choices.unshift({ ...choice, lowerBodyIncrease: true });
  }
}

// Percentages use the total change from the session's baseline, in its native unit.
function increaseChoices(item, data, translate) {
  const { rule, equipment, result } = data;
  const base = result.baseWeight;
  const reset = rule.role === 'accessory' ? rule.minReps : null;
  const percentageApplies = item.progression.version === 2 && base > 0 && equipment.kind !== 'assisted';
  const multi = percentageApplies && result.maxRpe <= rule.multiStepRpe && rule.maxSteps > 1;
  const count = multi ? rule.maxSteps : 1;
  const choices = [];
  let previous = base, preferred = 0;
  for (let step = 1; step <= count; step++) {
    let load = multi ? nextEquipmentStep(previous, rule, equipment) : nextLoad(base, rule, equipment);
    if (!multi && percentageApplies && load > base && increasePercent(base, load) > rule.maxIncreasePct) {
      // An ordinary configured increase may skip available weights. Try the actual
      // next step before presenting an oversized single step for manual selection.
      const nearest = nextEquipmentStep(base, rule, equipment);
      if (nearest > base && nearest < load) load = nearest;
    }
    if (!Number.isFinite(load) || load === previous || (multi && load < previous)) break;
    const percent = percentageApplies ? increasePercent(base, load) : null;
    const large = percent != null && percent > rule.maxIncreasePct;
    if (step > 1 && large) break;
    const choice = loadChoice(item, load, reset, equipment, translate);
    if (percent != null) {
      choice.percent = percent > 0 && percent < 0.01 ? '<0.01' : Number(percent.toFixed(2));
      choice.label = multi
        ? translate('{target}（{steps} 階，+{percent}%）', { target: choice.label, steps: step, percent: choice.percent })
        : translate('{target}（+{percent}%）', { target: choice.label, percent: choice.percent });
      if (multi) choice.steps = step;
      if (large) choice.manual = true;
      if (percent <= rule.preferredIncreasePct) preferred = choices.length;
    }
    choices.push(choice);
    previous = load;
    if (large) break;
  }
  if (preferred > 0) choices.unshift(...choices.splice(preferred, 1));
  return choices;
}

function bodyweightDeloadChoices(item, data, translate) {
  const { policy, hole, regressionLoad, equipment } = data;
  const choices = [];
  if (policy?.rack && regressionLoad === 0) {
    const holes = policy.holes ?? [];
    const index = holes.indexOf(hole);
    if (index !== 0) choices.push({ kind: 'raiseRack', hole, nextHole: index < 0 ? null : holes[index - 1], base: 0,
      label: translate('升高一個可用孔位') });
  }
  if (regressionLoad > 0 && data.options.pull) {
    choices.push({ ...loadChoice(item, 0, null, equipment, translate), kind: 'unload', base: regressionLoad,
      label: translate('卸重至外加 0 {unit}', { unit: equipment.unit }) });
  }
  if (regressionLoad === 0 && (policy?.availableAssistance || (data.options.pull && !policy?.rack))) {
    const machine = policy?.availableAssistance?.unit ? policy.availableAssistance : data.machine;
    const recordedUnit = equipment.kind === 'bodyweight' ? data.externalUnit : equipment.unit;
    choices.unshift({ kind: 'machineAssistance', base: 0, unit: machine?.unit ?? recordedUnit,
      step: machine?.step ?? null, label: translate('轉為機台輔助') });
  }
  return choices;
}

function decide(session, ended, item, data, translate, catalog, currentItem) {
  const { rule, equipment, sets, reps, incomplete, complete, allRpe, atTop, comparable, sameRack } = data;
  const r = data.result;
  const finish = (action, reason, params) => {
    r.action = action;
    r.reason = translate(reason, params);
    return r;
  };
  if (!ended) return finish('ongoing', '本場仍在進行');
  if (!hasProgressionRecord(session)) return finish('insufficient', '本場沒有已保存的有效確認');
  if (!sets.length) return finish('insufficient', '尚未設定正式組數');
  if (item.exercise.mode !== 'reps') return finish('insufficient', '此記錄方式未設定次數進階規則');
  const unresolved = unresolvedSpecialEquipment(item.exercise, catalog);
  const canAdjustLoad = !unresolved && !unknownBarWeight(item.exercise, catalog) && !missingMachineStep(item, catalog);
  if (incomplete) {
    if (r.failures < rule.failCount) return finish('incomplete', '正式組未完成，本次不加重');
    if (comparable && sameRack && canAdjustLoad) {
      r.choices = deloadWeights(r.baseWeight, rule, equipment).map(load => loadChoice(item, load, null, equipment, translate));
    }
    if (!unresolved && data.regressionCount >= rule.failCount) {
      r.choices.unshift(...bodyweightDeloadChoices(item, data, translate));
    }
    if (sets.length > 1) {
      r.choices.push({
        label: translate('減為 {count} 個正式組', { count: sets.length - 1 }),
        sets: item.sets.filter(set => set.id !== sets.at(-1).id).map(set => ({ ...set })),
      });
    }
    finish('deload', r.choices.length ? '連續 {count} 次未完成，符合降重或減組條件' : '符合降重條件，目前沒有可用的較輕處方', { count: r.failures });
    if (data.policy?.rack && (equipment.kind === 'bodyweight' || data.explicitZero)) {
      if (data.hole == null || !sameRack) r.reason += ' ' + translate('請補記全數正式組的同一孔位，再比較難度。');
      else if (data.policy.holes?.[0] === data.hole) r.reason += ' ' + translate('目前已在最高可用孔位。');
      else if (r.choices.some(choice => choice.kind === 'raiseRack' && choice.nextHole == null))
        r.reason += ' ' + translate('要升高槓位，請在預覽填寫下一個較高的可用孔位。');
    }
    return r;
  }
  if (!sameRack && data.policy?.rack && data.hole == null)
    return finish('insufficient', '請補記全數正式組的同一孔位，再比較難度。');
  if (!comparable || !sameRack) return finish('insufficient', '器材、單位或槓位改變，缺少可比較的基準');
  if (!complete) return finish('insufficient', '正式組目標、實績或一致的負荷基準不足');
  const threshold = rule.role === 'main' ? rule.holdRpe : rule.topRpe;
  if (r.maxRpe != null && r.maxRpe > threshold) return finish('hold', '已記錄的最高 RPE {rpe} 超過門檻 {threshold}，維持處方', { rpe: r.maxRpe, threshold });
  if (!allRpe) return finish('insufficient', '正式組 RPE 不完整（{count}／{total}）', { count: r.rpeCount, total: r.expectedRows });
  const policy = rule.role === 'accessory' && (data.policy?.rack || data.policy?.load) ? data.policy : null;
  const { options, legacyAssistance, zeroAssistance } = data;
  if (zeroAssistance && !atTop && options.earlyNotice) {
    r.bodyweightNotice = translate('已能徒手，可改用負重紀錄，目前外加 0 {unit}。', { unit: equipment.unit });
    if (r.baseWeight !== 0) { r.baseWeight = 0; r.baseSource = 'actual'; }
  }
  if (item.progression.version === 2 && data.performedLoad != null && !zeroAssistance && canAdjustLoad) {
    r.choices = [loadChoice(item, data.performedLoad, null, equipment, translate)];
    return finish('matchActual', '所有正式組以相同實做負荷達標，可先將課表更新至本次實績。');
  }
  if (rule.role === 'accessory' && !atTop) {
    const targets = reps.map(group => group.map(value => Math.min(value + 1, rule.maxReps)));
    if (targets.some(group => uniform(group) == null)) {
      return finish('reps', '左右側下次目標不同，各組（左／右）為 {targets} 下', { targets: targets.map(group => group.join('／')).join('、') });
    }
    const byId = new Map(sets.map((set, i) => [set.id, targets[i][0]]));
    const saveActualBase = canAdjustLoad && r.baseSource === 'actual' && (zeroAssistance || !(equipment.kind === 'added' && r.baseWeight === 0));
    const next = item.sets.map(set => {
      if (set.warmup) return { ...set };
      const target = saveActualBase ? setLoad(set, r.baseWeight, equipment) : { ...set };
      return { ...target, value: byId.get(set.id) };
    });
    if (saveActualBase || sets.some(set => set.value !== byId.get(set.id))) {
      r.choices = [{ label: translate('維持重量，各組 {reps} 下', { reps: targets.map(group => group[0]).join('／') }), sets: next }];
    }
    return finish('reps', '尚有正式組未達次數上限，各組依實際次數加一下');
  }
  if (rule.role === 'main' && r.maxRpe > rule.repeatRpe) {
    return finish('hold', '最高 RPE {rpe} 落在維持重量區間', { rpe: r.maxRpe });
  }
  const immediate = rule.role === 'main' && r.maxRpe <= rule.easyRpe;
  if (policy?.rack && data.hole == null)
    return finish('insufficient', '請補記全數正式組的同一孔位，再比較難度。');
  if (!immediate && r.successes < rule.successCount) {
    return finish('hold', '連續達標 {count}／{total} 次，維持處方', { count: r.successes, total: rule.successCount });
  }
  const unloaded = equipment.kind === 'bodyweight' || zeroAssistance ||
    (['added','weighted'].includes(equipment.kind) && data.explicitZero);
  if (!unresolved && policy && (unloaded || (policy.rack && data.actualBase > 0 && ['weighted','added'].includes(equipment.kind)))) {
    r.choices = bodyweightChoices(item, policy, policy.rack ? data.hole : null, unloaded ? 0 : data.actualBase, translate);
    if (!unloaded) {
      r.choices = r.choices.filter(c => c.kind === 'lowerRack');
      for (const choice of increaseChoices(item, data, translate)) r.choices.push({ ...choice, kind: 'rackLoadStep', hole: data.hole,
        label: translate('同孔加重至 {target}', { target: choice.label }) });
    }
    if (r.choices.length) {
      r.action = 'bodyweight';
      const params = { sets: sets.length, reps: rule.maxReps, rpe: r.maxRpe, count: r.successes, hole: data.hole };
      r.reason = translate(policy.rack ? '第 {hole} 孔，{sets} × {reps} 下，最高 RPE {rpe}，連續達標 {count} 次。'
        : '{sets} × {reps} 下，最高 RPE {rpe}，連續達標 {count} 次。', params);
      if (zeroAssistance) r.reason += ' ' + translate('目前外加 0 {unit}。', { unit: equipment.unit });
      if (r.choices.some(choice => choice.kind === 'lowerRack' && choice.nextHole == null))
        r.reason += ' ' + translate('要降低槓位，請在預覽填寫下一個較低的可用孔位。');
      return r;
    }
  }
  if (equipment.kind === 'bodyweight' || (['added', 'assisted'].includes(equipment.kind) && r.baseWeight === 0)) {
    return finish('hold', '已達徒手界線，此處方沒有下一個負重級距');
  }
  if (unresolved) return finish('insufficient', '器材來源尚未確認，請手填重量。');
  if (unknownBarWeight(item.exercise, catalog)) return finish('insufficient', '這支槓的自重尚未設定，請手填總重。');
  if (missingMachineStep(item, catalog)) return finish('insufficient', item.exercise.loadEquipment || needsCardEquipment(item.exercise, catalog) ? '請填寫這張卡的實際器材級距，才能建議升降重。' : '磅制器材級距未設定，請先填寫級距');
  const weights = increaseChoices(item, data, translate);
  const lowerBody = r.baseWeight > 0 && lowerBodyLoadPolicy(item, catalog);
  if (lowerBody === 'prefer5kg') preferFiveKg(weights, item, data, translate);
  const repChoices = sameWeightRepChoices(session, item, data, translate, currentItem);
  if (lowerBody && weights.length && weights.every(choice => roundLoad(choice.load - r.baseWeight) < rule.increment)) {
    for (const choice of weights) Object.assign(choice, { manual: true, smallIncrement: true });
    r.choices = [...repChoices, ...weights];
    return finish(repChoices.length ? 'reps' : 'increase',
      '最高 RPE {rpe}。目前可選的加重幅度低於設定的 {increment} kg，可維持 {base} kg，或自行選取較小增量。',
      { rpe: r.maxRpe, increment: rule.increment, base: r.baseWeight });
  }
  r.choices = [...weights, ...repChoices];
  if (!weights.length) {
    if (repChoices.length) return finish('reps', '槓架沒有更重的可用重量，可維持重量並調整每組次數。');
    return finish('hold', '已達加重條件，但此器材沒有可用的下一級');
  }
  const first = weights[0], load = first.load;
  if (policy && load === 0 && (equipment.kind === 'assisted' || legacyAssistance)) {
    r.unassistedNext = true;
    return finish('increase', '已達最後一格輔助，下次可試徒手，每組 {reps} 下。', { reps: rule.minReps });
  }
  if (first.manual) return finish('increase', '下一個重量增加 {percent}%，超過可選增幅 {limit}%。可保留原重，或自行選擇試重。', { percent: first.percent, limit: rule.maxIncreasePct });
  if (first.lowerBodyIncrease) return finish('increase', '正式組全部達標，最高 RPE {rpe}。槓鈴主項可加 5 kg 至 {weight} kg（+{percent}%）。',
    { rpe: r.maxRpe, weight: load, percent: first.percent });
  if (weights.length > 1) return finish('increase', '最高 RPE {rpe}，可依器材選擇加重階數。優先建議 {weight}。', { rpe: r.maxRpe, weight: `${load} ${equipment.unit}` });
  const delta = roundLoad(load - r.baseWeight);
  if (equipment.kind !== 'assisted' && r.baseWeight >= 0 && !near(delta, rule.increment)) {
    if (equipment.kind === 'barbell' && item.progression.version === 2 && first.steps == null) {
      const target = roundLoad(r.baseWeight + rule.increment);
      const capped = r.baseWeight > 0 && increasePercent(r.baseWeight, target) > rule.maxIncreasePct;
      const reason = capped
        ? '最高 RPE {rpe}。設定加重 {increment} 至 {target}，超過 {limit}% 增幅上限。建議 {weight}（+{delta}）。'
        : '最高 RPE {rpe}。設定加重 {increment}，這個槓架配不出目標 {target}。建議 {weight}（+{delta}）。';
      const weightText = value => `${value} ${equipment.unit}`;
      return finish('increase', reason, { rpe: r.maxRpe, increment: weightText(rule.increment), target: weightText(target),
        limit: rule.maxIncreasePct, weight: weightText(load), delta: weightText(delta) });
    }
    return finish('increase', '正式組全部達標，最高 RPE {rpe}。依器材可用重量，實際增加 {delta} {unit}', { rpe: r.maxRpe, delta, unit: equipment.unit });
  }
  return finish('increase', '正式組全部達標，最高 RPE {rpe}，符合進階條件', { rpe: r.maxRpe });
}

// 同一日使用原始陣列的首次計次順序。以場次為截止點，不讓當日稍晚場次進入較早的週報判定。
export function evaluateProgression(sessions, session, itemId, translate = sourceText, asOf, previewPolicy, catalog, currentItem) {
  const current = session.plannedItems?.find(item => item.id === itemId);
  if (!current?.progression || session.lightDay) return {
    action: session.lightDay ? 'light' : 'disabled', reason: translate(session.lightDay ? '本場為輕量日，不計入升降重。' : '當時未記錄升降重規則'), successes: 0, failures: 0, maxRpe: null,
    rpeCount: 0, expectedRows: 0, baseWeight: null, baseSource: null, unit: null, choices: [],
  };
  const boundary = sessions.findIndex(other => other.id === session.id);
  const options = bodyweightOptions(current.exercise, {}, catalog);
  const chronological = sessions.filter((other, i) => other.id !== session.id && !other.progressionPaused && !other.lightDay && hasProgressionRecord(other) &&
    (other.date < session.date || (other.date === session.date && (boundary < 0 || i < boundary))))
    .sort((a, b) => a.date.localeCompare(b.date));
  let priorIdentity = null, priorActual = null, successes = 0, failures = 0;
  let priorRegressionLoad = null, regressionCount = 0;
  const tracksMachine = options.pull || options.configurableAssistance;
  const original = tracksMachine && (catalog?.exercises ?? catalog)?.find(move => move.id === current.exercise.id && move.weightBasis === 'assisted');
  let machine = original && (original.machineUnit || original.machineStep != null)
    ? { unit: snapshotWeightUnit(original), step: original.machineStep } : null;
  let externalUnit = null;
  for (const entry of [...chronological, session]) {
    if (entry.day !== session.day) continue;
    const item = entry.plannedItems?.find(p => p.id === itemId);
    if (!item?.progression || item.exercise.id !== current.exercise.id) {
      priorIdentity = null; priorActual = null; successes = 0; failures = 0;
      continue;
    }
    const data = evidence(entry, item, previewPolicy === undefined ? item.bodyweightPolicy : previewPolicy, options);
    const identity = [planIdentity(item, false, catalog), data.rackSignature];
    if (!same(identity, priorIdentity)) { successes = 0; failures = 0; priorActual = null; regressionCount = 0; }
    if (priorActual != null && data.actualSignature != null && priorActual !== data.actualSignature) {
      successes = 0;
      if (data.result.baseSource !== 'plan') failures = 0;
    }
    const r = data.result;
    // chronological 中的同課表日場次均早於本場；只有本場需要找截止日前的下一場。
    const ended = entry !== session || isProgressionSessionEnded(sessions, session, asOf);
    const final = ended && hasProgressionRecord(entry);
    if (tracksMachine && item.progression.equipment.kind === 'assisted') {
      machine = { unit: item.progression.equipment.unit,
        step: item.progression.overridden.includes('step') ? item.progression.rule.step : item.exercise.machineStep };
    }
    if (options.configurableAssistance && data.comparable && ['weighted','added'].includes(data.equipment.kind) &&
        (data.actualBase > 0 || data.explicitZero)) externalUnit = data.equipment.unit;
    regressionCount = final && data.regressionLoad != null
      ? (data.regressionLoad === priorRegressionLoad ? regressionCount + 1 : 1) : 0;
    priorRegressionLoad = data.regressionLoad;
    data.regressionCount = regressionCount;
    data.machine = machine;
    data.externalUnit = externalUnit;
    r.successes = final && data.qualifies ? successes + 1 : 0;
    r.failures = final && data.incomplete && item.exercise.mode === 'reps' ? failures + 1 : 0;
    if (entry === session) return decide(entry, ended, item, data, translate, catalog, currentItem);
    successes = r.successes;
    failures = r.failures;
    priorIdentity = identity;
    priorActual = data.actualSignature;
  }
}
