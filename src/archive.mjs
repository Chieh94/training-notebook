// P312：一年以前的訓練只留每週摘要。這個模組只處理儲存格式，不依賴其他模組。
//
// state.archive = {
//   before: 'YYYY-MM-DD',          // 這個週一之前（不含）且已結束的訓練已封存
//   exercises: [動作快照],          // 去重後的動作快照，組以 x 指向
//   lines: [折線資訊],              // { exerciseId, name, key, mode, weightBasis, side, loadKind, unit, volume, equipmentId? }
//   points: [每週一點],             // { l, date, value, highest?, volume?, reps?, sets?, isPR, row: 封存組 }
//   records: [封存組],              // 各比較口徑的歷來最佳（原始組）
//   bodyweights: [{ date, value }], // 每週最後一次訓練時的體重
//   strength?: [{ l, date, row }],  // 各折線推估力量創新高的組，段位與三大項總和才不會因封存下降（格式 33 起）
//   count?: 場數,                   // 已封存幾場（格式 29 起）
//   achievements?: { dates, pr, full, streak, volume, best }, // 已拿到的成就日期與累積數（格式 31 起，volume 是 32 起，best 是 33 起，見 achievements.mjs）
// }
// 封存組 = { x, side, actual }

const EMPTY_TARGET = Object.freeze({ value: null, weight: null, rpe: null });
const EMPTY = Object.freeze({ points: [], records: [], bodyweights: [], strength: [] });
const cache = new WeakMap();

function expandRow(row, exercises, id) {
  return {
    id, itemId: 'archive', setId: id, side: row.side, exercise: structuredClone(exercises[row.x]),
    target: { ...EMPTY_TARGET }, actual: structuredClone(row.actual),
    confirmed: true, confirmedAt: null, warmup: false, added: false, plannedWarmup: false, failed: false,
  };
}

export function expandArchive(archive) {
  if (!archive) return EMPTY;
  if (cache.has(archive)) return cache.get(archive);
  const { exercises, lines } = archive;
  const result = {
    points: archive.points.map((entry, index) => {
      const { exerciseId, name, ...line } = lines[entry.l];
      const { l, row, ...values } = entry;
      return { exerciseId, name, line: structuredClone(line), point: {
        ...values, sessionId: `archive-${entry.date}`, archived: true, rows: [],
        row: expandRow(row, exercises, `archive-point-${index}`),
      } };
    }),
    records: archive.records.map((row, index) => expandRow(row, exercises, `archive-record-${index}`)),
    bodyweights: archive.bodyweights.map(entry => ({ ...entry })),
    strength: (archive.strength ?? []).map(({ l, date, row }, index) => {
      const { exerciseId, name, ...line } = lines[l];
      return { exerciseId, name, line: structuredClone(line), date, row: expandRow(row, exercises, `archive-strength-${index}`) };
    }),
  };
  cache.set(archive, result);
  return result;
}

// 格式 29 之前封存的資料沒有場數，用摘要裡留下的日期數。
export const archivedCount = archive => archive ? archive.count ?? new Set(archive.points.map(point => point.date)).size : 0;

export const archivedRecordRows = state => expandArchive(state?.archive).records;

// 把展開後的內容存回精簡格式；動作快照與折線資訊各只存一份。
export function packArchive(before, { points, records, bodyweights, count, strength }) {
  const exercises = [], exerciseIndex = new Map();
  const lines = [], lineIndex = new Map();
  const ref = move => {
    const key = JSON.stringify(move);
    if (!exerciseIndex.has(key)) { exerciseIndex.set(key, exercises.length); exercises.push(structuredClone(move)); }
    return exerciseIndex.get(key);
  };
  const slim = row => ({ x: ref(row.exercise), side: row.side ?? null, actual: structuredClone(row.actual) });
  const lineRef = ({ exerciseId, name, line }) => {
    const meta = { exerciseId, name, ...line };
    const key = JSON.stringify(meta);
    if (!lineIndex.has(key)) { lineIndex.set(key, lines.length); lines.push(structuredClone(meta)); }
    return lineIndex.get(key);
  };
  const packedPoints = points.map(source => {
    const { line, point } = source;
    const entry = { l: lineRef(source), date: point.date, value: point.value, isPR: Boolean(point.isPR) };
    if (line.volume) Object.assign(entry, { highest: point.highest, volume: point.volume, reps: point.reps, sets: point.sets ?? point.rows.length });
    entry.row = slim(point.row);
    return entry;
  });
  const packedStrength = strength.map(entry => ({ l: lineRef(entry), date: entry.date, row: slim(entry.row) }));
  return { before, exercises, lines, points: packedPoints, records: records.map(slim), bodyweights: bodyweights.map(({ date, value }) => ({ date, value })), count, strength: packedStrength };
}
