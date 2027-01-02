// 首頁力量成長（討論紀錄_263，P484–P490）：曲線、三關、三大項段位與升級時機。
import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, createState } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { archiveOldSessions } from '../src/retention.mjs';
import { QUESTS, TOP_RANK, rankOf, strengthModel, weightHistory } from '../src/strength.mjs';
import { RANK_STYLES } from '../src/rank-styles.mjs';
import { rankThresholds } from '../src/strength-standards.mjs';
import { createGrowthMoments, growthCards, ranksDialog } from '../src/home-growth.mjs';
import { liftState } from './strength-fixtures.mjs';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.05, `${actual} ≠ ${expected}`);
const today = '2026-12-31';

test('第一次打開就看得到三個解鎖任務；成長是各動作和自己第一次比的平均，退步時不往下掉', () => {
  const fresh = strengthModel(createState('2026-11-01'));
  assert.deepEqual([fresh.visible, fresh.view, fresh.quests.map(({ best, passed }) => [best, passed])], [true, 'quests', [[0, false], [0, false], [0, false]]]);
  assert.equal(growthCards({ visible: false }, today), '');
  const model = strengthModel(liftState([
    ['2026-11-02', { 腿推: [100, 10], 滑輪下拉: [30, 10] }],
    ['2026-11-09', { 腿推: [120, 10], 滑輪下拉: [30, 10] }],
    ['2026-11-16', { 腿推: [80, 10], 滑輪下拉: [33, 10] }],
  ]));
  assert.equal(model.view, 'quests');
  assert.deepEqual(model.curve.map(point => Math.round(point.value)), [0, 10, 15]);
  assert.equal(model.count, 3);
});

test('換成新動作後成長繼續累加；紀錄頁自選動作時只算選的', () => {
  const weeks = [['2026-01-05', { 腿推: [100, 10] }], ['2026-01-12', { 腿推: [120, 10] }],
    ['2026-06-01', { 機械肩推: [20, 10] }], ['2026-06-08', { 機械肩推: [22, 10] }]];
  const state = liftState(weeks);
  near(strengthModel(state).value, 30);
  const press = state.exercises.find(move => move.name === '機械肩推').id;
  near(strengthModel({ ...state, profile: { ...state.profile, historyChartIds: [press] } }).value, 10);
  near(strengthModel({ ...state, profile: { ...state.profile, historyChartIds: ['none'] } }).value, 30);
});

test('三關：同一次用過關重量做滿 3 組、每組至少 8 下才過；磅用磅的標準', () => {
  const quests = days => strengthModel(liftState([['2026-11-01', { 腿推: [50, 10] }], ...days])).quests;
  const [push, pull, squat] = quests([
    ['2026-11-02', { 機械坐姿推胸: [40, 8], 滑輪下拉: [[40, 8], [40, 8], [40, 7]], 高腳杯深蹲: [[65, 8, 'lb'], [45, 8, 'lb'], [45, 8, 'lb']] }],
    ['2026-11-04', { 滑輪下拉: [[35, 8], [35, 9], [40, 8]] }],
  ]);
  assert.deepEqual([push.passed, push.best, push.goal, push.unit], [true, 40, 40, 'kg']);
  assert.deepEqual([pull.passed, pull.best, pull.sets], [false, 35, 2]);
  assert.deepEqual([squat.passed, squat.best, squat.goal, squat.sets], [false, 45, 65, 1]);
  const [pounds] = quests([['2026-11-02', { 機械坐姿推胸: [90, 8, 'lb'] }]]);
  assert.deepEqual([pounds.passed, pounds.goal, pounds.unit], [true, 90, 'lb']);
  assert.ok(quests([['2026-11-02', { 腿推: [50, 10] }]]).every(quest => !quest.passed && quest.best === 0));
  assert.deepEqual(QUESTS.map(quest => quest.name), ['機械坐姿推胸', '滑輪下拉', '高腳杯深蹲']);
});

const lifts = (squat, bench, deadlift) => ({ 低背槓深蹲: [squat, 1], 槓鈴臥推: [bench, 1], 硬舉: [deadlift, 1] });
const lifter = (days, profile = {}, weight = 75) => {
  const state = liftState(days);
  return { ...state, profile: { ...state.profile, ...profile }, bodyweights: weight ? [{ id: 'w', date: days[0][0], value: weight, createdAt: `${days[0][0]}T08:00:00.000Z` }] : [] };
};

test('練到三大項其中幾項時列出還差哪些；三項都有才顯示總和，先做的不會讓曲線突然跳高', () => {
  const partial = strengthModel(liftState([['2026-11-02', { 低背槓深蹲: [100, 1] }], ['2026-11-09', { 槓鈴臥推: [60, 1] }]]));
  assert.deepEqual([partial.view, partial.lifts.done, partial.lifts.missing], ['partial', ['squat', 'bench'], ['deadlift']]);
  const total = strengthModel(liftState([['2026-11-02', { 高背槓深蹲: [100, 1] }], ['2026-11-09', { 槓鈴臥推: [60, 1] }], ['2026-11-16', { 相撲硬舉: [140, 1] }], ['2026-11-23', { 槓鈴臥推: [50, 1] }]]));
  assert.equal(total.view, 'total');
  assert.deepEqual(total.curve.map(point => Math.round(point.value)), [300, 300, 300, 300]);
  assert.equal(total.rank, undefined, '沒填性別與體重時只有曲線');
});

test('訓練方式：選維持器械訓練一律看自己的級數，按過晉級就等三大項', () => {
  const days = [['2026-11-02', { 腿推: [100, 10] }], ['2026-11-09', { 腿推: [112, 10] }]];
  const own = strengthModel(lifter(days, { growthMode: 'machine' }));
  assert.deepEqual([own.view, own.level], ['own', 3]);
  near(own.levelPart, 0.4);
  assert.equal(strengthModel(lifter([days[0], ['2026-11-09', lifts(100, 60, 140)]], { growthMode: 'machine' })).view, 'own');
  const promoted = strengthModel(lifter(days, { growthMode: 'barbell' }));
  assert.deepEqual([promoted.view, promoted.lifts.missing.length], ['partial', 3]);
});

test('段位門檻：八段由低到高、隨體重增加，超過 113 kg 不再提高', () => {
  assert.deepEqual(rankThresholds('male', 75), [0, 180, 278, 338, 500, 601, 704, 801, 902]);
  assert.deepEqual(rankThresholds('female', 60), [0, 108, 168, 222, 287, 373, 458, 528, 575]);
  assert.deepEqual(rankThresholds('male', 140), rankThresholds('male', 113));
  for (const sex of ['male', 'female']) for (let weight = 40; weight <= 150; weight += 0.5) {
    const now = rankThresholds(sex, weight), next = rankThresholds(sex, weight + 0.5);
    assert.ok(now.every((value, index) => value <= next[index] && (!index || value > now[index - 1])), `${sex} ${weight}`);
  }
});

test('段位每段五顆星，從入門一顆開始；最高段滿星後不再往上', () => {
  const edges = rankThresholds('male', 75), place = total => { const { rank, star } = rankOf(total, edges); return [rank, star]; };
  assert.deepEqual([place(1), place(36), place(179), place(180), place(278), place(338), place(499), place(500), place(601), place(704), place(800), place(801), place(9999)],
    [[1, 1], [1, 2], [1, 5], [2, 1], [3, 1], [4, 1], [4, 5], [5, 1], [6, 1], [7, 1], [7, 5], [TOP_RANK, 1], [TOP_RANK, 5]]);
  const model = strengthModel(lifter([['2026-11-02', lifts(70, 45, 90)], ['2026-11-09', lifts(80, 50, 100)]], { sex: 'male' }));
  assert.deepEqual([model.rank.rank, model.rank.star, Math.round(model.value), model.rank.left], [2, 3, 230, 9]);
  // 進度條從拿到第三顆星的重量走到第四顆星。
  assert.deepEqual([model.rank.from, model.rank.to, model.rank.part].map(value => Math.round(value * 100) / 100), [219.2, 238.8, .55]);
  assert.deepEqual(model.lifts.records.map(({ lift, value, date }) => [lift, value, date]), [['squat', 80, '2026-11-09'], ['bench', 50, '2026-11-09'], ['deadlift', 100, '2026-11-09']]);
  const top = strengthModel(lifter([['2026-11-02', lifts(140, 90, 190)], ['2026-11-09', lifts(400, 300, 400)]], { sex: 'male' }));
  assert.deepEqual([top.rank.rank, top.rank.star, top.rank.left, top.rank.part], [TOP_RANK, 5, null, 1]);
});

test('段位只升不降：變重後仍保留當時的段位；同一天手動改的體重優先於訓練時填的', () => {
  const state = lifter([['2026-11-02', lifts(140, 90, 200)], ['2026-11-09', lifts(140, 90, 200)]], { sex: 'male' }, 60);
  const before = strengthModel(state).rank;
  const heavier = { ...state, bodyweights: [...state.bodyweights, { id: 'x', date: '2026-12-01', value: 100, createdAt: '2026-12-01T08:00:00.000Z' }] };
  const after = strengthModel(heavier).rank;
  assert.deepEqual([after.rank, after.star, after.bodyweight], [before.rank, before.star, 100]);
  assert.ok(after.left > before.left);
  const session = { ...heavier.sessions[1], date: '2026-12-01', bodyweight: 90 };
  assert.equal(weightHistory({ ...heavier, sessions: [heavier.sessions[0], session] }).at(-1).value, 100);
});

test('封存一年前的訓練後累積次數不變，再封存一次繼續累加；舊格式的摘要用留下的日期數', () => {
  const days = Array.from({ length: 60 }, (_, index) => [addDays('2025-10-06', index * 7), { 腿推: [100 + index, 5] }]);
  const state = liftState(days);
  const first = archiveOldSessions(state, '2026-11-20'), second = archiveOldSessions(first, today);
  assert.ok(second.sessions.length < first.sessions.length && first.sessions.length < 60);
  for (const next of [first, second]) {
    assert.equal(strengthModel(next).count, 60);
    assert.equal(parseBackup(exportJSON(next)).archive.count, next.archive.count);
    near(strengthModel(next).value, strengthModel(state).value);
  }
  const { count, ...old } = second.archive;
  assert.equal(strengthModel({ ...second, sessions: [...second.sessions], archive: old }).count, 60);
  const bad = value => ({ ...second, archive: { ...second.archive, count: value } });
  for (const value of [-1, 1.5, '3', null]) assert.throws(() => parseBackup(JSON.stringify(bad(value))));
  assert.throws(() => parseBackup(JSON.stringify({ ...second, schemaVersion: 28 })), /訓練摘要/);
});

test('訓練方式只收兩種值，沒選過時不寫入也不升格式', () => {
  const state = createState('2026-11-01');
  assert.equal(Object.hasOwn(state.profile, 'growthMode'), false);
  const save = growthMode => parseBackup(JSON.stringify({ ...state, profile: { ...state.profile, growthMode } }));
  assert.equal(save('machine').profile.growthMode, 'machine');
  assert.equal(save('barbell').schemaVersion, state.schemaVersion);
  assert.throws(() => save('other'));
});

test('升級動畫：第一次只記住不播，總和變高升段才播；改體重、換帳號或三關只提示一次', () => {
  const saved = new Map(), storage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
  const box = { shown: 0, addEventListener() {}, showModal() { this.shown++; } };
  const check = createGrowthMoments(box, storage);
  // 沒有段位區塊就不播；這裡只數找了幾次。
  const stars = { asked: 0 }, card = () => ({ querySelector: () => { stars.asked++; return null; } });
  const model = (rank, star, value, sex = 'male') => ({ visible: true, view: 'total', value, rank: { rank, star, sex } });
  assert.equal(check(model(2, 3, 495), 'a', card), null);
  assert.equal(box.shown, 0, '第一次');
  check(model(3, 1, 495), 'a', card); assert.equal(box.shown, 0, '只有體重變');
  check(model(2, 2, 460), 'a', card);
  check(model(2, 3, 480), 'a', card); assert.deepEqual([box.shown, stars.asked], [0, 1], '只多一顆星');
  assert.equal(check(model(3, 1, 505), 'a', card), 'rank'); assert.equal(box.shown, 1);
  assert.match(box.innerHTML, /中階/); assert.match(box.innerHTML, /plate-3 added-left/);
  check(model(3, 1, 505), 'a', card); assert.equal(box.shown, 1, '不重播');
  check(model(4, 1, 600), 'b', card); assert.equal(box.shown, 1, '換帳號');
  const quests = { visible: true, view: 'quests', quests: [{ passed: true }] };
  assert.equal(check(quests, 'b', card), 'unlock');
  assert.equal(check(quests, 'b', card), null);
});

test('段位名稱版本：門檻與進度不變，只換名稱、圖示與小境界；存檔只收三種版本', () => {
  const at = rankStyle => strengthModel(lifter([['2026-11-02', lifts(140, 90, 190)], ['2026-11-09', lifts(145, 90, 190)]], { sex: 'male', ...rankStyle && { rankStyle } }));
  const standard = at(), cultivation = at('cultivation'), body = at('body');
  for (const { rank } of [cultivation, body]) assert.deepEqual({ ...rank, style: 'standard' }, standard.rank);
  assert.match(growthCards(standard, today), /高階[^]*growth-stars/);
  assert.match(growthCards(cultivation, today), /barbell[^]*逆天改命[^]*元嬰第三重．靈動"[^]*>修煉中：22／33 kg<[^]*growth-ends[^]*>靈動<[^]*>幻寂<[^]*rank-icon-4/);
  assert.match(growthCards(body, today), /淬骨鍛肌[^]*煉神第三重．凝意"[^]*>修煉中：22／33 kg</);
  assert.match(growthCards(standard, today), /EXP 22／33 kg/); for (const model of [cultivation, body]) assert.doesNotMatch(growthCards(model, today), /EXP/);
  // 三大項各自的推估 PR；11-09 之後滿 4 週，進步就不再寫「近 4 週」。
  assert.match(growthCards(standard, '2026-12-01'), /growth-gain[^]*\+5 kg<[^]*深蹲<\/span><b>145<small>kg<\/small><\/b><em>近 4 週 \+5<[^]*臥推<\/span><b>90[^]*<em><\/em>/);
  assert.doesNotMatch(growthCards(standard, '2026-12-20'), /近 4 週/);
  for (const model of [standard, cultivation, body]) assert.equal(growthCards(model, today).match(/<i class="lit">/g).length, 3);
  const state = createState('2026-11-01'), save = rankStyle => parseBackup(JSON.stringify({ ...state, profile: { ...state.profile, rankStyle } }));
  assert.equal(save('body').profile.rankStyle, 'body'); assert.equal(save('body').schemaVersion, state.schemaVersion);
  assert.throws(() => save('wuxia'));
  for (const { ranks, stages } of Object.values(RANK_STYLES)) {
    assert.equal(ranks.length, TOP_RANK);
    if (stages) assert.deepEqual(stages.map(list => new Set(list).size), Array(TOP_RANK).fill(5));
  }
});

test('段位表只列已達到的與下一段，更高的收成一行隱藏段位', () => {
  const thresholds = rankThresholds('male', 75), at = rank => ranksDialog({ rank: { rank, star: 1, style: 'standard', thresholds, sex: 'male', bodyweight: 75 } });
  for (const rank of [1, 4, 6, 7, 8]) {
    assert.equal(at(rank).match(/<li /g).length, Math.min(8, rank + 1));
    assert.equal(/隱藏程度[^]*晉級後逐一解鎖/.test(at(rank)), rank < 7, String(rank));
  }
});

test('經驗條兩端是小境界：第五重右端寫下一個境界，全部練滿寫學無止境；境界可展開五個小境界', () => {
  const thresholds = rankThresholds('male', 75), at = (rank, star, left = 5) => ({ visible: true, view: 'total', value: 1, count: 2, trained: [], curve: [{ date: today, value: 1 }], lifts: { records: [] }, rank: { rank, star, part: 1, left, style: 'cultivation', thresholds, sex: 'male', bodyweight: 75, from: thresholds[rank - 1], to: thresholds[rank] } });
  const ends = (...args) => growthCards(at(...args), today).match(/growth-ends">(.*?)<\/span>(?:<svg[^]*?<\/svg>)?<\/div>/)[1].replace(/<[^>]*>/g, '|');
  assert.match(ends(4, 5), /^\|純陽\|+化神$/);
  assert.match(ends(8, 4), /不朽\|+永恆$/);
  assert.match(ends(8, 5, null), /永恆\|+學無止境$/);
  assert.match(growthCards(at(8, 5, null), today), />圓滿大成</);
  const full = at(8, 5, null); assert.match(growthCards({ ...full, rank: { ...full.rank, style: 'standard' } }, today), /EXP MAX/);
  const table = ranksDialog(at(4, 2));
  assert.equal(table.match(/<details>/g).length, 5);
  assert.match(table, /第一重．凝煞[^]*338 kg[^]*✓[^]*class="now"[^]*第二重．煉罡[^]*371 kg/);
  const notes = (...args) => [...ranksDialog(at(...args)).matchAll(/<small[^>]*>(.*?)<\/small>/g)].map(match => match[1].replace(/<[^>]*>/g, ''));
  assert.deepEqual(notes(4, 2), ['第二重．煉罡', '圓滿大成', '圓滿大成', '圓滿大成']);
  assert.equal(notes(8, 5)[0].startsWith('第五重'), true);
  assert.deepEqual(notes(8, 5, null), Array(8).fill('圓滿大成'));
  assert.equal(ranksDialog({ ...at(4, 2), rank: { ...at(4, 2).rank, style: 'standard' } }).includes('<details>'), false);
});

test('300 新手的經驗是三關推進的公斤數，磅照比例換算；繼續器械時三格是用過的重量', () => {
  const days = [['2026-11-02', { 機械坐姿推胸: [20, 8], 高腳杯深蹲: [65, 8, 'lb'] }], ['2026-11-09', { 機械坐姿推胸: [30, 8] }], ['2026-11-10', { 腿推: [80, 8] }]];
  const model = strengthModel(liftState(days));
  assert.deepEqual([model.points, model.pointsBefore], [60, 50], '沒練到三關的那天不影響上次增加多少');
  assert.match(growthCards(model, today), /新手<[^]*EXP 16／22 kg[^]*\+10 kg<[^]*還差 10 kg[^]*✓ 達標[^]*還差 50 kg/);
  const own = strengthModel(lifter(days, { growthMode: 'machine' }));
  assert.deepEqual(own.machines.map(({ unit, loads }) => [unit, Math.max(0, ...loads.map(entry => entry.load))]), [['kg', 30], ['kg', 0], ['lb', 65]]);
  assert.match(growthCards(own, today), /器械 Lv\.\d[^]*滑輪下拉<\/span><b>—</);
});
