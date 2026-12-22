import test from 'node:test';
import assert from 'node:assert/strict';
import { addExtraRows, exportPlan, exportWeekly, formatRow, reviseProgram, startSession, updateRow, saveSession } from '../src/core.mjs';
import { dumbbellWeightFields } from '../src/plates.mjs';
import { parseBackup } from '../src/storage.mjs';
import { asV6Backup, fixtureState, WEEK, AFTER_WEEK } from './fixtures.mjs';

function workout(state, date, sets, manualDuration = null) {
  const session = startSession(state, 1, date);
  session.manualDuration = manualDuration;
  sets.forEach(({ at, failed = false, ...actual }, i) => {
    session.rows[i] = { ...updateRow(session.rows[i], actual, true, at), failed };
  });
  return saveSession(state, session);
}
const report = state => exportWeekly(state, WEEK, AFTER_WEEK);
test('背景依目標和習慣組成，回饋只在週報結尾，空白的個人欄位與段落略過', () => {
  const state = fixtureState();
  assert.doesNotMatch(report(state), /## 訓練背景|## 身體資料|## 希望得到的回饋/);
  assert.doesNotMatch(exportPlan(state), /## 訓練背景/);
  Object.assign(state.profile, { trainingGoal: '增加肌力', background: '以複合動作為主。\n每週三練。', question: '下週該如何調整？' });
  const opening = '訓練目標：增加肌力\n以複合動作為主。\n每週三練。';
  assert.ok(exportPlan(state).includes('## 訓練背景\n\n' + opening));
  assert.ok(exportWeekly(state, WEEK, WEEK).includes('## 訓練背景\n\n' + opening));
  assert.ok(report(state).includes('## 訓練背景（目前個人資料）\n\n' + opening));
  assert.ok(report(state).endsWith('## 希望得到的回饋\n\n下週該如何調整？\n'));
  assert.doesNotMatch(exportPlan(state), /希望得到的回饋|下週該如何調整/);
  Object.assign(state.profile, { question: '\n ', background: '\n', height: 172 });
  const sparse = report(state);
  assert.match(sparse, /訓練目標：增加肌力\n\n重量單位/);
  assert.match(sparse, /身高 172 cm。/);
  assert.doesNotMatch(sparse, /性別 未填|年齡 未填|體脂 未填|本週體重：|希望得到的回饋/);
});

function prLines(markdown) {
  const block = markdown.split('### 本週 PR\n')[1]?.split('\n#')[0] ?? '';
  return block.split('\n').filter(line => line.startsWith('- '));
}

test('舊深蹲首場 100×5、隔天 105×3：重算 PR，列入週報；兩次時長都空', () => {
  let state = workout(fixtureState(), WEEK, [{ weight: 100, value: 5 }]);
  state = workout(state, '2026-11-24', [{ weight: 105, value: 3 }]);
  const text = report(parseBackup(JSON.stringify(asV6Backup(state))));
  assert.equal(text.match(/^時長 —$/gm)?.length, 2);
  const lines = prLines(text);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /2026-11-24.*深蹲.*第 1 組.*105 kg × 3/);
});

test('上斜啞鈴臥推的目標、實際、最佳與 PR 按當時分區顯示每顆重量', () => {
  let state = fixtureState();
  const move = state.exercises[0];
  Object.assign(move, { name: '上斜啞鈴臥推', weightBasis: 'dumbbell' });
  state.profile.equipmentZones = { lb: [25, 27.01] };
  const sets = state.programs[0].days[0].items[0].sets;
  sets.forEach(set => { set.weight = 11.34; });
  assert.match(exportPlan(state), /單顆啞鈴（lb）.*5 下 @ 25 lb/);
  const first = startSession(state, 1, WEEK);
  assert.equal(first.rows[0].exercise.equipmentZone, 'lb');
  assert.equal(first.plannedItems[0].exercise.equipmentZone, 'lb');
  assert.equal(addExtraRows(first, move).rows.at(-1).exercise.equipmentZone, 'lb');
  first.rows[0] = updateRow(first.rows[0], { weight: 11.34 }, true);
  first.rows[1] = updateRow(first.rows[1], dumbbellWeightFields(27.01, 'lb'), true);
  state = saveSession(state, first);
  move.equipmentZone = 'kg';
  assert.match(exportPlan(state), /單顆啞鈴（kg）.*5 下 @ 11\.34 kg/);
  const text = report(state);
  state.profile.equipmentZones.lb = [27, 27.01];
  assert.equal(report(state), text);
  assert.match(text, /單顆啞鈴（lb） \| 雙側 \| 25 lb × 5 下 \| 27\.01 lb × 5 下＠ \| 達標/);
  assert.match(text, /### 最佳結果\n[^\n]*\n.*單顆啞鈴（lb）.*27\.01 lb × 5 下/);
  assert.equal(prLines(text).length, 0, '第一次練的那場只建立基準');
  const withPast = structuredClone(state);
  const past = structuredClone(withPast.sessions[0]);
  Object.assign(past, { id: 'past', date: '2026-11-20', rows: past.rows.slice(0, 1) });
  withPast.sessions.unshift(past);
  assert.match(prLines(report(withPast))[0], /27\.01 lb × 5 下/);
  assert.match(text, /訓練二：本週沒做[\s\S]*?單顆啞鈴（kg） \| 雙側 \| 100 kg/);
  assert.equal(state.sessions[0].rows[0].actual.weight, 11.34);
  const legacy = structuredClone(first.rows[0]);
  delete legacy.exercise.equipmentZone;
  delete legacy.exercise.recordedDumbbellUnit;
  assert.match(formatRow(legacy), /11\.34 kg × 5 下/);
});

test('手填磅數可帶入課表、目標與實際，改次數保留，改公斤或清空移除原始磅數', () => {
  let state = fixtureState();
  state.exercises[0].weightBasis = 'dumbbell';
  const days = structuredClone(state.programs[0].days);
  const set = days[0].items[0].sets[0];
  Object.assign(set, dumbbellWeightFields(12.25, 'lb'));
  state = reviseProgram(state, days, WEEK);
  assert.match(exportPlan(state), /5 下 @ 12\.25 lb/);
  const session = startSession(state, 1, WEEK);
  const row = session.rows[0];
  for (const values of [session.plannedItems[0].sets[0], row.target, row.actual]) {
    assert.equal(values.weight, 5.56);
    assert.equal(values.weightLb, 12.25);
  }
  const confirmed = updateRow(row, { value: 6 }, true);
  assert.match(formatRow(confirmed), /12\.25 lb × 6/);
  for (const edit of [{ weight: 5.56 }, { weight: null }, { weight: 5.56, weightLb: '12.25' }]) {
    assert.ok(!Object.hasOwn(updateRow(confirmed, edit).actual, 'weightLb'));
  }
  const replaced = updateRow(confirmed, dumbbellWeightFields(12.75, 'lb'));
  assert.match(formatRow(replaced), /12\.75 lb/);
});

test('週報對應每次時長與每個 PR，使用跨週基準、同日場次順序和手動時長', () => {
  let state = workout(fixtureState(), '2026-11-22', [{ weight: 100, value: 5 }]);
  state = workout(state, WEEK, [
    { weight: 102.5, value: 3, at: WEEK + 'T10:00:00+08:00' },
    { weight: 102.5, value: 3, at: WEEK + 'T11:32:00+08:00' },
  ]);
  state = workout(state, WEEK, [{ weight: 105, value: 3 }], 100);
  const text = report(state);
  assert.deepEqual(text.match(/^時長 .*$/gm), ['時長 92 分', '時長 100 分']);
  const lines = prLines(text);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /同日第\s*1\s*場.*深蹲.*第 1 組.*102\.5 kg/);
  assert.match(lines[1], /同日第\s*2\s*場.*深蹲.*第 1 組.*105 kg/);
});

test('補改同日第一場或降低 PR 那組重量，週報撤下原來的 PR', () => {
  let state = workout(fixtureState(), WEEK, [{ weight: 100, value: 5 }]);
  state = workout(state, WEEK, [{ weight: 105, value: 3 }]);
  assert.equal(prLines(report(state)).length, 1);
  for (const [sessionIndex, weight] of [[0, 110], [1, 95]]) {
    const session = structuredClone(state.sessions[sessionIndex]);
    session.rows[0] = updateRow(session.rows[0], { weight }, true);
    const changed = report(saveSession(state, session));
    assert.match(changed, /本週 PR：無/);
    assert.deepEqual(prLines(changed), []);
  }
});

test('失敗週報保留實做數與 RPE，0 下寫第 1 下失敗，留白仍是未完成', () => {
  const state = workout(fixtureState(), WEEK, [
    { value: 3, weight: 100, rpe: 10, failed: true },
    { value: 0, weight: 100, failed: true },
    { value: null, weight: 100, failed: true },
  ]);
  const rows = report(state).split('\n').filter(line => line.startsWith('| 深蹲'));
  assert.match(rows[0], /100 kg × 3（第 4 下失敗）＠10 \| 未達標/);
  assert.match(rows[1], /100 kg × 0（第 1 下失敗）＠.*未達標/);
  assert.match(rows[2], /未完成 \|$/);
  assert.doesNotMatch(rows[2], /第 \d+ 下失敗/);
});

for (const [mode, unit] of [['time','秒'], ['seconds','秒'], ['steps','步'], ['distance','公尺']]) {
  test(`失敗的 ${mode} 週報採實做量與原單位「30 ${unit}（失敗）」`, () => {
    const state = fixtureState();
    state.exercises[0].mode = mode;
    const text = report(workout(state, WEEK, [{ value: 30, failed: true }]));
    assert.ok(text.includes(`30 ${unit}（失敗）`));
    assert.doesNotMatch(text, /第 31 下失敗/);
  });
}

test('負數以輔助重量呈現，動作備註只留在設定及訓練頁', () => {
  const state = fixtureState();
  Object.assign(state.exercises[0], { weightBasis: 'added', note: '站在輔助踏板上' });
  const text = report(workout(state, WEEK, [{ value: 8, weight: -20 }]));
  assert.match(text, /輔助 20 kg × 8/);
  assert.doesNotMatch(text, /站在輔助踏板上/);
});

test('舊備份匯出保留背景、提問原文和 v6 訓練內容', () => {
  const state = fixtureState();
  state.programs[0].days.length = 1;
  state.programs[0].days[0].items[0].sets.length = 1;
  Object.assign(state.profile, { background: '基準背景', question: '基準提問' });
  const session = workout(state, WEEK, [{ rpe: 8 }]);
  const text = report(parseBackup(JSON.stringify(asV6Backup(session))));
  assert.doesNotMatch(text, /## 身體資料/);
  const lines = text.split('\n').filter(Boolean);
  assert.deepEqual(lines.filter(line => line === '時長 —' || line === '本週 PR：無'), ['時長 —', '本週 PR：無']);
  // 對照相同 v6 範例，包括新背景、回饋標題及重量口徑說明。
  const v6 = `# 每週訓練記錄
## 訓練背景（目前個人資料）
基準背景
重量單位：kg
升降重：目前未啟用。本週場次當時未記錄規則。
增減重量以負數記輔助，留白代表徒手，不含體重。
## 本週 2026-11-23～2026-11-29
預計 1 次；實際 1／1 次。
依序訓練：2026-11-23 訓練一。
本週沒做：無。
下一個預設（目前）：訓練一。
計畫 1 組；實際 1 組；未完成 0 組；未達標 0 組；加做 0 組。
組數均為正式組折算組數；單側左右各一筆各算 0.5 組。加做不抵未完成。
## 每次訓練：計畫與實際
### 2026-11-23 訓練一
計畫 1 組；實際 1 組；未完成 0 組；未達標 0 組；加做 0 組。
| 動作／組 | 肌群 | 記錄方式／重量口徑 | 側別 | 計畫（含目標 RPE） | 實際（含 RPE） | 結果 |
|---|---|---|---|---|---|---|
| 深蹲・項目 1 第 1 組 | 股四頭 | 重量×次數／槓鈴總重 | 雙側 | 100 kg × 5 下＠ | 100 kg × 5 下＠8 | 達標 |
## 統計
正式組平均 RPE：8（1 筆）。
| 主要肌群 | 計畫組數 | 實際組數 | 平均 RPE（筆數） |
|---|---:|---:|---|
| 股四頭 | 1 | 1 | 8（1 筆） |
### 單側左右對照
無單側動作。
### 最佳結果
- 深蹲（重量×次數／槓鈴總重／雙側／加重）：100 kg × 5 下＠8。
### 同肌群相隔天數
- 2026-11-23 股四頭：資料不足。
## 希望得到的回饋
基準提問`;
  assert.deepEqual(lines.filter(line => line !== '時長 —' && line !== '本週 PR：無'), v6.split('\n'));
});
