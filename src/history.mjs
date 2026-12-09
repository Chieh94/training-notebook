import { bestResults, historyChartIds, performanceGroup, personalRecords, UNITS } from './core.mjs';

function pointRange(points) {
  let min = Infinity, max = -Infinity;
  for (const { value } of points) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { min, max };
}

function chartWeightUnit(row) {
  const { loadEquipment, weightBasis } = row.exercise;
  const native = loadEquipment || weightBasis === 'weighted' || weightBasis === 'assisted';
  return native && row.actual.weightUnit === 'lb' && row.actual.inputWeightBasis === weightBasis ? 'lb' : 'kg';
}

function chartGroup(row) {
  const group = performanceGroup(row.exercise, row.side);
  if (chartWeightUnit(row) === 'lb') group.push('lb');
  return group;
}

// 每次訓練沿用 E9／G6 的最佳組，只轉換成圖表資料，不更動統計或原始記錄。
export function historyCharts(sessions) {
  const charts = new Map();
  const bodyweights = [];
  const records = personalRecords(sessions);
  const ordered = sessions.filter(session => session.counted).sort((a, b) => a.date.localeCompare(b.date));

  for (const session of ordered) {
    if (session.bodyweight != null) {
      bodyweights.push({ sessionId: session.id, date: session.date, value: session.bodyweight });
    }
    for (const best of bestResults(session.rows, chartGroup)) {
      const { exerciseId, name, mode, weightBasis, side, loadKind, row } = best;
      if (!charts.has(exerciseId)) charts.set(exerciseId, { exerciseId, name, series: new Map() });
      const chart = charts.get(exerciseId);
      const key = JSON.stringify(chartGroup(row));
      if (!chart.series.has(key)) {
        chart.series.set(key, { key, mode, weightBasis, side, loadKind, unit: chartWeightUnit(row), points: [], ...(row.exercise.loadEquipment ? { equipmentId: row.exercise.loadEquipment.id } : {}) });
      }
      chart.series.get(key).points.push({
        sessionId: session.id, date: session.date, row, isPR: records.get(session.id).has(row.id),
      });
    }
  }

  const result = [...charts.values()].map(chart => {
    const series = [...chart.series.values()];
    // 各側共用座標單位。額外負重全部為零才畫主要值，有輔助或加重就畫 kg。
    const addedWeightModes = new Set(series
      .filter(line => line.weightBasis === 'added' && line.mode !== 'time' &&
        line.points.some(point => (point.row.actual.weight ?? 0) !== 0))
      .map(line => line.mode));
    for (const line of series) {
      if (line.weightBasis === 'added') line.loadKind = addedWeightModes.has(line.mode) ? 'weighted' : 'bodyweight';
      const weighted = line.loadKind === 'weighted';
      if (!weighted) line.unit = UNITS[line.mode];
      for (const point of line.points) {
        point.value = line.unit === 'lb' ? point.row.actual.weightLb : weighted ? (point.row.actual.weight ?? 0) : point.row.actual.value;
      }
      Object.assign(line, pointRange(line.points));
    }
    return { ...chart, series };
  });
  if (bodyweights.length) {
    result.unshift({ kind: 'bodyweight', name: '體重', series: [
      { unit: 'kg', points: bodyweights, ...pointRange(bodyweights) },
    ] });
  }
  return result;
}

export function historyChartCandidates(state, nameOf = move => move.name) {
  const byId = new Map(historyCharts(state.sessions).map(chart => [chart.exerciseId, chart]));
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
