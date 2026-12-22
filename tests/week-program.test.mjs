import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, createState, currentProgram, exportWeekly, reviseProgram, saveSession, startSession, updateRow, weeklySummary } from '../src/core.mjs';
import { WEEK, AFTER_WEEK } from './fixtures.mjs';

function fourDays(state, start = WEEK) {
  for (let day = 1; day <= 4; day++) {
    const session = startSession(state, day, addDays(start, day - 1));
    session.rows = session.rows.map(row => updateRow(row, { value: row.target.value ?? 5 }, true));
    state = saveSession(state, { ...session, ended: true });
  }
  return state;
}
const twoDays = (state, date) => reviseProgram(state, structuredClone(currentProgram(state).days.slice(0, 2)), date);

test('R10：四天練滿後改成兩天，舊週維持 4／4，週報全文不變', () => {
  const before = fourDays(createState(WEEK)), later = addDays(AFTER_WEEK, 3);
  const after = twoDays(before, later);
  const { expectedCount, actualCount, missingDays } = weeklySummary(after, WEEK, later);
  assert.deepEqual([expectedCount, actualCount, missingDays], [4, 4, []]);
  const past = exportWeekly(after, WEEK, later);
  // 「下一個預設」與升降重處方本來就標明是目前狀態，其餘逐字相同。
  const fixed = text => text.slice(0, text.indexOf('下一個預設')) + text.slice(text.indexOf('計畫 '), text.search(/##[^\n]*升降重/));
  assert.equal(fixed(past), fixed(exportWeekly(before, WEEK, later)));
  assert.doesNotMatch(past, /已從課表移除/);
});

test('R10：舊週沒做的日子用該週課表；本週仍跟著目前課表', () => {
  let state = createState(WEEK);
  const first = startSession(state, 1, WEEK);
  first.rows = first.rows.map(row => updateRow(row, { value: 5 }, true));
  state = twoDays(saveSession(state, { ...first, ended: true }), AFTER_WEEK);
  assert.deepEqual(weeklySummary(state, WEEK, AFTER_WEEK).missingDays, [2, 3, 4]);
  assert.deepEqual(weeklySummary(state, AFTER_WEEK, AFTER_WEEK).missingDays, [1, 2]);
  assert.equal(weeklySummary(state, AFTER_WEEK, AFTER_WEEK).expectedCount, 2);
});

test('R10：週中改課表，該週過後以週末時的課表為準，與當時畫面一致', () => {
  const state = twoDays(createState(WEEK), addDays(WEEK, 3)), sunday = addDays(WEEK, 6);
  const live = weeklySummary(state, WEEK, sunday), past = weeklySummary(state, WEEK, AFTER_WEEK);
  assert.deepEqual([past.expectedCount, past.missingDays], [live.expectedCount, live.missingDays]);
  assert.match(exportWeekly(state, WEEK, AFTER_WEEK), /沒做日使用該週結束時的課表/);
  assert.match(exportWeekly(state, WEEK, sunday), /沒做日使用匯出當下課表/);
});

test('R10：開始使用前的週用第一版；早於封存界線的週用目前課表', () => {
  const state = twoDays(createState(WEEK), AFTER_WEEK);
  assert.equal(weeklySummary(state, '2026-11-02', AFTER_WEEK).expectedCount, 4);
  const archived = { ...state, archive: { before: WEEK } };
  assert.equal(weeklySummary(archived, '2026-11-02', AFTER_WEEK).expectedCount, 2);
  assert.equal(weeklySummary(archived, WEEK, AFTER_WEEK).expectedCount, 4);
});
