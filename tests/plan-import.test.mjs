import assert from 'node:assert/strict';
import test from 'node:test';
import * as core from '../src/core.mjs';
import { REPLY_FORMAT, parsePlanReply, planReplyChanges, saysNoChanges, setWeight, withReplyFormat } from '../src/plan-import.mjs';
import { planOverview } from '../src/plan-overview.mjs';
import { parseBackup } from '../src/storage.mjs';

const DATE = '2026-12-01';
const state = core.initializeActivePlan(core.createState(DATE), DATE);
const days = structuredClone(core.currentProgram(state).days);
for (const day of days) for (const item of day.items) item.sets.forEach(set => { set.value = 5; set.weight = null; });
const exerciseOf = id => state.exercises.find(move => move.id === id);
const nameOf = item => exerciseOf(item.exerciseId).name;
const barbell = days[0].items[0];
barbell.sets.forEach(set => { set.weight = 100; });
let counter = 0;
const newId = prefix => `${prefix}-new-${++counter}`;
const changes = (text, from = days) => planReplyChanges(parsePlanReply(text), { days: from, state, exerciseOf, newId });
const reply = lines => `好的，建議如下：\n\n【課表修改】\n${lines}\n【結束】\n\n有問題再問我。`;

test('讀出改組數次數、重量、休息、新增與刪除，標記外的文字不算', () => {
  const entries = parsePlanReply(reply('訓練一｜低背槓深蹲｜5×3｜105 kg\n- 訓練 2 | 引體向上 | 4x8 | 重量不變 | 休息 2:30\n訓練四｜新增｜繩索下壓｜3 組 × 10 下｜20 公斤\n訓練四｜刪除｜硬舉'));
  assert.deepEqual(entries.map(({ line, ...entry }) => entry), [
    { day: 1, action: 'change', name: '低背槓深蹲', count: 5, value: 3, weight: { value: 105, unit: 'kg', kind: '' } },
    { day: 2, action: 'change', name: '引體向上', count: 4, value: 8, restSeconds: 150 },
    { day: 4, action: 'add', name: '繩索下壓', count: 3, value: 10, weight: { value: 20, unit: 'kg', kind: '' } },
    { day: 4, action: 'remove', name: '硬舉' },
  ]);
  assert.equal(parsePlanReply('訓練一｜低背槓深蹲｜5×3｜105 kg').length, 1);
  assert.deepEqual(parsePlanReply('今天天氣很好\n下週再說'), []);
  assert.equal(parsePlanReply('**訓練１｜低背槓深蹲｜５×３｜１０５ｋｇ**')[0].weight.value, 105);
});

test('看不懂或不完整的行都標出原因，不猜', () => {
  const errors = parsePlanReply(reply('訓練九｜低背槓深蹲｜5×3\n訓練一｜低背槓深蹲｜3×8-10\n訓練一｜低背槓深蹲｜很重\n訓練一｜新增｜腿推\n訓練一｜低背槓深蹲\n訓練一｜低背槓深蹲｜0×5\n訓練一｜5×3\n其他說明')).map(entry => entry.error);
  assert.deepEqual(errors, ['看不懂訓練日', '次數要寫一個數字', '看不懂這一行', '缺少組數和次數', '沒有寫要改什麼', '組數或次數不合理', '缺少動作名稱', '看不懂這一行']);
});

test('套用到草稿：增減組、改重量、改休息；原本的組編號與熱身保留', () => {
  const name = nameOf(barbell), before = structuredClone(days);
  const [change] = changes(reply(`訓練一｜${name}｜${barbell.sets.length + 1}×3｜105 kg｜休息 200 秒`));
  assert.equal(change.status, 'ready');
  assert.equal(change.after.sets.length, barbell.sets.length + 1);
  assert.deepEqual(change.after.sets.slice(0, -1).map(set => set.id), barbell.sets.map(set => set.id));
  assert.ok(change.after.sets.every(set => set.value === 3 && set.weight === 105));
  assert.equal(change.after.restSeconds, 200);
  const [fewer] = changes(reply(`訓練一｜${name}（股四頭・重量×次數）｜1×5`));
  assert.equal(fewer.after.sets.length, 1);
  assert.equal(fewer.after.sets[0].weight, 100);
  assert.equal(changes(reply(`訓練一｜${name}｜${barbell.sets.length}×5｜100 kg`))[0].status, 'same');
  assert.deepEqual(days, before);
});

test('對不上的動作、訓練日、單位、重複與徒手重量都不套用', () => {
  const name = nameOf(barbell);
  const body = days.flatMap(day => day.items.map(item => ({ day: day.day, item, move: core.planExercise(exerciseOf(item.exerciseId), item, state) }))).find(entry => entry.move.weightBasis === 'bodyweight');
  const numerals = ' 一二三四五六七';
  const errors = changes(reply([`訓練七｜${name}｜5×3`, '訓練一｜不存在的動作｜5×3', `訓練一｜${name}｜5×3｜200 lb`, `訓練一｜${name}｜5×3｜輔助 20 kg`,
    `訓練一｜新增｜${name}｜3×5`, '訓練一｜新增｜火星深蹲｜3×5', ...(body ? [`訓練${numerals[body.day]}｜${body.move.name}｜3×5｜20 kg`] : []),
    `訓練一｜${name}｜5×3`, `訓練一｜${name}｜4×3`, `訓練一｜${name}｜5×2.5`].join('\n'))).map(change => change.error);
  const expected = ['課表沒有這一天', '這天沒有這個動作', '這張卡的單位是 {unit}'];
  assert.deepEqual(errors.slice(0, 3), expected);
  assert.ok(errors.includes('這天已經有這個動作'));
  assert.ok(errors.includes('動作清單沒有這個動作'));
  if (body) assert.ok(errors.includes('這張卡不記重量'));
  assert.equal(errors.at(-1), '同一個動作寫了兩次');
});

test('新增與修改後的課表能儲存並通過格式檢查，磅制重量保留原數字', () => {
  const next = structuredClone(days);
  const dumbbell = next.flatMap(day => day.items.map(item => [day, item])).find(([, item]) => core.planExercise(exerciseOf(item.exerciseId), item, state).weightBasis === 'dumbbell');
  const numerals = ' 一二三四五六七';
  const [day, item] = dumbbell;
  const list = changes(reply(`訓練${numerals[day.day]}｜${nameOf(item)}｜3×8｜50 lb\n訓練一｜新增｜腿推｜3×10｜120 kg\n訓練一｜新增｜棒式｜3×45`), next);
  const own = list[0].status === 'error' ? changes(reply(`訓練${numerals[day.day]}｜${nameOf(item)}｜3×8｜22 kg`), next)[0] : list[0];
  assert.equal(own.status, 'ready');
  Object.assign(item, { sets: own.after.sets });
  assert.match(setWeight(own.move, item.sets[0]), /^(50 lb|22 kg)$/);
  for (const added of list.slice(1)) { assert.equal(added.status, 'ready', added.error); next[0].items.push(added.card); }
  const saved = core.saveProgramDraft(state, next, DATE);
  parseBackup(JSON.stringify(saved));
  assert.equal(core.currentProgram(saved).days[0].items.at(-2).sets[0].weight, 120);
});

test('附上的格式範例本身讀得懂', () => {
  assert.ok(withReplyFormat('# 週報\n\n').startsWith('# 週報\n\n## 回覆方式'));
  const entries = parsePlanReply(REPLY_FORMAT);
  assert.equal(entries.length, 2);
  assert.ok(entries.every(entry => !entry.error));
});

test('回覆方式要求只給課表修改；程式碼區塊與前後說明不影響讀取，都不用改時認得出來', () => {
  assert.match(REPLY_FORMAT, /漸進超負荷/);
  assert.match(REPLY_FORMAT, /前後不要加說明、分析或其他建議。我另外提問時，才在這一段之後回答。/);
  const entries = parsePlanReply('建議如下：\n```\n【課表修改】\n訓練一｜深蹲｜3×5｜102.5 kg\n【結束】\n```\n深蹲已達標。');
  assert.deepEqual(entries.map(({ day, name, count, value, error }) => [day, name, count, value, error]), [[1, '深蹲', 3, 5, undefined]]);
  for (const text of ['這週不用修改', '「這週不用修改」。', '```\n這週不用修改\n```', '不需要修改。']) assert.equal(saysNoChanges(text), true, text);
  for (const text of ['', '臥推不用修改，深蹲加重', '沒有要改的內容']) assert.equal(saysNoChanges(text), false, text);
});

test('各部位週訓練量總覽與課表匯出的每週組數一致，並列各天上次時長', () => {
  const overview = planOverview(days, state);
  const report = core.exportPlan(state, { days });
  for (const row of overview.rows) assert.ok(report.includes(`| ${row.muscle} | ${row.total} |`), row.muscle);
  assert.equal(overview.total, days.flatMap(day => day.items).flatMap(item => item.sets).filter(set => !set.warmup).length);
  assert.deepEqual(overview.durations, days.map(() => null));
  let session = core.startSession(state, 2, DATE, 'timed');
  session = { ...session, rows: session.rows.map((row, index) => index < 1 ? core.updateRow(row, { ...row.actual, value: 5 }, true, `${DATE}T10:00:00.000Z`) : row), manualDuration: 95, ended: true };
  assert.deepEqual(planOverview(days, core.saveSession(state, session)).durations, days.map(day => day.day === 2 ? 95 : null));
});
