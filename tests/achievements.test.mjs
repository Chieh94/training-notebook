// 成就（討論紀錄_278）：各級日期、連續暫停與歸零、變體、女性係數、一次性成就、獎盃、封存與合併。
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENT_VOLUME_VERSION, addDays, createState, currentProgram, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
import { ACTIONS, FAMILIES, ONCE, TOTAL, TROPHIES, achievementModel, achievementOrder, actionsInState, completion, earnedBy, nearest, sessionGains } from '../src/achievements.mjs';
import { achievementStrings } from '../src/i18n-achievements.mjs';
import { medal } from '../src/achievement-icons.mjs';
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

test('十八種五級成就、二十七個做一次就完成的、兩座獎盃共四十七個，名稱與條件都有英日文', () => {
  assert.equal(TOTAL, 47);
  assert.deepEqual(FAMILIES.map(({ tiers }) => tiers.length), Array(18).fill(5));
  assert.deepEqual(['training', 'app'].map(group => ONCE.filter(entry => entry.group === group).length), [7, 20]);
  assert.deepEqual(TROPHIES.map(({ name }) => name), ['煉體大成', '全知者']);
  const names = [...FAMILIES, ...ONCE, ...TROPHIES].map(({ name }) => name);
  assert.equal(new Set(names).size, TOTAL);
  for (const gone of ['早起的鳥兒有鐵吃', '月下獨舉', '好久不見，槓鈴', '不服地心引力', '詭祕之主']) assert.ok(!names.includes(gone), gone);
  for (const name of ['嚴守紀律', '一步一腳印', '突破自我', '按表操課', '動作之王', '吉力急推之力', 'The last man standing', '地心引力抓不住我', '頂天立地', '遇見羅馬尼亞', '帶你上月球', '有夠能撐', '太划了吧', '來去保加利亞', '均衡之道', '專精訓練', '日積月累']) assert.ok(names.includes(name), name);
  assert.equal(ONCE.find(({ id }) => id === 'valentine').rule, '2 月 14 日完成訓練');
  assert.ok(ACTIONS.every(id => ONCE.some(entry => entry.id === id && entry.group === 'app')));
  for (const { name, rule } of [...ONCE, ...TROPHIES]) assert.ok(achievementStrings[name] && achievementStrings[rule], name);
  for (const { name, goal, rule, lift } of FAMILIES) for (const key of [name, goal, rule, lift].filter(Boolean)) assert.ok(dictionaries.en[key] && dictionaries.ja[key], key);
  for (const { id } of [...FAMILIES, ...ONCE]) assert.match(medal(id, 1), /<svg[\s\S]*(path|circle|rect)/, id);
});

test('訓練次數的徽章寫達成那天的日期；沒有紀錄時是 0 個；一種不管拿到幾級都算一個，下一枚從訓練次數開始', () => {
  const empty = model(createState(START));
  assert.deepEqual([empty.count, empty.once.filter(({ date }) => date).length, empty.needsWeight], [0, 0, true]);
  const many = model(body(liftState(days([0, 2, 4], { 硬舉: [180, 1] })), 75));
  assert.ok(many.rows.some(({ level }) => level > 1));
  assert.equal(many.count, many.rows.filter(({ level }) => level).length + many.once.filter(({ date }) => date).length);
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
  assert.deepEqual([now.earned.get('graduate'), now.earned.has('gravity')], [addDays(START, 2), false]);
  // 體重 75：加重 5 kg 不到 10%，7.5 kg 剛好 10%。
  const weighted = load => row(model(body(pulled([[START, { 引體向上: [load, 5] }]]), 75)), 'loaded');
  assert.deepEqual([weighted(5).level, weighted(7.5).level, weighted(37.5).level, weighted(5).left], [0, 1, 5, 3]);
  assert.equal(row(model(pulled([[START, { 引體向上: [10, 5] }]])), 'loaded').level, 0, '沒有體重就不算');
  // 從徒手練到加重也算畢業；先加重再徒手不算。
  const order = loads => model(pulled(loads.map((load, index) => [addDays(START, index * 2), { 引體向上: [load, 5] }]))).earned.get('graduate');
  assert.deepEqual([order([0, 5]), order([5, 0])], [addDays(START, 2), undefined]);
});

test('肩推、羅馬尼亞硬舉、划船下拉組數、單腿蹲組數、全身均衡、專精與訓練月數', () => {
  const all = { 槓鈴站姿肩推: [45, 1], 羅馬尼亞硬舉: [75, 1], 坐姿滑輪划船: [40, 8], 走路弓箭步: [10, 8] };
  const state = body(liftState([...days([0, 2], all), ...days([7], { 槓鈴站姿肩推: [45, 1], 坐姿滑輪划船: [40, 8] }), ...days([40], all)]), 75), now = model(state);
  const value = id => row(now, id).value;
  assert.deepEqual([row(now, 'press').level, row(now, 'rdl').level], [3, 2]);
  assert.deepEqual([value('pull'), value('single'), value('balance'), value('special'), value('months')], [12, 9, 2, 4, 2]);
  assert.deepEqual([row(now, 'balance').dates[0], row(now, 'months').dates[0]], [START, START]);
  // 腿伸展這種單關節動作不算專精。
  assert.equal(row(model(liftState(days([0, 2], { 腿伸展: [40, 8] }))), 'special').value, 0);
});

test('單側動作左右兩邊算一組', () => {
  const state = liftState(days([0], { 單手啞鈴划船: [20, 8] }));
  assert.equal(row(model(state), 'pull').value, new Set(state.sessions[0].rows.filter(entry => entry.confirmed).map(entry => entry.setId)).size);
});

test('獎盃：全部拿到才給，日期是最後一個的日期；存起來後，就算以後多了新成就也不收回', () => {
  const state = liftState(days([0])), trophy = (result, id) => result.trophies.find(entry => entry.id === id);
  const keys = ONCE.filter(({ group }) => group === 'app').map(({ id }) => id), dates = Object.fromEntries(keys.map(id => [id, START]));
  dates.backup = addDays(START, 3);
  const all = achievementModel(state, addDays(START, 9), dates);
  assert.deepEqual([trophy(all, 'explorer').date, trophy(all, 'explorer').done, trophy(all, 'body').date], [addDays(START, 3), 20, null]);
  delete dates.dark;
  assert.deepEqual([trophy(achievementModel(state, addDays(START, 9), dates), 'explorer').date], [null]);
  assert.equal(trophy(achievementModel(state, addDays(START, 9), { ...dates, explorer: addDays(START, 3) }), 'explorer').date, addDays(START, 3));
  assert.equal(trophy(all, 'body').total, 18 * 5 + 7);
});

test('排序：全部完成、拿到一部分、還沒拿到；獎盃沒拿到在最後，拿到後置頂', () => {
  const state = liftState(days([0])), order = (dates, group) => achievementOrder(achievementModel(state, addDays(START, 9), dates), group).map(({ id }) => id);
  const app = ONCE.filter(({ group }) => group === 'app').map(({ id }) => id);
  assert.deepEqual(order({ backup: START, dark: START }, 'app').slice(0, 3), ['dark', 'backup', 'guide']);
  assert.equal(order({ backup: START }, 'app').at(-1), 'explorer');
  assert.deepEqual(order(Object.fromEntries(app.map(id => [id, START])), 'app'), ['explorer', ...app]);
  const training = achievementOrder(model(state), 'training'), rank = training.slice(0, -1).map(entry => entry.tiers ? entry.next === null ? 0 : entry.level ? 1 : 2 : entry.date ? 0 : 2);
  assert.deepEqual(rank, [...rank].sort());
  assert.deepEqual([training[0].id, training.at(-1).id, training.length], ['start', 'body', 26]);
});

test('一次性成就：2 月 14 日、元旦、RPE 與 80% 門檻；取消的早起、夜練、久違不再給', () => {
  const base = liftState(days([0]));
  const has = (state, id) => achievementModel(state, '2027-03-01').earned.get(id);
  assert.equal(has(train(base, '2027-02-14'), 'valentine'), '2027-02-14');
  assert.equal(has(train(base, '2027-02-13'), 'valentine'), undefined);
  assert.equal(has(train(base, '2027-01-01'), 'newyear'), '2027-01-01');
  // 三組只做兩組是 67%，不算完成。
  const partial = train(base, '2027-02-14', { rows: (_, index) => index === 2 ? null : {} });
  assert.equal(has(partial, 'valentine'), undefined);
  assert.equal(completion(partial.sessions.at(-1)).done, 2);
  const gone = achievementModel(train(train(base, '2026-07-03', {}, '06:30'), '2026-08-03', {}, '22:10'), '2027-03-01').earned;
  assert.ok(['early', 'moon', 'comeback'].every(id => !gone.has(id)));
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
  assert.equal(archived.schemaVersion, ACHIEVEMENT_VOLUME_VERSION);
  assert.deepEqual(view(achievementModel(archived, today)), view(before));
  const early = addDays(START, 7 * 100), part = { ...state, sessions: state.sessions.filter(({ date }) => date < early) };
  const twice = archiveOldSessions({ ...archiveOldSessions(part, early), sessions: [...archiveOldSessions(part, early).sessions, ...state.sessions.filter(({ date }) => date >= early)] }, today);
  assert.deepEqual(view(achievementModel(twice, today)), view(before));
  const saved = parseBackup(exportJSON(archived, { compact: true }));
  assert.deepEqual(saved.archive.achievements, archived.archive.achievements);
  assert.throws(() => validateState({ ...structuredClone(archived), schemaVersion: 31 }));
  // 上一版封存的資料：沒有累積數，也可能有已取消的成就。
  const old = structuredClone(archived);
  delete old.archive.achievements.volume; old.archive.achievements.dates.early = START; old.schemaVersion = 31;
  assert.equal(validateState(old).archive.achievements.dates.early, START);
  assert.ok(achievementModel(old, today).count > 0);
});

test('個人資料裡的操作類成就：格式不變、只收認得的代號，合併時兩邊都留且取較早日期', () => {
  const base = liftState(days([0])), withDates = achievements => ({ ...base, profile: { ...base.profile, achievements } });
  const saved = parseBackup(exportJSON(withDates({ dark: START })));
  assert.deepEqual([saved.profile.achievements, saved.schemaVersion < 31], [{ dark: START }, true]);
  assert.throws(() => validateState(structuredClone(withDates({ 'count-5': START }))));
  assert.throws(() => validateState(structuredClone(withDates({ guide: START }))), '新代號要格式 32');
  assert.ok(validateState(structuredClone({ ...withDates({ guide: START, explorer: START }), schemaVersion: ACHIEVEMENT_VOLUME_VERSION })));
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

test('做到最後一項 探索成就時，同時提示獎盃並記下來', () => {
  const data = new Map(), storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }, shown = [];
  const claims = createClaims({ owner: () => null, storage, show: html => shown.push(html), trophies: () => ['explorer'] });
  claims.claim('dark', {});
  assert.deepEqual(shown.map(html => html.match(/<strong>(.*)<\/strong>/)[1]), ['關燈練功', '全知者']);
  assert.deepEqual(Object.keys(claims.pending({})).sort(), ['dark', 'explorer']);
});
