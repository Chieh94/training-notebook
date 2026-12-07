import { personalRecords, statistics, UNITS } from './core.mjs';

function pointRange(points) {
  let min = Infinity, max = -Infinity;
  for (const { value } of points) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { min, max };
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
    for (const best of statistics([session]).best) {
      const { exerciseId, name, mode, weightBasis, side, loadKind, row } = best;
      if (!charts.has(exerciseId)) charts.set(exerciseId, { exerciseId, name, series: new Map() });
      const chart = charts.get(exerciseId);
      const pounds = (row.exercise.loadEquipment || ['weighted', 'assisted'].includes(weightBasis)) && row.actual.inputWeightBasis === weightBasis && row.actual.weightUnit === 'lb';
      const key = JSON.stringify(pounds ? [exerciseId, mode, weightBasis, side, 'lb'] : [exerciseId, mode, weightBasis, side]);
      if (!chart.series.has(key)) {
        chart.series.set(key, { key, mode, weightBasis, side, loadKind, points: [], ...(pounds ? {unit:'lb'} : {}) });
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
      line.unit = weighted ? line.unit ?? 'kg' : UNITS[line.mode];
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

const featuredNames = ['槓鈴臥推', '低背槓深蹲', '硬舉', '槓鈴站姿肩推', '引體向上'];

export function featuredHistoryCharts(state) {
  const byId = new Map(historyCharts(state.sessions).map(chart => [chart.exerciseId, chart]));
  return featuredNames.flatMap(name => state.exercises
    .filter(move => move.name === name && byId.has(move.id))
    .map(move => ({ ...byId.get(move.id), name: move.name })));
}
