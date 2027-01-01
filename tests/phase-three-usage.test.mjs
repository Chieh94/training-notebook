import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlanItem, createState, currentProgram, exportWeekly, personalRecords, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
import { evaluateProgression, makeProgressionSnapshot, progressionDefaults } from '../src/progression.mjs';
import { createRestTimer } from '../src/rest.mjs';

function trained({ role = 'accessory', kind = 'machine', target = [10, 10, 10], load = 10, actual, done, rpes = [8, 8, 8], unilateral = false, overrides = {} }) {
  const exercise = { id: 'lift', name: '測試', unilateral, mode: 'reps', weightBasis: kind };
  const progression = makeProgressionSnapshot(progressionDefaults(), { role, overrides }, exercise, { barWeight: 20, plates: [{ weight: 1.25, pairs: 4 }, { weight: 20, pairs: 4 }] });
  const loads = Array.isArray(load) ? load : target.map(() => load);
  const sets = target.map((value, i) => ({ id: 's' + i, value, weight: loads[i], rpe: null, warmup: false }));
  const pick = (value, side) => Array.isArray(value) ? value[side] : value;
  const rows = sets.flatMap((set, i) => (unilateral ? ['left', 'right'] : [null]).map((side, j) => ({
    itemId: 'slot', setId: set.id, exercise, target: { ...set }, actual: { value: pick(done[i], j), weight: pick(actual[i], j), rpe: rpes[i] },
    side, confirmed: true, added: false, warmup: false, plannedWarmup: false,
  })));
  return { id: 'one', date: '2026-12-22', day: 1, ended: true, counted: true, plannedItems: [{ id: 'slot', exercise, sets, progression, progressionSince: 'p' }], rows };
}
// 依序每週練一次，回傳最後一場的判定。
function attemptAll(list) {
  const sessions = list.map((options, i) => ({ ...trained(options), id: 'week' + i, date: `2026-12-${String(1 + i * 7).padStart(2, '0')}` }));
  return evaluateProgression(sessions, sessions.at(-1), 'slot');
}
const attempt = options => attemptAll([options]);
// 最後一個選項是實做重量本身。
const plan = result => [result.action, result.choices.at(-1)?.sets.map(set => [set.weight, set.value])];

test('P352／P353 課表 10 kg×10，實做 15 kg×15 且 RPE 不超過 8：更新成 15 kg，次數用實際的、最多到上限', () => {
  assert.deepEqual(plan(attempt({ actual: [15, 15, 15], done: [15, 15, 15] })), ['matchActual', [[15, 12], [15, 12], [15, 12]]]);
  assert.deepEqual(plan(attempt({ actual: [15, 15, 15], done: [11, 10, 10] })), ['matchActual', [[15, 11], [15, 10], [15, 10]]]);
  assert.deepEqual(plan(attempt({ actual: [10, 15, 15], done: [12, 15, 11] })), ['matchActual', [[15, 11], [15, 12], [15, 11]]], '沒用新重量做的組取較少的次數');
  assert.deepEqual(plan(attempt({ actual: [10, 15, 15], done: [10, 12, 12] }))[0], 'matchActual');
});

test('P352 只有 1 組較重、RPE 沒填、有組低於次數下限或比課表輕，都不提示更新', () => {
  assert.deepEqual(plan(attempt({ actual: [10, 10, 15], done: [10, 10, 10] })), ['reps', [[10, 11], [10, 11], [10, 11]]], 'P515 照課表重量加次數');
  assert.equal(attempt({ actual: [10, 12.5, 15], done: [10, 10, 15] }).action, 'reps', '兩組較重但重量不同');
  assert.equal(attempt({ actual: [10, 15, 15], done: [10, 15, 15], rpes: [7, null, 8] }).action, 'insufficient');
  assert.notEqual(attempt({ actual: [10, 15, 15], done: [10, 15, 7] }).action, 'matchActual');
  assert.notEqual(attempt({ actual: [7.5, 15, 15], done: [15, 15, 15] }).action, 'matchActual', '有組比課表輕');
});

test('P513 輔助動作 2 組以上用更重的重量：RPE 太高改成各組 8 下，還是太高就退回原重量各組 12 下', () => {
  // 使用者 2027-01-01 的繩索下壓：15×10@6、17.5×10@8、17.5×8@10。
  const today = { load: 15, actual: [15, 17.5, 17.5], done: [10, 10, 8], rpes: [6, 8, 10] };
  const pushdown = extra => attempt({ ...today, ...extra }), all = (...set) => [set, set, set];
  assert.deepEqual([plan(pushdown({})), pushdown({}).choices.length], [['matchActual', all(17.5, 8)], 1]);
  assert.deepEqual(plan(pushdown({ actual: [17.5, 17.5, 17.5], done: [12, 12, 10] })), ['matchActual', all(17.5, 8)], '全部都用新重量也一樣');
  assert.deepEqual(pushdown({ rpes: [6, 8, 9] }).choices[0].sets.map(set => set.value), [9, 9, 9], 'RPE 9 以內加次數，以做得到為準');
  assert.notEqual(pushdown({ done: [10, 10, 7] }).action, 'matchActual', '低於區間下限');
  assert.notEqual(pushdown({ actual: [15, 15, 17.5] }).action, 'matchActual', '只有 1 組較重');
  assert.notEqual(pushdown({ actual: [12.5, 17.5, 17.5] }).action, 'matchActual', '有組比課表輕');
  assert.notEqual(pushdown({ rpes: [6, null, 10] }).action, 'matchActual', 'RPE 沒填');
  assert.notEqual(pushdown({ role: 'main', kind: 'barbell', load: 60, actual: [60, 80, 80] }).action, 'matchActual', '主項照舊');
  assert.deepEqual(plan(pushdown({ kind: 'assisted', load: 40, actual: [40, 30, 30] })), ['matchActual', all(30, 8)]);

  const next = { load: 17.5, target: [8, 8, 8], actual: [17.5, 17.5, 17.5], done: [8, 8, 8] };
  const after = (...weeks) => attemptAll([today, ...weeks.map(week => ({ ...next, ...week }))]);
  assert.deepEqual(plan(after({ rpes: [8, 9, 10] })), ['deload', all(15, 12)]);
  assert.deepEqual(plan(after({ rpes: [8, 9, 10], done: [8, 8, 6] })), ['deload', all(15, 12)], '沒做滿也退回');
  assert.deepEqual(plan(after({ rpes: [8, 8, 10] }, { rpes: [8, 8, 10] })), ['deload', all(15, 12)], '略過後再練還是太高');
  assert.deepEqual(plan(after({ rpes: [8, 8, 9] })), ['reps', all(17.5, 9)], 'RPE 降下來就繼續加次數');
  assert.equal(after({ rpes: [8, 8, 9] }, { rpes: [8, 8, 10] }).action, 'hold', '中間適應過就不算連續');
});

test('P513 各組推算都做得到最好一組再加一下時，統一次數', () => {
  // 同一天的繩索錘式彎舉：17.5×8@6.5、×10@7.5、×10@8，課表寫 15 或 17.5 kg 都一樣。
  const curl = load => attempt({ load, target: [8, 8, 8], actual: [17.5, 17.5, 17.5], done: [8, 10, 10], rpes: [6.5, 7.5, 8] }).choices[0].sets.map(set => [set.weight, set.value]);
  for (const load of [15, 17.5]) assert.deepEqual(curl(load), [[17.5, 11], [17.5, 11], [17.5, 11]]);
});

test('輔助動作課表各組重量不同、沒填重量或級距未設定，也照同一套規則建議', () => {
  const mixed = extra => attempt({ load: [15, 17.5, 17.5], target: [8, 8, 8], actual: [15, 17.5, 17.5], done: [8, 10, 10], rpes: [6.5, 7.5, 8], ...extra });
  assert.deepEqual(plan(mixed({})), ['reps', [[15, 11], [17.5, 11], [17.5, 11]]]);
  assert.deepEqual([mixed({ done: [12, 12, 12] }).action, mixed({ done: [12, 12, 12] }).choices[0].sets.map(set => [set.weight, set.value])], ['increase', [[17.5, 8], [20, 8], [20, 8]]]);
  assert.equal(mixed({ rpes: [7, 8, 10] }).action, 'hold');
  assert.deepEqual(plan(mixed({ actual: [17.5, 17.5, 17.5], rpes: [7, 8, 10] })), ['matchActual', [[17.5, 8], [17.5, 8], [17.5, 8]]]);
  assert.deepEqual(mixed({ kind: 'assisted', load: [30, 27.5, 27.5], actual: [30, 27.5, 27.5], done: [12, 12, 12] }).choices[0].sets.map(set => set.weight), [27.5, 25, 25]);

  const blank = { load: [null, null, null], actual: [15, 17.5, 17.5], done: [10, 10, 8], rpes: [6, 8, 10] };
  assert.deepEqual(plan(attempt(blank)), ['matchActual', [[17.5, 8], [17.5, 8], [17.5, 8]]]);
  const next = { load: 17.5, target: [8, 8, 8], actual: [17.5, 17.5, 17.5], done: [8, 8, 8], rpes: [8, 9, 10] };
  assert.deepEqual(plan(attemptAll([blank, next])), ['deload', [[15, 12], [15, 12], [15, 12]]]);
  const light = attempt({ ...blank, target: [8, 8, 8], done: [8, 10, 10], rpes: [6.5, 7.5, 8] });
  assert.deepEqual([light.choices[0].sets.map(set => [set.weight, set.value]), light.reason],
    [[[17.5, 11], [17.5, 11], [17.5, 11]], '有 2 組以 17.5 kg 達標，可先將課表更新至本次實績。']);
  assert.equal(attempt({ ...blank, actual: [15, 15, 17.5] }).action, 'insufficient', 'RPE 太高時不知道是哪個重量太重');
});

test('所有按次數記錄的動作當輔助動作時，較重 RPE 10、較重 RPE 8、同重 RPE 8 的建議都一樣', () => {
  const base = createState('2026-12-01'), heavy = { machine: [15, 17.5], barbell: [40, 42.5], dumbbell: [20, 25], assisted: [30, 27.5], weighted: [10, 12.5] };
  for (const move of base.exercises.filter(entry => entry.mode === 'reps')) {
    const card = createPlanItem(move, 'card', base), [light, more] = heavy[move.weightBasis] ?? [];
    card.progression = { role: 'accessory' };
    const advise = (target, loads, reps, rpes) => {
      const days = structuredClone(currentProgram(base).days);
      days[0].items = [{ ...card, sets: target.map((value, i) => ({ id: 's' + i, value, weight: light ?? null, rpe: null, warmup: false })) }];
      let state = reviseProgram(base, days, '2026-12-01');
      const session = startSession(state, 1, '2026-12-02', 'one');
      session.rows = session.rows.map(row => { const i = Number(row.setId.slice(1)); return updateRow(row, { value: reps[i], rpe: rpes[i], ...(light ? { weight: loads[i] } : {}) }, true); });
      state = saveSession(state, { ...session, ended: true });
      return evaluateProgression(state.sessions, state.sessions[0], 'card', undefined, undefined, undefined, state).choices[0]?.sets.map(set => `${set.weight}×${set.value}`).join(' ');
    };
    const all = (weight, value) => Array(3).fill(`${weight ?? null}×${value}`).join(' ');
    assert.equal(advise([8, 8, 8], [light, light, light], [8, 10, 10], [6.5, 7.5, 8]), all(light, 11), move.name);
    if (!light) continue;
    assert.equal(advise([8, 8, 8], [more, more, more], [8, 10, 10], [6.5, 7.5, 8]), all(more, 11), move.name);
    assert.equal(advise([10, 10, 10], [light, more, more], [10, 10, 8], [6, 8, 10]), all(more, 8), move.name);
  }
});

test('P352 主項保留課表次數；單側兩邊都要做到；輔助機往較少輔助採認', () => {
  assert.deepEqual(plan(attempt({ role: 'main', kind: 'barbell', load: 60, target: [5, 5, 5], actual: [60, 80, 80], done: [5, 8, 8] })),
    ['matchActual', [[80, 5], [80, 5], [80, 5]]]);
  assert.equal(attempt({ unilateral: true, actual: [[15, 15], [15, 10], [10, 10]], done: [12, 12, 12] }).action, 'increase');
  assert.deepEqual(plan(attempt({ unilateral: true, actual: [[15, 15], [15, 15], [10, 10]], done: [[12, 11], [12, 12], 12] })),
    ['matchActual', [[15, 11], [15, 12], [15, 11]]], '次數看較弱的一側');
  assert.deepEqual(plan(attempt({ kind: 'assisted', load: 40, actual: [40, 30, 30], done: [10, 10, 10] })),
    ['matchActual', [[30, 10], [30, 10], [30, 10]]]);
});

test('P393 課表各組重量不同，至少 2 組比該組課表重且達標：逐組更新成實做重量', () => {
  const lift = extra => attempt({ role: 'main', kind: 'barbell', load: [125, 115, 115], target: [3, 3, 3], done: [3, 3, 3], rpes: [7, 7.5, 7.5], ...extra });
  assert.deepEqual(plan(lift({ actual: [135, 135, 135] })), ['matchActual', [[135, 3], [135, 3], [135, 3]]]);
  assert.deepEqual(plan(lift({ actual: [135, 125, 125] })), ['matchActual', [[135, 3], [125, 3], [125, 3]]]);
  assert.equal(lift({ actual: [135, 125, 125] }).choices.at(-1).loadText, '135／125／125');
  assert.deepEqual(plan(attempt({ kind: 'assisted', load: [40, 45, 45], actual: [35, 40, 40], done: [10, 11, 20] })),
    ['matchActual', [[35, 10], [40, 11], [40, 12]]]);
  assert.equal(lift({ actual: [135, 115, 115] }).action, 'insufficient', '只有 1 組較重');
  assert.equal(lift({ actual: [125, 115, 115] }).action, 'insufficient', '照課表完成');
  assert.equal(lift({ actual: [135, 135, 135], rpes: [7, 9, 8] }).action, 'insufficient', 'RPE 超過 8.5');
  assert.equal(lift({ actual: [135, 135, 135], rpes: [7, null, 8] }).action, 'insufficient', '漏填 RPE');
  assert.equal(lift({ actual: [120, 135, 135] }).action, 'incomplete', '有組比課表輕');
  assert.equal(lift({ actual: [135, 135, 135], done: [3, 3, 2] }).action, 'incomplete', '次數沒做到');
});

test('P396 做到更重的重量且最高 RPE 在 8.5 以內：從實做重量再加一階，實做重量留作選項', () => {
  const lift = extra => attempt({ role: 'main', kind: 'machine', load: [125, 115, 115], target: [3, 3, 3], actual: [135, 135, 135], done: [3, 3, 3], rpes: [7, 7.5, 7.5], ...extra });
  const options = result => result.choices.map(choice => choice.sets.map(set => set.weight));
  const all = weight => [weight, weight, weight];
  for (const rpes of [[7, 7.5, 7.5], [7, 8, 8.5]]) {
    assert.deepEqual(options(lift({ rpes })), [all(137.5), all(135)]);
    assert.deepEqual(options(lift({ rpes, load: [125, 125, 125] })), [all(137.5), all(135)], '課表各組同重量也一樣');
  }
  assert.deepEqual(options(lift({ load: [125, 125, 125], rpes: [8, 9, 9] })), [all(135)], 'RPE 9 只更新到實做重量');
  assert.deepEqual(options(lift({ actual: [135, 125, 125] })), [[137.5, 127.5, 127.5], [135, 125, 125]]);
  assert.deepEqual(options(attempt({ actual: [15, 15, 15], done: [11, 10, 10] })), [all(15), all(15)], '輔助動作還沒到次數上限，只加次數不加重');
  const top = attempt({ actual: [15, 15, 15], done: [15, 15, 15] });
  assert.deepEqual([options(top), top.choices[0].sets.map(set => set.value)], [[all(17.5), all(15)], [8, 8, 8]]);
  assert.deepEqual(options(attempt({ actual: [15, 15, 15], done: [15, 15, 15], overrides: { maxIncreasePct: 10 } })), [all(15)], '超過本卡明訂的增幅上限');
});

test('U4 主項課表各組重量不同時，說明不自動建議的原因', () => {
  const result = attempt({ role: 'main', kind: 'barbell', load: [60, 50, 50], actual: [60, 50, 50], done: [10, 10, 10] });
  assert.deepEqual([result.action, result.reason], ['insufficient', '各組重量不同，不自動建議升降重。']);
});

const date = '2026-12-01';
test('U18 第一天遞增 60→80→100 不標 PR，隔次超過才標；U23 週報沒有連續句號', () => {
  const base = createState(date);
  const days = structuredClone(currentProgram(base).days);
  const card = createPlanItem(base.exercises.find(move => move.name === '槓鈴臥推'), 'card', base);
  card.sets = [60, 80, 100].map((weight, i) => ({ id: 's' + i, value: 5, weight, rpe: null, warmup: false }));
  days[0].items = [card];
  let state = reviseProgram(base, days, date);
  const first = startSession(state, 1, date, 'one');
  first.rows = first.rows.map(row => updateRow(row, { rpe: 8 }, true));
  first.ended = first.counted = true;
  assert.equal(personalRecords([first]).get('one').size, 0);
  const second = { ...structuredClone(first), id: 'two', date: '2026-12-03' };
  second.rows[2] = updateRow(second.rows[2], { weight: 102.5 });
  assert.deepEqual([...personalRecords([first, second]).get('two')], [second.rows[2].id]);
  state = saveSession(state, first);
  const text = exportWeekly(state, date, date);
  assert.match(text, /規則結果：/);
  assert.doesNotMatch(text, /。。/);
});

test('U14 關掉 App 再開接續倒數；過期、按過略過就不顯示，其他分頁的倒數不受影響', () => {
  const store = () => { const map = new Map(); return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key) }; };
  let now = 1_000_000;
  const shared = store();
  const open = () => createRestTimer({ storage: store(), sourceStorage: shared, recoverStorage: shared, now: () => now });
  const position = { kind: 'set', rowId: 'row', nextRowId: 'next' };
  open().start(180, now, 'session', position);
  now += 60_000;
  const again = open();
  assert.equal(again.read(), null, '沒有明確接續前不顯示');
  assert.equal(again.recover(), true);
  assert.deepEqual([again.read().remaining, again.sessionId, again.nextRowId], [120, 'session', 'next']);
  now += 121_000;
  assert.equal(open().recover(), true, 'P448 剛到時、還沒看過的會提醒一次');
  now += 600_000;
  assert.equal(open().recover(), false, '過期不顯示');

  const first = open(); first.start(90, now, 'session', position);
  const second = open(); second.start(60, now, 'session', position);
  first.skip();
  assert.equal(open().recover(), true, '另一頁較新的倒數還在');
  second.skip();
  assert.equal(open().recover(), false);
});
