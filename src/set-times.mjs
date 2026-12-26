import { effectiveRest, groupMembership, isMainRow } from './training-groups.mjs';

// 練完才一次補勾的組會只差幾秒；隔太久多半是中途離開。兩種都不算組間間隔。
const MIN_GAP = 20, MAX_GAP = 30 * 60;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// 由每組打 ✓ 的時刻推算，不是純休息：
// gap 是上一組最後一個 ✓ 到下一組第一個 ✓ 的中位數，中間夾了別的動作就不算；
// seconds 是這張卡花的時間，把相鄰兩個 ✓ 之間的時間算給後面那一組，所以各卡加起來等於整場時長。
export function setTimes(session) {
  const checks = session.rows.filter(row => row.confirmed && Number.isFinite(Date.parse(row.confirmedAt)))
    .map(row => ({ row, time: Date.parse(row.confirmedAt) / 1000 })).sort((a, b) => a.time - b.time);
  const groups = groupMembership(session.plannedItems ?? []);
  const restOf = row => {
    const { grouped, set } = effectiveRest(session.plannedItems?.find(item => item.id === row.itemId), row.exercise, groups.get(row.itemId));
    return { grouped, rest: set };
  };
  const items = new Map();
  for (const [index, { row, time }] of checks.entries()) {
    if (!items.has(row.itemId)) items.set(row.itemId, { itemId: row.itemId, exercise: row.exercise, ...restOf(row), seconds: 0, gaps: [] });
    const item = items.get(row.itemId), before = checks[index - 1];
    if (!before) continue;
    const gap = time - before.time;
    item.seconds += gap;
    if (before.row.itemId === row.itemId && before.row.setId !== row.setId && isMainRow(row) && !row.warmup && !before.row.warmup
      && gap >= MIN_GAP && gap <= MAX_GAP) item.gaps.push(gap);
  }
  return [...items.values()].map(({ gaps, ...item }) => ({ ...item, gap: gaps.length && !item.grouped ? Math.round(median(gaps)) : null, count: gaps.length }));
}

export const hasSetTimes = times => times.some(item => item.gap !== null);
export const clockText = seconds => `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;
