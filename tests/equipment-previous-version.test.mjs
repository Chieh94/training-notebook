import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createState, currentProgram, exportWeekly, formatRow, reviseProgram, rowRackPosition, saveSession, setRowRackPosition, startSession, updateRow } from '../src/core.mjs';
import { dumbbellKg, equipmentZone } from '../src/plates.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';

async function loadRelease(t, release) {
  const dir = await mkdtemp(join(tmpdir(), 'training-notebook-release-'));
  const files = ['core', 'storage', 'plates', 'library', 'i18n', 'i18n-app', 'i18n-settings', 'i18n-cloud', 'i18n-plan', 'exercise-figures'];
  t.after(async () => {
    await Promise.all(files.map(name => rm(join(dir, name + '.mjs'), { force: true })));
    await rmdir(dir);
  });
  for (const name of files) {
    const source = execFileSync('git', ['show', release + ':src/' + name + '.mjs'], { cwd: new URL('../', import.meta.url), windowsHide: true });
    await writeFile(join(dir, name + '.mjs'), source);
  }
  return {
    oldCore: await import(pathToFileURL(join(dir, 'core.mjs'))),
    oldStorage: await import(pathToFileURL(join(dir, 'storage.mjs'))),
  };
}

test('與正式版 72bceb8 互讀：舊版編輯動作、帶入上次、加組，再由新版重開保持分區及公斤數', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '72bceb8b85499bf9c1b0002090c85410f17bbe06');
  const fromPrevious = parseBackup(oldStorage.exportJSON(oldCore.createState('2026-12-01')));
  assert.deepEqual(fromPrevious.profile.plates, createState('2026-12-01').profile.plates);
  assert.equal(equipmentZone(fromPrevious.exercises.find(move => move.name === '上斜啞鈴臥推')), 'lb');

  const zones = { squat: [20, 10, 5, 2.5], bench: [25, 15], kg: [12], lb: [25] };
  fromPrevious.profile.equipmentZones = zones;
  const move = fromPrevious.exercises.find(ex => ex.name === '上斜啞鈴臥推');
  move.equipmentZone = 'lb';
  const first = startSession(fromPrevious, 2, '2026-12-02');
  const index = first.rows.findIndex(row => row.exercise.id === move.id);
  const actual = { weight: dumbbellKg(25, 'lb'), value: 7, rpe: 8 };
  first.rows[index] = updateRow(first.rows[index], actual, true);
  const newBackup = exportJSON(saveSession(fromPrevious, first));

  let legacy = oldStorage.parseBackup(newBackup);
  legacy = oldCore.updateExercise(legacy, move.id, { restSeconds: 90 });
  let second = oldCore.startSession(legacy, 2, '2026-12-03');
  const row = second.rows[index];
  const previous = oldCore.previousExercise(legacy.sessions, second, row.exercise).byRowId.get(row.id);
  second.rows[index] = oldCore.updateRow(row, previous.actual, false);
  second.rows[index] = oldCore.updateRow(second.rows[index], {}, true);
  second = oldCore.addSetToItem(second, row.itemId, legacy);
  const addedIndex = second.rows.findIndex(entry => entry.itemId === row.itemId && entry.added);
  assert.equal(second.rows[addedIndex].actual.weight, null);
  second.rows[addedIndex] = oldCore.updateRow(second.rows[addedIndex], { weight: 12, value: 6 }, true);

  const reopened = parseBackup(oldStorage.exportJSON(oldCore.saveSession(legacy, second)));
  assert.equal(reopened.schemaVersion, 5);
  assert.deepEqual(reopened.profile.equipmentZones, zones);
  const edited = reopened.exercises.find(ex => ex.id === move.id);
  assert.equal(edited.equipmentZone, 'lb');
  assert.equal(edited.restSeconds, 90);
  for (const session of reopened.sessions) assert.deepEqual(session.rows[index].actual, actual);
  assert.equal(reopened.sessions[1].rows[addedIndex].actual.weight, 12);
  assert.match(formatRow(reopened.sessions[0].rows[index]), /11\.34 kg/);
  assert.match(exportWeekly(reopened, '2026-12-03', '2026-12-03'), /11\.34 kg/);
});

test('1a3afe7 與新版互讀未覆寫器材及休息的格式 5，遇到任一覆寫的格式 6 會拒絕匯入', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '1a3afe7d119f33c50c31bf64b0515588dae858a3');
  const oldState = oldCore.createState('2026-12-01');
  const state = parseBackup(oldStorage.exportJSON(oldState));
  assert.equal(state.schemaVersion, 5);
  assert.deepEqual(currentProgram(state), oldCore.currentProgram(oldState));

  const draft = structuredClone(currentProgram(state).days);
  draft[0].items[0].sets[0].value = 12;
  const revised = reviseProgram(state, draft, '2026-12-02');
  const oldCopy = oldStorage.parseBackup(exportJSON(revised));
  assert.equal(oldCopy.schemaVersion, 5);
  const expected = structuredClone(draft);
  for (const day of expected) for (const item of day.items) for (const set of item.sets) set.rpe = null;
  assert.deepEqual(oldCore.currentProgram(oldCopy).days, expected);
  const oldDraft = structuredClone(oldCore.currentProgram(oldCopy).days);
  oldDraft[0].items[0].sets[0].weight = 100;
  const reopened = parseBackup(oldStorage.exportJSON(oldCore.reviseProgram(oldCopy, oldDraft, '2026-12-03')));
  assert.deepEqual(currentProgram(reopened).days, oldDraft);

  for (const override of [{ weightBasis: 'dumbbell' }, { restSeconds: 0 }]) {
    const plan = structuredClone(currentProgram(reopened).days);
    Object.assign(plan[0].items[0], override);
    const backup = exportJSON(reviseProgram(reopened, plan, '2026-12-03'));
    const restored = parseBackup(backup);
    assert.equal(restored.schemaVersion, 6);
    assert.deepEqual(currentProgram(restored).days, plan);
    assert.throws(() => oldStorage.parseBackup(backup), /不支援的資料格式版本/);
  }
});

test('449bbed 的格式 6 反向划船沿用整場架位，首次記逐組孔位才升 7，舊版拒絕匯入', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '449bbed916f753c270d485e86ce5a6a15bb1acf7');
  let legacy = oldCore.createState('2026-12-03');
  const move = legacy.exercises.find(ex => ex.name === '反向划船（正手）');
  const days = structuredClone(oldCore.currentProgram(legacy).days);
  const item = days[0].items[0];
  item.exerciseId = move.id;
  item.restSeconds = 120;
  legacy = oldCore.reviseProgram(legacy, days, '2026-12-03');
  let original = oldCore.startSession(legacy, 1, '2026-12-03');
  original = oldCore.setRackPosition(original, item.id, 8);
  original.rows[0] = oldCore.updateRow(original.rows[0], { value: 6 }, true);
  legacy = oldCore.saveSession(legacy, original);

  const imported = parseBackup(oldStorage.exportJSON(legacy));
  assert.deepEqual(oldStorage.parseBackup(exportJSON(imported)), legacy);
  const training = startSession(imported, 1, '2026-12-04');
  assert.equal(rowRackPosition(training, training.rows[1]), 8);
  let edited = setRowRackPosition(training, training.rows[0].id, 4);
  edited = setRowRackPosition(edited, edited.rows[1].id, null);
  edited.rows[0] = updateRow(edited.rows[0], { value: 7 }, true);
  const backup = exportJSON(saveSession(imported, edited));
  assert.throws(() => oldStorage.parseBackup(backup), /不支援的資料格式版本/);
  const restored = parseBackup(backup);
  assert.equal(restored.schemaVersion, 7);
  assert.deepEqual(restored.sessions[0], legacy.sessions[0]);
  const last = restored.sessions.at(-1);
  assert.deepEqual(last.rows.slice(0, 3).map(row => rowRackPosition(last, row)), [4, null, 8]);
});

test('P157 週報排除自動清 RPE 的日期，保留同日或另日的手動改課日期', () => {
  const legacy = createState('2026-11-29');
  currentProgram(legacy).days[0].items[0].sets[0].rpe = 8;
  const trainingDate = '2026-12-01';
  const session = startSession(legacy, 1, trainingDate);
  session.rows[0] = updateRow(session.rows[0], { weight: 80 }, true);
  const restored = parseBackup(exportJSON(saveSession(legacy, session)));
  assert.equal(restored.programs.length, legacy.programs.length + 1);
  assert.equal(restored.schemaVersion, legacy.schemaVersion);
  assert.doesNotMatch(exportWeekly(restored, trainingDate, trainingDate), /本週課表改動日期/);

  const days = structuredClone(currentProgram(restored).days);
  days[0].items[0].sets[0].value += 1;
  for (const editDate of [trainingDate, '2026-12-02']) {
    const edited = reviseProgram(restored, days, editDate);
    assert.ok(exportWeekly(edited, trainingDate, editDate).includes(`本週課表改動日期：${editDate}。`));
  }
});

test('P151 與 3724dc2 雙向讀寫格式 5、6、7，保留舊計畫、歷史及週報', async t => {
  const { oldCore, oldStorage } = await loadRelease(t, '3724dc28517ce1426f70994bbb1d314c79db6609');
  const oldDate = '2026-12-01', newDate = '2026-12-02';
  for (const version of [5, 6, 7]) {
    await t.test(`格式 ${version}`, () => {
      let legacy = oldCore.createState(oldDate);
      const squat = {
        id: 'squat', exerciseId: legacy.exercises[0].id,
        sets: [{ id: 'squat-1', value: 5, weight: 80, rpe: 8, warmup: false }],
      };
      if (version >= 6) squat.restSeconds = 90;
      const items = [squat];
      if (version === 7) {
        const move = legacy.exercises.find(exercise => exercise.name === '反向划船（正手）');
        items.push({ id: 'rack', exerciseId: move.id,
          sets: [{ id: 'rack-1', value: 8, weight: null, rpe: null, warmup: false, rackPosition: 4 }] });
      }
      legacy = oldCore.reviseProgram(legacy, [{ items }], oldDate);
      const original = oldCore.startSession(legacy, 1, oldDate);
      original.rows[0] = oldCore.updateRow(original.rows[0], { rpe: 9 }, true);
      legacy = oldCore.saveSession(legacy, original);
      const oldReport = oldCore.exportWeekly(legacy, oldDate, oldDate);

      let state = parseBackup(oldStorage.exportJSON(legacy));
      assert.equal(state.schemaVersion, version);
      assert.deepEqual(state, legacy);
      assert.equal(exportWeekly(state, oldDate, oldDate), oldReport);
      for (const invalid of [false, 'false']) {
        const malformed = structuredClone(legacy);
        malformed.sessions[0].planIncludesRpe = invalid;
        assert.throws(() => parseBackup(JSON.stringify(malformed)), /計畫組快照/);
      }
      const oldSession = state.sessions[0];
      state = saveSession(state, structuredClone(oldSession));
      assert.deepEqual(state.sessions[0], legacy.sessions[0]);
      const draft = currentProgram(state).days;
      const revised = reviseProgram(state, draft, newDate);
      assert.deepEqual(revised.programs.slice(0, -1), legacy.programs);
      for (const item of currentProgram(revised).days[0].items) {
        assert.ok(item.sets.every(set => set.rpe === null));
      }
      assert.equal(revised.schemaVersion, version);
      assert.deepEqual(oldStorage.parseBackup(exportJSON(revised)), revised);

      // 使用仍含目標 RPE 的舊課表直接開訓，不需先編輯課表。
      const next = startSession(state, 1, newDate);
      for (const item of next.plannedItems) assert.ok(item.sets.every(set => set.rpe === null));
      assert.ok(next.rows.every(row => row.target.rpe === null && row.actual.rpe === null));
      next.rows[0] = updateRow(next.rows[0], { rpe: 7.5 }, true);
      state = saveSession(state, next);
      assert.deepEqual(state.programs.slice(0, legacy.programs.length), legacy.programs);
      const savedPlans = structuredClone(state.programs);
      state = saveSession(state, next);
      assert.deepEqual(state.programs, savedPlans);
      const olderClient = oldStorage.parseBackup(exportJSON(state));
      assert.deepEqual(olderClient, state);
      assert.equal(olderClient.schemaVersion, version);
      assert.deepEqual(olderClient.sessions[0], oldSession);
      const reopened = structuredClone(olderClient.sessions[1]);
      reopened.notes = '由舊版補寫';
      const edited = oldCore.saveSession(olderClient, reopened);
      const restored = parseBackup(oldStorage.exportJSON(edited));
      assert.deepEqual(restored, edited);
      const mixedReport = exportWeekly(restored, newDate, newDate);
      const [older, newer] = mixedReport.split('### ' + newDate + ' 訓練一');
      assert.match(older, /計畫（含目標 RPE）/);
      assert.match(older, /\| 80 kg × 5 下＠8 \| 80 kg × 5 下＠9 \|/);
      assert.doesNotMatch(newer, /目標 RPE/);
      assert.match(newer, /\| 80 kg × 5 下 \| 80 kg × 5 下＠7\.5 \|/);
    });
  }
});
