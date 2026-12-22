import test from 'node:test';
import assert from 'node:assert/strict';
import { personalRecords, previousExercise, statistics, updateRow } from '../src/core.mjs';
import { makeRow, rowSession, WEEK } from './fixtures.mjs';

function set(weight, value, options = {}) {
  return makeRow({ actual: { weight, value }, confirmed: true, ...options });
}
function session(id, rows, date = WEEK) {
  return { ...rowSession(rows, date), id };
}

for (const [weight, value, marked] of [[142.5, 3, true], [140, 6, true], [140, 5, false]]) {
  test(`先前深蹲 140×5，本組 ${weight}×${value}：${marked ? 'PR' : '平手'}`, () => {
    const earlier = session('之前', [set(140, 5)]);
    const later = session('本場', [set(weight, value)], '2026-11-24');
    const records = personalRecords([earlier, later]);
    assert.equal(records.get(earlier.id).size, 0);
    assert.equal(records.get(later.id).has(later.rows[0].id), marked);
  });
}

test('未確認、熱身、重量未知跳過；第一次練的那場只建立基準、不標 PR', () => {
  const rows = [set(200, 10, { confirmed: false }), set(200, 10, { warmup: true }),
    set(null, 99), set(100, 5), set(null, 50), set(105, 3)];
  const records = personalRecords([session('本場', rows)]);
  assert.deepEqual([...records.get('本場')], []);
  const next = personalRecords([session('本場', rows), session('下一場', [set(107.5, 3, { id: '更重' })], '2026-11-30')]);
  assert.deepEqual([...next.get('下一場')], ['更重']);
});

test('同一場第 1 組超越 135×5；第 2 組平第 1 組 140×5', () => {
  const records = personalRecords([session('舊場', [set(135, 5)]),
    session('本場', [set(140, 5, { id: '第一組' }), set(140, 5, { id: '第二組' })])]);
  assert.deepEqual([...records.get('本場')], ['第一組']);
});

test('同日原始順序固定；補改較早的組或調低 PR 本身都會撤下', () => {
  const earlier = session('先', [set(100, 5, { id: '同列' })]);
  const later = session('後', [set(105, 3, { id: '同列' })]);
  const future = session('隔日', [set(150, 1)], '2026-11-24');
  const sessions = [future, earlier, later];
  const previous = previousExercise(sessions, later, later.rows[0].exercise);
  assert.equal(previous.byRowId.get('同列').actual.weight, 100);
  assert.deepEqual([...personalRecords(sessions).get(later.id)], ['同列']);
  assert.equal(personalRecords(sessions).get(earlier.id).size, 0);
  earlier.rows[0] = updateRow(earlier.rows[0], { weight: 110 });
  assert.equal(personalRecords(sessions).get(later.id).size, 0);
  earlier.rows[0] = updateRow(earlier.rows[0], { weight: 100 });
  later.rows[0] = updateRow(later.rows[0], { weight: 95 });
  assert.equal(personalRecords(sessions).get(later.id).size, 0);
  assert.deepEqual(sessions.map(s => s.id), ['隔日', '先', '後']);
});

test('單側農夫走路只有左 26×30 破左側紀錄；動作、方式與口徑各有基準', () => {
  const exercise = { id: 'farm', unilateral: true, mode: 'steps', weightBasis: 'dumbbell' };
  const left = { exercise, side: 'left' }, right = { exercise, side: 'right' };
  const previous = session('上次', [set(24, 30, left), set(28, 30, right)]);
  const rows = [set(26, 30, left), set(26, 30, right),
    ...[{ id: 'another' }, { mode: 'distance' }, { weightBasis: 'added' }].map(patch =>
      set(80, 30, { exercise: { ...exercise, ...patch }, side: 'left' }))];
  const records = personalRecords([previous, session('本次', rows)]);
  assert.deepEqual([...records.get('本次')], [rows[0].id]);
});

test('增減重量依輔助、徒手及負重分線；失敗組以完成下數比較', () => {
  const exercise = { weightBasis: 'added' };
  const rows = [[-20, 8], [-10, 8], [null, 6], [5, 3]].map(([weight, value]) => set(weight, value, { exercise }));
  rows[3].failed = true;
  rows.push(set(5, 3, { exercise }));
  assert.deepEqual([...personalRecords([session('上次', [rows[0]]), session('本次', rows.slice(1))]).get('本次')], [rows[1].id]);
  assert.equal(statistics([rowSession(rows)]).best[0].row.id, rows[3].id);
});
