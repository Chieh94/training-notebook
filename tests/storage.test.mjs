import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, startSession, saveSession, updateRow, reviseProgram, addExtraRows, sessionSummary, weeklySummary, exportWeekly } from '../src/core.mjs';
import { parseBackup, exportJSON, initialSync, matchesSync } from '../src/storage.mjs';
import { asFormat2Backup, asFormat3Backup, asFormat4Backup, asV6Backup, legacyState } from './fixtures.mjs';

test('新個人資料留白；舊背景和提問逐字保留，新增的訓練目標可往返備份', () => {
  const state = createState('2026-12-04');
  const { trainingGoal, background, question } = state.profile;
  assert.deepEqual([trainingGoal, background, question], ['', '', '']);
  delete state.profile.trainingGoal;
  Object.assign(state.profile, { background: '平常做臥推，\n每週三天。  ', question: '  希望了解進度。' });
  const legacy = legacyState('2026-12-04');
  legacy.profile = structuredClone(state.profile);
  for (const input of [state, asV6Backup(legacy)]) {
    const upgraded = parseBackup(JSON.stringify(input));
    assert.equal(upgraded.profile.trainingGoal, '');
    assert.equal(upgraded.profile.background, state.profile.background);
    assert.equal(upgraded.profile.question, state.profile.question);
    upgraded.profile.trainingGoal = '增加肌力';
    assert.deepEqual(parseBackup(exportJSON(upgraded)).profile, upgraded.profile);
  }
  state.profile.trainingGoal = null;
  assert.throws(() => parseBackup(JSON.stringify(state)), /訓練目標/);
});

test('舊備份保留原本欄位，已選音效可匯出再匯入', () => {
  const state = createState('2026-12-04');
  assert.equal(state.profile.restSound, 'boxing');
  delete state.profile.restSound;
  assert.deepEqual(parseBackup(exportJSON(state)).profile, state.profile);
  for (const sound of ['beeps', 'two-tone']) {
    state.profile.restSound = sound;
    assert.equal(parseBackup(exportJSON(state)).profile.restSound, sound);
  }
  state.profile.restSound = {};
  assert.throws(() => parseBackup(JSON.stringify(state)), /App 內休息提示音/);
});

function recordedState() {
  let state = legacyState('2026-11-23');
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

test('匯入 v6 JSON 補齊動作、所有快照及設定，保留原值、組數、RPE 與未完成', () => {
  const state = recordedState();
  const legacy = asV6Backup(state);
  const upgraded = parseBackup(JSON.stringify(legacy));
  assert.equal(upgraded.schemaVersion, 5);
  assert.equal(legacy.exercises.length, 14);
  assert.equal(upgraded.exercises.length, 167);
  assert.equal(upgraded.exercises.find(move => move.id === 'exercise-11').weightBasis, 'barbell');
  for (const exercise of [...upgraded.exercises.filter(move => !move.trackRack), ...upgraded.sessions[0].plannedItems.map(item => item.exercise), ...upgraded.sessions[0].rows.map(row => row.exercise)]) {
    assert.equal(exercise.note, ''); assert.equal(exercise.restSeconds, 180);
  }
  for (const row of upgraded.sessions[0].rows) {
    assert.equal(row.failed, false); assert.equal(row.confirmedAt, null);
  }
  assert.equal(upgraded.sessions[0].manualDuration, null);
  assert.deepEqual(asV6Backup(upgraded), legacy);
  assert.deepEqual(sessionSummary(upgraded.sessions[0]), sessionSummary(legacy.sessions[0]));
  assert.deepEqual(weeklySummary(upgraded, '2026-11-23', '2026-11-29').stats.rpe, { average: 8, count: 1 });
  assert.equal(upgraded.profile.barWeight, 20);
  assert.deepEqual(upgraded.profile.plates.map(plate => plate.weight), [25, 20, 15, 10, 5, 2.5, 1.25]);
  assert.equal(upgraded.profile.shortcutEnabled, false); assert.equal(upgraded.profile.shortcutName, '健身休息');
});

test('格式 2 至 5 對各口徑與資料欄位執行驗證，損壞資料不當成舊備份', () => {
  for (const mutate of [
    s => { delete s.exercises[0].note; }, s => { s.exercises[0].restSeconds = -3; },
    s => { s.profile.plates[0].pairs = 0.5; }, s => { s.profile.plates[0].weight = 0; },
    s => { s.sessions[0].rows[0].failed = '否'; }, s => { s.sessions[0].rows[0].confirmedAt = '無效'; },
    s => { s.sessions[0].manualDuration = -1; }, s => { s.sessions[0].rows[0].actual.weight = -20; },
  ]) {
    for (const state of [asFormat2Backup(recordedState()), asFormat3Backup(recordedState()), asFormat4Backup(recordedState()), recordedState()]) {
      mutate(state);
      assert.throws(() => parseBackup(JSON.stringify(state)));
    }
  }
});

test('格式 2 逐版升級時只補建動作與身體資料，原有同名、訓練及統計維持原樣', () => {
  const old = asFormat2Backup(recordedState());
  const pull = old.exercises.find(move => move.name === '引體向上');
  Object.assign(pull, { name: ' 引體向上 ', note: '自訂備註', restSeconds: 74 });
  old.exercises.push({ ...pull, id: 'duplicate-pull', name: '引體向上', restSeconds: 42 });
  old.exercises.push({ ...pull, id: 'custom-row', name: '我的划船' });
  const row = old.sessions[0].rows[0];
  Object.assign(row, { failed: true, confirmedAt: '2026-11-24T10:00:00Z' });
  Object.assign(row.exercise, { restSeconds: 53, note: '歷史快照' });
  const text = JSON.stringify(old);
  const upgraded = parseBackup(text);
  const { exercises, ...unchanged } = asFormat3Backup(upgraded);
  assert.equal(upgraded.schemaVersion, 5);
  assert.deepEqual({ ...unchanged, schemaVersion: 2, exercises: exercises.slice(0, old.exercises.length) }, old);
  assert.equal(exercises.filter(e => e.name.trim() === '引體向上').length, 2);
  assert.equal(exercises.length, 167);
  assert.deepEqual(parseBackup(text), upgraded, '同一份舊資料在兩台本機獨立升版');
  const args = ['2026-11-23', '2026-11-29'];
  const oldSummaryFields = (key, value) => ['trackRack', 'rackPositions'].includes(key) ? undefined : value;
  assert.deepEqual(JSON.parse(JSON.stringify(weeklySummary(upgraded, ...args), oldSummaryFields)),
    JSON.parse(JSON.stringify(weeklySummary(old, ...args), oldSummaryFields)));
  assert.equal(exportWeekly(upgraded, ...args), exportWeekly(old, ...args));
});

test('格式 4 只補兩種握法，保留刪改、碰撞、身體資料與純計時原口徑', () => {
  const old = asFormat4Backup(recordedState());
  old.profile.height = 170;
  old.bodyweights = [{ id: 'w', value: 78.5, date: '2026-11-24', createdAt: '2026-11-24T11:00:00Z' }];
  old.exercises = old.exercises.filter(move => move.name !== '暫停臥推');
  old.exercises.find(move => move.name === '地板臥推').name = '我的地板臥推';
  old.exercises.find(move => move.name === '棒式').weightBasis = 'machine';
  old.exercises.push({ ...old.exercises[0], id: 'library-back-16', name: '自用項目' });
  old.exercises.push({ ...old.exercises[0], id: 'my-grip', name: ' 反向划船（反手） ' });
  const migrated = parseBackup(JSON.stringify(old));
  assert.equal(migrated.schemaVersion, 5);
  assert.deepEqual(migrated.exercises.slice(0, old.exercises.length), old.exercises.map(move => ({ ...move, trackRack: false })));
  assert.deepEqual(migrated.exercises.slice(old.exercises.length).map(move => [move.name, move.id, move.trackRack]),
    [['反向划船（正手）', 'library-back-16-b', true]]);
  assert.deepEqual(migrated.sessions[0].rackPositions, {});
  assert.deepEqual(migrated.bodyweights, old.bodyweights);
  assert.equal(migrated.profile.height, 170);
  const args = ['2026-11-23', '2026-11-29'];
  assert.equal(exportWeekly(migrated, ...args), exportWeekly(old, ...args));
  assert.deepEqual(parseBackup(exportJSON(migrated)), migrated);
  for (const version of [3, 4]) {
    const invalid = version === 3 ? asFormat3Backup(recordedState()) : structuredClone(old);
    invalid.exercises[0].weightBasis = 'assisted';
    assert.throws(() => parseBackup(JSON.stringify(invalid)), /動作設定/);
  }
});

test('格式 5 檢查快捷、架位項目、訓練快照與純計時口徑', () => {
  for (const mutate of [
    s => { delete s.profile.setPresets; }, s => { s.profile.setPresets = [null]; },
    s => { s.profile.setPresets.push(s.profile.setPresets[0]); }, s => { s.profile.setPresets[0].sets = 11; },
    s => { s.profile.setPresets[0].reps = 50.5; }, s => { s.profile.setPresets[0].reps = 0; },
    s => { s.exercises[0].trackRack = 'yes'; }, s => { s.sessions[0].plannedItems[0].exercise.trackRack = 0; },
    s => { delete s.sessions[0].rackPositions; }, s => { s.sessions[0].rackPositions.fake = 8; },
    s => { const item = s.sessions[0].plannedItems[0]; s.sessions[0].rackPositions[item.id] = 8; },
    s => { const item = s.sessions[0].plannedItems[0]; item.exercise.trackRack = true; s.sessions[0].rackPositions[item.id] = -1; },
    s => { Object.assign(s.exercises[0], { mode: 'time', weightBasis: 'assisted' }); },
    s => { Object.assign(s.sessions[0].plannedItems[0].exercise, { mode: 'time', weightBasis: 'weighted' }); },
    s => { Object.assign(s.sessions[0].rows[0].exercise, { mode: 'time', weightBasis: 'assisted' }); },
  ]) {
    const state = recordedState();
    mutate(state);
    assert.throws(() => parseBackup(JSON.stringify(state)), /備份格式不正確/);
  }
});

test('格式 1、2 的驗證範圍仍只有舊口徑，補建前先檢查原有參照', () => {
  for (const old of [asV6Backup(recordedState()), asFormat2Backup(recordedState())]) {
    for (const move of [old.exercises[0], old.sessions[0].plannedItems[0].exercise, old.sessions[0].rows[0].exercise]) {
      const basis = move.weightBasis;
      move.weightBasis = 'machine';
      assert.throws(() => parseBackup(JSON.stringify(old)), /動作設定/);
      move.weightBasis = basis;
    }
    old.programs[0].days[0].items[0].exerciseId = 'library-chest-04';
    assert.throws(() => parseBackup(JSON.stringify(old)), /課表引用不存在的動作/);
  }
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

test('JSON 備份不包含裝置同步資訊，匯入也不採用外來帳號與修訂號', () => {
  const state = recordedState();
  const foreign = structuredClone(state);
  foreign.sync = { accountId: 'foreign-account', baseRevision: 999, editSeq: 8, syncedSeq: 8, inFlight: { uploadId: 'old-upload', editSeq: 8 } };
  foreign.accountId = 'foreign-account';
  foreign.meta = { ...foreign.meta, ...foreign.sync, cloudRevision: 999, syncStatus: 'synced' };
  const raw = JSON.parse(exportJSON(foreign));
  assert.equal(raw.sync, undefined);
  assert.equal(raw.accountId, undefined);
  assert.deepEqual(raw.meta, { updatedAt: state.meta.updatedAt });
  assert.deepEqual(parseBackup(JSON.stringify(foreign)), state);
  assert.deepEqual(parseBackup(exportJSON(foreign)), state);
  assert.equal(foreign.meta.cloudRevision, 999, '清理備份不改輸入資料');
});

test('舊格式備份接受舊同步值但重設成中性值，雲端資料本身仍要通過格式驗證', () => {
  const state = recordedState();
  const foreign = structuredClone(state);
  foreign.meta.cloudRevision = { untrusted: true };
  foreign.meta.syncStatus = 'untrusted';
  assert.deepEqual(parseBackup(JSON.stringify(foreign)), state);
  foreign.sessions[0].rows[0].actual.value = -1;
  assert.throws(() => parseBackup(JSON.stringify(foreign)), /主要數值/);
});

test('只有全新安裝編輯序號為 0，舊資料零筆訓練也必須視為非空', () => {
  const state = createState('2026-11-23');
  assert.equal(state.sessions.length, 0);
  assert.deepEqual(initialSync(state), {
    accountId: null, baseRevision: 0, editSeq: 0, syncedSeq: 0,
    inFlight: null, modifiedAt: state.meta.updatedAt, lastSyncedAt: null,
  });
  const migrated = initialSync(state, true);
  assert.equal(migrated.editSeq, 1);
  assert.equal(migrated.syncedSeq, 0);
  assert.equal(migrated.accountId, null);
});

test('原子同步比對編輯序號、帳號、修訂與在途編號，任何一項變動都拒絕', () => {
  const sync = { ...initialSync(createState('2026-11-23')), accountId: 'owner', baseRevision: 7, editSeq: 3, inFlight: { uploadId: 'upload-3', editSeq: 3 } };
  const expected = { accountId: 'owner', baseRevision: 7, editSeq: 3, inFlightUploadId: 'upload-3' };
  assert.equal(matchesSync(sync, expected), true);
  for (const [key, value] of Object.entries({ accountId: 'other', baseRevision: 8, editSeq: 4, inFlightUploadId: 'upload-4' })) {
    assert.equal(matchesSync(sync, { ...expected, [key]: value }), false, key);
  }
  assert.equal(matchesSync({ ...sync, inFlight: null }, { inFlightUploadId: null }), true);
  assert.equal(matchesSync(sync, {}), true);
});
