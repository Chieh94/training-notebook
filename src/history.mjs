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
      const key = JSON.stringify([exerciseId, mode, weightBasis, side, loadKind]);
      const value = loadKind === 'weighted' ? row.actual.weight : row.actual.value;
      if (!chart.series.has(key)) {
        chart.series.set(key, {
          key, mode, weightBasis, side, loadKind,
          unit: loadKind === 'weighted' ? 'kg' : UNITS[mode],
          points: [], min: value, max: value,
        });
      }
      const series = chart.series.get(key);
      series.points.push({ sessionId: session.id, date: session.date, value, row });
      series.min = Math.min(series.min, value);
      series.max = Math.max(series.max, value);
    }
  }

  return [...charts.values()].map(chart => ({ ...chart, series: [...chart.series.values()] }));
}
