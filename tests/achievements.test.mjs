// 成就（討論紀錄_278）：各級日期、連續暫停與歸零、變體、女性係數、隱藏成就、封存與合併。
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENTS_VERSION, addDays, createState, currentProgram, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
import { ACTIONS, FAMILIES, HIDDEN, TOTAL, achievementModel, actionsInState, completion, earnedBy, nearest, sessionGains } from '../src/achievements.mjs';
import { achievementStrings } from '../src/i18n-achievements.mjs';
import { createClaims } from '../src/achievements-ui.mjs';
import { dictionaries } from '../src/i18n.mjs';
import { mergeStates } from '../src/merge.mjs';
import { addTemplatePlan, createStartState, startWithTemplate } from '../src/plan-templates.mjs';
import { archiveOldSessions } from '../src/retention.mjs';
import { exportJSON, parseBackup, validateState } from '../src/storage.mjs';
import { liftState } from './strength-fixtures.mjs';

const START = '2026-06-01'; // 星期一
const days = (offsets, moves = { 槓鈴臥推: [60, 8] }) => offsets.map(offset => [addDays(START, offset), moves]);
const row = (model, id) => model.rows.find(entry => entry.id === id);
const model = (state, today = addDays(START, 200)) => achievementModel(state, today);
const body = (state, value, sex = 'male') => ({ ...state, profile: { ...state.profile, sex }, bodyweights: [{ id: 'w', date: START, value, createdAt: `${START}T00:00:00.000Z` }] });
const ids = list => list.map(entry => entry.id).sort();
// 引體向上預設是輔助；負數是輔助、0 是徒手、正數是外加負重。
const basis = ([, { 引體向上: [load] }]) => load < 0 ? 'assisted' : load ? 'weighted' : 'bodyweight';
function pulled(days) {
  const state = liftState(days.map(([date, moves]) => [date, { ...moves, 引體向上: [Math.abs(moves.引體向上[0]), moves.引體向上[1]] }]));
  const sessions = state.sessions.map((session, index) => ({ ...session, plannedItems: session.plannedItems.map(item => item.exercise.name === '引體向上' ? { ...item, exercise: { ...item.exercise, weightBasis: basis(days[index]) } } : item), rows: session.rows.map(entry => {
    if (entry.exercise.name !== '引體向上') return entry;
    const [load] = days[index][1].引體向上, weightBasis = basis(days[index]);
    return updateRow({ ...entry, exercise: { ...entry.exercise, weightBasis } }, { ...entry.actual, weight: load ? Math.abs(load) : null }, true);
  }) }));
  return { ...state, sessions };
}
// 每組都有確認時刻；change 可改每場內容。
function train(state, date, change = {}, time = '12:00') {
  const session = startSession(state, change.day ?? 1, date, `t-${date}-${time}`);
  session.rows = session.rows.map((entry, index) => change.rows?.(entry, index) === null ? entry
    : updateRow(entry, { value: entry.target.value ?? 8, weight: 50, ...change.rows?.(entry, index) }, true, new Date(`${date}T${time}:00`).toISOString()));
  return saveSession(state, { ...session, ...change.session, ended: true });
}

test('九種一般成就（各五級）加二十五個隱藏成就共三十四個，名稱與條件都有英日文', () => {
  assert.equal(TOTAL, 34);
  assert.deepEqual(FAMILIES.map(({ tiers }) => tiers.length), Array(9).fill(5));
  assert.equal(HIDDEN.length, 25);
  assert.ok(HIDDEN.some(({ id, name }) => id === 'valentine' && name === '肌肉才是真愛'));
  assert.ok(ACTIONS.every(id => HIDDEN.some(entry => entry.id === id)));
  for (const { name, rule } of HIDDEN) assert.ok(achievementStrings[name] && achievementStrings[rule], name);
  for (const { name, goal, rule } of FAMILIES) for (const key of [name, goal, rule]) assert.ok(dictionaries.en[key] && dictionaries.ja[key], key);
});

test('訓練次數的徽章寫達成那天的日期；沒有紀錄時是 0 個；一種不管拿到幾級都算一個，下一枚從訓練次數開始', () => {
  const empty = model(createState(START));
  assert.deepEqual([empty.count, empty.hidden.length, empty.needsWeight], [0, 0, true]);
  const many = model(body(liftState(days([0, 2, 4], { 硬舉: [180, 1] })), 75));
  assert.ok(many.rows.some(({ level }) => level > 1));
  assert.equal(many.count, many.rows.filter(({ level }) => level).length + many.hidden.length);
  const counted = row(model(liftState(days(Array.from({ length: 11 }, (_, index) => index * 2)))), 'count');
  assert.deepEqual([counted.level, counted.next, counted.value, counted.dates[0], counted.dates[1]], [1, 50, 11, addDays(START, 18), null]);
  assert.equal(nearest(model(liftState(days([0])))).next !== null, true);
});

test('P528 只漏一週是暫停，連續兩週沒達標才從頭算；本週還沒達標不算漏掉', () => {
  const streak = (weeks, today) => row(model(liftState(days(weeks.map(week => week * 7))), addDays(START, today)), 'streak');
  assert.equal(streak([0, 1, 3, 4], 30).value, 4, '漏第 3 週');
  assert.equal(streak([0, 1, 3, 4], 30).dates[0], addDays(START, 28));
  assert.equal(streak([0, 1, 4, 5], 37).value, 2, '連漏兩週');
  assert.equal(streak([0, 1], 15).value, 2, '本週還沒練');
  assert.equal(streak([0, 1], 21).value, 2, '只漏一週');
  assert.equal(streak([0, 1], 28).value, 0, '已漏兩週');
  // 拿到的徽章不因中斷而收回。
  assert.deepEqual([streak([0, 1, 2, 3], 70).value, streak([0, 1, 2, 3], 70).level], [0, 1]);
});

test('每週目標是那一週課表的天數', () => {
  let state = liftState(days([0]));
  const [day] = currentProgram(state).days;
  state = reviseProgram(state, [day, { day: 2, items: day.items.map(item => ({ ...item, id: 'second', sets: item.sets.map(set => ({ ...set, id: `b-${set.id}` })) })) }], addDays(START, 7));
  state = train(state, addDays(START, 7));
  const weeks = model(state, addDays(START, 8)).weeks;
  assert.deepEqual(weeks.map(({ met, sessions, target }) => [met, sessions, target]), [[true, 1, 1], [false, 1, 2]]);
});

test('P531 一樣難或更難的變體算三大項，六角槓與高腳杯不算；女性倍數乘 0.7；沒有體重就不算', () => {
  for (const name of ['低背槓深蹲', '高背槓深蹲', '前蹲舉', '澤奇深蹲']) assert.equal(row(model(body(liftState(days([0], { [name]: [75, 1] })), 75)), 'squat').level, 1, name);
  assert.equal(row(model(body(liftState(days([0], { 窄握臥推: [75, 1] })), 75)), 'bench').level, 3);
  assert.equal(row(model(body(liftState(days([0], { 相撲硬舉: [150, 1] })), 75)), 'deadlift').level, 4);
  const other = model(body(liftState(days([0], { 六角槓硬舉: [150, 1], 高腳杯深蹲: [80, 1] })), 75));
  assert.deepEqual([row(other, 'deadlift').level, row(other, 'squat').level], [0, 0]);
  const light = liftState(days([0], { 低背槓深蹲: [70, 1] }));
  assert.equal(row(model(body(light, 100)), 'squat').level, 0);
  const woman = row(model(body(light, 100, 'female')), 'squat');
  assert.deepEqual([woman.level, woman.left, woman.scale], [1, 18, .7]);
  const unknown = model(light);
  assert.deepEqual([row(unknown, 'squat').value, unknown.needsWeight], [0, true]);
});

test('破紀錄與整份做完各算一次訓練；刪掉訓練後徽章跟著收回', () => {
  const state = liftState([[START, { 槓鈴臥推: [60, 8] }], [addDays(START, 2), { 槓鈴臥推: [65, 8] }]]);
  const now = model(state);
  assert.deepEqual([row(now, 'pr').value, row(now, 'pr').dates[0], row(now, 'full').value], [1, addDays(START, 2), 2]);
  assert.equal(row(model({ ...state, sessions: state.sessions.slice(0, 1) }), 'pr').level, 0);
});

test('引體向上單組次數、負重與從輔助畢業', () => {
  const state = pulled(days([0, 2], { 引體向上: [-10, 8] }));
  assert.deepEqual([row(model(state), 'pullup').level, model(state).earned.has('graduate')], [0, false]);
  const next = pulled([[START, { 引體向上: [-10, 8] }], [addDays(START, 2), { 引體向上: [0, 11] }], [addDays(START, 4), { 引體向上: [5, 6] }]]);
  const now = model(next);
  assert.deepEqual(row(now, 'pullup').dates, [addDays(START, 2), addDays(START, 2), addDays(START, 2), null, null]);
  assert.deepEqual([now.earned.get('graduate'), now.earned.get('gravity')], [addDays(START, 2), addDays(START, 4)]);
});

test('隱藏成就：西洋情人節、元旦、早起、夜練、久違、RPE 與 80% 門檻', () => {
  const base = liftState(days([0]));
  const has = (state, id) => achievementModel(state, '2027-03-01').earned.get(id);
  assert.equal(has(train(base, '2027-02-14'), 'valentine'), '2027-02-14');
  assert.equal(has(train(base, '2027-02-13'), 'valentine'), undefined);
  assert.equal(has(train(base, '2027-01-01'), 'newyear'), '2027-01-01');
  // 三組只做兩組是 67%，不算完成。
  const partial = train(base, '2027-02-14', { rows: (_, index) => index === 2 ? null : {} });
  assert.equal(has(partial, 'valentine'), undefined);
  assert.equal(completion(partial.sessions.at(-1)).done, 2);
  assert.equal(has(train(base, '2026-06-03', {}, '06:30'), 'early'), '2026-06-03');
  assert.equal(has(train(base, '2026-06-03', {}, '07:10'), 'early'), undefined);
  assert.equal(has(train(base, '2026-06-03', {}, '22:10'), 'moon'), '2026-06-03');
  assert.equal(has(train(base, addDays(START, 13)), 'comeback'), undefined);
  assert.equal(has(train(base, addDays(START, 14)), 'comeback'), addDays(START, 14));
  assert.equal(has(base, 'honest'), undefined);
  assert.equal(has(train(base, '2026-06-03', { rows: () => ({ rpe: 8 }) }), 'honest'), '2026-06-03');
});

test('操作類成就：自動加重與一開始選課表不算改課表；三份課表、目標與段位版本看得出來', () => {
  const start = createStartState(START), chosen = startWithTemplate(start, 'advanced', START);
  assert.deepEqual([actionsInState(start), actionsInState(chosen)], [[], []]);
  const heavier = structuredClone(currentProgram(chosen).days);
  heavier[0].items[0].sets[0].weight = 99;
  const loaded = reviseProgram(chosen, heavier, addDays(START, 1));
  assert.deepEqual(actionsInState(loaded), []);
  const edited = structuredClone(heavier);
  edited[0].items[0].sets.pop();
  assert.deepEqual(actionsInState(reviseProgram(loaded, edited, addDays(START, 2))), ['editor']);
  assert.deepEqual(actionsInState(reviseProgram(loaded, edited, addDays(START, 2)), { editor: START }), []);
  const three = addTemplatePlan(addTemplatePlan(chosen, 'standard', START), 'standard', START);
  assert.deepEqual(actionsInState({ ...three, profile: { ...three.profile, rankStyle: 'body' } }), ['plans', 'ranks']);
});

test('一場帶來的新成就、進步動作數與破紀錄幅度', () => {
  const first = addDays(START, 2);
  const state = pulled([[START, { 槓鈴臥推: [60, 8], 引體向上: [0, 9] }], [first, { 槓鈴臥推: [62.5, 8], 引體向上: [0, 10] }]]);
  const session = state.sessions[1], prRows = session.rows.filter(entry => entry.id === session.rows[0].id || entry.id === session.rows[3].id);
  const { improved, records } = sessionGains(state, session, prRows);
  assert.equal(improved, 2);
  assert.deepEqual(records.map(({ gain }) => gain), [{ weight: 2.5, better: true, unit: 'kg' }, { reps: 1, better: true }]);
  assert.deepEqual(earnedBy(state, session, addDays(START, 3)).map(entry => [entry.id, entry.tier ?? null]), [['pr', 1], ['pullup', 3]]);
});

test('封存一年前的訓練後，徽章、日期與累積數都不變；之後再封存一次也一樣', () => {
  const offsets = Array.from({ length: 150 }, (_, index) => index * 7 - (index % 9 === 4 ? 3 : 0)).filter((_, index) => index % 17 !== 5);
  let weight = 50;
  const state = body(pulled(offsets.map(offset => [addDays(START, offset), { 槓鈴臥推: [weight += .5, 5], 引體向上: [offset < 100 ? -10 : 0, 6] }])), 75);
  const today = addDays(START, 7 * 150), before = achievementModel(state, today), view = result => [[...result.earned].sort(), result.rows.map(({ id, value, dates }) => [id, value, dates])];
  const archived = archiveOldSessions(state, today);
  assert.ok(archived.sessions.length < state.sessions.length);
  assert.equal(archived.schemaVersion, ACHIEVEMENTS_VERSION);
  assert.deepEqual(view(achievementModel(archived, today)), view(before));
  const early = addDays(START, 7 * 100), part = { ...state, sessions: state.sessions.filter(({ date }) => date < early) };
  const twice = archiveOldSessions({ ...archiveOldSessions(part, early), sessions: [...archiveOldSessions(part, early).sessions, ...state.sessions.filter(({ date }) => date >= early)] }, today);
  assert.deepEqual(view(achievementModel(twice, today)), view(before));
  const saved = parseBackup(exportJSON(archived, { compact: true }));
  assert.deepEqual(saved.archive.achievements, archived.archive.achievements);
  assert.throws(() => validateState({ ...structuredClone(archived), schemaVersion: 30 }));
});

test('個人資料裡的操作類成就：格式不變、只收認得的代號，合併時兩邊都留且取較早日期', () => {
  const base = liftState(days([0])), withDates = achievements => ({ ...base, profile: { ...base.profile, achievements } });
  const saved = parseBackup(exportJSON(withDates({ dark: START })));
  assert.deepEqual([saved.profile.achievements, saved.schemaVersion < ACHIEVEMENTS_VERSION], [{ dark: START }, true]);
  assert.throws(() => validateState(structuredClone(withDates({ 'count-5': START }))));
  assert.throws(() => validateState(structuredClone(withDates({ dark: '昨天' }))));
  const { state, conflicts } = mergeStates(base, withDates({ dark: '2026-06-09', ai: '2026-06-02' }), withDates({ dark: '2026-06-05', plates: '2026-06-03' }));
  assert.deepEqual([conflicts, state.profile.achievements], [[], { dark: '2026-06-05', ai: '2026-06-02', plates: '2026-06-03' }]);
});

test('操作類成就先記在裝置上，跟著下次存檔寫入；換帳號不帶過去，做過的不再提示', () => {
  const data = new Map(), storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  let shown = '';
  let account = null;
  const claims = createClaims({ owner: () => account, storage, show: html => { shown += html; } });
  claims.claim('plates', {});
  assert.match(shown, /槓片數學家/);
  shown = '';
  claims.claim('plates', {}); claims.claim('dark', { achievements: { dark: START } });
  assert.equal(shown, '');
  account = 'a';
  const profile = claims.withPending({ background: '' });
  assert.deepEqual(ids(Object.keys(profile.achievements).map(id => ({ id }))), ['plates']);
  claims.note(['ai'], profile);
  account = 'b';
  assert.deepEqual(claims.pending({}), {});
  account = 'a';
  claims.settle({ achievements: { ...profile.achievements, ai: START } });
  assert.deepEqual(claims.pending({}), {});
});
