import { NATIVE_MACHINE_POUNDS_VERSION, BODYWEIGHT_PROGRESSION_VERSION, nextProgramId, planExercise, rowStatus, weightInterpretation } from './core.mjs';
import { CARD_MEASURES_VERSION, physicalStock, selectableWeight } from './card-measures.mjs';
import { effectiveProgression } from './progression.mjs';
import { livePrograms } from './plans.mjs';
import { dumbbellDisplayWeight, nativeWeightFields, supportsMachineUnit } from './plates.mjs';
import { isMainRow } from './training-groups.mjs';

// 單位標錯的更正（P408）：機器上的數字沒錯，只是公斤與磅記反了，所以數字不變、只換單位。
// 達標、個人紀錄、圖表與升降重都由紀錄重算；訓練的目標必須和引用的課表版本一致，兩邊要一起改。
export const fixableUnit = move => selectableWeight(move) && !physicalStock(move);
const unitOf = values => values.weightUnit === 'lb' ? 'lb' : 'kg';
const wrong = (values, to) => values.weight != null && unitOf(values) !== to;
const matches = (move, { exerciseId, weightBasis }) => move.id === exerciseId && move.weightBasis === weightBasis && fixableUnit(move);

function relabel(values, to, basis) {
  if (!wrong(values, to)) return values;
  const { weightLb, weightUnit, inputWeightBasis, ...rest } = values;
  const fields = nativeWeightFields(weightUnit === 'lb' ? dumbbellDisplayWeight(values.weight, 'lb', weightLb) : values.weight, to, basis);
  if (fields.weightLb == null) delete fields.weightLb;
  return { ...rest, ...fields };
}

const rowsOf = (session, target) => session.rows.filter(row => matches(row.exercise, target));

// 可以更正的場次，由新到舊；只有目標單位錯、實做已經用對的也算，才不會一直顯示未達標。
export function unitFixSessions(state, target) {
  return state.sessions.map(session => ({ session, rows: rowsOf(session, target).filter(row => isMainRow(row) && !row.warmup && rowStatus(row).done) }))
    .filter(({ rows }) => rows.some(row => wrong(row.actual, target.to) || wrong(row.target, target.to)))
    .reverse().sort((a, b) => b.session.date.localeCompare(a.session.date));
}

export const archivedUnit = (state, { exerciseId, weightBasis, to }) => Boolean(state.archive?.lines.some(line =>
  line.exerciseId === exerciseId && line.weightBasis === weightBasis && ['kg', 'lb'].includes(line.unit) && line.unit !== to));

function setMoveUnit(move, to, step) {
  const next = { ...move };
  if (next.loadEquipment) next.loadEquipment = { ...next.loadEquipment, unit: to };
  if (supportsMachineUnit(next)) {
    if (to === 'lb') next.machineUnit = 'lb'; else delete next.machineUnit;
    if (step != null && next.machineStep == null) next.machineStep = step;
  } else if (to === 'lb') next.externalUnit = 'lb';
  else if (next.externalUnit) next.externalUnit = 'kg';
  return next;
}

function fixCard(card, basis, to) {
  const next = { ...card, sets: card.sets.map(set => relabel(set, to, basis)) };
  if (next.loadEquipment) next.loadEquipment = { ...next.loadEquipment, unit: to };
  else if (next.assistanceMachine) next.assistanceMachine = { ...next.assistanceMachine, unit: to };
  else if (basis === 'weighted' && (to === 'lb' || next.externalUnit)) next.externalUnit = to;
  return next;
}

function fixSession(session, program, target) {
  const { weightBasis, to } = target;
  const cards = new Map(program.days[session.day - 1].items.map(item => [item.id, item]));
  const steps = new Map();
  const plannedItems = session.plannedItems.map(item => {
    if (!matches(item.exercise, target)) return item;
    const card = cards.get(item.id);
    // 舊式卡片的級距只在升降重快照裡；磅制器材要寫在動作上，才不會被當成沒填級距。
    const step = card.loadEquipment || card.assistanceMachine ? null : item.progression?.equipment.step;
    steps.set(item.id, step);
    const next = { ...item, exercise: setMoveUnit(item.exercise, to, step), sets: item.sets.map(set => relabel(set, to, weightBasis)) };
    if (weightBasis === 'weighted' && card.externalUnit) next.exercise.externalUnit = card.externalUnit;
    if (item.progression) next.progression = { ...item.progression, equipment: { ...item.progression.equipment, unit: to } };
    return next;
  });
  const cardMeasures = session.cardMeasures && { ...session.cardMeasures };
  const rows = session.rows.map(row => {
    if (!matches(row.exercise, target)) return row;
    if (cardMeasures?.[row.itemId]?.weightUnit) cardMeasures[row.itemId] = { ...cardMeasures[row.itemId], weightUnit: to };
    const exercise = setMoveUnit(row.exercise, to, steps.get(row.itemId)), actual = relabel(row.actual, to, weightBasis);
    const planned = plannedItems.find(item => item.id === row.itemId);
    if (planned?.exercise.externalUnit) exercise.externalUnit = planned.exercise.externalUnit;
    return { ...row, exercise, actual, target: relabel(row.target, to, weightBasis), weightInterpretation: weightInterpretation(exercise, actual) };
  });
  return { ...session, programId: program.id, plannedItems, rows, ...(cardMeasures ? { cardMeasures } : {}) };
}

// target = { exerciseId, weightBasis, to }。課表（含備用的）一律一起改；sessionIds 是使用者勾選的場次。
// draft 是還沒計次、不在 state 裡的進行中訓練，有這個動作就一起改。
export function correctUnits(state, target, sessionIds, draft = null) {
  const { exerciseId, weightBasis, to } = target;
  const move = state.exercises.find(entry => entry.id === exerciseId), chosen = new Set(sessionIds), live = livePrograms(state);
  const candidates = new Set(unitFixSessions(state, target).map(({ session }) => session.id));
  const usesCard = session => session.plannedItems.some(item => matches(item.exercise, target));
  // 排了但沒做的場次沒有紀錄可選，跟著課表走，不必為它多留一個版本。
  const fixes = session => chosen.has(session.id) || !candidates.has(session.id) && usesCard(session) && !rowsOf(session, target).some(row => rowStatus(row).done);
  const isCard = item => item.exerciseId === exerciseId && matches(planExercise(move, item, state), target);
  let sharedStep = null;
  const programs = [], moved = new Map();
  const users = [...state.sessions, ...(draft ? [draft] : [])];
  const added = [];
  for (const program of state.programs) {
    // 舊版本的卡片可能沿用當時的動作設定，以引用它的訓練快照為準。
    const snapshots = new Set(users.filter(session => session.programId === program.id).flatMap(session =>
      session.plannedItems.filter(item => matches(item.exercise, target)).map(item => item.id)));
    const concerns = item => snapshots.has(item.id) || item.exerciseId === exerciseId && live.has(program.id) && isCard(item);
    const affected = users.filter(session => session.programId === program.id && usesCard(session));
    if (!program.days.some(day => day.items.some(concerns)) || !live.has(program.id) && !affected.some(fixes)) { programs.push(program); continue; }
    const fixed = { ...program, days: program.days.map(day => ({ ...day, items: day.items.map(item => {
      if (!concerns(item)) return item;
      if (live.has(program.id) && !item.loadEquipment && !item.assistanceMachine) {
        sharedStep ??= effectiveProgression(program.progressionDefaults, item.progression)?.step ?? null;
      }
      return fixCard(item, weightBasis, to);
    }) })) };
    // 使用中的版本可能被其他分頁或裝置上未存的訓練引用，另存新版本，不改寫原本的。
    if (!live.has(program.id) && affected.every(fixes)) {
      programs.push(fixed); moved.set(program.id, fixed); continue;
    }
    fixed.id = nextProgramId([...state.programs, ...added]);
    added.push(fixed); moved.set(program.id, fixed);
    programs.push(program);
    if (!live.has(program.id)) programs.push(fixed);
  }
  // 使用中的新版本排在最後，和平常儲存課表一樣。
  programs.push(...added.filter(program => !programs.includes(program)));
  const pointer = id => live.has(id) ? moved.get(id)?.id ?? id : id;
  const apply = session => usesCard(session) && fixes(session) ? fixSession(session, moved.get(session.programId), target)
    : chosen.has(session.id) ? fixSession(session, state.programs.find(program => program.id === session.programId), target) : session;
  const step = move.machineStep ?? sharedStep ?? 1;
  const exercises = state.exercises.map(entry => {
    if (entry !== move) return entry;
    const next = matches(entry, target) ? setMoveUnit(entry, to, to === 'lb' ? step : null) : { ...entry };
    // 額外負重的單位記在課表卡上，動作本身不存。
    if (weightBasis === 'weighted') delete next.externalUnit;
    if (weightBasis === 'assisted' && (entry.sharedAssistance || entry.weightBasis !== 'assisted')) {
      next.sharedAssistance = { step, ...entry.sharedAssistance, unit: to };
    }
    return next;
  });
  const next = { ...state, exercises, programs, sessions: state.sessions.map(apply), currentProgramId: pointer(state.currentProgramId) };
  if (state.plans) next.plans = state.plans.map(plan => plan.programId ? { ...plan, programId: pointer(plan.programId) } : plan);
  const targets = state.profile.liftTargets?.[exerciseId];
  // 重量目標跟著紀錄走：還留著舊單位的場次時不動，避免目標和紀錄對不上。
  if (targets && [...candidates].every(id => chosen.has(id))) {
    const old = goal => goal.weightBasis === weightBasis && goal.unit !== to;
    const active = targets.some(goal => goal.weightBasis === weightBasis && goal.unit === to && goal.doneAt === undefined);
    next.profile = { ...state.profile, liftTargets: { ...state.profile.liftTargets,
      [exerciseId]: targets.map(goal => old(goal) && !(active && goal.doneAt === undefined) ? { ...goal, unit: to } : goal) } };
  }
  const shared = exercises.find(entry => entry.id === exerciseId).sharedAssistance;
  next.schemaVersion = Math.max(state.schemaVersion, NATIVE_MACHINE_POUNDS_VERSION, weightBasis === 'weighted' ? BODYWEIGHT_PROGRESSION_VERSION : 0, shared ? CARD_MEASURES_VERSION : 0);
  return { state: next, session: draft && apply(draft) };
}
