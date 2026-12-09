import { createState, createPlanItem, planExercise, reviseProgram, startSession, updateRow, saveSession, setRowRackPosition, updateSessionBodyweight, weightInterpretation } from '../src/core.mjs';
import { nativeWeightFields, snapshotWeightUnit } from '../src/plates.mjs';
import { appendLibraryExercises } from '../src/library.mjs';

export const WEEK = '2026-11-23';
export const AFTER_WEEK = '2026-11-30';

// A four-day format-16 plan saved before the one-time initialization existed.
export function uninitializedPlan(date = WEEK) {
  const state = createState(date);
  state.schemaVersion = 16;
  delete state.profile.progressionRolesInitialized;
  const days = state.programs[0].days;
  for (const day of days.slice(1)) for (const card of day.items) {
    delete card.progression;
    delete card.progressionSince;
  }
  for (const set of days[1].items[0].sets) set.weight = 80;
  for (const set of days[1].items[2].sets) Object.assign(set, { value: 12, weight: 11.34, weightLb: 25 });
  return state;
}

// These progression scenarios start with an installed format-12 plan and exercise its later upgrades.
export function bodyweightPlan(name, options = {}) {
  const state = createState('2026-11-30');
  const carry = state.programs[0].days[3].items.at(-1);
  delete carry.loadEquipment;
  delete carry.weightBasis;
  state.schemaVersion = 12;
  delete state.profile.progressionRolesInitialized;
  const move = state.exercises.find(exercise => exercise.name === name);
  Object.assign(move, options.exercise);
  const card = createPlanItem(move, 'bw-slot');
  if (options.exercise?.weightBasis === 'added') delete card.weightBasis;
  Object.assign(card, options.card);
  const planned = planExercise(move, card, state.exercises);
  const unit = snapshotWeightUnit(planned);
  card.sets = [1, 2, 3].map(i => ({ id: 'work-' + i, value: options.target ?? 8, rpe: null, warmup: false,
    ...nativeWeightFields(options.weight ?? null, unit, planned.weightBasis) }));
  if (options.warmup) card.sets.unshift({ ...card.sets[0], id: 'warm', warmup: true, value: 5,
    ...nativeWeightFields(options.warmup, unit, planned.weightBasis) });
  const other = { ...card, id: 'other-day', sets: card.sets.map(s => ({...s, id: 'other-' + s.id})) };
  const days = [{ day: 1, items: [card] }, { day: 2, items: [other] }];
  if (options.exercise?.weightBasis === 'added') {
    state.programs[0].days = structuredClone(days);
    for (const day of state.programs[0].days) day.items[0].progressionSince = state.currentProgramId;
  }
  return reviseProgram(state, days, '2026-11-30');
}

export function recordBodyweightSets(state, options = {}) {
  let session = startSession(state, options.day ?? 1, options.date ?? '2026-12-01');
  if (options.bodyweight != null) session = updateSessionBodyweight(session, options.bodyweight);
  const work = session.rows.filter(row => !row.warmup);
  for (const [i, row] of work.entries()) {
    const values = { value: options.reps?.[i] ?? 12, rpe: options.rpes ? options.rpes[i] : 8 };
    if (options.loads) Object.assign(values, nativeWeightFields(options.loads[i], snapshotWeightUnit(row.exercise), row.exercise.weightBasis));
    const index = session.rows.findIndex(entry => entry.id === row.id);
    session.rows[index] = updateRow(row, values, i !== options.unchecked);
    if (options.holes) session = setRowRackPosition(session, row.id, options.holes[i]);
  }
  session.ended = true;
  if (options.light) session.lightDay = true;
  return saveSession(state, session);
}

// A historical format-6/7 revision, including overrides that its writer allowed.
export function legacyEquipmentRevision(state, days, version, date) {
  const program = { id: 'legacy-equipment', effectiveDate: date, days: structuredClone(days).map((day, i) => ({ ...day, day: i + 1 })) };
  return { ...state, schemaVersion: version, programs: [...state.programs, program], currentProgramId: program.id };
}

export function legacyProgressionDefaults() {
  const load = { increment: 2.5, step: 2.5, failCount: 2, deloadMin: 5, deloadMax: 10 };
  return {
    main: { easyRpe: 7, repeatRpe: 8, holdRpe: 9, successCount: 2, ...load },
    accessory: { minReps: 8, maxReps: 12, topRpe: 8, successCount: 1, ...load },
  };
}

// 9f78e74 建立的四日空白課表，供舊格式備份、同步與升版案例使用。
export function legacyState(date) {
  const state = createState(date);
  delete state.profile.progressionRolesInitialized;
  for (const move of state.exercises) delete move.equipmentOrigin;
  state.schemaVersion = 5;
  state.exercises.find(move => move.id === 'exercise-6').weightBasis = 'bodyweight';
  delete state.exercises.find(move => move.id === 'exercise-14').equipmentZone;
  const schedule = [
    [[1, 4, 4], [2, 2, 6], [3, 2, 8], [4, 3, 8]],
    [[5, 4, 4], [6, 3, 5], [7, 2, 6], [8, 3, 6]],
    [[9, 3, 3], [10, 3, 4], [11, 2, 8], [12, 2, null]],
    [[5, 3, 6], [13, 3, 5], [6, 3, 6], [8, 2, 8], [14, 2, null]],
  ];
  state.programs = [{ id: 'program-1', effectiveDate: date, days: schedule.map((entries, d) => ({
    day: d + 1, items: entries.map(([exercise, count, value], i) => ({
      id: `item-${d + 1}-${i + 1}`, exerciseId: `exercise-${exercise}`,
      sets: Array.from({ length: count }, (_, s) => ({
        id: `set-${d + 1}-${i + 1}-${s + 1}`, value, weight: null, rpe: null, warmup: false,
      })),
    })),
  })) }];
  return state;
}

// 將以新版預設建立的測試資料還原為舊版實際保存的口徑與欄位。
export function asFormat4Backup(state) {
  const old = structuredClone(state);
  delete old.profile.progressionRolesInitialized;
  old.schemaVersion = 4;
  delete old.profile.setPresets;
  const oldAdded = new Set(appendLibraryExercises([], { legacy: true }).filter(move => move.weightBasis === 'added').map(move => move.name));
  const downgrade = move => {
    delete move.trackRack;
    if (oldAdded.has(move.name) && ['bodyweight', 'weighted'].includes(move.weightBasis)) move.weightBasis = 'added';
  };
  old.exercises = old.exercises.filter(move => !['library-back-16', 'library-back-17'].includes(move.id));
  old.exercises.forEach(downgrade);
  for (const session of old.sessions) {
    delete session.planIncludesRpe;
    delete session.rackPositions;
    for (const item of session.plannedItems) downgrade(item.exercise);
    for (const row of session.rows) {
      downgrade(row.exercise);
      if (Object.hasOwn(row, 'bodyweightReference')) {
        delete row.bodyweightReference;
        row.actual.weight = row.target.weight;
        row.weightInterpretation = weightInterpretation(row.exercise, row.actual);
      }
    }
  }
  return old;
}

export function asFormat3Backup(state) {
  const old = asFormat4Backup(state);
  old.schemaVersion = 3;
  delete old.bodyweights;
  for (const field of ['height', 'sex', 'birthYear', 'bodyFat']) delete old.profile[field];
  return old;
}

// 還原階段三原有的動作清單與腿彎舉設定，供升版案例建立舊資料。
export function asFormat2Backup(state) {
  const old = asFormat3Backup(state);
  old.schemaVersion = 2;
  old.exercises = old.exercises.filter(move => !move.id.startsWith('library-'));
  const oldLegCurl = move => {
    if (move.id === 'exercise-11' && move.weightBasis === 'machine') move.weightBasis = 'barbell';
  };
  old.exercises.forEach(oldLegCurl);
  for (const session of old.sessions) {
    for (const item of session.plannedItems) oldLegCurl(item.exercise);
    for (const row of session.rows) oldLegCurl(row.exercise);
  }
  return old;
}

// 產生 v6 實際保存的資料形狀（資料格式版本 1）。
export function asV6Backup(state) {
  const old = asFormat2Backup(state);
  old.schemaVersion = 1;
  const { background, question, unit } = old.profile;
  old.profile = { background, question, unit };
  const legacyExercise = ({ id, name, muscle, mode, unilateral, weightBasis }) => ({ id, name, muscle, mode, unilateral, weightBasis });
  old.exercises = old.exercises.map(legacyExercise);
  for (const session of old.sessions) {
    delete session.manualDuration;
    for (const item of session.plannedItems) item.exercise = legacyExercise(item.exercise);
    for (const row of session.rows) {
      row.exercise = legacyExercise(row.exercise);
      delete row.confirmedAt;
      delete row.failed;
    }
  }
  return old;
}

export function fixtureState() {
  const state = createState(WEEK);
  delete state.profile.progressionRolesInitialized;
  state.schemaVersion = 5;
  state.exercises = [{
    id: 'squat', name: '深蹲', muscle: '股四頭', mode: 'reps',
    unilateral: false, weightBasis: 'barbell', note: '', restSeconds: 180, trackRack: false,
  }];
  state.programs = [{
    id: 'program-fixture', effectiveDate: WEEK,
    days: [4, 5, 4, 5].map((count, index) => ({
      day: index + 1,
      items: [{
        id: `item-${index + 1}`, exerciseId: 'squat',
        sets: Array.from({ length: count }, (_, set) => ({
          id: `set-${index + 1}-${set + 1}`, value: 5, weight: 100, rpe: null, warmup: false,
        })),
      }],
    })),
  }];
  state.currentProgramId = 'program-fixture';
  state.sessions = [];
  state.progress = { lastDay: null, lastSessionId: null };
  return state;
}

export function completeDay(state, day, date = WEEK, count = Infinity) {
  let session = startSession(state, day, date);
  session.rows = session.rows.map((row, index) => index < count
    ? updateRow(row, { ...row.actual }, true) : row);
  return saveSession(state, session);
}

export function completeDays(days, state = fixtureState(), dates = []) {
  return days.reduce((current, day, index) => completeDay(
    current, day, dates[index] || `${WEEK.slice(0, 8)}${23 + index}`,
  ), state);
}

let rowSequence = 0;
export function makeRow(options = {}) {
  const id = `row-${++rowSequence}`;
  const { exercise = {}, target = {}, actual = {}, ...rest } = options;
  const row = {
    id, itemId: 'item', setId: id,
    exercise: {
      id: 'squat', name: '深蹲', muscle: '股四頭', mode: 'reps',
      unilateral: false, weightBasis: 'barbell', note: '', restSeconds: 180, trackRack: false, ...exercise,
    },
    side: null,
    target: { value: null, weight: null, rpe: null, ...target },
    actual: { value: null, weight: null, rpe: null, ...actual },
    confirmed: false, confirmedAt: null, failed: false, warmup: false, added: false, ...rest,
  };
  return updateRow(row, row.actual, row.confirmed);
}

export function rowSession(rows, date = WEEK) {
  return {
    id: 'session-rows', date, day: 1, programId: 'program-fixture', rows,
    bodyweight: null, notes: '', manualDuration: null, counted: true, ended: false,
  };
}

export function farmerRows(confirmedRight = true) {
  const exercise = {
    id: 'farmer', name: '單側農夫走路', muscle: '握力／前臂',
    mode: 'steps', unilateral: true, weightBasis: 'dumbbell',
  };
  return ['left', 'right'].map((side, index) => makeRow({
    exercise, side, setId: 'paired-set',
    target: { value: 30, weight: 24 },
    actual: { value: 30, weight: 24, rpe: 8 + index },
    confirmed: side === 'left' || confirmedRight,
  }));
}
