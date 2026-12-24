import { t } from './i18n.mjs';
import { exerciseNames } from './i18n-exercises.mjs';

// id 隨動作固定，名單順序只決定補進清單時的顯示順序。
const library = [
  ['胸', [
    ['library-chest-01', '槓鈴臥推', 'barbell'],
    ['library-chest-02', '上斜槓鈴臥推', 'barbell'],
    ['library-chest-03', '暫停臥推', 'barbell'],
    ['library-chest-04', '地板臥推', 'barbell'],
    ['library-chest-05', '下斜槓鈴臥推', 'barbell'],
    ['library-chest-06', '啞鈴臥推', 'dumbbell'],
    ['library-chest-07', '上斜啞鈴臥推', 'dumbbell'],
    ['library-chest-08', '啞鈴飛鳥', 'dumbbell'],
    ['library-chest-09', '雙槓撐體（胸）', 'added'],
    ['library-chest-10', '伏地挺身', 'added'],
    ['library-chest-11', '史密斯上斜臥推', 'machine'],
    ['library-chest-12', '機械坐姿推胸', 'machine'],
    ['library-chest-13', '蝴蝶機夾胸', 'machine'],
    ['library-chest-14', '滑輪夾胸（高到低）', 'machine'],
    ['library-chest-15', '低滑輪上胸夾胸', 'machine'],
  ]],
  ['背', [
    ['library-back-01', '引體向上', 'added'],
    ['library-back-02', '反手引體向上', 'added'],
    ['library-back-03', '反向划船', 'added'],
    ['library-back-04', '槓鈴划船', 'barbell'],
    ['library-back-05', '潘德雷划船', 'barbell'],
    ['library-back-06', 'T 槓划船', 'barbell'],
    ['library-back-07', '架上拉', 'barbell'],
    ['library-back-08', '胸靠划船', 'dumbbell'],
    ['library-back-09', '單手啞鈴划船', 'dumbbell', 'reps', true],
    ['library-back-10', '滑輪下拉', 'machine'],
    ['library-back-11', '窄握滑輪下拉', 'machine'],
    ['library-back-12', '單手滑輪下拉', 'machine', 'reps', true],
    ['library-back-13', '坐姿滑輪划船', 'machine'],
    ['library-back-14', '機械划船', 'machine'],
    ['library-back-15', '直臂滑輪下壓', 'machine'],
  ]],
  ['肩', [
    ['library-shoulders-01', '槓鈴站姿肩推', 'barbell'],
    ['library-shoulders-02', '借力推舉', 'barbell'],
    ['library-shoulders-03', '寬握直立划船', 'barbell'],
    ['library-shoulders-04', '地雷管推舉', 'barbell', 'reps', true],
    ['library-shoulders-05', '坐姿啞鈴肩推', 'dumbbell'],
    ['library-shoulders-06', '阿諾推舉', 'dumbbell'],
    ['library-shoulders-07', '半跪單手啞鈴肩推', 'dumbbell', 'reps', true],
    ['library-shoulders-08', '啞鈴側平舉', 'dumbbell'],
    ['library-shoulders-09', '啞鈴俯身反向飛鳥', 'dumbbell'],
    ['library-shoulders-10', '上斜俯臥 Y 舉', 'dumbbell'],
    ['library-shoulders-11', '機械肩推', 'machine'],
    ['library-shoulders-12', '機械側平舉', 'machine'],
    ['library-shoulders-13', '滑輪側平舉', 'machine', 'reps', true],
    ['library-shoulders-14', '反向蝴蝶機', 'machine'],
    ['library-shoulders-15', '臉拉', 'machine'],
  ]],
  ['二頭', [
    ['library-biceps-01', '槓鈴彎舉', 'barbell'],
    ['library-biceps-02', 'EZ 槓彎舉', 'barbell'],
    ['library-biceps-03', '牧師椅彎舉', 'barbell'],
    ['library-biceps-04', '拖曳彎舉', 'barbell'],
    ['library-biceps-05', '反握彎舉', 'barbell'],
    ['library-biceps-06', '啞鈴交替彎舉', 'dumbbell'],
    ['library-biceps-07', '錘式彎舉', 'dumbbell'],
    ['library-biceps-08', '上斜啞鈴彎舉', 'dumbbell'],
    ['library-biceps-09', '蜘蛛彎舉', 'dumbbell'],
    ['library-biceps-10', '集中彎舉', 'dumbbell', 'reps', true],
    ['library-biceps-11', '單手牧師椅啞鈴彎舉', 'dumbbell', 'reps', true],
    ['library-biceps-12', '滑輪彎舉', 'machine'],
    ['library-biceps-13', '繩索錘式彎舉', 'machine'],
    ['library-biceps-14', '貝氏滑輪彎舉', 'machine', 'reps', true],
    ['library-biceps-15', '機械牧師椅彎舉', 'machine'],
  ]],
  ['三頭', [
    ['library-triceps-01', '窄握臥推', 'barbell'],
    ['library-triceps-02', '仰臥槓鈴臂屈伸', 'barbell'],
    ['library-triceps-03', 'JM 推', 'barbell'],
    ['library-triceps-04', '啞鈴過頭伸展', 'dumbbell'],
    ['library-triceps-05', '上斜仰臥臂屈伸', 'dumbbell'],
    ['library-triceps-06', '單手過頭啞鈴伸展', 'dumbbell', 'reps', true],
    ['library-triceps-07', '啞鈴俯身臂屈伸', 'dumbbell', 'reps', true],
    ['library-triceps-08', '雙槓撐體（三頭）', 'added'],
    ['library-triceps-09', '鑽石伏地挺身', 'added'],
    ['library-triceps-10', '板凳撐體', 'added'],
    ['library-triceps-11', '直槓滑輪下壓', 'machine'],
    ['library-triceps-12', '繩索下壓', 'machine'],
    ['library-triceps-13', '過頭繩索伸展', 'machine'],
    ['library-triceps-14', '單手滑輪下壓', 'machine', 'reps', true],
    ['library-triceps-15', '機械三頭下壓', 'machine'],
  ]],
  ['股四頭', [
    ['library-quads-01', '低背槓深蹲', 'barbell'],
    ['library-quads-02', '高背槓深蹲', 'barbell'],
    ['library-quads-03', '暫停深蹲', 'barbell'],
    ['library-quads-04', '前蹲舉', 'barbell'],
    ['library-quads-05', '安德森前蹲', 'barbell'],
    ['library-quads-06', '澤奇深蹲', 'barbell'],
    ['library-quads-07', '安全槓深蹲', 'barbell'],
    ['library-quads-08', '高腳杯深蹲', 'dumbbell'],
    ['library-quads-09', '走路弓箭步', 'dumbbell'],
    ['library-quads-10', '登階', 'dumbbell', 'reps', true],
    ['library-quads-11', '腿推', 'machine'],
    ['library-quads-12', '哈克深蹲', 'machine'],
    ['library-quads-13', '史密斯深蹲', 'machine'],
    ['library-quads-14', '鐘擺深蹲', 'machine'],
    ['library-quads-15', '腿伸展', 'machine'],
  ]],
  ['膕繩', [
    ['library-hamstrings-01', '羅馬尼亞硬舉', 'barbell'],
    ['library-hamstrings-02', '停頓羅馬尼亞硬舉', 'barbell'],
    ['library-hamstrings-03', '直腿硬舉', 'barbell'],
    ['library-hamstrings-04', '早安式', 'barbell'],
    ['library-hamstrings-05', '啞鈴羅馬尼亞硬舉', 'dumbbell'],
    ['library-hamstrings-06', '單腿羅馬尼亞硬舉', 'dumbbell', 'reps', true],
    ['library-hamstrings-07', '壺鈴擺盪', 'dumbbell'],
    ['library-hamstrings-08', '腿彎舉', 'machine'],
    ['library-hamstrings-09', '坐姿腿彎舉', 'machine'],
    ['library-hamstrings-10', '俯臥腿彎舉', 'machine'],
    ['library-hamstrings-11', '單腳腿彎舉', 'machine', 'reps', true],
    ['library-hamstrings-12', '北歐腿彎舉', 'added'],
    ['library-hamstrings-13', '45 度背伸展', 'added'],
    ['library-hamstrings-14', '臀腿抬升', 'added'],
    ['library-hamstrings-15', '瑞士球腿彎舉', 'bodyweight'],
  ]],
  ['臀', [
    ['library-glutes-01', '硬舉', 'barbell'],
    ['library-glutes-02', '停頓硬舉', 'barbell'],
    ['library-glutes-03', '赤字硬舉', 'barbell'],
    ['library-glutes-04', '相撲硬舉', 'barbell'],
    ['library-glutes-05', '六角槓硬舉', 'barbell'],
    ['library-glutes-06', '槓鈴臀推', 'barbell'],
    ['library-glutes-07', '槓鈴臀橋', 'barbell'],
    ['library-glutes-08', '啞鈴保加利亞分腿蹲', 'dumbbell', 'reps', true],
    ['library-glutes-09', '反向弓箭步', 'dumbbell', 'reps', true],
    ['library-glutes-10', '單腿臀推', 'added', 'reps', true],
    ['library-glutes-11', '機械臀推', 'machine'],
    ['library-glutes-12', '滑輪後踢', 'machine', 'reps', true],
    ['library-glutes-13', '髖外展機', 'machine'],
    ['library-glutes-14', '滑輪拉穿', 'machine'],
    ['library-glutes-15', '反向腿舉', 'machine'],
  ]],
  ['小腿', [
    ['library-calves-01', '槓鈴站姿提踵', 'barbell'],
    ['library-calves-02', '單腳啞鈴提踵', 'dumbbell', 'reps', true],
    ['library-calves-03', '站姿提踵機', 'machine'],
    ['library-calves-04', '坐姿提踵', 'machine'],
    ['library-calves-05', '單腳坐姿提踵', 'machine', 'reps', true],
    ['library-calves-06', '腿推機提踵', 'machine'],
    ['library-calves-07', '單腳腿推機提踵', 'machine', 'reps', true],
    ['library-calves-08', '史密斯站姿提踵', 'machine'],
    ['library-calves-09', '哈克機提踵', 'machine'],
    ['library-calves-10', '驢式提踵', 'machine'],
    ['library-calves-11', '階梯提踵', 'added'],
    ['library-calves-12', '脛前肌抬起', 'machine'],
    ['library-calves-13', '踮腳農夫走路', 'dumbbell', 'steps'],
    ['library-calves-14', '跳繩', 'bodyweight', 'time'],
    ['library-calves-15', '原地彈跳', 'bodyweight', 'time'],
  ]],
  ['核心', [
    ['library-core-01', '懸垂屈膝抬腿', 'added'],
    ['library-core-02', '懸垂直腿抬腿', 'added'],
    ['library-core-03', '負重卷腹', 'added'],
    ['library-core-04', '健腹輪', 'bodyweight'],
    ['library-core-05', '死蟲', 'bodyweight'],
    ['library-core-06', '龍旗', 'bodyweight'],
    ['library-core-07', '棒式', 'bodyweight', 'time'],
    ['library-core-08', '側棒式', 'bodyweight', 'time', true],
    ['library-core-09', 'L 坐撐', 'bodyweight', 'time'],
    ['library-core-10', '滑輪卷腹', 'machine'],
    ['library-core-11', '機械卷腹', 'machine'],
    ['library-core-12', '帕洛夫推', 'machine', 'reps', true],
    ['library-core-13', '地雷管旋轉', 'barbell'],
    ['library-core-14', '單手屈肘壺鈴行走', 'dumbbell', 'steps', true],
    ['library-core-15', '手提箱走路', 'dumbbell', 'steps', true],
  ]],
  ['握力／前臂', [
    ['library-forearms-01', '單側農夫走路', 'dumbbell', 'steps', true],
    ['library-forearms-02', '雙手農夫走路', 'dumbbell', 'steps'],
    ['library-forearms-03', '壺鈴倒提走', 'dumbbell', 'steps', true],
    ['library-forearms-04', '懸吊', 'added', 'seconds'],
    ['library-forearms-05', '單手懸吊', 'added', 'seconds', true],
    ['library-forearms-06', '毛巾懸吊', 'added', 'seconds'],
    ['library-forearms-07', '槓鈴靜態握持', 'barbell', 'seconds'],
    ['library-forearms-08', '粗握架上拉', 'barbell'],
    ['library-forearms-09', '捏片', 'dumbbell', 'seconds'],
    ['library-forearms-10', '槓鈴腕彎舉', 'barbell'],
    ['library-forearms-11', '反向腕彎舉', 'barbell'],
    ['library-forearms-12', '啞鈴腕彎舉', 'dumbbell', 'reps', true],
    ['library-forearms-13', '橈側偏舉', 'dumbbell', 'reps', true],
    ['library-forearms-14', '腕滾輪', 'dumbbell'],
    ['library-forearms-15', '握力器', 'bodyweight'],
  ]],
];

// 既有 id 撞名時從 b、c … z、aa、ab 接續，保留既有動作及其引用。
function collisionSuffix(index) {
  let suffix = '';
  for (let n = index; n > 0; n = Math.floor((n - 1) / 26)) {
    suffix = String.fromCharCode(97 + (n - 1) % 26) + suffix;
  }
  return suffix;
}

const gripExercises = [['背', [
  ['library-back-16', '反向划船（正手）', 'bodyweight'],
  ['library-back-17', '反向划船（反手）', 'bodyweight'],
]]];

function appendEntries(exercises, groups, { legacy = false, grip = false } = {}) {
  const result = [...exercises];
  const names = new Set(exercises.map(exercise => exercise.name.trim()));
  const ids = new Set(exercises.map(exercise => exercise.id));
  for (const [muscle, entries] of groups) {
    for (const [fixedId, name, oldBasis, mode = 'reps', unilateral = false] of entries) {
      if (names.has(name)) continue;
      let id = fixedId;
      for (let index = 2; ids.has(id); index++) id = `${fixedId}-${collisionSuffix(index)}`;
      let weightBasis = oldBasis;
      if (!legacy && oldBasis === 'added') weightBasis = fixedId === 'library-core-03' ? 'weighted' : 'bodyweight';
      const move = { id, name, muscle, mode, weightBasis, unilateral, note: '', restSeconds: 180, equipmentOrigin: fixedId };
      if (!legacy) move.trackRack = grip;
      if (grip) move.note = '手肘貼身偏闊背、手肘外張偏上背';
      result.push(move);
      names.add(name);
      ids.add(id);
    }
  }
  return result;
}

const originalNames = new Map([...library, ...gripExercises].flatMap(([, entries]) => entries.map(([id, name]) => [id, name])));
const seedKeys = ['quads-01', 'hamstrings-01', 'glutes-08', 'core-01', 'chest-01', 'back-01', 'chest-07',
  'back-08', 'glutes-01', 'quads-05', 'hamstrings-08', 'forearms-01', 'shoulders-01', 'core-14'];
const seedIds = new Map(seedKeys.map((key, i) => ['exercise-' + (i + 1), 'library-' + key]));
// Phase one used this order before the v1.2 template. Only exact catalogue names have a second identity.
const earlySeeds = new Map([
  ['exercise-2', 'library-quads-05'], ['exercise-3', 'library-shoulders-01'],
  ['exercise-4', 'library-forearms-04'], ['exercise-11', 'library-glutes-01'],
  ['exercise-12', 'library-quads-06'], ['exercise-13', 'library-forearms-01'],
]);

export function isEarlySeedOrigin(id, key) {
  return Boolean(key && earlySeeds.get(id) === key);
}

export function libraryFamilyId(id) {
  const key = seedIds.get(id) ?? id?.replace(/^(library-[a-z]+-\d+)-[a-z]+$/, '$1');
  return originalNames.has(key) ? key : null;
}

const recordedOrigins = new WeakMap();
const restoredHistory = new WeakMap();

function recordOrigin(move) {
  if (!move || move.customLibraryId) return null;
  const current = libraryFamilyId(move.id);
  if (Object.hasOwn(move, 'equipmentOrigin')) {
    const origin = move.equipmentOrigin;
    return origin === current || isEarlySeedOrigin(move.id, origin) ? origin : null;
  }
  const name = move.name?.trim();
  if (current && originalNames.get(current) === name) return current;
  const early = earlySeeds.get(move.id);
  return early && originalNames.get(early) === name ? early : null;
}

export function hasCatalogueName(move) {
  const key = recordOrigin(move);
  return Boolean(key && originalNames.get(key) === move.name);
}

export function displayExerciseName(move, translate = t) {
  return hasCatalogueName(move) ? translate(move.name) : move?.name ?? '';
}

const normalizeSearch = name => name.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").trim();

// 常見的其他說法只用來搜尋；判斷同名動作時不算，仍可自訂同名動作。
const aliasGroups = [
  ['二頭彎舉', move => move.muscle === '二頭' && move.name.endsWith('彎舉')],
  ['三頭下壓', move => ['直槓滑輪下壓', '繩索下壓', '單手滑輪下壓'].includes(move.name)],
  ['RDL', move => move.name.includes('羅馬尼亞硬舉')],
];
const aliases = {
  '槓鈴臥推': '平板臥推 平躺臥推', '啞鈴臥推': '平板啞鈴臥推', '蝴蝶機夾胸': '蝴蝶機 夾胸機', '機械坐姿推胸': '胸推機 推胸機',
  '滑輪下拉': '高位下拉 背闊肌下拉', '坐姿滑輪划船': '坐姿划船', '胸靠划船': '胸托划船', '單手啞鈴划船': '單臂划船',
  '槓鈴站姿肩推': 'OHP 軍式推舉', '啞鈴側平舉': '側舉', '反向蝴蝶機': '後三角飛鳥', '臉拉': '面拉',
  '錘式彎舉': '槌式彎舉', '牧師椅彎舉': '牧師凳彎舉', '低背槓深蹲': '槓鈴深蹲', '高背槓深蹲': '槓鈴深蹲', '前蹲舉': '前蹲 前深蹲',
  '腿推': '腿舉', '腿伸展': '腿屈伸 腿部伸展 腿伸屈', '腿彎舉': '腿後勾', '坐姿腿彎舉': '腿後勾', '俯臥腿彎舉': '腿後勾',
  '啞鈴保加利亞分腿蹲': '保加利亞深蹲', '走路弓箭步': '弓步 跨步蹲', '高腳杯深蹲': '酒杯深蹲', '六角槓硬舉': '六角槓硬拉',
  '硬舉': '硬拉', '髖外展機': '臀外展', '棒式': '平板支撐', '健腹輪': '滾輪', '站姿提踵機': '小腿提踵', '坐姿提踵': '小腿提踵',
};

export function matchesExerciseName(move, query, exact = false) {
  const catalogue = hasCatalogueName(move);
  const names = catalogue ? [move.name, ...exerciseNames[move.name]] : [move.name];
  if (!exact && catalogue) {
    if (aliases[move.name]) names.push(...aliases[move.name].split(' '));
    names.push(...aliasGroups.filter(([, applies]) => applies(move)).flatMap(([words]) => words.split(' ')));
  }
  const target = normalizeSearch(query);
  return names.some(name => exact ? normalizeSearch(name) === target : normalizeSearch(name).includes(target));
}

// 名單裡沒有同名動作時的相近選項：名稱互相包含的在前，其次常見別名，最後是字面接近的。
export function similarExercises(moves, query, limit = 20) {
  const target = normalizeSearch(query);
  if (!target) return [];
  const pairs = text => new Set(Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => text.slice(i, i + 2)));
  const wanted = pairs(target);
  const score = move => {
    const names = (hasCatalogueName(move) ? [move.name, ...exerciseNames[move.name]] : [move.name]).map(normalizeSearch);
    if (names.some(name => name.includes(target) || name.length > 1 && target.includes(name))) return 3;
    if (matchesExerciseName(move, query)) return 2;
    return Math.max(...names.map(name => {
      const own = pairs(name), shared = [...own].filter(pair => wanted.has(pair)).length;
      return own.size && wanted.size ? 2 * shared / (own.size + wanted.size) : 0;
    }));
  };
  return moves.map(move => ({ move, score: score(move) })).filter(entry => entry.score >= 0.5)
    .sort((a, b) => b.score - a.score || a.move.name.length - b.move.name.length).slice(0, limit).map(entry => entry.move);
}

function historicalIds(sessions) {
  if (!Array.isArray(sessions)) return;
  if (!recordedOrigins.has(sessions)) {
    const ids = new Map();
    function remember(move) {
      const key = recordOrigin(move);
      if (!key) return;
      if (!ids.has(move.id)) ids.set(move.id, new Set());
      ids.get(move.id).add(key);
    }
    for (const session of sessions) {
      for (const item of Array.isArray(session?.plannedItems) ? session.plannedItems : []) remember(item?.exercise);
      for (const row of Array.isArray(session?.rows) ? session.rows : []) remember(row?.exercise);
    }
    recordedOrigins.set(sessions, ids);
  }
  return recordedOrigins.get(sessions);
}

// Array-only callers can use a restored catalogue without writing inferred identity to the backup.
export function rememberLibraryHistory(state) {
  restoredHistory.set(state.exercises, historicalIds(state.sessions));
}

function hasOriginEvidence(entry, key, history) {
  return !entry.customLibraryId && (libraryFamilyId(entry.id) === key || isEarlySeedOrigin(entry.id, key)) &&
    (recordOrigin(entry) === key || !Object.hasOwn(entry, 'equipmentOrigin') && history?.get(entry.id)?.has(key));
}

function familyOwner(move, key, entries, history) {
  if (!entries) return hasOriginEvidence(move, key, history) ? key : undefined;
  let owner;
  for (const entry of entries) {
    if (!hasOriginEvidence(entry, key, history)) continue;
    if (owner !== undefined) return undefined;
    owner = entry.id;
  }
  if (owner === undefined) return undefined;
  return owner === move.id ? key : null;
}

// A key identifies a unique built-in. null is a custom movement; undefined is an unresolved family.
export function equipmentIdentity(move, catalog) {
  const key = libraryFamilyId(move.id);
  if (!key || move.customLibraryId) return null;
  const entries = catalog?.exercises ?? catalog;
  const current = entries?.find(other => other.id === move.id);
  const entry = Object.hasOwn(move, 'equipmentOrigin') ? move : current ?? move;
  if (entry.customLibraryId) return null;
  const history = catalog?.sessions ? historicalIds(catalog.sessions) : restoredHistory.get(entries);
  if (Object.hasOwn(entry, 'equipmentOrigin')) {
    const origin = recordOrigin(entry);
    if (!origin || entries?.some(other => other.id !== move.id && hasOriginEvidence(other, origin, history))) return undefined;
    return origin;
  }
  const standard = familyOwner(entry, key, entries, history);
  const early = earlySeeds.get(move.id);
  if (!early) return standard;
  if (hasOriginEvidence(entry, key, history) && hasOriginEvidence(entry, early, history)) return undefined;
  const legacy = familyOwner(entry, early, entries, history);
  if (standard || legacy) return standard || legacy;
  return standard === null && legacy === null ? null : undefined;
}

// Manual confirmation is offered only for an unclaimed family without contradicting recorded evidence.
export function unclaimedLibraryOrigins(move, state) {
  if (equipmentIdentity(move, state) !== undefined) return [];
  const history = historicalIds(state.sessions);
  const keys = [libraryFamilyId(move.id), earlySeeds.get(move.id)].filter(Boolean);
  if (keys.some(key => hasOriginEvidence(move, key, history))) return [];
  return keys.filter(key => !state.exercises.some(entry => hasOriginEvidence(entry, key, history)))
    .map(key => ({ key, name: originalNames.get(key) }));
}

export function appendGripExercises(exercises) {
  return appendEntries(exercises, gripExercises, { grip: true });
}

export function appendLibraryExercises(exercises, { legacy = false } = {}) {
  const original = appendEntries(exercises, library, { legacy });
  return legacy ? original : appendGripExercises(original);
}
