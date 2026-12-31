import assert from 'node:assert/strict';
import test from 'node:test';
import * as core from '../src/core.mjs';
import { longReview, reviewMarkdown } from '../src/review.mjs';
import { createKeepAwake } from '../src/wake-lock.mjs';

const START = '2026-10-01';
function history(entries) {
  let state = core.initializeActivePlan(core.createState(START), START);
  const item = core.currentProgram(state).days[0].items[0];
  entries.forEach(([date, weight, value, rpe = null], index) => {
    const session = core.startSession(state, 1, date, `session-${index}`);
    const first = session.rows.find(row => row.itemId === item.id);
    session.rows = session.rows.map(row => row.id === first.id ? core.updateRow(row, { value, weight, rpe }, true, `${date}T10:00:00.000Z`) : row);
    state = core.saveSession(state, { ...session, ended: true });
  });
  return { state, exerciseId: item.exerciseId };
}

test('期初與期末取期間內第一次與最後一次的最佳組，PR 沿用全部歷史判定', () => {
  const { state, exerciseId } = history([['2026-10-05', 90, 5], ['2026-11-02', 100, 5, 8], ['2026-11-20', 110, 3, 9], ['2026-12-22', 105, 5, 8.5]]);
  const review = longReview(state, { weeks: 8, today: '2026-12-24', featured: [exerciseId] });
  assert.equal(review.start, '2026-11-02');
  assert.equal(review.count, 3);
  const [line] = review.moves;
  assert.deepEqual([line.first.date, line.first.row.actual.weight, line.last.date, line.last.row.actual.weight, line.prs, line.sessions, line.featured],
    ['2026-11-02', 100, '2026-12-22', 105, 2, 3, true]);
  assert.equal(longReview(state, { weeks: 4, today: '2026-12-24' }).moves[0].last, null);
  const text = reviewMarkdown(review);
  assert.match(text, /^# 訓練回顧：最近 8 週/);
  const all = longReview(state, { weeks: 0, today: '2026-12-24' });
  assert.deepEqual([all.start, all.count, all.moves[0].first.date, all.archived], ['2026-10-05', 4, '2026-10-05', false]);
  assert.match(reviewMarkdown(all), /^# 訓練回顧：全部紀錄\n\n2026-10-05～2026-12-24，共 4 次訓練/);
  assert.match(text, /100 kg × 5[^|]*（2026-11-02） \|[^|]*105 kg × 5[^|]*（2026-12-22） \| 120 kg（2026-11-02） \| 123.9 kg（2026-12-22） \| 3 \| 2 \|/);
  assert.doesNotMatch(text, /建議/);
});

test('肌群平均只算完整的週，本週與開始記錄前的週不算', () => {
  const { state } = history([['2026-12-07', 100, 5], ['2026-12-09', 100, 5], ['2026-12-15', 100, 5], ['2026-12-22', 100, 5]]);
  const review = longReview(state, { weeks: 12, today: '2026-12-24' });
  assert.equal(review.fullWeeks, 2);
  assert.deepEqual(review.muscles, [{ muscle: '股四頭', average: 1.5 }]);
  const only = longReview(history([['2026-12-22', 100, 5]]).state, { weeks: 4, today: '2026-12-24' });
  assert.deepEqual([only.fullWeeks, only.muscles, only.count], [0, [], 1]);
  assert.deepEqual(longReview(core.createState(START), { weeks: 4, today: '2026-12-24' }).moves, []);
});

test('螢幕不關預設關閉；打開後只在訓練中且看得到畫面時取得，離開就釋放', async () => {
  const saved = new Map(), storage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) };
  const view = { visible: true, wanted: true };
  let requests = 0, refuse = false, last;
  const wakeLock = { async request() {
    requests++;
    if (refuse) throw new Error('NotAllowedError');
    const listeners = [];
    last = { released: false, addEventListener: (_, listener) => listeners.push(listener), async release() { this.released = true; listeners.forEach(listener => listener()); } };
    return last;
  } };
  const awake = createKeepAwake({ wakeLock, storage, visible: () => view.visible, wanted: () => view.wanted });
  assert.equal(awake.enabled(), false);
  await awake.sync();
  assert.equal(requests, 0);
  await awake.set(true);
  await Promise.all([awake.sync(), awake.sync()]);
  assert.deepEqual([awake.active, requests], [true, 1]);
  await last.release();
  assert.equal(awake.active, false);
  await awake.sync();
  assert.equal(requests, 2);
  view.wanted = false;
  await awake.sync();
  assert.deepEqual([awake.active, last.released], [false, true]);
  view.wanted = true; refuse = true;
  await awake.sync();
  assert.equal(awake.active, false);
  refuse = false;
  await awake.sync();
  assert.equal(awake.active, true);
  await awake.set(false);
  assert.deepEqual([awake.active, awake.enabled(), saved.size], [false, false, 0]);
  assert.equal(createKeepAwake({ wakeLock: undefined, storage, visible: () => true, wanted: () => true }).supported, false);
});

test('取得鎖定期間離開訓練，拿到後立刻釋放', async () => {
  let wanted = true, grant;
  const lock = { released: false, addEventListener() {}, async release() { this.released = true; } };
  const awake = createKeepAwake({ wakeLock: { request: () => new Promise(resolve => { grant = () => resolve(lock); }) },
    storage: { getItem: () => '1' }, visible: () => true, wanted: () => wanted });
  const pending = awake.sync();
  wanted = false;
  await awake.sync();
  grant();
  await pending;
  assert.deepEqual([lock.released, awake.active], [true, false]);
});
