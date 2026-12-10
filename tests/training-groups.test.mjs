import test from 'node:test';
import assert from 'node:assert/strict';
import { appendDrop, createPlanItem, createState, currentProgram, currentProgression, exportPlan, exportWeekly, personalRecords,
  previousExercise, reviseProgram, saveSession, sessionSummary, startSession, statistics, updateRow } from '../src/core.mjs';
import { dropsOf, groupMembership, isMainRow, latestDropParent, linkNext, moveGroupMember, removeGroupMember, restAfterRow, validGroups } from '../src/training-groups.mjs';
import { historyCharts } from '../src/history.mjs';
import { createRestTimer } from '../src/rest.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';

const date = '2026-12-08';
const baseTime = Date.parse(date + 'T08:00:00Z');
const names = ['上斜啞鈴臥推', '胸靠划船', '啞鈴保加利亞分腿蹲', '啞鈴側平舉'];
function plan(counts, configure = () => {}) {
  const state = createState(date);
  const items = counts.map((count, i) => {
    const move = state.exercises.find(entry => entry.name === names[i]);
    move.equipmentZone = 'kg';
    const card = createPlanItem(move, 'card' + i, state);
    card.restSeconds = [180,120,150,90][i];
    card.sets = Array.from({ length: count }, (_, j) => ({
      id: 'set-' + i + '-' + j, value: 10, weight: 10, rpe: null, warmup: false,
    }));
    return card;
  });
  configure(items);
  return reviseProgram(state, [{ day: 1, items }], date);
}
function confirm(session, row, tick, values = {}) {
  const updated = updateRow(row, { value: 11, rpe: 8, ...values }, true, new Date(baseTime + tick * 1000).toISOString());
  session.rows[session.rows.findIndex(entry => entry.id === row.id)] = updated;
  return restAfterRow(session, updated);
}
function main(session, i, j, side = null) {
  return session.rows.find(row => isMainRow(row) && row.setId === 'set-' + i + '-' + j && row.side === side);
}

test('超級組按輪交替，4＋3 組的最後一輪直接休息；三連組與循環沿用同一時序', () => {
  const state = plan([4,3], items => linkNext(items, 0, items[1].restSeconds));
  const session = startSession(state, 1, date);
  for (let j = 0; j < 3; j++) {
    const a = main(session, 0, j), b = main(session, 1, j);
    assert.deepEqual(confirm(session, a, j * 3), { kind: 'transition', seconds: 0, sourceRowId: a.id, nextRowId: b.id });
    assert.deepEqual(confirm(session, b, j * 3 + 1), { kind: 'round', seconds: 120, sourceRowId: b.id, nextRowId: main(session, 0, j + 1).id });
  }
  assert.equal(confirm(session, main(session, 0, 3), 10).kind, 'round');
  const tri = plan([1,1,0,1], items => {
    items.splice(2, 1);
    linkNext(items, 0, 120); linkNext(items, 1, 90); items[0].transitionSeconds = 15;
  });
  const circuit = startSession(tri, 1, date);
  assert.deepEqual(circuit.rows.map((row, i) => {
    const decision = confirm(circuit, row, i);
    return [decision.kind, decision.seconds];
  }), [['transition',15], ['transition',15], ['round',120]]);
  assert.match(exportWeekly(saveSession(tri, circuit), date, date), /三連組 A（組內 15 秒、輪間 120 秒）/);
});

test('拉進與移出、首卡換位、拆開兩段及只剩一張，保留群名次序與間休秒數', () => {
  const items = Array.from({ length: 7 }, (_, i) => ({ id: 'i' + i }));
  for (let i = 0; i < 3; i++) linkNext(items, i, 120);
  linkNext(items, 5, 90);
  items[0].transitionSeconds = 15;
  assert.equal(groupMembership(items).get('i3').name, '循環');
  assert.equal(groupMembership(items).get('i6').prefix, 'B2');
  moveGroupMember(items, 4, 2);
  assert.equal(groupMembership(items).get('i4').prefix, 'A3');
  removeGroupMember(items, 2);
  assert.equal(validGroups(items), true);
  assert.equal(items[2].group, undefined);
  assert.equal(groupMembership(items).get('i2').prefix, 'B1');
  assert.deepEqual([items[3].transitionSeconds, items[3].roundRestSeconds], [15,120]);
  moveGroupMember(items, 3, 6);
  assert.equal(items[6].group, undefined);
  assert.equal(items[3].group, undefined);
  moveGroupMember(items, 0, 1);
  assert.deepEqual([items[0].id, items[0].transitionSeconds, items[0].roundRestSeconds], ['i1',15,120]);
  removeGroupMember(items, 0, true);
  assert.equal(items[0].group, undefined);
  assert.equal(validGroups(items), true);
});

test('遞減主組與子段、左右任一側、組內及輪間依序接續，0 秒與額外的組數皆可用', () => {
  for (const sideSeconds of [0,30]) {
    const state = plan([0,0,2,1], items => {
      items.splice(0, 2); linkNext(items, 0, 120);
      items[0].sideRestSeconds = sideSeconds;
      items[0].sets[0].dropCount = 2;
    });
    const session = startSession(state, 1, date);
    for (const [index, side] of ['right','left'].entries()) {
      const parent = main(session, 2, 0, side), [d1, d2] = dropsOf(session.rows, parent.id);
      assert.equal(confirm(session, parent, 10 * index).nextRowId, d1.id);
      assert.deepEqual(confirm(session, d1, 10 * index + 1), { kind:'drop', seconds:0, sourceRowId:parent.id, nextRowId:d2.id });
      const position = confirm(session, d2, 10 * index + 2);
      assert.deepEqual([position.kind, position.seconds, position.nextRowId], index === 0
        ? ['side',sideSeconds,main(session, 2, 0, 'left').id] : ['transition',0,main(session, 3, 0).id]);
    }
    assert.equal(confirm(session, main(session, 3, 0), 22).kind, 'round');
    assert.deepEqual(parseBackup(exportJSON(saveSession(state, session))).sessions[0].plannedItems, session.plannedItems);
  }
  const solo = startSession(plan([0,0,1], items => { items[2].sideRestSeconds = 30; }), 1, date);
  assert.equal(confirm(solo, main(solo, 2, 0, 'right'), 0).seconds, 30);
  assert.equal(confirm(solo, main(solo, 2, 0, 'left'), 5).seconds, 150);
});

test('側平舉的已確認遞減段計入總量與明細，最高正式組重量、主組統計、PR 與升降重沿用主組', () => {
  const state = plan([0,0,0,3], items => { items.splice(0,3); items[0].sets[2].dropCount = 2; });
  const session = startSession(state, 1, date);
  const parent = main(session, 3, 2);
  for (const [i, row] of session.rows.filter(isMainRow).entries()) confirm(session, row, i);
  session.ended = true;
  const baseline = structuredClone(session);
  baseline.rows = baseline.rows.filter(isMainRow);
  const first = structuredClone(baseline);
  first.id = 'prior'; first.date = '2026-12-07';
  const snapshot = s => {
    const sessions = [first, s];
    const result = currentProgression({ ...state, sessions }, 1, 'card3', date).result;
    assert.ok(result);
    return { summary: sessionSummary(s), stats: statistics(sessions), records: personalRecords(sessions),
      charts: historyCharts(sessions), progression: result };
  };
  baseline.counted = session.counted = first.counted = true;
  const expected = snapshot(baseline);
  assert.deepEqual(expected.summary, { planned:3, actual:3, incomplete:0, unmet:0, added:0 });
  assert.deepEqual(snapshot(session), expected);
  const point = expected.charts[0].series[0].points.find(entry => entry.sessionId === session.id);
  assert.deepEqual([point.reps, point.volume, point.highest], [33, 330, 10]);
  const [firstDrop, lastDrop] = dropsOf(session.rows, parent.id);
  assert.equal(confirm(session, firstDrop, 10, { weight: 500, value: 50 }).kind, 'drop');
  assert.equal(confirm(session, lastDrop, 15, { weight: 5, value: 10 }).seconds, 90);
  // 三個主組加上兩段遞減。兩段只改本場圖點的次數、總量及逐組來源。
  point.reps = 93;
  point.volume = 25_380;
  point.rows.push(...dropsOf(session.rows, parent.id));
  assert.deepEqual(snapshot(session), expected);
  const saved = saveSession(state, session), report = exportWeekly(saved, date, date);
  assert.deepEqual(parseBackup(exportJSON(saved)).sessions, saved.sessions);
  const dropLines = report.split('\n').filter(line => line.includes('→ 遞減'));
  assert.equal(dropLines.length, 1);
  assert.match(dropLines[0], /第 3 組.*＠8 → 遞減 500 kg × 50 下 → 遞減 5 kg × 10 下/);
  assert.match(exportPlan(state), /第 3 組接遞減 2 段/);
});

test('臨時追加依首次勾選時間定位，補記保留其他列倒數；末段回到主列規則，預設與追加共三段', () => {
  const state = plan([3,3], items => { linkNext(items, 0, 120); items[0].sets[0].dropCount = 1; });
  let session = startSession(state, 1, date);
  assert.equal(latestDropParent(session, 'card0'), null);
  confirm(session, main(session, 0, 2), 0);
  const parent = main(session, 0, 0);
  confirm(session, parent, 5);
  const b = main(session, 1, 0);
  assert.equal(confirm(session, b, 6).kind, 'round');
  assert.equal(latestDropParent(session, 'card0').id, parent.id);
  session = appendDrop(appendDrop(session, parent.id), parent.id);
  assert.equal(latestDropParent(session, 'card0'), null);
  assert.throws(() => appendDrop(session, parent.id), /0–3/);
  const chain = dropsOf(session.rows, parent.id);
  for (const [index, drop] of chain.entries()) {
    const next = chain[index + 1];
    assert.deepEqual(confirm(session, drop, 15 + drop.dropIndex), next
      ? { kind:'drop', seconds:0, sourceRowId:parent.id, nextRowId:next.id, preserveRest:true } : null);
  }
  assert.equal(currentProgram(state).days[0].items[0].sets[0].dropCount, 1);
  assert.deepEqual(parseBackup(exportJSON(saveSession(state, session))).sessions[0].rows, session.rows);
  session = appendDrop(session, b.id);
  const last = dropsOf(session.rows, b.id)[0];
  // Other rows, including another parent's drops, were confirmed after b.
  assert.equal(confirm(session, last, 30), null);
});

test('上次先對應主組和左右，再配同一段；缺一段維持空白', () => {
  const state = plan([0,0,2], items => {
    items.splice(0,2); items[0].sets.forEach(set => { set.dropCount = 2; });
  });
  const old = startSession(state, 1, date);
  for (const [i, row] of old.rows.entries()) {
    if (row.dropIndex === 1 && row.side === 'right') continue;
    confirm(old, row, i, { value: i + 1 });
  }
  const saved = saveSession(state, old);
  const next = startSession(saved, 1, '2026-12-09');
  const parent = main(next, 2, 1, 'right');
  const previous = previousExercise(saved.sessions, next, parent.exercise);
  assert.equal(previous.byRowId.get(parent.id).side, 'right');
  const [one, two] = dropsOf(next.rows, parent.id);
  assert.equal(previous.byRowId.get(one.id), undefined);
  assert.equal(previous.byRowId.get(two.id).actual.value, old.rows.find(row => row.id === two.id).actual.value);
});

test('格式 18 逐一拒絕跨主組、卡、側、重號、缺段、四段、RPE、負秒數與偽造的組合快照', () => {
  const state = plan([1,1,1], items => {
    linkNext(items, 0, 120); items[2].sideRestSeconds = 30; items[2].sets[0].dropCount = 2;
  });
  const session = startSession(state, 1, date);
  confirm(session, session.rows[0], 0);
  const backup = exportJSON(saveSession(state, session));
  const changes = [
    (s,d) => { d.dropOf = 'missing'; }, (s,d) => { d.dropOf = s.rows[0].id; },
    (s,d) => { d.side = 'right'; }, (s,d) => { d.itemId = 'card1'; }, (s,d) => { d.setId = 'set-2-1'; },
    (s,d) => { d.dropIndex = 2; }, (s,d) => { d.dropIndex = 4; }, (s,d) => { s.rows.splice(s.rows.indexOf(d), 1); },
    (s,d) => { d.actual.rpe = 7; }, s => { s.plannedItems[2].sideRestSeconds = -1; },
    s => { s.plannedItems[0].roundRestSeconds = 121; }, s => { s.plannedItems[2].sets[0].dropCount = 0; },
  ];
  for (const change of changes) {
    const invalid = JSON.parse(backup), s = invalid.sessions[0];
    change(s, s.rows.find(row => !isMainRow(row)));
    assert.throws(() => parseBackup(JSON.stringify(invalid)), /備份格式不正確/);
  }
  for (const seconds of [-1, 1.5, '15']) {
    const days = structuredClone(currentProgram(state).days);
    days[0].items[0].transitionSeconds = seconds;
    assert.throws(() => reviseProgram(state, days, date));
  }
});

test('截止與來源列同時相符才可撤銷，延長、重新開啟、已過期及略過仍可辨識', () => {
  const storage = () => {
    const entries = new Map();
    return { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value),
      removeItem: key => entries.delete(key), key: i => [...entries.keys()][i], get length() { return entries.size; } };
  };
  const tab = storage(), local = storage();
  let now = baseTime;
  const open = () => createRestTimer({ storage:tab, sourceStorage:local, now:() => now });
  let timer = open();
  const position = { kind:'side', sourceRowId:'main', nextRowId:'other-side' };
  timer.start(30, now, 'session', position);
  const first = timer.endsAt;
  assert.ok(timer.owns('session','main',first));
  timer.add30(); timer = open();
  assert.deepEqual([timer.kind, timer.nextRowId, timer.endsAt], ['side','other-side',first + 30000]);
  assert.equal(timer.owns('session','main',first), false);
  assert.equal(timer.owns('other','main',timer.endsAt), false);
  assert.equal(timer.owns('session','other',timer.endsAt), false);
  assert.ok(timer.owns('session','main',timer.endsAt));
  now = timer.endsAt;
  assert.equal(timer.owns('session','main',now), false);
  timer.start(90, now, 'session', position);
  assert.equal(timer.endsAt, now + 90000);
  timer.skip();
  assert.equal(open().read(), null);
  assert.equal(local.length, 0);
});
