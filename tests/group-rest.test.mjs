import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlanItem, createState, currentProgram, exportPlan, exportWeekly, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
import { effectiveRest, groupMembership, linkNext, removeGroupMember, restAfterRow } from '../src/training-groups.mjs';
import { parsePlanReply, planReplyChanges } from '../src/plan-import.mjs';
import { planDifferences } from '../src/plan-versions.mjs';
import { editSessionGroup, writebackChanges, writebackDays, writebackOptions } from '../src/session-card-settings.mjs';
import { setTimes } from '../src/set-times.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';

const DATE = '2026-12-08', START = Date.parse(DATE + 'T08:00:00Z');
const PUSHDOWN = '繩索下壓', FACE_PULL = '臉拉', CARRY = '單手屈肘壺鈴行走', CURL = '繩索錘式彎舉';
const single = { [PUSHDOWN]: 90, [FACE_PULL]: 180, [CARRY]: 90, [CURL]: 180 };

function cards(state, names, rests = single) {
  return names.map((name, i) => {
    const move = state.exercises.find(entry => entry.name === name);
    const card = createPlanItem(move, 'card' + i, state);
    card.restSeconds = rests[name];
    if (move.unilateral) card.sideRestSeconds = 20;
    card.sets = [0, 1].map(j => ({ id: `set-${i}-${j}`, value: 10, weight: 20, rpe: null, warmup: false }));
    return card;
  });
}
function link(items, transitionSeconds, roundRestSeconds) {
  for (let i = 0; i < items.length - 1; i++) linkNext(items, i, 60);
  Object.assign(items[0], { transitionSeconds, roundRestSeconds });
  return items;
}
function plan(names, timing, days = [names]) {
  const state = createState(DATE);
  const list = days.map((entry, i) => ({ day: i + 1, items: cards(state, entry).map(card => ({ ...card, id: `d${i}-${card.id}`,
    sets: card.sets.map(set => ({ ...set, id: `d${i}-${set.id}` })) })) }));
  if (timing) for (const day of list) link(day.items, ...timing);
  return reviseProgram(state, list, DATE);
}
// 依實際做法逐輪打勾，回傳每一筆之後的倒數種類與秒數。
function clocks(session) {
  const order = [...session.rows].sort((a, b) => Number(a.setId.at(-1)) - Number(b.setId.at(-1)));
  return order.map((row, i) => {
    const done = updateRow(row, { value: 10, weight: 20 }, true, new Date(START + i * 60000).toISOString());
    session.rows[session.rows.findIndex(entry => entry.id === row.id)] = done;
    const { kind, seconds } = restAfterRow(session, done);
    return kind + seconds;
  });
}

test('三連組 15／90 秒、單項 90／180／90 秒：動作間 15、左右 20、每輪結束 90，不出現 180', () => {
  const last = ['transition15', 'transition15', 'side20', 'round90'], middle = ['transition15', 'side20', 'transition15', 'round90'];
  assert.deepEqual(clocks(startSession(plan([PUSHDOWN, FACE_PULL, CARRY], [15, 90]), 1, DATE)), [...last, ...last]);
  assert.deepEqual(clocks(startSession(plan([PUSHDOWN, CARRY, FACE_PULL], [15, 90]), 1, DATE)), [...middle, ...middle]);
});

test('0 秒是有效設定，不退回單項休息或預設值', () => {
  const round = ['transition0', 'transition0', 'side20', 'round90'];
  assert.deepEqual(clocks(startSession(plan([PUSHDOWN, FACE_PULL, CARRY], [0, 90]), 1, DATE)), [...round, ...round]);
  assert.deepEqual(clocks(startSession(plan([PUSHDOWN, FACE_PULL], [0, 0]), 1, DATE)), ['transition0', 'round0', 'transition0', 'round0']);
  assert.equal(effectiveRest({ restSeconds: 0 }, { restSeconds: 180 }).set, 0);
  assert.equal(effectiveRest({ sideRestSeconds: 0 }, { restSeconds: 180, sideRestSeconds: 30 }).side, 0);
});

test('組合內的舊熱身組也不採用單項休息', () => {
  const state = createState(DATE), items = link(cards(state, [FACE_PULL, PUSHDOWN]), 15, 90);
  items[0].sets.unshift({ id: 'warm', value: 10, weight: 5, rpe: null, warmup: true });
  const session = startSession(reviseProgram(state, [{ day: 1, items }], DATE), 1, DATE);
  const warm = session.rows.find(row => row.warmup);
  const done = updateRow(warm, { value: 10, weight: 5 }, true, new Date(START).toISOString());
  session.rows[session.rows.indexOf(warm)] = done;
  assert.equal(restAfterRow(session, done).seconds, 90);
});

test('加入組合再移出，或組合解散後，恢復原本的單項休息', () => {
  const state = createState(DATE), items = link(cards(state, [PUSHDOWN, FACE_PULL, CARRY]), 15, 90);
  const rest = item => effectiveRest(item, {}, groupMembership(items).get(item.id));
  assert.deepEqual(items.map(item => rest(item).set), [null, null, null]);
  removeGroupMember(items, 1);
  assert.deepEqual(items.map(item => rest(item).set), [90, 180, 90]);
  const session = startSession(reviseProgram(state, [{ day: 1, items }], DATE), 1, DATE);
  assert.deepEqual(clocks(session).filter(clock => clock.startsWith('set')), ['set90', 'set180', 'set90', 'set90', 'set180', 'set90']);
});

test('匯出訓練二與訓練四：組合內沒有單項休息，保留組內／輪間與左右；一般動作照舊', () => {
  const state = plan(null, [15, 90], [[PUSHDOWN, FACE_PULL, CARRY], [PUSHDOWN, CURL, CARRY]]);
  const text = exportPlan(state);
  assert.doesNotMatch(text, /休息 \d/);
  assert.equal(text.match(/三連組 A（組內 15 秒、輪間 90 秒）/g).length, 2);
  assert.match(text, /A3 單手屈肘壺鈴行走（.*）：2 組 × 10 步 @ [^；]+；左右 20 秒$/m);
  const plain = exportPlan(plan([PUSHDOWN, FACE_PULL, CARRY]));
  assert.deepEqual(plain.match(/休息 \d+:\d\d/g), ['休息 1:30', '休息 3:00', '休息 1:30']);
  assert.match(plain, /休息 1:30；左右 20 秒/);
});

test('紀錄與週報：組合內不列設定休，一般動作照列；存檔與備份保留單項原值', () => {
  const grouped = plan([PUSHDOWN, FACE_PULL, CARRY], [15, 90]), session = startSession(grouped, 1, DATE);
  clocks(session);
  assert.deepEqual(setTimes(session).map(item => [item.grouped, item.rest, item.gap]), Array(3).fill([true, null, null]));
  const saved = saveSession(grouped, session);
  assert.doesNotMatch(exportWeekly(saved, DATE, DATE), /設定休|休息 \d+:/);
  const back = parseBackup(exportJSON(saved));
  assert.deepEqual(currentProgram(back).days[0].items.map(item => item.restSeconds ?? back.exercises.find(move => move.id === item.exerciseId).restSeconds), [90, 180, 90]);
  assert.deepEqual(back.sessions[0].plannedItems.map(item => item.exercise.restSeconds), [90, 180, 90]);
  const plain = startSession(plan([PUSHDOWN, FACE_PULL]), 1, DATE);
  assert.deepEqual(clocks(plain), ['set90', 'set180', 'set90', 'set180']);
  assert.deepEqual(setTimes(plain).map(item => [item.grouped, item.rest]), [[false, 90], [false, 180]]);
});

test('匯入：組合內的休息不套用並標記，重量與次數照改；一般動作的休息照改', () => {
  const run = (state, line) => {
    const { days } = currentProgram(state);
    const [change] = planReplyChanges(parsePlanReply(`【課表修改】\n${line}\n【結束】`), { days, state, newId: id => id + '-new',
      exerciseOf: id => state.exercises.find(move => move.id === id) });
    return { change, before: days[0].items.find(item => item.id === change.card.id) };
  };
  const grouped = plan([PUSHDOWN, FACE_PULL, CARRY], [15, 90]);
  const { change, before } = run(grouped, `訓練一｜${FACE_PULL}｜3×12｜25 kg｜休息 120 秒`);
  assert.equal(change.status, 'ready');
  assert.equal(change.restIgnored, true);
  assert.deepEqual(change.after.sets.map(set => [set.value, set.weight]), Array(3).fill([12, 25]));
  const { sets, ...others } = change.after, { sets: oldSets, ...original } = before;
  assert.deepEqual(others, original);
  const head = run(grouped, `訓練一｜${PUSHDOWN}｜重量不變｜休息 120 秒`);
  assert.deepEqual([head.change.status, head.change.restIgnored], ['same', true]);
  assert.deepEqual(head.change.after, head.before);
  const { change: plain } = run(plan([PUSHDOWN, FACE_PULL]), `訓練一｜${FACE_PULL}｜3×12｜25 kg｜休息 120 秒`);
  assert.deepEqual([plain.status, plain.restIgnored, plain.after.restSeconds], ['ready', false, 120]);
});

test('訓練中套用回課表與版本比較：組合內不比、不寫單項休息', () => {
  const state = plan([PUSHDOWN, FACE_PULL, CARRY], [15, 90]), session = startSession(state, 1, DATE);
  const id = session.plannedItems[2].id, card = session.plannedItems[2];
  card.exercise.restSeconds = 45;
  const changes = () => writebackChanges(state, session, id, writebackOptions(state, session, id, false));
  assert.equal(changes().rest, false);
  card.sideRestSeconds = 30;
  assert.equal(changes().rest, true);
  const target = writebackDays(state, session, id, false, { rest: true })[0].items[2];
  assert.equal(target.sideRestSeconds, 30);
  assert.equal(target.restSeconds, currentProgram(state).days[0].items[2].restSeconds);
  const alone = editSessionGroup(session, id, 'unlink');
  assert.equal(writebackDays(state, alone, id, false, { rest: true })[0].items[2].restSeconds, 45);

  const before = currentProgram(state).days, after = structuredClone(before);
  removeGroupMember(after[0].items, 2);
  const [moved] = planDifferences(before, after, item => state.exercises.find(move => move.id === item.exerciseId)).filter(change => change.card?.id === id);
  assert.deepEqual([moved.cardGroup?.prefix, moved.group], ['A3', undefined]);
});
