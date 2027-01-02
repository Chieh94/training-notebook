// 首頁的力量成長（P484–P490）：只由訓練紀錄計算，不另外存進度，所以改紀錄、換裝置都一致。
import { interpretedRow, inputWeightUnit } from './card-measures.mjs';
import { addDays, bodyweightPoints, countedByDate } from './core.mjs';
import { ESTIMATE_MAX_REPS, estimable } from './estimate.mjs';
import { archivedCount, expandArchive } from './archive.mjs';
import { chartGroup } from './history.mjs';
import { dumbbellDisplayWeight, snapshotWeightUnit } from './plates.mjs';
import { libraryEquipmentId } from './plan-equipment.mjs';
import { hasStandards, rankThresholds } from './strength-standards.mjs';
import { styleOf } from './rank-styles.mjs';
import { isMainRow } from './training-groups.mjs';

const LB_PER_KG = 2.2046226218;
export const LIFTS = ['squat', 'bench', 'deadlift'];
const LIFT_OF = { 'library-quads-01': 'squat', 'library-quads-02': 'squat', 'library-chest-01': 'bench', 'library-glutes-01': 'deadlift', 'library-glutes-04': 'deadlift' };
// 三關：同一次訓練裡，用過關重量做滿 3 組、每組至少 8 下。磅的機台與啞鈴用相近的整數磅。
export const QUEST_SETS = 3, QUEST_REPS = 8;
export const QUESTS = [
  { id: 'push', libraryId: 'library-chest-12', name: '機械坐姿推胸', kg: 40, lb: 90 },
  { id: 'pull', libraryId: 'library-back-10', name: '滑輪下拉', kg: 40, lb: 90 },
  { id: 'squat', libraryId: 'library-quads-08', name: '高腳杯深蹲', kg: 30, lb: 65 },
];
export const LEVEL_PERCENT = 5;
// 超過這麼多天沒練的動作不再拉低平均，換課表後成長仍會繼續累積。
const ACTIVE_DAYS = 56;

// 這一組看得到的重量與單位。
function loadOf({ exercise, actual }) {
  const unit = inputWeightUnit(exercise, actual);
  return { unit, load: unit === 'lb' ? dumbbellDisplayWeight(actual.weight, 'lb', actual.weightLb) : actual.weight };
}
// 一組換算成單次最大重量。新手常做超過 12 下，這裡以 12 下計，寧可少算也不讓他沒有進度。
export function strengthOf(row, bodyweight) {
  const { exercise, actual } = row;
  if (!isMainRow(row) || !row.confirmed || row.warmup || row.plannedWarmup || !estimable(exercise)) return null;
  if (!(actual.value > 0) || !(actual.weight > 0)) return null;
  const { load: shown, unit } = loadOf(row), load = unit === 'lb' ? shown / LB_PER_KG : shown;
  const body = exercise.weightBasis === 'weighted' ? bodyweight : 0;
  if (body === null) return null;
  const reps = Math.min(ESTIMATE_MAX_REPS, actual.value + 10 - (actual.rpe ?? 10));
  return (load + body) * 36 / (37 - reps);
}

// 每天的體重；同一天又在首頁手動改過時，以手動填的為準。
export function weightHistory(state) {
  const points = new Map(expandArchive(state.archive).bodyweights.map(entry => [entry.date, entry.value]));
  for (const point of bodyweightPoints(state)) points.set(point.date, point.value);
  const manual = [...(state.bodyweights ?? [])].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  for (const entry of manual) points.set(entry.date, entry.value);
  return [...points].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
}
// 開始量體重之前的訓練，用第一次量到的體重。
export const weightOn = (points, date) => (points.findLast(point => point.date <= date) ?? points[0])?.value ?? null;

// 每個動作、每條折線（同紀錄頁的分法）每天最好的一次。直接讀紀錄，不複製整份圖表資料。
function strengthLines(sessions, archive, weights) {
  const lines = new Map();
  const add = (row, key, date) => {
    const value = strengthOf(row, weightOn(weights, date));
    if (!value) return;
    if (!lines.has(key)) lines.set(key, { exerciseId: row.exercise.id, weightBasis: row.exercise.weightBasis, days: new Map(), loads: [], best: null });
    const line = lines.get(key), { days } = line;
    days.set(date, Math.max(value, days.get(date) ?? 0));
    line.loads.push({ date, ...loadOf(row) });
    if (value > (line.best?.value ?? 0)) line.best = { value, date, row };
  };
  const archived = expandArchive(archive);
  const kept = [...archived.strength, ...archived.points.filter(({ line }) => line.volume).map(({ line, point }) => ({ line, date: point.date, row: point.row }))];
  for (const { line, date, row } of kept.sort((a, b) => a.date.localeCompare(b.date))) add(row, line.key, date);
  for (const session of sessions) for (const raw of session.rows) {
    if (!raw.confirmed || raw.warmup || raw.plannedWarmup) continue;
    const row = interpretedRow(raw);
    if (estimable(row.exercise)) add(row, chartGroup(row), session.date);
  }
  return [...lines.values()].map(line => ({ ...line, days: [...line.days].sort((a, b) => a[0].localeCompare(b[0])) }));
}

// 封存時留下各折線推估力量創新高的組（第一次也算），其餘由每週摘要代表。weights 是封存前的體重紀錄。
export function strengthPeaks(entries, weights) {
  const lines = new Map();
  for (const entry of entries) {
    const value = strengthOf(entry.row, weightOn(weights, entry.date));
    if (!value) continue;
    const key = JSON.stringify([entry.exerciseId, entry.line.key]);
    if (!lines.has(key)) lines.set(key, new Map());
    const days = lines.get(key);
    if (value > (days.get(entry.date)?.value ?? 0)) days.set(entry.date, { ...entry, value });
  }
  const kept = [];
  for (const days of lines.values()) {
    let best = 0;
    for (const { value, ...entry } of [...days.values()].sort((a, b) => a.date.localeCompare(b.date))) if (value > best) { best = value; kept.push(entry); }
  }
  return kept.sort((a, b) => a.date.localeCompare(b.date));
}

// 只採計紀錄頁自己選的動作；沒有選過，或選的都不能推估時，採計全部。
function growthLines(state, lines) {
  const chosen = state.profile.historyChartIds;
  const picked = chosen ? lines.filter(line => chosen.includes(line.exerciseId)) : [];
  return picked.length ? picked : lines;
}

// 各動作和自己第一次比的進步取平均，累加成只升不降的 %。
function growthCurve(lines) {
  const days = new Map();
  for (const line of lines) for (const [date, value] of line.days) {
    if (!days.has(date)) days.set(date, []);
    days.get(date).push({ line, value });
  }
  const first = new Map(), best = new Map(), seen = new Map(), curve = [];
  let total = 0;
  for (const date of [...days.keys()].sort()) {
    let gained = 0;
    for (const { line, value } of days.get(date)) {
      if (!first.has(line)) first.set(line, value);
      const ratio = value / first.get(line), id = line.exerciseId, before = best.get(id) ?? 1;
      if (ratio > before) gained += ratio - before;
      best.set(id, Math.max(before, ratio));
      seen.set(id, date);
    }
    const oldest = addDays(date, -ACTIVE_DAYS);
    total += gained / [...seen.values()].filter(day => day >= oldest).length * 100;
    curve.push({ date, value: total });
  }
  return curve;
}

function liftCurve(state, lines) {
  const liftById = new Map(state.exercises.map(move => [move.id, LIFT_OF[libraryEquipmentId(move, state)]]).filter(([, lift]) => lift));
  const byLift = Object.fromEntries(LIFTS.map(lift => [lift, new Map()]));
  for (const line of lines) {
    const lift = line.weightBasis === 'barbell' && liftById.get(line.exerciseId);
    if (lift) for (const [date, value] of line.days) byLift[lift].set(date, Math.max(value, byLift[lift].get(date) ?? 0));
  }
  const done = LIFTS.filter(lift => byLift[lift].size), missing = LIFTS.filter(lift => !byLift[lift].size);
  // 每一項目前的推估 PR 與算出它的那一組，加起來就是總和。
  const records = done.map(lift => ({ lift, days: byLift[lift], ...lines.filter(line => line.weightBasis === 'barbell' && liftById.get(line.exerciseId) === lift)
    .map(line => line.best).reduce((top, best) => best.value > top.value ? best : top) }));
  if (missing.length) return { done, missing, curve: [], records };
  const dates = [...new Set(LIFTS.flatMap(lift => [...byLift[lift].keys()]))].sort();
  // 還沒做過的那一項先用它的第一次，三項都有紀錄後曲線才不會突然跳一大段。
  const best = Object.fromEntries(LIFTS.map(lift => [lift, byLift[lift].get([...byLift[lift].keys()].sort()[0])]));
  const curve = dates.map(date => {
    for (const lift of LIFTS) best[lift] = Math.max(best[lift], byLift[lift].get(date) ?? 0);
    return { date, value: LIFTS.reduce((sum, lift) => sum + best[lift], 0) };
  });
  return { done, missing, curve, records };
}

// 每關目前做到哪裡：best 是做滿 3 組 × 8 下的最高重量，sets 是過關重量已做到的組數。
function questProgress(state, sessions) {
  const ids = new Map(state.exercises.map(move => [move.id, libraryEquipmentId(move, state)]));
  return QUESTS.map(quest => {
    const move = state.exercises.find(entry => ids.get(entry.id) === quest.libraryId);
    let unit = move ? snapshotWeightUnit(move) : 'kg', passed = false, sets = 0;
    const best = { kg: 0, lb: 0 };
    for (const session of sessions) {
      const loads = { kg: [], lb: [] };
      for (const raw of session.rows) {
        if (ids.get(raw.exercise.id) !== quest.libraryId || !raw.confirmed || raw.warmup || raw.plannedWarmup || !isMainRow(raw)) continue;
        const { exercise, actual } = interpretedRow(raw);
        if (exercise.mode !== 'reps' || !estimable(exercise) || !(actual.weight > 0)) continue;
        unit = inputWeightUnit(exercise, actual);
        if (actual.value >= QUEST_REPS) loads[unit].push(unit === 'lb' ? dumbbellDisplayWeight(actual.weight, 'lb', actual.weightLb) : actual.weight);
      }
      for (const key of ['kg', 'lb']) {
        const sorted = loads[key].sort((a, b) => b - a), atGoal = sorted.filter(load => load >= quest[key]).length;
        best[key] = Math.max(best[key], sorted[QUEST_SETS - 1] ?? 0);
        passed ||= atGoal >= QUEST_SETS;
        sets = Math.max(sets, atGoal);
      }
    }
    return { ...quest, unit, goal: quest[unit], best: best[unit], sets: Math.min(sets, QUEST_SETS), passed };
  });
}

// 新手的經驗：三關各自推進多少公斤的總和（磅的器械照比例換成公斤），滿分是三關過關重量相加。
export const QUEST_TOTAL = QUESTS.reduce((sum, quest) => sum + quest.kg, 0);
const questPoints = quests => quests.reduce((sum, { passed, best, goal, kg }) => sum + (passed ? 1 : Math.min(1, best / goal)) * kg, 0);
function questModel(state, sessions) {
  const ids = new Map(state.exercises.map(move => [move.id, libraryEquipmentId(move, state)])), goals = new Set(QUESTS.map(quest => quest.libraryId));
  const last = sessions.findLastIndex(session => session.rows.some(row => row.confirmed && goals.has(ids.get(row.exercise.id))));
  const quests = questProgress(state, sessions);
  return { quests, points: questPoints(quests), pointsBefore: last < 0 ? 0 : questPoints(questProgress(state, sessions.slice(0, last))) };
}
// 繼續用器械時，三項器械各自用過的重量；中途換過單位時只看目前的單位。
function machineLoads(state, lines) {
  const ids = new Map(state.exercises.map(move => [move.id, libraryEquipmentId(move, state)]));
  return QUESTS.map(({ libraryId, name }) => {
    const loads = lines.filter(line => ids.get(line.exerciseId) === libraryId).flatMap(line => line.loads).sort((a, b) => a.date.localeCompare(b.date));
    const unit = loads.at(-1)?.unit ?? 'kg';
    return { name, unit, loads: loads.filter(entry => entry.unit === unit) };
  });
}

// 段位 1–8 由低到高，三大項都有紀錄就從第一段開始；每段平分五顆星。
export const TOP_RANK = 8, STARS = 5;
export function rankOf(total, thresholds) {
  const edges = [-Infinity, ...thresholds];
  const rank = edges.findLastIndex((edge, index) => index <= TOP_RANK && total >= edge);
  const size = (edges[rank + 1] - edges[rank]) / STARS;
  return { rank, star: Math.min(STARS, Math.floor((total - edges[rank]) / size) + 1) };
}
// 拿到這顆星的重量，到拿到下一顆星（或下一個段位）的重量。
export function starRange(thresholds, rank, star) {
  const from = thresholds[rank - 1], size = (thresholds[rank] - from) / STARS;
  return { from: from + size * (star - 1), to: from + size * star };
}
function rankProgress(curve, sex, weights) {
  const bodyweight = weights.at(-1).value;
  const thresholds = rankThresholds(sex, bodyweight);
  // 只升不降：體重變重後門檻提高，仍保留當時達到的段位。
  let held = { rank: 1, star: 1 };
  // 量體重的日子也要看：首頁當天就是用那時的總和與體重算段位，封存後才會一致。
  const marks = [...curve];
  let at = 0;
  for (const { date } of weights) {
    while (at + 1 < curve.length && curve[at + 1].date <= date) at++;
    if (curve[at].date <= date) marks.push({ date, value: curve[at].value });
  }
  for (const { date, value } of marks) {
    const reached = rankOf(value, rankThresholds(sex, weightOn(weights, date)));
    if (reached.rank * STARS + reached.star > held.rank * STARS + held.star) held = reached;
  }
  const total = curve.at(-1).value;
  const now = rankOf(total, thresholds);
  if (now.rank * STARS + now.star > held.rank * STARS + held.star) held = now;
  const { rank, star } = held;
  const { from, to } = starRange(thresholds, rank, star), last = rank === TOP_RANK && star === STARS;
  const part = last ? 1 : Math.min(1, Math.max(0, (total - from) / (to - from)));
  return { rank, star, part, from, to, thresholds, sex, bodyweight, left: last ? null : Math.max(1, Math.ceil(to - total)) };
}

const cache = new WeakMap();
export function strengthModel(state) {
  const { sessions, archive, bodyweights, exercises, profile } = state;
  const key = [archive, bodyweights, exercises, profile.historyChartIds, profile.growthMode, profile.sex, profile.rankStyle];
  const kept = cache.get(sessions);
  if (kept && kept.key.every((value, index) => value === key[index])) return kept.model;
  const model = buildModel(state);
  cache.set(sessions, { key, model });
  return model;
}
function buildModel(state) {
  const sessions = countedByDate(state.sessions);
  const count = archivedCount(state.archive) + sessions.length;
  const weights = weightHistory(state), lines = strengthLines(sessions, state.archive, weights);
  const lifts = liftCurve(state, lines), mode = state.profile.growthMode ?? null;
  const view = mode === 'machine' ? 'own' : !lifts.missing.length ? 'total' : mode === 'barbell' || lifts.done.length ? 'partial' : 'quests';
  const curve = view === 'total' ? lifts.curve : growthCurve(growthLines(state, lines));
  const model = { visible: true, view, mode, count, curve, value: curve.at(-1)?.value ?? 0, lifts, bodyweight: weights.at(-1)?.value ?? null };
  if (view === 'quests') Object.assign(model, questModel(state, sessions));
  if (view === 'own') {
    model.machines = machineLoads(state, lines);
    model.level = Math.floor(model.value / LEVEL_PERCENT + 1e-9) + 1;
    model.levelPart = Math.max(0, model.value / LEVEL_PERCENT - (model.level - 1));
  }
  if (view === 'total' && hasStandards(state.profile.sex) && weights.length) model.rank = { ...rankProgress(curve, state.profile.sex, weights), style: styleOf(state.profile.rankStyle) };
  return model;
}
