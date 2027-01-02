// 五項新功能驗收：訓練中螢幕不關、各部位週訓練量總覽、這次改做別的動作、貼回課表修改、長期回顧。
import assert from 'node:assert/strict';
import { pageHelpers, reportHelpers, featureFormat } from './browser-helpers.mjs';
import { trainedState } from './data-safety-browser.mjs';

export async function checkFiveFeatures({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot }) {
  const { openExports, copyPlan, exportReport, pasteReply } = reportHelpers({ evaluate, click, fill, waitFor });
  const page = pageHelpers({ evaluate, send, click, waitFor });
  const { reload, load, tab, idle, text, width, moved, pick } = page;
  const start = async () => {
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await waitFor("document.querySelector('.session-toolbar')");
  };
  const fits = () => evaluate('scroller.scrollWidth <= innerWidth');
  const plan = state => state.programs.find(entry => entry.id === state.currentProgramId).days;
  const today = await page.today();

  await check('訓練中螢幕不關預設關閉；打開後只在訓練頁取得，離開釋放，重新開啟仍記得', () => fresh(async () => {
    const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.locksHeld = 0; window.lockRequests = 0;
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { async request() {
        lockRequests++; locksHeld++; let listener;
        return { addEventListener(type, fn) { listener = fn; }, async release() { locksHeld--; listener?.(); } };
      } } });` });
    await reload();
    await start();
    assert.equal(await evaluate('lockRequests'), 0);
    await tab('profile');
    const toggle = '[data-action=keep-awake]';
    assert.equal(await evaluate(`document.querySelector('${toggle}').getAttribute('aria-checked')`), 'false');
    await click(toggle);
    assert.equal(await evaluate(`document.querySelector('${toggle}').getAttribute('aria-checked')`), 'true');
    assert.equal(await evaluate('locksHeld'), 0);
    await tab('training');
    await waitFor('locksHeld === 1');
    await tab('plan');
    await waitFor('locksHeld === 0');
    await reload();
    await tab('profile');
    assert.equal(await evaluate(`document.querySelector('${toggle}').getAttribute('aria-checked')`), 'true');
    await click(toggle);
    assert.equal(await evaluate("localStorage.getItem('training-notebook-keep-awake')"), null);
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    const unsupported = await send('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: undefined });" });
    await reload(); await tab('profile');
    assert.equal(await evaluate("[...document.querySelectorAll('.switch-row:not([data-action=toggle-theme])')].map(row => row.disabled + row.innerText.replace(/\\s+/g, ' ')).join()"), 'true訓練中螢幕不關 這台裝置不支援');
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: unsupported.identifier });
  }));

  await check('各部位週訓練量總覽依未存草稿即時更新，展開狀態保留；7 天與 320 寬不溢出', () => fresh(async () => {
    await load(trainedState(0, 1));
    await tab('plan');
    const total = () => evaluate("Number(document.querySelector('#plan-overview tfoot tr td:last-child').textContent)");
    assert.equal(await evaluate("document.querySelector('#plan-overview').open"), false);
    await click('#plan-overview summary');
    const before = await total();
    assert.equal(before, plan(await readState()).flatMap(day => day.items).flatMap(item => item.sets).filter(set => !set.warmup).length);
    await evaluate("document.querySelector('.plan-item [data-action=expand-card]').click()");
    await click('.plan-item [data-action=add-set]');
    assert.equal(await total(), before + 1);
    assert.equal(await evaluate("document.querySelector('#plan-overview').open"), true);
    try {
      for (const size of [390, 320]) for (const days of ['4', '7']) {
        await width(size); await fill('#day-count', days);
        assert.equal(await evaluate("document.querySelectorAll('#plan-overview thead th').length"), Number(days) + 2);
        assert.equal(await fits(), true, `${size} 寬 ${days} 天`);
        assert.equal(await evaluate("(() => { const table = document.querySelector('.count-table'); return table.scrollWidth <= table.parentElement.clientWidth; })()"), true);
      }
      await screenshot('plan-overview-320.png');
    } finally { await width(390); }
  }));

  await check('改做別的動作：同肌群清單、搜尋、改回還原；做完存檔、週報寫明，重新開啟仍在', () => fresh(async () => {
    const state = trainedState(0, 1);
    state.sessions = []; state.progress = { lastDay: null, lastSessionId: null };
    await load(state);
    await start();
    const first = await evaluate("document.querySelector('[data-item-id]').dataset.itemId");
    const names = () => evaluate("[...document.querySelectorAll('.session-title h2')].map(title => title.textContent)");
    const totals = () => evaluate("document.querySelector('#session-totals').textContent.split('・')[1]");
    const original = await names(), planned = await totals();
    const open = async () => { await click(`[data-action=session-options][data-id="${first}"]`); await click('dialog[open] [data-page=swap]'); };
    await open();
    assert.ok(await evaluate("document.querySelectorAll('#swap-choices [data-action=swap-exercise]').length") > 3);
    assert.equal(await evaluate("document.querySelector('#exercise-dialog').scrollWidth <= document.querySelector('#exercise-dialog').clientWidth"), true);
    await fill('#swap-search', '腿推');
    await click('#swap-choices [data-action=swap-exercise]');
    await waitFor("document.querySelector('.swap-note')");
    assert.deepEqual(await names(), ['腿推', ...original.slice(1)]);
    assert.equal(await totals(), planned);
    assert.match(await text('.swap-note'), new RegExp('原本：' + original[0]));
    assert.equal(await evaluate("document.querySelector('.extra-badge, .remove-extra')"), null);
    await screenshot('swap-exercise.png');
    await click('[data-action=revert-swap]');
    await waitFor("!document.querySelector('.swap-note')");
    assert.deepEqual(await names(), original);
    await open(); await fill('#swap-search', '腿推'); await click('#swap-choices [data-action=swap-exercise]');
    await waitFor("document.querySelector('.swap-note')");
    await fill('.session-row [data-actual=weight]', '120'); await fill('.session-row [data-actual=value]', '10');
    await click('.session-row [data-action=confirm-row]');
    await waitFor("document.querySelector('.session-row.done') && !document.querySelector('[data-action=revert-swap]')");
    await idle();
    const saved = await readState();
    assert.equal(featureFormat(saved, 25), 25);
    await reload();
    assert.match(await text('.resume-description'), /腿推/);
    assert.ok(!(await text('.resume-description')).includes(original[0]));
    await click('[data-action=open-session]');
    await waitFor("document.querySelector('.swap-note')");
    assert.deepEqual(await names(), ['腿推', ...original.slice(1)]);
    const report = await evaluate(`Promise.all([import('./src/core.mjs'), import('./src/storage.mjs')]).then(async ([core, storage]) => { const s = await storage.openStore(); const { state } = await s.loadBundle(); s.close(); return core.exportWeekly(state, '${today}', '${today}'); })`);
    assert.match(report, new RegExp(`腿推・項目 1 第 1 組（改做）[^\\n]*改做，原計畫 ${original[0]}[^\\n]*120 kg`));
  }));

  await check('貼回課表修改：逐項核對、錯的不能勾、取消不改；套用只進草稿，儲存才生效', () => fresh(async () => {
    const state = trainedState(0, 1);
    await load(state);
    const [card, removed] = plan(state)[0].items, name = item => state.exercises.find(move => move.id === item.exerciseId).name;
    assert.match(await exportReport(), /## 回覆方式[^]*【課表修改】[^]*【結束】\n$/);
    assert.match(await copyPlan(), /【結束】\n$/);
    await pasteReply('沒有要改的內容');
    assert.match(await text('#plan-reply-input [data-dialog-error]'), /找不到課表修改/, '錯誤寫在彈窗裡');
    await pasteReply('這週不用修改。');
    await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.equal(await text('#flash'), 'AI 認為這次不用修改課表。');
    await pasteReply(`好的。\n【課表修改】\n訓練一｜${name(card)}｜2×6｜重量不變\n訓練一｜刪除｜${name(removed)}\n訓練一｜新增｜繩索下壓｜3×10｜20 kg\n訓練一｜不存在的動作｜3×8\n【結束】`);
    await waitFor("document.querySelector('#plan-reply-form')");
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.reply-change input')].map(input => [input.checked, input.disabled])"), [[true, false], [true, false], [true, false], [false, true]]);
    assert.match(await text('.reply-change.failed'), /這天沒有這個動作/);
    await screenshot('plan-reply.png');
    await click('#plan-reply-form [data-action=close-dialog]');
    await openExports(); await click('[data-action=import-plan-reply]');
    assert.equal(await evaluate("document.querySelector('#plan-reply').value.includes('繩索下壓')"), true, '取消後貼過的內容還在');
    await click('#plan-reply-input [type=submit]');
    await evaluate("document.querySelectorAll('.reply-change input')[1].click()");
    assert.equal(await text('#plan-reply-form [type=submit]'), '套用 2 項');
    await click('#plan-reply-form [type=submit]');
    await waitFor("document.querySelector('.plan-save:not([hidden])')");
    assert.deepEqual(plan(await readState()), plan(state));
    await click('[data-action=save-plan]');
    await waitFor("document.querySelector('.plan-save').hidden");
    await idle();
    const next = plan(await readState())[0].items;
    assert.deepEqual(next.find(item => item.id === card.id).sets.map(set => set.value), [6, 6]);
    assert.ok(next.some(item => item.id === removed.id));
    assert.equal(next.length, plan(state)[0].items.length + 1);
    assert.deepEqual(next.at(-1).sets.map(set => [set.value, set.weight]), [[10, 20], [10, 20], [10, 20]]);
  }));

  await check('圖表期間切換週數、匯出長期訓練紀錄；三語與 320 寬不溢出', () => fresh(async () => {
    await tab('history');
    assert.equal(await evaluate("document.querySelector('#review-weeks')"), null);
    const state = trainedState(0, 1), source = state.sessions[0];
    const dates = [await moved(-70), await moved(-20), await moved(-1)];
    state.sessions = dates.map((date, index) => ({ ...structuredClone(source), id: `review-${index}`, date, ended: true }));
    state.progress = { lastDay: source.day, lastSessionId: 'review-2' };
    for (const program of state.programs) program.effectiveDate = dates[0];
    await load(state);
    await tab('history');
    const pressed = () => evaluate("document.querySelector('#review-weeks').value");
    assert.equal(await pressed(), '8');
    await pick('#review-weeks', '16');
    assert.equal(await pressed(), '16');
    assert.equal(await text('.history-chart-tools .pill-caption'), '16 週');
    assert.deepEqual(await evaluate("[...document.querySelector('#review-weeks').options].map(option => option.textContent)"), ['4 週', '8 週', '16 週', '24 週']);
    // 選的週數整段塞進畫面，只畫範圍內的點。
    assert.equal(await evaluate("[...document.querySelectorAll('.chart-scroll')].every(box => box.scrollWidth <= box.clientWidth)"), true);
    const drawn = () => evaluate("document.querySelector('.history-chart').querySelectorAll('.chart-point').length");
    assert.equal(await drawn(), 3);
    await pick('#review-weeks', '8');
    assert.equal(await drawn(), 2);
    await pick('#review-weeks', '16');
    await evaluate("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async value => { window.copiedReview = value; } } })");
    assert.equal(await evaluate("document.querySelector('[data-action=copy-review]')"), null, '紀錄頁不再有匯出按鈕');
    await tab('plan'); await openExports();
    assert.deepEqual(await evaluate("[...document.querySelectorAll('#export-weeks option')].map(option => option.value)"), ['4', '8', '16', '24']);
    assert.equal(await evaluate("document.querySelector('#export-weeks').value"), '8', '和圖表期間分開，預設 8 週');
    await pick('#export-weeks', '16');
    await click('[data-action=copy-review]');
    await waitFor('window.copiedReview');
    const copied = await evaluate('window.copiedReview');
    assert.match(copied, /^# 訓練回顧：最近 16 週[^]*共 3 次訓練/);
    assert.match(copied, /\| 推估 PR 期初 \| 推估 PR 期末 \|/);
    assert.match(copied, /## 各肌群平均每週組數/);
    try {
      await width(320);
      for (const lang of ['en', 'ja', 'zh-Hant']) {
        await evaluate(`import('./src/i18n.mjs').then(i18n => i18n.setLanguage('${lang}'))`);
        for (const page of ['history', 'plan', 'profile']) { await tab(page); assert.equal(await fits(), true, `${lang} ${page}`); }
      }
      await tab('history'); await screenshot('long-review-320.png');
    } finally { await width(390); }
  }));
}
