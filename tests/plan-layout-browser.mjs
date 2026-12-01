import assert from 'node:assert/strict';
import { createState, currentProgram, reviseProgram } from '../src/core.mjs';

export async function checkPlanLayout({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot }) {
  const stored = await readState();
  const fixture = createState('2026-11-23');
  const days = currentProgram(fixture).days;
  const load = async state => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(state)}); } finally { store.close(); }
    })()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
  };
  const selectItem = id => `[data-item="${id}"]`;
  const moveNamed = name => fixture.exercises.find(move => move.name === name);
  const addMove = async (query, name) => {
    await click('[data-action=choose-plan-exercise]');
    assert.equal(await evaluate("document.querySelector('#page-title').textContent"), '選擇動作');
    assert.equal(await evaluate("document.querySelector('#page-action').textContent"), '取消');
    await fill('#exercise-search', query);
    await click(`[data-action=pick-exercise][data-id="${moveNamed(name).id}"]`);
    assert.equal(await evaluate("document.activeElement.querySelector('h3')?.textContent"), name);
    return evaluate('document.activeElement.dataset.item');
  };
  const mobile = async width => send('Emulation.setDeviceMetricsOverride', { width, height:844, deviceScaleFactor:1, mobile:true });
  await check('§17.9 預設十一列表格高度、欄位讀屏名稱、固定儲存與兩種手機寬度', async () => {
    await mobile(390);
    await load(fixture); await click('[data-tab=plan]');
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), true);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.plan-item'), c => c.querySelectorAll('.set-editor').length)"), [4,2,2,3]);
    assert.equal(await evaluate("document.querySelector('[data-plan-field=value]').labels[0].textContent"), '低背槓深蹲 第 1 組 目標次數');
    assert.equal(await evaluate("document.querySelectorAll('.set-editor').length"), 11);
    if (await evaluate("!document.querySelector('#rest-bar').hidden")) {
      assert.equal(await evaluate("document.querySelector('.plan-save').getBoundingClientRect().bottom <= document.querySelector('#rest-bar').getBoundingClientRect().top"), true);
      await click('[data-action=skip-rest]');
    }
    const height = await evaluate('document.documentElement.scrollHeight');
    assert.ok(height <= 3337 / 2, `完整頁面高 ${height}px；v7.2 在同一份預設課表為 3337px`);
    assert.equal(await evaluate("Math.abs(document.querySelector('.plan-save').getBoundingClientRect().bottom - document.querySelector('.bottom-nav').getBoundingClientRect().top) < 2"), true);
    assert.equal(await evaluate("document.querySelector('.plan-save button').offsetWidth === document.querySelector('.plan-item').offsetWidth"), true);
    await screenshot('mobile-redesigned-plan.png');
    for (const width of [320,390]) {
      await mobile(width);
      assert.equal(await evaluate(`document.documentElement.scrollWidth === innerWidth &&
        [...document.querySelectorAll('.set-editor')].every(row => {
          const bounds = row.closest('.plan-item').getBoundingClientRect();
          const cells = [...row.children].map(cell => cell.getBoundingClientRect());
          return cells.every(cell => cell.left >= bounds.left && cell.right <= bounds.right &&
            Math.abs((cell.top + cell.bottom) / 2 - (cells[0].top + cells[0].bottom) / 2) < 1);
        })`), true);
    }
  });
  await check('§17.9 天數只裁草稿，五日頁籤、動作選單與快速組數逐欄儲存', async () => {
    await fill('#day-count', 2); await click('[data-tab=history]');
    assert.equal(currentProgram(await readState()).days.length, 4);
    await load(fixture); await click('[data-tab=plan]');
    await fill('#day-count', 5);
    await click('[data-action=select-plan-day][data-day="5"]');
    assert.equal(await evaluate("document.querySelector('.day-tabs .selected').textContent"), '訓練五');
    assert.equal(await evaluate("document.querySelectorAll('.plan-grid').length"), 0);
    await click('[data-action=select-plan-day][data-day="1"]');
    const first = selectItem(days[0].items[0].id), second = selectItem(days[0].items[1].id);
    assert.equal(await evaluate(`document.querySelector('${first} [data-direction="-1"]')`), null);
    assert.equal(await evaluate(`document.querySelector('${selectItem(days[0].items.at(-1).id)} [data-direction="1"]')`), null);
    await click(second + ' summary'); await click(second + ' [data-direction="-1"]');
    assert.equal(await evaluate("document.querySelector('.plan-item').dataset.item"), days[0].items[1].id);
    await click(first + ' [data-action=quick-sets][data-count="4"]');
    assert.equal(await evaluate(`document.querySelectorAll('${first} .set-editor').length`), 8);
    await fill(first + ' [data-plan-field=rpe]', 9);
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), false);
    await click('[data-action=save-plan]'); await saved();
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), true);
    const after = await readState(), actual = currentProgram(after);
    const expected = structuredClone(days);
    expected.push({ day:5, items:[] });
    const items = expected[0].items;
    [items[0],items[1]] = [items[1],items[0]];
    items[1].sets[0].rpe = 9;
    const newSets = actual.days[0].items[1].sets.slice(4);
    assert.equal(new Set(newSets.map(set => set.id)).size, 4);
    items[1].sets.push(...newSets.map(set => ({ id:set.id, value:4, weight:null, rpe:null, warmup:false })));
    assert.deepEqual(actual.days, currentProgram(reviseProgram(fixture, expected, actual.effectiveDate)).days);
  });
  await check('§17.9 既有動作沿用 id、無重量的秒數表頭、次數與 RPE 等欄跨卡對齊', async () => {
    await load(fixture); await click('[data-tab=plan]');
    const row = await addMove('划船', '胸靠划船');
    const bench = await addMove('臥推', '槓鈴臥推');
    await click(selectItem(bench) + ' [data-action=add-set]');
    const plank = await addMove('棒式', '棒式');
    await click(selectItem(plank) + ' [data-action=add-set]');
    assert.equal(await evaluate(`document.querySelector('${selectItem(plank)} .plan-grid-head').innerText.replace(/\\s+/g,'')`), '組秒RPE');
    assert.equal(await evaluate(`document.querySelector('${selectItem(plank)} [data-plan-field=weight]')`), null);
    const coords = selector => evaluate(`['[data-plan-field=value]','[data-plan-field=rpe]','[data-action=remove-set]'].map(s =>
      document.querySelector(${JSON.stringify(selector)}+' '+s).getBoundingClientRect().x)`);
    const expected = await coords(selectItem(bench));
    assert.deepEqual(await coords(selectItem(days[0].items[3].id)), expected);
    assert.deepEqual(await coords(selectItem(plank)), expected);
    await click('[data-action=save-plan]'); await saved();
    const after = await readState();
    assert.equal(currentProgram(after).days[0].items.find(item => item.id === row).exerciseId, moveNamed('胸靠划船').id);
    assert.deepEqual(after.exercises, fixture.exercises);
  });
  await load(stored);
}
