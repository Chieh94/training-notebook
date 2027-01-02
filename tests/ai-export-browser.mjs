import assert from 'node:assert/strict';
import { reportHelpers } from './browser-helpers.mjs';
import { addDays, createState, currentProgram, saveSession, startSession, updateRow, weekStart } from '../src/core.mjs';

export async function checkAiExport({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot, openSetting }) {
  const { openExports, closeExports, pasteReply } = reportHelpers({ evaluate, click, fill, waitFor });
  const original = await readState();
  const today = await evaluate("new Date().toLocaleDateString('sv-SE')");
  const thisWeek = weekStart(today), lastWeek = addDays(thisWeek, -7), older = addDays(lastWeek, -7);
  const fixture = createState(older);
  const firstSet = currentProgram(fixture).days[0].items[0].sets[0];
  Object.assign(firstSet, { value: 5, weight: 85, rpe: 9 });
  Object.assign(fixture.profile, { height:175, background:'舊背景原文', question:'舊提問原文' });
  fixture.bodyweights = [80.5, 80.7].map((value, i) => ({
    id: 'weight-' + i, date: addDays(lastWeek, i), createdAt: lastWeek + 'T12:00:00Z', value,
  }));
  const load = async state => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(state)}); } finally { store.close(); }
    })()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
  };
  const value = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).value`);
  const text = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent`);
  const copyWeek = '[data-action=copy-week]', copyPlan = '[data-action=copy-plan]';
  const output = '#export-markdown';
  const clipboard = async (denied = false) => evaluate(`Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: {writeText: async text => {
      if (${denied}) throw new Error('Clipboard permission denied');
      window.lastCopy = text;
    }}
  }); window.lastCopy = null;`);
  const copy = async selector => {
    await openExports();
    await evaluate('window.lastCopy = null');
    await click(selector);
    await waitFor("typeof window.lastCopy === 'string' && !document.querySelector('#exercise-dialog').open");
    return evaluate('window.lastCopy');
  };
  const selected = async (selector, expected) => {
    await waitFor(`document.activeElement === document.querySelector('${selector}')`);
    assert.deepEqual(await evaluate(`(() => {
      const output = document.activeElement;
      return [output.readOnly, output.closest('details').open, output.selectionStart, output.selectionEnd, output.value];
    })()`), [true, true, 0, expected.length, expected]);
  };
  await check('設定首頁沒有個人資料，動作清單只從設定進入，詳情返回搜尋結果', async () => {
    await load(fixture);
    await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
    await click('[data-tab=profile]');
    await waitFor("document.querySelector('.settings-list')");
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-list h2')].map(heading => heading.textContent)`),
      ['系統設定', '訓練']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-group')].map(group =>
      [...group.querySelectorAll('button')].map(row => row.dataset.action === 'open-setting' ? row.dataset.section : row.dataset.action))`), [
      ['cloud', 'check-update', 'language', 'toggle-theme', 'backups', 'author'],
      ['exercises', 'progression-defaults', 'equipment', 'shortcut', 'keep-awake'],
    ]);
    assert.doesNotMatch(await text('.settings-list'), /小額贊助/);
    assert.equal(await text('[data-section=equipment] > span'), '器材與重量');
    assert.equal(await text('[data-section=equipment] .setting-detail'), '槓鈴、槓片、啞鈴、壺鈴');
    assert.equal(await text('[data-section=shortcut] .setting-detail'), '推播、鈴聲與捷徑');
    assert.equal(await text('[data-section=cloud] .setting-detail'), '未登入');
    await screenshot('ai-export-settings.png');
    const entry = '[data-section=exercises]';
    assert.match(await text(entry), /動作清單/);
    await click(entry);
    assert.equal(await text('#page-title'), '動作清單');
    assert.equal(await evaluate("document.querySelector('[data-tab=profile]').classList.contains('active')"), true);
    assert.equal(await text('#settings-back'), '‹ 設定');
    await fill('#exercise-search', '低背槓深蹲');
    await click('[data-action=exercise-detail][data-id=exercise-1]');
    assert.equal(await text('#page-title'), '低背槓深蹲');
    assert.equal(await evaluate("document.querySelectorAll('.exercise-frames figure').length"), 3);
    await click('[data-action=back-to-exercises]');
    assert.equal(await value('#exercise-search'), '低背槓深蹲');
    await click('#settings-back');
    assert.equal(await text('#page-title'), '設定');
    assert.ok(await evaluate("document.querySelector('.settings-list')"));
    await click('[data-tab=plan]');
    assert.equal(await text('#page-title'), '課表');
    assert.equal(await evaluate("document.querySelector('#page-action').hidden && !document.querySelector('[data-action=exercise-list]')"), true, '課表頁右上角沒有動作清單');
    assert.deepEqual((await readState()).programs, fixture.programs);
    await click('[data-tab=profile]');
  });
  await check('訓練報告在「匯出與匯入」：可選週，匯出後關閉視窗、提示兩秒消失；課表頁與紀錄頁沒有其他匯出按鈕', async () => {
    await waitFor("document.querySelector('.settings-list [data-section=equipment]')");
    await click('[data-section=equipment]');
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#profile-form .card h2'), h => h.textContent)"),
      ['空槓', '槓片', '特殊槓空槓重', '啞鈴（單顆）', '壺鈴庫存（單顆）']);
    await click('#settings-back');
    await click('[data-tab=history]');
    assert.equal(await evaluate("document.querySelector('main :is([data-action^=copy-], #export-markdown)')"), null);
    assert.equal(await evaluate("document.querySelector('.week-card, #week-muscles, #week-date')"), null, '紀錄頁不再有本週次數與各肌群組數');
    await clipboard();
    await click('[data-tab=plan]');
    assert.equal(await evaluate("document.querySelector('main [data-action^=copy-]')"), null, '課表頁不再有訓練報告卡片');
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.plan-tools > div button')].map(button => button.textContent)"), ['變更訓練日名稱', '全域升降重規則', '匯出與匯入 ›', '放棄未儲存的修改']);
    await openExports();
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.export-section button')].map(button => button.textContent)"), ['匯出訓練報告', '複製本週課表', '匯入課表修改'], '還沒有訓練時不列長期紀錄');
    await fill('#report-date', lastWeek);
    const started = Date.now();
    const report = await copy(copyWeek);
    assert.match(report, /## 身體資料（目前資料）[^]*本週共 2 筆，平均 80\.6 kg/);
    assert.match(report, /## 回覆方式[^]*只回覆「【課表修改】」到「【結束】」這一段[^]*這週不用修改[^]*【結束】\n$/);
    assert.doesNotMatch(report, /舊背景原文|舊提問原文|175|訓練背景|希望得到的回饋/, '個人資料不再匯出');
    assert.equal(await text('#flash'), '已複製目前完成的訓練資料');
    assert.equal(await evaluate("document.querySelector('#flash').hidden"), false);
    assert.equal(await evaluate("document.querySelector('#exercise-dialog').open"), false, '複製成功就關閉視窗');
    await screenshot('report-flash.png');
    await waitFor("document.querySelector('#flash').hidden");
    const shown = Date.now() - started;
    assert.ok(shown >= 1200 && shown < 3500, `提示約 1.5 秒後消失：${shown}`);
    await openExports(); await fill('#report-date', older);
    assert.equal(weekStart(await value('#report-date')), older);
    assert.doesNotMatch(await copy(copyWeek), /## 身體資料/, '那週沒有體重就不列');
    assert.deepEqual((await readState()).profile, fixture.profile, '舊的個人資料仍保留在資料裡');
    await clipboard(true); await openExports(); await fill('#report-date', lastWeek); await click(copyWeek);
    await selected(output, report);
    await screenshot('export-manual-copy.png');
    await closeExports();
    const counted = startSession(fixture, 1, today);
    counted.rows[0] = updateRow(counted.rows[0], { value: 5 }, true);
    await load(saveSession(fixture, counted));
    await click('[data-tab=plan]');
    await openExports();
    assert.equal(weekStart(await value('#report-date')), thisWeek, '本週已計次時預設本週');
    assert.ok(await evaluate("document.querySelector('[data-action=copy-review]')"));
    await closeExports();
  });
  await check('課表頁順序：課表／每週、訓練日、新增與工具在卡片上方，總覽在最下面；三語 320 寬不溢出', async () => {
    await load(fixture);
    await click('[data-tab=plan]');
    const layout = () => evaluate(`(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const order = ['.plan-top', '.day-tabs', '.plan-edit-actions', '.plan-item', '#plan-overview'].map(box);
      const items = [...document.querySelectorAll('.plan-item')];
      return {
        ordered: order.slice(1).every((rect, i) => rect.top >= order[i].bottom - 1),
        last: items.every(item => item.getBoundingClientRect().bottom <= box('#plan-overview').top),
        heights: ['.plan-choice', '.week-days-control', '.new-plan-item', '.plan-tools > summary'].map(selector => Math.round(box(selector).height)),
        toolsBottom: Math.round(box('.plan-edit-actions').bottom),
        rows: ['.plan-top', '.plan-edit-actions'].every(selector => new Set([...document.querySelector(selector).children].map(child => Math.round(child.getBoundingClientRect().top))).size === 1),
        fits: scroller.scrollWidth <= innerWidth && [...document.querySelectorAll('.plan-top *, .plan-edit-actions > *')].filter(el => el.offsetWidth).every(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; }),
        clipped: [...document.querySelectorAll('.plan-edit-actions > button, .plan-tools > summary')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent),
      };
    })()`);
    for (const width of [390, 320]) for (const lang of ['zh-Hant', 'en', 'ja']) {
      await send('Emulation.setDeviceMetricsOverride', { width, height:844, deviceScaleFactor:1, mobile:true });
      await evaluate(`import('./src/i18n.mjs').then(i18n => i18n.setLanguage('${lang}'))`);
      await evaluate('scroller.scrollTo(0, 0)');
      const now = await layout(), label = `${width} ${lang} ${JSON.stringify(now)}`;
      assert.ok(now.ordered && now.last && now.rows && now.fits, label);
      assert.deepEqual(now.clipped, [], label);
      if (lang === 'zh-Hant') assert.ok(now.heights.every(height => height <= 44) && now.toolsBottom < 320, label);
      await screenshot(`plan-top-${width}-${lang}.png`);
      await openExports();
      assert.deepEqual(await evaluate(`(() => { const box = document.querySelector('#exercise-dialog'), edge = box.getBoundingClientRect();
        return [box.scrollWidth <= box.clientWidth, [...box.querySelectorAll('button, h3, .pill-face')].filter(el => { const r = el.getBoundingClientRect(); return el.scrollWidth > el.clientWidth + 1 || r.left < edge.left || r.right > edge.right; }).map(el => el.textContent)]; })()`), [true, []], label);
      await screenshot(`exports-${width}-${lang}.png`);
      await closeExports();
    }
    await evaluate("import('./src/i18n.mjs').then(i18n => i18n.setLanguage('zh-Hant'))");
    await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
    assert.match(await evaluate("document.querySelector('#plan-overview > summary').textContent"), /^各部位週訓練量總覽每週 \d+ 組$/);
    // 高度變矮，但按鈕上下多 2 px 仍點得到。
    assert.equal(await evaluate(`(() => { const r = document.querySelector('.new-plan-item').getBoundingClientRect();
      return [r.top - 2, r.bottom + 1].every(y => document.elementFromPoint(r.left + r.width / 2, y)?.closest('.new-plan-item')); })()`), true);
    await click('[data-action=choose-plan-exercise]');
    await fill('#exercise-search', '繩索下壓');
    await click('[data-action=pick-exercise]');
    await waitFor(`(() => { const card = [...document.querySelectorAll('.plan-item')].at(-1), r = card.getBoundingClientRect();
      return card.textContent.includes('繩索下壓') && r.top >= 0 && r.top < innerHeight; })()`);
  });
  await check('匯入課表修改：方塊有灰字提示，貼錯在彈窗內說明，不用修改時直接收起，套用後要按儲存課表', async () => {
    await load(fixture);
    await click('[data-tab=plan]');
    await openExports(); await click('[data-action=import-plan-reply]');
    await waitFor("document.querySelector('#plan-reply')");
    assert.equal(await evaluate("document.querySelector('#plan-reply').placeholder"), '貼上 AI 回覆的課表修改');
    assert.equal(await value('#plan-reply'), '');
    await screenshot('import-reply-dialog.png');
    await pasteReply('今天天氣很好');
    assert.match(await text('#plan-reply-input [data-dialog-error]'), /找不到課表修改/);
    assert.equal(await value('#plan-reply'), '今天天氣很好', '貼錯時內容還在');
    await pasteReply('這週不用修改');
    await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.equal(await text('#flash'), 'AI 認為這次不用修改課表。');
    await pasteReply('```\n【課表修改】\n訓練一｜低背槓深蹲｜3×6｜90 kg\n【結束】\n```');
    await waitFor("document.querySelector('#plan-reply-form')");
    await click('#plan-reply-form [type=submit]');
    await waitFor("document.querySelector('.plan-save:not([hidden])')");
    assert.deepEqual((await readState()).programs, fixture.programs, '儲存前不改課表');
    await click('[data-action=save-plan]'); await saved();
    await waitFor("document.querySelector('.plan-save').hidden");
    assert.deepEqual(currentProgram(await readState()).days[0].items[0].sets.map(set => [set.value, set.weight]), Array(3).fill([6, 90]));
    await openExports(); await click('[data-action=import-plan-reply]');
    assert.equal(await value('#plan-reply'), '', '套用後方塊清空');
    await click('#exercise-dialog [data-action=close-dialog]');
  });
  await check('課表草稿與已存版本完整匯出，各自計算肌群組數並在複製失敗時全選課表', async () => {
    await load(fixture);
    await click('[data-tab=plan]');
    await openExports();
    assert.equal(await text(copyPlan), '複製本週課表');
    assert.equal(await evaluate("document.querySelector('#export-preview').hidden"), true, '平常不顯示匯出文字');
    await clipboard();
    const stored = await copy(copyPlan);
    assert.ok(stored.startsWith('# 目前課表'));
    assert.ok(stored.includes('自 ' + older + ' 起'));
    assert.match(stored, /\| 股四頭 \| 8 \|/);
    const order = ['訓練一', '訓練二', '訓練三', '訓練四'];
    assert.deepEqual(stored.match(/^## 訓練[一二三四]$/gm), order.map(day => '## ' + day));
    assert.ok(!stored.slice(stored.indexOf('## 訓練一')).includes('RPE'));
    await fill('[data-plan-field=value]', '-1');
    const invalid = await copy(copyPlan);
    assert.match(invalid, /^# 課表草稿（尚未儲存）/);
    assert.match(invalid, /未設定[^\n；]*85 kg/);
    await click('[data-action=add-set]');
    const draft = await copy(copyPlan);
    assert.match(draft, /\| 股四頭 \| 9 \|/);
    assert.deepEqual((await readState()).programs, fixture.programs);
    await clipboard(true); await openExports(); await click(copyPlan);
    await selected(output, draft);
    assert.equal(await evaluate("document.querySelector('#export-preview').hidden"), false, '複製失敗時顯示文字，可以手動複製');
    assert.deepEqual((await readState()).programs, fixture.programs);
    await closeExports();
    await fill('[data-plan-field=value]', '-1');
    await openExports(); await click('[data-action=import-plan-reply]');
    await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.equal(await evaluate("document.activeElement.matches('[data-plan-field=value]:invalid')"), true, '課表有格子填錯時先回到那一格');
    await load(original);
  });
}
