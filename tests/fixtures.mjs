import { createState, startSession, updateRow, saveSession, weightInterpretation } from '../src/core.mjs';
import { appendLibraryExercises } from '../src/library.mjs';

export const WEEK = '2026-11-23';
export const AFTER_WEEK = '2026-11-30';

// 將以新版預設建立的測試資料還原為舊版實際保存的口徑與欄位。
export function asFormat4Backup(state) {
  const old = structuredClone(state);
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
