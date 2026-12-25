// 公斤標錯成磅（240，P408–P409）在畫面上的驗收。
import assert from 'node:assert/strict';
import { addDays, createPlanItem, createState, currentProgram, localDate, reviseProgram, rowStatus, saveSession, startSession, updateRow } from '../src/core.mjs';
import { pageHelpers } from './browser-helpers.mjs';

export async function checkUnitFix({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot }) {
  const { load, tab, idle, text, count, closed, narrow, pageFits } = pageHelpers({ evaluate, send, click, waitFor });
  const fixture = () => {
    let state = createState(addDays(localDate(), -20));
    const days = structuredClone(currentProgram(state).days);
    const card = createPlanItem(state.exercises.find(move => move.name === '腿彎舉'), 'unit-card', state);
    card.sets = [1, 2].map(i => ({ id: `unit-${i}`, value: 10, weight: 40, rpe: null, warmup: false }));
    days.splice(0, days.length, { day: 1, items: [card] });
    state = reviseProgram(state, days, addDays(localDate(), -20));
    for (const ago of [14, 7]) {
      const session = startSession(state, 1, addDays(localDate(), -ago));
      session.rows = session.rows.map(row => updateRow(row, { value: 10, rpe: 7 }, true)); session.ended = true;
      state = saveSession(state, session);
    }
    return state;
  };
  const start = async () => { await click('#start-form button.primary'); await waitFor("document.querySelector('.session-card')"); };
  const pickPounds = async () => { await click('[data-action=card-measure][data-measure=weightUnit]'); await click('[data-action=select-measure][data-value=lb]'); };
  const row = i => `.session-row:nth-of-type(${i})`;
  const target = state => currentProgram(state).days[0].items[0].sets.map(set => set.weightLb ?? `${set.weight}kg`);
  const met = session => session.rows.map(entry => [entry.actual.weightLb ?? `${entry.actual.weight}kg`, rowStatus(entry).status].join());

  await check('P409 訓練中改成磅：可選只有這次，或單位標錯連課表與勾選的舊紀錄一起改，並能復原', () => fresh(async () => {
    await load(fixture()); await start();
    await pickPounds();
    assert.match(await text('#exercise-dialog, dialog[open]'), /單位標錯了[\s\S]+只有這次用磅/);
    await screenshot('unit-1-ask.png');
    await click('[data-action=measure-once]'); await closed(); await idle();
    assert.match(await text('.session-card .col-weight'), /lb/);
    assert.deepEqual(target(await readState()), ['40kg', '40kg']);
    // 用磅記一組：目標仍是公斤，會顯示未達標。
    const id = await evaluate("document.querySelector('.session-row').dataset.row");
    await fill(`[data-row="${id}"] [name=weight]`, '40'); await fill(`[data-row="${id}"] [name=value]`, '10');
    await click(`[data-row="${id}"] [data-action=confirm-row]`); await idle();
    assert.equal(await count('.unmet-badge'), 1);
    await click('[data-action=session-options]'); await click('[data-action=session-unit-fix]');
    assert.equal(await count('#unit-fix-form [name=session]:checked'), 3);
    await screenshot('unit-2-list.png');
    await narrow(async lang => { await click('[data-action=unit-fix-direction][data-value=lb]'); await pageFits(lang);
      assert.equal(await evaluate("(() => { const box = document.querySelector('dialog[open]'); return box.scrollWidth <= box.clientWidth; })()"), true, lang); });
    await click('[data-action=unit-fix-direction][data-value=lb]');
    await click('#unit-fix-form [type=submit]'); await closed(); await idle();
    assert.equal(await count('.unmet-badge'), 0);
    await screenshot('unit-3-fixed.png');
    let state = await readState();
    assert.deepEqual(target(state), [40, 40]);
    assert.deepEqual(state.sessions.slice(0, 2).map(met), [['40,met', '40,met'], ['40,met', '40,met']]);
    await click('#undo-bar button'); await idle();
    await waitFor("document.querySelector('.unmet-badge')");
    state = await readState();
    assert.deepEqual(target(state), ['40kg', '40kg']);
    assert.deepEqual(met(state.sessions[0]), ['40kg,met', '40kg,met']);
  }));

  await check('P409 還沒計次的訓練選「單位標錯了」，取消勾選的舊紀錄不變，這次可繼續記並存檔', () => fresh(async () => {
    await load(fixture()); await start(); await pickPounds();
    await click('[data-action=open-unit-fix]');
    await evaluate("document.querySelectorAll('#unit-fix-form [name=session]')[1].click()");
    await click('#unit-fix-form [type=submit]'); await closed(); await idle();
    for (const id of await evaluate("[...document.querySelectorAll('.session-row')].map(entry => entry.dataset.row)")) {
      await fill(`[data-row="${id}"] [name=value]`, '10'); await click(`[data-row="${id}"] [data-action=confirm-row]`); await idle();
    }
    const state = await readState();
    assert.deepEqual(state.sessions.map(met), [['40kg,met', '40kg,met'], ['40,met', '40,met'], ['40,met', '40,met']]);
    assert.deepEqual(target(state), [40, 40]);
  }));

  await check('P408 課表選單也能更正單位；有未儲存草稿時先擋下', () => fresh(async () => {
    await load(fixture()); await tab('plan');
    await click('.plan-menu summary'); await click('[data-action=plan-unit-fix]');
    assert.equal(await count('#unit-fix-form [name=session]:checked'), 2);
    await click('#unit-fix-form [type=submit]'); await closed(); await idle();
    const state = await readState();
    assert.deepEqual(target(state), [40, 40]);
    assert.equal(await count('.plan-save[hidden]'), 1);
    await tab('history'); await screenshot('unit-4-chart.png');
    await tab('plan'); await click('[data-action=expand-card].plan-card-summary');
    await fill('[data-plan-field=value]', '12');
    await click('.plan-menu summary'); await click('[data-action=plan-unit-fix]');
    assert.equal(await evaluate("document.querySelector('#unit-fix-form [type=submit]').disabled"), true);
  }));
}
