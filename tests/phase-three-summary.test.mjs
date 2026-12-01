import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addExtraRows, endSummary, nextDay, saveSession, sessionDuration, startSession, updateRow,
} from '../src/core.mjs';
import { WEEK, fixtureState } from './fixtures.mjs';

const at = hhmm => `2026-11-23T${hhmm}:00+08:00`;

test('10:00 與 11:32 首次確認相距 92 分，同組 11:40 更新不延長', () => {
  const session = startSession(fixtureState(), 1, WEEK);
  assert.equal(sessionDuration(session), null);
  session.rows[2] = updateRow(session.rows[2], {}, true, at('10:00'));
  assert.equal(sessionDuration(session), null);
  session.rows[0] = updateRow(session.rows[0], {}, true, at('11:32'));
  assert.equal(sessionDuration(session), 92);
  session.rows[2] = updateRow(session.rows[2], { value: 6 }, true, at('11:40'));
  assert.equal(session.rows[2].confirmedAt, at('10:00'));
  assert.equal(sessionDuration(session), 92);
  session.manualDuration = 100;
  assert.equal(sessionDuration(session), 100);
  session.manualDuration = 0;
  assert.equal(sessionDuration(session), 0);
  session.manualDuration = null;
  assert.equal(sessionDuration(session), 92);
});

test('舊訓練無確認時間，顯示空時長；手填時長仍可在摘要使用', () => {
  let state = fixtureState();
  const session = startSession(state, 1, WEEK);
  for (const row of session.rows) Object.assign(row, { confirmed: true, confirmedAt: null });
  state = saveSession(state, session);
  const saved = state.sessions[0];
  assert.equal(endSummary(state.sessions, saved).duration, null);
  saved.manualDuration = 100;
  assert.equal(endSummary(state.sessions, saved).duration, 100);
});

test('完成 3／4、未完成 1、未達標 1、加做 1、PR 1 筆與體重 78 kg', () => {
  let state = fixtureState();
  const base = startSession(state, 1, WEEK);
  base.rows[0] = updateRow(base.rows[0], {}, true);
  state = saveSession(state, base);
  const session = addExtraRows(startSession(state, 1, WEEK), state.exercises[0]);
  session.bodyweight = 78;
  for (const [index, weight, value, time] of [[0, 105, 5, '10:00'], [1, 100, 3, '10:20'],
    [2, 100, 5, '11:00'], [4, 90, 3, '11:32']]) {
    session.rows[index] = updateRow(session.rows[index], { weight, value }, true, at(time));
  }
  state = saveSession(state, session);
  const saved = state.sessions[1];
  const summary = endSummary(state.sessions, saved);
  assert.deepEqual(summary, { planned: 4, actual: 4, completed: 3, incomplete: 1, unmet: 1,
    added: 1, duration: 92, bodyweight: 78, prRows: [saved.rows[0]] });
});

test('從未有效確認的新訓練不出摘要；計次後清空再結束保留訓練及進度', () => {
  let state = fixtureState();
  const session = startSession(state, 1, WEEK);
  session.rows[0] = updateRow(session.rows[0], { value: null }, true);
  assert.equal(endSummary(state.sessions, session), null);
  assert.equal(saveSession(state, { ...session, ended: true }).sessions.length, 0);
  session.rows[0] = updateRow(session.rows[0], { value: 5 }, true);
  state = saveSession(state, session);
  const cleared = structuredClone(state.sessions[0]);
  cleared.rows[0] = updateRow(cleared.rows[0], { value: null });
  cleared.ended = true;
  state = saveSession(state, cleared);
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].ended, true);
  assert.equal(nextDay(state), 2);
  const summary = endSummary(state.sessions, state.sessions[0]);
  assert.deepEqual([summary.completed, summary.planned, summary.incomplete], [0, 4, 4]);
});
