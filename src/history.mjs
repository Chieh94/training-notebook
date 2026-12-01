import { statistics, UNITS } from './core.mjs';

// 每次訓練沿用 E9／G6 的最佳組，只轉換成圖表資料，不更動統計或原始記錄。
export function historyCharts(sessions) {
  const charts = new Map();
  const ordered = sessions
    .map((session, index) => ({ session, index }))
    .filter(({ session }) => session.counted)
    .sort((a, b) => a.session.date.localeCompare(b.session.date) || a.index - b.index);

  for (const { session } of ordered) {
    for (const best of statistics([session]).best) {
      const { exerciseId, name, mode, weightBasis, side, loadKind, row } = best;
      if (!charts.has(exerciseId)) charts.set(exerciseId, { exerciseId, name, series: new Map() });
      const chart = charts.get(exerciseId);
      const key = JSON.stringify([exerciseId, mode, weightBasis, side]);
      if (!chart.series.has(key)) {
        chart.series.set(key, { key, mode, weightBasis, side, loadKind, points: [] });
      }
      chart.series.get(key).points.push({ sessionId: session.id, date: session.date, row });
    }
  }

  return [...charts.values()].map(chart => {
    const series = [...chart.series.values()];
    // 各側共用座標單位。額外負重全部為零才畫主要值，有輔助或加重就畫 kg。
    const addedWeightModes = new Set(series
      .filter(line => line.weightBasis === 'added' && line.mode !== 'time' &&
        line.points.some(point => (point.row.actual.weight ?? 0) !== 0))
      .map(line => line.mode));
    for (const line of series) {
      if (line.weightBasis === 'added') line.loadKind = addedWeightModes.has(line.mode) ? 'weighted' : 'bodyweight';
      const weighted = line.loadKind === 'weighted';
      line.unit = weighted ? 'kg' : UNITS[line.mode];
      line.min = Infinity;
      line.max = -Infinity;
      for (const point of line.points) {
        point.value = weighted ? (point.row.actual.weight ?? 0) : point.row.actual.value;
        line.min = Math.min(line.min, point.value);
        line.max = Math.max(line.max, point.value);
      }
    }
    return { ...chart, series };
  });
}
