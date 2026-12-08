import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, currentProgram, exportPlan, weeklySummary } from '../src/core.mjs';
import { fixtureState, WEEK } from './fixtures.mjs';

test('已存課表按訓練日與動作順序列出，總組數與純計畫週報相同', () => {
  const state = createState(WEEK);
  Object.assign(state.profile, { trainingGoal: '提升臥推', background: '每週可練三天', question: '下次何時加重？' });
  const markdown = exportPlan(state);
  assert.ok(markdown.startsWith(`# 目前課表（自 ${WEEK} 起）`));
  assert.ok(markdown.includes('## 訓練背景\n\n訓練目標：提升臥推\n每週可練三天'));
  assert.match(markdown, /一週 4 練，依序循環，不綁星期。重量依器材以 kg 或 lb 表示。課表不設定目標 RPE，RPE 於訓練當次記錄。/);
  assert.deepEqual(markdown.match(/^\d+\. 槓鈴臥推.*$/gm), [
    '1. 槓鈴臥推（胸・重量×次數・槓鈴總重）：4 組 × 4 下 @ 未設定；休息 3:00',
    '1. 槓鈴臥推（胸・重量×次數・槓鈴總重）：3 組 × 5 下 @ 未設定；休息 3:00',
  ]);
  assert.ok(markdown.includes('單側農夫走路（握力／前臂・重量×步數・單顆啞鈴（lb）・單側（左右各一筆））：'));
  for (const { muscle, planned } of weeklySummary(state, WEEK, WEEK).stats.muscles) {
    assert.ok(markdown.includes(`| ${muscle} | ${planned} |`));
  }
  assert.ok(!markdown.includes(state.profile.question));
  assert.doesNotMatch(markdown, /身體資料|實際組數|exercise-|set-/);
});

test('課表草稿依當下的順序與組數匯出，排除舊熱身組和逐組 RPE，單側三組折算三組', () => {
  const state = fixtureState();
  const row = { ...state.exercises[0], id: 'row', name: '反向划船', muscle: '背', unilateral: true, note: '頂端暫停 2 秒' };
  state.exercises.push(row);
  const saved = exportPlan(state);
  const days = structuredClone(currentProgram(state).days).slice(0, 2);
  const item = { exerciseId: row.id, weightBasis: 'added', restSeconds: 90, sets: [
    { value: 42, weight: 30, rackPosition: 99, rpe: 8, warmup: true },
    { value: 6, weight: -10, rackPosition: 0, rpe: 9 },
    { value: 8, weight: 5, rackPosition: 4, rpe: 7 },
    { value: 8, weight: 5, rackPosition: 4, rpe: 10 },
  ] };
  days[0].items.unshift(item);
  days[1].items = [];
  const text = exportPlan(state, { days, draft: true });
  assert.ok(text.startsWith('# 課表草稿（尚未儲存）'));
  assert.match(text, /一週 2 練/);
  assert.match(text, /## 訓練一\n\n1\. 反向划船（背・重量×次數・增減重量（舊）・單側（左右各一筆））：第 1 組 6 下 @ −10 kg（輔助），槓位 0 孔；第 2–3 組 8 下 @ \+5 kg，槓位 4 孔；休息 1:30；左右 0 秒；備註：頂端暫停 2 秒\n2\. 深蹲/);
  assert.match(text, /## 訓練二\n\n尚未安排動作。/);
  assert.match(text, /\| 背 \| 3 \|/);
  assert.match(text, /\| 股四頭 \| 4 \|/);
  assert.doesNotMatch(text.split('## 訓練一')[1], /RPE|＠|99 孔|42 下|熱身/);
  assert.equal(exportPlan(state), saved);
  assert.equal(item.sets[1].rpe, 9);
});

test('無效或留白的欄位各自標未設定，零保留，依有效的器材口徑與槓位分組', () => {
  const state = fixtureState();
  Object.assign(state.exercises[0], { mode: 'time', weightBasis: 'bodyweight', name: '反向划船' });
  const item = { exerciseId: 'squat', weightBasis: 'dumbbell', restSeconds: 0, sets: [
    { value: -1, weight: 0, rackPosition: 0 },
    { value: 0, weight: -1, rackPosition: 1.5 },
    { value: null, weight: null },
    { value: 12.5, weight: 4, rackPosition: 1 },
    { value: 12.5, weight: 4, rackPosition: 2 },
  ] };
  const text = exportPlan(state, { days: [{ day: 1, items: [item] }], draft: true });
  assert.match(text, /重量×秒數・單顆啞鈴/);
  assert.match(text, /第 1 組 未設定 @ 0 lb，槓位 0 孔；第 2 組 0 秒 @ 未設定，槓位未設定；第 3 組 未設定 @ 未設定，槓位未設定/);
  assert.match(text, /第 4 組 12.5 秒 @ 8.82 lb，槓位 1 孔；第 5 組 12.5 秒 @ 8.82 lb，槓位 2 孔；休息 0:00/);
});

test('輸出各種主要單位、輔助及舊重量，徒手不填歷史體重', () => {
  const state = fixtureState();
  for (const [mode, basis, weight, expected] of [
    ['steps', 'weighted', 10, '重量×步數・額外負重）：1 組 × 8 步 @ 10 kg'],
    ['distance', 'assisted', 20, '重量×距離・輔助）：1 組 × 8 公尺 @ 20 kg'],
    ['time', 'bodyweight', null, '只記秒數・徒手）：1 組 × 8 秒；休息'],
    ['time', 'dumbbell', 12, '只記秒數・單顆啞鈴（lb））：1 組 × 8 秒（原重量目標 12 kg）'],
    ['reps', 'bodyweight', 12, '重量×次數・徒手）：1 組 × 8 下（原重量目標 12 kg）'],
    ['reps', 'bodyweight', NaN, '重量×次數・徒手）：1 組 × 8 下（原重量目標 未設定）'],
  ]) {
    Object.assign(state.exercises[0], { mode, weightBasis: basis });
    const days = [{ day: 1, items: [{ exerciseId: 'squat', sets: [{ value: 8, weight }] }] }];
    assert.ok(exportPlan(state, { days, draft: true }).includes(expected));
  }
});
