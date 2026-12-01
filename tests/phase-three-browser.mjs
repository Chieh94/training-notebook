import assert from 'node:assert/strict';

import { fixtureState, WEEK } from './fixtures.mjs';
import { currentProgram, saveSession, startSession, updateRow } from '../src/core.mjs';

async function writeState(evaluate, state) {
  await evaluate(`(async () => {
    const store = await (await import('./src/storage.mjs')).openStore();
    await store.save(${JSON.stringify(state)}); store.close();
  })()`);
}

export async function checkTrainingTable({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot }) {
  await check('四組訓練表、同日上次欄、複製未確認、失敗切換與動作選單', async () => {
    const state = fixtureState();
    const sets = currentProgram(state).days[0].items[0].sets;
    sets.forEach(set => { set.rpe = 8; });
    const previous = startSession(state, 1, WEEK);
    previous.rows = previous.rows.map((row, i) => i < 3
      ? updateRow(row, {weight:100, value:[5,5,4][i], rpe:[8,8.5,9][i]}, true) : row);
    previous.ended = true;
    await writeState(evaluate, saveSession(state, previous));
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await fill('#start-form [name=day]', 1);
    await fill('#start-form [name=date]', '2026-11-23');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    assert.equal(await evaluate("document.querySelectorAll('[data-row]').length"), 4);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-row] .col-previous'), e=>e.textContent.trim())"), ['100×5＠8','100×5＠8.5','100×4＠9','—']);
    const ids = await evaluate("Array.from(document.querySelectorAll('[data-row]'), r=>r.dataset.row)");
    const row = index => `[data-row="${ids[index]}"]`;
    assert.equal(await evaluate("document.querySelector('[data-actual=rpe]').placeholder"), '8');
    assert.equal(await evaluate("document.querySelector('[data-actual=rpe]').value"), '');
    assert.equal(await evaluate("document.querySelector('[data-actual=weight]').value"), '100');
    assert.equal(await evaluate("document.querySelector('[data-actual=value]').value"), '5');
    await click(row(1) + ' [data-action=use-previous]');
    await waitFor(`document.querySelector('${row(1)} [data-actual=rpe]').value==='8.5'`);
    assert.equal(await evaluate(`document.querySelector('${row(1)} [data-actual=weight]').value`), '100');
    assert.equal(await evaluate(`document.querySelector('${row(1)} [data-actual=value]').value`), '5');
    assert.equal((await readState()).sessions.length, 1);
    assert.match(await evaluate("document.querySelector('#session-totals').textContent"), /完成\s*0\s*／\s*4/);
    const fits = await evaluate("document.querySelectorAll('[data-row]')[3].getBoundingClientRect().bottom < document.querySelector('.bottom-nav').getBoundingClientRect().top && document.documentElement.scrollWidth <= innerWidth");
    assert.equal(fits, true);
    await screenshot('phase-three-training.png');
    await click(row(1) + ' [data-action=toggle-failed]');
    await waitFor(`document.querySelector('${row(1)}').textContent.includes('失敗')`);
    await click(row(1) + ' [data-action=confirm-row]'); await saved();
    assert.equal((await readState()).sessions.at(-1).rows[1].failed, true);
    await click('[data-action=session-options]');
    await waitFor("document.querySelector('#session-options-form')");
    assert.match(await evaluate("document.querySelector('#previous-exercise-detail').textContent"), /2026-11-23/);
    await fill('#session-options-form [name=note]', '踩穩再下');
    await fill('#session-options-form [name=restSeconds]', 90);
    await evaluate("document.querySelector('#session-options-form').requestSubmit()");
    await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.equal((await readState()).exercises[0].restSeconds, 90);
    assert.match(await evaluate("document.querySelector('.exercise-note').textContent"), /踩穩再下/);
    await click('[data-action=leave-session]');
  });
}
