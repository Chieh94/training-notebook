import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlanItem, createState, currentProgram, planExercise, previousExercise, previousPlanSets, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';

const START = '2026-12-07';
function planned(name, weight = null, count = 3) {
  const state = createState(START);
  const move = state.exercises.find(entry => entry.name === name);
  const card = createPlanItem(move, 'card', state);
  card.sets = Array.from({ length: count }, (_, i) => ({ id: `set-${i + 1}`, weight, value: 8, warmup: false }));
  return reviseProgram(state, [{ items: [card] }], START);
}
function record(state, date, reps, { skip = -1, ended = true } = {}) {
  const session = startSession(state, 1, date);
  session.rows = session.rows.map((row, i) => i === skip ? row : updateRow(row, { value: reps[i], rpe: 8 }, true));
  return saveSession(state, { ...session, ended });
}
const card = state => currentProgram(state).days[0].items[0];
const moveOf = (state, item = card(state)) => planExercise(state.exercises.find(entry => entry.id === item.exerciseId), item, state);
const values = map => [...map].map(([id, rows]) => [id, rows.map(row => row.actual.value)]);

test('課表的上次和訓練中逐組相同，取最近一場、保留沒做的空位', () => {
  let state = record(planned('槓鈴臥推', 80), '2026-12-08', [8, 8, 8]);
  state = record(state, '2026-12-10', [7, 0, 5], { skip: 1 });
  const previous = previousPlanSets(state.sessions, card(state), moveOf(state), '2026-12-12');
  assert.deepEqual(values(previous), [['set-1', [7]], ['set-2', []], ['set-3', [5]]]);
  const session = startSession(state, 1, '2026-12-12');
  const training = previousExercise(state.sessions, session, moveOf(state));
  assert.deepEqual([...previous.values()].map(rows => rows[0]), session.rows.map(row => training.byRowId.get(row.id)));
});

test('草稿新增的組與沒填好的數字不影響其他組，沒做過時全部留空', () => {
  const fresh = planned('槓鈴臥推', 80);
  assert.deepEqual(values(previousPlanSets(fresh.sessions, card(fresh), moveOf(fresh), '2026-12-12')), [['set-1', []], ['set-2', []], ['set-3', []]]);
  const state = record(fresh, '2026-12-08', [8, 7, 6]);
  const item = structuredClone(card(state));
  item.sets[0].weight = null;
  item.sets[1].value = -1;
  item.sets.push({ id: 'new', weight: Number.NaN, value: null, warmup: false });
  assert.deepEqual(values(previousPlanSets(state.sessions, item, moveOf(state, item), '2026-12-12')), [['set-1', [8]], ['set-2', [7]], ['set-3', [6]], ['new', []]]);
});

test('左右分開的動作兩側都帶出來；換成別種器材或單位時不沿用', () => {
  const state = record(planned('啞鈴保加利亞分腿蹲', 20, 2), '2026-12-08', [10, 9, 8, 8]);
  const move = moveOf(state);
  assert.equal(move.unilateral, true);
  const previous = previousPlanSets(state.sessions, card(state), move, '2026-12-12');
  assert.deepEqual(values(previous), [['set-1', [10, 9]], ['set-2', [8, 8]]]);
  assert.deepEqual([...previous.values()].flat().map(row => row.side), ['left', 'right', 'left', 'right']);
  const item = structuredClone(card(state));
  item.weightBasis = 'barbell';
  assert.ok([...previousPlanSets(state.sessions, item, moveOf(state, item), '2026-12-12').values()].every(rows => !rows.length));
  const kilos = structuredClone(card(state));
  for (const set of kilos.sets) Object.assign(set, { weight: 20, stockUnit: 'kg' });
  assert.ok([...previousPlanSets(state.sessions, kilos, move, '2026-12-12').values()].every(rows => !rows.length));
});
