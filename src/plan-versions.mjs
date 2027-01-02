import { clearedProgram, createPlanItem, currentProgram, planExercise, reviseProgram } from './core.mjs';
import { planIdOf } from './plans.mjs';
import { clearGroup, groupMembership, validGroups } from './training-groups.mjs';

const formalSets = day => day.items.reduce((sum, item) => sum + item.sets.filter(set => !set.warmup).length, 0);
// 只比課表內容；升降重從哪一版起算、是否自動帶入過，不算課表改動。
const content = program => JSON.stringify(clearedProgram(program).days.map(day => day.items.map(({ progressionSince, autoProgressionSession, ...item }) => item)));

// 同一份課表的舊版，由新到舊；和相鄰的下一版內容相同就不重複列。封存後只剩一張卡的舊版本不能還原。
export function planVersions(state, trimmedBefore) {
  const current = currentProgram(state), list = [];
  let last = content(current), nextId = current.id;
  for (const program of state.programs.slice(0, state.programs.indexOf(current)).reverse()) {
    if (program.autoClearedRpe || planIdOf(program) !== planIdOf(current)) continue;
    const text = content(program);
    if (text === last) continue;
    last = text;
    const newer = nextId;
    nextId = program.id;
    if (program.effectiveDate < trimmedBefore && !program.progressionDefaults && program.days.length === 1 && program.days[0].items.length === 1) continue;
    list.push({ id: program.id, nextId: newer, date: program.effectiveDate, days: program.days.length, sets: program.days.reduce((sum, day) => sum + formalSets(day), 0) });
  }
  return list;
}

// 還原只產生草稿。舊版的卡沿用原編號，升降重才接得上；器材設定已經改版、存不回去的卡列為 failed。
export function restoredDays(state, programId, draft, date) {
  const source = state.programs.find(program => program.id === programId);
  const present = new Map(draft.flatMap(day => day.items.map(item => [item.id, item])));
  const hadRules = source.days.some(day => day.items.some(item => item.progression));
  const failed = [];
  const days = structuredClone(source.days).map(day => ({ ...day, items: day.items.filter(item => {
    const now = present.get(item.id), same = now?.exerciseId === item.exerciseId ? now : null;
    const move = state.exercises.find(entry => entry.id === item.exerciseId);
    delete item.progressionSince;
    for (const set of item.sets) set.rpe = null;
    // 還沒有升降重的年代留下的版本，不代表當時刻意停用。
    if (!hadRules) item.progression = structuredClone(same?.progression ?? createPlanItem(move, item.id, state).progression);
    // 已套用過的那場建議不要因為還原又自動帶入一次。
    if (item.autoProgression && same?.autoProgressionSession) item.autoProgressionSession = same.autoProgressionSession;
    const alone = structuredClone(item);
    clearGroup(alone);
    try { reviseProgram(state, [{ day: 1, items: [alone] }], date); return true; }
    catch { failed.push({ day: day.day, move: planExercise(move, item, state) }); return false; }
  }) }));
  // 少了一張卡可能讓組合只剩一個動作。
  for (const day of days) if (!validGroups(day.items)) for (const item of day.items) clearGroup(item);
  return { days, failed };
}

// 每週天數改少並儲存後又改回來：各天取同一份課表最近一版有內容的那一天。
// 已經搬到其他天的卡、動作已刪除的卡不放回；找不到就是空白。
export function earlierDays(state, draft, count, date) {
  const current = currentProgram(state), plan = planIdOf(current);
  const versions = state.programs.slice(0, state.programs.indexOf(current) + 1).filter(program => planIdOf(program) === plan).reverse();
  const used = new Set(draft.flatMap(day => day.items.map(item => item.id))), days = [];
  for (let index = draft.length; index < count; index++) {
    const source = versions.find(program => program.days[index]?.items.length);
    const known = source?.days[index].items.filter(item => !used.has(item.id) && state.exercises.some(move => move.id === item.exerciseId)) ?? [];
    const day = known.length ? restoredDays({ ...state, programs: state.programs.map(program => program === source
      ? { ...program, days: program.days.map((entry, place) => place === index ? { ...entry, items: known } : { ...entry, items: [] }) } : program) }, source.id, draft, date).days[index] : { items: [] };
    for (const item of day.items) used.add(item.id);
    days.push({ ...day, day: index + 1 });
  }
  return days;
}

// 欄位順序與空值不算差異。
const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).filter(key => value[key] != null).sort().map(key => [key, sorted(value[key])])) : value;
const signature = ({ id, progressionSince, autoProgressionSession, sets, ...item }) =>
  JSON.stringify(sorted({ ...item, sets: sets.map(({ id: setId, ...set }) => set) }));

// before 改成 after 會動到什麼，依訓練日列出；moveOf(item) 給出那張卡的動作。
export function planDifferences(before, after, moveOf) {
  const changes = [], names = [];
  for (let index = 0; index < Math.max(before.length, after.length); index++) {
    const day = index + 1, from = before[index]?.items ?? [], to = after[index]?.items ?? [];
    const [oldName, newName] = [before, after].map(days => days[index]?.name ?? '');
    if (oldName !== newName && before[index] && after[index]) names.push({ day, action: 'name', from: oldName, to: newName });
    const pairs = new Map(), used = new Set(), [oldGroups, newGroups] = [from, to].map(groupMembership);
    for (const matches of [(a, b) => a.id === b.id && a.exerciseId === b.exerciseId, (a, b) => a.exerciseId === b.exerciseId]) {
      for (const item of to) {
        if (pairs.has(item)) continue;
        const found = from.find(entry => !used.has(entry) && matches(entry, item));
        if (found) { pairs.set(item, found); used.add(found); }
      }
    }
    for (const item of from) if (!used.has(item)) changes.push({ day, action: 'remove', move: moveOf(item), card: item });
    for (const item of to) {
      const card = pairs.get(item);
      if (!card) changes.push({ day, action: 'add', move: moveOf(item), after: item, group: newGroups.get(item.id) });
      else if (signature(card) !== signature(item)) {
        changes.push({ day, action: 'change', move: moveOf(item), cardMove: moveOf(card), card, after: item, cardGroup: oldGroups.get(card.id), group: newGroups.get(item.id) });
      }
    }
    const kept = to.filter(item => pairs.has(item)).map(item => pairs.get(item));
    if (kept.some((item, i) => i && from.indexOf(item) < from.indexOf(kept[i - 1]))) changes.push({ day, action: 'order' });
  }
  return [...changes, ...names];
}
