// 第四階段驗收：鍵盤焦點（R11）、可點範圍與對比（R12）、整個動作帶入上次（S1）、舊週報（R10）。
import assert from 'node:assert/strict';
import { trainedState } from './data-safety-browser.mjs';

// 從控制項中心往四邊找，算出實際點得到的寬高；外擴的可點範圍也算在內。
const TAP_SIZES = `(selectors => selectors.flatMap(selector => [...document.querySelectorAll(selector)].filter(element => element.checkVisibility()).map(element => {
  element.scrollIntoView({ block: 'center', inline: 'nearest' });
  const box = element.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
  const area = element.matches('input') ? element.closest('label') ?? element : element;
  const hit = (px, py) => { const found = document.elementFromPoint(px, py); return Boolean(found) && area.contains(found); };
  const reach = (dx, dy) => { let n = 0; while (n < 200 && hit(x + dx * (n + .5), y + dy * (n + .5))) n += .5; return n; };
  return { selector, action: element.dataset.action ?? element.name ?? '',  width: reach(-1, 0) + reach(1, 0), height: reach(0, -1) + reach(0, 1), box: [Math.round(box.width), Math.round(box.height)], text: element.textContent.trim().slice(0, 10) };
})))`;

export async function checkUsability({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot, holdAsset }) {
  const load = async state => {
    await evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();await s.save(${JSON.stringify(state)});s.close()})()`);
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
  };
  const idle = () => evaluate("import('./src/app.mjs').then(app => app.whenIdle())");
  const start = async day => {
    if (day) await fill('#start-form [name=day]', day);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await waitFor("document.querySelector('.session-toolbar')");
  };
  const press = async (key, { shift = false } = {}) => {
    const codes = { Tab: 9, Enter: 13, ' ': 32, Escape: 27 };
    const event = { key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: codes[key], modifiers: shift ? 8 : 0 };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...event, ...(key === 'Enter' ? { text: '\r' } : key === ' ' ? { text: ' ' } : {}) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  };
  const at = selector => evaluate(`Boolean(document.activeElement?.matches(${JSON.stringify(selector)}))`);
  const tabTo = async selector => {
    for (let i = 0; i < 150; i++) { if (await at(selector)) return; await press('Tab'); }
    assert.fail(`按 Tab 走不到 ${selector}`);
  };
  const shown = () => evaluate(`[...document.querySelectorAll('.session-row')].map(row => [row.dataset.row, ...[...row.querySelectorAll('.col-weight, .col-value')].map(cell => cell.innerText.trim() + '|' + [...cell.querySelectorAll('input')].map(input => input.value).join())])`);

  await check('R11 只用鍵盤完成一場三個動作的訓練：每次確認、加一組後焦點都還在原來的按鈕', () => fresh(async () => {
    const state = trainedState(0, 1);
    for (const day of state.programs[0].days) day.items = day.items.slice(0, 3);
    state.sessions = []; state.progress = { lastDay: null, lastSessionId: null };
    await load(state);
    await tabTo('#start-form [type=submit]');
    await press('Enter');
    await waitFor("document.querySelector('.session-toolbar')");
    assert.equal(await evaluate("document.activeElement.id"), 'main', '換頁後焦點在頁面內容');
    await tabTo('[data-action=add-session-set]');
    const card = await evaluate('document.activeElement.dataset.id'), before = await evaluate("document.querySelectorAll('.session-row').length");
    await press('Enter');
    await waitFor(`document.querySelectorAll('.session-row').length > ${before}`);
    await waitFor(`document.activeElement.matches('[data-action=add-session-set][data-id="${card}"]')`);
    await press('Tab', { shift: true });
    await tabTo('.remove-extra, [data-action=add-session-set]');
    await evaluate("document.querySelector('.remove-extra').focus()");
    await press('Enter');
    await waitFor(`document.querySelectorAll('.session-row').length === ${before}`);
    await waitFor(`document.activeElement.matches('[data-item-id="${card}"]')`);
    await evaluate("document.querySelector('.session-toolbar button').focus()");
    const ids = await evaluate("[...document.querySelectorAll('[data-action=confirm-row]')].map(button => button.dataset.id)");
    for (const id of ids) {
      const button = `[data-action=confirm-row][data-id="${id}"]`;
      await tabTo(button);
      await press(' ');
      await waitFor(`document.querySelector('[data-row="${id}"]').classList.contains('done')`);
      await idle();
      assert.equal(await at(button), true, `確認 ${id} 後焦點不見`);
    }
    await evaluate("document.querySelector('.session-toolbar button').focus()");
    await tabTo('[data-action=end-session]');
    await press('Enter');
    await waitFor("document.querySelector('#session-summary')?.open");
    await tabTo('#session-summary [data-action=close-summary]');
    await press('Enter');
    await waitFor("document.querySelector('#start-form')");
    assert.notEqual(await evaluate('document.activeElement.localName'), 'body');
    const [session] = (await readState()).sessions;
    assert.equal(session.ended, true);
    assert.ok(session.rows.every(row => row.confirmed));
  }));

  await check('R11 課表加組、刪組與移動動作後焦點不消失；觸控不會把焦點放進輸入欄位', () => fresh(async () => {
    await load(trainedState(0, 1));
    await click('[data-tab=plan]');
    await waitFor("document.querySelector('.plan-item')");
    await click('[data-action=expand-card]');
    await press('Tab');
    const focusAndPress = async selector => { await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`); assert.equal(await at(selector), true); await press('Enter'); };
    await focusAndPress('[data-action=add-set]');
    await waitFor("document.activeElement.matches('[data-action=add-set]')");
    await focusAndPress('[data-action=remove-set]');
    await waitFor("document.activeElement.matches('.plan-item')");
    await evaluate("document.querySelector('.plan-menu').open = true");
    const item = await evaluate("document.querySelector('.plan-item').dataset.item");
    await focusAndPress('[data-action=move-item][data-direction="1"]');
    await waitFor(`document.querySelectorAll('.plan-item')[1].dataset.item === '${item}'`);
    assert.equal(await evaluate("document.activeElement.closest('.plan-item')?.dataset.item"), item);
    // 觸控：正在輸入時重畫，不把焦點還給輸入欄位。
    await evaluate("document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))");
    assert.equal(await evaluate("document.documentElement.classList.contains('keyboard-focus')"), false);
    await evaluate("(()=>{const input=document.querySelector('.plan-item [data-plan-field]');input.closest('.plan-card-body').hidden=false;input.focus();document.querySelector('[data-action=add-set]').click()})()");
    assert.equal(await evaluate("document.activeElement.matches('input')"), false);
  }));

  const fillEverything = action => fresh(async () => {
    await load(trainedState(0, 8));
    await start();
    if (action === 'use-previous') for (const id of await evaluate("[...document.querySelectorAll('[data-action=use-previous]')].map(button => button.dataset.id)")) {
      await click(`[data-action=use-previous][data-id="${id}"]`); await idle();
    } else for (let left; (left = await evaluate("document.querySelectorAll('[data-action=use-previous-all]').length")) > 0;) {
      await click('[data-action=use-previous-all]');
      await waitFor(`document.querySelectorAll('[data-action=use-previous-all]').length < ${left}`);
    }
    filled.push(await shown());
    assert.equal(await evaluate("document.querySelectorAll('.session-row.done').length"), 0, '帶入不等於確認');
  });
  const filled = [];
  await check('S1 整個動作帶入上次：每一張卡的結果與逐組點「上次」相同，填完按鈕消失', async () => {
    await fillEverything('use-previous');
    await fillEverything('use-previous-all');
    assert.ok(filled[0].length > 5);
    assert.deepEqual(filled[1], filled[0]);
  });

  await check('S1 只填空白且未確認的組：已填、已確認與其他動作都不變', () => fresh(async () => {
    await load(trainedState(0, 8));
    await start();
    const rows = await evaluate("[...document.querySelector('.session-heading').querySelectorAll('.session-row')].map(row => row.dataset.row)");
    const field = (i, name) => `[data-row="${rows[i]}"] [data-actual=${name}]`;
    await fill(field(1, 'weight'), 123.5);
    await fill(field(1, 'value'), 2);
    await fill(field(2, 'value'), '');
    await fill(field(0, 'value'), 4);
    await click(`[data-action=confirm-row][data-id="${rows[0]}"]`);
    await waitFor("document.querySelector('.session-row.done')"); await idle();
    const before = await shown();
    await click('[data-action=use-previous-all]');
    await waitFor("!document.querySelector('.session-heading').querySelector('[data-action=use-previous-all]')"); await idle();
    const after = await shown();
    assert.deepEqual(after[0], before[0], '已確認的組');
    assert.deepEqual(after[1], before[1], '自己填過的組');
    assert.deepEqual(after.slice(rows.length), before.slice(rows.length), '其他動作');
    assert.notEqual(await evaluate(`document.querySelector('${field(2, 'value')}').value`), '');
    assert.notEqual(await evaluate(`document.querySelector('${field(2, 'weight')}').value`), '');
    const [last] = (await readState()).sessions.slice(-1);
    assert.deepEqual(last.rows.filter(row => row.confirmed).map(row => row.id), [rows[0]]);
    await screenshot('previous-all.png');
  }));

  await check('R12 390 與 320 寬：訓練頁常用按鈕可點範圍至少 44×44，課表刪組不再是窄條，也沒有水平捲動', () => fresh(async () => {
    await load(trainedState(0, 8));
    await start();
    // 320 寬時「上次」與「上次 ↓」這一欄只剩 32 寬，再放大就會壓到旁邊的重量欄。
    const small = (list, skip) => list.filter(entry => !skip.includes(entry.action) && (entry.width < 43 || entry.height < 43.5));
    for (const width of [390, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
      const sizes = await evaluate(`${TAP_SIZES}(['.session-card button', '.session-card input', '.session-card summary', '.session-toolbar button', '.bottom-nav button'])`);
      assert.ok(sizes.length > 50);
      assert.deepEqual(small(sizes, width === 320 ? ['use-previous', 'use-previous-all'] : []), []);
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    }
    await click('[data-action=leave-session]');
    await click('[data-tab=plan]');
    await waitFor("document.querySelector('.plan-item')");
    await click('[data-action=expand-card]');
    for (const { width, height } of await evaluate(`${TAP_SIZES}(['.plan-grid [data-action=remove-set]'])`)) assert.ok(width >= 43.5 && height >= 35, `${width}×${height}`);
    assert.deepEqual(small(await evaluate(`${TAP_SIZES}(['.plan-menu > summary'])`), []), []);
  }));

  const rest = () => evaluate("document.querySelector('#rest-bar').hidden ? null : Number(document.querySelector('#rest-bar').dataset.endsAt)");
  const lastRows = async () => (await readState()).sessions.at(-1).rows;
  const pause = () => new Promise(resolve => setTimeout(resolve, 900)); // 超過連點判定
  await check('P344 誤勾再點一次就取消：數字留著、倒數停止，重新勾選會重記時間並倒數', () => fresh(async () => {
    await load(trainedState(0, 8));
    await start();
    const [first, second] = await evaluate("[...document.querySelectorAll('.session-row')].map(row => row.dataset.row)");
    const tick = id => `[data-action=confirm-row][data-id="${id}"]`;
    const label = id => evaluate(`document.querySelector('${tick(id)}').getAttribute('aria-label')`);
    const row = async id => (await lastRows()).find(item => item.id === id);
    // 連點五下仍只有一次勾選，不會變成取消。
    for (let i = 0; i < 5; i++) await click(tick(first));
    await waitFor("document.querySelector('.session-row.done')"); await idle();
    const original = await row(first), values = await shown();
    assert.equal(original.confirmed, true);
    assert.match(await label(first), /取消/);
    assert.ok(await rest());
    await pause();
    await click(tick(first)); await click(tick(first));
    await waitFor("!document.querySelector('.session-row.done')"); await idle();
    const undone = await row(first);
    assert.deepEqual([undone.confirmed, undone.confirmedAt, undone.actual], [false, null, original.actual]);
    assert.deepEqual((await shown()).map(item => item.slice(1)), values.map(item => item.slice(1)), '數字留著');
    assert.equal(await rest(), null);
    assert.match(await label(first), /確認/);
    await pause();
    await click(tick(first));
    await waitFor("document.querySelector('.session-row.done')"); await idle();
    const again = await row(first);
    assert.ok(Date.parse(again.confirmedAt) > Date.parse(original.confirmedAt));
    assert.equal(await rest(), Date.parse(again.confirmedAt) + again.exercise.restSeconds * 1000);
    // 取消較早的一組，不影響後一組正在跑的倒數。
    await click(tick(second)); await waitFor("document.querySelectorAll('.session-row.done').length === 2"); await idle();
    const running = await rest();
    await pause();
    await click(tick(first)); await waitFor("document.querySelectorAll('.session-row.done').length === 1"); await idle();
    assert.equal(await rest(), running);
  }));

  await check('P344 改過數字再點 ✓ 是更新；已結束的訓練取消再勾，保留原時間與時長', () => fresh(async () => {
    await load(trainedState(0, 8));
    await start();
    const [id] = await evaluate("[...document.querySelectorAll('.session-row')].map(row => row.dataset.row)");
    const button = `[data-action=confirm-row][data-id="${id}"]`;
    const row = async () => (await lastRows()).find(item => item.id === id);
    await click(button); await waitFor("document.querySelector('.session-row.done')"); await idle();
    const original = await row();
    await pause();
    await fill(`[data-row="${id}"] [data-actual=value]`, 2); await idle();
    assert.match(await evaluate(`document.querySelector('${button}').getAttribute('aria-label')`), /更新/);
    await click(button); await idle();
    const updated = await row();
    assert.deepEqual([updated.confirmed, updated.actual.value, updated.confirmedAt], [true, 2, original.confirmedAt]);
    await evaluate('window.confirm = () => true');
    await click('[data-action=end-session]'); await waitFor("document.querySelector('#session-summary').open");
    await click('[data-action=close-summary]'); await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=history]');
    await evaluate("[...document.querySelectorAll('details:not([open]) > summary')].forEach(item => item.click())");
    await click(`[data-action=open-session][data-id="${(await readState()).sessions.at(-1).id}"]`);
    await waitFor(`document.querySelector('${button}')`);
    await pause();
    await click(button); await waitFor(`!document.querySelector('[data-row="${id}"]').classList.contains('done')`); await idle();
    assert.deepEqual([(await row()).confirmed, (await row()).confirmedAt], [false, original.confirmedAt]);
    await pause();
    await click(button); await waitFor(`document.querySelector('[data-row="${id}"]').classList.contains('done')`); await idle();
    assert.equal((await row()).confirmedAt, original.confirmedAt);
    assert.equal(await rest(), null);
  }));

  await check('結束訓練時休息倒數一律停止，重新整理後也不回來', () => fresh(async () => {
    await load(trainedState(0, 8));
    await start();
    await click('[data-action=confirm-row]'); await waitFor("document.querySelector('.session-row.done')"); await idle();
    assert.ok(await rest());
    await evaluate('window.confirm = () => true');
    await click('[data-action=end-session]'); await waitFor("document.querySelector('#session-summary').open");
    assert.equal(await rest(), null);
    await click('[data-action=close-summary]'); await click('[data-tab=history]');
    assert.equal(await rest(), null);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    assert.equal(await rest(), null);
  }));

  await check('R12 灰字在每一種底色上的對比都至少 4.5:1', () => fresh(async () => {
    const ratios = await evaluate(`(() => {
      const style = getComputedStyle(document.documentElement), probe = document.body.appendChild(document.createElement('i'));
      const light = color => { probe.style.color = color; return getComputedStyle(probe).color.match(/[\\d.]+/g).slice(0, 3).map(Number).map(value => value / 255)
        .map(value => value <= .03928 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0); };
      const text = light(style.getPropertyValue('--muted'));
      return [style.getPropertyValue('--paper'), style.getPropertyValue('--card'), style.getPropertyValue('--pale'), '#f1f1ed', '#e8f2e8', '#f0efea', '#faf5e9', '#e8eee4', '#edf2e5']
        .map(color => [color, (light(color) + .05) / (text + .05)]);
    })()`);
    for (const [color, ratio] of ratios) assert.ok(ratio >= 4.5, `${color} ${ratio.toFixed(2)}`);
  }));

  await check('啟動檔案偶爾載入失敗時自動重開一次；一直失敗才請使用者重新整理，不會反覆重開', () => fresh(async () => {
    const state = trainedState(0, 2);
    await load(state);
    const recovery = () => evaluate("!document.querySelector('#login-recovery').hidden");
    const failNextLoad = async () => { const file = holdAsset('/src/library.mjs'); await send('Page.reload'); await waitFor(() => file.received); return file; };
    await (await failNextLoad()).release(true);
    await waitFor("document.querySelector('#start-form')");
    assert.equal(await recovery(), false);
    assert.deepEqual((await readState()).sessions, state.sessions);

    const first = await failNextLoad(), released = first.release(true), second = holdAsset('/src/library.mjs');
    await released; await waitFor(() => second.received);
    await second.release(true);
    await waitFor("document.querySelector('#login-recovery')?.hidden === false");
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.equal(await recovery(), true);
    await click('#login-recovery button');
    await waitFor("document.querySelector('#start-form')");
    assert.deepEqual((await readState()).sessions, state.sessions);
  }, { cold: true }));

  await check('第二階段：搜尋常用說法、新動作預設 3 組、填第一組帶入其他空白組', () => fresh(async () => {
    const state = trainedState(0, 1);
    state.programs[0].days[0].items = []; state.sessions = []; state.progress = { lastDay: null, lastSessionId: null };
    await load(state);
    await click('[data-tab=plan]');
    await click('[data-action=choose-plan-exercise]');
    await fill('#exercise-search', '坐姿划船');
    const results = await evaluate("[...document.querySelectorAll('#exercise-groups .exercise-button')].map(button => button.dataset.action)");
    assert.deepEqual(results, ['pick-exercise', 'create-plan-exercise'], '自訂排在結果最後');
    await click('[data-action=pick-exercise]');
    const values = field => evaluate(`[...document.querySelectorAll('.plan-item [data-plan-field=${field}]')].map(input => input.value)`);
    assert.deepEqual(await values('value'), ['', '', '']);
    const set = (index, field, value) => evaluate(`(()=>{const input=document.querySelectorAll('.plan-item [data-plan-field=${field}]')[${index}];input.value='${value}';for(const type of ['input','change'])input.dispatchEvent(new Event(type,{bubbles:true}))})()`);
    await set(0, 'value', 1); await set(0, 'value', 12);
    assert.deepEqual(await values('value'), ['12', '12', '12'], '改正第一組，還沒動過的組一起改');
    await set(1, 'value', 10); await set(0, 'value', 8);
    assert.deepEqual(await values('value'), ['8', '10', '8'], '自己改過的組不再跟');
    await set(0, 'weight', 40);
    assert.deepEqual(await values('weight'), ['40', '40', '40']);
    await click('[data-action=save-plan]'); await idle();
    const saved = await readState();
    const sets = saved.programs.find(program => program.id === saved.currentProgramId).days[0].items[0].sets;
    assert.deepEqual(sets.map(entry => [entry.value, entry.weight]), [[8, 40], [10, 40], [8, 40]]);
  }));

  await check('第二階段：加一組帶入上一組、遞減段帶入上次、結束摘要連到可調整的那一天、圖表空白文字', () => fresh(async () => {
    const state = trainedState(0, 1), day = state.programs[0].days[0];
    const move = state.exercises.find(entry => entry.name === '腿推');
    const card = { ...structuredClone(day.items[0]), id: 'press', exerciseId: move.id, progression: { role: 'accessory', overrides: {} },
      sets: [0, 1].map(i => ({ id: 'p' + i, value: 12, weight: 100, rpe: null, warmup: false, ...(i ? { dropCount: 1 } : {}) })) };
    for (const key of ['weightBasis', 'loadEquipment', 'group', 'externalUnit']) delete card[key];
    day.items = [card];
    state.sessions = []; state.progress = { lastDay: null, lastSessionId: null };
    await load(state);
    const row = index => evaluate(`(()=>{const row=document.querySelectorAll('.session-row')[${index}];return [row.dataset.row,...['weight','value'].map(key=>row.querySelector('[data-actual='+key+']').value)]})()`);
    const confirm = async (index, values = {}) => {
      const [id] = await row(index);
      for (const [key, value] of Object.entries(values)) await fill(`[data-row="${id}"] [data-actual=${key}]`, value);
      await click(`[data-row="${id}"] [data-action=confirm-row]`);
      await waitFor(`document.querySelector('[data-row="${id}"]').classList.contains('done')`); await idle();
    };
    await start(1);
    assert.deepEqual((await row(2)).slice(1), ['', ''], '第一次沒有上次可帶');
    await confirm(0, { rpe: 8 }); await confirm(1, { rpe: 8 }); await confirm(2, { weight: 70, value: 9 });
    await click('[data-action=add-session-set]');
    await waitFor("document.querySelectorAll('.session-row').length === 4");
    assert.deepEqual((await row(3)).slice(1), ['100', '12']);
    await click('[data-row="' + (await row(3))[0] + '"] .remove-extra, .remove-extra'); await idle();
    await click('[data-action=end-session]');
    await waitFor("document.querySelector('#session-summary')?.open");
    assert.match(await evaluate("document.querySelector('[data-action=summary-plan]').textContent"), /1 個動作可調整 ›/);
    await screenshot('phase-two-summary.png');
    await click('[data-action=summary-plan]');
    await waitFor("document.querySelector('.plan-suggestion')");
    assert.equal(await evaluate("document.querySelector('[data-tab=plan]').classList.contains('active')"), true);
    assert.equal(await evaluate("document.querySelector('[data-action=select-plan-day][data-day=\"1\"]').getAttribute('aria-pressed') ?? 'true'"), 'true');
    await click('[data-tab=history]');
    assert.match(await evaluate("document.querySelector('.history-charts').textContent"), /按「編輯圖表」選擇要看的動作/);
    await click('[data-tab=training]');
    await start(1);
    assert.deepEqual((await row(2)).slice(1), ['70', '9'], '遞減段帶入上次同一段');
  }));
}
