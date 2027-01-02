import { cleanDayName, dayNameIn, sessionDayName } from './plan-days.mjs';
import { clockText, hasSetTimes, setTimes } from './set-times.mjs';
import { sourceText, t } from './i18n.mjs';
import { appendLibraryExercises, displayExerciseName, isEarlySeedOrigin, libraryFamilyId } from './library.mjs';
import { BAR_AND_ORIGIN_VERSION, EQUIPMENT_VERSION, KETTLEBELL_VERSION, PLANK_LOAD_VERSION, WEIGHT_BASES, isPlank, isSpecialBarOrigin, libraryEquipmentId, matchesLibraryId, possibleLibraryId, newCardEquipment, planEquipmentChoices, validateLoadEquipment, needsCardEquipment, unresolvedSpecialEquipment, unknownBarWeight, validCardLoad, usesKettlebell, weightBasisLabel } from './plan-equipment.mjs';
export { WEIGHT_BASES, planEquipmentChoices };
import { bodyweightOptions, cardBodyweightPolicy, confirmableBodyweightOrigins, hasCustomLibraryId, storedBodyweightOptions, usesBodyweightFormat, usesConfirmedAssistanceFormat, validateBodyweightCard } from './bodyweight.mjs';
import { progressionDefaults, activeProgressionProgram, validateProgressionDefaults, validateItemProgression, effectiveProgression, makeProgressionSnapshot, sameProgressionPlan, sameProgressionConfig, evaluateProgression, hasSwap, hasProgressionRecord, isProgressionSessionEnded, missingMachineStep, lowerBodyLoadPolicy, measuredRange, MEASURE_STEP } from './progression.mjs';
import { CARD_MEASURES_VERSION, isWalk, rowMode, walkTarget, isWeightUnit, inputWeightUnit, interpretedRow, originalWeight as originalStockWeight, physicalStock } from './card-measures.mjs';
import { DEFAULT_REST_SOUND } from './rest-bell.mjs';
import { archivedRecordRows } from './archive.mjs';
import { activePlanId, hasPlans, planIdOf, planList, planName, planProgram, sessionPlans } from './plans.mjs';
import { TRAINING_GROUP_VERSION, setNumber, dropsByParent, dropsOf, effectiveRest, groupFields, groupMembership, isFormalRow, isMainRow, isPlannedRow, isReplaced, isSwapped, validDropCount, validGroups, validSeconds } from './training-groups.mjs';
import { dumbbellDisplayWeight, matchesDumbbellKg, needsExactPlanPounds, equipmentZone, snapshotDumbbellZone, supportsMachineUnit } from './plates.mjs';

// 所有領域函式只依參數計算；日期由畫面傳入，資料 ID 由既有內容推導。
export const MUSCLES = ['胸', '背', '肩', '二頭', '三頭', '股四頭', '膕繩', '臀', '小腿', '核心', '握力／前臂'];
export const MODES = { reps: '重量×次數', steps: '重量×步數', seconds: '重量×秒數', distance: '重量×距離', 'time': '只記秒數' };
// Kept for the equipment overrides accepted by formats 6–15.
export const PLAN_EQUIPMENT = { barbell: '槓片', dumbbell: '啞鈴', bodyweight: '徒手' };
export const STATUS_LABELS = { 'not-done': '未完成', met: '達標', unmet: '未達標', 'unknown-weight': '重量未填，無法判定', 'no-target': '無目標' };
export const UNITS = { reps: '下', steps: '步', seconds: '秒', distance: '公尺', 'time': '秒' };
export const EXACT_PLAN_POUNDS_VERSION = 8;
export const PROGRESSION_VERSION = 9;
export const NATIVE_MACHINE_POUNDS_VERSION = 10;
export const PROGRESSION_SWITCH_VERSION = 11;
export const MULTI_STEP_VERSION = 12;
export const BODYWEIGHT_PROGRESSION_VERSION = 13;
export const ASSISTED_CARD_VERSION = 14;
export const CONFIRMED_ASSISTANCE_VERSION = 15;
export const PROGRESSION_ROLES_VERSION = 19;
export const AUTO_PROGRESSION_VERSION = 22;
// 格式 23（P302）：備份與上傳時，和同場課表項目相同的組動作快照可省略，讀取時補回。
export const COMPACT_ROWS_VERSION = 23;
// 格式 24（P312）：一年以前的訓練壓成每週摘要（archive），保留歷史圖表點與歷來最佳。
export const ARCHIVE_VERSION = 24;
// 格式 25：訓練中可把還沒做的計畫組改做別的動作（replacedBy／replaces）。
export const SWAP_VERSION = 25;
// 格式 26：備用課表（plans，PLANS_VERSION）與主項目標重量（profile.liftTargets）。
// 格式 27：單一動作的當天備註（moveNotes），以及輔助與徒手動作的目標。
export const MOVE_NOTES_VERSION = 27;
// 格式 28：訓練日可以另外取名（days[].name）。
export const DAY_NAMES_VERSION = 28;
// 格式 29（P486）：封存時另記已封存幾場（archive.count），首頁的累積次數才不會變少。
export const ARCHIVE_COUNT_VERSION = 29;
// 格式 31：封存時一併留下已拿到的成就（archive.achievements）。
export const ACHIEVEMENTS_VERSION = 31;
// 格式 32：新增的操作類成就與獎盃日期，以及封存時的累積數（archive.achievements.volume）。
export const ACHIEVEMENT_VOLUME_VERSION = 32;
// 格式 33（P547）：封存時另留推估力量創新高的組（archive.strength）與各動作成就的最高值（archive.achievements.best）。
export const ARCHIVE_STRENGTH_VERSION = 33;
export const SCHEMA_VERSION = ARCHIVE_STRENGTH_VERSION;
export const BASE_SCHEMA_VERSION = 5;
export const EMPTY_BODY_PROFILE = Object.freeze({ height: null, sex: null, birthYear: null, bodyFat: null });
export const DEFAULT_REST_SECONDS = 180;
export function defaultProfileSettings() {
  return {
    barWeight: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25].map(weight => ({ weight, pairs: 20 })),
    shortcutEnabled: false, shortcutName: '健身休息', restSound: DEFAULT_REST_SOUND,
    setPresets: [{ sets: 3, reps: 5 }, { sets: 4, reps: 4 }, { sets: 5, reps: 3 }],
  };
}

export function isValidSetPreset(preset) {
  return Boolean(preset && Number.isInteger(preset.sets) && preset.sets >= 1 && preset.sets <= 10 &&
    Number.isInteger(preset.reps) && preset.reps >= 1 && preset.reps <= 50);
}

export function isWeightBasisAllowed(mode, basis) {
  return Object.hasOwn(WEIGHT_BASES, basis) && !(mode === 'time' && (basis === 'assisted' || basis === 'weighted'));
}
// 舊版遇到同名自訂動作會沿用它，預建 ID 衝突時也會改配 ID。
const invertedRowNames = new Set(['反向划船', '反向划船（正手）', '反向划船（反手）']);
export function supportsSetRack(exercise, catalog) {
  return exercise.setRack === true || bodyweightOptions(exercise, {}, catalog).rack;
}

export function storedSetRack(exercise) {
  return supportsSetRack(exercise) || invertedRowNames.has(exercise.name.trim());
}
export function legacyPlanEquipmentChoices(exercise, card = {}, catalog) {
  const choices = { ...PLAN_EQUIPMENT };
  const options = storedBodyweightOptions(['weighted','assisted'].includes(card.weightBasis) ? { ...exercise, weightBasis: card.weightBasis } : exercise, card, catalog);
  if (storedSetRack(exercise) || storedBodyweightOptions(exercise, {}, catalog).rack) choices.added = WEIGHT_BASES.added;
  if (options.eligible && options.selectable) choices.weighted = WEIGHT_BASES.weighted;
  if (options.eligible && card.weightBasis === 'assisted' && (options.pull || (options.configurableAssistance && card.assistanceMachine))) {
    choices.assisted = WEIGHT_BASES.assisted;
  }
  return choices;
}
export function isRackPosition(value) {
  return Number.isSafeInteger(value) && value >= 0;
}
const clone = value => structuredClone(value);
const filled = value => value !== null && value !== undefined && value !== '';
const emptyValues = () => ({ value: null, weight: null, rpe: null });

export function trainingDayLabel(day, name = '') {
  return `訓練${['', '一', '二', '三', '四', '五', '六', '七'][day] ?? day}${name && `（${markdownText(name)}）`}`;
}

export function id(prefix, existingIds = []) {
  const used = new Set(existingIds);
  let sequence = 1;
  while (used.has(`${prefix}-${sequence}`)) sequence++;
  return `${prefix}-${sequence}`;
}

// 舊課表版本會被清理，編號一律接在最大的後面，不沿用空出來的號碼。
export function nextProgramId(programs) {
  const numbers = programs.map(program => Number(/^program-(\d{1,9})$/.exec(program.id)?.[1] ?? 0));
  return `program-${Math.max(0, ...numbers) + 1}`;
}

export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function assertDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(t('日期格式必須是 YYYY-MM-DD'));
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new Error(t('日期不存在'));
  return date;
}

export function addDays(date, count) {
  assertDate(date);
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + count);
  return parsed.toISOString().slice(0, 10);
}

export function weekStart(date) {
  assertDate(date);
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

function validateValues(values, exercise, allowClearedRack = true) {
  const result = { ...emptyValues(), ...values };
  for (const key of ['value', 'weight', 'rpe']) {
    if (result[key] === '' || result[key] === undefined) result[key] = null;
    const signedWeight = key === 'weight' && exercise.weightBasis === 'added' && exercise.mode !== 'time';
    if (result[key] !== null && (!Number.isFinite(result[key]) || (!signedWeight && result[key] < 0))) {
      throw new Error(t('請填有效數值，只有增減重量可填負數'));
    }
  }
  if (!matchesDumbbellKg(result.weightLb, result.weight)) delete result.weightLb;
  if (result.weightUnit === 'lb' && result.weightLb != null) {
    if (!['machine', 'assisted', 'weighted'].includes(result.inputWeightBasis)) throw new Error(t('動作設定不完整'));
  } else {
    delete result.weightUnit;
    delete result.inputWeightBasis;
  }
  if (result.rpe !== null && (result.rpe < 6 || result.rpe > 10 || result.rpe * 2 % 1 !== 0)) throw new Error(t('RPE 請填 6–10，間隔 0.5，或留白'));
  if (Object.hasOwn(result, 'rackPosition') && (!supportsSetRack(exercise) ||
      !(isRackPosition(result.rackPosition) || (allowClearedRack && result.rackPosition === null)))) throw new Error(t('架位須為非負整數'));
  return result;
}

function setTargets(set, exercise) {
  const targets = { value: set.value, weight: set.weight, weightLb: set.weightLb, rpe: null };
  if (Object.hasOwn(set, 'otherWalkValue')) {
    if (!isWalk(exercise.mode) || set.otherWalkValue !== null && !(Number.isFinite(set.otherWalkValue) && set.otherWalkValue >= 0)) throw new Error(t('動作設定不完整'));
    targets.otherWalkValue = set.otherWalkValue;
  }
  if (set.stockUnit) {
    if (!physicalStock(exercise) || !isWeightUnit(set.stockUnit)) throw new Error(t('重量單位'));
    targets.stockUnit = set.stockUnit;
  }
  if (set.weightUnit === 'lb') Object.assign(targets, { weightUnit: 'lb', inputWeightBasis: set.inputWeightBasis });
  if (Object.hasOwn(set, 'rackPosition')) targets.rackPosition = set.rackPosition;
  return validateValues(targets, exercise, false);
}

function validateExercise(exercise, requireMachineStep = true) {
  if (!exercise.id || typeof exercise.name !== 'string' || !exercise.name.trim()) throw new Error(t('請填動作名稱'));
  if (!MUSCLES.includes(exercise.muscle) || !Object.hasOwn(MODES, exercise.mode) || !Object.hasOwn(WEIGHT_BASES, exercise.weightBasis) || typeof exercise.unilateral !== 'boolean') throw new Error(t('動作設定不完整'));
  if (!isWeightBasisAllowed(exercise.mode, exercise.weightBasis)) throw new Error(t('只記秒數不能使用輔助或負重'));
  const { note = '', restSeconds = DEFAULT_REST_SECONDS, trackRack = false } = exercise;
  if (typeof trackRack !== 'boolean') throw new Error(t('動作設定不完整'));
  if (typeof note !== 'string' || /[\r\n]/.test(note)) throw new Error(t('動作備註限一行'));
  if (!Number.isSafeInteger(restSeconds) || restSeconds < 0) throw new Error(t('休息秒數請填非負整數'));
  const normalized = { ...exercise, name: exercise.name.trim(), note, restSeconds, trackRack };
  if (!supportsMachineUnit(normalized)) {
    delete normalized.machineUnit;
    delete normalized.machineStep;
  } else {
    if (normalized.machineUnit != null && !['kg', 'lb'].includes(normalized.machineUnit)) throw new Error(t('重量單位'));
    if (normalized.machineUnit !== 'lb') delete normalized.machineUnit;
    if (requireMachineStep && normalized.machineUnit === 'lb' && normalized.machineStep == null) throw new Error(t('磅制器材必須填寫級距'));
    if (normalized.machineStep == null) delete normalized.machineStep;
    else if (!Number.isFinite(normalized.machineStep) || normalized.machineStep <= 0) throw new Error(t('器材級距須為正數'));
  }
  return normalized;
}

const mainLifts = new Set(['低背槓深蹲', '羅馬尼亞硬舉', '槓鈴臥推', '硬舉', '安德森前蹲', '槓鈴站姿肩推']);

function defaultCardProgression(exercise) {
  const main = exercise.mode === 'reps' && exercise.weightBasis === 'barbell' && mainLifts.has(exercise.name);
  return { role: main ? 'main' : 'accessory', overrides: {} };
}

export function createPlanItem(exercise, itemId, catalog) {
  return { id: itemId, exerciseId: exercise.id, ...newCardEquipment(exercise, catalog), sets: [], progression: defaultCardProgression(exercise) };
}

export function createState(date) {
  assertDate(date);
  const specs = [
    ['低背槓深蹲', '股四頭', 'reps', 'barbell'],
    ['羅馬尼亞硬舉', '膕繩', 'reps', 'barbell'],
    ['啞鈴保加利亞分腿蹲', '臀', 'reps', 'dumbbell', true],
    ['懸垂屈膝抬腿', '核心', 'reps', 'bodyweight'],
    ['槓鈴臥推', '胸', 'reps', 'barbell'],
    ['引體向上', '背', 'reps', 'assisted'],
    ['上斜啞鈴臥推', '胸', 'reps', 'dumbbell'],
    ['胸靠划船', '背', 'reps', 'dumbbell'],
    ['硬舉', '臀', 'reps', 'barbell'],
    ['安德森前蹲', '股四頭', 'reps', 'barbell'],
    ['腿彎舉', '膕繩', 'reps', 'machine'],
    ['單側農夫走路', '握力／前臂', 'steps', 'dumbbell', true],
    ['槓鈴站姿肩推', '肩', 'reps', 'barbell'],
    ['單手屈肘壺鈴行走', '核心', 'steps', 'dumbbell', true, 'kg'],
  ];
  const exercises = appendLibraryExercises(specs.map(([name, muscle, mode, weightBasis, unilateral = false, zone], index) => {
    const id = `exercise-${index + 1}`;
    return validateExercise({ id, name, muscle, mode, weightBasis, unilateral, equipmentOrigin: libraryFamilyId(id), ...(zone ? { equipmentZone: zone } : {}) });
  }));
  const byName = new Map(exercises.map(move => [move.name, move]));
  // 處理 100 §8、提案 102。正式組只帶入次數或步數，左右側開練時才拆列。
  const schedule = [
    [['低背槓深蹲', 5, 3, 180], ['羅馬尼亞硬舉', 3, 6, 180], ['啞鈴保加利亞分腿蹲', 3, 10, 180], ['懸垂屈膝抬腿', 3, 8, 90]],
    [['槓鈴臥推', 4, 4, 180], ['引體向上', 4, 8, 120], ['上斜啞鈴臥推', 3, 8, 180], ['反向划船', 4, 8, 120]],
    [['硬舉', 5, 3, 180], ['安德森前蹲', 3, 8, 180], ['腿彎舉', 3, 8, 120], ['單側農夫走路', 3, 60, 90]],
    [['槓鈴臥推', 3, 5, 180], ['引體向上', 4, 8, 120], ['槓鈴站姿肩推', 4, 8, 120], ['反向划船', 4, 8, 120], ['單手屈肘壺鈴行走', 3, 50, 90]],
  ];
  const programId = 'program-1';
  const program = { id: programId, effectiveDate: date, progressionDefaults: progressionDefaults(), days: schedule.map((entries, index) => ({
    day: index + 1, items: entries.map(([name, count, value, restSeconds], item) => ({
      ...createPlanItem(byName.get(name), `item-${index + 1}-${item + 1}`, exercises),
      progressionSince: programId, restSeconds,
      sets: Array.from({ length: count }, (_, set) => ({
        id: `set-${index + 1}-${item + 1}-${set + 1}`, value, weight: null, rpe: null, warmup: false,
      })),
    })),
  })) };
  return {
    schemaVersion: PROGRESSION_ROLES_VERSION,
    profile: { ...defaultProfileSettings(), ...EMPTY_BODY_PROFILE, progressionRolesInitialized: true, trainingGoal: '', background: '', question: '', unit: 'kg' },
    bodyweights: [],
    exercises, programs: [program], currentProgramId: program.id, sessions: [],
    progress: { lastDay: null, lastSessionId: null },
    meta: { cloudRevision: null, syncStatus: 'local', updatedAt: date },
  };
}

export function currentProgram(state) {
  const program = state.programs.find(entry => entry.id === state.currentProgramId);
  if (!program) throw new Error(t('找不到目前課表版本'));
  return program;
}

function needsProgressionRoles(state, defaults) {
  return !state.profile.progressionRolesInitialized && defaults?.enabled !== false;
}

function markProgressionRoles(state) {
  return { ...state, schemaVersion: Math.max(state.schemaVersion, PROGRESSION_ROLES_VERSION),
    profile: { ...state.profile, progressionRolesInitialized: true } };
}

function fillProgressionRoles(state, days, programId) {
  const moves = new Map(state.exercises.map(move => [move.id, move]));
  for (const day of days) for (const card of day.items) {
    if (card.progression) continue;
    const move = moves.get(card.exerciseId);
    if (!move) throw new Error(t('課表動作不存在'));
    card.progression = defaultCardProgression(planExercise(move, card, state));
    if (programId) card.progressionSince = programId;
  }
}

// 採用舊文件時保留舊組的全部欄位，包含早期版本保存的目標 RPE。
export function initializeProgressionRoles(state, date) {
  const source = currentProgram(state);
  if (!needsProgressionRoles(state, source.progressionDefaults)) return state;
  const marked = markProgressionRoles(state);
  if (source.days.every(day => day.items.every(card => card.progression))) return marked;
  const program = clone(source);
  delete program.autoClearedRpe;
  program.id = nextProgramId(state.programs);
  program.effectiveDate = assertDate(date);
  program.progressionDefaults ??= progressionDefaults();
  fillProgressionRoles(state, program.days, program.id);
  return { ...marked, programs: [...state.programs, program], currentProgramId: program.id };
}

// 僅替目前課表建立新版，既有課表與訓練快照保留當時的器材與原始數值。
export function initializeActivePlan(state, date) {
  const initialized = initializeProgressionRoles(state, date);
  const previous = currentProgram(initialized);
  const moves = new Map(state.exercises.map(move => [move.id, move]));
  const programId = previous.id === state.currentProgramId ? nextProgramId(state.programs) : previous.id;
  let changed = false;
  const days = previous.days.map(day => ({ ...day, items: day.items.map(card => {
    if (card.loadEquipment) return card;
    const original = moves.get(card.exerciseId);
    const basis = card.weightBasis ?? original.weightBasis;
    if (basis !== 'dumbbell' && basis !== 'machine') return card;
    const equipment = newCardEquipment(original, state);
    if (!usesKettlebell(equipment)) return card;
    changed = true;
    const oldMove = planExercise(original, card, state);
    const { stockUnit, ...updated } = card;
    if (stockUnit) equipment.loadEquipment.unit = stockUnit;
    const sets = card.sets.map(set => {
      if (set.weight == null) return { ...set };
      if (inputWeightUnit(oldMove, set) !== 'lb') return { ...set, stockUnit: 'kg' };
      const pounds = dumbbellDisplayWeight(set.weight, 'lb', set.weightLb);
      if (!matchesDumbbellKg(pounds, set.weight)) return { ...set, stockUnit: 'kg' };
      return { ...set, stockUnit: 'lb', weightLb: pounds, weightUnit: 'lb', inputWeightBasis: 'machine' };
    });
    return { ...updated, ...equipment, independentWeightUnits: true, sets,
      ...(card.progression ? { progressionSince: programId } : {}) };
  }) }));
  if (!changed) return initialized;
  const program = { ...previous, id: programId, effectiveDate: assertDate(date), days };
  return { ...initialized, schemaVersion: Math.max(initialized.schemaVersion, CARD_MEASURES_VERSION),
    programs: [...state.programs, program], currentProgramId: programId };
}

// 全域關閉的舊檔在本人儲存啟用草稿時才補，和草稿共用一版。
export function saveProgramDraft(state, days, date, defaults = currentProgram(state).progressionDefaults) {
  if (!needsProgressionRoles(state, defaults)) return reviseProgram(state, days, date, defaults);
  const draft = clone(days);
  fillProgressionRoles(state, draft);
  return markProgressionRoles(reviseProgram(state, draft, date, defaults ?? progressionDefaults()));
}

export function addExercise(state, data) {
  const exercise = validateExercise({ mode: 'reps', muscle: '胸', weightBasis: 'barbell', unilateral: false, ...data, id: data.id || id('exercise', state.exercises.map(entry => entry.id)) });
  if (state.exercises.some(entry => entry.id === exercise.id)) throw new Error(t('動作 ID 重複'));
  delete exercise.equipmentOrigin;
  if (possibleLibraryId(exercise)) exercise.customLibraryId = true;
  const schemaVersion = Math.max(state.schemaVersion, exercise.machineUnit === 'lb' ? NATIVE_MACHINE_POUNDS_VERSION : 0,
    exercise.customLibraryId ? BODYWEIGHT_PROGRESSION_VERSION : 0);
  return { ...state, schemaVersion, profile: withoutHistoryChartId(state.profile, exercise.id), exercises: [...state.exercises, exercise] };
}

function validateCardMode(move, item) {
  if (move.mode !== 'time') return;
  if (item.loadEquipment) throw new Error(t('請先調整使用單卡器材的課表，再改為只記秒數。'));
  if (item.weightBasis === 'assisted' || (item.weightBasis === 'weighted' && !isPlank(move))) throw new Error(t('只記秒數不能使用輔助或負重'));
}

const defaultHistoryChartNames = ['槓鈴臥推', '低背槓深蹲', '硬舉', '槓鈴站姿肩推', '引體向上'];

export function historyChartIds(state) {
  return state.profile?.historyChartIds ?? defaultHistoryChartNames.flatMap(name =>
    state.exercises.filter(move => move.name === name).map(move => move.id));
}

// Exercise IDs can be reused, including an ID left in a backup by an older client.
function withoutHistoryChartId(profile, exerciseId) {
  const selected = profile?.historyChartIds;
  return selected?.includes(exerciseId)
    ? { ...profile, historyChartIds: selected.filter(id => id !== exerciseId) } : profile;
}

export function updateExercise(state, exerciseId, patch, planDraft = []) {
  const existing = state.exercises.find(entry => entry.id === exerciseId);
  if (!existing) throw new Error(t('找不到動作'));
  const input = { ...existing, ...patch, id: existing.id };
  let origin = libraryEquipmentId(existing, state);
  if (Object.hasOwn(patch, 'equipmentOrigin') && patch.equipmentOrigin !== origin) {
    if (!confirmableBodyweightOrigins(existing, state).some(choice => choice.key === patch.equipmentOrigin))
      throw new Error(t('這個內建動作的身分無法確認。'));
    origin = patch.equipmentOrigin;
  }
  if (origin) input.equipmentOrigin = origin;
  else if (hasCustomLibraryId(existing, state)) {
    input.customLibraryId = true;
    delete input.equipmentOrigin;
  }
  if ((input.machineUnit ?? 'kg') !== (existing.machineUnit ?? 'kg')) input.machineStep = patch.machineStep;
  const editsEquipment = ['mode', 'weightBasis', 'machineUnit', 'machineStep', 'equipmentZone'].some(key => Object.hasOwn(patch, key));
  const updated = validateExercise(input, editsEquipment);
  const days = [...planList(state).flatMap(plan => planProgram(state, plan.id).days), ...(planDraft ?? [])];
  if (updated.mode !== existing.mode && updated.mode === 'time') {
    for (const day of days) for (const item of day.items) {
      if (item.exerciseId === exerciseId) validateCardMode(updated, item);
    }
  }
  if (supportsSetRack(existing, state) && input.name.trim() !== existing.name) updated.setRack = true;
  if (days.some(day => day.items.some(item =>
    item.exerciseId === exerciseId && item.sets.some(set => set.weight < 0) &&
    ((item.weightBasis ?? updated.weightBasis) !== 'added' || updated.mode === 'time')))) {
    throw new Error(t('請先調整目前課表中的負數目標重量，再變更記錄方式或重量口徑'));
  }
  const schemaVersion = Math.max(state.schemaVersion, updated.sharedAssistance ? CARD_MEASURES_VERSION : 0, updated.setRack ? 7 : 0, updated.machineUnit === 'lb' ? NATIVE_MACHINE_POUNDS_VERSION : 0,
    updated.customLibraryId ? BODYWEIGHT_PROGRESSION_VERSION : 0,
    isEarlySeedOrigin(updated.id, origin) ? BAR_AND_ORIGIN_VERSION : 0);
  const freezeCharts = !Object.hasOwn(state.profile, 'historyChartIds') && existing.name !== updated.name &&
    (defaultHistoryChartNames.includes(existing.name) || defaultHistoryChartNames.includes(updated.name));
  const profile = freezeCharts ? { ...state.profile, historyChartIds: historyChartIds(state) } : state.profile;
  return { ...state, schemaVersion, profile,
    exercises: state.exercises.map(entry => entry.id === exerciseId ? updated : entry) };
}

export function exerciseInUse(state, exerciseId, { planDraft, activeSession } = {}) {
  const inDays = days => days.some(day => day.items.some(item => item.exerciseId === exerciseId));
  const inSession = session => session.rows.some(row => row.exercise.id === exerciseId)
    || session.plannedItems?.some(item => item.exercise.id === exerciseId);
  return state.programs.some(program => inDays(program.days)) || state.sessions.some(inSession)
    || Boolean(state.archive?.exercises.some(move => move.id === exerciseId))
    || Boolean((planDraft && inDays(planDraft)) || (activeSession && inSession(activeSession)));
}

export function deleteExercise(state, exerciseId, drafts) {
  if (exerciseInUse(state, exerciseId, drafts)) throw new Error(t('已用於課表或紀錄'));
  const remaining = state.exercises.filter(move => move.id !== exerciseId);
  const removed = state.exercises.find(move => move.id === exerciseId);
  const profile = withoutHistoryChartId(state.profile, exerciseId);
  const origin = removed && libraryEquipmentId(removed, state);
  if (!origin) return { ...state, profile, exercises: remaining };
  let schemaVersion = state.schemaVersion;
  const exercises = remaining.map(move => {
    if (move.customLibraryId || !matchesLibraryId(move, origin) || libraryEquipmentId(move, state)) return move;
    schemaVersion = Math.max(schemaVersion, BODYWEIGHT_PROGRESSION_VERSION);
    const { equipmentOrigin, ...custom } = move;
    return { ...custom, customLibraryId: true };
  });
  return { ...state, schemaVersion, profile, exercises };
}

function withDumbbellZone(exercise) {
  if (exercise.weightBasis !== 'dumbbell') return exercise;
  const unit = equipmentZone(exercise);
  return { ...exercise, equipmentZone: unit, recordedDumbbellUnit: unit };
}

export function planExercise(exercise, item, catalog) {
  const weightBasis = item.weightBasis ?? exercise.weightBasis;
  const weightedTimer = exercise.mode === 'time' && ['barbell', 'dumbbell', 'weighted'].includes(item.weightBasis);
  const move = { ...exercise, weightBasis, mode: weightedTimer ? 'seconds' : exercise.mode, restSeconds: item.restSeconds ?? exercise.restSeconds };
  if (isWalk(item.walkMode)) move.mode = item.walkMode;
  if (item.stockUnit && weightBasis === 'dumbbell') move.equipmentZone = item.stockUnit;
  const origin = libraryEquipmentId(exercise, catalog);
  if (origin && origin !== move.equipmentOrigin) move.equipmentOrigin = origin;
  if (weightBasis === 'barbell' && isSpecialBarOrigin(origin)) {
    const bar = catalog?.profile?.specialBarWeights?.[origin];
    if (bar != null) move.specialBarWeight = bar;
  }
  const rack = bodyweightOptions(exercise, {}, catalog).rack;
  const retainedRack = !rack && (invertedRowNames.has(exercise.name.trim()) || storedBodyweightOptions(exercise).rack) &&
    item.sets?.some(set => isRackPosition(set.rackPosition));
  if (item.rackProgression || retainedRack || (rack && !invertedRowNames.has(exercise.name.trim()))) move.setRack = true;
  if (weightBasis === 'weighted' && item.externalUnit) move.externalUnit = item.externalUnit;
  if (weightBasis !== 'weighted') delete move.externalUnit;
  if (item.loadEquipment && weightBasis === 'machine') {
    move.loadEquipment = { ...item.loadEquipment };
    if (item.loadEquipment.unit === 'lb') move.machineUnit = 'lb';
    else delete move.machineUnit;
    if (item.loadEquipment.step != null) move.machineStep = item.loadEquipment.step;
    else delete move.machineStep;
  }
  if (weightBasis === 'assisted' && !item.assistanceMachine && exercise.sharedAssistance) {
    move.machineUnit = exercise.sharedAssistance.unit === 'lb' ? 'lb' : undefined;
    if (!move.machineUnit) delete move.machineUnit;
    move.machineStep = exercise.sharedAssistance.step;
  }
  if (weightBasis === 'assisted' && item.assistanceMachine) {
    if (item.assistanceMachine.unit === 'lb') move.machineUnit = 'lb';
    else delete move.machineUnit;
    if (item.assistanceMachine.step != null) move.machineStep = item.assistanceMachine.step;
    else delete move.machineStep;
  }
  if (!supportsMachineUnit(move)) {
    delete move.machineUnit;
    delete move.machineStep;
  }
  return withDumbbellZone(move);
}

// A different program revision may still be the same exercise prescription.
// Within an accessory rep range the per-set targets advance at the same load.
function progressionPrescription(item, move, rule) {
  const sets = item.sets.filter(set => !set.warmup).map(set =>
    [rule.role === 'main' ? set.value : null, set.weight, set.weightLb ?? null,
      set.weightUnit ?? null, set.inputWeightBasis ?? null, set.rackPosition ?? null]);
  const fields = Object.keys(rule).sort().map(key => [key, rule[key]]);
  return JSON.stringify([item.exerciseId, move.weightBasis, move.mode, move.unilateral, fields, sets,
    item.rackProgression, item.stockUnit, item.externalUnit, item.assistanceMachine?.unit, item.assistanceMachine?.step, item.loadEquipment?.id, item.loadEquipment?.unit, item.loadEquipment?.step]);
}

export function reviseProgram(state, days, date, defaults) {
  assertDate(date);
  if (!Array.isArray(days) || days.length === 0) throw new Error(t('課表至少需要一天'));
  const stored = currentProgram(state);
  const previous = activeProgressionProgram(stored);
  if (defaults === undefined) defaults = previous.progressionDefaults;
  const programId = nextProgramId(state.programs);
  // Saving an individual rule for the first time also freezes its inherited defaults.
  if (defaults === undefined && days.some(day => day.items.some(item => item.progression))) defaults = progressionDefaults();
  if (defaults !== undefined) validateProgressionDefaults(defaults);
  const itemIds = new Set();
  const setIds = new Set();
  let schemaVersion = defaults === undefined ? state.schemaVersion : Math.max(state.schemaVersion, PROGRESSION_VERSION);
  if (defaults && Object.hasOwn(defaults, 'enabled')) schemaVersion = Math.max(schemaVersion, PROGRESSION_SWITCH_VERSION);
  if (defaults?.main.maxSteps != null) schemaVersion = Math.max(schemaVersion, MULTI_STEP_VERSION);
  const previousItems = new Map(previous.days.flatMap(day => day.items.map(item => [item.id, item])));
  const normalizedDays = days.map((day, index) => ({
    day: index + 1,
    items: day.items.map(item => {
      const original = state.exercises.find(entry => entry.id === item.exerciseId);
      if (!original) throw new Error(t('課表動作不存在'));
      const dayItems = previous.days[index]?.items ?? [];
      // Changing equipment may split the original warm-ups into a separate card.
      const previousItem = previousItems.get(item.id);
      const prior = previousItem?.exerciseId === item.exerciseId ? previousItem : null;
      const warmupSource = !prior && item.sets.length && item.sets.every(set => set.warmup) && dayItems.find(entry =>
        entry.exerciseId === item.exerciseId && entry.weightBasis === item.weightBasis && entry.externalUnit === item.externalUnit &&
        sameProgressionConfig(entry.loadEquipment, item.loadEquipment) && item.sets.every(set => entry.sets.some(old => old.warmup && old.id === set.id)));
      if (!prior && !warmupSource && !Object.hasOwn(item, 'weightBasis')) item = { ...item, ...newCardEquipment(original, state) };
      validateCardMode(original, item);
      const effectiveBasis = item.weightBasis ?? original.weightBasis;
      if (prior && prior.weightBasis !== item.weightBasis && !Object.hasOwn(planEquipmentChoices(original, item, state), effectiveBasis)) throw new Error(t('動作設定不完整'));
      if (effectiveBasis === 'machine' && !item.loadEquipment && (prior?.loadEquipment ||
          (!warmupSource && prior?.weightBasis !== item.weightBasis && newCardEquipment(original, state).loadEquipment))) throw new Error(t('動作設定不完整'));
      const overrides = {};
      if (item.autoProgression !== undefined) {
        if (!['weight', 'reps'].includes(item.autoProgression)) throw new Error(t('動作升降重覆寫無效'));
        overrides.autoProgression = item.autoProgression;
        if (item.autoProgressionSession) overrides.autoProgressionSession = item.autoProgressionSession;
        schemaVersion = Math.max(schemaVersion, AUTO_PROGRESSION_VERSION);
      }
      if (Object.hasOwn(item, 'loadEquipment')) {
        if (!validateLoadEquipment(original, item) || (prior?.loadEquipment?.id !== item.loadEquipment.id &&
            warmupSource?.loadEquipment?.id !== item.loadEquipment.id && libraryEquipmentId(original, state) !== item.loadEquipment.id)) throw new Error(t('動作設定不完整'));
        overrides.loadEquipment = clone(item.loadEquipment);
        schemaVersion = Math.max(schemaVersion, EQUIPMENT_VERSION);
      }
      if (item.walkMode || item.stockUnit || item.independentWeightUnits) {
        if (item.walkMode && (!isWalk(original.mode) || !isWalk(item.walkMode))) throw new Error(t('動作設定不完整'));
        if (item.stockUnit && (effectiveBasis !== 'dumbbell' || !isWeightUnit(item.stockUnit))) throw new Error(t('重量單位'));
        for (const key of ['walkMode', 'stockUnit', 'independentWeightUnits']) if (Object.hasOwn(item, key)) overrides[key] = item[key];
        schemaVersion = Math.max(schemaVersion, CARD_MEASURES_VERSION);
      }
      const previousAssistance = (prior || warmupSource)?.availableAssistance;
      validateBodyweightCard(item, original, state, previousAssistance && sameProgressionConfig(previousAssistance, item.availableAssistance));
      for (const key of ['loadPrompt','rackProgression','rackOrder','externalUnit','assistanceMachine','availableAssistance']) {
        if (Object.hasOwn(item, key)) overrides[key] = clone(item[key]);
      }
      if (usesBodyweightFormat(item)) schemaVersion = Math.max(schemaVersion, BODYWEIGHT_PROGRESSION_VERSION);
      if (item.weightBasis === 'assisted') schemaVersion = Math.max(schemaVersion, ASSISTED_CARD_VERSION);
      if (usesConfirmedAssistanceFormat(item, original, state)) schemaVersion = Math.max(schemaVersion, CONFIRMED_ASSISTANCE_VERSION);
      if (Object.hasOwn(item, 'weightBasis')) {
        const legacy = Object.hasOwn(legacyPlanEquipmentChoices(original, item, state.exercises), item.weightBasis);
        const available = Object.hasOwn(planEquipmentChoices(original, item, state), item.weightBasis);
        const retained = prior?.weightBasis === item.weightBasis || Boolean(warmupSource);
        if (typeof item.weightBasis !== 'string' || (!available && !retained)) throw new Error(t('動作設定不完整'));
        if (!retained && isEarlySeedOrigin(original.id, libraryEquipmentId(original, state))) schemaVersion = Math.max(schemaVersion, BAR_AND_ORIGIN_VERSION);
        if (!legacy) schemaVersion = Math.max(schemaVersion, EQUIPMENT_VERSION);
        overrides.weightBasis = item.weightBasis;
        schemaVersion = Math.max(schemaVersion, item.weightBasis === 'added' ? 7 : 6);
      }
      if (item.weightBasis === 'weighted' && original.mode === 'time') schemaVersion = Math.max(schemaVersion, PLANK_LOAD_VERSION);
      if (Object.hasOwn(item, 'restSeconds')) {
        if (!Number.isSafeInteger(item.restSeconds) || item.restSeconds < 0) throw new Error(t('休息秒數請填非負整數'));
        overrides.restSeconds = item.restSeconds;
        schemaVersion = Math.max(schemaVersion, 6);
      }
      const exercise = planExercise(original, item, state);
      Object.assign(overrides, groupFields(item));
      if (Object.hasOwn(item, 'sideRestSeconds')) {
        if (!validSeconds(item.sideRestSeconds)) throw new Error(t('休息秒數請填非負整數'));
        if (exercise.unilateral) overrides.sideRestSeconds = item.sideRestSeconds;
      }
      if (item.group || Object.hasOwn(overrides, 'sideRestSeconds')) schemaVersion = Math.max(schemaVersion, TRAINING_GROUP_VERSION);
      const itemId = item.id || id('item', [...itemIds]);
      if (itemIds.has(itemId)) throw new Error(t('課表項目 ID 重複'));
      itemIds.add(itemId);
      const normalized = { id: itemId, exerciseId: item.exerciseId, ...overrides, sets: item.sets.map(set => {
        const setId = set.id || id('set', [...setIds]);
        if (setIds.has(setId)) throw new Error(t('課表組 ID 重複'));
        setIds.add(setId);
        const target = setTargets(set, exercise);
        if (!item.independentWeightUnits && (item.loadEquipment || item.weightBasis === 'weighted') && !validCardLoad(exercise, target)) throw new Error(t('原始磅數與公斤數不符'));
        if (target.stockUnit || Object.hasOwn(target, 'otherWalkValue')) schemaVersion = Math.max(schemaVersion, CARD_MEASURES_VERSION);
        if (target.weightUnit === 'lb') schemaVersion = Math.max(schemaVersion, target.inputWeightBasis === 'weighted' ? BODYWEIGHT_PROGRESSION_VERSION : NATIVE_MACHINE_POUNDS_VERSION);
        if (Object.hasOwn(target, 'rackPosition')) schemaVersion = Math.max(schemaVersion, 7);
        if (needsExactPlanPounds(target)) schemaVersion = Math.max(schemaVersion, EXACT_PLAN_POUNDS_VERSION);
        if (Object.hasOwn(set, 'dropCount')) {
          if (set.warmup || !validDropCount(set.dropCount)) throw new Error(t('遞減段數須為 0–3'));
          target.dropCount = set.dropCount;
          schemaVersion = Math.max(schemaVersion, TRAINING_GROUP_VERSION);
        }
        return { id: setId, ...target, warmup: Boolean(set.warmup) };
      }) };
      if (Object.hasOwn(item, 'progression')) {
        const old = dayItems.includes(prior) ? prior : null;
        let config = item.progression;
        if (previous !== stored && defaults?.main.maxSteps != null) {
          const original = stored.days[index]?.items.find(entry => entry.id === itemId && entry.exerciseId === item.exerciseId);
          if (old && old !== original && sameProgressionConfig(original.progression, config)) config = old.progression;
        }
        validateItemProgression(config, defaults);
        normalized.progression = clone(config);
        const rule = effectiveProgression(defaults, normalized.progression);
        const oldRule = old?.progression && effectiveProgression(previous.progressionDefaults, old.progression);
        const changedRack = old?.rackOrder?.length && !sameProgressionConfig(old.rackOrder, normalized.rackOrder);
        const continuous = oldRule && !changedRack && progressionPrescription(old, planExercise(original, old, state), oldRule) === progressionPrescription(normalized, exercise, rule);
        normalized.progressionSince = continuous ? old.progressionSince : programId;
      }
      return normalized;
    }),
    ...(cleanDayName(day.name) ? { name: cleanDayName(day.name) } : {}),
  }));
  if (normalizedDays.some(day => day.name)) schemaVersion = Math.max(schemaVersion, DAY_NAMES_VERSION);
  if (normalizedDays.some(day => !validGroups(day.items))) throw new Error(t('組合設定不完整'));
  const program = { id: programId, effectiveDate: date, days: normalizedDays };
  if (stored.planId) program.planId = stored.planId;
  if (defaults !== undefined) program.progressionDefaults = clone(defaults);
  return { ...state, schemaVersion,
    programs: [...state.programs, program], currentProgramId: program.id };
}

// 每一份課表各自接著自己的上一次；只有一份時就是最後一次計次。
export function nextDay(state, planId = activePlanId(state)) {
  const plans = sessionPlans(state);
  const last = hasPlans(state) ? state.sessions.findLast(session => session.counted && plans(session) === planId)?.day ?? null : state.progress.lastDay;
  const count = planProgram(state, planId).days.length;
  return last === null || last >= count ? 1 : last + 1;
}

export function weightInterpretation(exercise, actual) {
  if (exercise.weightBasis === 'bodyweight' || exercise.mode === 'time') return { loadKind: 'bodyweight', effectiveWeight: 0 };
  if (exercise.weightBasis === 'added' && !filled(actual.weight)) return { loadKind: 'bodyweight', effectiveWeight: 0 };
  if (!filled(actual.weight)) return { loadKind: 'unknown', effectiveWeight: null };
  return { loadKind: 'weighted', effectiveWeight: actual.weight };
}

export function updateRow(row, actual, confirmed = row.confirmed, at) {
  const input = { ...row.actual, ...actual };
  if (!isMainRow(row)) input.rpe = null;
  if (actual && Object.hasOwn(actual, 'weight') && !Object.hasOwn(actual, 'weightLb')) delete input.weightLb;
  if (actual && Object.hasOwn(actual, 'weight') && !Object.hasOwn(actual, 'weightUnit')) {
    delete input.weightUnit;
    delete input.inputWeightBasis;
  }
  // 帶入上次只複製表現；本場的徒手公斤由體重紀錄或本場量測決定。
  if (usesBodyweightReference(row)) input.weight = row.actual.weight;
  const values = validateValues(input, row.exercise);
  const effectiveConfirmation = Boolean(confirmed && (filled(values.value) || row.confirmed));
  const firstConfirmation = effectiveConfirmation && !everConfirmed(row);
  const confirmedAt = firstConfirmation ? at ?? new Date().toISOString() : row.confirmedAt ?? null;
  const updated = { ...row, actual: values, confirmed: effectiveConfirmation, confirmedAt, weightInterpretation: weightInterpretation(row.exercise, values) };
  // 舊組沒有首次時刻。帶入上次會暫時取消確認，須保留它早已確認過的事實。
  if (row.confirmed && !effectiveConfirmation && !confirmedAt) updated.confirmedBeforeTracking = true;
  return updated;
}

// P344：取消誤勾，數字留著。進行中的訓練重新勾選時重記時間；已結束的訓練保留原時間。
export function unconfirmRow(row, ended) {
  const updated = updateRow(row, {}, false);
  return ended ? updated : { ...updated, confirmedAt: null };
}

export function usesBodyweightReference(row) {
  return row.exercise.weightBasis === 'bodyweight' && Object.hasOwn(row, 'bodyweightReference');
}

export function bodyweightAtDate(state, date, excludedSession) {
  const sessions = state.sessions.filter(session => session.id !== excludedSession);
  return bodyweightPoints({ sessions, bodyweights: state.bodyweights }).findLast(point => point.date <= date)?.value ?? null;
}

function extraBodyweightReference(session, exercise, state) {
  if (exercise.weightBasis !== 'bodyweight') return null;
  const original = session.rows.find(usesBodyweightReference);
  return original ? original.bodyweightReference : bodyweightAtDate(state, session.date, session.id);
}

export function updateSessionBodyweight(session, value) {
  if (value !== null && (!Number.isFinite(value) || value < 0)) throw new Error(t('請填有效數值，只有增減重量可填負數'));
  const rows = session.rows.map(row => usesBodyweightReference(row)
    ? { ...row, actual: { ...row.actual, weight: value ?? row.bodyweightReference } } : row);
  return { ...session, bodyweight: value, rows };
}

// 體重 0 是沒填好的紀錄，不能當成體重沿用；打開舊場次時改用前一筆有效體重。
export function replaceZeroBodyweight(session, state) {
  const zero = row => usesBodyweightReference(row) && row.bodyweightReference === 0;
  if (session.bodyweight !== 0 && !session.rows.some(zero)) return session;
  const reference = bodyweightAtDate(state, session.date, session.id);
  const rows = session.rows.map(row => zero(row) ? { ...row, bodyweightReference: reference } : row);
  return updateSessionBodyweight({ ...session, rows }, session.bodyweight || null);
}

function makeRows(exercise, itemId, set, added, existingIds = [], reference = null, bodyweight = null) {
  return (exercise.unilateral ? ['left', 'right'] : [null]).map(side => {
    const rowId = id(`row-${set.id}-${side || 'both'}`, existingIds);
    const target = added ? emptyValues() : setTargets(set, exercise);
    const row = { id: rowId, itemId, setId: set.id, exercise: clone(exercise), side, target, actual: { ...clone(target), rpe: null }, confirmed: false, confirmedAt: null, failed: false, warmup: Boolean(set.warmup), plannedWarmup: Boolean(set.warmup), added };
    delete row.actual.otherWalkValue;
    if (exercise.weightBasis === 'bodyweight' && !set.warmup) {
      row.bodyweightReference = reference;
      row.actual.weight = bodyweight ?? reference;
    }
    return updateRow(row, row.actual, false);
  });
}

export function plannedDrop(parent, index, existingIds) {
  const actual = emptyValues();
  if (parent.actual.walkMode) actual.walkMode = parent.actual.walkMode;
  if (usesBodyweightReference(parent)) actual.weight = parent.actual.weight;
  const row = { ...parent, id: id('drop', existingIds), dropOf: parent.id, dropIndex: index,
    target: emptyValues(), actual, confirmed: false, confirmedAt: null, failed: false };
  delete row.confirmedBeforeTracking;
  return updateRow(row, actual, false);
}

export function appendDrop(session, parentId) {
  const parent = session.rows.find(row => row.id === parentId);
  if (!parent || !isMainRow(parent) || parent.warmup || parent.plannedWarmup || !rowStatus(parent).done) throw new Error(t('請先確認主組'));
  const chain = dropsOf(session.rows, parent.id);
  if (chain.length >= 3) throw new Error(t('遞減段數須為 0–3'));
  const drop = plannedDrop(parent, chain.length + 1, session.rows.map(row => row.id));
  const rows = session.rows.slice();
  rows.splice(rows.indexOf(chain.at(-1) ?? parent) + 1, 0, drop);
  return { ...session, rows };
}

function earlierSessions(sessions, current) {
  const boundary = sessions.findIndex(session => session.id === current.id);
  // 同日依首次計次順序；補登舊日期時排除之後的訓練。
  return sessions.filter((session, index) => session.counted &&
    (session.date < current.date || (session.date === current.date && (boundary < 0 || index < boundary))))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function rackPosition(session, itemId) {
  return Object.hasOwn(session.rackPositions ?? {}, itemId) ? session.rackPositions[itemId] : null;
}

export function rowRackPosition(session, row) {
  if (Object.hasOwn(row.actual, 'rackPosition')) return row.actual.rackPosition;
  return row.target.rackPosition ?? rackPosition(session, row.itemId);
}

export function setRowRackPosition(session, rowId, value, catalog) {
  const row = session.rows.find(entry => entry.id === rowId);
  if (!row || !supportsSetRack(row.exercise, catalog)) throw new Error(t('找不到這次訓練的動作項目'));
  if (value !== null && !isRackPosition(value)) throw new Error(t('架位須為非負整數'));
  if (rowRackPosition(session, row) === value) return session;
  return { ...session, rows: session.rows.map(entry => entry === row
    ? { ...row, actual: { ...row.actual, rackPosition: value } } : entry) };
}

function previousRackPosition(earlier, exerciseId, itemId) {
  for (let index = earlier.length - 1; index >= 0; index--) {
    const session = earlier[index];
    const matches = [...(session.plannedItems ?? []), ...session.rows].filter(item => item.exercise.id === exerciseId);
    if (!matches.length) continue;
    const ids = [...new Set(matches.map(item => item.itemId ?? item.id))];
    // 重複動作優先取同一課表項，跨日項目取上場最後一項。清空也是上次的結果。
    const previousId = ids.includes(itemId) ? itemId : ids.at(-1);
    return rackPosition(session, previousId);
  }
  return null;
}

export const sessionItemExercise = (session, itemId) => session.plannedItems?.find(item => item.id === itemId)?.exercise
  ?? session.rows.find(row => row.itemId === itemId)?.exercise;

export function setRackPosition(session, itemId, value) {
  const exercise = sessionItemExercise(session, itemId);
  if (!exercise?.trackRack) throw new Error(t('找不到這次訓練的動作項目'));
  if (value !== null && !isRackPosition(value)) throw new Error(t('架位須為非負整數'));
  const rackPositions = { ...session.rackPositions, [itemId]: value };
  if (value === null) delete rackPositions[itemId];
  return { ...session, rackPositions };
}

function plannedItemSnapshot(state, program, item) {
  const exercise = clone(planExercise(state.exercises.find(entry => entry.id === item.exerciseId), item, state));
  const snapshot = { id: item.id, exercise, ...groupFields(item), sets: item.sets.map(set => ({ ...clone(set), rpe: null })) };
  if (exercise.unilateral && Object.hasOwn(item, 'sideRestSeconds')) snapshot.sideRestSeconds = item.sideRestSeconds;
  if (item.progression && program.progressionDefaults?.enabled !== false) {
    snapshot.progression = makeProgressionSnapshot(program.progressionDefaults, item.progression, exercise, state.profile);
    snapshot.progressionSince = item.progressionSince;
    const policy = cardBodyweightPolicy(exercise, item, state);
    if (policy) snapshot.bodyweightPolicy = policy;
  }
  return snapshot;
}

// 去掉目標 RPE 後的課表內容，用來找「自動清 RPE 的副本」是從哪一版來的。
export const clearedProgram = program => ({ defaults: program.progressionDefaults, days: program.days.map(d => ({ ...d,
  items: d.items.map(card => ({ ...card, sets: card.sets.map(set => ({ ...set, rpe: null })) })) })) });

function programsBeforeActivation(programs, day, plan) {
  if (!plan.progression) return null;
  const index = programs.findIndex(program => program.id === plan.progressionSince);
  if (index < 1) return null;
  const activation = programs[index];
  const sameCard = program => program?.days.find(entry => entry.day === day)?.items
    .find(card => card.id === plan.id && card.exerciseId === plan.exerciseId);
  const prior = sameCard(programs.slice(0, index).findLast(program => !program.autoClearedRpe && planIdOf(program) === planIdOf(activation)));
  if (!prior || prior.progression || activation.autoClearedRpe || sameCard(activation)?.progressionSince !== activation.id) return null;
  const older = new Set(programs.slice(0, index).map(program => program.id));
  // A workout opened before activation can be saved later as an RPE-cleared copy.
  // Only attribute such a copy to the old plan if every possible original predates activation.
  for (let i = index + 1; i < programs.length; i++) {
    if (!programs[i].autoClearedRpe) continue;
    const copy = clearedProgram(programs[i]);
    const originals = programs.slice(0, i).filter(p => !p.autoClearedRpe && sameProgressionConfig(clearedProgram(p), copy));
    if (originals.length && originals.every(p => older.has(p.id))) older.add(programs[i].id);
  }
  return older;
}

const LAYOFF_DAYS = 28;
const raisingActions = new Set(['increase', 'reps', 'matchActual', 'bodyweight']);
// P363：同一動作超過 4 週沒練（任一訓練日都算），先不提示加重；練完一次就恢復。
function pauseAfterLayoff(state, exerciseId, asOf, result, translate) {
  if (!result || !raisingActions.has(result.action)) return result;
  const since = addDays(asOf, -LAYOFF_DAYS);
  const trained = state.sessions.some(session => session.date >= since && session.date <= asOf &&
    session.rows.some(row => row.exercise.id === exerciseId && !row.warmup && rowStatus(row).done));
  return trained ? result : { ...result, action: 'hold', choices: [], reason: translate('超過 4 週沒練這個動作，練完一次再建議加重。') };
}

export function currentProgression(state, day, itemId, asOf, translate = sourceText) {
  assertDate(asOf);
  const program = activeProgressionProgram(currentProgram(state));
  const plan = program.days.find(entry => entry.day === day)?.items.find(item => item.id === itemId);
  if (!plan) return { item: null, session: null, result: null, ongoing: false };
  const item = plannedItemSnapshot(state, program, plan);
  if (program.progressionDefaults?.enabled === false) return { item, session: null, result: null, ongoing: false };
  const beforeActivation = programsBeforeActivation(state.programs, day, plan);
  let latest = null;
  const plans = sessionPlans(state), planId = planIdOf(program);
  for (const session of state.sessions) {
    if (plans(session) !== planId) continue;
    if (session.progressionPaused || session.lightDay || hasSwap(session, itemId) || session.day !== day || session.date > asOf || (latest && session.date < latest.date) || !hasProgressionRecord(session)) continue;
    if (isWalk(item.exercise.mode) && !session.rows.some(row => row.itemId === itemId && isMainRow(row) && row.confirmed && rowMode(row) === item.exercise.mode && walkTarget(row) != null)) continue;
    if (beforeActivation || session.plannedItems.some(entry => entry.id === itemId && entry.exercise.id === plan.exerciseId)) latest = session;
  }
  const source = latest?.plannedItems.find(entry => entry.id === itemId && entry.exercise.id === plan.exerciseId);
  if (!source) return { item, session: null, result: null, ongoing: false };
  const ongoing = !!latest && !isProgressionSessionEnded(state.sessions, latest, asOf);
  const eligible = beforeActivation?.has(latest.programId) || sameProgressionPlan(source, item, state);
  const result = item.progression && !ongoing && eligible
    ? evaluateProgression(state.sessions, latest, itemId, translate, asOf, item.bodyweightPolicy ?? null, state, item, beforeActivation) : null;
  return { item, session: latest, result: pauseAfterLayoff(state, plan.exerciseId, asOf, result, translate), ongoing };
}

export function startSession(state, day, date, sessionId) {
  assertDate(date);
  const program = activeProgressionProgram(currentProgram(state));
  const planDay = program.days.find(entry => entry.day === day);
  if (!planDay) throw new Error(t('課表沒有這一天'));
  const plannedItems = planDay.items.map(item => plannedItemSnapshot(state, program, item));
  const reference = plannedItems.some(item => item.exercise.weightBasis === 'bodyweight') ? bodyweightAtDate(state, date, sessionId) : null;
  const rows = [];
  const dropIds = new Set();
  for (const item of plannedItems) for (const set of item.sets) {
    for (const parent of makeRows(item.exercise, item.id, set, false, [], reference)) {
      rows.push(parent);
      for (let i = 1; i <= (set.dropCount ?? 0); i++) {
        const drop = plannedDrop(parent, i, dropIds);
        rows.push(drop);
        dropIds.add(drop.id);
      }
    }
  }
  const session = { id: sessionId || id('session', state.sessions.map(entry => entry.id)), date, day, programId: program.id, planIncludesRpe: false, plannedItems, rows, rackPositions: {}, bodyweight: null, notes: '', manualDuration: null, counted: false, ended: false };
  if (program.progressionDefaults?.enabled === false) session.progressionPaused = true;
  const tracked = plannedItems.filter(item => item.exercise.trackRack);
  if (tracked.length) {
    const earlier = earlierSessions(state.sessions, session);
    session.rackPositions = Object.fromEntries(tracked.map(item => [item.id, previousRackPosition(earlier, item.exercise.id, item.id)])
      .filter(([, value]) => value !== null));
  }
  return session;
}

function extraSetRows(rows, exercise, itemId, reference, bodyweight) {
  const set = { id: id('extra-set', rows.map(row => row.setId)), warmup: false };
  return makeRows(exercise, itemId, set, true, rows.map(row => row.id), reference, bodyweight);
}

function repeatedValues(row, last) {
  const keys = usesBodyweightReference(row) ? ['value'] : ['value', 'weight', 'weightLb', 'weightUnit', 'inputWeightBasis', 'stockUnit'];
  return Object.fromEntries(keys.filter(key => last.actual[key] != null).map(key => [key, last.actual[key]]));
}

export function addSetToItem(session, itemId, state = { sessions: [] }) {
  const rows = session.rows;
  const plannedItems = session.plannedItems ?? [];
  const itemIndex = plannedItems.findIndex(item => item.id === itemId);
  const lastRow = rows.map(row => row.itemId).lastIndexOf(itemId);
  const exercise = plannedItems[itemIndex]?.exercise ?? rows[lastRow]?.exercise;
  if (!exercise) throw new Error(t('找不到這次訓練的動作項目'));

  let insertAt = lastRow + 1;
  if (lastRow < 0) {
    // 零組的課表項目也能加做，保持課表項目在記錄和週報中的順序。
    const earlierItems = new Set(plannedItems.slice(0, itemIndex).map(item => item.id));
    const next = rows.findIndex(row => !earlierItems.has(row.itemId));
    insertAt = next < 0 ? rows.length : next;
  }
  const reference = extraBodyweightReference(session, exercise, state);
  const mode = session.cardMeasures?.[itemId]?.walkMode;
  const added = extraSetRows(rows, exercise, itemId, reference, session.bodyweight).map(row => {
    if (mode) row.actual.walkMode = mode;
    // 帶入同一張卡、同一側上一組的重量與次數；RPE 留空。
    const last = rows.findLast(entry => entry.itemId === itemId && entry.side === row.side && isMainRow(entry) && !entry.warmup && !entry.plannedWarmup);
    return last && rowMode(last) === rowMode(row) ? updateRow(row, repeatedValues(row, last), false) : row;
  });
  return { ...session, rows: [...rows.slice(0, insertAt), ...added, ...rows.slice(insertAt)] };
}

// 確認過一次就算開始；之後取消勾選也不變。
export const everConfirmed = row => row.confirmed || row.confirmedAt || row.confirmedBeforeTracking;

// P305：只移除還沒確認過的加做組（單側左右一起移除）。
export function removeExtraSet(session, rowId) {
  const row = session.rows.find(entry => entry.id === rowId);
  if (!row?.added || isSwapped(row)) return session;
  const group = session.rows.filter(entry => entry.itemId === row.itemId && entry.setId === row.setId);
  if (group.some(everConfirmed)) return session;
  return { ...session, rows: session.rows.filter(entry => !group.includes(entry)) };
}

export function addExtraRows(session, exercise, count = 1, history = [], bodyweights = []) {
  if (!Number.isInteger(count) || count < 1) throw new Error(t('加做組數需為正整數'));
  const state = Array.isArray(history) ? { sessions: history, bodyweights } : history;
  const rows = [...session.rows];
  const itemId = id('extra-item', [...(session.plannedItems ?? []).map(item => item.id), ...rows.map(row => row.itemId)]);
  const reference = extraBodyweightReference(session, exercise, state);
  const catalog = state.exercises ? state : undefined;
  const equipment = newCardEquipment(exercise, catalog);
  const snapshot = usesKettlebell(equipment) ? planExercise(exercise, equipment, catalog)
    : state.exercises ? planExercise(exercise, {}, state) : withDumbbellZone(exercise);
  for (let index = 0; index < count; index++) {
    rows.push(...extraSetRows(rows, snapshot, itemId, reference, session.bodyweight));
  }
  const next = { ...session, rows };
  if (!exercise.trackRack) return next;
  const previous = previousRackPosition(earlierSessions(state.sessions, session), exercise.id, itemId);
  return setRackPosition(next, itemId, previous);
}

// 可以改做的列：還沒開始的計畫組，含它的左右側與遞減段。
export function swappableRows(session, itemId) {
  const rows = session.rows.filter(row => row.itemId === itemId && !row.added && !isReplaced(row));
  const started = new Set(rows.filter(everConfirmed).map(row => row.setId));
  return rows.filter(row => !started.has(row.setId));
}

export function swapExercise(session, itemId, exercise, state) {
  if (session.ended || groupMembership(session.plannedItems).has(itemId)) return session;
  const replaced = swappableRows(session, itemId);
  const main = replaced.filter(row => isMainRow(row) && !row.warmup);
  const sets = [...new Set(main.map(row => row.setId))];
  if (!sets.length) return session;
  const next = addExtraRows(session, exercise, sets.length, state);
  const known = new Set(session.rows), marked = new Set(replaced);
  const added = next.rows.filter(row => !known.has(row)).map(row => ({ ...row, replaces: itemId }));
  const swapId = added[0].itemId;
  const rows = session.rows.map(row => marked.has(row) ? { ...row, replacedBy: swapId } : row);
  rows.splice(rows.findLastIndex(row => row.itemId === itemId) + 1, 0, ...added);
  const result = { ...next, rows };
  // 上次沒有做過的組，先帶入原本的目標次數；重量留白。
  const previous = previousExercise(state.sessions, result, added[0].exercise);
  const setIds = [...new Set(added.map(row => row.setId))];
  result.rows = rows.map(row => {
    if (row.itemId !== swapId || previous?.byRowId.has(row.id)) return row;
    const source = main.find(entry => entry.setId === sets[setIds.indexOf(row.setId)]);
    return source.exercise.mode === row.exercise.mode && filled(source.target.value)
      ? updateRow(row, { ...row.actual, value: source.target.value }, false) : row;
  });
  return result;
}

// 單一動作的當天備註，只屬於這一場的這張卡；空白就拿掉。
export function setMoveNote(session, itemId, note) {
  const { [itemId]: removed, ...rest } = session.moveNotes ?? {}, text = note.trim();
  const { moveNotes, ...next } = session;
  if (text) rest[itemId] = text;
  return Object.keys(rest).length ? { ...next, moveNotes: rest } : next;
}

// 這場留有當天備註的動作，依卡片順序。
export function notedMoves(session) {
  const moves = new Map([...session.rows.map(row => [row.itemId, row.exercise]), ...session.plannedItems.map(item => [item.id, item.exercise])]);
  return [...moves].filter(([itemId]) => session.moveNotes?.[itemId]).map(([itemId, exercise]) => ({ itemId, exercise, note: session.moveNotes[itemId] }));
}

export function canRevertSwap(session, swapId) {
  const rows = session.rows.filter(row => row.itemId === swapId);
  return !session.ended && rows.some(isSwapped) && !rows.some(everConfirmed);
}

export function revertSwap(session, swapId) {
  if (!canRevertSwap(session, swapId)) return session;
  const next = { ...session, rows: session.rows.filter(row => row.itemId !== swapId).map(row => {
    if (row.replacedBy !== swapId) return row;
    const { replacedBy, ...original } = row;
    return original;
  }) };
  for (const key of ['rackPositions', 'cardMeasures', 'moveNotes']) {
    if (!Object.hasOwn(session[key] ?? {}, swapId)) continue;
    const { [swapId]: removed, ...rest } = session[key];
    next[key] = rest;
    if (key !== 'rackPositions' && !Object.keys(rest).length) delete next[key];
  }
  return next;
}

export function rowStatus(row) {
  if (!row.confirmed || !filled(row.actual.value)) return { done: false, status: 'not-done' };
  const target = isWalk(row.exercise.mode) ? { ...row.target, value: walkTarget(row) } : row.target || emptyValues();
  if (isWalk(row.exercise.mode) && target.value == null) return { done: true, status: 'no-target' };
  const { weightBasis } = row.exercise;
  if (usesBodyweightReference(row)) {
    if (!filled(target.value)) return { done: true, status: 'no-target' };
    return { done: true, status: row.actual.value >= target.value ? 'met' : 'unmet' };
  }
  if ((weightBasis === 'assisted' || weightBasis === 'weighted') && !filled(row.actual.weight)) return { done: true, status: 'unknown-weight' };
  if (!filled(target.value) && !filled(target.weight)) return { done: true, status: 'no-target' };
  const interpretation = weightInterpretation(row.exercise, row.actual);
  if (filled(target.weight) && interpretation.effectiveWeight === null) return { done: true, status: 'unknown-weight' };
  const metValue = !filled(target.value) || row.actual.value >= target.value;
  const metWeight = !filled(target.weight) || (weightBasis === 'assisted'
    ? interpretation.effectiveWeight <= target.weight : interpretation.effectiveWeight >= target.weight);
  return { done: true, status: metValue && metWeight ? 'met' : 'unmet' };
}

function programSets(program) {
  return program.days.flatMap(day => day.items.flatMap(item => item.sets));
}

export function saveSession(state, session) {
  const index = state.sessions.findIndex(entry => entry.id === session.id);
  const wasCounted = index >= 0 && state.sessions[index].counted;
  if (!wasCounted && !session.rows.some(row => isMainRow(row) && rowStatus(row).done)) return state;
  const saved = { ...clone(session), counted: true };
  const sourceDay = state.programs.find(p => p.id === saved.programId)?.days.find(d => d.day === saved.day);
  for (const item of saved.plannedItems) {
    const confirmed = saved.rows.some(row => isMainRow(row) && row.itemId === item.id && !row.added && !row.plannedWarmup && !row.warmup && row.confirmed);
    const previous = state.sessions[index]?.plannedItems.find(p => p.id === item.id);
    if (!confirmed && !previous?.bodyweightPolicy) delete item.bodyweightPolicy;
    if (confirmed && !item.bodyweightPolicy && item.progression &&
        !state.sessions[index]?.rows.some(row => isMainRow(row) && row.itemId === item.id && !row.added && !row.warmup && row.confirmed)) {
      const card = sourceDay?.items.find(p => p.id === item.id);
      const policy = card && cardBodyweightPolicy(item.exercise, card, state.exercises);
      if (policy) item.bodyweightPolicy = policy;
    }
  }
  let { programs, currentProgramId } = state;
  if (wasCounted) {
    saved.programId = state.sessions[index].programId;
  } else if (session.planIncludesRpe === false) {
    const source = programs.find(program => program.id === session.programId);
    if (!source) throw new Error(t('訓練引用不存在的課表版本'));
    if (programSets(source).some(set => filled(set.rpe))) {
      // 既有版本仍被歷史引用；另存新版本讓舊客戶端也能逐組核對本場快照。
      const program = clone(source);
      program.id = nextProgramId(programs);
      program.effectiveDate = session.date;
      program.autoClearedRpe = true;
      for (const set of programSets(program)) set.rpe = null;
      saved.programId = program.id;
      programs = [...programs, program];
      if (currentProgramId === source.id) currentProgramId = program.id;
    }
  }
  const sessions = [...state.sessions];
  if (index < 0) sessions.push(saved);
  else sessions[index] = saved;
  const hasSetRack = saved.plannedItems.some(item => item.exercise.setRack) ||
    saved.rows.some(row => row.exercise.setRack || Object.hasOwn(row.actual, 'rackPosition') || Object.hasOwn(row.target, 'rackPosition'));
  const hasMachineLb = saved.plannedItems?.some(item => item.exercise.machineUnit === 'lb') ||
    saved.rows.some(row => row.exercise.machineUnit === 'lb' || row.target.weightUnit === 'lb' || row.actual.weightUnit === 'lb');
  const usesNewRules = saved.lightDay || saved.plannedItems.some(item => item.progression?.version === 2);
  const hasBodyweightPolicy = saved.plannedItems.some(item => item.bodyweightPolicy) ||
    saved.rows.some(row => row.actual.inputWeightBasis === 'weighted' || row.target.inputWeightBasis === 'weighted');
  const needsNewEquipment = move => move.specialBarWeight != null || isEarlySeedOrigin(move.id, move.equipmentOrigin);
  const hasNewEquipment = saved.plannedItems.some(item => needsNewEquipment(item.exercise)) || saved.rows.some(row => needsNewEquipment(row.exercise));
  const hasCardEquipment = saved.rows.some(row => row.exercise.loadEquipment) || saved.plannedItems.some(item => item.exercise.loadEquipment);
  const hasKettlebellStock = saved.plannedItems.some(item => item.progression?.equipment.kind === 'machine' && item.progression.equipment.weights?.length);
  const hasTrainingGroups = saved.plannedItems.some(item => item.group || Object.hasOwn(item, 'sideRestSeconds') || item.sets.some(set => Object.hasOwn(set, 'dropCount'))) ||
    saved.rows.some(row => !isMainRow(row) || Object.hasOwn(row.exercise, 'sideRestSeconds'));
  const usesCardMeasures = saved.cardMeasures || saved.regrouped || saved.dropPlan || saved.rows.some(row => row.actual.walkMode || row.actual.stockUnit);
  const schemaVersion = Math.max(state.schemaVersion, usesCardMeasures ? CARD_MEASURES_VERSION : 0, hasCardEquipment ? EQUIPMENT_VERSION : 0, hasKettlebellStock ? KETTLEBELL_VERSION : 0, hasTrainingGroups ? TRAINING_GROUP_VERSION : 0, hasNewEquipment ? BAR_AND_ORIGIN_VERSION : 0, hasSetRack ? 7 : 0, hasMachineLb ? NATIVE_MACHINE_POUNDS_VERSION : 0,
    usesNewRules ? MULTI_STEP_VERSION : 0, hasBodyweightPolicy ? BODYWEIGHT_PROGRESSION_VERSION : 0, saved.rows.some(isReplaced) ? SWAP_VERSION : 0, saved.moveNotes ? MOVE_NOTES_VERSION : 0);
  return { ...state, programs, currentProgramId, sessions, schemaVersion,
    progress: wasCounted ? state.progress : { lastDay: session.day, lastSessionId: session.id } };
}

export function deleteSession(state, sessionId) {
  const sessions = state.sessions.filter(session => session.id !== sessionId);
  if (sessions.length === state.sessions.length) return state;
  if (state.progress.lastSessionId !== sessionId) return { ...state, sessions };
  // saveSession 首次計次時才追加場次，補登的舊日期也保留建立順序。
  const last = sessions.at(-1);
  return { ...state, sessions, progress: { lastDay: last?.day ?? null, lastSessionId: last?.id ?? null } };
}

// 放回剛刪除的場次。before 是刪除前的資料，用來找回原本的順序與排程進度。
export function restoreSession(state, session, before) {
  if (state.sessions.some(entry => entry.id === session.id)) return state;
  const index = before.sessions.findIndex(entry => entry.id === session.id);
  const original = before.sessions[index];
  if (!original) return state;
  const earlier = new Set(before.sessions.slice(0, index).map(entry => entry.id));
  const position = state.sessions.findLastIndex(entry => earlier.has(entry.id)) + 1;
  const sessions = [...state.sessions.slice(0, position), original, ...state.sessions.slice(position)];
  // 刪除後又完成別場時，排程進度以新的那場為準。
  const removed = deleteSession(before, session.id);
  const unchanged = JSON.stringify(state.progress) === JSON.stringify(removed.progress);
  return { ...state, sessions, progress: unchanged ? before.progress : state.progress };
}

// 圖表點開後刪除的一筆：只清掉這幾組，同場其他組照舊；沒有其他完成的組就整場刪除。
export function deleteRecordedRows(state, sessionId, rowIds) {
  const session = state.sessions.find(entry => entry.id === sessionId), removed = new Set(rowIds);
  if (!session?.rows.some(row => removed.has(row.id))) return state;
  const clear = row => {
    const { confirmedBeforeTracking, ...cleared } = updateRow(row, { value: null, weight: null, rpe: null }, false);
    delete cleared.actual.otherWalkValue;
    return { ...cleared, confirmedAt: null, failed: false };
  };
  let rows = session.rows.map(row => removed.has(row.id) ? clear(row) : row);
  const done = rows.filter(row => isMainRow(row) && !row.warmup && !row.plannedWarmup && rowStatus(row).done);
  if (!done.length) return deleteSession(state, sessionId);
  // 正式組都刪掉的動作，熱身組也一起清掉。
  const cards = new Set(session.rows.filter(row => removed.has(row.id)).map(row => row.itemId)), kept = new Set(done.map(row => row.itemId));
  rows = rows.map(row => cards.has(row.itemId) && !kept.has(row.itemId) && everConfirmed(row) ? clear(row) : row);
  return { ...state, sessions: state.sessions.map(entry => entry === session ? { ...session, rows } : entry) };
}

// 復原上面的刪除；那場之後又改過就回傳原狀態。
export function restoreRecordedRows(state, sessionId, before, after) {
  const find = source => source.sessions.find(entry => entry.id === sessionId);
  const original = find(before), left = find(after);
  if (!left) return restoreSession(state, original, before);
  const current = find(state);
  if (JSON.stringify(current) !== JSON.stringify(left)) return state;
  return { ...state, sessions: state.sessions.map(entry => entry === current ? original : entry) };
}

export function previousExercise(sessions, current, exercise) {
  const earlier = earlierSessions(sessions, current);
  const matches = row => isMainRow(row) && !row.warmup && row.exercise.id === exercise.id &&
    (row.exercise.mode === exercise.mode || isWalk(row.exercise.mode) && isWalk(exercise.mode)) &&
    (row.exercise.weightBasis === exercise.weightBasis ||
      [row.exercise.weightBasis, exercise.weightBasis].includes('added') && ['added','assisted','weighted','bodyweight'].includes(row.exercise.weightBasis) && ['added','assisted','weighted','bodyweight'].includes(exercise.weightBasis)) &&
    row.exercise.loadEquipment?.id === exercise.loadEquipment?.id;
  function compatible(row, source) {
    if (rowMode(row) !== rowMode(source)) return false;
    const target = interpretedRow(row), previous = interpretedRow(source);
    if (target.exercise.weightBasis !== previous.exercise.weightBasis && !(row.exercise.weightBasis === 'added' && source.exercise.weightBasis === 'added')) return false;
    const unit = row.confirmed || row.actual.weight != null && physicalStock(row.exercise) ? inputWeightUnit(row.exercise, row.actual)
      : current.cardMeasures?.[row.itemId]?.weightUnit ?? (row.exercise.weightBasis === 'dumbbell' ? snapshotDumbbellZone(row.exercise) : row.exercise.externalUnit ?? row.exercise.machineUnit ?? 'kg');
    return unit === inputWeightUnit(source.exercise, source.actual);
  }
  for (let i = earlier.length - 1; i >= 0; i--) {
    const session = earlier[i];
    const formalRows = session.rows.filter(row => matches(row) && (exercise.weightBasis === 'added' || row.exercise.weightBasis !== 'added' || interpretedRow(row).exercise.weightBasis === exercise.weightBasis));
    const rows = formalRows.filter(row => rowStatus(row).done);
    if (!rows.length) continue;
    const byRowId = new Map();
    const currentDrops = dropsByParent(current.rows), previousDrops = dropsByParent(session.rows);
    // 每一側按正式列的原順序對應，保留中間沒做的空位，亦涵蓋重複動作與加做列。
    const currentRows = current.rows.filter(matches);
    for (const side of new Set(currentRows.map(row => row.side))) {
      const previous = formalRows.filter(row => row.side === side);
      currentRows.filter(row => row.side === side).forEach((row, index) => {
        const source = previous[index];
        if (source && rowStatus(source).done && compatible(row, source)) byRowId.set(row.id, source);
        if (source) {
          const priorChain = previousDrops.get(source.id);
          for (const drop of currentDrops.get(row.id) ?? []) {
            const last = priorChain?.find(entry => entry.dropIndex === drop.dropIndex);
            if (last && rowStatus(last).done && compatible(drop, last)) byRowId.set(drop.id, last);
          }
        }
      });
    }
    return { date: session.date, session, formalRows, rows, byRowId };
  }
  return null;
}

// 課表一張卡逐組對應的上次成績，取法和訓練中相同。set.id → 上次的列；左右分開時最多兩列。
export function previousPlanSets(sessions, item, exercise, date) {
  const sets = item.sets.filter(set => !set.warmup);
  const rows = sets.flatMap(set => makeRows(exercise, item.id, { id: set.id }, true).map(row => {
    // 只看單位是否相同，草稿裡還沒填好的數字不檢查。
    for (const key of ['weight', 'weightLb', 'weightUnit', 'stockUnit']) if (set[key] != null) row.actual[key] = set[key];
    return row;
  }));
  const previous = previousExercise(sessions, { id: null, date, rows }, exercise);
  return new Map(sets.map(set => [set.id, rows.filter(row => row.setId === set.id)
    .map(row => previous?.byRowId.get(row.id)).filter(Boolean)]));
}

export function formatWeight(exercise, kg, weightLb, inputUnit) {
  if (!filled(kg)) return '';
  if (inputUnit === 'lb' || snapshotDumbbellZone(exercise) === 'lb') {
    return `${dumbbellDisplayWeight(kg, 'lb', weightLb)} lb`;
  }
  return `${kg < 0 ? '−' + Math.abs(kg) : kg} kg`;
}

function exportWeightBasis(exercise) {
  const basis = weightBasisLabel(exercise);
  if (exercise.weightBasis === 'weighted' && exercise.externalUnit) return `${basis}（${exercise.externalUnit}）`;
  if (supportsMachineUnit(exercise) && exercise.machineUnit === 'lb') return `${basis}（lb）`;
  if (exercise.weightBasis === 'dumbbell' && ['kg', 'lb'].includes(exercise.recordedDumbbellUnit)) {
    return `${basis}（${exercise.recordedDumbbellUnit}）`;
  }
  return basis;
}

export function formatRow(row, planned = false, translate = sourceText, includeRpe = true) {
  const rawBasis = row.exercise.weightBasis;
  row = interpretedRow(row, planned);
  const values = planned ? row.target : row.actual;
  const withRpe = result => includeRpe ? translate('{result}＠{rpe}', { result, rpe: values.rpe ?? '' }) : result;
  const failed = !planned && row.failed && rowStatus(row).done;
  let value = filled(values.value)
    ? translate('{value} {unit}', { value: values.value, unit: translate(UNITS[row.exercise.mode]) })
    : translate(planned ? '主要數值未設' : '未填');
  if (failed) value = row.exercise.mode === 'reps'
    ? translate('{value}（第 {rep} 下失敗）', { value: values.value, rep: values.value + 1 })
    : translate('{value}（失敗）', { value });
  const interpretation = weightInterpretation(row.exercise, values);
  const weight = values.weight < 0 ? `−${Math.abs(values.weight)}` : values.weight;
  if (!planned && rawBasis !== 'added' && usesBodyweightReference(row) && filled(weight)) {
    const load = translate('徒手 {weight} kg', { weight });
    return withRpe(`${load} × ${value}`);
  }
  const basis = row.exercise.weightBasis;
  const loadUnit = values.weightUnit ?? 'kg';
  let weightLabel = formatWeight(row.exercise, values.weight, values.weightLb);
  if (physicalStock(row.exercise) && values.weight != null) {
    const original = originalStockWeight(row.exercise, values);
    weightLabel = usesKettlebell(row.exercise) ? translate(weightBasisLabel(row.exercise)) + ' ' + original : original;
  }
  if (['machine', 'assisted', 'weighted'].includes(basis) && !physicalStock(row.exercise)) {
    weightLabel = translate('{label} {weight} {unit}', {
      label: translate(rawBasis === 'added' && basis === 'weighted' ? '外加' : weightBasisLabel(row.exercise)), weight: loadUnit === 'lb' ? values.weightLb : weight, unit: loadUnit,
    });
  }
  const load = interpretation.loadKind === 'bodyweight' ? translate('徒手') : filled(weight) ? weightLabel : translate(planned ? '重量未設' : '重量未填');
  const showWeight = row.exercise.mode !== 'time' && !(planned && row.exercise.weightBasis === 'bodyweight' && !filled(values.weight));
  return withRpe(showWeight ? `${load} × ${value}` : value);
}

const fraction = row => row.exercise.unilateral ? 0.5 : 1;
const plannedWarmup = row => row.plannedWarmup ?? row.warmup;

export function sessionSummary(session) {
  return session.rows.reduce((summary, row) => {
    if (!isMainRow(row) || isReplaced(row)) return summary;
    const amount = fraction(row);
    const status = rowStatus(row);
    if (isPlannedRow(row) && !plannedWarmup(row)) {
      summary.planned += amount;
      if (!status.done || row.warmup) summary.incomplete += amount;
    }
    if (status.done && !row.warmup) {
      summary.actual += amount;
      if (!isPlannedRow(row)) summary.added += amount;
      if (status.status === 'unmet') summary.unmet += amount;
    }
    return summary;
  }, { planned: 0, actual: 0, incomplete: 0, unmet: 0, added: 0 });
}

export function sessionDuration(session) {
  if (session.manualDuration != null) return session.manualDuration;
  let first = Infinity, last = -Infinity, count = 0;
  for (const row of session.rows) {
    if (!row.confirmedAt) continue;
    const time = Date.parse(row.confirmedAt);
    first = Math.min(first, time);
    last = Math.max(last, time);
    count++;
  }
  return count < 2 ? null : Math.round((last - first) / 60000);
}

export function endSummary(sessions, session, seeds = []) {
  if (!session.counted) return null;
  const totals = sessionSummary(session);
  const records = personalRecords(sessions, seeds).get(session.id);
  return {
    ...totals, completed: totals.planned - totals.incomplete,
    duration: sessionDuration(session), bodyweight: session.bodyweight || null,
    prRows: session.rows.filter(row => records?.has(row.id)),
  };
}

function rpeSummary(rows) {
  const values = rows.filter(row => rowStatus(row).done && !row.warmup && filled(row.actual.rpe)).map(row => row.actual.rpe);
  return { average: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null, count: values.length };
}

export function performanceGroup(exercise, side) {
  const group = [exercise.id, exercise.mode, exercise.weightBasis, side];
  if (exercise.loadEquipment) group.push(exercise.loadEquipment.id);
  return group;
}

// 回傳本列是否超越既有最佳。第一次可比較的成績只建立基準。
function recordBestSet(best, row, groupForRow) {
  if (!isMainRow(row) || row.warmup || !rowStatus(row).done) return false;
  if (rowMode(row) !== row.exercise.mode) row = { ...row, exercise: { ...row.exercise, mode: rowMode(row) } };
  const { loadKind, effectiveWeight } = weightInterpretation(row.exercise, row.actual);
  if (effectiveWeight === null) return false;
  const { id: exerciseId, name, mode, weightBasis } = row.exercise;
  const group = performanceGroup(row.exercise, row.side);
  if (inputWeightUnit(row.exercise, row.actual) === 'lb') group.push('lb');
  const key = JSON.stringify(groupForRow ? groupForRow(row) : group);
  const previous = best.get(key);
  if (previous) {
    const worseLoad = weightBasis === 'assisted' ? effectiveWeight > previous.weight : effectiveWeight < previous.weight;
    if (worseLoad || (effectiveWeight === previous.weight && row.actual.value <= previous.row.actual.value)) return false;
  }
  best.set(key, { exerciseId, name, mode, weightBasis, side: row.side, loadKind, row, weight: effectiveWeight });
  return previous ? key : null;
}

export function bestResults(rows, groupForRow) {
  const best = new Map();
  for (const row of rows) recordBestSet(best, row, groupForRow);
  return [...best.values()].map(({ weight, ...result }) => ({ ...result, row: clone(result.row) }));
}

// 已計次的訓練由舊到新；同一天依原本順序。
export const countedByDate = sessions => sessions.filter(session => session.counted).sort((a, b) => a.date.localeCompare(b.date));

// seeds：已封存的歷來最佳組（P312），先建立基準再比較現存訓練。
export function personalRecords(sessions, seeds = []) {
  const best = new Map();
  for (const row of seeds) recordBestSet(best, interpretedRow(row));
  const records = new Map();
  for (const session of countedByDate(sessions)) {
    const marked = new Set();
    // P346：第一次練的那場只建立基準，不標 PR。
    const known = new Set(best.keys());
    for (const row of session.rows) {
      const key = recordBestSet(best, interpretedRow(row));
      if (key && known.has(key)) marked.add(row.id);
    }
    records.set(session.id, marked);
  }
  return records;
}
// 整份資料的個人紀錄，含已封存的基準。
export const allRecords = state => personalRecords(state.sessions, archivedRecordRows(state));

// 各比較口徑的歷來最佳組，回傳原始（未經判讀）的組，供封存後繼續當作 PR 基準。
export function recordRows(sessions, seeds = []) {
  const best = new Map();
  const raw = new Map();
  // 組 id 只在同一場內唯一，另給比較用的序號才能找回原始組。
  const visit = row => { const tag = `record-${raw.size}`; raw.set(tag, row); recordBestSet(best, interpretedRow({ ...row, id: tag })); };
  seeds.forEach(visit);
  for (const session of countedByDate(sessions)) session.rows.forEach(visit);
  return [...best.values()].map(entry => clone(raw.get(entry.row.id)));
}

// 同一動作在課表出現兩次時才寫是第幾項。
export function recordSetPosition(session, row, translate = sourceText) {
  const rows = session.rows.filter(entry => isFormalRow(entry) && entry.exercise.id === row.exercise.id);
  const items = [...new Set(rows.map(entry => entry.itemId))];
  const sets = [...new Set(rows.filter(entry => entry.itemId === row.itemId).map(entry => entry.setId))];
  const item = items.length > 1 ? `${translate('項目 {number}', { number: items.indexOf(row.itemId) + 1 })} · ` : '';
  const setKey = row.side === 'left' ? '第 {number} 組左' : row.side === 'right' ? '第 {number} 組右' : '第 {number} 組';
  const set = translate(setKey, { number: sets.indexOf(row.setId) + 1 });
  return `${item}${set}${isSwapped(row) ? translate('（改做）') : row.added ? translate('（加做）') : ''}`;
}
export function recordSetLabel(session, row, translate = sourceText) {
  return `${displayExerciseName(row.exercise, translate)} · ${recordSetPosition(session, row, translate)}`;
}

export function statistics(sessions) {
  const rows = sessions.flatMap(session => session.rows).filter(row => isMainRow(row) && !isReplaced(row) && (!row.warmup || (!row.added && !plannedWarmup(row))));
  const done = rows.filter(row => !row.warmup && rowStatus(row).done);
  const muscleGroups = new Map();
  const sideGroups = new Map();
  for (const row of rows) {
    if (!muscleGroups.has(row.exercise.muscle)) muscleGroups.set(row.exercise.muscle, []);
    muscleGroups.get(row.exercise.muscle).push(row);
    if (row.exercise.unilateral) {
      // 每個曾出現的單側動作都預留左右列，避免把未確認的一側藏起來。
      for (const side of ['left', 'right']) {
        const key = JSON.stringify(performanceGroup(row.exercise, side));
        if (!sideGroups.has(key)) sideGroups.set(key, { exercise: row.exercise, side, rows: [] });
        if (row.side === side) sideGroups.get(key).rows.push(row);
      }
    }
  }
  return {
    sets: done.reduce((sum, row) => sum + fraction(row), 0),
    rpe: rpeSummary(rows),
    muscles: [...muscleGroups].map(([muscle, group]) => ({
      muscle,
      planned: group.filter(row => isPlannedRow(row) && !plannedWarmup(row)).reduce((sum, row) => sum + fraction(row), 0),
      sets: group.filter(row => !row.warmup && rowStatus(row).done).reduce((sum, row) => sum + fraction(row), 0),
      rpe: rpeSummary(group),
    })),
    sides: [...sideGroups.values()].map(({ exercise, side, rows: group }) => ({
      exerciseId: exercise.id, name: exercise.name, mode: exercise.mode, weightBasis: exercise.weightBasis, side,
      basisLabel: weightBasisLabel(exercise),
      sets: group.filter(row => !row.warmup && rowStatus(row).done).length, rpe: rpeSummary(group), best: bestResults(group),
    })),
    best: bestResults(rows),
  };
}

export function muscleIntervals(sessions) {
  const dates = new Map();
  for (const session of sessions) {
    for (const row of session.rows) {
      if (!isMainRow(row) || row.warmup || !rowStatus(row).done) continue;
      const key = JSON.stringify([session.date, row.exercise.muscle]);
      dates.set(key, { date: session.date, muscle: row.exercise.muscle });
    }
  }
  const last = new Map();
  return [...dates.values()].sort((a, b) => a.date.localeCompare(b.date) || MUSCLES.indexOf(a.muscle) - MUSCLES.indexOf(b.muscle)).map(entry => {
    const previous = last.get(entry.muscle);
    const days = previous ? (new Date(`${entry.date}T00:00:00Z`) - new Date(`${previous}T00:00:00Z`)) / 86400000 : null;
    last.set(entry.muscle, entry.date);
    return { ...entry, days };
  });
}

// 某一天結束時的課表；給 planId 就只看那一份。
export function programAt(state, date, planId = null) {
  const own = state.programs.filter(program => !program.autoClearedRpe && (planId === null || planIdOf(program) === planId));
  return own.findLast(program => program.effectiveDate <= date) ?? own[0] ?? currentProgram(state);
}

// 過去的週用那一週練最多次的那份課表（次數相同用後練的），沒練就用該週結束時的；
// 本週、以及早於封存界線（舊版本已清理）的週用目前課表。sessions 是該週的訓練，由舊到新。
export function weekProgram(state, sessions, end, asOf) {
  if (asOf <= end || state.archive && end < state.archive.before) return currentProgram(state);
  if (!hasPlans(state) || !sessions.length) return programAt(state, end);
  const trained = sessions.map(sessionPlans(state)), counts = new Map();
  for (const id of trained) counts.set(id, (counts.get(id) ?? 0) + 1);
  return programAt(state, end, trained.findLast(id => counts.get(id) === Math.max(...counts.values())));
}

export function weeklySummary(state, date, asOf) {
  assertDate(asOf);
  const start = weekStart(date);
  const end = addDays(start, 6);
  const sessions = countedByDate(state.sessions.filter(session => session.date >= start && session.date <= end && session.date <= asOf));
  const program = weekProgram(state, sessions, end, asOf);
  const plans = sessionPlans(state);
  // 次數只算採用的那份課表；同一週也用了別份，另外列出場數。
  const planId = planIdOf(program), own = sessions.filter(session => plans(session) === planId), others = new Map();
  for (const session of sessions) if (plans(session) !== planId) others.set(plans(session), (others.get(plans(session)) ?? 0) + 1);
  const doneDays = new Set(own.map(session => session.day));
  const missingDays = program.days.filter(day => !doneDays.has(day.day)).map(day => day.day);
  const missingSessions = missingDays.map(day => startSession({ ...state, currentProgramId: program.id }, day, start, `missing-day-${day}`));
  const totals = [...sessions, ...missingSessions].map(sessionSummary).reduce((total, entry) => {
    for (const key of ['planned', 'actual', 'incomplete', 'unmet', 'added']) total[key] += entry[key];
    return total;
  }, { planned: 0, actual: 0, incomplete: 0, unmet: 0, added: 0 });
  return {
    ...totals, start, end, asOf, actualCount: own.length, expectedCount: program.days.length, planId,
    otherPlans: [...others].map(([id, count]) => ({ planId: id, count })),
    missingDays, nextDay: nextDay(state), missingLabel: asOf > end ? '本週沒做' : '本週尚未做',
    sessions, missingSessions,
    changes: state.programs.filter((entry, index) => index > 0 && entry.autoClearedRpe !== true
      && entry.effectiveDate >= start && entry.effectiveDate <= end && entry.effectiveDate <= asOf),
    stats: statistics([...sessions, ...missingSessions]),
    intervals: muscleIntervals(state.sessions).filter(entry => entry.date >= start && entry.date <= end && entry.date <= asOf),
  };
}

function markdownText(value) {
  return String(value ?? '').replaceAll('\\', '\\\\').replaceAll('|', '\\|').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\r\n', '\n').replaceAll('\n', '<br>');
}

function planTargetText(move, set) {
  let text = Number.isFinite(set.value) && set.value >= 0 ? `${set.value} ${UNITS[move.mode]}` : '未設定';
  const usesWeight = move.mode !== 'time' && move.weightBasis !== 'bodyweight';
  if (usesWeight || filled(set.weight)) {
    const signed = usesWeight && move.weightBasis === 'added';
    let weight = signed ? '徒手' : '未設定';
    if (Number.isFinite(set.weight) && (signed || set.weight >= 0)) {
      const load = physicalStock(move) && set.stockUnit ? originalStockWeight(move,set) : usesWeight ? formatWeight(move, Math.abs(set.weight), set.weightLb, set.weightUnit) : `${set.weight} kg`;
      weight = signed ? (set.weight < 0 ? '輔助 ' + load : set.weight > 0 ? '外加 ' + load : '徒手') : load;
    }
    text += usesWeight ? ` @ ${weight}` : `（原重量目標 ${weight}）`;
  }
  if (supportsSetRack(move)) text += isRackPosition(set.rackPosition) ? `，槓位 ${set.rackPosition} 孔` : '，槓位未設定';
  return text;
}

function planSetText(move, sets) {
  if (!sets.length) return '尚未設定正式組數';
  const groups = [];
  for (const [index, set] of sets.entries()) {
    const text = planTargetText(move, set);
    const previous = groups.at(-1);
    if (previous?.text === text) previous.end = index + 1;
    else groups.push({ start: index + 1, end: index + 1, text });
  }
  if (groups.length === 1) return `${sets.length} 組 × ${groups[0].text}`;
  return groups.map(({ start, end, text }) => `第 ${start === end ? start : `${start}–${end}`} 組 ${text}`).join('；');
}

function exportGroupTitle({ name, letter, head, members }) {
  const trap = members.length === 3 && head.transitionSeconds === 0 ? 'trap set，' : '';
  return `${name} ${letter}（${trap}組內 ${head.transitionSeconds} 秒、輪間 ${head.roundRestSeconds} 秒）`;
}

export function exportPlan(state, { days = currentProgram(state).days, draft = false } = {}) {
  const name = planTitle(state, activePlanId(state));
  const title = draft ? `課表草稿${name}（尚未儲存）` : `目前課表${name}（自 ${currentProgram(state).effectiveDate} 起）`;
  const lines = [`# ${title}`, '',
    `一週 ${days.length} 練，依序循環，不綁星期。重量依器材以 kg 或 lb 表示。課表不設定目標 RPE，RPE 於訓練當次記錄。`];
  const muscles = new Map();
  const exercises = new Map(state.exercises.map(move => [move.id, move]));
  for (const day of days) {
    const groups = groupMembership(day.items);
    lines.push('', `## ${trainingDayLabel(day.day, day.name)}`, '');
    if (!day.items.length) lines.push('尚未安排動作。');
    for (const [index, item] of day.items.entries()) {
      const move = planExercise(exercises.get(item.exerciseId), item, state);
      const sets = item.sets.filter(set => !set.warmup);
      // 課表每筆是左右共用的一組；開訓後拆成兩筆各 0.5 組，正式組數相同。
      muscles.set(move.muscle, (muscles.get(move.muscle) ?? 0) + sets.length);
      const labels = [move.muscle, MODES[move.mode], exportWeightBasis(move)];
      if (move.unilateral) labels.push('單側（左右各一筆）');
      const note = move.note?.trim();
      const group = groups.get(item.id), rest = effectiveRest(item, move, group);
      if (group && group.head.id === item.id) lines.push('', '**' + exportGroupTitle(group) + '**', '');
      const parts = [planSetText(move, sets)];
      if (!rest.grouped) parts.push('休息 ' + clockText(rest.set ?? DEFAULT_REST_SECONDS));
      if (move.unilateral) parts.push(`左右 ${rest.side} 秒`);
      sets.forEach((set, i) => { if (set.dropCount) parts.push(`第 ${i + 1} 組接遞減 ${set.dropCount} 段`); });
      if (note) parts.push('備註：' + markdownText(note));
      lines.push(`${index + 1}. ${group ? group.prefix + ' ' : ''}${markdownText(move.name)}（${labels.join('・')}）：${parts.join('；')}`);
    }
  }
  lines.push('', '## 每週計畫組數（依肌群）', '', '| 主要肌群 | 計畫組數 |', '|---|---:|');
  for (const [muscle, sets] of muscles) lines.push(`| ${markdownText(muscle)} | ${sets} |`);
  return lines.join('\n');
}

const sideLabel = side => side === 'left' ? '左' : side === 'right' ? '右' : '雙側';
function numberText(value) { return value === null ? '—' : Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2))); }
function rpeText(rpe) { return `${numberText(rpe.average)}（${rpe.count} 筆）`; }
function bestLoadLabel(result) {
  if (result.row.exercise.weightBasis === 'added' && interpretedRow(result.row).exercise.weightBasis === 'bodyweight') return '徒手';
  if (result.weightBasis === 'assisted' || result.weightBasis === 'weighted') return WEIGHT_BASES[result.weightBasis];
  if (result.row.actual.weight < 0) return '輔助';
  return result.loadKind === 'bodyweight' ? '徒手' : '加重';
}

function setTimeLines(session) {
  const times = setTimes(session);
  if (!hasSetTimes(times)) return [];
  return [`組間時間（打 ✓ 到下一個 ✓，含做下一組的時間，不是純休息）：${times.map(({ exercise, rest, gap, grouped, seconds }) =>
    `${markdownText(exercise.name)} ${[grouped ? '組合動作' : rest === null ? '' : `設定休 ${clockText(rest)}`, gap === null ? '' : `實際 ${clockText(gap)}`, `共花 ${Math.round(seconds / 60)} 分`].filter(Boolean).join('、')}`).join('；')}。`, ''];
}

function rowTable(session, plannedOnly = false) {
  const rows = session.rows.filter(isFormalRow);
  const drops = dropsByParent(session.rows);
  if (!rows.length) return ['無。'];
  const includePlanRpe = session.planIncludesRpe !== false;
  const planColumn = includePlanRpe ? '計畫（含目標 RPE）' : '計畫';
  const lines = [
    `| 動作／組 | 肌群 | 記錄方式／重量口徑 | 側別 | ${planColumn} | 實際（含 RPE） | 結果 |`,
    '|---|---|---|---|---|---|---|',
  ];
  const itemNumbers = new Map();
  const groups = groupMembership(session.plannedItems ?? []);
  const shownGroups = new Set();
  const setNumbers = new Map();
  const withSetRack = new Set(rows.filter(row => Object.hasOwn(row.target, 'rackPosition') || Object.hasOwn(row.actual, 'rackPosition')).map(row => row.itemId));
  for (const row of rows) {
    const group = groups.get(row.itemId);
    if (group && !shownGroups.has(group.head.id)) {
      lines.push(`| **${exportGroupTitle(group)}** | | | | | | |`);
      shownGroups.add(group.head.id);
    }
    const firstRow = !itemNumbers.has(row.itemId);
    if (firstRow) itemNumbers.set(row.itemId, itemNumbers.size + 1);
    const key = `${row.itemId}\u0000${row.setId}`;
    if (!setNumbers.has(key)) setNumbers.set(key, [...setNumbers.keys()].filter(value => value.startsWith(`${row.itemId}\u0000`)).length + 1);
    const status = rowStatus(row);
    let planned = isSwapped(row) ? `改做，原計畫 ${session.plannedItems.find(item => item.id === row.replaces).exercise.name}`
      : formatRow(row, true, sourceText, includePlanRpe);
    let actual = plannedOnly ? '—' : `${formatRow(row)}${!row.confirmed ? '（預填／未確認）' : ''}`;
    let rack = '';
    if (withSetRack.has(row.itemId)) {
      if (row.target.rackPosition != null) planned += `（架位 ${row.target.rackPosition}）`;
      if (!plannedOnly) actual += `（架位 ${rowRackPosition(session, row) ?? '—'}）`;
    } else if (!plannedOnly && firstRow && rackPosition(session, row.itemId) != null) {
      rack = `（架位 ${rackPosition(session, row.itemId)}）`;
    }
    if (!plannedOnly) for (const drop of drops.get(row.id) ?? []) {
      if (rowStatus(drop).done) actual += ' → 遞減 ' + formatRow(drop, false, sourceText, false);
    }
    const name = `${group ? group.prefix + ' ' : ''}${row.exercise.name}${rack}・項目 ${itemNumbers.get(row.itemId)} 第 ${setNumbers.get(key)} 組${isSwapped(row) ? '（改做）' : row.added ? '（加做）' : ''}${!row.added && !plannedWarmup(row) && row.warmup ? '（原計畫正式組未完成）' : ''}${!row.added && plannedWarmup(row) && !row.warmup ? '（原計畫熱身組）' : ''}`;
    lines.push(`| ${markdownText(name)} | ${markdownText(row.exercise.muscle)} | ${MODES[rowMode(row)]}／${exportWeightBasis(interpretedRow(row).exercise)} | ${sideLabel(row.side)} | ${markdownText(planned)} | ${markdownText(actual)} | ${plannedOnly ? '未完成' : STATUS_LABELS[status.status]} |`);
  }
  if (!plannedOnly) {
    const walking = rows.filter(row => row.side && isWalk(row.exercise.mode) && rowStatus(row).done);
    for (const left of walking.filter(row => row.side === 'left')) {
      const right=walking.find(row=>row.itemId===left.itemId && row.setId===left.setId && row.side==='right');
      if (!right || rowMode(left)===rowMode(right)) continue;
      lines.push('',`${markdownText(left.exercise.name)} · 第 ${setNumber(session.rows,left)} 組 左 ${markdownText(formatRow(left,false,sourceText,false))}／右 ${markdownText(formatRow(right,false,sourceText,false))}`);
    }
  }
  return lines;
}

function emptyPlannedItems(session, rackPositions = {}) {
  const groups = groupMembership(session.plannedItems ?? []);
  const reported = new Set(session.rows.filter(row => !row.warmup).map(row => groups.get(row.itemId)?.head.id));
  return (session.plannedItems || []).filter(item => !item.sets.length).map(item => {
    const group = groups.get(item.id);
    const heading = group && !reported.has(group.head.id) ? '**' + exportGroupTitle(group) + '**\n\n' : '';
    if (group) reported.add(group.head.id);
    const shownInTable = session.rows.some(row => row.itemId === item.id && !row.warmup);
    const rack = !shownInTable && Object.hasOwn(rackPositions, item.id) ? `／架位 ${rackPositions[item.id]}` : '';
    return `${heading}- ${group ? group.prefix + ' ' : ''}${markdownText(item.exercise.name)}（${markdownText(item.exercise.muscle)}／${MODES[item.exercise.mode]}／${exportWeightBasis(item.exercise)}${item.exercise.unilateral ? '／單側' : ''}${rack}）：尚未設定組數。`;
  });
}

// P362：同日以訓練中填的為準，先列手動紀錄再列已計次訓練。最後一筆用作當天的體重。
export function bodyweightEntries(state) {
  const manual = [...(state.bodyweights ?? [])].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const entries = manual.filter(entry => entry.value > 0).map(entry => ({ date: entry.date, value: entry.value, manualId: entry.id }));
  for (const session of state.sessions) {
    if (session.counted && session.bodyweight > 0) {
      entries.push({ date: session.date, value: session.bodyweight, sessionId: session.id });
    }
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date));
}

export function bodyweightPoints(state) {
  const daily = new Map();
  for (const entry of bodyweightEntries(state)) daily.set(entry.date, entry);
  return [...daily.values()];
}

export function weeklyBodyweights(state, start, end, asOf) {
  const cutoff = end < asOf ? end : asOf;
  const points = bodyweightPoints(state).filter(point => point.date <= cutoff);
  const week = points.filter(point => point.date >= start);
  const mean = week.length ? week.reduce((sum, point) => sum + point.value, 0) / week.length : null;
  return { latest: points.at(-1), count: week.length, average: mean === null ? null : Number(mean.toFixed(2)) };
}

// 有備用課表時，匯出要寫明是哪一份。
function planTitle(state, planId) {
  const plan = state.plans?.find(entry => entry.id === planId);
  return plan ? `「${markdownText(planName(state, plan))}」` : '';
}
function reportSessionLabel(state, session, sessions) {
  const sameDay = sessions.filter(other => other.date === session.date);
  const order = sameDay.length > 1 ? `（同日第 ${sameDay.indexOf(session) + 1} 場）` : '';
  return `${session.date} ${planTitle(state, sessionPlans(state)(session))}${trainingDayLabel(session.day, sessionDayName(state, session))}${order}`;
}

function weeklyBodyData(state, summary) {
  const lines = [];
  const { latest, count, average } = weeklyBodyweights(state, summary.start, summary.end, summary.asOf);
  if (latest) {
    const [, month, day] = latest.date.split('-');
    const latestDate = `${Number(month)}/${Number(day)}`;
    if (count) {
      lines.push(`本週體重：${latest.value} kg（${latestDate}，最近一筆）；本週共 ${count} 筆，平均 ${average} kg。`);
    } else {
      lines.push(`本週體重：無紀錄（最近一筆 ${latest.value} kg，${latestDate}）。`);
    }
  }
  for (const session of summary.sessions) {
    if (session.bodyweight > 0) lines.push(`- ${reportSessionLabel(state, session, summary.sessions)}：體重 ${session.bodyweight} kg`);
  }
  const hasNewLoad = [...summary.sessions, ...summary.missingSessions].some(session =>
    session.rows.some(row => !row.warmup && ['assisted', 'weighted'].includes(row.exercise.weightBasis)));
  const hasBodyweightRows = summary.sessions.some(session => session.rows.some(row => !row.warmup && usesBodyweightReference(row)));
  const signedNote = '增減重量以負數記輔助，留白代表徒手，不含體重。';
  let loadNote = hasNewLoad ? '機台輔助與額外負重依實際 kg／lb 記錄，留白代表重量未填。' + signedNote : signedNote;
  if (hasBodyweightRows) loadNote = '徒手動作的公斤數為記錄體重，依次數、秒數等主要數值比較表現。' + loadNote;
  if (lines.length) lines.unshift(summary.start === weekStart(summary.asOf) ? '## 身體資料' : '## 身體資料（目前資料）', '');
  return [...lines, loadNote, ''];
}

const progressionFields = {
  easyRpe: '立即升重 RPE', repeatRpe: '連續升重 RPE', holdRpe: '維持 RPE', successCount: '連續達標次數',
  failCount: '連續未完成次數', increment: '加重幅度', step: '器材級距', deloadMin: '降重比例下限',
  deloadMax: '降重比例上限', minReps: '次數下限', maxReps: '次數上限', topRpe: '升重 RPE',
  multiStepRpe: '多階加重 RPE 上限', maxSteps: '最多加重階數', preferredIncreasePct: '優先建議增幅上限', maxIncreasePct: '可選增幅上限',
};

function ruleDescription(item, catalog) {
  const range = item.progression.version === 2 && measuredRange(item.exercise, item.sets, { role: item.progression.rule.role,
    overrides: Object.fromEntries(item.progression.overridden.map(key => [key, item.progression.rule[key]])) }, catalog);
  const rule = { ...item.progression.rule, ...(range && !range.own ? { minReps: range.minReps, maxReps: range.maxReps } : {}) };
  const { overridden, equipment } = item.progression;
  if (item.exercise.mode !== 'reps') return !range ? '此記錄方式未設定次數進階規則。'
    : `輔助。每組 ${rule.minReps}–${rule.maxReps} ${range.unit}。全組完成且最高 RPE ≤ ${rule.topRpe} 時每次加 ${MEASURE_STEP} ${range.unit}，全組達上限才加重並回下限，超過 RPE 上限維持處方。換更重重量後 RPE 太高先回下限，下次仍太高就退回原重量。`;
  let bands = rule.role === 'main'
    ? `主項。全數完成且最高 RPE ≤ ${rule.easyRpe} 即升重，超過 ${rule.easyRpe} 至 ${rule.repeatRpe} 需連續 ${rule.successCount} 次，超過 ${rule.repeatRpe} 至 ${rule.holdRpe} 維持，更高則暫緩`
    : `輔助。每組 ${rule.minReps}–${rule.maxReps} 下，低於下限計未完成${item.progression.version === 2 ? '，課表次數低於下限時以課表次數判斷' : ''}。全組完成且最高 RPE ≤ ${rule.topRpe} 時，同重逐組依實做加 1 至上限。全組達上限並符合 RPE 條件連續 ${rule.successCount} 次才升重並回下限，超過 RPE 上限維持處方`;
  if (item.progression.version === 2 && !['assisted', 'bodyweight'].includes(equipment.kind)) {
    if (rule.maxSteps > 1) bands += `。負重為正且達加重條件、最高 RPE ≤ ${rule.multiStepRpe}，可選最多 ${rule.maxSteps} 階，優先總增幅 ≤${rule.preferredIncreasePct}%，可選至 ${rule.maxIncreasePct}%`;
    else bands += '。每次按設定幅度加重一次';
    if (rule.role === 'main' || overridden.includes('maxIncreasePct')) bands += `。下一級超過本卡上限 ${rule.maxIncreasePct}% 時須手選`;
    else bands += `。全組達標且只有超過全域上限 ${rule.maxIncreasePct}% 的重量時，預選第一格並回到每組 ${rule.minReps} 下`;
    bands += `。最小有效加幅 ${rule.increment / 2} ${equipment.unit}。所有正式組用同一較高負荷達標時，先採認實做重量`;
  }
  if (lowerBodyLoadPolicy(item, catalog) === 'prefer5kg') bands += '。深蹲或硬舉主項可配加 5 kg 且在優先增幅內時，一次達標優先加 5 kg，連續達標優先一般幅度';
  const sources = [];
  if (overridden.length) sources.push(`個別覆寫（${overridden.map(key => progressionFields[key]).join('、')}）`);
  if (!equipment.weights && supportsMachineUnit(item.exercise) && item.exercise.machineStep != null && !overridden.includes('step')) sources.push(item.exercise.loadEquipment ? '級距沿用本卡器材設定' : '級距沿用共用器材設定');
  const source = sources.length ? [...sources, '其餘沿用全域'].join('，') : '全域';
  const step = equipment.step ?? rule.step;
  const fail = `連續 ${rule.failCount} 次未完成`;
  if (unresolvedSpecialEquipment(item.exercise, catalog)) return '器材來源尚未確認，請手填重量。';
  if (unknownBarWeight(item.exercise, catalog)) return `${bands}。這支槓的自重尚未設定，請手填總重。`;
  if (missingMachineStep(item, catalog)) {
    if (item.exercise.loadEquipment || needsCardEquipment(item.exercise, catalog)) return `${bands}。請填寫這張卡的實際器材級距，才能建議升降重。`;
    return `${bands}。磅制器材級距未設定，暫無升降重量處方。規則來源：${source}。`;
  }
  if (item.bodyweightPolicy && ['bodyweight','assisted','added','weighted'].includes(equipment.kind)) {
    const options = [];
    if (item.bodyweightPolicy.rack) options.push('同孔達標可降一個實體孔位');
    if (item.bodyweightPolicy.load) options.push('徒手達標可預覽外加重量，確認後套用');
    if (item.bodyweightPolicy.availableAssistance) options.push('已確認可用輔助器材，徒手連續未完成可預覽輔助重量');
    return `${bands}。${options.join('，')}。體重只供紀錄。規則來源：${source}。`;
  }
  if (equipment.kind === 'bodyweight') {
    return `${bands}。徒手到頂維持，${fail}可減組。體重只供紀錄。規則來源：${source}。`;
  }
  if (equipment.kind === 'assisted') {
    return `${bands}。每格 ${step} ${equipment.unit}。進階減一格輔助，到 0 停止。${fail}增加一格輔助或減組。規則來源：${source}。`;
  }
  const stock = equipment.kind === 'dumbbell' ? '依單顆啞鈴清單選擇可用重量'
    : equipment.weights ? '依單顆壺鈴庫存選擇可用重量'
    : equipment.kind === 'barbell' ? '依槓架庫存選擇可配總重' : `器材級距 ${step} ${equipment.unit}`;
  if (equipment.kind === 'added') {
    return `${bands}。正值負重每次加 ${rule.increment} ${equipment.unit}，${stock}，${fail}則降 ${rule.deloadMin}–${rule.deloadMax}% 或減組。負值輔助每格 ${step} ${equipment.unit}，進階少一格輔助，至 0 維持，${fail}則多一格輔助或減組。規則來源：${source}。`;
  }
  return `${bands}。加重幅度 ${rule.increment} ${equipment.unit}，${stock}。${fail}則降 ${rule.deloadMin}–${rule.deloadMax}% 或減組。規則來源：${source}。`;
}

function progressionResultText(item, result) {
  if (result.action === 'light') return result.reason;
  const rpe = result.maxRpe == null ? '—' : result.maxRpe;
  const baseline = result.baseWeight == null ? '' : `；基準 ${result.baseWeight} ${result.unit}（${result.baseSource === 'actual' ? '依本次實際重量' : '依課表重量'}）`;
  const choices = result.choices.map(choice => {
    const text = choice.kind ? choice.label : `${choice.label}（${planSetText(item.exercise, choice.sets.filter(set => !set.warmup))}）`;
    const manual = choice.manual && choice.oversized ? '（手選）' : '';
    return text + manual + (choice.workSummary ? ' ' + choice.workSummary : '');
  });
  const text = `最高 RPE ${rpe}（${result.rpeCount}／${result.expectedRows} 筆），連續達標 ${result.successes ?? '—'} 次、未完成 ${result.failures ?? '—'} 次${baseline}。規則結果：${markdownText(result.reason)}${result.bodyweightNotice ? ' ' + markdownText(result.bodyweightNotice) : ''}${choices.length ? '。可選處方：' + markdownText(choices.join('；')) : ''}`;
  return text.replace(/。+(?=。)/g, '').replace(/。*$/, '。');
}

function weeklyProgression(state, summary) {
  const program = currentProgram(state);
  const cutoff = summary.asOf < summary.end ? summary.asOf : summary.end;
  const plans = sessionPlans(state);
  const lines = ['## 升降重規則與進度', '', `目前課表${planTitle(state, planIdOf(program))}自 ${program.effectiveDate} 起。訓練結果統計至 ${cutoff}。`,
    '逐組表依當次目標標記「未達標」。雙重漸進的連續未完成以區間下限、處方負荷及正式組確認狀態判定。', ''];
  const rules = new Map();
  if (program.progressionDefaults?.enabled === false) lines.push('目前全域升降重已關閉。訓練照常記錄。', '');
  function ruleNumber(item) {
    const text = `${ruleDescription(item, state)}規則格式 v${item.progression.version}。`;
    if (!rules.has(text)) rules.set(text, rules.size + 1);
    return `規則 ${rules.get(text)}`;
  }
  for (const day of program.days) {
    lines.push(`### ${trainingDayLabel(day.day, day.name)}・目前處方`, '');
    for (const [index, plan] of day.items.entries()) {
      const { item, session, result, ongoing } = currentProgression(state, day.day, plan.id, cutoff);
      const sets = item.sets.filter(set => !set.warmup);
      const title = `- ${index + 1}. ${markdownText(item.exercise.name)}：${planSetText(item.exercise, sets)}`;
      if (!item.progression) { lines.push(`${title}。升降重停用。`); continue; }
      const rule = ruleNumber(item);
      let detail = '尚無相符的已結束訓練。';
      if (session) {
        const outcome = result ? progressionResultText(item, result)
          : ongoing ? '進行中。' : '當時處方或器材與目前不同，需新的同配置訓練。';
        detail = `最近同項訓練 ${session.date}。${outcome}`;
      }
      lines.push(`${title}。生效${rule}。${detail}`);
    }
    lines.push('');
  }
  for (const session of summary.sessions) {
    lines.push(`### ${reportSessionLabel(state, session, summary.sessions)}・當時規則`, '');
    // 別份課表的訓練和那一份目前的版本比；那一份已刪除就不比。
    const own = planProgram(state, plans(session)), active = own === program;
    const currentDay = own?.days.find(day => day.day === session.day);
    const source = state.programs.find(entry => entry.id === session.programId);
    if (session.lightDay) lines.push('本場為輕量日，不計入升降重。', '');
    for (const [index, item] of session.plannedItems.entries()) {
      const removed = own && !currentDay?.items.some(entry => entry.id === item.id && entry.exerciseId === item.exercise.id);
      const title = `- 項目 ${index + 1} ${markdownText(item.exercise.name)}${removed ? active ? '（已從目前課表移除）' : '（已從那份課表移除）' : ''}：`;
      if (!item.progression) {
        const reason = session.progressionPaused ? '當時全域升降重已關閉。'
          : source?.progressionDefaults ? '當時未啟用升降重。' : '當時未記錄規則。';
        lines.push(title + reason);
        continue;
      }
      const result = evaluateProgression(state.sessions, session, item.id, sourceText, cutoff, undefined, state);
      if (!result) { lines.push(title + '這次沒有目前記法的正式組紀錄。'); continue; }
      lines.push(title + ruleNumber(item) + '。' + (result.action === 'ongoing' ? '進行中。' : progressionResultText(item, result)));
    }
    const swaps = new Map(session.rows.filter(isSwapped).map(row => [row.itemId, row]));
    for (const row of swaps.values()) lines.push(`- ${markdownText(row.exercise.name)}：改做，原計畫 ${markdownText(session.plannedItems.find(item => item.id === row.replaces).exercise.name)}，只列實績。`);
    const extras = new Set(session.rows.filter(row => row.added && !swaps.has(row.itemId) && !row.warmup && !session.plannedItems.some(item => item.id === row.itemId)).map(row => row.exercise.name));
    for (const name of extras) lines.push(`- ${markdownText(name)}：臨時加做，只列實績。`);
    lines.push('');
  }
  if (rules.size) {
    lines.push('### 生效規則明細', '');
    for (const [rule, number] of rules) lines.push(`- 規則 ${number}：${rule}`);
    lines.push('');
  }
  return lines;
}

export function exportWeekly(state, date, asOf) {
  const summary = weeklySummary(state, date, asOf);
  const plans = sessionPlans(state), weekPlan = planTitle(state, summary.planId);
  const otherPlans = summary.otherPlans.map(({ planId, count }) => `${planTitle(state, planId)}${count} 次`).join('、');
  const dayTitle = session => `${session.date} ${planTitle(state, plans(session))}${trainingDayLabel(session.day, sessionDayName(state, session))}${
    plans(session) === summary.planId && session.day > summary.expectedCount ? '（已從課表移除）' : ''}`;
  const hasRules = state.programs.some(program => program.progressionDefaults);
  const reportSessions = [...summary.sessions, ...summary.missingSessions];
  const reportMoves = reportSessions.flatMap(session => [
    ...session.rows.filter(row => !row.warmup).map(row => row.exercise),
    ...(session.plannedItems ?? []).filter(item => !item.sets.length).map(item => item.exercise),
  ]);
  const hasMachineLb = reportMoves.some(move => supportsMachineUnit(move) && move.machineUnit === 'lb') ||
    reportSessions.some(session => session.rows.some(row => !row.warmup && (row.target.weightUnit === 'lb' || row.actual.weightUnit === 'lb')));
  const hasLb = reportMoves.some(move => snapshotDumbbellZone(move) === 'lb');
  const lines = [
    '# 每週訓練記錄', '',
    hasMachineLb ? '重量單位：依各項器材標示 kg 或 lb' : hasLb ? '重量單位：磅啞鈴用 lb，其餘重量用 kg' : '重量單位：kg', '',
    ...(!hasRules ? [summary.sessions.length ? '升降重：目前未啟用。本週場次當時未記錄規則。' : '升降重：目前未啟用。', ''] : []),
    ...weeklyBodyData(state, summary),
    `## 本週 ${summary.start}～${summary.end}`, '',
    ...(asOf <= summary.end ? [`截至 ${asOf}。`, ''] : []),
    `${weekPlan}預計 ${summary.expectedCount} 次；實際 ${summary.actualCount}／${summary.expectedCount} 次。${otherPlans && `另外用其他課表練了：${otherPlans}。`}`,
    `依序訓練：${summary.sessions.length ? summary.sessions.map(dayTitle).join('、') : '無'}。`,
    `${weekPlan}${summary.missingLabel}：${summary.missingDays.length ? summary.missingSessions.map(session => trainingDayLabel(session.day, sessionDayName(state, session))).join('、') : '無'}。`,
    `下一個預設（目前）：${planTitle(state, activePlanId(state))}${trainingDayLabel(summary.nextDay, dayNameIn(currentProgram(state), summary.nextDay))}。`,
    `計畫 ${summary.planned} 組；實際 ${summary.actual} 組；未完成 ${summary.incomplete} 組；未達標 ${summary.unmet} 組；加做 ${summary.added} 組。`, '',
    '組數均為正式組折算組數；單側左右各一筆各算 0.5 組。加做不抵未完成。', '',
  ];
  if (summary.changes.length) lines.push(`本週課表改動日期：${[...new Set(summary.changes.map(program => program.effectiveDate + planTitle(state, planIdOf(program))))].join('、')}。已做訓練保留當時目標，${asOf > summary.end ? (hasPlans(state) ? '沒做日使用該週練最多次的課表' : '沒做日使用該週結束時的課表') : '沒做日使用匯出當下課表'}。`, '');
  lines.push('## 每次訓練：計畫與實際', '');
  if (!summary.sessions.length) lines.push('本週沒有已計次訓練。', '');
  for (const session of summary.sessions) {
    const totals = sessionSummary(session);
    const duration = sessionDuration(session);
    lines.push(`### ${dayTitle(session)}`, '',
      `時長 ${duration === null ? '—' : `${duration} 分`}`, '',
      `計畫 ${totals.planned} 組；實際 ${totals.actual} 組；未完成 ${totals.incomplete} 組；未達標 ${totals.unmet} 組；加做 ${totals.added} 組。`, '',
      ...rowTable(session), '', ...setTimeLines(session), ...emptyPlannedItems(session, session.rackPositions), '');
  }
  for (const missing of summary.missingSessions) {
    lines.push(`### ${weekPlan}${trainingDayLabel(missing.day, sessionDayName(state, missing))}：${summary.missingLabel}`, '', ...rowTable(missing, true), '', ...emptyPlannedItems(missing), '');
  }
  if (hasRules) lines.push(...weeklyProgression(state, summary));
  const notedSessions = summary.sessions.filter(session => session.notes.trim() || session.moveNotes);
  if (notedSessions.length) {
    lines.push('## 訓練備註', '');
    for (const session of notedSessions) {
      const label = reportSessionLabel(state, session, summary.sessions);
      if (session.notes.trim()) lines.push(`- ${label}：${markdownText(session.notes)}`);
      for (const { exercise, note } of notedMoves(session)) lines.push(`- ${label}・${markdownText(exercise.name)}：${markdownText(note)}`);
    }
    lines.push('');
  }
  lines.push('## 統計', '', `正式組平均 RPE：${rpeText(summary.stats.rpe)}。`, '',
    '| 主要肌群 | 計畫組數 | 實際組數 | 平均 RPE（筆數） |', '|---|---:|---:|---|');
  for (const muscle of summary.stats.muscles) lines.push(`| ${markdownText(muscle.muscle)} | ${muscle.planned} | ${muscle.sets} | ${rpeText(muscle.rpe)} |`);
  if (!summary.stats.muscles.length) lines.push('| 無 | 0 | 0 | —（0 筆） |');
  lines.push('', '### 單側左右對照', '');
  if (!summary.stats.sides.length) lines.push('無單側動作。');
  for (const side of summary.stats.sides) {
    const best = side.best.map(result => `${bestLoadLabel(result)}：${formatRow(result.row)}`).join('；') || '無可比較記錄';
    lines.push(`- ${markdownText(side.name)}（${MODES[side.mode]}／${side.basisLabel}）：${sideLabel(side.side)}組數 ${side.sets}；平均 RPE ${rpeText(side.rpe)}；最佳 ${markdownText(best)}。`);
  }
  lines.push('', '### 最佳結果', '');
  if (!summary.stats.best.length) lines.push('無可比較的有做正式組。');
  for (const result of summary.stats.best) lines.push(`- ${markdownText(result.name)}（${MODES[result.mode]}／${exportWeightBasis(interpretedRow(result.row).exercise)}／${sideLabel(result.side)}／${bestLoadLabel(result)}）：${markdownText(formatRow(result.row))}。`);
  lines.push('', '### 同肌群相隔天數', '');
  if (!summary.intervals.length) lines.push('資料不足：本週沒有有做正式組的肌群訓練日。');
  for (const interval of summary.intervals) lines.push(`- ${interval.date} ${markdownText(interval.muscle)}：${interval.days === null ? '資料不足' : `相隔 ${interval.days} 天`}。`);
  const records = allRecords(state);
  const weeklyPRs = [];
  for (const session of summary.sessions) {
    const marked = records.get(session.id);
    if (!marked?.size) continue;
    const label = reportSessionLabel(state, session, summary.sessions);
    for (const row of session.rows) {
      if (marked.has(row.id)) weeklyPRs.push(`- ${label} · ${markdownText(recordSetLabel(session, row))}：${formatRow(row)}`);
    }
  }
  if (weeklyPRs.length) lines.push('', '### 本週 PR', '', ...weeklyPRs);
  else lines.push('', '本週 PR：無');
  lines.push('');
  return lines.join('\n');
}
