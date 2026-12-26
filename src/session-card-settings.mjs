import { plannedDrop, currentProgram } from './core.mjs';
import { activePlanId, sessionPlans } from './plans.mjs';
import { clearGroup, dropsOf, effectiveRest, groupMembership, groupFields, isMainRow, linkNext, removeGroupMember, isReplaced, isSwapped, validDropCount, validSeconds } from './training-groups.mjs';

const findCard = (items, id) => items.find(item => item.id === id);
const groupIds = (items, id) => groupMembership(items).get(id)?.members.map(member => member.id) ?? [id];

export function editSessionGroup(session, id, action, seconds) {
  const items = structuredClone(session.plannedItems);
  const index = items.findIndex(item => item.id === id);
  if (index < 0) throw new Error('臨時加做沒有對應的課表卡');
  const current = groupMembership(items).get(id);
  const affected = new Set(groupIds(items, id));
  if (action === 'link') {
    if (!items[index + 1] || current && current.members.includes(items[index + 1])) throw new Error('只能連結緊鄰的下一張計畫卡');
    for (const key of groupIds(items, items[index + 1].id)) affected.add(key);
    linkNext(items, index, items[index].exercise.restSeconds);
  } else if (action === 'unlink' && current) removeGroupMember(items, index);
  else if (action === 'timing' && current && seconds.every(validSeconds)) {
    [current.head.transitionSeconds, current.head.roundRestSeconds] = seconds;
  } else throw new Error('組合設定不完整');
  const regrouped = [...(session.regrouped ?? [])];
  for (const peers of session.regrouped ?? []) {
    if (peers.some(key => affected.has(key))) for (const key of peers) affected.add(key);
  }
  return { ...session, plannedItems: items, regrouped: [...regrouped.filter(peers => !peers.some(key => affected.has(key))), [...affected]] };
}

export function remainingDropSets(session, id) {
  const card = findCard(session.plannedItems, id);
  return (card?.sets ?? []).filter(set => !set.warmup && session.rows.filter(row => row.itemId === id && row.setId === set.id)
    .every(row => !row.confirmed && !isReplaced(row) && (!row.dropOf || row.actual.value == null && (row.actual.weight == null || row.exercise.weightBasis === 'bodyweight'))));
}

export function planSessionDrops(session, id, counts) {
  const available = remainingDropSets(session, id);
  const dropPlan = { ...session.dropPlan };
  let rows = [...session.rows];
  for (const [setId, count] of Object.entries(counts)) {
    if (!available.some(set => set.id === setId) || !validDropCount(count)) throw new Error('遞減段數須為 0–3');
    for (const parent of rows.filter(row => isMainRow(row) && row.itemId === id && row.setId === setId)) {
      const existing = dropsOf(rows, parent.id);
      if (count < existing.length) rows = rows.filter(row => row.dropOf !== parent.id || row.dropIndex <= count);
      for (let index = existing.length + 1; index <= count; index++) {
        const drop = plannedDrop(parent, index, rows.map(row => row.id));
        const last = dropsOf(rows, parent.id).at(-1) ?? parent;
        rows.splice(rows.indexOf(last) + 1, 0, drop);
      }
    }
    dropPlan[setId] = count;
  }
  return { ...session, rows, dropPlan };
}

export function writebackOptions(state, session, id, dirty) {
  const card = findCard(session.plannedItems, id);
  const day = currentProgram(state).days.find(day => day.day === session.day);
  const target = day && findCard(day.items, id);
  const otherPlan = sessionPlans(state)(session) !== activePlanId(state);
  const reason = !card ? (session.rows.some(row => row.itemId === id && isSwapped(row)) ? '這次改做的動作沒有對應的課表卡' : '臨時加做沒有對應的課表卡') : otherPlan ? '這場用的是「{plan}」課表，要先在課表頁換到那一份才能修改' : !target || target.exerciseId !== card.exercise.id ? '課表已找不到這張卡' : dirty ? '課表有未儲存的草稿，請先回課表儲存' : '';
  const sourceDay = state.programs.find(program => program.id === session.programId)?.days.find(day => day.day === session.day);
  const peers = session.regrouped?.find(keys => keys.includes(id)) ?? groupIds(session.plannedItems, id);
  const ordered = session.plannedItems.filter(member => peers.includes(member.id)).map(member => member.id);
  const start = day?.items.findIndex(member => member.id === ordered[0]) ?? -1;
  const outOfOrder = ordered.some((key, i) => day?.items[start+i]?.id !== key || findCard(day.items,key)?.exerciseId !== findCard(session.plannedItems,key)?.exercise.id);
  const wrongGroup = !reason && ordered.some(key => {
    const current = groupIds(day.items, key);
    const sameMembers = list => list.length === current.length && list.every((member, i) => current[i] === member);
    return !sameMembers(groupIds(sourceDay?.items ?? [], key)) && !sameMembers(groupIds(session.plannedItems, key));
  });
  const groupReason = reason || (outOfOrder || wrongGroup ? '課表成員已移動或不再相鄰' : '');
  const sets = remainingDropSets(session,id).filter(set => target?.sets.some(other => other.id === set.id && !other.warmup));
  return { reason, groupReason, card, ordered, sets, target: otherPlan ? undefined : target };
}

// 這場和目前課表不同的設定；相同的不必再列出來問。
export function writebackChanges(state, session, id, { card, target, sets, groupReason }) {
  if (!card || !target) return { rest: false, group: false, drops: [] };
  const exercise = state.exercises.find(move => move.id === target.exerciseId);
  const items = currentProgram(state).days.find(day => day.day === session.day).items;
  const now = groupMembership(session.plannedItems).get(id), plan = groupMembership(items).get(id);
  const rest = effectiveRest(card, card.exercise, now);
  const timing = group => group && [group.head.transitionSeconds, group.head.roundRestSeconds].join();
  return {
    rest: !rest.grouped && rest.set !== (target.restSeconds ?? exercise.restSeconds) ||
      Boolean(card.exercise.unilateral) && rest.side !== (target.sideRestSeconds ?? 0),
    group: Boolean(groupReason) || groupIds(session.plannedItems, id).join() !== groupIds(items, id).join() || timing(now) !== timing(plan),
    drops: sets.filter(set => (session.dropPlan?.[set.id] ?? set.dropCount ?? 0) !== (target.sets.find(entry => entry.id === set.id).dropCount ?? 0)),
  };
}

export function writebackDays(state, session, id, dirty, selected) {
  const { reason, groupReason, card, ordered, sets } = writebackOptions(state,session,id,dirty);
  if (reason || selected.group && groupReason) throw new Error(reason || groupReason);
  const days = structuredClone(currentProgram(state).days);
  const items = days.find(day => day.day === session.day).items;
  const target = findCard(items,id);
  if (selected.rest) {
    const rest = effectiveRest(card, card.exercise, groupMembership(session.plannedItems).get(id));
    if (!rest.grouped) target.restSeconds = rest.set;
    if (card.exercise.unilateral) target.sideRestSeconds = rest.side;
  }
  if (selected.group) {
    const reserved = new Set(items.filter(item => !ordered.includes(item.id)).map(item => item.group));
    const ids = new Map();
    for (const key of ordered) {
      const dest = findCard(items,key), source = findCard(session.plannedItems,key);
      clearGroup(dest);
      Object.assign(dest,groupFields(source));
      if (!source.group) continue;
      if (!ids.has(source.group)) {
        let group = source.group;
        while (reserved.has(group)) group += '-copy';
        reserved.add(group); ids.set(source.group,group);
      }
      dest.group = ids.get(source.group);
    }
  }
  for (const set of sets) if (selected.drops?.includes(set.id)) {
    const entry = target.sets.find(other => other.id === set.id);
    entry.dropCount = session.dropPlan?.[set.id] ?? set.dropCount ?? 0;
  }
  return days;
}
