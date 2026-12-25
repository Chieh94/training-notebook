// 模擬使用測試（225）找到的問題，在畫面上的驗收。
import assert from 'node:assert/strict';
import { addDays, createPlanItem, createState, currentProgram, exportWeekly, localDate, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
import { copyPlan } from '../src/plan-switch.mjs';
import { pageHelpers } from './browser-helpers.mjs';
import { trainedState } from './data-safety-browser.mjs';

export async function checkUsageFixes({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot }) {
  const page = pageHelpers({ evaluate, send, click, waitFor });
  const { load, tab, idle, text, count, closed, pick, fits, pageFits } = page;
  const show = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: 'center' })`);
  const agree = () => evaluate('window.confirm = () => true');
  // 三語、320 寬都不能撐出畫面。
  const narrow = inspect => page.narrow(async lang => { await inspect(lang); await pageFits(lang); });

  await check('倒數中改做別的動作或改回，「下一個」跟著換', () => fresh(async () => {
    const state = createState(localDate());
    await load(state);
    await click('#start-form button.primary'); await waitFor("document.querySelector('.session-card')");
    const rows = await evaluate("[...document.querySelectorAll('.session-card [data-row]')].map(row => ({ id: row.dataset.row, itemId: row.closest('[data-item-id]').dataset.itemId }))"), [first, second] = [...new Set(rows.map(row => row.itemId))];
    const own = rows.filter(row => row.itemId === first);
    for (const { id } of own) {
      await fill(`[data-row="${id}"] [name=weight]`, '60'); await fill(`[data-row="${id}"] [name=value]`, '5');
      await click(`[data-row="${id}"] [data-action=confirm-row]`); await idle();
    }
    const name = (await readState()).sessions.at(-1).rows.find(row => row.itemId === second).exercise.name, next = () => text('#rest-next');
    assert.equal(await next(), `下一個：${name} 第 1 組`);
    await click(`[data-action=session-options][data-id="${second}"]`); await click('dialog[open] [data-page=swap]');
    await fill('#swap-search', '腿彎舉'); await click('#swap-choices [data-action=swap-exercise]'); await closed(); await idle();
    await waitFor("document.querySelector('#rest-next').innerText.includes('腿彎舉 第 1 組')");
    await screenshot('fix-rest-next.png');
    await click('[data-action=revert-swap]'); await idle();
    await waitFor(`document.querySelector('#rest-next').innerText.includes(${JSON.stringify(`${name} 第 1 組`)})`);
  }));

  await check('P393 課表 125／115／115，三組都做 135：提示再加一階到 140，也可改選 135', () => fresh(async () => {
    const plannedState = () => {
      const base = createState(localDate());
      const days = structuredClone(currentProgram(base).days);
      const card = createPlanItem(base.exercises.find(move => move.name === '硬舉'), 'mixed-load', base);
      card.sets = [125, 115, 115].map((weight, i) => ({ id: 'mixed-' + i, value: 3, weight, rpe: null, warmup: false }));
      days[0].items = [card];
      return reviseProgram(base, days, localDate());
    };
    const trained = loads => {
      const state = plannedState(), session = startSession(state, 1, localDate(), 'mixed-session');
      session.rows = session.rows.map((row, i) => updateRow(row, { weight: loads[i], value: 3, rpe: [7, 7.5, 7.5][i] }, true));
      session.ended = true;
      return saveSession(state, session);
    };
    await load(trained([135, 125, 125]));
    await tab('plan');
    assert.match(await text('.plan-suggestion strong'), /140／130／130 kg/);
    await narrow(async () => { await tab('plan'); await waitFor("document.querySelector('.plan-suggestion')"); });
    await load(trained([135, 135, 135]));
    await tab('plan');
    assert.equal(await text('.plan-suggestion strong'), '加重至 140 kg');
    await screenshot('mixed-load-card.png');
    await click('.plan-suggestion'); await waitFor("document.querySelector('#progression-apply-form')");
    await screenshot('mixed-load-preview.png');
    const options = await evaluate("[...document.querySelectorAll('[name=progressionChoice] option')].map(option => option.textContent)");
    assert.deepEqual(options, ['140 kg，3 × 3', '137.5 kg，3 × 3', '135 kg，3 × 3']);
    await click('#progression-apply-form [type=submit]'); await closed(); await idle();
    const saved = currentProgram(await readState()).days[0].items[0].sets;
    assert.deepEqual(saved.map(set => [set.weight, set.value]), [[140, 3], [140, 3], [140, 3]]);
    assert.equal(await count('.plan-suggestion'), 0);
  }));

  await check('整份調整：沒有可乘的重量、百分比不對時都有說明', () => fresh(async () => {
    await load(createState(localDate()));
    await tab('plan'); await click('.plan-tools summary'); await click('[data-action=adjust-plan]');
    await fill('#plan-adjust-form [name=percent]', '90');
    assert.match(await text('#adjust-changes'), /課表還沒填可以調整的重量/);
    await click('dialog[open] .close'); await closed();
    let state = createState(localDate());
    const days = structuredClone(currentProgram(state).days);
    for (const set of days[0].items[0].sets) set.weight = 100;
    state = reviseProgram(state, days, localDate());
    await load(state);
    await tab('plan'); await click('.plan-tools summary'); await click('[data-action=adjust-plan]');
    for (const value of ['5', '300', '90.5']) {
      await fill('#plan-adjust-form [name=percent]', value);
      assert.equal(await text('#adjust-changes'), '請填 10–200 的整數', value);
    }
    await fill('#plan-adjust-form [name=percent]', '100');
    assert.equal(await text('#adjust-changes'), '和目前課表相同');
    await fill('#plan-adjust-form [name=percent]', '90');
    assert.match(await text('#adjust-changes'), /100 kg → 90 kg/);
  }));

  await check('AI 回覆：找不到的動作可挑相近的，配不出的重量有提醒，其他勾選不變', () => fresh(async () => {
    await load(createState(localDate()));
    await tab('history'); await click('[data-action=open-history-ai]');
    await fill('#plan-reply', '【課表修改】\n訓練二｜新增｜側平舉｜3×15｜33 lb\n訓練二｜槓鈴臥推｜4×4｜81.3 kg\n訓練一｜低背槓深蹲｜3×5｜100 kg\n【結束】');
    await click('[data-action=show-plan-reply]');
    assert.match(await text('#plan-reply-form'), /配不出 81.3 kg，最接近/);
    assert.equal(await count('[name=change]:checked'), 2);
    await click('[name=change][value="2"]');
    const id = await evaluate("[...document.querySelector('[name=similar]').options].find(option => option.text === '啞鈴側平舉').value");
    await pick('[name=similar]', id);
    assert.equal(await evaluate("[...document.querySelectorAll('[name=change]')].map(input => input.checked).join()"), 'true,true,false');
    assert.match(await text('.reply-choice'), /配不出 33 lb，最接近 35 lb/);
    await screenshot('fix-ai-similar.png');
    await narrow(async lang => assert.equal(await fits('dialog[open]'), true, lang));
    await click('#plan-reply-form [type=submit]'); await closed(); await click('[data-action=save-plan]'); await idle();
    const { days } = currentProgram(await readState());
    assert.equal(days[1].items.at(-1).exerciseId, id);
    assert.equal(days[1].items.at(-1).sets.length, 3);
  }));

  await check('兩份課表同一週分開計次；訓練標題寫明哪一份，另一份的卡不能改課表', () => fresh(async () => {
    const today = localDate();
    let state = createState(addDays(today, -14));
    const session = startSession(state, 1, today, 'one');
    session.rows[0] = updateRow(session.rows[0], { value: 5, weight: 60 }, true, new Date().toISOString());
    state = saveSession(state, session);
    state = copyPlan(state, '出差住飯店只有啞鈴的那一份課表', today);
    await load(state);
    await click('[data-action=open-session]'); await waitFor("document.querySelector('.session-card')");
    assert.equal(await text('.session-plan'), '平常');
    await click(`[data-action=session-options]`);
    assert.match(await text('dialog[open]'), /這場用的是「平常」課表/);
    assert.equal(await evaluate("document.querySelector('dialog[open] [data-page=write]').disabled"), true);
    await click('dialog[open] .close'); await closed();
    await click('[data-action=leave-session]'); await tab('history');
    assert.match(await text('.week-card h2'), /本週 0／4 次/);
    assert.equal(await text('.week-plans'), '出差住飯店只有啞鈴的那一份課表 0／4 次 · 平常 1 次');
    await screenshot('fix-week-plans.png');
    await narrow(async () => { await tab('plan'); await tab('history'); });
    assert.match(exportWeekly(state, today, today), /另外用其他課表練了：「平常」1 次/);
    await tab('training'); await evaluate("document.querySelector('#start-form button.primary').click()"); await waitFor("document.querySelector('.session-plan')?.innerText.startsWith('出差')");
    await screenshot('fix-session-plan.png');
    await narrow(async lang => {
      const box = await evaluate("(() => { const bar = document.querySelector('.session-toolbar').getBoundingClientRect(), end = document.querySelector('[data-action=end-session]').getBoundingClientRect(); return end.right <= bar.right; })()");
      assert.equal(box, true, lang);
    });
  }));

  await check('以前的版本：同一天的幾版列出後來改了什麼', () => fresh(async () => {
    let state = createState(localDate());
    for (const weight of [101.25, 102.5, 105]) {
      const days = structuredClone(currentProgram(state).days);
      for (const set of days[0].items[0].sets) set.weight = weight;
      state = reviseProgram(state, days, localDate());
    }
    await load(state);
    await tab('plan'); await click('.plan-tools summary'); await click('[data-action=plan-versions]');
    const lines = await evaluate("[...document.querySelectorAll('.version-change')].map(line => line.innerText)");
    assert.equal(lines.length, 3);
    assert.equal(lines[0], '後來改了 低背槓深蹲 102.5 kg → 105 kg');
    assert.equal(lines[1], '後來改了 低背槓深蹲 101.25 kg → 102.5 kg');
    await narrow(async lang => assert.equal(await fits('dialog[open]'), true, lang));
  }));

  await check('已達成的目標可以刪除，正在追的保留；沒有動作的訓練日寫明先加動作', () => fresh(async () => {
    let state = trainedState(0, 4);
    const move = state.exercises.find(entry => entry.name === '槓鈴臥推'), base = { weightBasis: 'barbell', unit: 'kg', setAt: '2020-01-01' };
    state.profile.historyChartIds = [move.id];
    state.profile.liftTargets = { [move.id]: [{ ...base, weight: 10, value: 1, doneAt: '2020-02-01' }, { ...base, weight: 500, value: 1 }] };
    state = { ...state, schemaVersion: 27 };
    const days = structuredClone(currentProgram(state).days);
    for (const day of days) day.items = [];
    await load(reviseProgram(state, days, localDate()));
    assert.match(await text('#start-form'), /先在課表加入動作/);
    assert.doesNotMatch(await text('#start-form'), /等 0 個動作/);
    await tab('history'); await show('[data-action=edit-target]'); await click('[data-action=edit-target]');
    assert.equal(await count('.target-history li'), 1);
    await screenshot('fix-target-delete.png');
    await narrow(async lang => assert.equal(await fits('dialog[open]'), true, lang));
    await agree(); await click('[data-action=remove-past-target]'); await closed(); await idle();
    assert.deepEqual((await readState()).profile.liftTargets[move.id].map(target => target.weight), [500]);
  }));
}
