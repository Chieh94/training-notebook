// 訓練日改名與複製驗收：草稿、復原、儲存、首頁、訓練中、紀錄，以及 320 寬三種語言。
import assert from 'node:assert/strict';
import { pageHelpers } from './browser-helpers.mjs';
import { trainedState } from './data-safety-browser.mjs';

export async function checkDayNames({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot }) {
  const { load, tab, idle, text, count, closed, fits, pageFits, pick, narrow } = pageHelpers({ evaluate, send, click, waitFor });
  const openEditor = async () => { await click('.plan-tools summary'); await click('[data-action=edit-day]'); };
  const tabs = () => evaluate("[...document.querySelectorAll('.day-tabs button')].map(button => button.innerText.replace(/\\s+/g, ' ').trim())");
  const cards = () => evaluate("[...document.querySelectorAll('.plan-item [data-action=plan-exercise-settings]')].map(button => button.dataset.id)");
  const rename = async name => { await openEditor(); await fill('#day-name-form [name=name]', name); await click('#day-name-form [type=submit]'); await closed(); };
  const copyTo = async day => { await openEditor(); await pick('#day-copy-form [name=day]', String(day)); await click('#day-copy-form [type=submit]'); await closed(); };

  await check('訓練日可以改名與複製：先進草稿、可復原，儲存後各處顯示名稱，舊紀錄不變', () => fresh(async () => {
    await load(trainedState(0, 3));
    await tab('plan'); await click('.day-tabs [data-day="1"]');
    const first = await cards();
    await openEditor(); await screenshot('day-editor.png'); await click('[data-action=close-dialog]'); await closed();
    await rename('<b>胸</b> & 三頭');
    assert.equal((await tabs())[0], '訓練一 <b>胸</b> & 三頭');
    assert.equal(await count('.day-tabs b'), 0);
    assert.equal((await readState()).programs.at(-1).days[0].name, undefined, '還沒儲存');
    await rename('');
    assert.equal((await tabs())[0], '訓練一');
    assert.equal(await evaluate("document.querySelector('.plan-save').hidden"), true, '改回沒有名稱就不算修改');
    await rename('胸');

    await click('.day-tabs [data-day="4"]');
    const fourth = await cards();
    assert.notDeepEqual(fourth, first);
    await click('.day-tabs [data-day="1"]');
    await copyTo(4);
    assert.deepEqual(await tabs(), ['訓練一 胸', '訓練二', '訓練三', '訓練四 胸']);
    assert.equal(await evaluate("document.querySelector('.day-tabs .selected').dataset.day"), '4');
    assert.deepEqual(await cards(), first);
    await screenshot('day-copied.png');
    await click('[data-action=undo-removal]');
    assert.deepEqual(await tabs(), ['訓練一 胸', '訓練二', '訓練三', '訓練四']);
    await click('.day-tabs [data-day="4"]'); assert.deepEqual(await cards(), fourth);

    await click('.day-tabs [data-day="1"]'); await copyTo(5);
    assert.equal((await tabs()).length, 5);
    await click('[data-action=undo-removal]'); assert.equal((await tabs()).length, 4);
    await copyTo(4);
    await click('[data-action=save-plan]'); await idle();
    let state = await readState();
    assert.equal(state.schemaVersion, 28);
    assert.deepEqual(state.programs.at(-1).days.map(day => day.name), ['胸', undefined, undefined, '胸']);

    await tab('training');
    assert.equal(await text('#start-form h2'), '訓練四 · 胸');
    await screenshot('day-home.png');
    await pick('#start-form [name=day]', '2'); assert.equal(await text('#start-form h2'), '訓練二');
    await pick('#start-form [name=day]', '4'); assert.equal(await text('#start-form h2'), '訓練四 · 胸');
    await click('#start-form button.primary'); await waitFor("document.querySelector('.session-card')");
    assert.equal(await text('.session-progress .session-plan'), '胸');
    await screenshot('day-session.png');
    await click('[data-action=confirm-row]'); await idle();
    await click('[data-action=leave-session]'); await waitFor("!document.querySelector('.session-card')");
    assert.match(await text('.home-hero h2'), /訓練四 · 胸$/);
    await tab('history');
    const titles = await evaluate("[...document.querySelectorAll('.history-button strong')].map(entry => entry.textContent)");
    assert.equal(titles.filter(title => /訓練四 · 胸$/.test(title)).length, 1);
    assert.equal(titles.filter(title => /訓練一$/.test(title)).length, 1, '取名前的訓練不變');
    await evaluate("document.querySelector('.history-button').scrollIntoView({ block: 'center' })");
    await screenshot('day-history.png');
  }));

  await check('訓練日名稱：320 寬三種語言，20 字名稱不撐開畫面', () => fresh(async () => {
    const state = trainedState(0, 3), long = 'Chest and triceps wk';
    state.schemaVersion = 28;
    for (const day of state.programs.at(-1).days) day.name = long;
    await load(state);
    await narrow(async lang => {
      await tab('training'); await pageFits(lang); await screenshot(`day-home-320-${lang}.png`);
      await tab('plan'); await pageFits(lang);
      assert.equal(await evaluate("[...document.querySelectorAll('.day-tabs button')].every(button => button.scrollWidth <= button.clientWidth)"), true, lang);
      await screenshot(`day-plan-320-${lang}.png`);
      await openEditor(); assert.equal(await fits('dialog[open]'), true, lang);
      await screenshot(`day-editor-320-${lang}.png`);
      await click('[data-action=close-dialog]'); await closed();
      await tab('training'); await click('#start-form button.primary'); await waitFor("document.querySelector('.session-card')");
      await pageFits(lang); await screenshot(`day-session-320-${lang}.png`);
      await click('[data-action=leave-session]'); await waitFor("!document.querySelector('.session-card')");
    });
  }));
}
