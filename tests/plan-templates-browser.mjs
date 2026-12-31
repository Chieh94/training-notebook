// 內建課表驗收：第一次三選一、關閉後不再問、之後加入另一份，以及 320 寬三種語言與黑色背景。
import assert from 'node:assert/strict';
import { pageHelpers } from './browser-helpers.mjs';
import { trainedState } from './data-safety-browser.mjs';

export async function checkPlanTemplates({ check, fresh, evaluate, send, click, waitFor, readState, screenshot, fixture }) {
  const { reload: reopen, load, tab, idle, text, count, closed, fits, narrow } = pageHelpers({ evaluate, send, click, waitFor });
  // 等舊頁真的離開，免得下一步按在即將重新載入的畫面上。
  const reload = async () => { await evaluate('window.beforeReload = true'); await reopen(); await waitFor("!window.beforeReload && document.querySelector('#start-form')"); };
  const asked = () => waitFor("document.querySelector('dialog[open] [data-action=pick-template]')");
  const pick = async key => { await click(`[data-action=pick-template][data-id=${key}]`); await closed(); await idle(); };
  const options = () => evaluate("[...document.querySelectorAll('.plan-pick')].map(button => button.innerText.replace(/\\s+/g, ' ').trim())");

  await check('第一次打開課表先三選一，選新手後課表與首頁都換成新手，不再詢問', () => fresh(async () => {
    assert.equal(await count('dialog[open]'), 0, '首頁不主動跳出');
    await tab('plan'); await asked();
    assert.deepEqual(await options(), ['新手（器械為主） 4 天 · 61 組', '標準（自由重量） 4 天 · 57 組', '進階 4 天 · 82 組 · 重量自填']);
    await screenshot('plan-choice-first.png');
    await pick('beginner');
    assert.match(await text('.plan-choice'), /新手/);
    assert.match(await text('.plan-page'), /腿推/);
    await screenshot('plan-beginner.png');
    const state = await readState();
    assert.deepEqual(state.plans, [{ id: 'plan-1', name: '新手' }]);
    await reload(); await tab('plan');
    assert.equal(await count('dialog[open]'), 0);
    await tab('training'); await click('#start-form button.primary'); await waitFor("document.querySelector('.session-card')");
    assert.match(await text('.session-card'), /腿推/);
  }));

  await check('沒看課表直接開始訓練也會先問；關閉後維持標準且不再問', () => fresh(async () => {
    await click('#start-form button.primary'); await asked();
    assert.equal(await count('.session-card'), 0);
    await click('[data-action=close-dialog]'); await closed();
    await reload(); await tab('plan');
    assert.equal(await count('dialog[open]'), 0);
    assert.match(await text('.plan-choice'), /標準/);
    await screenshot('plan-standard.png');
    await tab('training'); await click('#start-form button.primary'); await waitFor("document.querySelector('.session-card')");
    assert.match(await text('.session-card'), /低背槓深蹲/);
  }));

  await check('練過的人不會被問，可從選擇課表加入進階，也能切回原本那份', () => fresh(async () => {
    await load(trainedState(0, 3));
    const before = await readState();
    await tab('plan'); assert.equal(await count('dialog[open]'), 0);
    assert.match(await text('.plan-choice'), /自訂/);
    await click('[data-action=choose-plan]'); await asked();
    assert.deepEqual((await options()).slice(1), ['新手（器械為主） 4 天 · 61 組', '標準（自由重量） 4 天 · 57 組', '進階 4 天 · 82 組 · 重量自填']);
    await screenshot('plan-choice-list.png');
    await pick('advanced');
    assert.match(await text('.plan-choice'), /進階/);
    await screenshot('plan-advanced.png');
    let state = await readState();
    assert.deepEqual(state.sessions, before.sessions);
    assert.deepEqual(state.programs.slice(0, before.programs.length), before.programs);
    assert.equal(state.programs.length, before.programs.length + 1);
    await click('[data-action=choose-plan]'); await click('[data-action=switch-plan][data-id=plan-1]'); await closed(); await idle();
    assert.match(await text('.plan-choice'), /自訂/);
    state = await readState();
    assert.deepEqual(state.programs.at(-1).days.map(day => day.items.map(item => item.exerciseId)), before.programs.at(-1).days.map(day => day.items.map(item => item.exerciseId)));
  }));

  await check('三選一在 320 寬的三種語言與黑色背景都放得下', () => fresh(async () => {
    await narrow(async lang => {
      await tab('training'); await tab('plan'); await asked();
      assert.equal(await fits('dialog[open]'), true, lang);
      await screenshot(`plan-choice-${lang}-320.png`);
      await evaluate("document.querySelector('dialog[open]').close()"); await waitFor("localStorage.getItem('training-notebook-plan-choice') === '1'");
      await evaluate("localStorage.removeItem('training-notebook-plan-choice')"); await reload();
    });
    await evaluate("import('./src/theme.mjs').then(theme => theme.setDark(true))");
    await click('[data-action=go-plan]'); await asked(); await screenshot('plan-choice-dark.png');
    await evaluate("import('./src/theme.mjs').then(theme => theme.setDark(false))");
  }));

  await check('有帳號的人在新裝置從三選一登入，取回自己的課表，不再詢問', () => fresh(async () => {
    const own = trainedState(0, 2);
    fixture.seed('a', own); fixture.googleAccount = 'a';
    await tab('plan'); await asked();
    await click('dialog [data-action=cloud-google]');
    await waitFor("document.querySelector('#header-cloud-status')?.textContent === '已同步' && !document.getElementById('task-progress')?.open");
    await tab('plan');
    assert.equal(await count('dialog[open] [data-action=pick-template]'), 0);
    const state = await readState();
    assert.deepEqual(state.sessions, own.sessions);
    assert.equal(state.programs.length, own.programs.length);
  }));
}
