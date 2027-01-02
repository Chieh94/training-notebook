import { t } from './i18n.mjs';
// 所有取代操作都在同一筆 IndexedDB 交易保存原資料與新資料。
import { MUSCLES, BASE_SCHEMA_VERSION, SCHEMA_VERSION, EXACT_PLAN_POUNDS_VERSION, PROGRESSION_VERSION, NATIVE_MACHINE_POUNDS_VERSION, PROGRESSION_SWITCH_VERSION, MULTI_STEP_VERSION, DEFAULT_REST_SECONDS, WEIGHT_BASES, legacyPlanEquipmentChoices, planExercise, EMPTY_BODY_PROFILE, defaultProfileSettings, isWeightBasisAllowed, isValidSetPreset, storedSetRack, isRackPosition, usesBodyweightReference, weightInterpretation } from './core.mjs';
import { appendLibraryExercises, appendGripExercises, isEarlySeedOrigin, libraryFamilyId, rememberLibraryHistory } from './library.mjs';
import { BAR_AND_ORIGIN_VERSION, EQUIPMENT_VERSION, PLANK_LOAD_VERSION, KETTLEBELL_VERSION, usesKettlebell, isSpecialBarOrigin, matchesLibraryId, supportsStoredBasis, validateLoadEquipment, validCardLoad, validSpecialBarWeights } from './plan-equipment.mjs';
import { activeProgressionProgram, effectiveProgression, validateProgressionDefaults, validateItemProgression, validateProgressionSnapshot } from './progression.mjs';
import { validStockList, matchesDumbbellKg, needsExactPlanPounds, supportsMachineUnit, zoneLabels } from './plates.mjs';
import { REST_SOUND_IDS } from './rest-bell.mjs';
import { ACHIEVEMENTS_VERSION, ACHIEVEMENT_VOLUME_VERSION, ARCHIVE_COUNT_VERSION, ARCHIVE_STRENGTH_VERSION, ARCHIVE_VERSION, DAY_NAMES_VERSION, MOVE_NOTES_VERSION, SWAP_VERSION, COMPACT_ROWS_VERSION, ASSISTED_CARD_VERSION, BODYWEIGHT_PROGRESSION_VERSION, CONFIRMED_ASSISTANCE_VERSION, PROGRESSION_ROLES_VERSION, AUTO_PROGRESSION_VERSION, initializeActivePlan, localDate } from './core.mjs';
import { cardBodyweightPolicy, storedBodyweightOptions, usesBodyweightFormat, validateBodyweightCard } from './bodyweight.mjs';
import { sameProgressionConfig } from './progression.mjs';
import { CARD_MEASURES_VERSION, isWalk, isWeightUnit, physicalStock, selectableWeight } from './card-measures.mjs';
import { AUTO_ARCHIVE_LIMIT, archivableSessions, archiveOldSessions, checkArchive, verifyArchive } from './retention.mjs';
import { ACTION_IDS, needsNewFormat, validBest, validDates } from './achievements.mjs';
import { PLANS_VERSION, activePlanId, livePrograms, planIdOf } from './plans.mjs';
import { targetsVersion, validTargets } from './lift-targets.mjs';
import { validDayName } from './plan-days.mjs';
import { mergeStates, sameData } from './merge.mjs';
import { TRAINING_GROUP_VERSION, groupKeys, isMainRow, isReplaced, isSwapped, validDropCount, validGroups, validSeconds } from './training-groups.mjs';

const DB_NAME = 'personal-strength';
const MODES = ['reps', 'steps', 'seconds', 'distance', 'time'];
const FORMAT_2_BASES = ['barbell', 'dumbbell', 'added', 'bodyweight'];
const FORMAT_4_BASES = [...FORMAT_2_BASES, 'machine'];
const fail = (message, params) => { throw new Error(t('備份格式不正確：{message}', { message: t(message, params) })); };
const object = (value, label) => { if (!value || typeof value !== 'object' || Array.isArray(value)) fail(label); };
const string = (value, label, empty = false) => { if (typeof value !== 'string' || (!empty && !value.trim())) fail(label); };
const bool = (value, label) => { if (typeof value !== 'boolean') fail(label); };
const array = (value, label) => { if (!Array.isArray(value)) fail(label); };
function number(value, label, rpe = false, signed = false, field = null) {
  if (value === null) return;
  if (typeof value !== 'number' || !Number.isFinite(value) || (!signed && value < 0)) {
    if (field) fail(field, { label: t(label) });
    fail(label);
  }
  if (rpe && (value < 6 || value > 10 || !Number.isInteger(value * 2))) {
    fail('{label} 必須是 6–10，間隔 0.5', { label: field ? t(field, { label: t(label) }) : t(label) });
  }
}
function date(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(label);
  const parsed = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) fail(label);
}
function unique(items, label) {
  array(items, label);
  const ids = new Set();
  for (const item of items) {
    object(item, label);
    if (typeof item.id !== 'string' || !item.id.trim()) fail('{label} id', { label: t(label) });
    if (ids.has(item.id)) fail('{label} id 重複', { label: t(label) });
    ids.add(item.id);
  }
  return ids;
}
function exercise(value, version, snapshot = false) {
  object(value, '動作'); string(value.id, '動作 id'); string(value.name, '動作名稱');
  if (Object.hasOwn(value, 'customLibraryId') && (version < BODYWEIGHT_PROGRESSION_VERSION || value.customLibraryId !== true)) fail('動作設定');
  if (Object.hasOwn(value,'sharedAssistance') && (version < CARD_MEASURES_VERSION || !isWeightUnit(value.sharedAssistance?.unit) || !(Number.isFinite(value.sharedAssistance.step) && value.sharedAssistance.step > 0))) fail('重量單位');
  if (Object.hasOwn(value, 'externalUnit') && (version < BODYWEIGHT_PROGRESSION_VERSION ||
      value.weightBasis !== 'weighted' || !['kg','lb'].includes(value.externalUnit))) fail('重量單位');
  if (Object.hasOwn(value, 'equipmentOrigin') && (value.customLibraryId || !(matchesLibraryId(value, value.equipmentOrigin) ||
      version >= BAR_AND_ORIGIN_VERSION && isEarlySeedOrigin(value.id, value.equipmentOrigin)))) fail('動作設定');
  if (Object.hasOwn(value, 'specialBarWeight') && (!snapshot || version < BAR_AND_ORIGIN_VERSION || value.weightBasis !== 'barbell' ||
      !isSpecialBarOrigin(value.equipmentOrigin) || !Number.isFinite(value.specialBarWeight) || value.specialBarWeight <= 0)) fail('槓重');
  if (Object.hasOwn(value, 'loadEquipment') && (version < EQUIPMENT_VERSION || !validateLoadEquipment(value, value) ||
      value.loadEquipment.unit !== (value.machineUnit ?? 'kg') || value.loadEquipment.step !== value.machineStep)) fail('動作設定');
  if (Object.hasOwn(value, 'recordedDumbbellUnit') && !['kg','lb'].includes(value.recordedDumbbellUnit)) fail('重量單位');
  if (Object.hasOwn(value, 'setRack') && (version < 7 || value.setRack !== true)) fail('動作設定');
  if (Object.hasOwn(value, 'machineUnit') && (version < NATIVE_MACHINE_POUNDS_VERSION || value.machineUnit !== 'lb' || !supportsMachineUnit(value))) fail('重量單位');
  if (Object.hasOwn(value, 'machineStep') && (!supportsMachineUnit(value) || !Number.isFinite(value.machineStep) || value.machineStep <= 0)) fail('器材級距須為正數');
  const bases = version === 2 ? FORMAT_2_BASES : version < 5 ? FORMAT_4_BASES : Object.keys(WEIGHT_BASES);
  if (!MUSCLES.includes(value.muscle) || !MODES.includes(value.mode) || !bases.includes(value.weightBasis)) fail('動作設定');
  if (version >= 5) {
    bool(value.trackRack, '記架位');
    if (Object.hasOwn(value, 'equipmentZone') && (typeof value.equipmentZone !== 'string' || !Object.hasOwn(zoneLabels, value.equipmentZone))) fail('器材分區');
    if (!isWeightBasisAllowed(value.mode, value.weightBasis)) fail('只記秒數不能使用輔助或負重');
  }
  bool(value.unilateral, '動作單側設定');
  if (Object.hasOwn(value, 'sideRestSeconds') && (!snapshot || version < TRAINING_GROUP_VERSION ||
      !value.unilateral || !validSeconds(value.sideRestSeconds))) fail('休息秒數');
  string(value.note, '動作備註', true);
  if (/[\r\n]/.test(value.note)) fail('動作備註限一行');
  if (!Number.isSafeInteger(value.restSeconds) || value.restSeconds < 0) fail('休息秒數');
}
function values(value, label, move, version, signedWeight = canAssist(move), allowClearedRack = false) {
  object(value, label);
  if (Object.hasOwn(value, 'rackPosition') && (version < 7 || !storedSetRack(move) ||
      !(isRackPosition(value.rackPosition) || (allowClearedRack && value.rackPosition === null)))) fail('架位須為非負整數');
  if (Object.hasOwn(value, 'walkMode') && (version < CARD_MEASURES_VERSION || !isWalk(move.mode) || !isWalk(value.walkMode))) fail('動作設定');
  if (Object.hasOwn(value, 'otherWalkValue')) {
    if (version < CARD_MEASURES_VERSION || !isWalk(move.mode)) fail('動作設定');
    number(value.otherWalkValue,label);
  }
  if (Object.hasOwn(value, 'stockUnit')) {
    if (version < CARD_MEASURES_VERSION || !physicalStock(move) || !isWeightUnit(value.stockUnit) ||
        value.stockUnit === 'kg' && value.weightUnit === 'lb' ||
        value.stockUnit === 'lb' && value.weightLb != null && !matchesDumbbellKg(value.weightLb, value.weight)) fail('重量單位');
  }
  number(value.value, label, false, false, '{label}主要數值');
  number(value.weight, label, false, signedWeight, '{label}重量');
  if (Object.hasOwn(value, 'weightUnit') || Object.hasOwn(value, 'inputWeightBasis')) {
    if (version < NATIVE_MACHINE_POUNDS_VERSION || value.weightUnit !== 'lb' ||
        !['machine', 'assisted', 'weighted'].includes(value.inputWeightBasis) ||
        (value.inputWeightBasis === 'weighted' && version < BODYWEIGHT_PROGRESSION_VERSION) ||
        !matchesDumbbellKg(value.weightLb, value.weight)) fail('原始磅數與公斤數不符');
  }
  number(value.rpe, label, true, false, '{label} RPE');
}
const canAssist = move => move.weightBasis === 'added' && move.mode !== 'time';

const ARCHIVE_KEYS = ['before', 'exercises', 'lines', 'points', 'records', 'bodyweights'];
const LINE_KEYS = ['exerciseId', 'name', 'key', 'mode', 'weightBasis', 'side', 'loadKind', 'unit', 'volume', 'equipmentId'];
// P312 每週摘要：欄位固定、互相引用的索引都要存在，組數值沿用訓練組的檢查。
function validateArchive(archive, exerciseIds, version) {
  if (version < ARCHIVE_VERSION) fail('不支援的資料格式版本');
  object(archive, '訓練摘要');
  if (Object.keys(archive).some(key => !['count', 'achievements', 'strength'].includes(key) && !ARCHIVE_KEYS.includes(key)) || ARCHIVE_KEYS.some(key => !Object.hasOwn(archive, key))) fail('訓練摘要');
  if (Object.hasOwn(archive, 'count') && (version < ARCHIVE_COUNT_VERSION || !Number.isSafeInteger(archive.count) || archive.count < 0)) fail('訓練摘要');
  date(archive.before, '訓練摘要');
  if (Object.hasOwn(archive, 'achievements')) {
    const saved = archive.achievements, whole = value => Number.isSafeInteger(value) && value >= 0;
    object(saved, '成就'); object(saved.dates, '成就'); object(saved.streak, '成就');
    if (version < ACHIEVEMENTS_VERSION || !validDates(saved.dates) || ![saved.pr, saved.full, saved.streak.count, saved.streak.gap].every(whole)) fail('成就');
    date(saved.streak.week, '成就');
    if (Object.hasOwn(saved, 'volume')) {
      const { volume } = saved;
      object(volume, '成就'); object(volume.moves, '成就');
      if (version < ACHIEVEMENT_VOLUME_VERSION || ![volume.pull, volume.single, volume.balance, volume.months, ...Object.values(volume.moves)].every(whole) || !/^(\d{4}-\d{2})?$/.test(volume.month)) fail('成就');
    }
    if (Object.hasOwn(saved, 'best') && (version < ARCHIVE_STRENGTH_VERSION || !validBest(saved.best))) fail('成就');
  }
  for (const key of ARCHIVE_KEYS.slice(1)) array(archive[key], '訓練摘要');
  for (const move of archive.exercises) {
    exercise(move, version, true);
    if (!exerciseIds.has(move.id)) fail('訓練引用不存在的動作');
  }
  const index = (value, list) => Number.isSafeInteger(value) && value >= 0 && value < list.length;
  const row = entry => {
    object(entry, '訓練摘要');
    if (Object.keys(entry).length !== 3 || !index(entry.x, archive.exercises)) fail('訓練摘要');
    const move = archive.exercises[entry.x];
    if (move.unilateral ? !['left', 'right'].includes(entry.side) : entry.side !== null) fail('單側資料');
    values(entry.actual, '組實際', move, version, canAssist(move), true);
    if (entry.actual.value === null) fail('訓練摘要');
  };
  for (const line of archive.lines) {
    object(line, '訓練摘要');
    if (Object.keys(line).some(key => !LINE_KEYS.includes(key)) || LINE_KEYS.slice(0, 9).some(key => !Object.hasOwn(line, key))) fail('訓練摘要');
    if (!exerciseIds.has(line.exerciseId)) fail('訓練引用不存在的動作');
    string(line.name, '訓練摘要'); string(line.key, '訓練摘要'); string(line.unit, '訓練摘要');
    if (!MODES.includes(line.mode) || !Object.hasOwn(WEIGHT_BASES, line.weightBasis) || ![null, 'left', 'right'].includes(line.side)
        || !['bodyweight', 'weighted'].includes(line.loadKind) || typeof line.volume !== 'boolean'
        || (Object.hasOwn(line, 'equipmentId') && typeof line.equipmentId !== 'string')) fail('訓練摘要');
  }
  for (const point of archive.points) {
    object(point, '訓練摘要');
    if (!index(point.l, archive.lines)) fail('訓練摘要');
    const volume = archive.lines[point.l].volume;
    const keys = volume ? ['l', 'date', 'value', 'isPR', 'highest', 'volume', 'reps', 'sets', 'row'] : ['l', 'date', 'value', 'isPR', 'row'];
    if (Object.keys(point).length !== keys.length || keys.some(key => !Object.hasOwn(point, key))) fail('訓練摘要');
    date(point.date, '訓練摘要');
    if (point.date >= archive.before) fail('訓練摘要');
    number(point.value, '訓練摘要', false, true); bool(point.isPR, '訓練摘要');
    if (volume) {
      number(point.highest, '訓練摘要'); number(point.volume, '訓練摘要'); number(point.reps, '訓練摘要');
      if (!Number.isSafeInteger(point.sets) || point.sets < 0) fail('訓練摘要');
    }
    row(point.row);
    if (archive.exercises[point.row.x].id !== archive.lines[point.l].exerciseId) fail('訓練摘要');
  }
  archive.records.forEach(row);
  if (Object.hasOwn(archive, 'strength')) {
    array(archive.strength, '訓練摘要');
    if (version < ARCHIVE_STRENGTH_VERSION) fail('訓練摘要');
    for (const entry of archive.strength) {
      object(entry, '訓練摘要');
      if (Object.keys(entry).length !== 3 || !index(entry.l, archive.lines)) fail('訓練摘要');
      date(entry.date, '訓練摘要');
      if (entry.date >= archive.before) fail('訓練摘要');
      row(entry.row);
      if (archive.exercises[entry.row.x].id !== archive.lines[entry.l].exerciseId) fail('訓練摘要');
    }
  }
  for (const entry of archive.bodyweights) {
    object(entry, '訓練摘要');
    if (Object.keys(entry).length !== 2) fail('訓練摘要');
    date(entry.date, '訓練摘要'); number(entry.value, '體重');
    if (entry.value === null || entry.date >= archive.before) fail('訓練摘要');
  }
}

function sameOriginalMachineWeight(left, right) {
  return left.weightUnit === right.weightUnit && (left.weightUnit !== 'lb' ||
    (left.weightLb === right.weightLb && left.inputWeightBasis === right.inputWeightBasis));
}

function measurement(value, min, max, label) {
  if (!Number.isFinite(value) || value < min || value > max || !Number.isInteger(value * 10)) {
    fail('{label}須介於 {min}–{max}，最多一位小數', { label: t(label), min, max });
  }
}

function validateBodyData({ profile, bodyweights }) {
  if (profile.height !== null) measurement(profile.height, 50, 250, '身高');
  if (profile.bodyFat !== null) measurement(profile.bodyFat, 1, 70, '體脂');
  if (![null, 'male', 'female', 'other'].includes(profile.sex)) fail('性別');
  if (profile.birthYear !== null && (!Number.isInteger(profile.birthYear) || profile.birthYear < 1900 || profile.birthYear > new Date().getFullYear())) {
    fail('出生年須介於 1900 與今年之間');
  }
  unique(bodyweights, '手動體重紀錄');
  for (const entry of bodyweights) {
    date(entry.date, '體重日期');
    measurement(entry.value, 20, 300, '手動體重');
    if (typeof entry.createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(entry.createdAt) ||
        !Number.isFinite(Date.parse(entry.createdAt))) fail('體重建立時間');
    date(entry.createdAt.slice(0, 10), '體重建立時間');
  }
}

function validateSetPresets(presets) {
  array(presets, '快捷組數 × 次數');
  const seen = new Set();
  for (const preset of presets) {
    if (!isValidSetPreset(preset)) fail('快捷組數 × 次數');
    const key = `${preset.sets}×${preset.reps}`;
    if (seen.has(key)) fail('快捷組數×次數重複');
    seen.add(key);
  }
}

function validateRackPositions(session) {
  object(session.rackPositions, '架位');
  const tracked = new Map(session.plannedItems.map(item => [item.id, item.exercise.trackRack]));
  for (const row of session.rows) {
    if (tracked.has(row.itemId) && tracked.get(row.itemId) !== row.exercise.trackRack) fail('組動作與計畫快照不符');
    tracked.set(row.itemId, row.exercise.trackRack);
  }
  for (const [id, position] of Object.entries(session.rackPositions)) {
    if (!tracked.get(id)) fail('架位未對應記架位的訓練項目');
    if (!isRackPosition(position)) fail('架位須為非負整數');
  }
}

function validateTrainingCards(items, version) {
  if (!validGroups(items)) fail('組合設定不完整');
  for (const item of items) {
    if (item.group && version < TRAINING_GROUP_VERSION) fail('不支援的資料格式版本');
    if (Object.hasOwn(item, 'sideRestSeconds') && (version < TRAINING_GROUP_VERSION || !validSeconds(item.sideRestSeconds))) fail('休息秒數');
    array(item.sets, '計畫組');
    for (const set of item.sets) {
      object(set, '計畫組');
      if (Object.hasOwn(set, 'dropCount') && (version < TRAINING_GROUP_VERSION || set.warmup || !validDropCount(set.dropCount))) fail('遞減段數須為 0–3');
    }
  }
}

export function validateState(state) {
  const version = state?.schemaVersion;
  if (!Number.isInteger(version) || version < BASE_SCHEMA_VERSION || version > SCHEMA_VERSION) fail('不支援的資料格式版本');
  return validateDocument(state, version);
}

function validatePlans(state, version) {
  for (const program of state.programs) if (Object.hasOwn(program, 'planId')) {
    if (version < PLANS_VERSION) fail('不支援的資料格式版本');
    string(program.planId, '備用課表');
  }
  if (!Object.hasOwn(state, 'plans')) {
    if (state.programs.some(program => program.planId)) fail('備用課表');
    return;
  }
  if (version < PLANS_VERSION) fail('不支援的資料格式版本');
  const ids = unique(state.plans, '備用課表'), programs = new Map(state.programs.map(program => [program.id, program]));
  if (state.programs.some(program => !ids.has(planIdOf(program)))) fail('備用課表');
  const active = activePlanId(state);
  for (const plan of state.plans) {
    string(plan.name, '備用課表', true);
    if (Object.hasOwn(plan, 'deleted') && plan.deleted !== true) fail('備用課表');
    const waiting = !plan.deleted && plan.id !== active;
    if (plan.deleted && plan.id === active || Object.hasOwn(plan, 'programId') !== waiting) fail('備用課表');
    if (waiting && (!programs.has(plan.programId) || planIdOf(programs.get(plan.programId)) !== plan.id)) fail('備用課表');
  }
}

function validateDocument(state, version) {
  object(state, '整份資料');
  if (state.schemaVersion !== version) fail('不支援的資料格式版本');
  object(state.profile, '個人資料');
  if (Object.hasOwn(state.profile, 'historyChartIds')) {
    const ids = state.profile.historyChartIds;
    array(ids, '歷史圖表');
    for (const id of ids) string(id, '歷史圖表');
    if (new Set(ids).size !== ids.length) fail('歷史圖表');
  }
  if (Object.hasOwn(state.profile, 'skippedSuggestions')) {
    object(state.profile.skippedSuggestions, '個人資料');
    for (const key of Object.values(state.profile.skippedSuggestions)) string(key, '個人資料');
  }
  if (Object.hasOwn(state.profile, 'achievements')) {
    object(state.profile.achievements, '成就');
    if (!validDates(state.profile.achievements, ACTION_IDS)) fail('成就');
    if (version < ACHIEVEMENT_VOLUME_VERSION && needsNewFormat(state.profile.achievements)) fail('不支援的資料格式版本');
  }
  if (Object.hasOwn(state.profile, 'growthMode') && !['machine', 'barbell'].includes(state.profile.growthMode)) fail('個人資料');
  if (Object.hasOwn(state.profile, 'rankStyle') && !['standard', 'cultivation', 'body'].includes(state.profile.rankStyle)) fail('個人資料');
  if (Object.hasOwn(state.profile, 'liftTargets')) {
    if (!validTargets(state.profile.liftTargets)) fail('目標重量');
    if (version < targetsVersion(state.profile.liftTargets)) fail('不支援的資料格式版本');
  }
  if (Object.hasOwn(state.profile, 'progressionRolesInitialized')) {
    if (version < PROGRESSION_ROLES_VERSION) fail('不支援的資料格式版本');
    if (state.profile.progressionRolesInitialized !== true) fail('個人資料');
  }
  if (version >= 4) validateBodyData(state);
  if (version >= 5) validateSetPresets(state.profile.setPresets);
  if (Object.hasOwn(state.profile, 'trainingGoal')) string(state.profile.trainingGoal, '訓練目標', true);
  string(state.profile.background, '訓練習慣', true);
  string(state.profile.question, '希望得到的回饋', true);
  if (state.profile.unit !== 'kg') fail('重量單位');
  number(state.profile.barWeight, '槓重');
  if (state.profile.barWeight === null) fail('槓重');
  if (Object.hasOwn(state.profile, 'specialBarWeights') &&
      (version < BAR_AND_ORIGIN_VERSION || !validSpecialBarWeights(state.profile.specialBarWeights))) fail('槓重');
  bool(state.profile.shortcutEnabled, '捷徑開關');
  string(state.profile.shortcutName, '捷徑名稱');
  if (Object.hasOwn(state.profile, 'restSound') && !REST_SOUND_IDS.includes(state.profile.restSound)) fail('App 內休息提示音');
  if (Object.hasOwn(state.profile, 'kettlebellWeights')) {
    const stock = state.profile.kettlebellWeights;
    if (version < KETTLEBELL_VERSION) fail('不支援的資料格式版本');
    object(stock, '壺鈴庫存');
    if (Object.keys(stock).length !== 2 || !validStockList(stock.kg) || !validStockList(stock.lb)) fail('壺鈴庫存');
  }
  array(state.profile.plates, '槓片庫存');
  const weights = new Set();
  for (const plate of state.profile.plates) {
    object(plate, '槓片');
    number(plate.weight, '槓片重量');
    if (!(plate.weight > 0) || weights.has(plate.weight)) fail('槓片重量必須是相異的正數');
    if (!Number.isSafeInteger(plate.pairs) || plate.pairs < 0) fail('槓片對數');
    weights.add(plate.weight);
  }
  if (version >= 5 && Object.hasOwn(state.profile, 'equipmentZones')) {
    object(state.profile.equipmentZones, '器材分區');
    for (const [zone, list] of Object.entries(state.profile.equipmentZones)) {
      if (!Object.hasOwn(zoneLabels, zone)) fail('器材分區');
      array(list, '分區重量必須是相異的正數');
      if (new Set(list).size !== list.length || list.some(weight => !Number.isFinite(weight) || weight <= 0)) {
        fail('分區重量必須是相異的正數');
      }
    }
  }
  const exerciseIds = unique(state.exercises, '動作清單');
  for (const move of state.exercises) {
    exercise(move, version);
    if (Object.hasOwn(move, 'loadEquipment')) fail('動作設定');
  }
  const moves = new Map(state.exercises.map(move => [move.id, move]));
  const programIds = unique(state.programs, '課表版本');
  if (!programIds.has(state.currentProgramId)) fail('目前課表不存在');
  validatePlans(state, version);
  const live = livePrograms(state);
  for (const program of state.programs) {
    date(program.effectiveDate, '課表日期'); array(program.days, '課表天數');
    if (Object.hasOwn(program, 'progressionDefaults')) {
      if (version < PROGRESSION_VERSION) fail('不支援的資料格式版本');
      validateProgressionDefaults(program.progressionDefaults);
      if (program.progressionDefaults.main.maxSteps != null && version < MULTI_STEP_VERSION) fail('不支援的資料格式版本');
      if (Object.hasOwn(program.progressionDefaults, 'enabled') && version < PROGRESSION_SWITCH_VERSION) fail('不支援的資料格式版本');
    }
    if (!program.days.length) fail('課表至少一天');
    const itemIds = new Set();
    const setIds = new Set();
    for (const [index, day] of program.days.entries()) {
      object(day, '課表日');
      if (day.day !== index + 1) fail('課表日必須依序為第 1～N 天');
      if (Object.hasOwn(day, 'name') && (version < DAY_NAMES_VERSION || !validDayName(day.name))) fail('訓練日名稱');
      unique(day.items, '課表項目');
      validateTrainingCards(day.items, version);
      for (const item of day.items) {
        if (Object.hasOwn(item, 'autoProgression') && (version < AUTO_PROGRESSION_VERSION ||
            !['weight', 'reps'].includes(item.autoProgression))) fail('動作升降重覆寫無效');
        if (Object.hasOwn(item, 'autoProgressionSession') && (!item.autoProgression ||
            typeof item.autoProgressionSession !== 'string' || !item.autoProgressionSession)) fail('動作升降重覆寫無效');
        if (Object.hasOwn(item, 'progression')) {
          if (version < PROGRESSION_VERSION || !program.progressionDefaults) fail('不支援的資料格式版本');
          validateItemProgression(item.progression, program.progressionDefaults);
          if (!programIds.has(item.progressionSince)) fail('計畫項目快照與版本不符');
        } else if (Object.hasOwn(item, 'progressionSince')) fail('計畫項目快照與版本不符');
        if (itemIds.has(item.id)) fail('不同課表日的項目 id 重複');
        itemIds.add(item.id);
        if (!exerciseIds.has(item.exerciseId)) fail('課表引用不存在的動作');
        const originalMove = moves.get(item.exerciseId);
        if (version < CONFIRMED_ASSISTANCE_VERSION && (Object.hasOwn(item, 'availableAssistance') ||
            item.weightBasis === 'assisted' && storedBodyweightOptions(originalMove, {}, state.exercises).configurableAssistance)) fail('不支援的資料格式版本');
        if (item.weightBasis === 'assisted' && version < ASSISTED_CARD_VERSION) fail('不支援的資料格式版本');
        if (usesBodyweightFormat(item) && version < BODYWEIGHT_PROGRESSION_VERSION) fail('不支援的資料格式版本');
        validateBodyweightCard(item, originalMove, state, true);
        if (Object.hasOwn(item, 'loadEquipment') && (version < EQUIPMENT_VERSION || !validateLoadEquipment(originalMove, item))) fail('動作設定');
        if (item.weightBasis === 'weighted' && originalMove.mode === 'time' && version < PLANK_LOAD_VERSION) fail('不支援的資料格式版本');
        if (Object.hasOwn(item, 'weightBasis')) {
          const legacy = Object.hasOwn(legacyPlanEquipmentChoices(originalMove, item), item.weightBasis);
          const modern = version >= EQUIPMENT_VERSION && (item.loadEquipment || supportsStoredBasis(originalMove, item, state));
          if (version < 6 || typeof item.weightBasis !== 'string' || (!legacy && !modern) || (version < 7 && item.weightBasis === 'added')) fail('動作設定');
        }
        if (Object.hasOwn(item, 'restSeconds') && (version < 6 || !Number.isSafeInteger(item.restSeconds) || item.restSeconds < 0)) fail('休息秒數');
        if (Object.hasOwn(item,'walkMode') && (version < CARD_MEASURES_VERSION || !isWalk(item.walkMode) || live.has(program.id) && !isWalk(originalMove.mode))) fail('動作設定');
        if (Object.hasOwn(item,'stockUnit') && (version < CARD_MEASURES_VERSION || !isWeightUnit(item.stockUnit))) fail('重量單位');
        if (Object.hasOwn(item,'independentWeightUnits') && (version < CARD_MEASURES_VERSION || item.independentWeightUnits !== true)) fail('重量單位');
        const move = planExercise(originalMove, item, state);
        if (item.stockUnit && move.weightBasis !== 'dumbbell' && live.has(program.id)) fail('重量單位');
        unique(item.sets, '計畫組');
        for (const set of item.sets) {
          if (setIds.has(set.id)) fail('課表組 id 重複');
          setIds.add(set.id);
          // 封存版本沒有動作口徑；歷史訓練另以自己保存的快照驗證。
          const signed = !live.has(program.id) || canAssist(move);
          values(set, '計畫組', move, version, signed); bool(set.warmup, '計畫組熱身設定');
          if (item.independentWeightUnits && set.weightUnit && set.inputWeightBasis !== move.weightBasis && live.has(program.id)) fail('原始磅數與公斤數不符');
          if (!item.independentWeightUnits && (item.loadEquipment || item.weightBasis === 'weighted' && version >= EQUIPMENT_VERSION) && !validCardLoad(move, set)) fail('原始磅數與公斤數不符');
          if (version < EXACT_PLAN_POUNDS_VERSION && needsExactPlanPounds(set)) fail('不支援的資料格式版本');
        }
      }
    }
  }
  const sessionIds = unique(state.sessions, '訓練記錄');
  const activeRulePrograms = new Map();
  for (const session of state.sessions) {
    date(session.date, '訓練日期');
    const program = state.programs.find(p => p.id === session.programId);
    if (!program) fail('訓練引用不存在的課表版本');
    const paused = program.progressionDefaults?.enabled === false;
    if (Object.hasOwn(session, 'lightDay') && (version < MULTI_STEP_VERSION || session.lightDay !== true)) fail('計畫項目快照與版本不符');
    if (Object.hasOwn(session, 'progressionPaused') && (version < PROGRESSION_SWITCH_VERSION || session.progressionPaused !== true)) fail('計畫項目快照與版本不符');
    if (paused !== (session.progressionPaused === true)) fail('計畫項目快照與版本不符');
    if (!Number.isInteger(session.day) || !program.days.some(d => d.day === session.day)) fail('訓練課表日');
    if (session.counted !== true) fail('保存的訓練必須已計次');
    if (Object.hasOwn(session, 'planIncludesRpe')) bool(session.planIncludesRpe, '計畫組快照');
    bool(session.ended, '訓練結束狀態');
    number(session.bodyweight, '體重'); string(session.notes, '備註', true);
    number(session.manualDuration, '手動時長');
    unique(session.plannedItems, '計畫項目快照');
    validateTrainingCards(session.plannedItems, version);
    const ids = new Map([...session.rows.map(row => [row.itemId, row.exercise]), ...session.plannedItems.map(item => [item.id,item.exercise])]);
    if (Object.hasOwn(session,'cardMeasures')) {
      if (version < CARD_MEASURES_VERSION) fail('不支援的資料格式版本');
      object(session.cardMeasures,'重量單位');
      for (const [id,prefs] of Object.entries(session.cardMeasures)) {
        object(prefs,'重量單位');
        const move = ids.get(id);
        if (!move || Object.keys(prefs).some(key => !['weightUnit','walkMode'].includes(key)) ||
            Object.hasOwn(prefs,'weightUnit') && (!selectableWeight(move) || !isWeightUnit(prefs.weightUnit)) ||
            Object.hasOwn(prefs,'walkMode') && (!isWalk(move.mode) || !isWalk(prefs.walkMode))) fail('動作設定');
      }
    }
    if (Object.hasOwn(session, 'moveNotes')) {
      if (version < MOVE_NOTES_VERSION) fail('不支援的資料格式版本');
      object(session.moveNotes, '備註');
      if (Object.entries(session.moveNotes).some(([id, note]) => !ids.has(id) || typeof note !== 'string' || !note.trim())) fail('備註');
    }
    const planIds = new Set(session.plannedItems.map(item => item.id));
    if (Object.hasOwn(session,'regrouped') && (version < CARD_MEASURES_VERSION || !Array.isArray(session.regrouped) ||
      session.regrouped.some(peers => !Array.isArray(peers) || !peers.length || peers.some(key => !planIds.has(key))) ||
      new Set(session.regrouped.flat()).size !== session.regrouped.flat().length)) fail('組合設定不完整');
    if (Object.hasOwn(session,'dropPlan')) {
      if (version < CARD_MEASURES_VERSION) fail('不支援的資料格式版本');
      object(session.dropPlan,'計畫組');
      const sets = new Set(session.plannedItems.flatMap(card => card.sets.filter(set => !set.warmup).map(set => set.id)));
      if (Object.entries(session.dropPlan).some(([id,count]) => !sets.has(id) || !validDropCount(count))) fail('遞減段數須為 0–3');
    }
    const originalItems = program.days[session.day - 1].items;
    if (session.plannedItems.length !== originalItems.length) fail('計畫項目快照不完整');
    for (const [index, item] of session.plannedItems.entries()) {
      exercise(item.exercise, version, true); unique(item.sets, '計畫組快照');
      const original = originalItems[index];
      if ((!session.regrouped?.some(peers => peers.includes(item.id)) && groupKeys.some(key => item[key] !== original[key])) || Object.hasOwn(item.exercise, 'sideRestSeconds') ||
          (Object.hasOwn(item, 'sideRestSeconds') && !item.exercise.unilateral) ||
          (item.exercise.unilateral && Object.hasOwn(original, 'sideRestSeconds') && !Object.hasOwn(item, 'sideRestSeconds'))) fail('計畫項目快照與版本不符');
      const active = !paused && Object.hasOwn(original, 'progression');
      if (Object.hasOwn(item, 'bodyweightPolicy')) {
        // A previous writer could have assigned the family policy to either occupant of a collision.
        const family = libraryFamilyId(item.exercise.id);
        const collision = family && state.exercises.some(move => move.id !== item.exercise.id && !move.customLibraryId && libraryFamilyId(move.id) === family);
        const matchesPolicy = options => sameProgressionConfig(item.bodyweightPolicy, cardBodyweightPolicy(item.exercise, original, state, options));
        if (version < BODYWEIGHT_PROGRESSION_VERSION || !active || !(matchesPolicy() ||
            matchesPolicy(storedBodyweightOptions(item.exercise, original)) ||
            collision && matchesPolicy(storedBodyweightOptions({ ...item.exercise, customLibraryId: true }, original)))) fail('計畫項目快照與版本不符');
      }
      if (item.exercise.externalUnit !== original.externalUnit || !sameProgressionConfig(item.exercise.loadEquipment, original.loadEquipment)) fail('計畫項目快照與版本不符');
      if (original.assistanceMachine && ((item.exercise.machineUnit ?? 'kg') !== original.assistanceMachine.unit ||
          item.exercise.machineStep !== original.assistanceMachine.step)) fail('計畫項目快照與版本不符');
      if (active !== Object.hasOwn(item, 'progression') || item.progressionSince !== (active ? original.progressionSince : undefined)) fail('計畫項目快照與版本不符');
      if (active) {
        validateProgressionSnapshot(item.progression);
        if (item.progression.version === 2 && version < MULTI_STEP_VERSION) fail('不支援的資料格式版本');
        let ruleProgram = program;
        if (item.progression.version === 2) {
          if (!activeRulePrograms.has(program.id)) activeRulePrograms.set(program.id, activeProgressionProgram(program));
          ruleProgram = activeRulePrograms.get(program.id);
        }
        const config = ruleProgram.days[session.day - 1].items[index].progression;
        const rule = effectiveProgression(ruleProgram.progressionDefaults, config);
        const overrides = Object.keys(config.overrides ?? {}).sort();
        const equipment = item.progression.equipment;
        if (equipment.kind === 'machine' && equipment.weights &&
            (version < KETTLEBELL_VERSION || !usesKettlebell(item.exercise))) fail('計畫項目快照與版本不符');
        if (equipment.kind !== item.exercise.weightBasis) fail('計畫項目快照與版本不符');
        if (item.exercise.specialBarWeight != null && equipment.bar !== item.exercise.specialBarWeight) fail('計畫項目快照與版本不符');
        if (equipment.kind === 'weighted' && equipment.unit !== (item.exercise.externalUnit ?? 'kg')) fail('計畫項目快照與版本不符');
        if (supportsMachineUnit(item.exercise) && (equipment.unit !== (item.exercise.machineUnit ?? 'kg') ||
            equipment.step !== (item.exercise.loadEquipment?.step ?? original.progression.overrides?.step ?? item.exercise.machineStep ?? rule.step))) fail('計畫項目快照與版本不符');
        if (Object.keys(rule).some(key => rule[key] !== item.progression.rule[key]) ||
            JSON.stringify([...item.progression.overridden].sort()) !== JSON.stringify(overrides)) fail('計畫項目快照與版本不符');
      }
      if (original.walkMode && item.exercise.mode !== original.walkMode) fail('計畫項目快照與版本不符');
      if (item.id !== original.id || item.exercise.id !== original.exerciseId || item.sets.length !== original.sets.length) fail('計畫項目快照與版本不符');
      if (Object.hasOwn(original, 'weightBasis') && item.exercise.weightBasis !== original.weightBasis) fail('計畫項目快照與版本不符');
      for (const [setIndex, set] of item.sets.entries()) {
        values(set, '計畫組快照', item.exercise, version); bool(set.warmup, '計畫組快照熱身');
        if (session.planIncludesRpe === false && set.rpe !== null) fail('計畫組快照與版本不符');
        if (['id', 'value', 'weight', 'rpe', 'warmup', 'rackPosition', 'dropCount','stockUnit','otherWalkValue'].some(key => set[key] !== original.sets[setIndex][key])) fail('計畫組快照與版本不符');
        if (!sameOriginalMachineWeight(set, original.sets[setIndex])) fail('計畫組快照與版本不符');
      }
    }
    unique(session.rows, '訓練組');
    const pairs = new Map();
    const mainRows = new Map(session.rows.filter(isMainRow).map(row => [row.id, row]));
    const drops = new Map();
    const extraSideRests = new Map();
    for (const row of session.rows) {
      string(row.itemId, '訓練項目 id'); string(row.setId, '訓練組 id');
      exercise(row.exercise, version, true);
      if (version >= 5 && Object.hasOwn(row, 'bodyweightReference')) {
        if (row.exercise.weightBasis !== 'bodyweight' || row.plannedWarmup) fail('重量口徑判讀與原值不符');
        number(row.bodyweightReference, '體重');
      }
      if (!exerciseIds.has(row.exercise.id)) fail('訓練引用不存在的動作');
      if (row.exercise.unilateral ? !['left', 'right'].includes(row.side) : row.side !== null) fail('單側資料');
      values(row.target, '組目標', row.exercise, version);
      values(row.actual, '組實際', row.exercise, version, canAssist(row.exercise), true);
      bool(row.failed, '失敗標記');
      if (Object.hasOwn(row, 'confirmedBeforeTracking')) {
        bool(row.confirmedBeforeTracking, '升版前已確認');
        if (row.confirmedBeforeTracking && row.confirmedAt !== null) fail('升版前已確認的組必須保留未知的首次確認時間');
      }
      if (row.confirmedAt !== null && (typeof row.confirmedAt !== 'string' || !Number.isFinite(Date.parse(row.confirmedAt)))) fail('首次確認時間');
      bool(row.confirmed, '確認狀態'); bool(row.warmup, '熱身設定'); bool(row.added, '加做設定');
      bool(row.plannedWarmup, '計畫熱身快照');
      object(row.weightInterpretation, '重量口徑判讀');
      const expected = weightInterpretation(row.exercise, row.actual);
      if (row.weightInterpretation.loadKind !== expected.loadKind || row.weightInterpretation.effectiveWeight !== expected.effectiveWeight) fail('重量口徑判讀與原值不符');
      // 改做：原列與改做的列互相指向，兩邊缺一不可。
      if (isReplaced(row) || isSwapped(row)) {
        if (version < SWAP_VERSION) fail('不支援的資料格式版本');
        const [own, other] = isReplaced(row) ? ['replacedBy', 'replaces'] : ['replaces', 'replacedBy'];
        if (Object.hasOwn(row, other) || row.added !== isSwapped(row) || (isReplaced(row) && row.confirmed) ||
            (isSwapped(row) && planIds.has(row.itemId)) ||
            !session.rows.some(entry => entry.itemId === row[own] && entry[other] === row.itemId)) fail('改做的組與原計畫不符');
      }
      if (row.added && !session.plannedItems.some(item => item.id === row.itemId)) {
        if (extraSideRests.has(row.itemId) && extraSideRests.get(row.itemId) !== row.exercise.sideRestSeconds) fail('休息秒數');
        extraSideRests.set(row.itemId, row.exercise.sideRestSeconds);
      } else if (Object.hasOwn(row.exercise, 'sideRestSeconds')) fail('休息秒數');
      if (!isMainRow(row)) {
        const parent = mainRows.get(row.dropOf);
        if (version < TRAINING_GROUP_VERSION || !parent || parent.warmup || parent.plannedWarmup ||
            !Number.isInteger(row.dropIndex) || row.dropIndex < 1 || row.dropIndex > 3 ||
            row.itemId !== parent.itemId || row.setId !== parent.setId || row.side !== parent.side ||
            row.added !== parent.added || row.replacedBy !== parent.replacedBy || row.replaces !== parent.replaces || row.warmup || row.plannedWarmup || row.actual.rpe !== null ||
            row.bodyweightReference !== parent.bodyweightReference || !sameProgressionConfig(row.exercise, parent.exercise) ||
            !sameProgressionConfig(row.target, { value: null, weight: null, rpe: null })) fail('遞減子列與主組不符');
        if (!drops.has(parent.id)) drops.set(parent.id, []);
        drops.get(parent.id).push(row.dropIndex);
        continue;
      }
      if (Object.hasOwn(row, 'dropIndex')) fail('遞減子列與主組不符');
      if (!row.added) {
        const item = program.days[session.day - 1].items.find(i => i.id === row.itemId);
        const set = item?.sets.find(s => s.id === row.setId);
        if (!set || item.exerciseId !== row.exercise.id) fail('訓練組引用不存在的計畫');
        if (['value', 'weight', 'rpe', 'rackPosition','stockUnit','otherWalkValue'].some(key => row.target[key] !== set[key])) fail('歷史目標與引用版本不符');
        if (!sameOriginalMachineWeight(row.target, set)) fail('歷史目標與引用版本不符');
        if (row.plannedWarmup !== set.warmup) fail('計畫熱身快照與引用版本不符');
        const snapshot = session.plannedItems.find(i => i.id === row.itemId).exercise;
        if (['id', 'name', 'mode', 'muscle', 'weightBasis', 'unilateral', 'machineUnit', 'machineStep','externalUnit','equipmentOrigin','specialBarWeight'].some(key => row.exercise[key] !== snapshot[key]) ||
            !sameProgressionConfig(row.exercise.loadEquipment, snapshot.loadEquipment)) fail('組動作與計畫快照不符');
      }
      const pairKey = `${row.itemId}\u0000${row.setId}`;
      if (!pairs.has(pairKey)) pairs.set(pairKey, []);
      pairs.get(pairKey).push(row);
    }
    for (const rows of pairs.values()) {
      const first = rows[0];
      if (first.exercise.unilateral) {
        if (rows.length !== 2 || new Set(rows.map(r => r.side)).size !== 2 || rows.some(r => !r.exercise.unilateral || r.added !== first.added || r.replacedBy !== first.replacedBy || r.replaces !== first.replaces || ['id', 'name', 'mode', 'muscle', 'weightBasis', 'unilateral'].some(key => r.exercise[key] !== first.exercise[key]))) fail('單側組必須保留一致的左右動作快照');
      } else if (rows.length !== 1) fail('雙側組重複');
    }
    const day = program.days[session.day - 1];
    for (const indices of drops.values()) {
      if (indices.sort((a, b) => a - b).some((value, index) => value !== index + 1)) fail('遞減子列與主組不符');
    }
    if (version >= 5) validateRackPositions(session);
    for (const item of day.items) for (const set of item.sets) {
      const parents = pairs.get(`${item.id}\u0000${set.id}`);
      if (!parents || parents[0].added) fail('訓練缺少原計畫組');
      const minDrops = session.dropPlan?.[set.id] ?? set.dropCount ?? 0;
      if (minDrops && parents.some(row => (drops.get(row.id)?.length ?? 0) < minDrops)) fail('遞減子列與主組不符');
    }
  }
  if (Object.hasOwn(state, 'archive')) validateArchive(state.archive, exerciseIds, version);
  object(state.progress, '排程進度');
  if (state.progress.lastSessionId === null) {
    if (state.progress.lastDay !== null || state.sessions.length) fail('排程缺少最後計次記錄');
  } else {
    if (!sessionIds.has(state.progress.lastSessionId)) fail('排程引用不存在的訓練');
    if (state.sessions.find(s => s.id === state.progress.lastSessionId).day !== state.progress.lastDay) fail('排程天數與訓練不符');
  }
  object(state.meta, '保存資訊');
  if (state.meta.cloudRevision !== null && (!Number.isInteger(state.meta.cloudRevision) || state.meta.cloudRevision < 0)) fail('雲端修訂號');
  if (!['local', 'pending', 'failed', 'conflict', 'synced'].includes(state.meta.syncStatus)) fail('同步狀態');
  string(state.meta.updatedAt, '修改時間');
  return state;
}

export function parseBackup(text) {
  let value;
  try { value = JSON.parse(text); } catch { fail('不是有效的 JSON'); }
  return cleanState(value);
}
// 雲端修訂、帳號與在途請求只屬於這台裝置，不能隨備份帶到另一台。
function cleanState(state) {
  object(state, '整份資料');
  object(state.meta, '保存資訊');
  const snapshot = structuredClone({
    schemaVersion: state.schemaVersion,
    profile: state.profile,
    bodyweights: state.bodyweights,
    exercises: state.exercises,
    programs: state.programs,
    currentProgramId: state.currentProgramId,
    ...(Object.hasOwn(state, 'plans') ? { plans: state.plans } : {}),
    sessions: state.sessions,
    progress: state.progress,
    ...(Object.hasOwn(state, 'archive') ? { archive: state.archive } : {}),
    meta: { updatedAt: state.meta.updatedAt, cloudRevision: null, syncStatus: 'local' },
  });
  if (snapshot.schemaVersion === 1) {
    // v6 的規格使用資料格式 1。所有入口共用遷移，舊組不推算確認時間。
    object(snapshot.profile, '個人資料');
    Object.assign(snapshot.profile, defaultProfileSettings());
    const upgradeExercise = move => {
      object(move, '動作');
      Object.assign(move, { note: '', restSeconds: DEFAULT_REST_SECONDS });
    };
    array(snapshot.exercises, '動作清單');
    snapshot.exercises.forEach(upgradeExercise);
    array(snapshot.sessions, '訓練記錄');
    for (const session of snapshot.sessions) {
      object(session, '訓練記錄');
      session.manualDuration = null;
      array(session.plannedItems, '計畫項目快照');
      for (const item of session.plannedItems) upgradeExercise(item?.exercise);
      array(session.rows, '訓練組');
      for (const row of session.rows) {
        upgradeExercise(row?.exercise);
        Object.assign(row, { failed: false, confirmedAt: null });
      }
    }
    snapshot.schemaVersion = 2;
  }
  if (snapshot.schemaVersion === 2) {
    // 先驗證舊版參照，再補建，避免用新加入的 id 掩蓋損壞的舊課表。
    validateDocument(snapshot, 2);
    snapshot.exercises = appendLibraryExercises(snapshot.exercises, { legacy: true });
    snapshot.schemaVersion = 3;
  }
  if (snapshot.schemaVersion === 3) {
    object(snapshot.profile, '個人資料');
    Object.assign(snapshot.profile, EMPTY_BODY_PROFILE);
    snapshot.bodyweights = [];
    snapshot.schemaVersion = 4;
  }
  if (snapshot.schemaVersion === 4) {
    validateDocument(snapshot, 4);
    snapshot.profile.setPresets = defaultProfileSettings().setPresets;
    for (const move of snapshot.exercises) move.trackRack = false;
    for (const session of snapshot.sessions) {
      session.rackPositions = {};
      for (const item of session.plannedItems) item.exercise.trackRack = false;
      for (const row of session.rows) row.exercise.trackRack = false;
    }
    snapshot.exercises = appendGripExercises(snapshot.exercises);
    snapshot.schemaVersion = 5;
  }
  if (snapshot.schemaVersion >= COMPACT_ROWS_VERSION) expandRows(snapshot);
  validateState(snapshot);
  if (!Object.hasOwn(snapshot.profile, 'trainingGoal')) snapshot.profile.trainingGoal = '';
  // 同格式舊客戶端可能把上次的公斤帶進本列，或只改本場體重。快照內的來源仍可還原。
  for (const session of snapshot.sessions) {
    for (const row of session.rows) {
      if (usesBodyweightReference(row)) row.actual.weight = session.bodyweight ?? row.bodyweightReference;
    }
  }
  rememberLibraryHistory(snapshot);
  return snapshot;
}
// P302：組的動作快照和同場課表項目完全相同時省略，讀取時由 expandRows 補回同一份內容。
function compactRows(snapshot) {
  let compacted = false;
  for (const session of snapshot.sessions) {
    const planned = new Map(session.plannedItems.map(item => [item.id, JSON.stringify(item.exercise)]));
    for (const row of session.rows) {
      if (planned.get(row.itemId) !== JSON.stringify(row.exercise)) continue;
      delete row.exercise;
      compacted = true;
    }
  }
  if (compacted) snapshot.schemaVersion = Math.max(snapshot.schemaVersion, COMPACT_ROWS_VERSION);
}
function expandRows(snapshot) {
  if (!Array.isArray(snapshot.sessions)) return;
  for (const session of snapshot.sessions) {
    if (!Array.isArray(session?.rows) || !Array.isArray(session.plannedItems)) continue;
    session.rows = session.rows.map(row => {
      if (!row || typeof row !== 'object' || Object.hasOwn(row, 'exercise')) return row;
      const item = session.plannedItems.find(entry => entry?.id === row.itemId);
      if (!item?.exercise) return row;
      // 補回原本的欄位位置，讓前後兩份資料逐字相同。
      const { id, itemId, setId, ...rest } = row;
      return { id, itemId, setId, exercise: structuredClone(item.exercise), ...rest };
    });
  }
}
// compact 用於雲端上傳與下載備份檔（P302）；不帶參數時輸出完整快照，保持既有格式版本。
export function exportJSON(state, { compact = false } = {}) {
  const snapshot = cleanState(state);
  snapshot.meta = { updatedAt: snapshot.meta.updatedAt };
  if (compact) compactRows(snapshot);
  return JSON.stringify(snapshot, null, 2);
}

export function initialSync(state, existing = false) {
  return {
    accountId: null, baseRevision: 0, editSeq: existing ? 1 : 0, syncedSeq: 0,
    inFlight: null, modifiedAt: state.meta.updatedAt, lastSyncedAt: null,
  };
}

export function matchesSync(sync, expected = {}) {
  return Object.entries(expected).every(([key, value]) =>
    key === 'inFlightUploadId' ? (sync.inFlight?.uploadId ?? null) === value : sync[key] === value);
}

function validSync(sync) {
  if (sync.accountId !== null && (typeof sync.accountId !== 'string' || !sync.accountId)) throw new Error(t('本機同步帳號不正確。'));
  for (const key of ['baseRevision', 'editSeq', 'syncedSeq']) {
    if (!Number.isSafeInteger(sync[key]) || sync[key] < 0) throw new Error(t('本機同步序號不正確。'));
  }
  if (sync.syncedSeq > sync.editSeq) throw new Error(t('已同步序號超過本機編輯序號。'));
  if (typeof sync.modifiedAt !== 'string' || (sync.lastSyncedAt !== null && typeof sync.lastSyncedAt !== 'string')) throw new Error(t('本機同步時間不正確。'));
  if (sync.inFlight !== null && (!sync.inFlight || typeof sync.inFlight.uploadId !== 'string' || !sync.inFlight.uploadId || !Number.isSafeInteger(sync.inFlight.editSeq) || sync.inFlight.editSeq < 0 || sync.inFlight.editSeq > sync.editSeq)) throw new Error(t('在途上傳資訊不正確。'));
  return sync;
}

// 本機第一次採用或下載舊檔。只有已綁定、原本完全同步的裝置可自動讓位給雲端的補值。
function adoptBundle(bundle, date) {
  const state = initializeActivePlan(bundle.state, date);
  if (state === bundle.state) return bundle;
  const sync = { ...bundle.sync };
  if (sync.baseRevision > 0 || sync.editSeq > 0) {
    if (sync.baseRevision > 0 && sync.accountId && sync.editSeq === sync.syncedSeq) sync.progressionBackfillOnly = true;
    sync.editSeq++;
  }
  return { state, sync };
}

export const MAX_BACKUPS = 5;

// P300：請瀏覽器把本機資料列為永久保存，空間不足時不自動清除。request 為 false 時只查狀態。
export async function storagePersistence(storage = globalThis.navigator?.storage, { request = false } = {}) {
  if (typeof storage?.persisted !== 'function') return 'unsupported';
  try {
    if (await storage.persisted()) return 'persisted';
    if (request && typeof storage.persist === 'function' && await storage.persist()) return 'persisted';
    return 'not-persisted';
  } catch { return 'unsupported'; }
}

// Safari 核心（iPhone 上各家瀏覽器也是）會把離開的頁面原樣暫停，進行中的交易因此永遠不結束，
// 之後開的頁面全部排在它後面，卡在讀取（WebKit bug 226547）。離開時中止進行中的交易，
// 暫停期間不開新的，回到這一頁再重做。其他瀏覽器會自行處理，不套用。
export function createPageGate(target = globalThis, webkit = globalThis.navigator?.vendor === 'Apple Computer, Inc.') {
  const active = new Set();
  let away = null, back = null, leaves = 0;
  if (webkit) {
    target.addEventListener?.('pagehide', event => {
      if (!event.persisted) return;
      leaves++;
      away ??= new Promise(resolve => { back = resolve; });
      for (const transaction of active) try { transaction.abort(); } catch { /* 已經完成。 */ }
    });
    target.addEventListener?.('pageshow', () => { back?.(); away = back = null; });
  }
  return {
    track(transaction) {
      if (webkit) {
        active.add(transaction);
        for (const type of ['complete', 'abort']) transaction.addEventListener(type, () => active.delete(transaction));
      }
      return transaction;
    },
    async run(operation) {
      while (true) {
        while (away) await away;
        const started = leaves;
        try { return await operation(); }
        catch (error) { if (started === leaves) throw error; }
      }
    },
  };
}

export async function openStore(name = DB_NAME, today = localDate) {
  if (!globalThis.indexedDB) throw new Error(t('這個瀏覽器無法使用 IndexedDB，資料尚未保存。'));
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('documents')) database.createObjectStore('documents', { keyPath: 'key' });
      if (!database.objectStoreNames.contains('backups')) database.createObjectStore('backups', { keyPath: 'id', autoIncrement: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error(t('資料庫更新被其他分頁阻擋，請關閉其他 App 分頁後重開。')));
  });
  db.onversionchange = () => db.close();
  const gate = createPageGate();
  const begin = (...options) => gate.track(db.transaction(...options));
  // P320：記住交給畫面的每份資料對應資料庫的哪一版，存檔時才知道其他分頁有沒有先寫入。
  const versions = new WeakMap();
  const versionKey = sync => [sync.editSeq, sync.modifiedAt, sync.accountId].join('|');
  const remember = (state, sync, key = versionKey(sync)) => { versions.set(state, { key, accountId: sync.accountId }); return state; };
  // R7：這個 store 檢查過的內容不重複檢查。只收 cleanState 產生、沒有交給外面的物件，所以不會被改動。
  const checked = new WeakSet();
  const check = state => {
    if (checked.has(state)) return state;
    const clean = cleanState(state);
    checked.add(clean);
    return clean;
  };
  // 最近一次讀到或寫入的那一版；資料庫仍是同一版時直接沿用，其他分頁寫過就重新檢查。
  let latest = null;
  function readRecord(record) {
    const sync = validSync(structuredClone(record.sync ?? initialSync(record.state, true)));
    const key = versionKey(sync);
    const state = record.sync && latest?.key === key ? latest.state : check(record.state);
    return { state, sync, key };
  }
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(`training-notebook:${name}`) : null;
  channel?.unref?.();
  const announce = value => { if (value) channel?.postMessage('changed'); return value; };
  function read(storeName, key) {
    return gate.run(() => new Promise((resolve, reject) => {
      const transaction = begin(storeName, 'readonly');
      const request = key === undefined ? transaction.objectStore(storeName).getAll() : transaction.objectStore(storeName).get(key);
      let result;
      request.onsuccess = () => { result = request.result; };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error || new Error(t('讀取本機資料失敗。')));
      transaction.onerror = () => {};
    }));
  }
  // 回呼完全同步，所有讀取、比對、恢復副本及替換均留在同一筆交易。
  function transact(operation, backup = false, guard = () => true) {
    return gate.run(() => new Promise((resolve, reject) => {
      const transaction = begin(backup ? ['documents', 'backups'] : ['documents'], 'readwrite');
      const documents = transaction.objectStore('documents');
      let result = null, operationError = null, cancelled = false;
      const current = documents.get('current');
      current.onsuccess = () => {
        try {
          if (!guard()) { cancelled = true; transaction.abort(); return; }
          const previous = current.result ? readRecord(current.result) : null;
          const next = operation(previous);
          if (!next) return;
          result = { state: check(next.state), sync: validSync(structuredClone(next.sync)) };
          if (backup && previous) {
            // 取代前的自動備份只留最近 MAX_BACKUPS 份。
            const backups = transaction.objectStore('backups');
            backups.add({ createdAt: new Date().toISOString(), state: previous.state }).onsuccess = () => trimBackups(backups);
          }
          const put = documents.put({ key: 'current', ...result });
          put.onsuccess = () => { if (!guard()) { cancelled = true; transaction.abort(); } };
        } catch (error) { operationError = error; transaction.abort(); }
      };
      transaction.oncomplete = () => {
        if (result) latest = { key: versionKey(result.sync), state: result.state };
        const value = guard() ? structuredClone(result) : null;
        if (value) remember(value.state, value.sync);
        resolve(value);
      };
      transaction.onabort = () => cancelled ? resolve(null) : reject(writeFailure(transaction, operationError));
      transaction.onerror = () => {};
    }));
  }
  const writeFailure = (transaction, error) => error || transaction.error || new Error(t('本機保存失敗，原有資料未被取代。'));
  function trimBackups(backups) {
    backups.getAllKeys().onsuccess = event => {
      const keys = event.target.result;
      for (const key of keys.slice(0, Math.max(0, keys.length - MAX_BACKUPS))) backups.delete(key);
    };
  }
  // P318：封存前先寫入完整備份並讀回核對，封存後再核對場次、逐組與摘要。
  // 全部在同一筆交易；任何一步失敗都整筆回滾，原始資料不變。
  function archiveOld({ limit = AUTO_ARCHIVE_LIMIT } = {}) {
    return gate.run(() => new Promise((resolve, reject) => {
      const transaction = begin(['documents', 'backups'], 'readwrite', { durability: 'strict' });
      const documents = transaction.objectStore('documents'), backups = transaction.objectStore('backups');
      let result = { status: 'none' }, operationError = null;
      const step = operation => event => {
        try { operation(event.target.result); }
        catch (error) { operationError = error; transaction.abort(); }
      };
      const same = (left, right) => checkArchive(JSON.stringify(left) === JSON.stringify(right), 'stored copy');
      documents.get('current').onsuccess = step(record => {
        if (!record) return;
        const previous = cleanState(record.state), date = today();
        const old = archivableSessions(previous, date);
        if (!old.length) return;
        if (old.length > limit) {
          const dates = old.map(session => session.date).sort();
          result = { status: 'confirm', count: old.length, from: dates[0], to: dates.at(-1), today: date };
          return;
        }
        backups.add({ createdAt: new Date().toISOString(), state: previous }).onsuccess = step(id => {
          backups.get(id).onsuccess = step(backup => {
            same(backup?.state, previous);
            const archived = archiveOldSessions(previous, date);
            verifyArchive(previous, archived, date);
            const state = cleanState(archived);
            const sync = validSync(structuredClone(record.sync ?? initialSync(record.state, true)));
            delete sync.progressionBackfillOnly;
            Object.assign(sync, { editSeq: sync.editSeq + 1, modifiedAt: new Date().toISOString() });
            documents.put({ key: 'current', state, sync }).onsuccess = step(() => {
              documents.get('current').onsuccess = step(saved => {
                same(saved.state, state);
                verifyArchive(previous, saved.state, date);
                trimBackups(backups);
                result = { status: 'done', count: old.length, state: remember(state, sync) };
              });
            });
          });
        });
      });
      transaction.oncomplete = () => { announce(result.status === 'done'); resolve(result); };
      transaction.onabort = () => reject(writeFailure(transaction, operationError));
      transaction.onerror = () => {};
    }));
  }
  const tabError = (message, code, details) => Object.assign(new Error(t(message)), { code, ...details });
  function mergeWith(previous, base, snapshot, accepted) {
    const known = versions.get(base);
    if (!known || known.key === versionKey(previous.sync)) return snapshot;
    // 另一個分頁已換成別的帳號，這一頁的資料不能混進去。
    if (known.accountId && known.accountId !== previous.sync.accountId) throw tabError('另一個分頁已切換帳號，這一筆沒有存進去。請先記下來，再重新開啟這一頁。', 'TAB_ACCOUNT');
    const { state, conflicts } = mergeStates(base, previous.state, snapshot, accepted);
    if (conflicts.length) throw tabError('另一個分頁也改了同一筆資料。', 'TAB_CONFLICT', { conflicts });
    try { return check(state); }
    catch { throw tabError('這一筆和另一個分頁的資料無法合併，沒有存進去。請先記下來，再重新開啟這一頁。', 'TAB_UNMERGEABLE'); }
  }
  // base 是呼叫端上次從這個 store 拿到的資料。其他分頁先寫入時會合併，不會整份蓋掉。
  async function write(state, backup, { expectedState, base, accepted } = {}) {
    const snapshot = check(state);
    const expected = expectedState && cleanState(expectedState);
    let merged = false;
    const bundle = await transact(previous => {
      // A confirmed recommendation must apply to the same document the user reviewed.
      if (expected && (!previous || JSON.stringify({ ...previous.state, meta: null }) !== JSON.stringify({ ...expected, meta: null }))) {
        const error = new Error(t('資料已變更，請重新核對課表。'));
        error.code = 'STALE_DOCUMENT';
        throw error;
      }
      const sync = { ...(previous?.sync ?? initialSync(snapshot)) };
      delete sync.progressionBackfillOnly;
      const next = previous && base && !expected ? mergeWith(previous, base, snapshot, accepted) : snapshot;
      merged = next !== snapshot && !sameData({ ...next, meta: null }, { ...snapshot, meta: null });
      const state = backup ? initializeActivePlan(snapshot, today()) : next;
      return { state, sync: { ...sync, editSeq: sync.editSeq + 1, modifiedAt: new Date().toISOString() } };
    }, backup);
    announce(bundle);
    // 有合併時仍回傳這一頁送出的內容，排隊中的下一筆才能以它為底繼續合併；畫面再另外讀取最新資料。
    return merged ? remember(snapshot, bundle.sync, null) : bundle.state;
  }
  // 純讀取，不寫回。多數呼叫只看同步資訊，用到 state 時才複製一份。
  async function loadBundle() {
    const record = await read('documents', 'current');
    if (!record) return null;
    const { state, sync, key } = readRecord(record);
    latest = { key, state };
    let copy;
    return { sync, get state() { return copy ??= remember(structuredClone(state), sync); } };
  }
  // R5：資料讀不進來時的救援。先看原始內容，不經過 cleanState。
  const usable = raw => { try { return cleanState(raw); } catch { return null; } };
  async function inspectDamage() {
    const [raw, backups] = await Promise.all([read('documents', 'current'), read('backups')]);
    if (!raw) return { damaged: false, raw: null, newer: false, choices: [] };
    const state = usable(raw.state);
    let syncValid = true;
    try { if (raw.sync) validSync(structuredClone(raw.sync)); } catch { syncValid = false; }
    const damaged = !state || !syncValid;
    const newer = Number(raw.state?.schemaVersion) > SCHEMA_VERSION;
    const choices = [];
    if (damaged && !newer) {
      // 訓練內容完好、只有同步資訊壞掉時，優先保留目前內容。
      if (state) choices.push({ kind: 'current', createdAt: state.meta.updatedAt, state });
      for (const backup of backups.sort((a, b) => b.id - a.id)) {
        const copy = usable(backup.state);
        if (copy) { choices.push({ kind: 'backup', createdAt: backup.createdAt, state: copy }); break; }
      }
    }
    return { damaged, raw, newer, choices };
  }
  // 用救回的內容取代壞掉的資料。壞掉的原始內容在同一筆交易另存，之後仍可下載。
  // 沒有帶同步資訊時一律視為尚未同步，雲端已有資料就會請使用者選，不會直接蓋掉雲端。
  function replaceDamaged(state, cloud = null) {
    const snapshot = cleanState(state);
    return gate.run(() => new Promise((resolve, reject) => {
      const transaction = begin('documents', 'readwrite', { durability: 'strict' });
      const documents = transaction.objectStore('documents');
      let operationError = null;
      documents.get('current').onsuccess = event => {
        try {
          const raw = event.target.result;
          let healthy = false;
          try { healthy = Boolean(raw && cleanState(raw.state) && validSync(structuredClone(raw.sync))); } catch { /* 確定壞掉才取代。 */ }
          if (healthy) throw new Error(t('本機資料已經可以開啟，請重新整理。'));
          if (raw) documents.put({ ...raw, key: 'damaged', savedAt: new Date().toISOString() });
          const accountId = typeof raw?.sync?.accountId === 'string' && raw.sync.accountId ? raw.sync.accountId : null;
          const sync = validSync({ ...initialSync(snapshot, !cloud), accountId, ...cloud });
          const bundle = cloud ? adoptBundle({ state: snapshot, sync }, today()) : { state: initializeActivePlan(snapshot, today()), sync };
          documents.put({ key: 'current', ...bundle });
        } catch (error) { operationError = error; transaction.abort(); }
      };
      transaction.oncomplete = () => { announce(true); resolve(); };
      transaction.onabort = () => reject(writeFailure(transaction, operationError));
      transaction.onerror = () => {};
    }));
  }
  return {
    inspectDamage, replaceDamaged,
    async damagedCopy() { return (await read('documents', 'damaged')) ?? null; },
    async load() { const result = await loadBundle(); return result?.state ?? null; },
    loadBundle,
    initialize(defaultState) {
      const snapshot = cleanState(defaultState);
      return transact(previous => adoptBundle(previous && { state: previous.state, sync: previous.sync } || { state: snapshot, sync: initialSync(snapshot) }, today()));
    },
    atomicSync(expected, change, guard = () => true) {
      const snapshot = Object.hasOwn(change, 'state') ? check(change.state) : undefined;
      const syncChange = structuredClone(change.sync ?? {});
      return transact(previous => {
        if (!previous || !matchesSync(previous.sync, expected)) return null;
        const sync = { ...previous.sync, ...syncChange };
        if (snapshot || sync.editSeq === sync.syncedSeq) delete sync.progressionBackfillOnly;
        if (!snapshot) return { state: previous.state, sync };
        // 下載採用雲端修訂作基底。手動歷史還原的同步序號已由呼叫端增加一次。
        if (Object.hasOwn(syncChange, 'syncedSeq')) return adoptBundle({ state: snapshot, sync }, today());
        return { state: initializeActivePlan(snapshot, today()), sync };
      }, Boolean(change.backup), guard).then(announce);
    },
    save(state, options) { return write(state, false, options); },
    // 畫面持有的資料是否就是 latest 這一版。
    isCurrent(state, latest) { const known = versions.get(state); return Boolean(known) && known.key === versions.get(latest)?.key; },
    // 這份資料屬於哪個帳號；還沒綁定時為 null。
    accountOf(state) { return versions.get(state)?.accountId ?? null; },
    // 存檔時合併過其他分頁的更新，畫面還沒換上。
    isBehind(state) { return versions.get(state)?.key === null; },
    // 其他分頁寫入後通知；不支援 BroadcastChannel 時由回到畫面時重讀補上。
    subscribe(listener) { channel?.addEventListener('message', () => listener()); },
    archiveOld,
    importJSON(text) { return write(parseBackup(text), true); },
    async listBackups() { return (await read('backups')).sort((a, b) => b.id - a.id); },
    // 清單只需要時間與筆數。備份寫入後不會再改，算過的摘要另存，之後只讀新增的那幾份。
    async backupSummaries() {
      const known = new Map(((await read('documents', 'backup-summaries'))?.items ?? []).map(item => [item.id, item]));
      const ids = await gate.run(() => new Promise((resolve, reject) => {
        const request = begin('backups', 'readonly').objectStore('backups').getAllKeys();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }));
      const items = [];
      for (const id of ids.sort((a, b) => b - a).slice(0, MAX_BACKUPS)) {
        const backup = known.get(id) ?? await read('backups', id);
        if (backup) items.push(known.get(id) ?? { id, createdAt: backup.createdAt, sessions: backup.state.sessions.length, plans: backup.state.programs.length });
      }
      if (items.some(item => !known.has(item.id)) || known.size !== items.length) {
        const transaction = begin('documents', 'readwrite');
        transaction.objectStore('documents').put({ key: 'backup-summaries', items });
      }
      return items;
    },
    async restoreBackup(id) {
      const backup = await read('backups', id);
      if (!backup) throw new Error(t('找不到這份恢復副本。'));
      return write(backup.state, true);
    },
    close() { channel?.close(); db.close(); },
  };
}
