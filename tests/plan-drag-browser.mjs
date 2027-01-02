import assert from 'node:assert/strict';
import { reportHelpers } from './browser-helpers.mjs';
import { createState, currentProgram } from '../src/core.mjs';

export async function checkPlanDrag({ check, evaluate, send, waitFor, click, saved, readState, screenshot }) {
  const original = await readState();
  const fixture = createState('2026-12-02');
  const days = currentProgram(fixture).days;
  const ids = days[0].items.map(item => item.id);
  const reordered = [ids[2], ids[0], ids[1], ids[3]];
  const order = () => evaluate("Array.from(document.querySelectorAll('.plan-item'), card => card.dataset.item)");
  const handle = id => `[data-item="${id}"] .plan-drag-handle`;
  const firstHandle = handle(ids[0]), thirdHandle = handle(ids[2]);
  const load = async state => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(state)}); } finally { store.close(); }
    })()`);
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
  };
  const point = (selector, scroll = false) => evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (${scroll}) element.scrollIntoView({block: 'center', behavior: 'instant'});
    const rect = element.getBoundingClientRect();
    return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
  })()`);
  const touch = (type, position) => send('Input.dispatchTouchEvent', {
    type, touchPoints: position ? [position] : [],
  });
  const top = () => evaluate('scroller.scrollTo({top: 0, behavior: "instant"})');

  await check('P105 手指在表格可捲動，按把手才排序，靠近下緣自動捲動，手勢中斷保留原順序', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await load(fixture);
    await click('[data-tab=plan]');
    await top();
    assert.deepEqual(await order(), ids);
    assert.equal(await evaluate(`[...document.querySelectorAll('.plan-item-heading')].every(heading => {
      const grip = heading.querySelector('.plan-drag-handle');
      const title = heading.querySelector('h3');
      const text = document.createRange();
      text.selectNodeContents(title);
      const handleBounds = grip.getBoundingClientRect(), titleBounds = title.getBoundingClientRect();
      const menuBounds = heading.querySelector('summary').getBoundingClientRect();
      return grip.getAttribute('aria-label') === '拖曳以調整 ' + title.textContent + ' 順序'
        && handleBounds.right <= titleBounds.left && titleBounds.right <= menuBounds.left
        && titleBounds.top < handleBounds.bottom && menuBounds.right <= innerWidth
        && text.getClientRects().length === 1 && scroller.scrollWidth <= innerWidth;
    })`), true);
    await screenshot('mobile-plan-handles.png');
    for (const [language, label] of [['en', /drag/i], ['ja', /ドラッグ/]]) {
      await evaluate(`import('./src/i18n.mjs').then(i18n => i18n.setLanguage('${language}'))`);
      const gripName = await evaluate("document.querySelector('.plan-drag-handle').getAttribute('aria-label')");
      assert.match(gripName, label);
      assert.ok(gripName.includes(await evaluate("document.querySelector('.plan-item h3').textContent")));
    }
    await evaluate("import('./src/i18n.mjs').then(i18n => i18n.setLanguage('zh-Hant'))");

    for (const id of ids.slice(0,2)) await click(`[data-item="${id}"] .plan-item-title`);
    await top();
    const cell = await point('.plan-item .set-editor > span');
    // 原生觸控捲動含放手後的慣性；下一個手勢要使用停穩後的把手座標。
    await evaluate(`window.tableScrollEnded = false;
      scroller.addEventListener('scrollend', () => { window.tableScrollEnded = true; }, { once: true });`);
    await touch('touchStart', cell);
    for (const distance of [20, 50, 80, 110]) await touch('touchMove', { x: cell.x, y: cell.y - distance });
    await touch('touchEnd');
    await waitFor('scroller.scrollTop > 30 && window.tableScrollEnded');
    assert.deepEqual(await order(), ids);
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), true);
    await top();
    await waitFor('scroller.scrollTop === 0');

    const first = await point(firstHandle);
    await touch('touchStart', first);
    await touch('touchMove', { x: first.x, y: 837 });
    await waitFor("document.querySelector('.plan-item.is-dragging') && scroller.scrollTop > 70");
    await touch('touchCancel');
    assert.deepEqual(await order(), ids);
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), true);
  });

  await check('P105 觸控將第三個動作拖至第一個，放開改草稿，離開課表恢復原順序', async () => {
    const start = await point(thirdHandle, true);
    await touch('touchStart', start);
    await touch('touchMove', { x: start.x + 10, y: start.y - 95 });
    await waitFor("document.querySelector('.plan-item.is-dragging') && document.querySelector('.plan-drop-slot')");
    await screenshot('mobile-plan-dragging.png');
    await touch('touchMove', { x: start.x, y: 6 });
    await waitFor('scroller.scrollTop === 0');
    await touch('touchEnd');
    assert.deepEqual(await order(), reordered);
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), false);
    assert.deepEqual(currentProgram(await readState()).days, days);
    await evaluate("Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText:async text => { window.copiedPlan = text; }}})");
    await reportHelpers({ evaluate, click, waitFor }).copyPlan();
    const copied = await evaluate('window.copiedPlan');
    const names = days[0].items.map(item => fixture.exercises.find(move => move.id === item.exerciseId).name);
    assert.match(copied, /^# 課表草稿（尚未儲存）/);
    assert.deepEqual(copied.split('## 訓練二')[0].match(/^\d+\. [^（]+/gm),
      [names[2], names[0], names[1], names[3]].map((name, index) => (index + 1) + '. ' + name));
    const moved = `[data-item="${ids[2]}"]`;
    await click(moved + ' summary');
    await click(moved + ' [data-action=plan-exercise-settings]');
    await click('#exercise-form [name=trackRack]');
    await click('#exercise-form [type=submit]');
    await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.deepEqual(await order(), reordered);
    assert.equal((await readState()).exercises.find(move => move.id === days[0].items[2].exerciseId).trackRack, true);
    await click('[data-tab=history]');
    await click('[data-tab=plan]');
    assert.deepEqual(await order(), ids);
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), true);
  });

  await check('P105 桌面滑鼠跨卡排序，儲存重開及開始訓練沿用新順序，其他訓練日維持原序', async () => {
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 950, deviceScaleFactor: 1, mobile: false });
    await load(fixture);
    await click('[data-tab=plan]');
    await top();
    // Bring the starting handle above the fixed export/save controls.
    await evaluate(`(() => {
      const bottom = document.querySelector('${thirdHandle}').getBoundingClientRect().bottom;
      const footer = (document.querySelector('.plan-save:not([hidden])') ?? document.querySelector('.bottom-nav')).getBoundingClientRect().top;
      scroller.scrollBy({ top: Math.max(0, bottom + 35 - footer), behavior: 'instant' });
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    })()`);
    const start = await point(thirdHandle);
    assert.equal(await evaluate(`document.elementFromPoint(${start.x}, ${start.y}).closest('.plan-drag-handle') === document.querySelector('${thirdHandle}')`), true);
    const mouse = (type, position, pressed) => send('Input.dispatchMouseEvent', {
      type, ...position, button: type === 'mouseMoved' ? 'none' : 'left', buttons: pressed ? 1 : 0, clickCount: 1,
    });
    await mouse('mouseMoved', start, false);
    await mouse('mousePressed', start, true);
    await mouse('mouseMoved', { x: start.x, y: start.y - 16 }, true);
    await waitFor("document.querySelector('.plan-item.is-dragging')");
    // On taller cards the first handle can be above the viewport. Drag to the
    // visible top edge and let the page scroll before releasing the pointer.
    const end = { x: start.x, y: 6 };
    await mouse('mouseMoved', end, true);
    await waitFor(`scroller.scrollTop === 0 && document.querySelector('.plan-drop-slot + [data-item="${ids[0]}"]')`);
    await mouse('mouseReleased', end, false);
    assert.deepEqual(await order(), reordered);
    const movedCard = `[data-item="${ids[2]}"]`;
    assert.equal(await evaluate(`document.querySelector('${movedCard} [data-direction="-1"]')`), null);
    assert.equal(await evaluate(`document.querySelector('${movedCard} [data-direction="1"]').dataset.id`), ids[2]);
    await click('[data-action=save-plan]');
    await saved();
    const after = currentProgram(await readState()).days;
    assert.deepEqual(after[0].items, [days[0].items[2], days[0].items[0], days[0].items[1], days[0].items[3]]);
    assert.deepEqual(after.slice(1), days.slice(1));
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=plan]');
    assert.deepEqual(await order(), reordered);
    const pressEnter = async selector => {
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
      await send('Input.dispatchKeyEvent', { ...key, type: 'keyDown', text: '\r' });
      await send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' });
    };
    await pressEnter(movedCard + ' summary');
    await waitFor(`document.querySelector('${movedCard} details').open`);
    await pressEnter(movedCard + ' [data-direction="1"]');
    assert.deepEqual(await order(), [ids[0], ids[2], ids[1], ids[3]]);
    await pressEnter(movedCard + ' summary');
    await waitFor(`document.querySelector('${movedCard} details').open`);
    await pressEnter(movedCard + ' [data-direction="-1"]');
    assert.deepEqual(await order(), reordered);
    await click('[data-tab=training]');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.session-heading'), card => card.dataset.itemId)"), reordered);
    assert.equal(await evaluate("document.querySelector('.plan-drag-handle')"), null);
  });
  await load(original);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
}
