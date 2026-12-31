// 內建的三種課表。標準是新安裝的預設；第一次使用時三選一，之後在「選擇課表」直接選。
import { createPlanItem, createState, currentProgram, planExercise, saveProgramDraft } from './core.mjs';
import { t } from './i18n.mjs';
import { libraryEquipmentId } from './plan-equipment.mjs';
import { convertedStep } from './card-measures.mjs';
import { nativeWeightFields, snapshotWeightUnit, supportsMachineUnit } from './plates.mjs';
import { nearestLoad } from './progression.mjs';
import { activePlanId, hasPlans, planList, planName, planTemplate } from './plans.mjs';
import { copyPlan, renamePlan } from './plan-switch.mjs';

// [動作, 組數, 次數（可逐組）, 休息秒數（組合內為 null）, { kg | lb 起始重量, side 換邊秒數, group 組合, range 次數區間 }]
const beginner = [
  [['腿推', 3, 10, 120, { kg: 25 }], ['坐姿腿彎舉', 3, 10, 90, { kg: 10 }], ['腿伸展', 2, 10, 90, { kg: 10 }],
    ['髖外展機', 2, 10, 90, { kg: 15 }], ['坐姿提踵', 2, 10, 60, { kg: 10 }], ['機械卷腹', 3, 10, 60, { kg: 10 }]],
  [['機械坐姿推胸', 3, 10, 120, { kg: 5 }], ['滑輪下拉', 3, 10, 120, { kg: 10 }], ['機械肩推', 2, 10, 90, { kg: 5 }],
    ['坐姿滑輪划船', 3, 10, 120, { kg: 10 }], ['繩索下壓', 2, 10, 60, { kg: 5 }], ['滑輪彎舉', 2, 10, 60, { kg: 5 }]],
  [['高腳杯深蹲', 3, 10, 120, { lb: 10 }], ['機械臀推', 3, 10, 120, { kg: 20 }], ['坐姿腿彎舉', 3, 10, 90, { kg: 10 }],
    ['腿伸展', 2, 10, 90, { kg: 10 }], ['站姿提踵機', 2, 10, 60, { kg: 20 }], ['機械卷腹', 3, 10, 60, { kg: 10 }]],
  [['滑輪下拉', 3, 10, 120, { kg: 10 }], ['機械坐姿推胸', 3, 10, 120, { kg: 5 }], ['機械划船', 3, 10, 120, { kg: 10 }],
    ['蝴蝶機夾胸', 2, 10, 90, { kg: 5 }], ['機械側平舉', 2, 10, 60, { kg: 5 }], ['反向蝴蝶機', 2, 10, 60, { kg: 5 }]],
];
const standard = [
  [['低背槓深蹲', 3, 5, 180, { kg: 40 }], ['羅馬尼亞硬舉', 3, 6, 180, { kg: 30 }], ['啞鈴保加利亞分腿蹲', 3, 8, 180, { lb: 10 }],
    ['懸垂屈膝抬腿', 3, 8, 90]],
  [['槓鈴臥推', 4, 4, 180, { kg: 30 }], ['引體向上', 4, 8, 120, { kg: 40 }], ['上斜啞鈴臥推', 3, 8, 180, { lb: 20 }], ['反向划船', 4, 8, 120]],
  [['硬舉', 3, 5, 180, { kg: 50 }], ['高腳杯深蹲', 3, 8, 180, { lb: 25 }], ['腿彎舉', 3, 8, 120, { kg: 20 }], ['單側農夫走路', 3, 40, 90, { lb: 30 }]],
  [['槓鈴臥推', 3, 5, 180, { kg: 30 }], ['引體向上', 4, 8, 120, { kg: 40 }], ['槓鈴站姿肩推', 4, 8, 120, { kg: 20 }], ['反向划船', 4, 8, 120],
    ['手提箱走路', 3, 40, 90, { lb: 20 }]],
];
const A = { group: 'A', transition: 15 }, B = { group: 'B', transition: 15 }, straight = { group: 'A', transition: 0 };
const advanced = [
  [['低背槓深蹲', 4, 4, 180], ['羅馬尼亞硬舉', 3, 6, 180], ['啞鈴保加利亞分腿蹲', 3, 8, 180, { side: 15 }],
    ['懸垂屈膝抬腿', 3, 11, null, straight], ['啞鈴側平舉', 3, 8, null, straight]],
  [['槓鈴臥推', 5, 3, 180], ['引體向上', 4, 6, 150, { range: [5, 8] }], ['上斜啞鈴臥推', 3, 7, 120, { range: [5, 8] }], ['反向划船', 4, [11, 10, 10, 10], 120],
    ['繩索下壓', 3, 10, null, A], ['臉拉', 3, 15, null, { ...A, range: [12, 15] }], ['單手屈肘壺鈴行走', 3, 30, null, { ...A, side: 15 }]],
  [['硬舉', 3, 3, 180], ['前蹲舉', 3, 8, 180], ['腿彎舉', 3, 9, null, A], ['站姿提踵機', 3, 9, null, A],
    ['啞鈴側平舉', 3, 12, null, B], ['單側農夫走路', 3, 50, null, { ...B, side: 15 }]],
  [['槓鈴臥推', 4, 8, 180], ['引體向上', 4, 10, 150], ['槓鈴站姿肩推', 3, 8, 150], ['反向划船', 3, 10, 120],
    ['繩索下壓', 3, 10, null, A], ['繩索錘式彎舉', 3, 8, null, A], ['單手屈肘壺鈴行走', 3, 30, null, { ...A, side: 15 }]],
];
const ROUND_REST = 90;
export const TEMPLATES = Object.freeze({
  beginner: { name: '新手', hint: '器械為主', days: beginner },
  standard: { name: '標準', hint: '自由重量', days: standard },
  advanced: { name: '進階', hint: '', days: advanced },
});
export const templateDayCount = key => TEMPLATES[key].days.length;
export const templateSetCount = key => TEMPLATES[key].days.flat().reduce((sum, [, count]) => sum + count, 0);

// 動作可能改過名，先認內建身分，再認名稱。
function findMove(state, standardIds, name) {
  const id = standardIds.get(name);
  return (id ? state.exercises.find(move => libraryEquipmentId(move, state) === id) : undefined) ??
    state.exercises.find(move => move.name === name);
}
let catalogueIds;
function standardIds() {
  if (!catalogueIds) {
    const fresh = createState('2026-01-01');
    catalogueIds = new Map(fresh.exercises.map(move => [move.name, libraryEquipmentId(move, fresh)]));
  }
  return catalogueIds;
}

// 起始重量依使用者自己的器材單位換算，並改成配得出來的重量。
function startingWeight(move, card, { kg, lb }, state, defaults) {
  if (kg === undefined && lb === undefined) return { weight: null };
  const unit = snapshotWeightUnit(move), from = kg === undefined ? 'lb' : 'kg';
  let value = kg ?? lb;
  if (unit !== from) {
    const wanted = convertedStep(value, from, unit);
    // 機台沒有重量清單，取每格重量的整數倍；其他器材從庫存找最近的。
    value = supportsMachineUnit(move) && move.machineStep ? Math.max(1, Math.round(wanted / move.machineStep)) * move.machineStep
      : nearestLoad(wanted, wanted, { move, config: card.progression, defaults, profile: state.profile, unit });
  }
  const fields = nativeWeightFields(value, unit, move.weightBasis);
  if (fields.weightLb == null) delete fields.weightLb;
  return fields;
}

function templateDays(key, state, prefix) {
  const ids = standardIds(), defaults = currentProgram(state).progressionDefaults;
  return TEMPLATES[key].days.map((entries, dayIndex) => ({ day: dayIndex + 1, items: entries.map(([name, count, value, rest, options = {}], index) => {
    const move = findMove(state, ids, name);
    if (!move) throw new Error(t('找不到動作'));
    const card = createPlanItem(move, `${prefix}-${dayIndex + 1}-${index + 1}`, state);
    if (rest !== null) card.restSeconds = rest;
    if (options.side) card.sideRestSeconds = options.side;
    if (options.group) {
      card.group = `group-${options.group}`;
      if (entries[index - 1]?.[4]?.group !== options.group) Object.assign(card, { transitionSeconds: options.transition, roundRestSeconds: ROUND_REST });
    }
    if (options.range) card.progression.overrides = { minReps: options.range[0], maxReps: options.range[1] };
    const weight = startingWeight(planExercise(move, card, state), card, options, state, defaults);
    card.sets = Array.from({ length: count }, (_, set) => ({
      id: `${card.id}-set-${set + 1}`, value: Array.isArray(value) ? value[set] : value, rpe: null, warmup: false, ...weight,
    }));
    return card;
  }) }));
}

// 新安裝的資料：預設就是標準課表，仍只有第一版。
export function createStartState(date) {
  const state = createState(date), next = saveProgramDraft(state, templateDays('standard', state, 'standard'), date);
  const { id } = state.programs[0], program = { ...currentProgram(next), id };
  for (const item of program.days.flatMap(day => day.items)) item.progressionSince = id;
  return { ...next, programs: [program], currentProgramId: id };
}

// 還沒練過、也沒改過課表。
export const needsPlanChoice = state => state.programs.length === 1 && state.currentProgramId === 'program-1' &&
  !state.sessions.length && !state.archive && !hasPlans(state);

export function startWithTemplate(state, key, date) {
  const next = saveProgramDraft(state, templateDays(key, state, key), date);
  return key === 'standard' ? next : renamePlan(next, activePlanId(next), t(TEMPLATES[key].name));
}

function freeName(state, base) {
  const used = new Set(planList(state).map(plan => t(planName(state, plan))));
  let name = base;
  for (let number = 2; used.has(name); number++) name = `${base} ${number}`;
  return name;
}

// 還沒在清單上的內建課表。改過名的算使用者自己的，內建那份照樣列出。
export function availableTemplates(state) {
  return Object.keys(TEMPLATES).filter(key => {
    const base = t(TEMPLATES[key].name);
    return !planList(state).some(plan => planTemplate(state, plan.id) === key && t(planName(state, plan)).replace(/ \d+$/, '') === base);
  });
}

// 加成另外一份並改用它；原本的課表留著。
export function addTemplatePlan(state, key, date) {
  const copied = copyPlan(state, freeName(state, t(TEMPLATES[key].name)), date);
  const next = saveProgramDraft(copied, templateDays(key, copied, `${activePlanId(copied)}-${key}`), date);
  // 複製只用來建立新的一份，不留下多一版。
  return { ...next, programs: next.programs.filter(program => program.id !== copied.currentProgramId) };
}
