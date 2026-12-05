import assert from 'node:assert/strict';
import { createState, currentProgram, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';

export async function checkProgression({ check, evaluate, send, waitFor, click, fill, saved, readState }) {
  const original = await readState();
  const load = async state => {
    await evaluate(`(async () => {const s=await (await import('./src/storage.mjs')).openStore();
      try {await s.save(${JSON.stringify(state)})} finally {s.close()}})()`);
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
  };
  const trigger = name => `[data-action="${name}"]`;
  const itemButton = (id, action) => `[data-item="${id}"] [data-action="${action}"]`;
  const fixture = createState('2026-11-01');
  const [first, second] = currentProgram(fixture).days[0].items;
  try {
    await check('升降重全域與卡片覆寫可留在草稿、還原及儲存；只套用到指定訓練日', async () => {
      await load(fixture); await click('[data-tab=plan]');
      await click(trigger('progression-defaults'));
      await fill('[name="main.successCount"]', 3);
      await click('#progression-form [type=submit]');
      await click(itemButton(first.id, 'progression-item'));
      await fill('[name=progressionRole]', 'main');
      assert.equal(await evaluate("document.querySelector('[name=\"main.successCount\"]').placeholder"), '3');
      await fill('[name="main.easyRpe"]', 9);
      await click('#progression-form [type=submit]');
      await waitFor("!document.querySelector('#progression-form [data-dialog-error]').hidden");
      await click(trigger('inherit-progression'));
      await fill('[name="main.increment"]', 5);
      await click('#progression-form [type=submit]');
      assert.ok(!(await readState()).programs.at(-1).progressionDefaults);
      await click(trigger('save-plan')); await saved();
      const result = currentProgram(await readState());
      assert.equal(result.progressionDefaults.main.successCount, 3);
      assert.deepEqual(result.days[0].items[0].progression, {role:'main', overrides:{increment:5}});
      assert.ok(!result.days[0].items[1].progression);
      await click(itemButton(first.id, 'progression-item'));
      await click(trigger('inherit-progression'));
      await click('#progression-form [type=submit]');
      await click(trigger('save-plan')); await saved();
      assert.deepEqual(currentProgram(await readState()).days[0].items[0].progression.overrides, {});
    });

    const days = structuredClone(currentProgram(fixture).days);
    days[0].items[0].progression = {role:'main'};
    days[0].items[0].sets.forEach(set => { set.weight = 60; });
    const configured = reviseProgram(fixture, days, '2026-11-02');
    const session = startSession(configured, 1, '2026-11-03');
    session.rows = session.rows.map(row => row.itemId === first.id ? updateRow(row, {rpe: 7}, true) : row);
    const complete = saveSession(configured, {...session, ended:true});
    await check('升降重預覽及取消不改處方，確認只建一個版本且保留其他草稿', async () => {
      await load(complete); await click('[data-tab=plan]');
      const unrelated = `[data-item="${second.id}"] [data-plan-field=value]`;
      await fill(unrelated, 13);
      await click(itemButton(first.id, 'progression-preview'));
      assert.match(await evaluate("document.querySelector('[data-progression-diff]').textContent"), /62.5 kg/);
      await click('#progression-apply-form [data-action=close-dialog]');
      assert.equal((await readState()).programs.length, complete.programs.length);
      await click(itemButton(first.id, 'progression-preview'));
      await click('#progression-apply-form [type=submit]'); await saved();
      await waitFor("!document.querySelector('#exercise-dialog').open");
      const after = await readState();
      assert.equal(after.programs.length, complete.programs.length + 1);
      assert.equal(currentProgram(after).days[0].items[0].sets[0].weight, 62.5);
      assert.equal(currentProgram(after).days[0].items[1].sets[0].value, second.sets[0].value);
      assert.equal(await evaluate(`document.querySelector(${JSON.stringify(unrelated)}).value`), '13');
      await click(itemButton(first.id, 'progression-preview'));
      assert.ok(await evaluate("!document.querySelector('#progression-apply-form [type=submit]')"));
      await click('#progression-apply-form [data-action=close-dialog]');
    });
    await check('另一分頁更改實績後，過期處方不能寫入', async () => {
      await load(complete); await click('[data-tab=plan]');
      await click(itemButton(first.id, 'progression-preview'));
      const changed = structuredClone(complete);
      changed.sessions[0].rows[0].actual.rpe = 9;
      await evaluate(`(async()=>{const s=await(await import('./src/storage.mjs')).openStore();try{await s.save(${JSON.stringify(changed)})}finally{s.close()}})()`);
      await click('#progression-apply-form [type=submit]');
      await waitFor("!document.querySelector('#exercise-dialog').open");
      assert.equal((await readState()).programs.length, complete.programs.length);
      await click(itemButton(first.id, 'progression-preview'));
      assert.ok(await evaluate("!document.querySelector('#progression-apply-form [type=submit]')"));
      await click('#progression-apply-form [data-action=close-dialog]');
    });
    await check('結束訓練可返回補勾，零有效確認不產生失敗場次', async () => {
      await load(configured);
      await click('#start-form [type=submit]');
      await click(trigger('end-session')); await waitFor("document.querySelector('#start-form')");
      assert.equal((await readState()).sessions.length, 0);
      await click('#start-form [type=submit]');
      await click(trigger('confirm-row')); await saved();
      await evaluate("window.confirm = text => { window.endPrompt = text; return false; }");
      await click(trigger('end-session'));
      const expectedMissing = startSession(configured, 1, '2026-11-03').rows.filter(row => !row.warmup && !row.added).length - 1;
      assert.ok((await evaluate('window.endPrompt')).includes(`${expectedMissing} 筆正式組未確認`));
      assert.equal((await readState()).sessions[0].ended, false);
      await evaluate("window.confirm = () => true");
      await click(trigger('end-session'));
      await waitFor("document.querySelector('#session-summary').open");
      assert.equal((await readState()).sessions[0].ended, true);
    });
  } finally { await load(original); }
}
