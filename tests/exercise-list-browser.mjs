import assert from 'node:assert/strict';
import { addExtraRows, createState, currentProgram, MUSCLES, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';

export async function checkExerciseList({ check, evaluate, send, waitFor, click, fill, saved, readState }) {
  let fixture = createState('2026-11-23');
  const byName = name => fixture.exercises.find(move => move.name === name);
  const archived = byName('槓鈴站姿肩推');
  const days = structuredClone(currentProgram(fixture).days);
  for (const day of days) day.items = day.items.filter(item => item.exerciseId !== archived.id);
  fixture = reviseProgram(fixture, days, '2026-11-24');
  const extra = byName('暫停臥推');
  const session = addExtraRows(startSession(fixture, 1, '2026-11-24'), extra);
  session.rows[session.rows.length - 1] = updateRow(session.rows.at(-1), { value: 8, weight: 55 }, true);
  session.ended = true;
  fixture = saveSession(fixture, session);

  const editButton = id => `[data-action="edit-exercise"][data-id="${id}"]`;
  const openList = async () => {
    await click('[data-tab=plan]');
    await click('[data-action=exercise-list]');
    await waitFor("document.querySelector('#exercise-search')");
  };
  const groups = "Array.from(document.querySelectorAll('details.exercise-group')).filter(el => el.checkVisibility())";
  const visibleNames = () => evaluate(`Array.from(document.querySelectorAll('details.exercise-group[open] [data-action=edit-exercise]'))
    .filter(el => el.checkVisibility()).map(el => el.querySelector('strong').textContent)`);

  await check('新動作清單背部 17 項、其餘 10 部位各 15 項，摺疊與搜尋保留原展開狀態', async () => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(fixture)}); } finally { store.close(); }
    })()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await openList();
    const titles = await evaluate(`${groups}.map(group => group.querySelector('summary').textContent.trim())`);
    assert.equal(titles.length, 11);
    for (const muscle of MUSCLES) {
      const count = muscle === '背' ? 17 : 15;
      assert.ok(titles.some(label => label.includes(muscle) && label.includes(`${count} 個動作`)), muscle);
    }
    assert.equal(await evaluate(`${groups}.some(group => group.open)`), false);

    for (const word of ['滑輪', '划船']) {
      await fill('#exercise-search', word);
      const expected = fixture.exercises.filter(move => move.name.includes(word)).map(move => move.name).sort();
      assert.deepEqual((await visibleNames()).sort(), expected);
    }
    await fill('#exercise-search', '沒有這個動作名稱');
    assert.deepEqual(await visibleNames(), []);
    await fill('#exercise-search', '');
    assert.equal(await evaluate(`${groups}.filter(group => group.open).length`), 0);
    await click('details.exercise-group > summary');
    const opened = await evaluate(`${groups}.filter(group => group.open).map(group => group.querySelector('summary').textContent)`);
    assert.equal(opened.length, 1);
    assert.equal((await visibleNames()).length, 15);
    await fill('#exercise-search', '滑輪');
    await fill('#exercise-search', '');
    assert.deepEqual(await evaluate(`${groups}.filter(group => group.open).map(group => group.querySelector('summary').textContent)`), opened);
  });

  await check('動作設定依目前課表、過去版本與加做紀錄停用刪除；未引用的動作刪除後重開仍保留結果', async () => {
    const deletion = '[data-action=delete-exercise]';
    for (const move of [byName('低背槓深蹲'), archived, extra]) {
      await fill('#exercise-search', move.name);
      await click(editButton(move.id));
      assert.equal(await evaluate(`document.querySelector('${deletion}').disabled`), true, move.name);
      assert.match(await evaluate("document.querySelector('#exercise-dialog').innerText"), /已用於課表或紀錄/);
      await click('#exercise-dialog [data-action=close-dialog]');
    }
    const unused = byName('蝴蝶機夾胸');
    await fill('#exercise-search', unused.name);
    await click(editButton(unused.id));
    assert.equal(await evaluate(`document.querySelector('${deletion}').disabled`), false);
    await click(deletion);
    await waitFor("!document.querySelector('#exercise-dialog').open"); await saved();
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    assert.equal((await readState()).exercises.some(move => move.id === unused.id), false);
    await openList();
    await fill('#exercise-search', unused.name);
    assert.deepEqual(await visibleNames(), []);
  });

  await check('課表打字建議包含預建動作，儲存課表沿用原 id', async () => {
    await click('[data-action=close-exercises]');
    const move = byName('地板臥推');
    const before = await readState();
    await click('[data-action=choose-plan-exercise]');
    await fill('#exercise-search', move.name);
    assert.equal(await evaluate("document.querySelectorAll('[data-action=create-plan-exercise]').length"), 0);
    await click(`[data-action=pick-exercise][data-id="${move.id}"]`);
    assert.equal(await evaluate("document.querySelector('#exercise-dialog').open"), false);
    await click('[data-action=save-plan]'); await saved();
    const after = await readState();
    assert.deepEqual(after.exercises, before.exercises);
    assert.equal(currentProgram(after).days[0].items.at(-1).exerciseId, move.id);
    await click('[data-tab=training]');
  });
}
