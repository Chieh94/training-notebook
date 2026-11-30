// v1.1：先鎖定顯示與使用者 2026-11-30 的熱身匯出裁定，再改畫面。
import test from 'node:test';
import assert from 'node:assert/strict';
import { exportWeekly, reviseProgram, startSession, updateRow, saveSession, weeklySummary } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { fixtureState, completeDays, WEEK, AFTER_WEEK } from './fixtures.mjs';

test('V11 名稱：已做、未做、已移除訓練日與備註均用中文數字', () => {
  let state = fixtureState();
  const days = structuredClone(state.programs[0].days);
  days.push(...[5, 6, 7].map(day => ({ day, items: [] })));
  state = reviseProgram(state, days, WEEK);
  state = completeDays([1, 2, 3, 4, 5, 6, 7], state);
  // 零組日不計次，但會以未做日出現在匯出。
  const markdown = exportWeekly(state, WEEK, AFTER_WEEK);
  for (const digit of '一二三四五六七') assert.match(markdown, new RegExp(`訓練${digit}`));
  assert.doesNotMatch(markdown, /第\s*\d+\s*天|訓練日[一二三四五六七]/);
});

test('V11 舊熱身明細與未做日計畫均不匯出，JSON／統計與原資料不變', () => {
  let state = fixtureState();
  const days = structuredClone(state.programs[0].days);
  for (const [index, day] of days.entries()) {
    day.items[0].sets.push({ id: `legacy-warmup-${index}`, value: 12, weight: 37, rpe: 6, warmup: true });
  }
  state = reviseProgram(state, days, WEEK);
  const session = startSession(state, 1, WEEK);
  session.rows = session.rows.map(row => updateRow(row, row.actual, true));
  state = saveSession(state, session);
  const before = structuredClone(state);
  const totals = weeklySummary(state, WEEK, AFTER_WEEK);
  const markdown = exportWeekly(state, WEEK, AFTER_WEEK);
  assert.doesNotMatch(markdown, /熱身|37 kg|12 下/);
  assert.match(markdown, /100 kg/);
  assert.deepEqual(state, before);
  assert.deepEqual(weeklySummary(state, WEEK, AFTER_WEEK), totals);
  const restored = parseBackup(exportJSON(state));
  assert.deepEqual(restored, before);
  assert.equal(restored.sessions[0].rows.filter(row => row.warmup).length, 1);
  assert.equal(restored.programs.at(-1).days[1].items[0].sets.at(-1).warmup, true);
});
