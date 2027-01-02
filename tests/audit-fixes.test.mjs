// 第 289 輪技術稽核的修正（討論紀錄_290）：封存不降段位、忘了結束的舊訓練、換課表的連續次數、翻譯。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import * as core from '../src/core.mjs';
import { achievementModel } from '../src/achievements.mjs';
import { historyCharts } from '../src/history.mjs';
import { dictionaries } from '../src/i18n.mjs';
import { earlierDays } from '../src/plan-versions.mjs';
import { libraryEquipmentId } from '../src/plan-equipment.mjs';
import { createStartState } from '../src/plan-templates.mjs';
import { copyPlan, switchPlan } from '../src/plan-switch.mjs';
import { archiveOldSessions, verifyArchive } from '../src/retention.mjs';
import { exportJSON, parseBackup, validateState } from '../src/storage.mjs';
import { strengthModel } from '../src/strength.mjs';

const { addDays } = core, FIRST = '2026-12-02', LIFTS = ['library-quads-01', 'library-chest-01', 'library-glutes-01'];
function lift(state, date, sets, { ended = true, bodyweight = 80 } = {}) {
  let session = core.startSession(state, 1, date);
  for (const id of LIFTS) session = core.addExtraRows(session, state.exercises.find(move => libraryEquipmentId(move, state) === id), sets.length, state);
  const seen = {};
  session.rows = session.rows.map(row => {
    if (!row.added) return row;
    const [weight, value] = sets[seen[row.itemId] = (seen[row.itemId] ?? -1) + 1];
    return core.updateRow(row, { weight, value, rpe: 9 }, true, `${date}T10:00:00.000Z`);
  });
  return core.saveSession(state, { ...session, bodyweight, ended });
}
const male = () => { const state = createStartState('2026-11-30'); return { ...state, profile: { ...state.profile, sex: 'male' } }; };
const shown = (state, today) => {
  const { curve, value, rank } = strengthModel(state), { earned, rows } = achievementModel(state, today);
  return { value, last: curve.at(-1).value, rank, earned: [...earned].sort(), rows: rows.map(row => [row.id, row.value, row.dates]) };
};
const weekly = (state, today) => {
  let result = { ...state, sessions: [], progress: male().progress };
  for (const session of state.sessions) {
    const next = core.saveSession(result, structuredClone({ ...session, counted: false }));
    result = archiveOldSessions(next, session.date);
    if (result !== next) verifyArchive(next, result, session.date);
  }
  return archiveOldSessions(result, today);
};

test('封存後三大項總和、段位與倍數不變：推估最高的是較輕、次數多的組，之後體重又變重', () => {
  let state = lift(male(), FIRST, [[100, 1], [95, 8]], { bodyweight: 72 });
  for (let week = 1; week < 60; week++) state = lift(state, addDays(FIRST, 7 * week), [[90, 5]], { bodyweight: week === 2 ? 70 : 90 });
  const today = addDays(FIRST, 7 * 59), archived = archiveOldSessions(state, today);
  verifyArchive(state, archived, today);
  assert.ok(archived.sessions.length < state.sessions.length);
  assert.deepEqual(shown(archived, today), shown(state, today));
  assert.deepEqual(shown(weekly(state, today), today), shown(state, today));
  // 推估 PR 圖的最高點也留著。
  const top = (source, archive) => Math.max(...historyCharts(source.sessions, archive).filter(chart => chart.name === '槓鈴臥推').flatMap(chart => chart.series.flatMap(line => line.points.map(point => point.estimate ?? 0))));
  assert.equal(top(archived, archived.archive), top(state));
  const saved = parseBackup(exportJSON(archived, { compact: true }));
  assert.deepEqual(saved.archive, archived.archive);
  assert.equal(saved.schemaVersion, core.ARCHIVE_STRENGTH_VERSION);
});

test('封存核對會擋下總和變低；新欄位內容不合或格式版本不足就拒絕', () => {
  let state = lift(male(), FIRST, [[100, 1], [95, 8]]);
  for (let week = 1; week < 60; week++) state = lift(state, addDays(FIRST, 7 * week), [[90, 5]]);
  const today = addDays(FIRST, 7 * 59), good = archiveOldSessions(state, today);
  assert.throws(() => verifyArchive(state, { ...good, archive: { ...good.archive, strength: [] } }, today), { code: 'ARCHIVE_CHECK_FAILED' });
  const changes = [value => { value.schemaVersion = 32; }, value => { value.archive.strength[0].l = 999; }, value => { value.archive.strength[0].date = value.archive.before; },
    value => { value.archive.strength[0].row.actual.value = null; }, value => { value.archive.achievements.best.bench = -1; }, value => { value.archive.achievements.best.other = 1; }];
  for (const change of changes) { const copy = structuredClone(good); change(copy); assert.throws(() => validateState(copy), String(change)); }
});

test('有舊訓練忘了按結束：封存後成就日期、月份與次數都不變，之後補按結束再封存也一樣', () => {
  let state = male();
  for (let week = 0; week < 70; week++) for (const offset of [0, 2, 4]) state = lift(state, addDays(FIRST, 7 * week + offset), [[60, 5]], { ended: !(week === 3 && offset === 0) });
  const today = addDays(FIRST, 7 * 69 + 4), once = archiveOldSessions(state, today);
  assert.ok(once.sessions.some(session => !session.ended));
  assert.deepEqual(shown(once, today), shown(state, today));
  const gradual = weekly(state, today);
  assert.deepEqual(shown(gradual, today), shown(state, today));
  const closed = { ...gradual, sessions: gradual.sessions.map(session => ({ ...session, ended: true })) }, again = archiveOldSessions(closed, today);
  assert.ok(again.sessions.length < closed.sessions.length);
  assert.deepEqual(shown(again, today), shown(state, today));
});

test('換去練另一份課表的同一天序，不會把主項連續達標或連續失敗的次數歸零', () => {
  const start = createStartState('2026-12-01'), item = core.currentProgram(start).days[0].items[0];
  const train = (state, date, value) => {
    const session = core.startSession(state, 1, date);
    session.rows = session.rows.map(row => core.updateRow(row, { value: value ?? row.target.value ?? 8, weight: row.exercise.weightBasis === 'bodyweight' ? null : row.target.weight ?? 60, rpe: 8.5 }, true, `${date}T10:00:00Z`));
    return core.saveSession(state, { ...session, ended: true });
  };
  const result = state => { const { action, successes, failures } = core.currentProgression(state, 1, item.id, '2026-12-20').result; return { action, successes, failures }; };
  for (const value of [undefined, 1]) {
    const straight = train(train(start, '2026-12-01', value), '2026-12-08', value);
    let mixed = train(start, '2026-12-01', value);
    mixed = train(copyPlan(mixed, '旅行', '2026-12-03'), '2026-12-03');
    mixed = train(switchPlan(mixed, 'plan-1', '2026-12-08'), '2026-12-08', value);
    assert.deepEqual(result(mixed), result(straight));
    assert.equal(value ? result(mixed).failures : result(mixed).successes, 2);
  }
});

test('每週天數改少並儲存後再改回：各天取同一份課表最近一版有內容的那一天，可再儲存', () => {
  const start = createStartState('2026-12-01'), original = core.currentProgram(start).days, date = '2026-12-05';
  const content = days => days.map(({ items }) => items.map(({ progressionSince, ...item }) => ({ ...item, sets: item.sets.map(set => ({ ...set, rpe: null })) })));
  const back = (state, count = 4) => { const draft = structuredClone(core.currentProgram(state).days); return [...draft, ...earlierDays(state, draft, count, date)]; };
  const one = core.reviseProgram(start, original.slice(0, 1), date);
  assert.deepEqual(content(back(one)), content(original));
  const saved = core.reviseProgram(one, back(one), date);
  assert.deepEqual(content(core.currentProgram(saved).days), content(original));
  validateState(structuredClone(saved));
  // 分次改少，也曾存成空白：各天仍取最近一版有內容的。
  const two = core.reviseProgram(start, original.slice(0, 2), date);
  const blank = core.reviseProgram(two, [...original.slice(0, 2), { day: 3, items: [] }, { day: 4, items: [] }], date);
  assert.deepEqual(content(back(core.reviseProgram(blank, original.slice(0, 1), date))), content(original));
  assert.deepEqual(back(one, 5)[4], { day: 5, items: [] }, '從來沒有的那一天是空白');
  // 已搬到第一天的卡不重複放回。
  const moved = core.reviseProgram(start, [{ day: 1, items: [...original[0].items, original[1].items[0]] }], date);
  assert.deepEqual(back(moved)[1].items.map(item => item.id), original[1].items.slice(1).map(item => item.id));
  core.reviseProgram(moved, back(moved), date);
  // 另一份課表的內容不會混進來。
  const copy = copyPlan(one, '旅行', date);
  assert.ok(back(copy).slice(1).every(day => !day.items.length));
});

test('程式裡直接寫在 t() 的中文都有英日文', async () => {
  const dir = new URL('../src/', import.meta.url), missing = new Set();
  for (const file of (await readdir(dir)).filter(name => name.endsWith('.mjs'))) {
    const source = await readFile(new URL(file, dir), 'utf8');
    for (const [, key] of source.matchAll(/(?<![\w$.])t\('((?:[^'\\\n])*[\u4e00-\u9fff](?:[^'\\\n])*)'/g)) if (!dictionaries.en[key] || !dictionaries.ja[key]) missing.add(`${file}: ${key}`);
  }
  assert.deepEqual([...missing], []);
});
