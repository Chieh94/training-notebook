// P320：兩個分頁各自改過時的三方合併。base 是這一頁上次看到的資料，theirs 是資料庫現況，mine 是這一頁要存的。
// 只有一邊改就採用那一邊；同一筆兩邊都改且不同時列為衝突，由使用者選，不自動取捨。

import { livePrograms, normalizePlans, planList } from './plans.mjs';

export function sameData(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && sameData(left[key], right[key]));
}
const byId = list => new Map(list.map(entry => [entry.id, entry]));

function referencedIds(state) {
  const exercises = new Set(), programs = livePrograms(state);
  for (const program of state.programs) for (const day of program.days) for (const item of day.items) exercises.add(item.exerciseId);
  for (const session of state.sessions) {
    programs.add(session.programId);
    for (const item of session.plannedItems) exercises.add(item.exercise.id);
    for (const row of session.rows) exercises.add(row.exercise.id);
  }
  for (const move of state.archive?.exercises ?? []) exercises.add(move.id);
  return { exercises, programs };
}

// accepted 是使用者看過並選「用這一頁的」的衝突；另一邊之後又變了就要重新詢問。
export function mergeStates(base, theirs, mine, accepted = []) {
  const conflicts = [];
  const pick = (kind, id, before, their, my) => {
    if (sameData(my, before)) return their;
    if (sameData(their, before) || sameData(their, my)) return my;
    const known = accepted.some(entry => entry.kind === kind && entry.id === id && sameData(entry.theirs, their));
    if (!known) conflicts.push({ kind, id, mine: my, theirs: their });
    return my;
  };
  const list = (kind, key) => {
    const before = byId(base[key]), their = byId(theirs[key]), my = byId(mine[key]);
    return [...new Set([...their.keys(), ...my.keys(), ...before.keys()])]
      .map(id => pick(kind, id, before.get(id), their.get(id), my.get(id))).filter(Boolean);
  };
  const profile = {};
  for (const key of new Set([...Object.keys(theirs.profile), ...Object.keys(mine.profile), ...Object.keys(base.profile)])) {
    // 操作類成就只會增加，兩邊都留，日期取較早的。
    if (key === 'achievements') {
      const [their, my] = [theirs, mine].map(state => state.profile.achievements ?? {});
      profile[key] = { ...their, ...my };
      for (const id of Object.keys(their)) if (their[id] < profile[key][id]) profile[key][id] = their[id];
      continue;
    }
    const value = pick('profile', key, base.profile[key], theirs.profile[key], mine.profile[key]);
    if (value !== undefined) profile[key] = value;
  }
  const merged = {
    ...mine, schemaVersion: Math.max(theirs.schemaVersion, mine.schemaVersion), profile,
    bodyweights: list('bodyweight', 'bodyweights'), exercises: list('exercise', 'exercises'),
    programs: list('program', 'programs'), sessions: list('session', 'sessions'),
    currentProgramId: pick('program', null, base.currentProgramId, theirs.currentProgramId, mine.currentProgramId),
  };
  const archive = pick('archive', null, base.archive, theirs.archive, mine.archive);
  if (archive === undefined) delete merged.archive;
  else merged.archive = archive;
  if (theirs.plans || mine.plans) {
    const [before, their, my] = [base, theirs, mine].map(state => byId(state.plans ?? planList(state)));
    merged.plans = [...new Set([...before.keys(), ...their.keys(), ...my.keys()])]
      .map(id => pick('program', id, before.get(id), their.get(id), my.get(id))).filter(Boolean);
  }
  // 一邊刪掉的動作或課表版本，另一邊的新紀錄仍在用時留著。
  const used = referencedIds(merged);
  for (const key of ['exercises', 'programs']) {
    const present = byId(merged[key]);
    for (const entry of [...theirs[key], ...mine[key]]) {
      if (!used[key].has(entry.id) || present.has(entry.id)) continue;
      merged[key].push(entry);
      present.set(entry.id, entry);
    }
  }
  // 排程看最後一次計次；兩邊都動過時以新記下的那一場為準，沒有就取清單最後一場。
  const sessions = byId(merged.sessions), earlier = byId(base.sessions);
  const last = [mine, theirs].find(state => state.progress.lastSessionId && sessions.has(state.progress.lastSessionId) && !earlier.has(state.progress.lastSessionId))
    ?? (sameData(mine.progress, base.progress) ? theirs : mine);
  merged.progress = last.progress;
  if (!sessions.has(last.progress.lastSessionId)) {
    const latest = merged.sessions.at(-1);
    merged.progress = { lastDay: latest?.day ?? null, lastSessionId: latest?.id ?? null };
  }
  return { state: normalizePlans(merged), conflicts };
}
