import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyweightPoints, exportWeekly } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { asFormat3Backup, asFormat4Backup, completeDay, fixtureState, WEEK } from './fixtures.mjs';

const weigh = (id, date, value, hour = '08') => ({ id, date, value, createdAt: `${date}T${hour}:00:00Z` });

test('格式 3 升版保留舊體重精度、捷徑及既有動作', () => {
  const old = asFormat3Backup(completeDay(completeDay(fixtureState(), 1), 2));
  old.sessions[0].bodyweight = 19;
  old.sessions[1].bodyweight = 80.55;
  old.profile.shortcutEnabled = true;
  old.profile.shortcutName = '自訂 & 休息';
  const migrated = parseBackup(JSON.stringify(old));
  assert.equal(migrated.schemaVersion, 5);
  assert.deepEqual(asFormat3Backup(migrated), old);
  assert.deepEqual(migrated.bodyweights, []);
  for (const key of ['height', 'birthYear', 'sex', 'bodyFat']) assert.equal(migrated.profile[key], null);
  assert.deepEqual(parseBackup(exportJSON(migrated)), migrated);
});

test('格式 4 與 5 的身體資料驗證相同，損壞的紀錄或遺漏欄位會拒絕', () => {
  const saved = fixtureState();
  Object.assign(saved.profile, { height: 250, birthYear: 1900, sex: 'other', bodyFat: 1.5 });
  saved.bodyweights = [weigh('min', WEEK, 20), weigh('max', WEEK, 300)];
  assert.deepEqual(parseBackup(exportJSON(saved)), saved);
  for (const corrupt of [
    state => { delete state.bodyweights; }, state => { delete state.profile.height; },
    state => { state.profile.height = 300; }, state => { state.profile.birthYear = 1990.1; },
    state => { state.profile.birthYear = new Date().getFullYear() + 1; },
    state => { state.profile.sex = '男'; }, state => { state.profile.bodyFat = 0; },
    state => { state.bodyweights[1].id = 'min'; }, state => { state.bodyweights[1].date = '2026-02-30'; },
    state => { state.bodyweights[0].createdAt = '18'; }, state => { state.bodyweights[1].value = 80.55; },
    state => { state.bodyweights[0].createdAt = '2026-02-30T07:00:00Z'; },
    state => { state.bodyweights[0].value = null; }, state => { state.bodyweights[0].value = 19; },
  ]) {
    for (const state of [structuredClone(saved), asFormat4Backup(saved)]) {
      corrupt(state);
      assert.throws(() => parseBackup(JSON.stringify(state)), /備份格式不正確/);
    }
  }
});

test('每天單點取最新手動值，刪除後依序回到前一筆手動值或當天最後有值訓練', () => {
  const state = completeDay(completeDay(completeDay(fixtureState(), 1), 2), 3);
  state.sessions[0].bodyweight = 80;
  state.sessions[1].bodyweight = 81;
  state.sessions[2].bodyweight = null;
  state.bodyweights = [weigh('later', WEEK, 80.5, '08'), weigh('earlier', WEEK, 80.1, '06')];
  state.sessions.push({ counted: false, date: WEEK, bodyweight: 85 });
  assert.deepEqual(bodyweightPoints(state), [{ date: WEEK, value: 80.5, manualId: 'later' }]);
  state.bodyweights = state.bodyweights.filter(entry => entry.id !== 'later');
  assert.deepEqual(bodyweightPoints(state), [{ date: WEEK, value: 80.1, manualId: 'earlier' }]);
  state.bodyweights = [];
  assert.deepEqual(bodyweightPoints(state), [{ date: WEEK, value: 81, sessionId: state.sessions[1].id }]);
});

test('週報只新增一段身體資料，依合併的每日點取平均，保留原有逐場體重', () => {
  const state = completeDay(completeDay(fixtureState(), 1, '2026-11-30'), 2, '2026-12-01');
  state.sessions[0].bodyweight = 80.7;
  state.sessions[1].bodyweight = 81;
  Object.assign(state.profile, { height: 175, sex: 'male', birthYear: 1990 });
  state.bodyweights = [weigh('recent', '2026-12-01', 80.5)];
  const report = exportWeekly(state, '2026-12-01', '2026-12-01');
  const start = report.indexOf('## 身體資料');
  assert.ok(start > report.indexOf('重量單位：kg'));
  assert.equal(report.slice(start, report.indexOf('## 本週')), [
    '## 身體資料', '',
    '身高 175 cm；性別 男；年齡約 36（出生年 1990）；體脂 未填。',
    '本週體重：80.5 kg（12/1，最近一筆）；本週共 2 筆，平均 80.6 kg。',
    '自體重與額外負重動作的重量欄是額外負重（輔助為負數），不含體重。', '', '',
  ].join('\n'));
  assert.match(report, /2026-12-01 訓練二：體重 81 kg/);
  assert.equal(report.match(/## 身體資料/g).length, 1);
});

test('回顧舊週或週中匯出，身體資料僅使用週末和截至日較早者以前的體重', () => {
  const state = fixtureState();
  state.bodyweights = [weigh('past', '2026-11-20', 79.8), weigh('future', '2026-12-01', 80.5)];
  assert.match(exportWeekly(state, WEEK, '2026-12-05'), /本週體重：無紀錄（最近一筆 79.8 kg，11\/20）。/);
  assert.match(exportWeekly(state, '2026-12-01', '2026-11-30'), /本週體重：無紀錄（最近一筆 79.8 kg，11\/20）。/);
  assert.match(exportWeekly(state, '2026-11-16', '2026-11-18'), /本週體重：無紀錄。/);
});
