import { validStockList, calculatePlates, dumbbellDisplayWeight, dumbbellWeights, kettlebellWeights, dumbbellWeightFields, equipmentZone, plateInventory, snapshotWeightUnit } from './plates.mjs';
import { sourceText, t } from './i18n.mjs';
import { hasConfirmedResult, isMainRow, isReplaced } from './training-groups.mjs';
import { usesKettlebell, libraryEquipmentId, needsCardEquipment, planEquipmentChoices, unknownBarWeight, unresolvedSpecialEquipment } from './plan-equipment.mjs';
import { bodyweightChoices, bodyweightOptions } from './bodyweight.mjs';

// The preview lists each selectable equipment step, as it does for deload weights.
export const MAX_PROGRESSION_STEPS = 40;
export const stepFields = ['multiStepRpe', 'maxSteps', 'preferredIncreasePct', 'maxIncreasePct'];
const defaultIncrement = 2.5;
// P396：實做比課表重時，最高 RPE 在這之內就從實做重量再加一階。
const raisedRpe = 8.5;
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
// P516–P518：走路與計秒的輔助動作先加步數或秒數，到上限才加重。沒有自訂區間時，下限是課表數字，
// 上限是 1.5 倍；徒手計秒到 120 秒。第一次套用建議時把區間存進卡片，課表數字之後變多也不會跟著移動。
export const MEASURE_STEP = 5;
const measureUnits = { steps: '步', distance: '公尺', seconds: '秒', time: '秒' };
const bodyweightSeconds = 120;
const cardio = new Set(['library-calves-14', 'library-calves-15']);
const measuredLimit = min => Math.max(min + MEASURE_STEP, Math.round(min * 1.5 / MEASURE_STEP) * MEASURE_STEP);

export function measuredRange(exercise, sets, config, catalog) {
  const { mode, weightBasis } = exercise, unit = measureUnits[mode];
  if (!unit || config?.role !== 'accessory') return null;
  const timed = unit === '秒', body = weightBasis === 'bodyweight';
  if (!['bodyweight', 'barbell', 'dumbbell', 'machine', 'weighted'].includes(weightBasis) || (mode === 'time' && !body)) return null;
  const key = libraryEquipmentId(exercise, catalog);
  if (cardio.has(key)) return null;
  const values = sets.filter(set => !set.warmup).map(set => set.value);
  if (!values.length || !values.every(value => value >= 1)) return null;
  const own = config.overrides ?? {};
  if (own.minReps != null || own.maxReps != null) return { unit, own: true };
  const min = Math.floor(Math.min(...values));
  // 自訂的長時間計時多半是心肺，不套用。
  if (timed && body && !key && min > bodyweightSeconds) return null;
  return { unit, minReps: min, maxReps: timed && body ? Math.max(min, bodyweightSeconds) : measuredLimit(min) };
}

function withMeasure(item, catalog) {
  const { progression } = item ?? {};
  if (progression?.version !== 2) return item;
  const { rule, overridden } = progression;
  const range = measuredRange(item.exercise, item.sets, { role: rule.role,
    overrides: Object.fromEntries(overridden.map(key => [key, rule[key]])) }, catalog);
  if (!range) return item;
  const { unit, minReps = rule.minReps, maxReps = rule.maxReps } = range;
  return { ...item, measure: unit, progression: { ...progression, rule: { ...rule, minReps, maxReps } } };
}

const measuredTexts = {
  '{weight}，每組 {reps} 下': '{weight}，每組 {amount}',
  '維持重量，各組 {reps} 下': '維持重量，各組 {amount}',
  '改用 {weight} 後最高 RPE 仍有 {rpe}，退回原本重量，各組 {reps} 下。': '改用 {weight} 後最高 RPE 仍有 {rpe}，退回原本重量，各組 {amount}。',
  '有 {count} 組做到 {weight}，但最高 RPE {rpe}，先用新重量，各組 {reps} 下。': '有 {count} 組做到 {weight}，但最高 RPE {rpe}，先用新重量，各組 {amount}。',
  '尚有正式組未達次數上限，各組做到 {reps} 下': '尚有正式組未達上限，各組做到 {amount}',
  '尚有正式組未達次數上限，各組依實際次數加一下': '尚有正式組未達上限，各組依實際成績往上加',
  '尚有一側未達上限，各組取較弱側實做加一下，最多 {limit} 下。': '尚有一側未達上限，各組依較弱側往上加，最多 {amount}。',
  '實做比課表重且達標，用實做重量再加次數。': '實做比課表重且達標，用實做重量再往上加。',
  '下一格 {weight} {unit}（+{percent}%）超過全域上限 {limit}%，全組達標，預選此格並回到每組 {reps} 下。': '下一格 {weight} {unit}（+{percent}%）超過全域上限 {limit}%，全組達標，預選此格並回到每組 {amount}。',
};
const measuredTranslate = (translate, unit) => (key, params = {}) => {
  const text = measuredTexts[key];
  return text ? translate(text, { ...params, amount: `${params.reps ?? params.limit} ${translate(unit)}` }) : translate(key, params);
};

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
  if (usesKettlebell(item.exercise) && item.progression?.equipment.weights?.length) return false;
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
    const stock = usesKettlebell(exercise) && kettlebellWeights(profile, equipment.unit);
    if (stock?.length) equipment.weights = [...stock];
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
    if (!validStockList(e.weights)) invalid();
  } else if (e.kind === 'machine' || e.kind === 'assisted') {
    fields.push('step');
    if (!positive(e.step)) invalid();
    if (e.kind === 'machine' && Object.hasOwn(e, 'weights')) {
      fields.push('weights');
      if (!validStockList(e.weights) || !e.weights.length) invalid();
    }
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
import { isWalk, rowMode } from './card-measures.mjs';
import { sessionPlans } from './plans.mjs';
export const hasProgressionRecord = session => session.counted && session.rows.some(row => isMainRow(row) && hasConfirmedResult(row));

// P181 A：同課表日後續已計次即可證明前場結束；同日期依首次計次順序，不寫回場次。
// 有任何一組改做別的動作時，這張課表卡那一場不參與升降重判定。
export const hasSwap = (session, itemId) => session.rows.some(row => row.itemId === itemId && isReplaced(row));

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

function recordedEquipment(move, catalog) {
  return [move.id, move.mode, move.unilateral, move.weightBasis, snapshotWeightUnit(move),
    move.weightBasis === 'barbell' ? equipmentZone(move) : null, libraryEquipmentId(move, catalog),
    move.specialBarWeight ?? null, move.loadEquipment ?? null, move.machineStep ?? null];
}

function activatedSnapshot(session, source, current, catalog) {
  if (!source || source.exercise.id !== current.exercise.id) return null;
  const move = source.exercise, target = current.progression.equipment;
  if ([move, current.exercise].some(ex => unresolvedSpecialEquipment(ex, catalog) || unknownBarWeight(ex, catalog) || needsCardEquipment(ex, catalog))) return null;
  const equipment = recordedEquipment(current.exercise, catalog);
  if (!same(recordedEquipment(move, catalog), equipment)) return null;
  const recorded = source.progression?.equipment;
  if (recorded && (recorded.unit !== target.unit || recorded.zone !== target.zone ||
      (recorded.step != null && target.step != null && recorded.step !== target.step))) return null;
  const sets = official(source), currentSets = official(current);
  if (sets.length !== currentSets.length || !sets.every((set, index) => {
    const other = currentSets[index];
    return set.value === other.value && set.weight === other.weight && (set.rackPosition ?? null) === (other.rackPosition ?? null)
      && matchesEquipment(set, target) && matchesEquipment(other, target) && nativeLoad(set, target) === nativeLoad(other, target);
  })) return null;
  const rows = session.rows.filter(row => row.itemId === source.id && isMainRow(row) && !row.added && !(row.plannedWarmup ?? row.warmup));
  if (!rows.every(row => same(recordedEquipment(row.exercise, catalog), equipment) && matchesEquipment(row.target, target) && matchesEquipment(row.actual, target))) return null;
  return { ...source, progression: current.progression, progressionSince: current.progressionSince, bodyweightPolicy: current.bodyweightPolicy };
}

function evidence(session, item, policy, options) {
  const { rule, equipment } = item.progression;
  const sets = official(item);
  const plannedLoad = sets.map(set => nativeLoad(set, equipment));
  const allPlanBlank = sets.every(set => set.weight == null);
  const plannedRows = session.rows.filter(row => isMainRow(row) && row.itemId === item.id && !row.added && !(row.plannedWarmup ?? row.warmup));
  const walking = isWalk(item.exercise.mode);
  const rows = walking ? plannedRows.filter(row => rowMode(row) === item.exercise.mode && row.target.value != null) : plannedRows;
  const expectedRows = walking ? rows.length : sets.length * (item.exercise.unilateral ? 2 : 1);
  // Imported rows can appear in either order. Report each set in planned order and its left side first.
  const setOrder = new Map(sets.map((set, index) => [set.id, index]));
  rows.sort((a, b) => setOrder.get(a.setId) - setOrder.get(b.setId) || Number(a.side === 'right') - Number(b.side === 'right'));
  const done = rows.filter(row => !row.warmup && hasConfirmedResult(row));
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
  let incomplete = rows.some(row => !hasConfirmedResult(row) || row.warmup);
  let unknown = !expectedRows || rows.length !== expectedRows || (item.exercise.mode !== 'reps' && !item.measure) ||
    (item.measure && rows.length !== sets.length * (item.exercise.unilateral ? 2 : 1));
  for (const row of done) {
    // P340：課表次數比區間下限低時，做滿課表就算完成。舊版快照照當時的規則。
    const minimum = rule.role !== 'accessory' ? row.target.value
      : item.progression.version === 2 && row.target.value != null ? Math.min(rule.minReps, row.target.value) : rule.minReps;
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
  // 輔助動作只要每組都不輕於該組課表重量，各組重量不同也照樣評估。
  const evaluatesMixed = rule.role === 'accessory' && item.progression.version === 2 && !zeroAssistance && equipment.kind !== 'bodyweight' &&
    plannedLoad.every(load => load > 0) && sets.every(set => set.weight != null) && actualLoads.every(load => load > 0);
  const consistentLoads = equipment.kind === 'bodyweight' || (baseWeight != null && actualBase != null) || evaluatesMixed;
  const complete = !incomplete && !unknown && consistentLoads;
  const reps = sets.map(set => done.filter(row => row.setId === set.id).map(row => row.actual.value));
  const atTop = reps.length > 0 && reps.every(group => group.length && group.every(v => v >= rule.maxReps));
  const allRpe = rpes.length === expectedRows && expectedRows > 0;
  const threshold = rule.role === 'main' ? rule.repeatRpe : rule.topRpe;
  const otherwiseQualified = complete && (result.maxRpe == null || result.maxRpe <= threshold) &&
    (rule.role === 'main' || atTop) && (!policy?.rack || hole != null);
  const qualifies = allRpe && otherwiseQualified;
  const missingRpeOnly = item.progression.version === 2 && !allRpe && otherwiseQualified;
  const performedLoad = planBase != null && actualBase != null && done.every(row => row.target.value != null && row.actual.value >= row.target.value) &&
    (equipment.kind === 'assisted' ? actualBase < planBase : actualBase > planBase) ? actualBase : null;
  // P352：中途才加重也算。每組都達課表次數、RPE 都有填且不超過 8.5，至少 2 組用同一個更重的重量。
  // P393：課表各組重量不同時逐組比較，至少 2 組比該組課表重就採認每一組的實績。
  let raised = null;
  if (item.progression.version === 2 && plannedLoad.length && plannedLoad.every(load => load > 0) && done.length === expectedRows && comparable && !zeroAssistance &&
      result.rpeCount === expectedRows && result.maxRpe <= raisedRpe && !['bodyweight'].includes(equipment.kind) &&
      done.every(row => row.target.value != null && row.actual.value >= row.target.value)) {
    const lighterAssist = equipment.kind === 'assisted';
    const perSet = sets.map(set => uniform(done.filter(row => row.setId === set.id).map(actualLoad)));
    const better = (load, planned) => lighterAssist ? load < planned : load > planned;
    if (planBase == null) {
      const raisedSets = perSet.filter((load, i) => load > 0 && better(load, plannedLoad[i]));
      if (raisedSets.length >= 2 && perSet.every((load, i) => load > 0 && !better(plannedLoad[i], load))) {
        raised = { loads: perSet, count: raisedSets.length, setIds: sets.map(set => set.id) };
      }
    }
    const heavier = planBase == null ? [] : [...new Set(perSet)].filter(load => load != null && load > 0 && better(load, planBase) &&
      perSet.filter(other => other === load).length >= 2);
    if (heavier.length && done.every(row => actualLoad(row) != null && (lighterAssist ? actualLoad(row) <= planBase : actualLoad(row) >= planBase))) {
      const load = lighterAssist ? Math.min(...heavier) : Math.max(...heavier);
      raised = { load, setIds: sets.filter((set, i) => perSet[i] === load).map(set => set.id) };
    }
  }
  // P513：輔助動作至少 2 組用同一個更重的重量，且各組都在次數區間內，就採認新重量，不看課表次數。
  // RPE 超過上限也採認，但各組回到次數下限。課表沒填重量時，採認至少 2 組用過的最重重量。
  const strained = result.maxRpe > rule.topRpe;
  if (!raised && !(item.measure && unknown) && (performedLoad == null || strained) && rule.role === 'accessory' && item.progression.version === 2 && done.length === expectedRows &&
      comparable && sameRack && (!policy?.rack || hole != null) && !zeroAssistance && equipment.kind !== 'bodyweight' && result.rpeCount === expectedRows &&
      done.every(row => row.actual.value >= rule.minReps) && (allPlanBlank ? actualBase == null : plannedLoad.every((load, i) => load >= 0 && sets[i].weight != null))) {
    const gain = (load, from) => equipment.kind === 'assisted' ? from - load : load - from;
    const perSet = sets.map(set => uniform(done.filter(row => row.setId === set.id).map(actualLoad)));
    const known = perSet.every((load, i) => load != null && (allPlanBlank || gain(load, plannedLoad[i]) >= 0));
    const heavier = perSet.filter((load, i) => load > 0 && perSet.indexOf(load) !== i && (allPlanBlank ||
      (plannedLoad.every(from => gain(load, from) >= 0) && perSet.some((other, k) => other === load && gain(load, plannedLoad[k]) > 0))));
    if (known && heavier.length) {
      const load = heavier.reduce((best, value) => gain(value, best) > 0 ? value : best);
      const from = (allPlanBlank ? perSet : plannedLoad).reduce((least, value) => gain(value, least) < 0 ? value : least);
      // 只有 1 組更重而 RPE 太高時，不知道是哪個重量太重。
      if (!strained || perSet.every(value => gain(value, load) <= 0)) {
        raised = { load, from, adopted: true, strained, setIds: sets.filter((set, i) => perSet[i] === load).map(set => set.id) };
      }
    }
  }
  // For a change of difficulty, each formal row must confirm the same condition.
  // A personal bodyweight reference does not count as an external load.
  let regressionLoad = null;
  if (rule.role === 'accessory' && (policy?.rack || options.pull || options.configurableAssistance) && incomplete && !unknown &&
      (!policy?.rack || hole != null)) {
    if (equipment.kind === 'bodyweight') regressionLoad = 0;
    else if (['weighted','added'].includes(equipment.kind) && (actualBase > 0 || explicitZero) &&
        done.every(row => row.target.weight == null || nativeLoad(row.target, equipment) === actualBase)) regressionLoad = actualBase;
  }
  return { result, measure: item.measure, rows: done, sets, rule, equipment, reps, complete, incomplete, qualifies, plannedLoad, allPlanBlank, evaluatesMixed, missingRpeOnly, atTop, allRpe, comparable, sameRack, rackSignature, performedLoad, raised, actualBase, explicitZero, hole, policy, legacyAssistance, zeroAssistance, options, regressionLoad,
    actualSignature: uniform(attemptLoads) ?? (attemptLoads.length ? 'mixed' : null), consistentLoads };
}

const roundLoad = value => Number(value.toPrecision(13));
const near = (a, b) => Math.abs(a - b) <= Number.EPSILON * 16 * Math.max(1, Math.abs(a), Math.abs(b));
const increasePercent = (base, load) => roundLoad((load - base) / base * 100);

function displayIncrease(percent, rule) {
  const rounded = Number(percent.toFixed(2));
  // Keep a visible distinction when rounding would put the value on the other side of a limit.
  for (const limit of [rule.preferredIncreasePct, rule.maxIncreasePct]) {
    if (Math.sign(percent - limit) !== Math.sign(rounded - limit)) return percent;
  }
  return percent > 0 && rounded === 0 ? '<0.01' : rounded;
}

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

// Snap an engine candidate in its native unit. Inventory loads must also be attainable.
function directionalLoad(target, equipment, up) {
  if (!Number.isFinite(target)) return null;
  const half = value => (up ? Math.ceil(value * 2) : Math.floor(value * 2)) / 2;
  let bound = half(target);
  if (equipment.weights) {
    return up ? equipment.weights.find(w => w >= bound && Number.isInteger(w * 2)) ?? null
      : equipment.weights.findLast(w => w <= bound && Number.isInteger(w * 2)) ?? null;
  }
  if (equipment.kind === 'barbell') {
    if (!Number.isInteger(equipment.bar * 2) &&
        equipment.plates.every(p => !p.pairs || Number.isInteger(p.weight * 4))) return null;
    while (Number.isFinite(bound)) {
      const load = up ? barCeiling(bound, equipment) : barFloor(bound, equipment);
      if (load == null || (up ? load < bound : load > bound)) return null;
      if (Number.isInteger(load * 2)) return load;
      bound = half(load);
    }
    return null;
  }
  return bound;
}

function nextLoad(base, rule, e) {
  if (e.kind === 'bodyweight' || (['added', 'assisted'].includes(e.kind) && base === 0)) return null;
  if (e.kind === 'assisted') return Math.max(0, roundLoad(base - e.step));
  if (e.kind === 'added' && base < 0) return Math.min(0, roundLoad(base + rule.step));
  const target = roundLoad(base + rule.increment);
  if (!Number.isFinite(target)) return null;
  if (e.weights) return e.weights.find(v => near(v, target)) ?? e.weights.find(v => v > base) ?? null;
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
  if (equipment.weights) return equipment.weights.find(weight => weight > base);
  return roundLoad(base + (equipment.step ?? rule.step));
}

function ordinaryLoad(item, base) {
  return item.progression.version === 2 && base > 0 && !['assisted', 'bodyweight'].includes(item.progression.equipment.kind);
}

// Inventory weights are absolute. Machine ticks start at the observed load.
function equipmentBound(base, target, rule, equipment, upper) {
  if (equipment.kind === 'barbell') return upper ? barCeiling(target, equipment) : barFloor(target, equipment);
  if (equipment.weights) {
    return upper ? equipment.weights.find(w => w >= target) : equipment.weights.findLast(w => w <= target);
  }
  const step = equipment.step ?? rule.step;
  const ticks = roundLoad((target - base) / step);
  return roundLoad(base + (upper ? Math.ceil(ticks) : Math.floor(ticks)) * step);
}

function closestIncrease(base, first, rule, equipment) {
  const firstPct = increasePercent(base, first);
  if (firstPct > rule.maxIncreasePct) return first;
  const limit = firstPct <= rule.preferredIncreasePct ? rule.preferredIncreasePct : rule.maxIncreasePct;
  const target = roundLoad(base + rule.increment);
  const probe = Math.min(target, roundLoad(base * (1 + limit / 100)));
  // A fractional stock target must be rounded before looking up the load, even when
  // a slightly lighter plate combination would have been closer to the raw target.
  if (probe === target && !Number.isInteger(target * 2) && ['barbell', 'dumbbell'].includes(equipment.kind)) return target;
  const down = equipmentBound(base, probe, rule, equipment, false);
  const up = equipmentBound(base, probe, rule, equipment, true);
  const lower = down >= first ? down : first;
  if (up == null || up < first || increasePercent(base, up) > limit) return lower;
  return roundLoad(Math.abs(target - lower)) <= roundLoad(Math.abs(up - target)) ? lower : up;
}

// 器材配得出來、離 target 最近的重量；一樣近取輕的，不會到 0。
export function nearestLoad(base, target, { move, config, defaults, profile, unit }) {
  const { rule, equipment } = makeProgressionSnapshot(defaults, config ?? { role: 'accessory' }, move, profile);
  if (unit !== equipment.unit) {
    equipment.unit = unit;
    equipment.weights = usesKettlebell(move) ? kettlebellWeights(profile, unit) : move.weightBasis === 'dumbbell' ? dumbbellWeights(profile, unit) : undefined;
  }
  const loads = [equipmentBound(base, roundLoad(target), rule, equipment, false), equipmentBound(base, roundLoad(target), rule, equipment, true)].filter(load => load > 0);
  if (!loads.length) return base;
  return loads.reduce((best, load) => roundLoad(Math.abs(load - target)) < roundLoad(Math.abs(best - target)) ? load : best);
}

function deloadWeights(base, rule, e) {
  if (e.kind === 'bodyweight' || base == null) return [];
  const modern = rule.maxSteps != null;
  const adjust = (load, up) => modern ? directionalLoad(load, e, up) : load;
  if (e.kind === 'assisted') return [adjust(roundLoad(base + e.step), true)];
  if (e.kind === 'added' && base < 0) return [adjust(roundLoad(base - rule.step), false)];
  if (base <= 0) return [];
  const low = roundLoad(base * (1 - rule.deloadMax / 100));
  const high = roundLoad(base * (1 - rule.deloadMin / 100));
  if (e.weights) return e.weights.filter(weight => weight >= low && weight <= high && weight < base && (!modern || Number.isInteger(weight * 2)));
  if (e.kind === 'barbell') {
    const weights = [];
    let next = modern ? directionalLoad(high, e, false) : barFloor(high, e);
    while (next !== null && next >= low && next < base && weights.length < 40) {
      weights.push(next);
      const below = modern ? directionalLoad(next - 0.5, e, false) : barFloor(next - Number.EPSILON * Math.max(next, 1) * 16, e);
      if (below == null || below >= next) break;
      next = below;
    }
    if (weights.length === 40) {
      const lowest = modern ? directionalLoad(low, e, true) : barCeiling(low, e);
      if (lowest != null && lowest < weights.at(-1)) weights.push(lowest);
    }
    return weights.reverse();
  }
  const step = e.step ?? rule.step;
  const first = Math.max(1, Math.ceil(roundLoad((base - high) / step)));
  const last = Math.floor(roundLoad((base - low) / step));
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first > last) return [];
  const weights = [];
  let i = first;
  while (i <= last && weights.length < 40) {
    const weight = adjust(roundLoad(base - i * step), false);
    weights.push(weight);
    // Smaller ticks can produce the same half-unit target. Jump to the next distinct one.
    i = modern ? Math.max(i + 1, Math.floor(roundLoad((base - weight) / step)) + 1) : i + 1;
  }
  if (i <= last) weights.push(adjust(roundLoad(base - last * step), false));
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

// P353：輔助動作的次數用實際做到的，最多到區間上限；P513 採認的新重量也可以比課表次數少，RPE 太高時回到下限。主項維持課表次數。
function matchActualChoice(item, data, load, setIds, translate, loads) {
  const { rule, equipment, reps, sets } = data;
  const choice = loadChoice(item, load, null, equipment, translate);
  if (loads && uniform(loads) == null) {
    const byId = new Map(sets.map((set, i) => [set.id, loads[i]]));
    choice.sets = choice.sets.map(set => set.warmup ? set : setLoad(set, byId.get(set.id), equipment));
    choice.loadText = loads.join('／');
    choice.label = `${choice.loadText} ${equipment.unit}`;
  }
  if (rule.role !== 'accessory') return choice;
  if (data.raised?.strained) return { ...loadChoice(item, load, rule.minReps, equipment, translate), evenReps: rule.minReps };
  const done = new Map(sets.map((set, i) => [set.id, Math.min(...reps[i])]));
  const lowest = Math.min(...setIds.map(id => done.get(id)));
  choice.sets = choice.sets.map(set => set.warmup || set.value == null ? set
    : { ...set, value: Math.max(data.raised?.adopted ? 0 : set.value, Math.min(rule.maxReps, setIds.includes(set.id) ? done.get(set.id) : lowest)) });
  return choice;
}

// 下次各組做一樣的次數：最好的一組加一下。用次數＋（10 − RPE）推算每組最多能做幾下，
// 有組做不到時 reachable 為否，reps 退到每組都做得到的次數，但至少比最少的一組多一下。
// 步數與秒數沒辦法用 RPE 推算，最少的一組有最好一組的八成就統一。
function nextEvenReps({ rule, rows, measure }) {
  const values = rows.map(row => row.actual.value);
  if (measure) {
    const best = Math.max(...values), least = Math.min(...values), reachable = least >= best * 0.8;
    return { reachable, reps: Math.min(rule.maxReps, (reachable ? best : least) + MEASURE_STEP) };
  }
  const want = Math.min(Math.max(...values) + 1, rule.maxReps);
  const limit = Math.floor(Math.min(...rows.map(row => row.actual.value + 10 - row.actual.rpe)));
  return { reachable: limit >= want, reps: Math.min(rule.maxReps, Math.max(Math.min(...values) + 1, Math.min(want, limit))) };
}

// 做得比課表重但還沒到次數上限：用實做重量，各組再加次數。課表各組重量不同時各加一下。
function moreRepsChoice(actual, data, setIds) {
  const { rule, equipment } = data;
  const even = actual.loadText ? null : nextEvenReps({ rule, measure: data.measure, rows: data.rows.filter(row => setIds.includes(row.setId)) }).reps;
  const sets = actual.sets.map(set => set.warmup || set.value == null ? set : { ...set, value: even ?? Math.min(rule.maxReps, set.value + (data.measure ? MEASURE_STEP : 1)) });
  if (sets.every((set, i) => set.value === actual.sets[i].value)) return null;
  return { ...actual, sets, repScheme: true, ...(data.measure && even != null ? { evenReps: even } : {}), label: `${actual.loadText ?? actual.load} ${equipment.unit}，${sets.filter(set => !set.warmup).map(set => set.value).join('／')}` };
}

// 課表各組重量不同時，每組都加同樣的幅度，並改成器材配得出來的重量。
function mixedSteps(steps, loads, base, { equipment, sets }) {
  return steps.flatMap(choice => {
    const up = choice.load > base;
    const next = loads.map(value => directionalLoad(Math.max(0, roundLoad(value + choice.load - base)), equipment, up));
    if (next.some(value => value == null)) return [];
    const byId = new Map(sets.map((set, i) => [set.id, next[i]]));
    const loadText = uniform(next) == null ? next.join('／') : undefined;
    return [{ ...choice, loadText, label: `${loadText ?? next[0]} ${equipment.unit}`,
      sets: choice.sets.map(set => set.warmup ? set : setLoad(set, byId.get(set.id), equipment)) }];
  });
}

// P396：先列從實做重量再加一階的處方，最後保留實做重量本身。輔助動作沒做到次數上限時改列加次數。
function raisedChoices(item, data, load, setIds, translate, currentItem, catalog, loads, canAdjustLoad) {
  const actual = matchActualChoice(item, data, load, setIds, translate, loads);
  const { rule, equipment, result } = data;
  const mixed = !!actual.loadText;
  if (rule.role === 'accessory' && !data.atTop) {
    const more = result.maxRpe <= rule.topRpe ? moreRepsChoice(actual, data, setIds) : null;
    return more ? [more, actual] : [actual];
  }
  if (!canAdjustLoad || result.rpeCount !== result.expectedRows || result.maxRpe > raisedRpe ||
      (rule.role === 'accessory' && result.maxRpe > rule.topRpe) || data.policy?.rack ||
      (mixed && equipment.kind === 'assisted')) return [actual];
  const base = mixed ? Math.max(...loads) : load;
  const from = { ...data, result: { ...result, baseWeight: base } };
  let steps = increaseChoices(item, from, translate, currentItem);
  if (lowerBodyLoadPolicy(currentItem?.progression ? currentItem : item, catalog) === 'prefer5kg') preferFiveKg(steps, item, from, translate);
  steps = steps.filter(choice => !choice.manual && choice.load > 0);
  if (mixed) {
    steps = mixedSteps(steps, loads, base, data);
  }
  return [...steps.map(choice => ({ ...choice, raised: true })), actual];
}

function allowsMainRepChanges(session, item, currentItem, base) {
  if (!ordinaryLoad(item, base) || item.progression.rule.role !== 'main' || item.exercise.unilateral) return false;
  if ([item, currentItem].some(card => card && (card.group || card.sets.some(set => set.dropCount > 0)))) return false;
  return !session.rows.some(row => row.itemId === item.id && !row.warmup && (row.added || !isMainRow(row)) && hasConfirmedResult(row));
}

function sameWeightRepChoices(item, data, allowFixedSets, translate) {
  const { equipment, reps, result, sets } = data;
  const completed = reps.map(group => group[0]);
  if (!completed.every(positiveInteger)) return [];
  const peak = Math.max(...completed);
  const total = completed.reduce((sum, value) => sum + value, 0);
  const perSet = peak + 1;
  const count = Math.ceil(total / perSet);

  function option(values, label) {
    const targets = new Map(sets.slice(0, values.length).map((set, index) => [set.id, values[index]]));
    const next = item.sets.filter(set => set.warmup || targets.has(set.id)).map(set => set.warmup ? { ...set }
      : { ...setLoad(set, result.baseWeight, equipment), value: targets.get(set.id) });
    return { repScheme: true, sets: next, label: translate(label, { weight: `${result.baseWeight} ${equipment.unit}`,
      reps: values.join('／'), count: values.length, perSet, total: values.reduce((sum, value) => sum + value, 0) }) };
  }
  if (peak - Math.min(...completed) > 1 || count < 2 || count >= sets.length) {
    if (!allowFixedSets || !sets.every(set => positiveInteger(set.value)) || sets.every(set => set.value >= 6)) return [];
    const values = sets.map(set => set.value < 6 ? set.value + 1 : set.value);
    return [option(values, '同重 {weight}，維持 {count} 組，各組 {reps} 下（共 {total} 下）')];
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
  const requested = roundLoad(result.baseWeight + 5);
  if (!calculatePlates(requested, equipment.bar, equipment.plates).exact) return;
  const target = directionalLoad(requested, equipment, true);
  if (target == null) return;
  const percent = increasePercent(result.baseWeight, target);
  if (percent > rule.preferredIncreasePct) return;
  const index = choices.findIndex(choice => choice.load === target);
  let choice;
  if (index >= 0) [choice] = choices.splice(index, 1);
  else {
    choice = loadChoice(item, target, null, equipment, translate);
    choice.percent = displayIncrease(percent, rule);
    choice.label = translate('{target}（+{percent}%）', { target: choice.label, percent: choice.percent });
  }
  if (target === requested) choice.lowerBodyIncrease = true;
  choices.splice(result.maxRpe <= rule.easyRpe ? 0 : Math.min(1, choices.length), 0, choice);
}

// Percentages use the total change from the session's baseline, in its native unit.
function increaseChoices(item, data, translate, currentItem) {
  const { rule, equipment, result } = data;
  const base = result.baseWeight;
  const reset = rule.role === 'accessory' ? rule.minReps : null;
  if (!ordinaryLoad(item, base)) {
    const raw = nextLoad(base, rule, equipment);
    const load = item.progression.version === 2 ? directionalLoad(raw, equipment, raw > base) : raw;
    return Number.isFinite(load) && load !== base ? [loadChoice(item, load, reset, equipment, translate)] : [];
  }
  const minimum = roundLoad(base + rule.increment / 2);
  const first = equipmentBound(base, minimum, rule, equipment, true);
  if (!Number.isFinite(first) || first <= base) return [];
  const multi = result.maxRpe <= rule.multiStepRpe && rule.maxSteps > 1;
  const count = multi ? rule.maxSteps : 1;
  const source = currentItem?.progression ?? item.progression;
  const manualLimit = rule.role === 'main' || source.overridden.includes('maxIncreasePct');
  const choices = [];
  let candidate = multi ? first : closestIncrease(base, first, rule, equipment);
  let preferred = 0;
  for (let step = 1; step <= count; step++) {
    const load = directionalLoad(candidate, equipment, true);
    if (!Number.isFinite(load) || load <= base) break;
    const percent = increasePercent(base, load);
    const large = percent > rule.maxIncreasePct;
    if (step > 1 && large) break;
    const choice = loadChoice(item, load, reset, equipment, translate);
    choice.percent = displayIncrease(percent, rule);
    choice.label = multi
      ? translate('{target}（{steps} 階，+{percent}%）', { target: choice.label, steps: step, percent: choice.percent })
      : translate('{target}（+{percent}%）', { target: choice.label, percent: choice.percent });
    if (multi) choice.steps = step;
    if (large) {
      choice.oversized = true;
      if (manualLimit) choice.manual = true;
    }
    if (percent <= rule.preferredIncreasePct) preferred = choices.length;
    choices.push(choice);
    if (large || step === count) break;
    const next = nextEquipmentStep(load, rule, equipment);
    if (!Number.isFinite(next) || next <= load) break;
    candidate = next;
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

const moreRepsReason = '實做比課表重且達標，用實做重量再加次數。';
const raisedReason = '實做比課表重且達標，最高 RPE {rpe}，可從實做重量再加一階。';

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
  if (item.exercise.mode !== 'reps' && !item.measure) return finish('insufficient', '此記錄方式未設定次數進階規則');
  const unresolved = unresolvedSpecialEquipment(item.exercise, catalog);
  const canAdjustLoad = !unresolved && !unknownBarWeight(item.exercise, catalog) && !missingMachineStep(item, catalog);
  // 輔助動作採認的是實際用過的重量，不必知道槓重或每格級距。
  const canAdopt = canAdjustLoad || (rule.role === 'accessory' && item.progression.version === 2);
  // P513：改用新重量時 RPE 就太高，這次還是太高，退回原本重量、各組做到次數上限。
  if (data.backOff && comparable && sameRack && canAdopt) {
    r.choices = [loadChoice(item, data.backOff.from, rule.maxReps, equipment, translate)];
    return finish('deload', '改用 {weight} 後最高 RPE 仍有 {rpe}，退回原本重量，各組 {reps} 下。', { weight: `${data.backOff.load} ${equipment.unit}`, rpe: r.maxRpe, reps: rule.maxReps });
  }
  if (incomplete) {
    if (r.failures < rule.failCount) return finish('incomplete', '正式組未完成，本次不加重');
    const knownLoad = comparable && sameRack && canAdjustLoad;
    if (knownLoad) {
      r.choices = deloadWeights(r.baseWeight, rule, equipment).map(load => loadChoice(item, load, null, equipment, translate));
    }
    if (!unresolved && data.regressionCount >= rule.failCount) {
      r.choices.unshift(...bodyweightDeloadChoices(item, data, translate));
    }
    const specialRegression = rule.role === 'accessory' && (data.policy?.rack || data.options.pull);
    const outsideRange = knownLoad && ordinaryLoad(item, r.baseWeight) && !specialRegression && !r.choices.length;
    // P341：剛越過一大格就連續失敗，先退回加重前做得到的處方。
    const raisedFrom = outsideRange && rule.role === 'accessory' ? data.raisedFrom : null;
    if (raisedFrom) {
      const choice = loadChoice(item, raisedFrom.load, null, equipment, translate);
      choice.sets = choice.sets.map(set => set.warmup ? set : { ...set, value: raisedFrom.reps.get(set.id) ?? set.value });
      r.choices.push(choice);
    }
    if (sets.length > 1) {
      r.choices.push({
        label: translate('減為 {count} 個正式組', { count: sets.length - 1 }),
        sets: item.sets.filter(set => set.id !== sets.at(-1).id).map(set => ({ ...set })),
      });
    } else if (outsideRange && rule.role === 'main' && sets[0].value > 1) {
      const choice = loadChoice(item, r.baseWeight, sets[0].value - 1, equipment, translate);
      r.choices.push({ ...choice, fewerReps: true });
    }
    if (outsideRange) {
      let lighter;
      if (equipment.kind === 'barbell') lighter = barFloor(r.baseWeight - Number.EPSILON * Math.max(1, r.baseWeight) * 16, equipment);
      else if (equipment.weights) lighter = equipment.weights.findLast(weight => weight < r.baseWeight);
      else lighter = roundLoad(r.baseWeight - (equipment.step ?? rule.step));
      lighter = directionalLoad(lighter, equipment, false);
      if (Number.isFinite(lighter) && lighter >= 0 && lighter < r.baseWeight && lighter !== raisedFrom?.load) {
        const choice = loadChoice(item, lighter, null, equipment, translate);
        const percent = Number((-increasePercent(r.baseWeight, lighter)).toFixed(2));
        choice.manual = true;
        choice.label = translate('{target}（−{percent}%，手選）', { target: choice.label, percent });
        r.choices.push(choice);
      }
      r.showReason = !r.choices.length;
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
  if (data.raised?.loads && canAdopt) {
    const { loads, setIds, count } = data.raised;
    r.choices = raisedChoices(item, data, loads[0], setIds, translate, currentItem, catalog, loads, canAdjustLoad);
    if (r.choices[0].raised) return finish('matchActual', raisedReason, { rpe: r.maxRpe });
    if (r.choices[0].repScheme) return finish('matchActual', moreRepsReason);
    return finish('matchActual', '有 {count} 組比課表重且達標，可先將課表更新至本次實績。', { count });
  }
  if (data.raised && (data.performedLoad == null || data.raised.adopted) && sets.length && canAdopt) {
    r.choices = raisedChoices(item, data, data.raised.load, data.raised.setIds, translate, currentItem, catalog, undefined, canAdjustLoad);
    if (r.choices[0].raised) return data.allPlanBlank ? finish('matchActual', '正式組全部達標，最高 RPE {rpe}，符合進階條件', { rpe: r.maxRpe })
      : finish('matchActual', raisedReason, { rpe: r.maxRpe });
    if (data.raised.strained) return finish('matchActual', '有 {count} 組做到 {weight}，但最高 RPE {rpe}，先用新重量，各組 {reps} 下。', { count: data.raised.setIds.length, weight: `${data.raised.load} ${equipment.unit}`, rpe: r.maxRpe, reps: rule.minReps });
    if (r.choices[0].repScheme && !data.allPlanBlank) return finish('matchActual', moreRepsReason);
    return finish('matchActual', '有 {count} 組以 {weight} 達標，可先將課表更新至本次實績。', { count: data.raised.setIds.length, weight: `${data.raised.load} ${equipment.unit}` });
  }
  const planned = sets.map(set => nativeLoad(set, equipment));
  const mixedPlan = data.evaluatesMixed && uniform(planned) == null;
  if (!complete && equipment.kind !== 'bodyweight' && planned.every(load => load != null) && uniform(planned) == null)
    return finish('insufficient', '各組重量不同，不自動建議升降重。');
  if (!complete) return finish('insufficient', '正式組目標、實績或一致的負荷基準不足');
  const threshold = rule.role === 'main' ? rule.holdRpe : rule.topRpe;
  if (r.maxRpe != null && r.maxRpe > threshold) return finish('hold', '已記錄的最高 RPE {rpe} 超過門檻 {threshold}，維持處方', { rpe: r.maxRpe, threshold });
  if (!allRpe) {
    if (data.missingRpeOnly && r.successes > 0) {
      r.showReason = true;
      return finish('insufficient', '正式組 RPE 不完整（{count}／{total}），保留前次 {success} 次達標。', { count: r.rpeCount, total: r.expectedRows, success: r.successes });
    }
    return finish('insufficient', '正式組 RPE 不完整（{count}／{total}）', { count: r.rpeCount, total: r.expectedRows });
  }
  const policy = rule.role === 'accessory' && (data.policy?.rack || data.policy?.load) ? data.policy : null;
  const { options, legacyAssistance, zeroAssistance } = data;
  if (zeroAssistance && !atTop && options.earlyNotice) {
    r.bodyweightNotice = translate('已能徒手，可改用負重紀錄，目前外加 0 {unit}。', { unit: equipment.unit });
    if (r.baseWeight !== 0) { r.baseWeight = 0; r.baseSource = 'actual'; }
  }
  if (item.progression.version === 2 && data.performedLoad != null && !zeroAssistance && canAdopt) {
    r.choices = raisedChoices(item, data, data.performedLoad, sets.map(set => set.id), translate, currentItem, catalog, undefined, canAdjustLoad);
    if (r.choices[0].raised) return finish('matchActual', raisedReason, { rpe: r.maxRpe });
    if (r.choices[0].repScheme) return finish('matchActual', moreRepsReason);
    return finish('matchActual', '所有正式組以相同實做負荷達標，可先將課表更新至本次實績。');
  }
  if (rule.role === 'accessory' && !atTop) {
    const targets = reps.map(group => group.map(value => Math.min(value + (data.measure ? MEASURE_STEP : 1), rule.maxReps)));
    if (item.progression.version === 1 && targets.some(group => uniform(group) == null)) {
      return finish('reps', '左右側下次目標不同，各組（左／右）為 {targets} 下', { targets: targets.map(group => group.join('／')).join('、') });
    }
    const even = item.progression.version === 2 ? nextEvenReps(data) : null;
    const sharedTargets = targets.map(group => even?.reachable ? even.reps : Math.min(...group));
    const byId = new Map(sets.map((set, i) => [set.id, sharedTargets[i]]));
    const saveActualBase = canAdopt && r.baseSource === 'actual' && (zeroAssistance || !(equipment.kind === 'added' && r.baseWeight === 0));
    const next = item.sets.map(set => {
      if (set.warmup) return { ...set };
      const target = saveActualBase ? setLoad(set, r.baseWeight, equipment) : { ...set };
      return { ...target, value: byId.get(set.id) };
    });
    if (saveActualBase || sets.some(set => set.value !== byId.get(set.id))) {
      r.choices = [{ label: translate('維持重量，各組 {reps} 下', { reps: sharedTargets.join('／') }), sets: next }];
    }
    if (item.progression.version === 2 && item.exercise.unilateral) {
      return finish('reps', '尚有一側未達上限，各組取較弱側實做加一下，最多 {limit} 下。', { limit: rule.maxReps });
    }
    if (even?.reachable) return finish('reps', '尚有正式組未達次數上限，各組做到 {reps} 下', { reps: even.reps });
    return finish('reps', '尚有正式組未達次數上限，各組依實際次數加一下');
  }
  if (rule.role === 'main' && r.maxRpe > rule.repeatRpe) {
    return finish('hold', '最高 RPE {rpe} 落在維持重量區間', { rpe: r.maxRpe });
  }
  const immediate = rule.role === 'main' && r.maxRpe <= rule.easyRpe;
  if (policy?.rack && data.hole == null)
    return finish('insufficient', '請補記全數正式組的同一孔位，再比較難度。');
  // P349：退回原處方後，再試同一大格前要連續兩次達標。
  const retry = rule.role === 'accessory' && data.failedRaise != null && canAdjustLoad &&
    increaseChoices(item, data, translate, currentItem)[0]?.load === data.failedRaise;
  const needed = retry ? Math.max(2, rule.successCount) : rule.successCount;
  if (!immediate && r.successes < needed) {
    return finish('hold', '連續達標 {count}／{total} 次，維持處方', { count: r.successes, total: needed });
  }
  if (item.measure === '秒' && equipment.kind === 'bodyweight' && planEquipmentChoices(item.exercise, {}, catalog).weighted) {
    const minReps = Math.min(rule.minReps, bodyweightSeconds / 1.5);
    r.choices = [{ kind: 'externalLoad', hole: null, base: 0, unit: null, label: translate('轉負重'), range: { minReps, maxReps: measuredLimit(minReps) } }];
    return finish('bodyweight', '各組都做到 {seconds} 秒，最高 RPE {rpe}，可以開始加重。', { seconds: rule.maxReps, rpe: r.maxRpe });
  }
  const unloaded = equipment.kind === 'bodyweight' || zeroAssistance ||
    (['added','weighted'].includes(equipment.kind) && data.explicitZero);
  if (!unresolved && policy && (unloaded || (policy.rack && data.actualBase > 0 && ['weighted','added'].includes(equipment.kind)))) {
    r.choices = bodyweightChoices(item, policy, policy.rack ? data.hole : null, unloaded ? 0 : data.actualBase, translate);
    if (!unloaded) {
      r.choices = r.choices.filter(c => c.kind === 'lowerRack');
      for (const choice of increaseChoices(item, data, translate, currentItem)) r.choices.push({ ...choice, kind: 'rackLoadStep', hole: data.hole,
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
  if (!canAdjustLoad && item.progression.version === 2) r.showReason = true;
  if (unresolved) return finish('insufficient', '器材來源尚未確認，請手填重量。');
  if (unknownBarWeight(item.exercise, catalog)) return finish('insufficient', '這支槓的自重尚未設定，請手填總重。');
  if (missingMachineStep(item, catalog)) return finish('insufficient', item.exercise.loadEquipment || needsCardEquipment(item.exercise, catalog) ? '請填寫這張卡的實際器材級距，才能建議升降重。' : '磅制器材級距未設定，請先填寫級距');
  if (mixedPlan) {
    const base = Math.max(...planned), from = { ...data, result: { ...r, baseWeight: base } };
    const steps = increaseChoices(item, from, translate, currentItem).filter(choice => !choice.manual && choice.load > 0);
    r.choices = mixedSteps(steps, planned, base, data).map(choice => ({ ...choice, raised: true }));
    return r.choices.length ? finish('increase', '正式組全部達標，最高 RPE {rpe}，符合進階條件', { rpe: r.maxRpe })
      : finish('hold', '已達加重條件，但此器材沒有可用的下一級');
  }
  const weights = increaseChoices(item, data, translate, currentItem);
  const policyItem = currentItem?.progression ? currentItem : item;
  if (r.baseWeight > 0 && lowerBodyLoadPolicy(policyItem, catalog) === 'prefer5kg') preferFiveKg(weights, item, data, translate);
  const allowReps = allowsMainRepChanges(session, item, currentItem, r.baseWeight);
  const hasWeight = weights.some(choice => !choice.manual);
  const repChoices = allowReps ? sameWeightRepChoices(item, data, !hasWeight, translate) : [];
  r.choices = hasWeight ? [...weights, ...repChoices] : [...repChoices, ...weights];
  if (!weights.length && ordinaryLoad(item, r.baseWeight)) {
    const next = nextEquipmentStep(r.baseWeight, rule, equipment);
    r.showReason = true;
    const unit = equipment.unit;
    r.reason = next > r.baseWeight && next < roundLoad(r.baseWeight + rule.increment / 2)
      ? translate('下一格 {next} {unit}（+{delta} {unit}），低於本卡門檻 {minimum} {unit}。', {
        next, unit, delta: roundLoad(next - r.baseWeight), minimum: roundLoad(rule.increment / 2) })
      : next > r.baseWeight ? translate('已達加重條件，但此器材沒有可用的下一級')
      : translate('此器材庫存沒有高於 {base} {unit} 的可用重量。', { base: r.baseWeight, unit });
    if (allowReps && !repChoices.length && sets.every(set => set.value >= 6)) r.reason += ' ' + translate('每組已達 6 下。');
    r.action = repChoices.length ? 'reps' : 'hold';
    return r;
  }
  if (!weights.length) return finish('hold', '已達加重條件，但此器材沒有可用的下一級');
  const first = weights[0], load = first.load;
  if (policy && load === 0 && (equipment.kind === 'assisted' || legacyAssistance)) {
    r.unassistedNext = true;
    return finish('increase', '已達最後一格輔助，下次可試徒手，每組 {reps} 下。', { reps: rule.minReps });
  }
  if (first.oversized) {
    const params = { weight: load, unit: equipment.unit, percent: first.percent, limit: rule.maxIncreasePct, reps: rule.minReps };
    if (!first.manual) return finish('increase', '下一格 {weight} {unit}（+{percent}%）超過全域上限 {limit}%，全組達標，預選此格並回到每組 {reps} 下。', params);
    finish(repChoices.length ? 'reps' : 'increase', '下一格 {weight} {unit}（+{percent}%）超過本卡上限 {limit}%，試重須手選。', params);
    if (allowReps && !repChoices.length && sets.every(set => set.value >= 6)) r.reason += ' ' + translate('每組已達 6 下。');
    return r;
  }
  if (first.lowerBodyIncrease) return finish('increase', '正式組全部達標，最高 RPE {rpe}。槓鈴主項可加 5 kg 至 {weight} kg（+{percent}%）。',
    { rpe: r.maxRpe, weight: load, percent: first.percent });
  if (weights.length > 1) return finish('increase', '最高 RPE {rpe}，可依器材選擇加重階數。優先建議 {weight}。', { rpe: r.maxRpe, weight: `${load} ${equipment.unit}` });
  const delta = roundLoad(load - r.baseWeight);
  if (equipment.kind !== 'assisted' && r.baseWeight >= 0 && !near(delta, rule.increment)) {
    if (equipment.kind === 'barbell' && item.progression.version === 2 && first.steps == null) {
      const target = roundLoad(r.baseWeight + rule.increment);
      const capped = r.baseWeight > 0 && increasePercent(r.baseWeight, target) > rule.maxIncreasePct;
      let reason = '最高 RPE {rpe}。設定加重 {increment}，這個槓架配不出目標 {target}。建議 {weight}（+{delta}）。';
      if (capped) reason = '最高 RPE {rpe}。設定加重 {increment} 至 {target}，超過 {limit}% 增幅上限。建議 {weight}（+{delta}）。';
      else if (calculatePlates(target, equipment.bar, equipment.plates).exact) {
        reason = '最高 RPE {rpe}。按優先增幅選 {weight}（+{delta}）。';
      }
      const weightText = value => `${value} ${equipment.unit}`;
      return finish('increase', reason, { rpe: r.maxRpe, increment: weightText(rule.increment), target: weightText(target),
        limit: rule.maxIncreasePct, weight: weightText(load), delta: weightText(delta) });
    }
    return finish('increase', '正式組全部達標，最高 RPE {rpe}。依器材可用重量，實際增加 {delta} {unit}', { rpe: r.maxRpe, delta, unit: equipment.unit });
  }
  return finish('increase', '正式組全部達標，最高 RPE {rpe}，符合進階條件', { rpe: r.maxRpe });
}

// The comparison starts with confirmed performance, even if the plan targets were blank or exceeded.
function addWorkComparisons(item, data, translate) {
  const { result, actualBase, equipment, reps } = data;
  const sides = item.exercise.unilateral ? 2 : 1;
  if (!result.choices.length || !ordinaryLoad(item, actualBase) || !data.comparable || !data.sameRack ||
      reps.some(group => group.length !== sides)) return;
  const actualReps = reps.flat().reduce((sum, value) => sum + value, 0);
  const actualVolume = roundLoad(actualBase * actualReps);
  if (!(actualVolume > 0)) return;
  const signed = value => value > 0 ? '+' + value : String(value);
  let unit = equipment.unit;
  if (equipment.weights) unit = translate('單顆 {unit}', { unit });
  if (['added','weighted'].includes(equipment.kind)) unit = translate('外加 {unit}', { unit });
  for (const choice of result.choices) {
    if (!choice.sets) continue;
    let count = 0, volume = 0;
    for (const set of choice.sets.filter(s => !s.warmup)) {
      const weight = nativeLoad(set, equipment);
      if (weight == null || !positiveInteger(set.value)) { volume = NaN; break; }
      count += set.value * sides;
      volume += weight * set.value * sides;
    }
    if (!Number.isFinite(volume)) continue;
    volume = roundLoad(volume);
    choice.workSummary = translate('正式組 {fromReps} → {toReps} 下（{repDelta}）。總量 {from} → {to} {unit}·下（{delta}，{pct}%）。', {
      fromReps: actualReps, toReps: count, repDelta: signed(count - actualReps), from: actualVolume, to: volume, unit,
      delta: signed(roundLoad(volume - actualVolume)), pct: signed(Number(increasePercent(actualVolume, volume).toFixed(2))),
    });
  }
}

// 同一日使用原始陣列的首次計次順序。以場次為截止點，不讓當日稍晚場次進入較早的週報判定。
export function evaluateProgression(sessions, session, itemId, translate = sourceText, asOf, previewPolicy, catalog, currentItem, beforeActivation) {
  function snapshot(entry) {
    const item = withMeasure(entry.plannedItems?.find(item => item.id === itemId), catalog);
    return beforeActivation?.has(entry.programId) ? activatedSnapshot(entry, item, currentItem, catalog) : item;
  }
  currentItem = withMeasure(currentItem, catalog);
  const current = snapshot(session);
  if (current?.measure) translate = measuredTranslate(translate, current.measure);
  if (!current && beforeActivation?.has(session.programId)) return null;
  const swapped = hasSwap(session, itemId);
  if (!current?.progression || session.lightDay || swapped) return {
    action: session.lightDay || swapped ? 'light' : 'disabled', reason: translate(session.lightDay ? '本場為輕量日，不計入升降重。' : swapped ? '這次改做別的動作，不計入升降重。' : '當時未記錄升降重規則'), successes: 0, failures: 0, maxRpe: null,
    rpeCount: 0, expectedRows: 0, baseWeight: null, baseSource: null, unit: null, choices: [],
  };
  const boundary = sessions.findIndex(other => other.id === session.id);
  const options = bodyweightOptions(current.exercise, {}, catalog);
  const chronological = sessions.filter((other, i) => other.id !== session.id && !other.progressionPaused && !other.lightDay && !hasSwap(other, itemId) && hasProgressionRecord(other) &&
    (other.date < session.date || (other.date === session.date && (boundary < 0 || i < boundary))))
    .sort((a, b) => a.date.localeCompare(b.date));
  let priorIdentity = null, priorActual = null, successes = 0, failures = 0;
  let priorRegressionLoad = null, regressionCount = 0;
  let priorLoad = null, raisedFrom = null, failedRaise = null, strained = null;
  const tracksMachine = options.pull || options.configurableAssistance;
  const original = tracksMachine && (catalog?.exercises ?? catalog)?.find(move => move.id === current.exercise.id && move.weightBasis === 'assisted');
  let machine = original && (original.machineUnit || original.machineStep != null)
    ? { unit: snapshotWeightUnit(original), step: original.machineStep } : null;
  let externalUnit = null;
  const planOf = catalog?.programs ? sessionPlans(catalog) : null;
  for (const entry of [...chronological, session]) {
    if (entry.day !== session.day) continue;
    const item = entry === session ? current : snapshot(entry);
    if (!item?.progression || item.exercise.id !== current.exercise.id) {
      // 別份課表的同一天序沒有這張卡，不計入也不歸零，和輕量日一樣（P547）。
      if (catalog?.programs && planOf(entry) !== planOf(session)) continue;
      priorIdentity = null; priorActual = null; successes = 0; failures = 0;
      regressionCount = 0; priorRegressionLoad = null;
      priorLoad = null; raisedFrom = null; failedRaise = null; strained = null;
      continue;
    }
    if (isWalk(item.exercise.mode) && !entry.rows.some(row => row.itemId === itemId && isMainRow(row) && !row.added && !row.warmup && hasConfirmedResult(row) && rowMode(row) === item.exercise.mode && row.target.value != null)) {
      if (entry === session) return null;
      continue;
    }
    const data = evidence(entry, item, previewPolicy === undefined ? item.bodyweightPolicy : previewPolicy, options);
    const identity = [planIdentity(item, false, catalog), data.rackSignature];
    const priorFailures = failures;
    if (!same(identity, priorIdentity)) { successes = 0; failures = 0; priorActual = null; regressionCount = 0; }
    if (priorActual != null && data.actualSignature != null && priorActual !== data.actualSignature) {
      successes = 0;
      if (data.result.baseSource !== 'plan') failures = 0;
    }
    const r = data.result;
    const { equipment } = item.progression;
    // 減組後重量沒變，仍記得加重前的處方。
    if (r.baseWeight !== priorLoad?.load || equipment.kind !== priorLoad?.equipment.kind || equipment.unit !== priorLoad?.equipment.unit) {
      const oversized = priorLoad?.complete && ordinaryLoad(item, priorLoad.load) && r.baseWeight > priorLoad.load &&
        equipment.kind === priorLoad.equipment.kind && equipment.unit === priorLoad.equipment.unit &&
        increasePercent(priorLoad.load, r.baseWeight) > data.rule.maxIncreasePct;
      failedRaise = raisedFrom && priorFailures > 0 && r.baseWeight === raisedFrom.load ? priorLoad.load : null;
      raisedFrom = oversized ? { load: priorLoad.load, reps: priorLoad.reps } : null;
    }
    priorLoad = { load: r.baseWeight, equipment, complete: data.complete, reps: new Map(data.sets.map(set => [set.id, set.value])) };
    const tooHard = data.rule.role === 'accessory' && r.maxRpe > data.rule.topRpe;
    if (tooHard && strained && strained.load === r.baseWeight && strained.kind === equipment.kind && strained.unit === equipment.unit) data.backOff = strained;
    else strained = data.raised?.strained ? { load: data.raised.load, from: data.raised.from, kind: equipment.kind, unit: equipment.unit } : null;
    data.raisedFrom = raisedFrom;
    data.failedRaise = failedRaise;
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
    if (final && data.qualifies) r.successes = successes + 1;
    else if (final && data.missingRpeOnly) r.successes = successes;
    r.failures = final && data.incomplete && (item.exercise.mode === 'reps' || item.measure) ? failures + 1 : 0;
    if (entry === session) {
      // Evidence joins the historical rows by their own set IDs. Choices use the
      // current formal sets in the verified order, including today's warm-ups and drops.
      const projected = beforeActivation?.has(entry.programId);
      const choiceItem = projected ? currentItem : item;
      if (projected) data.sets = official(choiceItem);
      const result = decide(entry, ended, choiceItem, data, translate, catalog, projected ? item : currentItem);
      if (choiceItem.measure) {
        const { minReps, maxReps } = choiceItem.progression.rule;
        result.measure = choiceItem.measure;
        result.choices = result.choices.map(choice => ({ range: { minReps, maxReps }, ...choice }));
      } else addWorkComparisons(choiceItem, data, translate);
      return result;
    }
    successes = r.successes;
    failures = r.failures;
    priorIdentity = identity;
    priorActual = data.actualSignature;
  }
}
