// 訓練日改名與中間提示驗收：草稿、儲存、首頁、訓練中、紀錄，以及 320 寬三種語言。
import assert from 'node:assert/strict';
import { pageHelpers, featureFormat } from './browser-helpers.mjs';
import { trainedState } from './data-safety-browser.mjs';

export async function checkDayNames({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot }) {
  const { load, tab, idle, text, count, fits, pageFits, pick, narrow } = pageHelpers({ evaluate, send, click, waitFor });
  const openEditor = async () => { await click('.plan-tools summary'); await click('[data-action=edit-day]'); };
  const tabs = () => evaluate("[...document.querySelectorAll('.day-tabs button')].map(button => button.innerText.replace(/\\s+/g, ' ').trim())");
  const rename = async name => { await openEditor(); await fill('#day-name-form input', name); await click('#day-name-form [type=submit]'); };

  await check('變更訓練日名稱：直接在課表頁改、不開彈窗，邊打邊更新；儲存後各處顯示名稱，舊紀錄不變', () => fresh(async () => {
    await load(trainedState(0, 3));
    await tab('plan'); await click('.day-tabs [data-day="1"]');
    assert.deepEqual((await evaluate("[...document.querySelectorAll('.plan-tools > div button')].map(button => button.textContent)")).filter(name => name !== '歷史紀錄'),
      ['變更訓練日名稱', '全域升降重規則', '匯出與匯入 ›', '放棄未儲存的修改']);
    await openEditor();
    assert.equal(await count('dialog[open]'), 0);
    assert.equal(await evaluate("document.activeElement.matches('#day-name-form input')"), true);
    await screenshot('day-editor.png');
    await fill('#day-name-form input', '<b>胸</b> & 三頭');
    assert.equal((await tabs())[0], '訓練一 <b>胸</b> & 三頭', '邊打邊更新');
    assert.equal(await count('.day-tabs b'), 0);
    assert.equal(await evaluate("document.querySelector('.plan-save').hidden"), false);
    await click('#day-name-form [type=submit]');
    assert.equal(await count('#day-name-form'), 0);
    assert.equal((await readState()).programs.at(-1).days[0].name, undefined, '還沒儲存');
    await rename('');
    assert.equal((await tabs())[0], '訓練一');
    assert.equal(await evaluate("document.querySelector('.plan-save').hidden"), true, '改回沒有名稱就不算修改');
    // 換到別天就收起；沒按完成也已經在草稿裡。
    await openEditor(); await fill('#day-name-form input', '推'); await click('.day-tabs [data-day="4"]');
    assert.equal(await count('#day-name-form'), 0);
    assert.deepEqual(await tabs(), ['訓練一 推', '訓練二', '訓練三', '訓練四']);
    await click('.plan-tools summary'); await evaluate('window.confirm = () => true'); await click('[data-action=discard-plan]');
    assert.equal(await text('#flash'), '已放棄未儲存的修改');
    assert.equal(await evaluate("document.querySelector('#notice').hidden"), true);
    const box = await evaluate("(({ left, right, top, bottom }) => [left + right - innerWidth, top + bottom - innerHeight].map(Math.round))(document.querySelector('#flash').getBoundingClientRect())");
    assert.ok(box.every(offset => Math.abs(offset) <= 1), `在正中間：${box}`);
    await screenshot('flash-center.png');
    // 點旁邊空白處提早關掉。
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, button: 'left', clickCount: 1, x: 3, y: 300 });
    assert.equal(await evaluate("document.querySelector('#flash').hidden"), true);
    assert.deepEqual(await tabs(), ['訓練一', '訓練二', '訓練三', '訓練四']);
    await rename('胸');
    await click('.day-tabs [data-day="1"]'); await rename('腿');
    await click('[data-action=save-plan]'); await idle();
    let state = await readState();
    assert.equal(featureFormat(state, 28), 28);
    assert.deepEqual(state.programs.at(-1).days.map(day => day.name), ['腿', undefined, undefined, '胸']);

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
      await openEditor(); await pageFits(lang); assert.equal(await fits('.plan-tools'), true, lang);
      await screenshot(`day-editor-320-${lang}.png`);
      await tab('training'); await click('#start-form button.primary'); await waitFor("document.querySelector('.session-card')");
      await pageFits(lang); await screenshot(`day-session-320-${lang}.png`);
      await click('[data-action=leave-session]'); await waitFor("!document.querySelector('.session-card')");
    });
  }));
}
