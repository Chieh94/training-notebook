import { displayExerciseName } from './library.mjs';
import { t } from './i18n.mjs';

export const TRAINING_GROUP_VERSION = 18;
export const groupKeys = ['group', 'transitionSeconds', 'roundRestSeconds'];
export const isMainRow = row => !Object.hasOwn(row, 'dropOf');
// 這次改做別的動作：原本沒做的計畫列留著並指向改做的項目，改做的列取代它們成為計畫組。
export const isReplaced = row => Object.hasOwn(row, 'replacedBy');
export const isSwapped = row => Object.hasOwn(row, 'replaces');
export const isPlannedRow = row => !row.added || isSwapped(row);
export const validSeconds = value => Number.isSafeInteger(value) && value >= 0;
export const validDropCount = value => Number.isInteger(value) && value >= 0 && value <= 3;
export const dropsOf = (rows, id) => rows.filter(row => row.dropOf === id).sort((a, b) => a.dropIndex - b.dropIndex);

export function dropsByParent(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (isMainRow(row)) continue;
    if (!groups.has(row.dropOf)) groups.set(row.dropOf, []);
    groups.get(row.dropOf).push(row);
  }
  for (const chain of groups.values()) chain.sort((a, b) => a.dropIndex - b.dropIndex);
  return groups;
}

export function groupFields(item) {
  return Object.fromEntries(groupKeys.filter(key => Object.hasOwn(item, key)).map(key => [key, item[key]]));
}

function groupRuns(items) {
  const runs = [];
  for (const [index, item] of items.entries()) {
    if (!item.group) continue;
    const last = runs.at(-1);
    if (index > 0 && items[index - 1].group === item.group) last.push(item);
    else runs.push([item]);
  }
  return runs;
}

function groupLetter(index) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}

export function groupMembership(items) {
  const result = new Map();
  for (const [index, members] of groupRuns(items).entries()) {
    const letter = groupLetter(index), head = members[0];
    const name = members.length === 2 ? '超級組' : members.length === 3 ? '三連組' : '循環';
    members.forEach((item, i) => result.set(item.id, { head, members, name, letter, prefix: letter + (i + 1) }));
  }
  return result;
}

export function validGroups(items) {
  const seen = new Set();
  for (const item of items) {
    if (!Object.hasOwn(item, 'group')) {
      if (Object.hasOwn(item, 'transitionSeconds') || Object.hasOwn(item, 'roundRestSeconds')) return false;
    } else if (typeof item.group !== 'string' || !item.group.trim()) return false;
  }
  for (const [head, ...others] of groupRuns(items)) {
    if (!others.length || seen.has(head.group) || !validSeconds(head.transitionSeconds) || !validSeconds(head.roundRestSeconds)) return false;
    if (others.some(item => Object.hasOwn(item, 'transitionSeconds') || Object.hasOwn(item, 'roundRestSeconds'))) return false;
    seen.add(head.group);
  }
  return true;
}

function newGroupId(items) {
  const used = new Set(items.map(item => item.group));
  let n = 1;
  while (used.has('group-' + n)) n++;
  return 'group-' + n;
}

function groupSettings(items) {
  return new Map(items.filter(item => item.group && Object.hasOwn(item, 'transitionSeconds'))
    .map(item => [item.group, { transitionSeconds: item.transitionSeconds, roundRestSeconds: item.roundRestSeconds }]));
}

export function clearGroup(item) {
  for (const key of groupKeys) delete item[key];
}

export function insertBeforeGroup(items, card, companion) {
  const index = card.group ? items.findIndex(item => item.group === card.group) : items.indexOf(card);
  items.splice(index, 0, companion);
}

// A gap can split a group into two independent runs. Both inherit the old clock settings.
function rebuildGroups(items, settings) {
  const seen = new Set();
  for (const members of groupRuns(items)) {
    const original = members[0].group;
    const group = seen.has(original) ? newGroupId(items) : original;
    for (const item of members) {
      clearGroup(item);
      if (members.length > 1) item.group = group;
    }
    if (members.length > 1) {
      Object.assign(members[0], settings.get(original));
      seen.add(original);
    }
  }
}

export function linkNext(items, index, defaultRoundSeconds) {
  const left = items[index], right = items[index + 1];
  if (!left || !right || (left.group && left.group === right.group)) return;
  const settings = groupSettings(items), rightGroup = right.group;
  const group = left.group ?? rightGroup ?? newGroupId(items);
  if (!settings.has(group)) settings.set(group, { transitionSeconds: 0, roundRestSeconds: defaultRoundSeconds });
  if (rightGroup) for (const item of items) if (item.group === rightGroup) item.group = group;
  left.group = right.group = group;
  rebuildGroups(items, settings);
}

export function removeGroupMember(items, index, removeCard = false) {
  if (index < 0) return;
  const settings = groupSettings(items);
  if (removeCard) items.splice(index, 1);
  else clearGroup(items[index]);
  rebuildGroups(items, settings);
}

export function moveGroupMember(items, from, to) {
  if (from < 0 || to < 0 || to >= items.length || from === to) return;
  const settings = groupSettings(items);
  const [item] = items.splice(from, 1);
  const before = items[to - 1]?.group, after = items[to]?.group;
  if (before && before === after) item.group = before;
  else if (item.group !== before && item.group !== after) clearGroup(item);
  items.splice(to, 0, item);
  rebuildGroups(items, settings);
}

export const hasConfirmedResult = row => row.confirmed && Number.isFinite(row.actual.value);
export const isFormalRow = row => isMainRow(row) && !row.warmup && !isReplaced(row);

export function latestDropParent(session, itemId) {
  const candidates = session.rows.filter(row => isFormalRow(row) && !row.plannedWarmup && row.itemId === itemId && hasConfirmedResult(row));
  const time = row => Date.parse(row.confirmedAt) || 0;
  const last = candidates.reduce((latest, row) => !latest || time(row) >= time(latest) ? row : latest, null);
  return last && dropsOf(session.rows, last.id).length < 3 ? last : null;
}

export function setNumber(rows, row) {
  const ids = rows.filter(other => isFormalRow(other) && other.itemId === row.itemId).map(other => other.setId);
  return [...new Set(ids)].indexOf(row.setId) + 1;
}

export function nextRowLabel(session, row) {
  const prefix = groupMembership(session.plannedItems).get(row.itemId)?.prefix ?? displayExerciseName(row.exercise);
  const set = t('第 {number} 組', { number: setNumber(session.rows, row) });
  const side = row.side ? t(row.side === 'left' ? '左' : '右') : '';
  return prefix + ' ' + set + side + (row.dropIndex ? ' ↘' + row.dropIndex : '');
}

// 有效休息只在這裡判斷。組合內只有組合的組內／輪間秒數有效，單項休息的原值留著但不採用；0 秒是有效設定，代表不休息。
// card 是課表卡或當次的計畫卡（臨時加做沒有卡），group 是 groupMembership 的結果。
export function effectiveRest(card, move, group) {
  const side = card?.sideRestSeconds ?? move.sideRestSeconds ?? 0;
  return group ? { grouped: true, set: null, side, transition: group.head.transitionSeconds, round: group.head.roundRestSeconds }
    : { grouped: false, set: card?.restSeconds ?? move.restSeconds ?? null, side, transition: null, round: null };
}

// The confirmed row supplies the start time. Its parent supplies the position in the workout.
export function restAfterRow(session, row) {
  const rows = session.rows;
  const parent = isMainRow(row) ? row : rows.find(other => other.id === row.dropOf);
  if (!isMainRow(row) && !hasConfirmedResult(parent)) return null;
  const backfill = !isMainRow(row) && rows.some(other => other.id !== parent.id && other.dropOf !== parent.id &&
    Date.parse(other.confirmedAt) > (Date.parse(parent.confirmedAt) || 0));
  const decision = (kind, seconds, next) => ({ kind, seconds, sourceRowId: parent.id, nextRowId: next?.id ?? null });
  const drops = dropsByParent(rows);
  const chain = drops.get(parent.id) ?? [];
  const nextDrop = chain.find(other => other.dropIndex > (row.dropIndex ?? 0));
  if (nextDrop) {
    const next = decision('drop', 0, nextDrop);
    if (backfill) next.preserveRest = true;
    return next;
  }
  if (backfill || chain.some(other => !hasConfirmedResult(other))) return null;

  const items = session.plannedItems;
  const card = items.find(item => item.id === parent.itemId);
  const membership = groupMembership(items).get(parent.itemId);
  const rest = effectiveRest(card, parent.exercise, membership);
  const primary = rows.filter(isFormalRow);
  const pending = candidate => !hasConfirmedResult(candidate) ? candidate : drops.get(candidate.id)?.find(other => !hasConfirmedResult(other));
  const otherSide = primary.find(other => other.itemId === parent.itemId && other.setId === parent.setId && other.side !== parent.side);
  const nextSide = otherSide && pending(otherSide);
  if (nextSide) return decision('side', rest.side, nextSide);

  if (membership && !parent.warmup) {
    const round = setNumber(rows, parent);
    const rounds = [];
    for (const member of membership.members) {
      const memberRows = primary.filter(other => other.itemId === member.id);
      const setIds = [...new Set(memberRows.map(other => other.setId))];
      for (const [index, setId] of setIds.entries()) {
        const entries = memberRows.filter(other => other.setId === setId);
        (rounds[index] ??= []).push(...entries);
      }
    }
    if (session.regrouped?.some(ids => ids.includes(parent.itemId))) {
      for (const [index, entries] of rounds.entries()) {
        const next = entries.map(pending).find(Boolean);
        if (!next) continue;
        const withinRound = index + 1 <= round;
        return decision(withinRound ? 'transition' : 'round', withinRound ? rest.transition : rest.round, next);
      }
    }
    const laterItems = membership.members.slice(membership.members.indexOf(card) + 1);
    const inRound = rounds[round - 1].filter(other => laterItems.some(item => item.id === other.itemId)).map(pending).find(Boolean);
    if (inRound) return decision('transition', rest.transition, inRound);
    const afterGroup = primary.slice(primary.findLastIndex(other => membership.members.some(item => item.id === other.itemId)) + 1);
    const next = rounds.slice(round).flat().map(pending).find(Boolean) ?? afterGroup.map(pending).find(Boolean);
    return decision('round', rest.round, next);
  }
  const next = primary.slice(primary.indexOf(parent) + 1).map(pending).find(Boolean);
  // 組合內的舊熱身組不屬於任何一輪，也不採用單項休息。
  return rest.grouped ? decision('round', rest.round, next) : decision('set', rest.set, next);
}
