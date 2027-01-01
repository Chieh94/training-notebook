// 彈窗、選單與置底列的位置：鍵盤開著、正在收起、收完沒有回報高度時，都要留在看得到的範圍。
import assert from 'node:assert/strict';
import { pageHelpers } from './browser-helpers.mjs';

export async function checkDialogPositions({ check, fresh, evaluate, send, click, waitFor }) {
  const { tab, text } = pageHelpers({ evaluate, send, click, waitFor });
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const viewport = async (height, offsetTop = 0) => {
    await evaluate(`(() => { ${height == null ? 'delete visualViewport.height; delete visualViewport.offsetTop; delete visualViewport.pageTop;'
      : `Object.defineProperties(visualViewport, { height: { configurable: true, value: ${height} }, offsetTop: { configurable: true, value: ${offsetTop} }, pageTop: { configurable: true, value: ${offsetTop} } });`}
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

  await check('鍵盤開著時結束訓練：摘要不自動叫出鍵盤，iPhone 回報舊高度時仍看得到，按「好」可離開', () => fresh(async () => {
    await start();
    await evaluate(`(() => { const input = document.querySelector('.session-row input[data-actual=value]'); input.value = '5';
      for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true })); })()`);
    await click('[data-action=confirm-row]');
    await waitFor("!document.querySelector('#rest-bar').hidden");
    await focusValue(1);
    await viewport(465);
    await click('[data-action=end-session]');
    await waitFor("document.querySelector('#session-summary').open");
    assert.equal(await evaluate("document.activeElement.id"), 'summary-title');
    await wait(600);
    assert.notEqual(await box('.bottom-nav'), null, '不再當作鍵盤開著');
    // 不論回報的高度與位移多離譜，摘要至少露出一塊可以操作的高度。
    for (const height of [812, 465, 59, 0]) for (const offset of [0, 150, 336, 812, 2000]) {
      await viewport(height, offset);
      const seen = await evaluate("(() => { const { top, bottom } = document.querySelector('#session-summary').getBoundingClientRect(); return Math.min(bottom, innerHeight) - Math.max(top, 0); })()");
      assert.ok(seen >= 180, `高 ${height}、推 ${offset}：只露出 ${seen}`);
    }
    await viewport(null);
    // 整個畫面都是結算，點邊緣不會關掉。
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, button: 'left', clickCount: 1, x: 4, y: 4 });
    assert.equal(await evaluate("document.querySelector('#session-summary').open"), true);
    await click('[data-action=close-summary]');
    await waitFor("!document.querySelector('#session-summary').open && document.querySelector('#start-form')");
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
      assert.equal(await evaluate("(() => { const menu = document.querySelector('[data-tested]'); return menu.querySelector('div').getBoundingClientRect().top < menu.getBoundingClientRect().top; })()"), up);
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

  await check('課表有修改時開選單：儲存列不動、不蓋住選單，頁面不捲動也不變長；放不下時在選單內捲動', () => fresh(async () => {
    try {
      await tab('plan');
      await click('.plan-item [data-action=expand-card]');
      await evaluate(`(() => { const input = document.querySelector('.plan-grid [data-plan-field=value]'); input.value = '13'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await waitFor("!document.querySelector('.plan-save').hidden");
      await click('.plan-item [data-action=expand-card]');
      const layout = () => evaluate(`(() => ({ scroll: scroller.scrollTop, height: scroller.scrollHeight,
        save: Math.round(document.querySelector('.plan-save').getBoundingClientRect().top), nav: Math.round(document.querySelector('.bottom-nav').getBoundingClientRect().top) }))()`);
      for (const [width, height] of [[393, 852], [390, 660], [320, 568], [844, 390]]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
        await wait(60);
        const menus = await evaluate("document.querySelectorAll('.plan-menu, .plan-tools').length");
        for (const scroll of [0, 9999]) for (let index = 0; index < menus; index += 1) {
          await evaluate(`scroller.scrollTo(0, ${scroll})`);
          const label = `${width}×${height} 捲到 ${scroll} 第 ${index + 1} 張`, before = await layout();
          await evaluate(`document.querySelectorAll('.plan-menu, .plan-tools')[${index}].querySelector('summary').click()`);
          await wait(40);
          assert.deepEqual(await layout(), before, label);
          const place = await evaluate(`(() => { const list = document.querySelector(':is(.plan-menu, .plan-tools)[open] > div'), { top, bottom } = list.getBoundingClientRect();
            list.scrollTop = 9999; const last = [...list.querySelectorAll('button')].at(-1).getBoundingClientRect();
            return { top, bottom, reach: last.bottom <= bottom && last.bottom <= ${before.save},
              hit: list.contains(document.elementFromPoint(last.left + 9, last.top + last.height / 2)) }; })()`);
          assert.ok(place.top >= 0 && place.bottom <= before.save && place.reach && place.hit, `${label} ${JSON.stringify(place)}`);
          await evaluate("document.querySelector(':is(.plan-menu, .plan-tools)[open]').open = false");
        }
      }
    } finally {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    }
  }));

  await check('課表選單點旁邊就收起，不誤觸底下的控制項；滑動不收，選了項目也會收', () => fresh(async () => {
    const isOpen = () => evaluate("!!document.querySelector(':is(.plan-menu, .plan-tools)[open]')");
    // 取第一個沒被選單或底部列蓋住的點。
    const point = selector => evaluate(`(() => { for (const item of document.querySelectorAll(${JSON.stringify(selector)})) {
      const { left, top, width, height } = item.getBoundingClientRect(), y = top + height / 2;
      for (const x of [left + width / 2, left + 6]) if (item.contains(document.elementFromPoint(x, y))) return { x, y };
    } })()`);
    const touch = (type, at) => send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at.x, y: at.y }] : [] });
    const tap = async at => { await touch('touchStart', at); await touch('touchEnd'); await wait(80); };
    const mouse = async at => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 }); await wait(80); };
    await tab('plan');
    await click('.plan-item [data-action=expand-card]');
    const open = async (selector = '.plan-menu') => { await click(`${selector} > summary`); await wait(60); assert.equal(await isOpen(), true); };
    const plan = () => evaluate("document.querySelector('.plan-page').querySelectorAll('.plan-grid').length + '/' + document.querySelector('.day-tabs [aria-pressed=true], .day-tabs .active')?.textContent");
    const targets = { 空白處: '.plan-page .plan-item-heading', 輸入格: '.plan-grid .field', 按鈕: '.day-tabs button:last-of-type' };
    for (const press of [tap, mouse]) for (const [label, selector] of Object.entries(targets)) {
      await evaluate('scroller.scrollTo(0, 0); document.activeElement.blur()');
      const before = await plan();
      await open();
      const at = await point(selector);
      assert.ok(at, `${label} 沒被選單蓋住`);
      await press(at);
      assert.equal(await isOpen(), false, `${label} 收起`);
      assert.equal(await evaluate("document.activeElement.matches('input')"), false, `${label} 不跳鍵盤`);
      assert.equal(await plan(), before, `${label} 不觸發`);
    }
    // 收起後下一次點擊恢復正常。
    await tap(await point(targets.輸入格));
    assert.equal(await evaluate("document.activeElement.matches('.plan-grid input')"), true);
    await evaluate('document.activeElement.blur()');
    // 再點一次 ⋯ 仍可收起；滑動頁面不收。
    await open(); await tap(await point('.plan-menu > summary')); assert.equal(await isOpen(), false);
    await open();
    const from = await point('.day-tabs button:last-of-type');
    await touch('touchStart', from);
    for (let step = 1; step <= 6; step += 1) await touch('touchMove', { x: from.x, y: from.y - step * 15 });
    await touch('touchEnd'); await wait(200);
    assert.ok(await evaluate('scroller.scrollTop') > 0, '頁面有滑動');
    assert.equal(await isOpen(), true, '滑動不收');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.equal(await isOpen(), false, 'Esc 收起');
    // 選了會開彈窗的項目，選單不留在後面。
    for (const [selector, action] of [['.plan-menu', 'plan-drops'], ['.plan-tools', 'progression-defaults']]) {
      await open(selector);
      await click(`${selector}[open] [data-action=${action}]`);
      await waitFor("document.querySelector('#exercise-dialog').open");
      assert.equal(await isOpen(), false, action);
      await click('[data-action=close-dialog]');
    }
    // 底部列照常一次切換。
    await open(); await tap(await point('[data-tab=history]'));
    assert.equal(await evaluate("document.querySelector('[data-tab=history]').getAttribute('aria-current')"), 'page');
  }));

  // 模擬 iPhone 的座標：鍵盤推動畫面時 scrollY 也跟著變，getBoundingClientRect 從可視範圍算起。
  await check('組休中叫出鍵盤：iPhone 推動畫面後，倒數貼在工具列下，輸入格、彈窗與復原列都看得到', () => fresh(async () => {
    await start();
    await evaluate(`(() => { const input = document.querySelector('.session-row input[data-actual=value]'); input.value = '5';
      for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true })); })()`);
    await click('[data-action=confirm-row]');
    await waitFor("!document.querySelector('#rest-bar').hidden");
    await evaluate(`(() => {
      window.nativeRect = Element.prototype.getBoundingClientRect; window.nativeScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY'); window.pan = 0;
      Element.prototype.getBoundingClientRect = function () { const { x, y, width, height } = nativeRect.call(this); return new DOMRect(x, y - pan, width, height); };
      Object.defineProperty(window, 'scrollY', { configurable: true, get: () => pan });
      for (const key of ['offsetTop', 'pageTop']) Object.defineProperty(visualViewport, key, { configurable: true, get: () => pan }); })()`);
    const push = async (pan, height = 433) => { await evaluate(`window.pan = ${pan}; Object.defineProperty(visualViewport, 'height', { configurable: true, value: ${height} });
      for (const type of ['resize', 'scroll']) visualViewport.dispatchEvent(new Event(type));`); await wait(60); };
    const rect = selector => evaluate(`(() => { const { top, bottom } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { top, bottom }; })()`);
    try {
      for (const index of [1, 2]) for (const pan of [0, 145, 60]) {
        await focusValue(index);
        await push(pan);
        const bar = await rect('#rest-bar'), field = await rect('.session-card input:focus'), toolbar = await rect('.session-toolbar');
        assert.ok(Math.abs(toolbar.top) <= 1, `工具列在可視範圍頂端 ${toolbar.top}`);
        assert.ok(Math.abs(bar.top - toolbar.bottom) <= 1, `第 ${index} 格推 ${pan}：倒數 ${bar.top}，工具列底 ${toolbar.bottom}`);
        assert.ok(field.top >= bar.bottom && field.bottom <= 433, `第 ${index} 格推 ${pan}：輸入格 ${JSON.stringify(field)}`);
      }
      await push(145);
      await evaluate("document.querySelector('#undo-bar').hidden = false");
      const undo = await rect('#undo-bar');
      assert.ok(undo.bottom <= 433 && undo.bottom >= 415, `復原列 ${JSON.stringify(undo)}`);
      await evaluate("document.querySelector('#undo-bar').hidden = true");
      await click('[data-action=session-options]');
      await push(145);
      const box = await rect('#exercise-dialog');
      assert.ok(box.top >= 0 && box.bottom <= 433, `彈窗 ${JSON.stringify(box)}`);
      await click('[data-action=close-dialog]');
    } finally {
      await evaluate(`Element.prototype.getBoundingClientRect = nativeRect; Object.defineProperty(window, 'scrollY', nativeScrollY);
        for (const key of ['offsetTop', 'pageTop', 'height']) delete visualViewport[key]; visualViewport.dispatchEvent(new Event('resize'));`);
    }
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
