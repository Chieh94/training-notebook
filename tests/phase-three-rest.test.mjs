import test from 'node:test';
import assert from 'node:assert/strict';
import { createRestTimer, firstEffectiveConfirmation, shortcutURL } from '../src/rest.mjs';
import { saveSession, sessionDuration, startSession, updateRow } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { fixtureState, WEEK } from './fixtures.mjs';

const startTime = Date.parse('2026-11-23T10:00:00+08:00');

test('升版前已確認的兩組帶入上次後跨備份重開，再確認不補時間、不觸發休息或捷徑', () => {
  let state = fixtureState();
  const training = startSession(state, 1, WEEK);
  for (const row of training.rows.slice(0, 2)) row.confirmed = true;
  state = saveSession(state, training);
  state.schemaVersion = 1;
  for (const row of state.sessions[0].rows) delete row.confirmedAt;
  state = parseBackup(JSON.stringify(state));
  const migrated = state.sessions[0];
  migrated.rows = migrated.rows.map((row, index) => index < 2 ? updateRow(row, { value: 6 }, false) : row);
  state = parseBackup(exportJSON(state));
  const reopened = state.sessions[0];
  for (const [index, before] of reopened.rows.slice(0, 2).entries()) {
    assert.equal(before.confirmed, false);
    assert.equal(before.confirmedBeforeTracking, true);
    const updated = updateRow(before, {}, true, new Date(startTime + index * 60000).toISOString());
    assert.equal(updated.confirmed, true);
    assert.equal(updated.confirmedAt, null);
    assert.equal(firstEffectiveConfirmation(before, updated), false);
    reopened.rows[index] = updated;
  }
  assert.equal(sessionDuration(reopened), null);
  reopened.rows[0].confirmedBeforeTracking = 'true';
  assert.throws(() => exportJSON(state), /升版前已確認/);
});
function timerFixture() {
  const entries = new Map();
  const storage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key),
  };
  let now = startTime, alerts = 0;
  const open = () => createRestTimer({ storage, now: () => now, onElapsed: () => { alerts++; } });
  return { open, storage, advance: ms => { now += ms; }, now: () => now, alerts: () => alerts };
}

test('深蹲休息 180 秒，背景 60 秒回來顯示 120 秒，重新開啟沿用同一截止時刻', () => {
  const fixture = timerFixture();
  const timer = fixture.open();
  timer.start(180);
  const endsAt = startTime + 180000;
  assert.deepEqual(timer.read(), { endsAt, remaining: 180, finished: false });
  fixture.advance(60000);
  assert.deepEqual(fixture.open().read(), { endsAt, remaining: 120, finished: false });
  fixture.advance(119999);
  assert.equal(timer.read().remaining, 1);
  assert.equal(fixture.alerts(), 0);
});

test('休息在螢幕鎖定期間到期時由系統提醒，解鎖後顯示結束並保留已提醒狀態', () => {
  const fixture = timerFixture();
  const timer = fixture.open();
  timer.start(5);
  fixture.advance(5500);
  assert.equal(timer.read({ notifyElapsed: false }).finished, true);
  assert.equal(fixture.open().read().finished, true);
  assert.equal(fixture.alerts(), 0);
});

test('頁內 +30 秒延長原截止時刻；略過立即收起，重載也不再倒數', () => {
  const fixture = timerFixture();
  const timer = fixture.open();
  timer.start(180);
  fixture.advance(60000);
  timer.add30();
  assert.deepEqual(fixture.open().read(), { endsAt: startTime + 210000, remaining: 150, finished: false });
  timer.skip();
  assert.equal(timer.read(), null);
  assert.equal(fixture.open().read(), null);
  fixture.advance(210000);
  assert.equal(fixture.alerts(), 0);
});

test('P104 倒數延長或重載都保留發起場次，略過後清除歸屬', () => {
  const fixture = timerFixture();
  const timer = fixture.open();
  timer.start(90, fixture.now(), 'session-a');
  timer.add30();
  const reopened = fixture.open();
  assert.equal(reopened.sessionId, 'session-a');
  reopened.start(45, fixture.now(), 'session-b');
  assert.equal(reopened.sessionId, 'session-b');
  reopened.skip();
  assert.equal(fixture.open().sessionId, undefined);
});

test('P104 舊倒數截止時刻只對應一場時，含延長多次或同場多列都可恢復歸屬', () => {
  const first = { confirmedAt: new Date(startTime).toISOString(), exercise: { restSeconds: 90 } };
  const second = { ...first, exercise: { restSeconds: 60 } };
  for (const extension of [0, 60000]) {
    const fixture = timerFixture();
    const endsAt = startTime + 90000 + extension;
    fixture.storage.setItem('fitness.active-rest', JSON.stringify({ endsAt, notified: false }));
    const timer = fixture.open();
    timer.restoreSessionId([{ id: 'one', rows: [first, second] }]);
    assert.equal(fixture.open().sessionId, 'one');
    assert.equal(timer.read().endsAt, endsAt);
  }
});

test('P104 舊倒數沒有吻合場次或兩場皆吻合時，保留截止時刻且不猜歸屬', () => {
  const fixture = timerFixture();
  const original = JSON.stringify({ endsAt: startTime + 90000, notified: false });
  fixture.storage.setItem('fitness.active-rest', original);
  const session = (id, restSeconds) => ({ id, rows: [{ confirmedAt: new Date(startTime).toISOString(), exercise: { restSeconds } }] });
  for (const sessions of [[session('later', 120), session('off-by-one', 89)], [session('exact', 90), session('extended', 60)]]) {
    const timer = fixture.open();
    timer.restoreSessionId(sessions);
    assert.equal(timer.sessionId, undefined);
    assert.equal(timer.read().remaining, 90);
    assert.equal(fixture.storage.getItem('fitness.active-rest'), original);
  }
});

test('倒數到 0 進入完成顏色狀態、觸發一次提示音，數秒後自動收起', () => {
  const fixture = timerFixture();
  const timer = fixture.open();
  timer.start(3);
  fixture.advance(3000);
  assert.deepEqual(timer.read(), { remaining: 0, endsAt: startTime + 3000, finished: true });
  assert.equal(fixture.alerts(), 1);
  fixture.advance(1000);
  assert.equal(timer.read().finished, true);
  assert.equal(fixture.open().read().finished, true);
  assert.equal(fixture.alerts(), 1);
  fixture.advance(4000);
  assert.equal(timer.read(), null);
  assert.equal(fixture.open().read(), null);
  assert.equal(fixture.alerts(), 1);
});

test('P448 切回較晚時從看得到畫面起顯示 4 秒；下一組用該動作的休息秒數另起倒數', () => {
  const fixture = timerFixture();
  const timer = fixture.open();
  timer.start(90);
  fixture.advance(150000);
  assert.equal(timer.read({ notifyElapsed: false, visible: false }).finished, true);
  fixture.advance(60000);
  assert.equal(timer.read({ notifyElapsed: false }).finished, true);
  fixture.advance(3999);
  assert.equal(timer.read().finished, true);
  fixture.advance(1);
  assert.equal(timer.read(), null);
  assert.equal(fixture.open().read(), null);
  assert.equal(fixture.alerts(), 0);
  timer.start(45);
  assert.deepEqual(timer.read(), { endsAt: fixture.now() + 45000, remaining: 45, finished: false });
});

test('空白確認、首次有效確認、更新：只有首次有效確認啟動捷徑，保留記錄與倒數截止時刻', () => {
  const fixture = timerFixture();
  const timer = fixture.open();
  let state = fixtureState();
  state.exercises[0].restSeconds = 180;
  state.profile.shortcutEnabled = true;
  const training = startSession(state, 1, WEEK);
  const shortcuts = [];
  function confirm(value) {
    const before = training.rows[0];
    const after = updateRow(before, { value }, true, new Date(fixture.now()).toISOString());
    training.rows[0] = after;
    state = saveSession(state, training);
    if (firstEffectiveConfirmation(before, after)) {
      timer.start(after.exercise.restSeconds, Date.parse(after.confirmedAt));
      if (state.profile.shortcutEnabled) shortcuts.push(shortcutURL(state.profile.shortcutName, after.exercise.restSeconds));
    }
  }
  confirm(null);
  assert.equal(state.sessions.length, 0);
  assert.equal(timer.read(), null);
  assert.deepEqual(shortcuts, []);
  confirm(5);
  const at = new Date(startTime).toISOString();
  assert.equal(state.sessions[0].rows[0].confirmedAt, at);
  assert.equal(timer.read().endsAt, startTime + 180000);
  fixture.advance(60000);
  confirm(6);
  assert.equal(shortcuts.length, 1);
  assert.equal(new URL(shortcuts[0]).searchParams.get('text'), '180');
  const reloaded = parseBackup(exportJSON(state)).sessions[0].rows[0];
  assert.equal(reloaded.actual.value, 6);
  assert.equal(reloaded.confirmedAt, at);
  assert.equal(fixture.open().read().endsAt, startTime + 180000);
});

test('舊組原本已確認但無時間，更新或帶入後重新確認都不啟動第二次', () => {
  const row = startSession(fixtureState(), 1, WEEK).rows[0];
  const legacy = { ...row, confirmed: true, confirmedAt: null };
  assert.equal(firstEffectiveConfirmation(legacy, updateRow(legacy, { value: 6 }, true)), false);
  const first = updateRow(row, { value: 5 }, true);
  const prefilled = updateRow(first, { value: 7 }, false);
  assert.equal(firstEffectiveConfirmation(prefilled, updateRow(prefilled, { value: 7 }, true)), false);
});

test('捷徑保留中文、空白與特殊字元，指定 input=text 與秒數', () => {
  const name = '健身 & 休息 #2';
  const url = new URL(shortcutURL(name, 125));
  assert.equal(url.protocol, 'shortcuts:');
  assert.equal(url.host, 'run-shortcut');
  assert.deepEqual(Object.fromEntries(url.searchParams), { name, input: 'text', text: '125' });
});

test('P448 App 被系統關掉後重開也顯示一次；看過、略過或超過 10 分鐘就不顯示', () => {
  const storageOf = entries => ({
    getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key), key: index => [...entries.keys()][index], get length() { return entries.size; },
  });
  const setup = () => {
    let now = startTime;
    const shared = storageOf(new Map());
    const open = () => createRestTimer({ storage: storageOf(new Map()), sourceStorage: shared, recoverStorage: shared, now: () => now });
    const timer = open();
    timer.start(90, startTime, 'session-1');
    return { open, timer, advance: ms => { now += ms; } };
  };
  const killed = setup();
  killed.advance(150000);
  const reopened = killed.open();
  assert.equal(reopened.recover(), true);
  assert.equal(reopened.sessionId, 'session-1');
  assert.equal(reopened.read().finished, true);
  killed.advance(4000);
  assert.equal(killed.open().recover(), false);
  assert.equal(reopened.read(), null);

  const skipped = setup();
  skipped.timer.skip();
  skipped.advance(150000);
  assert.equal(skipped.open().recover(), false);

  const old = setup();
  old.advance(90000 + 600000);
  assert.equal(old.open().recover(), false);
  assert.equal(old.timer.read(), null);
});
