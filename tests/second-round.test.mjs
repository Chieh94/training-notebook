import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/core.mjs';
import { parseBackup } from '../src/storage.mjs';
import { recentSessions } from '../src/recent-sessions.mjs';
import { setTimes } from '../src/set-times.mjs';
import { planDifferences, planVersions, restoredDays } from '../src/plan-versions.mjs';
import { longReview, reviewMarkdown } from '../src/review.mjs';

const at = (base, seconds) => new Date(Date.parse(base) + seconds * 1000).toISOString();
function train(state, date, day, id, { gap = 200, weight = 100, patch = {} } = {}) {
  let session = core.startSession(state, day, date, id), time = 0;
  session.rows = session.rows.map(row => core.updateRow(row, { value: row.target.value || 5, weight, rpe: 8 }, true, at(`${date}T10:00:00Z`, time += gap)));
  return core.saveSession(state, { ...session, ended: true, ...patch });
}
const plan = state => core.currentProgram(state).days;
const moveOf = state => item => state.exercises.find(move => move.id === item.exerciseId);
const roundTrip = state => parseBackup(JSON.stringify(state));

test('最近紀錄由新到舊、最多五場，帶輕量日與備註，不含正在看的與更晚的場次', () => {
  let state = core.createState('2026-10-01');
  for (let week = 0; week < 7; week++) state = train(state, core.addDays('2026-10-01', week * 7), 1, `s${week}`, { weight: 100 + week, patch: week === 5 ? { lightDay: true, notes: '睡不好' } : {} });
  const move = plan(state)[0].items[0].exerciseId;
  const current = core.startSession(state, 1, '2026-12-01', 'now');
  const list = recentSessions(state, move, current);
  assert.deepEqual(list.map(entry => entry.id), ['s6', 's5', 's4', 's3', 's2']);
  assert.deepEqual([list[1].lightDay, list[1].notes, list[0].isPR], [true, '睡不好', true]);
  assert.ok(list.every(entry => entry.rows.every(row => row.exercise.id === move && row.confirmed)));
  assert.deepEqual(recentSessions(state, move, state.sessions[2]).map(entry => entry.id), ['s1', 's0']);
  assert.deepEqual(recentSessions(state, 'missing', current), []);
});

test('組間時間取 ✓ 到 ✓ 的中位數，各動作花的時間加起來等於整場時長', () => {
  const state = train(core.createState('2026-10-01'), '2026-10-01', 1, 's', { gap: 240 });
  const session = state.sessions[0], times = setTimes(session);
  assert.equal(times[0].gap, 240);
  assert.equal(times[0].rest, 180);
  assert.equal(Math.round(times.reduce((sum, item) => sum + item.seconds, 0) / 60), core.sessionDuration(session));
  assert.match(core.exportWeekly(state, '2026-10-01', '2026-10-01'), /組間時間（打 ✓ 到下一個 ✓[^\n]*低背槓深蹲 設定休 3:00、實際 4:00、共花 16 分/);
});

test('一次補勾、隔太久與組合動作不算組間間隔', () => {
  const state = train(core.createState('2026-10-01'), '2026-10-01', 1, 's', { gap: 3 });
  assert.ok(setTimes(state.sessions[0]).every(item => item.gap === null));
  assert.doesNotMatch(core.exportWeekly(state, '2026-10-01', '2026-10-01'), /組間時間/);
  const long = train(core.createState('2026-10-01'), '2026-10-01', 1, 's', { gap: 3600 });
  assert.ok(setTimes(long.sessions[0]).every(item => item.gap === null));
  const grouped = structuredClone(train(core.createState('2026-10-01'), '2026-10-01', 1, 's').sessions[0]);
  Object.assign(grouped.plannedItems[0], { group: 'group-1', transitionSeconds: 0, roundRestSeconds: 90 });
  grouped.plannedItems[1].group = 'group-1';
  assert.deepEqual(setTimes(grouped).slice(0, 2).map(item => [item.grouped, item.rest, item.gap]), [[true, null, null], [true, null, null]]);
});

test('長期回顧列出組間時間的期初與期末', () => {
  let state = train(core.createState('2026-11-01'), '2026-11-02', 1, 'a', { gap: 200 });
  state = train(state, '2026-11-16', 1, 'b', { gap: 260 });
  const review = longReview(state, { weeks: 4, today: '2026-11-20', featured: ['exercise-1'] });
  assert.deepEqual([review.times[0].exercise.name, review.times[0].first, review.times[0].last], ['低背槓深蹲', 200, 260]);
  assert.match(reviewMarkdown(review), /\| 低背槓深蹲 \| 3:00 \| 3:20 \| 4:20 \|/);
});

function edited() {
  const state = core.createState('2026-10-01'), days = structuredClone(plan(state));
  days[0].items[0].sets.forEach(set => { set.weight = 100; });
  days[0].items[1].restSeconds = 90;
  days[1].items.splice(3, 1);
  days[2].items.reverse();
  return core.reviseProgram(state, days, '2026-10-08');
}

test('以前的版本列出不同的課表，內容沒變的儲存不重複列', () => {
  let state = edited();
  state = core.reviseProgram(state, plan(state), '2026-10-09');
  state = core.reviseProgram(state, plan(state).slice(0, 3), '2026-10-10');
  assert.deepEqual(planVersions(state, '2025-01-01').map(({ date, days }) => [date, days]), [['2026-10-09', 4], ['2026-10-01', 4]]);
  assert.deepEqual(planVersions(core.createState('2026-10-01'), '2025-01-01'), []);
});

test('還原只列出差異，存檔後內容等於舊版，歷史場次不變', () => {
  let state = train(edited(), '2026-10-08', 1, 's');
  const before = JSON.stringify(state.sessions), { days, failed } = restoredDays(state, 'program-1', plan(state), '2026-10-12');
  assert.deepEqual(failed, []);
  const changes = planDifferences(plan(state), days, moveOf(state));
  assert.deepEqual(changes.map(change => [change.day, change.action, change.move?.name]), [
    [1, 'change', '低背槓深蹲'], [1, 'change', '羅馬尼亞硬舉'], [2, 'add', '反向划船'], [3, 'order', undefined]]);
  state = core.reviseProgram(state, days, '2026-10-12');
  assert.deepEqual(planDifferences(plan(state), state.programs[0].days, moveOf(state)), []);
  assert.equal(JSON.stringify(state.sessions), before);
  assert.deepEqual(roundTrip(state).programs.at(-1), state.programs.at(-1));
});

test('舊版的卡存不回去時單獨列出，其餘照樣還原', () => {
  const state = edited();
  const broken = structuredClone(state);
  broken.programs[0].days[0].items[2].loadEquipment = { id: 'gone', unit: 'kg' };
  const { days, failed } = restoredDays(broken, 'program-1', plan(broken), '2026-10-12');
  assert.deepEqual(failed.map(entry => [entry.day, entry.move.name]), [[1, '啞鈴保加利亞分腿蹲']]);
  assert.equal(days[0].items.length, 3);
  assert.doesNotThrow(() => core.reviseProgram(broken, days, '2026-10-12'));
});
