import { MUSCLES, planExercise, sessionDuration } from './core.mjs';
import { activePlanId, sessionPlans } from './plans.mjs';

// 各部位週訓練量總覽：主要肌群 × 訓練日的正式組數。單側動作左右算一組，和課表匯出相同。
export function planOverview(days, state) {
  const exercises = new Map(state.exercises.map(move => [move.id, move]));
  const muscles = new Map(), totals = days.map(() => 0);
  for (const [index, day] of days.entries()) for (const item of day.items) {
    const { muscle } = planExercise(exercises.get(item.exerciseId), item, state);
    const sets = item.sets.filter(set => !set.warmup).length;
    if (!muscles.has(muscle)) muscles.set(muscle, days.map(() => 0));
    muscles.get(muscle)[index] += sets;
    totals[index] += sets;
  }
  const sum = list => list.reduce((total, value) => total + value, 0);
  const rows = [...muscles].map(([muscle, sets]) => ({ muscle, sets, total: sum(sets) })).filter(row => row.total)
    .sort((a, b) => b.total - a.total || MUSCLES.indexOf(a.muscle) - MUSCLES.indexOf(b.muscle));
  const plans = sessionPlans(state), planId = activePlanId(state);
  const durations = days.map(({ day }) => {
    const done = state.sessions.filter(session => session.counted && session.ended && session.day === day && plans(session) === planId && sessionDuration(session) != null);
    return done.length ? sessionDuration(done.reduce((last, session) => session.date >= last.date ? session : last)) : null;
  });
  return { rows, totals, total: sum(totals), durations };
}
