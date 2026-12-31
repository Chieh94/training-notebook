import assert from 'node:assert/strict';
import { reportHelpers } from './browser-helpers.mjs';
import { createState, currentProgram, saveSession, setRackPosition, startSession, updateRow } from '../src/core.mjs';

export async function checkRackWorkout({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot }) {
  const { exportReport } = reportHelpers({ evaluate, click, fill, waitFor });
  const stored = await readState();
  const load = async data => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(data)}); } finally { store.close(); }
    })()`);
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
  };
  const group = id => `[data-item-id="${id}"]`;
  const rack = id => group(id) + ' [data-action=edit-rack]';
  const setRack = async (id, value) => {
    await click(rack(id));
    await fill('#rack-form [name=rack]', value);
    await evaluate("document.querySelector('#rack-form').requestSubmit()");
    await waitFor("!document.querySelector('#rack-form')?.closest('dialog').open");
  };
  await check('§18 訓練頁輔助、徒手與架位在 390 px 三語可用，架位按項目帶入、清除並寫進歷史週報', async () => {
    let state = createState('2026-11-22');
    const pull = state.exercises.find(move => move.name === '引體向上');
    const row = state.exercises.find(move => move.name === '低背槓深蹲');
    row.trackRack = true;
    const body = state.exercises.find(move => move.name === '反手引體向上');
    assert.equal(pull.weightBasis, 'assisted');
    for (const move of [pull, row, body]) move.restSeconds = 0;
    const day = currentProgram(state).days[0];
    day.items = [pull, row, body].map((move, i) => ({
      id: 'item18-' + i, exerciseId: move.id,
      sets: [1, 2].map(n => ({ id: `set18-${i}-${n}`, weight: i === 0 ? 20 : null, value: i === 0 ? 6 : 8, rpe: 8, warmup: false })),
    }));
    const [pullId, rowId, bodyId] = day.items.map(item => item.id);
    let prior = startSession(state, 1, '2026-11-22');
    prior = setRackPosition(prior, rowId, 8);
    prior.rows = prior.rows.map(entry => updateRow(entry, { rpe: 8 }, true));
    prior.ended = true;
    state = saveSession(state, prior);
    await load(state);
    await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
    await fill('#start-form [name=day]', 1);
    await fill('#start-form [name=date]', '2026-11-23');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    assert.equal(await evaluate(`document.querySelector('${rack(rowId)}').textContent`), '架位 8');
    assert.equal(await evaluate(`document.querySelector('${group(bodyId)} [data-actual=weight]')`), null);
    assert.equal(await evaluate("document.querySelector('[data-action=toggle-weight]')"), null);
    const weight = group(pullId) + ' [data-actual=weight]';
    await fill(weight, 10);
    await click(group(pullId) + ' [data-action=confirm-row]'); await saved();
    assert.deepEqual(await evaluate(`['.confirm', '.row-status', '.unmet-badge'].map(part => document.querySelector('${group(pullId)} ' + part)?.textContent.trim() ?? null)`), ['✓', '', null]);
    const secondRow = group(pullId) + ' .session-row:last-of-type';
    await fill(secondRow + ' [data-actual=weight]', '');
    await click(secondRow + ' [data-action=confirm-row]'); await saved();
    assert.equal(await evaluate(`document.querySelector('${secondRow} .row-status').textContent`), '重量未填，徒手請填 0');
    await click(group(rowId) + ' [data-action=confirm-row]'); await saved();
    await click(group(bodyId) + ' [data-action=confirm-row]'); await saved();

    for (const [language, header, rackText] of [['en', 'Machine assistance kg ⌄', 'Rack 8'], ['ja', 'マシン補助 kg ⌄', 'ラック 8'], ['zh-Hant', '機台輔助 kg ⌄', '架位 8']]) {
      await evaluate(`import('./src/i18n.mjs').then(m => m.setLanguage('${language}'))`);
      assert.equal(await evaluate(`document.querySelector('${rack(rowId)}').textContent`), rackText);
      assert.equal(await evaluate(`document.querySelector('${group(pullId)} .set-columns .col-weight').textContent`), header);
      assert.equal(await evaluate('scroller.scrollWidth'), 390);
      const overflow = await evaluate(`[...document.querySelectorAll('.set-columns > *')]
        .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => [el.textContent, el.scrollWidth, el.clientWidth])`);
      assert.deepEqual(overflow, [], language);
    }
    if (await evaluate("!document.querySelector('#rest-bar').hidden")) await click('[data-action=skip-rest]');
    await evaluate('scroller.scrollTo(0, 0)');
    await screenshot('v74-training.png');
    await fill('#extra-form [name=exerciseName]', row.name);
    await evaluate("document.querySelector('#extra-form').requestSubmit()");
    await waitFor("document.querySelectorAll('[data-action=edit-rack]').length === 2");
    const extra = await evaluate("Array.from(document.querySelectorAll('[data-action=edit-rack]')).at(-1).dataset.id");
    await setRack(extra, 7); await setRack(rowId, ''); await saved();
    const latest = (await readState()).sessions.at(-1);
    assert.deepEqual(latest.rackPositions, { [extra]: 7 });
    await setRack(rowId, 8); await saved();
    await click('[data-action=leave-session]'); await click('[data-tab=history]');
    await fill('#week-date', '2026-11-23');
    const markdown = await exportReport('2026-11-23');
    await click('[data-tab=history]');
    assert.match(markdown, /輔助 10 kg × 6 下/);
    assert.equal(markdown.match(/架位 8/g)?.length, 1);
    assert.equal(markdown.match(/架位 7/g)?.length, 1);
    const historyText = await evaluate("document.querySelector('#history-list .history-button').textContent");
    assert.equal(historyText.match(/架位 8/g)?.length, 1);
    assert.equal(historyText.match(/架位 7/g)?.length, 1);
    await load(stored);
  });
  await check('反向划船徒手與額外負重可逐組設定孔位，訓練修改或清除後可重開並查閱歷史', async () => {
    const state = createState('2026-11-22');
    const move = state.exercises.find(exercise => exercise.name === '反向划船');
    move.restSeconds = 0;
    const day = currentProgram(state).days[0];
    day.items = ['body', 'loaded'].map(id => ({
      id, exerciseId:move.id, sets:[1, 2].map(n => ({
        id:`${id}-${n}`, value:8, weight:null, rpe:null, warmup:false,
      })),
    }));
    await load(state);
    await click('[data-tab=plan]');
    assert.equal(await evaluate('document.querySelector(\'[data-item="body"] .plan-equipment\').open'), false);
    await click('[data-item="loaded"] .plan-equipment summary');
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(\'[data-item="loaded"] [data-basis]\'), el => el.dataset.basis)'), ['bodyweight','weighted']);
    await click('[data-item="loaded"] [data-basis=weighted]');
    const holes = [4, 6, 3, 5];
    const sets = day.items.flatMap(item => item.sets);
    for (const [i, set] of sets.entries()) {
      await fill(`[data-set="${set.id}"] [data-plan-field=rackPosition]`, holes[i]);
    }
    await fill('[data-set="loaded-1"] [data-plan-field=weight]', 5);
    await click('[data-action=save-plan]'); await saved();
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=plan]');
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-plan-field=rackPosition]'), input => Number(input.value))"), holes);
    assert.equal(await evaluate("document.querySelector('[data-item=\"loaded\"] [data-basis=weighted]').getAttribute('aria-pressed')"), 'true');

    await click('[data-tab=training]');
    await fill('#start-form [name=day]', 1);
    await fill('#start-form [name=date]', '2026-11-23');
    await click('#start-form [type=submit]');
    const buttons = '[data-action=edit-set-rack]';
    const labels = () => evaluate(`Array.from(document.querySelectorAll('${buttons}'), button => button.textContent.trim())`);
    assert.deepEqual(await labels(), ['槓位 4', '槓位 6', '槓位 3', '槓位 5']);
    const ids = await evaluate("Array.from(document.querySelectorAll('.session-row'), row => row.dataset.row)");
    const edit = async (id, expected, value) => {
      await click(`[data-row="${id}"] ${buttons}`);
      assert.equal(await evaluate("document.querySelector('#rack-form [name=rack]').value"), String(expected));
      await fill('#rack-form [name=rack]', value);
      await click('#rack-form [type=submit]'); await waitFor("!document.querySelector('#exercise-dialog').open");
    };
    await edit(ids[1], 6, '');
    await edit(ids[2], 3, 7);
    const recorded = ['槓位 4', '槓位 —', '槓位 7', '槓位 5'];
    assert.deepEqual(await labels(), recorded);
    for (const id of ids) {
      await click(`[data-row="${id}"] [data-action=confirm-row]`); await saved();
    }
    const session = (await readState()).sessions.at(-1);
    assert.deepEqual(session.rows.map(row => row.target.rackPosition), holes);
    assert.equal(session.rows[2].actual.weight, 5);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=history]');
    await waitFor("(d => d && (d.open = true))(document.querySelector('#history-list'))");
    const historyButton = `#history-list [data-action=open-session][data-id="${session.id}"]`;
    const history = await evaluate(`document.querySelector('${historyButton}').innerText`);
    assert.match(history, /各組槓位 4 \/ —/);
    assert.match(history, /各組槓位 7 \/ 5/);
    await click(historyButton);
    assert.deepEqual(await labels(), recorded);
    await load(stored);
  });
}
