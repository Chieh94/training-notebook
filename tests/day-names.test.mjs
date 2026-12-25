// 訓練日改名與複製（239）。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/core.mjs';
import { parseBackup, validateState } from '../src/storage.mjs';
import { cleanDayName, copiedDay, renamedDay, sessionDayName } from '../src/plan-days.mjs';
import { parsePlanReply } from '../src/plan-import.mjs';
import { planDifferences, restoredDays } from '../src/plan-versions.mjs';
import { copyPlan } from '../src/plan-switch.mjs';

const TODAY = '2026-12-14';
const roundTrip = state => parseBackup(JSON.stringify(state));
const ids = () => { let n = 0; return prefix => `${prefix}-new-${++n}`; };
const named = (state, day, name, date = TODAY) => core.reviseProgram(state, core.currentProgram(state).days.map(entry => entry.day === day ? renamedDay(entry, name) : entry), date);
function train(state, date, day, id) {
  const session = core.startSession(state, day, date, id);
  session.rows = session.rows.map(row => core.updateRow(row, { value: row.target.value ?? 5, weight: 50, rpe: 7 }, true, `${date}T10:00:00Z`));
  return core.saveSession(state, { ...session, ended: true });
}

test('名稱：去頭尾空白、直線換成斜線、最多 20 字；留白就沒有名稱', () => {
  assert.equal(cleanDayName('  胸 \n 背 '), '胸 背');
  assert.equal(cleanDayName('推|拉｜腿'), '推/拉/腿');
  assert.equal(cleanDayName('x'.repeat(30)).length, 20);
  assert.deepEqual(renamedDay({ day: 1, items: [], name: '胸' }, '  '), { day: 1, items: [] });
});

test('名稱：取名才升到格式 28，存檔讀回不變；較舊格式帶名稱或名稱不合規則不收', () => {
  const plain = core.createState(TODAY), state = roundTrip(named(plain, 1, 'Chest'));
  assert.ok(named(plain, 1, '').schemaVersion < core.DAY_NAMES_VERSION);
  assert.equal(state.schemaVersion, core.DAY_NAMES_VERSION);
  assert.deepEqual(core.currentProgram(state).days.map(day => day.name), ['Chest', undefined, undefined, undefined]);
  assert.throws(() => validateState({ ...state, schemaVersion: 27 }), /訓練日名稱/);
  for (const name of ['', ' 胸', 5, 'x'.repeat(21), 'a|b']) {
    const bad = structuredClone(state); bad.programs.at(-1).days[0].name = name;
    assert.throws(() => validateState(bad), /訓練日名稱/);
  }
});

test('名稱：過去的訓練顯示當時的名稱；另一份課表一起帶走', () => {
  let state = train(core.createState('2026-12-01'), '2026-12-01', 1, 'a');
  state = train(named(state, 1, '胸', '2026-12-08'), '2026-12-08', 1, 'b');
  state = named(state, 1, '胸與三頭', '2026-12-15');
  assert.deepEqual(state.sessions.map(session => sessionDayName(state, session)), ['', '胸']);
  assert.equal(core.currentProgram(copyPlan(state, '出差', '2026-12-15')).days[0].name, '胸與三頭');
});

test('名稱：週報與課表匯出寫「訓練一（胸）」，沒取名的不變；AI 連名稱抄回來也認得', () => {
  let state = named(named(core.createState('2026-12-14'), 1, '胸'), 2, '背*');
  state = train(state, '2026-12-14', 1, 'a');
  const weekly = core.exportWeekly(state, '2026-12-14', '2026-12-21');
  assert.match(weekly, /### 2026-12-14 訓練一（胸）/);
  assert.match(weekly, /本週沒做：訓練二（背\*）、訓練三、訓練四。/);
  assert.match(weekly, /下一個預設（目前）：訓練二（背\*）。/);
  assert.match(core.exportPlan(state), /## 訓練一（胸）\n[\s\S]*## 訓練三\n/);
  assert.doesNotMatch(weekly + core.exportPlan(state), /訓練.（[0-9]）|undefined/);
  for (const day of ['訓練一', '訓練一（胸）', '訓練 1 (Chest & back)', '訓練一 · 胸']) {
    assert.deepEqual(parsePlanReply(`${day}｜槓鈴臥推｜3×5｜重量不變`).map(entry => [entry.day, entry.error]), [[1, undefined]], day);
  }
  assert.equal(parsePlanReply('訓練八（胸）｜槓鈴臥推｜3×5')[0].error, '看不懂訓練日');
});

test('以前的版本：名稱不同會列出來，還原時一起放回', () => {
  const state = named(named(core.createState('2026-12-01'), 1, '胸', '2026-12-02'), 1, '推', '2026-12-03');
  const [, old, now] = state.programs.slice(-3);
  const moveOf = item => state.exercises.find(move => move.id === item.exerciseId);
  assert.deepEqual(planDifferences(now.days, old.days, moveOf), [{ day: 1, action: 'name', from: '推', to: '胸' }]);
  assert.equal(restoredDays(state, old.id, now.days, '2026-12-03').days[0].name, '胸');
});

test('複製：動作、組數、重量、組合與名稱照帶，編號全換，存檔通過，兩天的升降重各算各的', () => {
  let state = train(core.createState('2026-12-01'), '2026-12-01', 1, 'a');
  const days = structuredClone(core.currentProgram(state).days), [first, second] = days[0].items;
  Object.assign(first, { group: 'group-1', transitionSeconds: 0, roundRestSeconds: 90 }); second.group = 'group-1';
  days[0].name = '腿';
  const source = structuredClone(days[0]);
  days[3] = copiedDay(days[0], 4, ids());
  days.push(copiedDay(days[0], 5, prefix => `${prefix}-five-${Math.random()}`));
  assert.deepEqual(days[0], source, '原本那天不變');
  state = roundTrip(core.reviseProgram(state, days, '2026-12-02'));
  const plan = core.currentProgram(state).days;
  const shape = day => day.items.map(({ id, progressionSince, sets, ...card }) => ({ ...card, sets: sets.map(({ id: setId, ...set }) => set) }));
  assert.equal(plan.length, 5);
  for (const day of [plan[3], plan[4]]) { assert.deepEqual(shape(day), shape(plan[0])); assert.equal(day.name, '腿'); }
  const last = plan[0].items.at(-1).id, copied = plan[3].items.at(-1).id;
  assert.equal(core.currentProgression(state, 1, last, '2026-12-03').session?.id, 'a');
  assert.equal(core.currentProgression(state, 4, copied, '2026-12-03').session, null);
  state = train(state, '2026-12-04', 4, 'd');
  assert.equal(core.currentProgression(state, 1, last, '2026-12-05').session?.id, 'a');
  assert.equal(core.currentProgression(state, 4, copied, '2026-12-05').session?.id, 'd');
});
