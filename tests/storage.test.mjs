import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, startSession, saveSession, updateRow, reviseProgram, addExtraRows } from '../src/core.mjs';
import { parseBackup, exportJSON } from '../src/storage.mjs';

function recordedState() {
  let state = createState('2026-11-23');
  const days = structuredClone(state.programs[0].days);
  days[0].items[0].sets = [{ id: 'set-storage', value: 5, weight: 100, rpe: 8, warmup: false }];
  state = reviseProgram(state, days, '2026-11-24');
  const session = startSession(state, 1, '2026-11-24');
  session.rows[0] = updateRow(session.rows[0], { value: 5, weight: 100, rpe: 8 }, true);
  return saveSession(state, session);
}

test('JSON 完整往返保留課表版本、排程、歷史與快照', () => {
  const state = recordedState();
  assert.deepEqual(parseBackup(exportJSON(state)), state);
  assert.equal(state.programs.length, 2);
  assert.equal(state.sessions.length, 1);
});

test('預設資料也可備份；第 2、4 天互相獨立', () => {
  const state = createState('2026-11-23');
  assert.deepEqual(parseBackup(exportJSON(state)), state);
  const days = state.programs[0].days;
  const fourthBefore = structuredClone(days[3]);
  days[1].items[0].sets.push({ id: 'only-day2', value: 5, weight: null, rpe: null, warmup: false });
  assert.deepEqual(days[3], fourthBefore);
});

test('拒絕無效 JSON、未知版本與不完整備份', () => {
  for (const text of ['{', 'null', '[]', '{}', '{"schemaVersion":99}']) {
    assert.throws(() => parseBackup(text));
  }
});

test('拒絕損壞的參照、重複 ID、錯誤日期與非數值資料', () => {
  const base = recordedState();
  const mutations = [
    s => { s.currentProgramId = 'missing'; },
    s => { s.programs[0].days[0].items[0].exerciseId = 'missing'; },
    s => { s.sessions[0].programId = 'missing'; },
    s => { s.progress.lastSessionId = 'missing'; },
    s => { s.exercises.push(structuredClone(s.exercises[0])); },
    s => { s.sessions[0].date = '2026-02-30'; },
    s => { s.sessions[0].rows[0].actual.value = '5'; },
    s => { s.sessions[0].rows[0].actual.rpe = 5; },
    s => { s.sessions[0].rows[0].actual.rpe = 8.2; },
    s => { s.sessions[0].rows[0].exercise.mode = 'unsupported'; },
    s => { s.sessions[0].rows[0].confirmed = 'true'; },
    s => { s.sessions[0].rows[0].weightInterpretation.effectiveWeight = -1; },
  ];
  for (const mutate of mutations) {
    const state = structuredClone(base);
    mutate(state);
    assert.throws(() => parseBackup(JSON.stringify(state)), mutate.toString());
  }
  assert.deepEqual(parseBackup(exportJSON(base)), base);
});

test('拒絕不一致的單側結構與徒手判讀', () => {
  const state = recordedState();
  state.sessions[0].rows[0].side = 'left';
  assert.throws(() => parseBackup(JSON.stringify(state)));
  state.sessions[0].rows[0].side = null;
  state.sessions[0].rows[0].weightInterpretation = { loadKind: 'bodyweight', effectiveWeight: 0 };
  assert.throws(() => parseBackup(JSON.stringify(state)));
});

test('拒絕跨課表項目重複的組 ID，避免開訓練後無法保存', () => {
  const state = recordedState();
  const program = state.programs.find(p => p.id === state.currentProgramId);
  program.days[0].items[1].sets.push(structuredClone(program.days[0].items[0].sets[0]));
  assert.throws(() => parseBackup(JSON.stringify(state)), /課表組 id 重複/);
});

test('單側左右可分開填值，但動作快照必須一致', () => {
  let state = recordedState();
  const farmer = state.exercises.find(e => e.name === '單側農夫走路');
  const session = addExtraRows(state.sessions[0], farmer);
  state = saveSession(state, session);
  assert.deepEqual(parseBackup(exportJSON(state)), state);
  const right = state.sessions[0].rows.find(r => r.added && r.side === 'right');
  right.exercise.muscle = '胸';
  right.exercise.mode = 'reps';
  assert.throws(() => parseBackup(JSON.stringify(state)), /左右動作快照/);
});
