import { addDays, allRecords, bestResults, bodyweightPoints, countedByDate, formatRow, statistics, weekStart } from './core.mjs';
import { inputWeightUnit, interpretedRow, rowMode } from './card-measures.mjs';
import { ESTIMATE_MAX_REPS, bestEstimate, bodyweightLookup } from './estimate.mjs';
import { isMainRow } from './training-groups.mjs';
import { clockText, setTimes } from './set-times.mjs';
import { targetSummary, targetText } from './lift-targets.mjs';
import { weightBasisLabel } from './plan-equipment.mjs';

// 0 是全部紀錄。
export const REVIEW_WEEKS = [4, 8, 12, 0];
export const reviewStart = (weeks, today) => weeks ? addDays(weekStart(today), -7 * (weeks - 1)) : '';

// 同一動作換了記錄方式、器材或單位就分開列；左右側合併，取較好的一側。
function lineKey(row) {
  const { id, weightBasis, loadEquipment } = row.exercise;
  return JSON.stringify([id, rowMode(row), weightBasis, loadEquipment?.id ?? null, inputWeightUnit(row.exercise, row.actual)]);
}

// 只列實際數字：期間內第一次與最後一次的最佳組、PR 組數、各肌群平均每週組數。
export function longReview(state, { weeks, today, featured = [] }) {
  const thisWeek = weekStart(today), lower = reviewStart(weeks, today);
  const sessions = countedByDate(state.sessions.filter(session => session.date >= lower && session.date <= today));
  const start = lower || sessions[0]?.date || today, bodyweightAt = bodyweightLookup(bodyweightPoints(state));
  const records = allRecords(state);
  const lines = new Map(), rests = new Map();
  for (const session of sessions) {
    const rows = session.rows.map(interpretedRow);
    for (const { row } of bestResults(rows, row => [lineKey(row)])) {
      const key = lineKey(row);
      if (!lines.has(key)) lines.set(key, { exercise: row.exercise, first: null, last: null, sessions: 0, prs: 0, estimates: [] });
      const line = lines.get(key), entry = { date: session.date, row };
      if (line.first) line.last = entry; else line.first = entry;
      line.exercise = row.exercise;
      line.sessions++;
    }
    const byLine = new Map();
    for (const row of rows) byLine.set(lineKey(row), [...(byLine.get(lineKey(row)) ?? []), row]);
    for (const [key, own] of byLine) {
      const best = bestEstimate(own, bodyweightAt(session.date));
      if (best && lines.has(key)) lines.get(key).estimates.push({ ...best, date: session.date });
    }
    for (const { exercise, rest, gap } of setTimes(session)) {
      if (gap === null) continue;
      if (!rests.has(exercise.id)) rests.set(exercise.id, { exercise, first: null, last: null, sessions: 0 });
      const line = rests.get(exercise.id);
      if (line.first === null) line.first = gap; else line.last = gap;
      Object.assign(line, { exercise, rest, sessions: line.sessions + 1 });
    }
    const marked = records.get(session.id);
    // 左右各一筆的組只算一次。
    const sets = new Map();
    for (const row of rows) if (isMainRow(row) && marked?.has(row.id)) sets.set(JSON.stringify([row.itemId, row.setId]), lineKey(row));
    for (const key of sets.values()) lines.get(key).prs++;
  }
  const rank = line => { const index = featured.indexOf(line.exercise.id); return index < 0 ? featured.length : index; };
  const ranked = entries => [...entries.values()].sort((a, b) => rank(a) - rank(b) || b.sessions - a.sessions)
    .map(line => ({ ...line, featured: featured.includes(line.exercise.id) }));
  const moves = ranked(lines), times = ranked(rests);

  // 本週還沒練完，只用完整的週；期間內還沒開始記錄的週也不算。
  const full = sessions.filter(session => session.date < thisWeek);
  const from = full.length ? weekStart(full[0].date) : null;
  let fullWeeks = 0;
  for (let week = from; week && week < thisWeek; week = addDays(week, 7)) fullWeeks++;
  const muscles = fullWeeks ? statistics(full).muscles.filter(entry => entry.sets)
    .map(entry => ({ muscle: entry.muscle, average: Math.round(entry.sets / fullWeeks * 10) / 10 }))
    .sort((a, b) => b.average - a.average) : [];
  return { weeks, start, end: today, archived: !weeks && Boolean(state.archive), count: sessions.length, moves, times, fullWeeks, muscles, targets: targetSummary(state) };
}

const cell = value => String(value).replace(/\|/g, '\\|').replace(/\s*[\r\n]+\s*/g, ' ');
const estimate = entry => entry ? `${entry.value} ${entry.unit}（${entry.date}）` : '—';
const result = entry => entry ? `${formatRow(entry.row)}（${entry.date}）` : '—';

export function reviewMarkdown(review) {
  const lines = [`# 訓練回顧：${review.weeks ? `最近 ${review.weeks} 週` : '全部紀錄'}`, '', `${review.start}～${review.end}，共 ${review.count} 次訓練。${review.archived ? '一年前已封存成每週摘要的訓練不含在內。' : ''}`, ''];
  if (review.moves.length) {
    lines.push('## 各動作', '', '期初與期末是期間內第一次與最後一次訓練的最佳組。', '',
      `推估 PR 是用當次訓練推估的單次最大重量（1RM），不是實際做到的重量：最多次數＝次數＋（10 − RPE），RPE 留白當作做到力竭；1RM＝重量 × 36 ÷（37 − 最多次數），取當次最高的一組。超過 ${ESTIMATE_MAX_REPS} 次不推估；額外負重連體重一起算，再扣回體重。`, '',
      '| 動作 | 期初 | 期末 | 推估 PR 期初 | 推估 PR 期末 | 次數 | PR 組數 |', '|---|---|---|---:|---:|---:|---:|');
    for (const line of review.moves) lines.push(`| ${cell(line.exercise.name)}（${weightBasisLabel(line.exercise)}） | ${cell(result(line.first))} | ${cell(result(line.last))} | ${estimate(line.estimates[0])} | ${estimate(line.estimates.slice(1).at(-1))} | ${line.sessions} | ${line.prs} |`);
    lines.push('');
  }
  if (review.targets.length) {
    lines.push('## 目標重量', '', '目標由使用者自己填；達成＝設定當天起，有一組正式組的重量與次數都做到（輔助重量越低越好，徒手只看單組次數）。', '', '| 動作 | 目標 | 設定日 | 達成日 |', '|---|---:|---|---|');
    for (const { name, lines: series, done, active, reached } of review.targets) for (const target of [...done, ...(active ? [{ ...active, doneAt: reached?.date }] : [])]) {
      lines.push(`| ${cell(name)}（${weightBasisLabel(series[0].points.at(-1).row.exercise)}） | ${targetText(target)} | ${target.setAt} | ${target.doneAt ?? '尚未'} |`);
    }
    lines.push('');
  }
  if (review.times.length) {
    lines.push('## 組間時間', '', '打 ✓ 到下一個 ✓ 的時間，取每場中位數；含做下一組的時間，不是純休息。', '', '| 動作 | 設定休息 | 期初 | 期末 |', '|---|---:|---:|---:|');
    for (const line of review.times) lines.push(`| ${cell(line.exercise.name)} | ${line.rest === null ? '—' : clockText(line.rest)} | ${clockText(line.first)} | ${line.last === null ? '—' : clockText(line.last)} |`);
    lines.push('');
  }
  if (review.muscles.length) {
    lines.push('## 各肌群平均每週組數', '', `以 ${review.fullWeeks} 個完整的週計算，不含本週；只算主要肌群。`, '', '| 肌群 | 每週平均組數 |', '|---|---:|');
    for (const entry of review.muscles) lines.push(`| ${entry.muscle} | ${entry.average} |`);
    lines.push('');
  }
  return lines.join('\n');
}
