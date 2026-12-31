// 依「日期 → 動作：[重量, 次數]（三組相同）或各組清單」組出訓練紀錄；單元與瀏覽器驗收共用。
import { createPlanItem, createState, saveSession, startSession, updateRow } from '../src/core.mjs';
import { nativeWeightFields } from '../src/plates.mjs';

export function liftState(days) {
  let state = createState(days[0][0]);
  const names = [...new Set(days.flatMap(([, moves]) => Object.keys(moves)))];
  const items = names.map((name, index) => {
    const move = state.exercises.find(entry => entry.name === name), card = createPlanItem(move, `card-${index}`);
    delete card.progression;
    return { ...card, sets: [1, 2, 3].map(place => ({ id: `card-${index}-${place}`, value: 8, weight: null, rpe: null, warmup: false })) };
  });
  const [program] = state.programs;
  state = { ...state, programs: [{ ...program, days: [{ day: 1, items }] }] };
  days.forEach(([date, moves], index) => {
    const session = startSession(state, 1, date, `s-${index}`);
    for (const [name, entries] of Object.entries(moves)) {
      const id = items[names.indexOf(name)].id, sets = Array.isArray(entries[0]) ? entries : [entries, entries, entries];
      const places = session.rows.flatMap((row, place) => row.itemId === id ? [place] : []);
      sets.forEach(([weight, value, unit = 'kg'], set) => {
        const row = session.rows[places[set]];
        session.rows[places[set]] = updateRow(row, { value, rpe: null, ...nativeWeightFields(weight, unit, row.exercise.weightBasis) }, true);
      });
    }
    state = saveSession(state, { ...session, ended: true });
  });
  return state;
}
