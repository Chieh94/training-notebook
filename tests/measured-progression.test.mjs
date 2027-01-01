import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlanItem, createState, currentProgram, currentProgression, exportWeekly, planExercise, reviseProgram, saveSession, startSession, updateRow, weekStart } from '../src/core.mjs';
import { resolveBodyweightChoice } from '../src/bodyweight.mjs';
import { PLANK_LOAD_VERSION } from '../src/plan-equipment.mjs';
import { nativeWeightFields, snapshotWeightUnit } from '../src/plates.mjs';
import { planSuggestion } from '../src/progression-ui.mjs';
import { validateState } from '../src/storage.mjs';

// 依序練幾次，每次都套用第一個建議；回傳每次的動作、標題與套用後的各組。
function train(name, { load = null, target, overrides }, weeks, input = { load: 5, unit: 'kg' }) {
  let state = createState('2026-12-01');
  const move = state.exercises.find(entry => entry.name === name), base = createPlanItem(move, 'card', state);
  const fields = (card, weight) => { const planned = planExercise(move, card, state); return weight == null ? { weight: null } : nativeWeightFields(weight, snapshotWeightUnit(planned), planned.weightBasis); };
  base.sets = [0, 1, 2].map(i => ({ id: 's' + i, value: target, rpe: null, warmup: false, ...fields(base, load) }));
  if (overrides) base.progression = { role: 'accessory', overrides };
  const save = (card, date) => { const days = structuredClone(currentProgram(state).days); days[0].items = [card]; state = reviseProgram(state, days, date); };
  save(base, '2026-12-01');
  const out = [];
  weeks.forEach((week, index) => {
    const date = `2026-12-${String(2 + index * 7).padStart(2, '0')}`, session = startSession(state, 1, date, 'week' + index);
    session.rows = session.rows.map(row => { const i = Number(row.setId.slice(1)); return updateRow(row, { value: week.done[i], rpe: week.rpes ? week.rpes[i] : 8,
      ...(week.loads ? nativeWeightFields(week.loads[i], snapshotWeightUnit(row.exercise), row.exercise.weightBasis) : {}) }, true); });
    state = saveSession(state, { ...session, ended: true });
    const { item, result } = currentProgression(state, 1, 'card', date), choice = result?.choices[0];
    const card = structuredClone(currentProgram(state).days[0].items[0]);
    if (choice) {
      Object.assign(card, choice.kind ? resolveBodyweightChoice(item, choice, input) : { sets: choice.sets });
      card.progression.overrides = { ...card.progression.overrides, ...choice.range };
      save(card, date);
    }
    out.push([result?.action, result && planSuggestion(item, result, result.choices)?.title, card.sets.map(set => `${set.weightLb ?? set.weight ?? '徒手'}×${set.value}`).join(' ')]);
  });
  validateState(state);
  return { out, state };
}
const all = value => [value, value, value];
const same = text => all(text).join(' ');

test('P517 單側農夫走路 50 步：每次多 5 步，到 75 步才換下一個重量並回到 50 步', () => {
  const { out } = train('單側農夫走路', { load: 20, target: 50 }, [50, 55, 60].map(value => ({ done: all(value) })));
  assert.deepEqual(out, [['reps', '增加步數', same('20×55')], ['reps', '增加步數', same('20×60')], ['reps', '增加步數', same('20×65')]]);
  const top = train('單側農夫走路', { load: 20, target: 50 }, [{ done: [75, 75, 75] }]).out[0];
  assert.equal(top[0], 'increase');
  assert.match(top[2], /^(\d+(?:\.\d+)?)×50 \1×50 \1×50$/);
  assert.ok(parseFloat(top[2]) > 20);
});

test('P517 走路換新重量後 RPE 太高先走下限步數，下次還是太高就退回原重量走上限步數', () => {
  const { out } = train('單手屈肘壺鈴行走', { load: 12, target: 30 }, [
    { loads: [12, 16, 16], done: [30, 30, 30], rpes: [7, 8, 10] }, { done: [30, 30, 30], rpes: [8, 9, 10] }]);
  assert.deepEqual(out.map(row => [row[0], row[2]]), [['matchActual', same('16×30')], ['deload', same('12×45')]]);
  assert.match(out[0][1], /改用 16 kg，各組 30 步/);
  const easy = train('單手屈肘壺鈴行走', { load: 12, target: 30 }, [{ loads: [16, 16, 16], done: [30, 30, 30] }]).out[0];
  assert.deepEqual([easy[1], easy[2]], ['改用 16 kg，各組 35 步', same('16×35')]);
  assert.equal(train('單手屈肘壺鈴行走', { load: 12, target: 30 }, [{ done: [30, 30, 30], rpes: [8, 9, 10] }]).out[0][0], 'hold');
});

test('走路各組差太多時逐組加 5 步；單卡自訂區間優先；沒填 RPE 不建議', () => {
  assert.equal(train('單側農夫走路', { load: 20, target: 30 }, [{ done: [30, 40, 45] }]).out[0][2], '20×35 20×45 20×45');
  assert.equal(train('單側農夫走路', { load: 20, target: 50, overrides: { minReps: 40, maxReps: 52 } }, [{ done: all(50) }]).out[0][2], same('20×52'));
  assert.equal(train('單側農夫走路', { load: 20, target: 50 }, [{ done: all(50), rpes: [8, null, 8] }]).out[0][0], 'insufficient');
});

test('P518 棒式每次多 5 秒，各組做到 120 秒才建議加重，加重後回到起始秒數', () => {
  const { out, state } = train('棒式', { target: 60 }, [{ done: all(60) }, { done: all(115) }, { done: all(120) }, { done: all(60), loads: all(5) }, { done: all(90), loads: all(5) }]);
  assert.deepEqual(out.map(row => row[2]), [same('徒手×65'), same('徒手×120'), same('5×60'), same('5×65'), same('7.5×60')]);
  assert.deepEqual([out[2][0], out[2][1]], ['bodyweight', '轉為外加負重']);
  assert.equal(state.schemaVersion, PLANK_LOAD_VERSION, '棒式外加負重需要新格式');
  assert.throws(() => validateState({ ...structuredClone(state), schemaVersion: 29 }), /不支援的資料格式版本/);
  assert.match(exportWeekly(state, weekStart('2026-12-30'), '2026-12-30'), /60–90 秒/);
});

test('懸吊、側棒式同樣到 120 秒才加重；課表已寫 120 秒時加重後從 80 秒開始；跳繩不套用', () => {
  assert.equal(train('懸吊', { target: 40 }, [{ done: all(40) }]).out[0][2], same('徒手×45'));
  assert.equal(train('懸吊', { target: 40 }, [{ done: all(120) }]).out[0][2], same('5×40'));
  assert.equal(train('側棒式', { target: 30 }, [{ done: [30, 30, 30] }]).out[0][2], same('徒手×35'));
  assert.equal(train('棒式', { target: 120 }, [{ done: all(120) }]).out[0][2], same('5×80'));
  assert.equal(train('跳繩', { target: 60 }, [{ done: all(60) }]).out[0][0], 'insufficient');
  assert.equal(train('槓鈴靜態握持', { load: 60, target: 30 }, [{ done: all(45) }]).out[0][2], same('62.5×30'));
});
