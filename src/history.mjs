import { bestResults, bodyweightPoints, countedByDate, historyChartIds, performanceGroup, personalRecords, UNITS } from './core.mjs';

import { inputWeightUnit, interpretedRow, isWalk } from './card-measures.mjs';
import { dumbbellDisplayWeight } from './plates.mjs';
import { isMainRow } from './training-groups.mjs';
import { expandArchive } from './archive.mjs';
import { bestEstimate, bodyweightLookup } from './estimate.mjs';

function pointRange(points) {
  if (!points.length) return { min: 0, max: 0 };
  let min = Infinity, max = -Infinity;
  for (const { value } of points) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { min, max };
}

export function chartGroup(row) {
  const { exercise } = row;
  const volume = isVolume(exercise);
  const group = performanceGroup(exercise, volume ? null : row.side);
  group.push(inputWeightUnit(exercise,row.actual));
  return JSON.stringify(group);
}

function isVolume(move) {
  return move.mode === 'reps' && ['barbell','dumbbell','machine','weighted'].includes(move.weightBasis);
}

function summarizeRows(rows, unit) {
  const weight = values => unit === 'lb' ? dumbbellDisplayWeight(values.weight, 'lb', values.weightLb) : values.weight;
  const formal = rows.filter(row => isMainRow(row) && row.actual.weight != null && row.actual.value != null);
  const highest = formal.length ? Math.max(...formal.map(row => weight(row.actual))) : null;
  const complete = rows.every(row => row.actual.value != null && row.actual.weight != null);
  const volume = complete ? Number(rows.reduce((sum,row) => sum + weight(row.actual) * row.actual.value, 0).toFixed(4)) : null;
  const reps = rows.reduce((sum,row) => sum + (row.actual.value ?? 0),0);
  return { rows: structuredClone(rows), highest, volume, reps };
}

// P312：每場訓練在各折線上的一點；封存時也用同一份計算，保證摘要點與原本畫出來的一樣。
export function sessionChartPoints(sessions, records = personalRecords(sessions)) {
  const entries = [];
  for (const session of countedByDate(sessions)) {
    const buckets = new Map();
    for (const raw of session.rows) {
      if (!raw.confirmed || raw.warmup || raw.plannedWarmup) continue;
      const row = interpretedRow(raw);
      const key = chartGroup(row);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(row);
    }
    for (const [key,rows] of buckets) {
      const { exercise } = rows[0];
      const unit = inputWeightUnit(exercise,rows[0].actual);
      const volume = isVolume(exercise);
      const main = rows.filter(row => isMainRow(row) && row.actual.value != null);
      const best = bestResults(main, () => key)[0];
      if (!best && !volume && !isWalk(exercise.mode)) continue;
      const primary = isWalk(exercise.mode) || exercise.mode === 'time' || exercise.mode === 'seconds' || exercise.weightBasis === 'bodyweight';
      const top = main.reduce((prev,row) => !prev || row.actual.value > prev.actual.value ? row : prev, null);
      const row = primary ? top : best?.row ?? rows[0];
      if (!row) continue;
      const line = { key, mode: exercise.mode, weightBasis: exercise.weightBasis, side: volume ? null : row.side,
        loadKind: primary ? 'bodyweight' : 'weighted', unit: primary ? UNITS[exercise.mode] : unit, volume,
        ...(exercise.loadEquipment ? { equipmentId: exercise.loadEquipment.id } : {}) };
      const summary = volume ? summarizeRows(rows,unit) : { rows: structuredClone(rows) };
      const bodyReps = exercise.mode === 'reps' && exercise.weightBasis === 'bodyweight';
      const value = volume ? summary.highest : bodyReps ? rows.reduce((sum, entry) => sum + (entry.actual.value ?? 0), 0)
        : primary ? row.actual.value : unit === 'lb' ? dumbbellDisplayWeight(row.actual.weight,unit,row.actual.weightLb) : row.actual.weight;
      entries.push({ exerciseId: exercise.id, name: exercise.name, line,
        point: { sessionId: session.id, date: session.date, row: structuredClone(row), isPR: Boolean(records.get(session.id)?.has(row.id)), ...summary, value } });
    }
  }
  return entries;
}

export function historyCharts(sessions, archive = null, weights = null) {
  const charts = new Map();
  const archived = expandArchive(archive);
  const bodyweights = archived.bodyweights.filter(entry => entry.value > 0).map(entry => ({ sessionId: `archive-${entry.date}`, date: entry.date, value: entry.value, archived: true }));
  for (const session of countedByDate(sessions)) {
    if (session.bodyweight > 0) bodyweights.push({ sessionId: session.id, date: session.date, value: session.bodyweight });
  }
  const bodyweightAt = bodyweightLookup(weights ?? bodyweights);
  const records = personalRecords(sessions, archived.records);
  for (const { exerciseId, name, line: meta, point } of [...archived.points, ...sessionChartPoints(sessions, records)]) {
    let chart = charts.get(exerciseId);
    if (!chart) { chart = { exerciseId, name, series: new Map() }; charts.set(exerciseId,chart); }
    let line = chart.series.get(meta.key);
    if (!line) { line = { ...structuredClone(meta), points: [] }; chart.series.set(meta.key,line); }
    if (!meta.volume) { line.points.push(point); continue; }
    // 封存的摘要只留一組，用那一組推估。
    const best = bestEstimate(point.rows.length ? point.rows : [point.row], bodyweightAt(point.date));
    line.points.push({ ...point, estimate: best?.value ?? null, estimateRow: best?.row ?? null });
  }
  const result = [...charts.values()].map(chart => ({ ...chart, series: [...chart.series.values()].map(line =>
    ({ ...line, ...pointRange(line.points.filter(point => point.value != null)) })) }));
  if (bodyweights.length) result.unshift({ kind:'bodyweight', name:'體重', series:[{unit:'kg',points:bodyweights,...pointRange(bodyweights)}] });
  return result;
}

export function metricSeries(line, metric) {
  // 輔助重量越少越強：畫成負值，進步時線往上走。存的資料與封存摘要仍是正數。
  if (line.weightBasis === 'assisted' && line.loadKind === 'weighted') {
    const points = line.points.map(point => ({ ...point, value: point.value == null ? null : -point.value || 0 }));
    return { ...line, points, ...pointRange(points.filter(point => point.value != null)) };
  }
  if (!line.volume) return line;
  const points = line.points.map(point => ({ ...point, value: point[metric] }));
  return { ...line, unit: metric === 'volume' ? line.unit + '·次' : line.unit, points, ...pointRange(points.filter(point => point.value != null)) };
}

// 只留期間內的點；full 保留整條線，供目標與「比上次」使用。
export function chartSince(chart, start) {
  return { ...chart, full: chart, series: chart.series.map(line => {
    const points = line.points.filter(point => point.date >= start);
    return { ...line, points, ...pointRange(points.filter(point => point.value != null)) };
  }).filter(line => line.points.length) };
}

export function historyChartCandidates(state, nameOf = move => move.name) {
  const byId = new Map(historyCharts(state.sessions, state.archive, bodyweightPoints(state)).map(chart => [chart.exerciseId, chart]));
  const candidates = [];
  for (const move of state.exercises) {
    const chart = byId.get(move.id);
    if (!chart) continue;
    const latestDate = chart.series.map(line => line.points.at(-1).date).sort().at(-1);
    candidates.push({ ...chart, name: nameOf(move), latestDate });
  }
  // Stable sort keeps the exercise library order when two latest dates match.
  candidates.sort((a, b) => b.latestDate.localeCompare(a.latestDate));
  return new Map(candidates.map(chart => [chart.exerciseId, chart]));
}

export function featuredHistoryCharts(state, candidates = historyChartCandidates(state)) {
  return historyChartIds(state).filter(id => candidates.has(id)).map(id => candidates.get(id));
}
