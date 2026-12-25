// 彈窗、選單與置底列的位置：鍵盤開著、正在收起、收完沒有回報高度時，都要留在看得到的範圍。
import assert from 'node:assert/strict';
import { pageHelpers } from './browser-helpers.mjs';

export async function checkDialogPositions({ check, fresh, evaluate, send, click, waitFor }) {
  const { tab, text } = pageHelpers({ evaluate, send, click, waitFor });
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const viewport = async (height, offsetTop = 0) => {
    await evaluate(`(() => { ${height == null ? 'delete visualViewport.height; delete visualViewport.offsetTop;'
      : `Object.defineProperties(visualViewport, { height: { configurable: true, value: ${height} }, offsetTop: { configurable: true, value: ${offsetTop} } });`}
      for (const type of ['resize', 'scroll']) visualViewport.dispatchEvent(new Event(type)); })()`);
    await wait(60);
  };
  const box = selector => evaluate(`(() => {
    const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find(item => item.offsetHeight && getComputedStyle(item).visibility !== 'hidden');
    if (!element) return null;
    const { top, bottom } = element.getBoundingClientRect(), start = visualViewport.offsetTop;
    return { top: Math.round(top - start), bottom: Math.round(start + visualViewport.height - bottom), scroll: element.scrollTop };
  })()`);
  const inView = async (selector, label) => {
    const place = await box(selector);
    assert.ok(place && place.top >= 0 && place.bottom >= 0, `${label} ${JSON.stringify(place)}`);
    return place;
  };
  const focusValue = (index = 0) => evaluate(`[...document.querySelectorAll('.session-card input[data-actual=value]')].filter(input => input.offsetHeight)[${index}].focus()`);
  const blur = async () => { await evaluate('document.activeElement.blur()'); await wait(60); };
  const start = async () => { await click('#start-form button.primary'); await waitFor("document.querySelector('.session-toolbar')"); };

  await check('輸入重量後點 ⋯：倒數與導覽列不跳到鍵盤上方，進階選項整張都在可視範圍', () => fresh(async () => {
    await start();
    await evaluate(`(() => { const input = document.querySelector('.session-row input[data-actual=value]'); input.value = '5';
      for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true })); })()`);
    await click('[data-action=confirm-row]');
    await waitFor("!document.querySelector('#rest-bar').hidden");
    for (const offset of [0, 150]) {
      await focusValue(1);
      await viewport(465, offset);
      const editing = await box('#rest-bar');
      await blur();
      assert.deepEqual(await box('#rest-bar'), editing, '收鍵盤途中倒數停在原位');
      assert.equal(await box('.bottom-nav'), null, '收鍵盤途中不顯示導覽列');
      await click('[data-action=session-options]');
      await inView('#exercise-dialog', `進階選項 ${offset}`);
      await inView('#exercise-dialog .close', '關閉鈕');
      assert.equal(await box('#rest-bar'), null, '彈窗後面不留倒數列');
      await viewport(null);
      await inView('#exercise-dialog', '鍵盤收完');
      assert.equal((await box('.bottom-nav')).bottom, 0, '導覽列回到底部');
      await click('[data-action=close-dialog]');
    }
    // iPhone 收起鍵盤後高度停在舊值：置底列仍要回到畫面底部。
    await focusValue(1);
    await viewport(465);
    await blur();
    await wait(600);
    assert.equal(await evaluate("Math.round(innerHeight - document.querySelector('.bottom-nav').getBoundingClientRect().bottom)"), 0);
    await viewport(null);
  }));

  await check('進階選項每一頁都從頂端開始；小畫面、橫放與鍵盤下都不超出', () => fresh(async () => {
    try {
      await start();
      for (const [width, height, visible, offset] of [[844, 390], [320, 568], [390, 844, 465, 0], [390, 844, 465, 150]]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
        await viewport(visible, offset);
        for (const page of ['recent', 'swap', 'rest', 'group', 'drops', 'today', 'note']) {
          await click('[data-action=session-options]');
          await evaluate("document.querySelector('#exercise-dialog').scrollTop = 9999");
          await click(`#exercise-dialog [data-page=${page}]`);
          const place = await inView('#exercise-dialog', `${page} ${width}×${height} ${visible}/${offset}`);
          assert.equal(place.scroll, 0, page);
          await evaluate("document.querySelector('#exercise-dialog').scrollTop = 9999");
          await click('[data-action=close-dialog]');
        }
        await click('[data-action=open-plates]');
        await inView('#plate-calculator', '槓片計算機');
        await click('[data-action=close-plates]');
      }
    } finally {
      await viewport(null);
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    }
  }));

  await check('課表選單往放得下的一邊展開，不捲動頁面；鍵盤開著時先收鍵盤', () => fresh(async () => {
    await tab('plan');
    for (const up of [false, true]) {
      await evaluate(`(() => { document.querySelector('[data-tested]')?.removeAttribute('data-tested');
        const menu = [...document.querySelectorAll('.plan-menu')].at(${up ? -1 : 0}); menu.dataset.tested = '';
        const nav = document.querySelector('.bottom-nav').getBoundingClientRect().top;
        scroller.scrollTo(0, ${up ? "scroller.scrollTop + menu.getBoundingClientRect().bottom - nav + 20" : 0}); })()`);
      const before = await evaluate('scroller.scrollTop');
      await click('[data-tested] summary');
      await wait(60);
      await inView('[data-tested] > div', up ? '往上' : '往下');
      assert.equal(await evaluate("document.querySelector('[data-tested]').classList.contains('opens-up')"), up);
      assert.equal(await evaluate('scroller.scrollTop'), before);
      await evaluate("document.querySelector('[data-tested]').open = false");
    }
    await evaluate("scroller.scrollTo(0, 0); document.querySelector('.plan-grid input[type=number]').focus()");
    await viewport(465);
    await click('.plan-menu summary');
    await wait(60);
    assert.equal(await evaluate("document.activeElement.matches('input')"), false);
    await viewport(null);
    await inView('.plan-menu[open] > div', '收鍵盤後');
    await click('.plan-menu[open] [data-action=progression-item]');
    assert.equal((await inView('#exercise-dialog', await text('#exercise-dialog h2'))).scroll, 0);
    await click('[data-action=close-dialog]');
  }));

  // iOS 26 會讓 position: fixed 的元素跟著文件位移（WebKit 297779），電腦瀏覽器重現不了，所以守住結構。
  await check('整份文件不捲動；導覽列、倒數、儲存列與彈窗都不用 position: fixed', () => fresh(async () => {
    const still = async label => {
      const page = await evaluate(`(() => { scroller.scrollTo(0, scroller.scrollHeight); window.scrollTo(0, 500);
        const root = document.scrollingElement, nav = document.querySelector('.bottom-nav').getBoundingClientRect();
        return { scrolls: root.scrollHeight > root.clientHeight || window.scrollY > 0, gap: innerHeight - nav.bottom,
          fixed: [...document.querySelectorAll('.app-shell *, dialog')].filter(item => item.offsetHeight && getComputedStyle(item).position === 'fixed').map(item => item.id || item.className) }; })()`);
      assert.deepEqual(page, { scrolls: false, gap: 0, fixed: [] }, label);
    };
    for (const name of ['training', 'plan', 'history', 'profile']) { await tab(name); await still(name); }
    await tab('plan');
    await click('.plan-menu summary');
    await still('課表選單');
    await click('.plan-menu[open] [data-action=progression-item]');
    await still('課表彈窗');
    await click('[data-action=close-dialog]');
    await tab('training');
    await start();
    await evaluate(`(() => { const input = document.querySelector('.session-row input[data-actual=value]'); input.value = '5';
      for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true })); })()`);
    await click('[data-action=confirm-row]');
    await waitFor("!document.querySelector('#rest-bar').hidden");
    await still('休息倒數');
  }));
}
