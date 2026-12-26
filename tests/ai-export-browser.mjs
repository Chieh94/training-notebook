import assert from 'node:assert/strict';
import { addDays, createState, currentProgram, saveSession, startSession, updateRow, weekStart } from '../src/core.mjs';

export async function checkAiExport({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot, openSetting }) {
  const original = await readState();
  const today = await evaluate("new Date().toLocaleDateString('sv-SE')");
  const thisWeek = weekStart(today), lastWeek = addDays(thisWeek, -7), older = addDays(lastWeek, -7);
  const fixture = createState(older);
  const firstSet = currentProgram(fixture).days[0].items[0].sets[0];
  Object.assign(firstSet, { value: 5, weight: 85, rpe: 9 });
  Object.assign(fixture.profile, { height:175, background:'\n舊背景原文', question:'舊提問原文' });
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
  const weekOutput = '#weekly-markdown', planOutput = '#plan-markdown';
  const saveProfile = async () => {
    await click('#profile-form [type=submit]');
    await saved();
  };
  const clipboard = async (denied = false) => evaluate(`Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: {writeText: async text => {
      if (${denied}) throw new Error('Clipboard permission denied');
      window.lastCopy = text;
    }}
  }); window.lastCopy = null;`);
  const copy = async selector => {
    await evaluate('window.lastCopy = null');
    await click(selector);
    await waitFor("typeof window.lastCopy === 'string'");
    return evaluate('window.lastCopy');
  };
  const selected = async (selector, expected) => {
    await waitFor(`document.activeElement === document.querySelector('${selector}')`);
    assert.deepEqual(await evaluate(`(() => {
      const output = document.activeElement;
      return [output.readOnly, output.closest('details').open, output.selectionStart, output.selectionEnd, output.value];
    })()`), [true, true, 0, expected.length, expected]);
  };
  await check('設定首頁可直接開啟動作清單，詳情返回搜尋結果，兩個清單入口各自返回原頁', async () => {
    await load(fixture);
    await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
    await click('[data-tab=profile]');
    await waitFor("document.querySelector('.settings-list')");
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-list h2')].map(heading => heading.textContent)`),
      ['系統設定', '訓練']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-group')].map(group =>
      [...group.querySelectorAll('button')].map(row => row.dataset.action === 'open-setting' ? row.dataset.section : row.dataset.action))`), [
      ['cloud', 'check-update', 'language', 'toggle-theme', 'backups', 'author'],
      ['personal-info', 'exercises', 'progression-defaults', 'equipment', 'shortcut', 'keep-awake'],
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
    await click('[data-action=exercise-list]');
    await click('#page-action');
    assert.equal(await text('#page-title'), '課表');
    assert.deepEqual((await readState()).programs, fixture.programs);
    await click('[data-tab=profile]');
  });
  await check('器材設定、本週訓練報告只從紀錄頁進入、週報內容與空週返回', async () => {
    await waitFor("document.querySelector('.settings-list [data-section=equipment]')");
    await click('[data-section=equipment]');
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#profile-form .card h2'), h => h.textContent)"),
      ['空槓', '槓片', '特殊槓空槓重', '啞鈴（單顆）', '壺鈴庫存（單顆）']);
    await click('#settings-back');
    assert.equal(await evaluate("document.querySelector('[data-section=ai]')"), null);
    await click('[data-tab=history]');
    await fill('#week-date', lastWeek);
    await click('[data-action=open-history-ai]');
    assert.equal(await text('#page-title'), '本週訓練報告');
    assert.equal(weekStart(await value('#week-date')), lastWeek);
    assert.equal(await text('#week-export > summary'), '預覽週報');
    assert.equal(await text('#report-profile > summary'), '個人資料');
    assert.equal(await evaluate("document.querySelector('#report-profile').open"), false);
    assert.equal(await evaluate("Boolean(document.querySelector('#week-export').compareDocumentPosition(document.querySelector('#report-profile')) & Node.DOCUMENT_POSITION_FOLLOWING)"), true);
    assert.equal(await evaluate("document.querySelector('[data-action=open-ai-body]')"), null);
    assert.match(await value(weekOutput), /本週共 2 筆，平均 80\.6 kg/);
    assert.equal(await evaluate("document.querySelector('#week-export').open || document.querySelector('#plan-export').open"), false);
    await screenshot('ai-export-discussion.png');
    await fill('#week-date', older);
    assert.equal(weekStart(await value('#week-date')), older);
    assert.match(await value(weekOutput), /## 身體資料（目前資料）/);
    await click('[data-tab=history]');
    assert.equal(await evaluate("document.querySelector('#weekly-markdown, [data-action=copy-week]')"), null);
    assert.ok(await evaluate("document.querySelector('#week-muscles')"));
    await fill('#week-date', today);
    assert.match(await text('[data-action=open-history-ai]'), /本週訓練報告/);
    await click('[data-action=open-history-ai]');
    assert.equal(await text('#page-title'), '本週訓練報告');
    assert.equal(await text('#settings-back'), '‹ 紀錄');
    assert.equal(weekStart(await value('#week-date')), thisWeek, '歷史頁傳入空的本週');
    assert.match(await value(weekOutput), /## 身體資料\n/);
    await click('#settings-back');
    assert.ok(await evaluate("document.querySelector('#history-list')"));
    assert.equal(weekStart(await value('#week-date')), thisWeek);
    await openSetting('ai');
    await click('#report-profile > summary');
    assert.equal(await evaluate("document.querySelector('[data-action=add-bodyweight], #bodyweight-records')"), null);
    const counted = startSession(fixture, 1, today);
    counted.rows[0] = updateRow(counted.rows[0], { value: 5 }, true);
    await load(saveSession(fixture, counted));
    await openSetting('ai');
    assert.equal(weekStart(await value('#week-date')), thisWeek, '本週已計次時預設本週');
  });
  await check('展開週報的可見高度是原來 3.5 倍，三個個人欄位是 1.5 倍，課表匯出仍維持兩行', async () => {
    await click('#week-export > summary');
    await click('#report-profile > summary');
    await click('#plan-export > summary');
    for (const width of [320, 390, 1024]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height:844, deviceScaleFactor:1, mobile:width < 600 });
      const sizes = await evaluate(`[...document.querySelectorAll('#weekly-markdown, #plan-markdown, #report-profile textarea')].map(el => {
        const s = getComputedStyle(el);
        const twoLines = 2 * parseFloat(s.lineHeight) + parseFloat(s.paddingTop) + parseFloat(s.paddingBottom)
          + parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth);
        return { id:el.id, ratio:el.getBoundingClientRect().height / twoLines };
      })`);
      assert.equal(sizes.length, 5);
      for (const { id, ratio } of sizes) {
        const expected = id === 'weekly-markdown' ? 3.5 : id === 'plan-markdown' ? 1 : 1.5;
        assert.ok(Math.abs(ratio - expected) < 0.03, `${width} px ${id}: ${ratio}`);
      }
      assert.ok(await evaluate(`(() => {
        const box = document.querySelector('#weekly-markdown');
        box.scrollTop = box.scrollHeight;
        return box.scrollTop > 0 && Math.abs(box.scrollHeight - box.clientHeight - box.scrollTop) <= 1;
      })()`));
    }
    await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
  });
  await check('週報個人資料在手機鍵盤升起、切換欄位與中文輸入時可見，手動捲動後保留位置', async () => {
    const openProfile = async () => {
      await load(fixture);
      await openSetting('ai');
      await click('#report-profile > summary');
    };
    // 貼回課表修改的卡片排在個人資料之前，畫面加高讓欄位一開始就看得到。
    await send('Emulation.setDeviceMetricsOverride', { width:390, height:1100, deviceScaleFactor:1, mobile:true });
    await openProfile();
    const afterPaint = () => evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const resizeKeyboard = async (height, offsetTop) => {
      await evaluate(`Object.defineProperties(visualViewport, {
        height: { configurable: true, value: ${height} }, offsetTop: { configurable: true, value: ${offsetTop} }, pageTop: { configurable: true, value: ${offsetTop} }
      }); visualViewport.dispatchEvent(new Event('resize'))`);
      await afterPaint();
    };
    const assertVisible = async name => {
      const field = await evaluate(`(() => {
        const el = document.activeElement, rect = el.getBoundingClientRect();
        const {offsetTop, height} = visualViewport, x = rect.left + rect.width / 2;
        return {name: el.name, top: rect.top, bottom: rect.bottom, offsetTop, limit: offsetTop + height,
          uncovered: [rect.top + 2, rect.bottom - 2].every(y => document.elementFromPoint(x, y) === el)};
      })()`);
      assert.equal(field.name, name);
      assert.ok(field.top >= field.offsetTop && field.bottom <= field.limit && field.uncovered, JSON.stringify(field));
    };
    await evaluate('scroller.scrollTo(0, 0)');
    await click('label[for=profile-background]');
    assert.equal(await evaluate('scroller.scrollTop'), 0, '單純點選原本可見的欄位不該捲動畫面');
    const initialBottom = await evaluate('Math.floor(document.activeElement.getBoundingClientRect().bottom)');
    try {
      await resizeKeyboard(initialBottom - 60, 16);
      await assertVisible('background');
      await resizeKeyboard(initialBottom - 100, 16);
      await assertVisible('background');
      const editingY = await evaluate('scroller.scrollTop');
      await send('Input.imeSetComposition', {text:'每週四練', selectionStart:4, selectionEnd:4});
      await send('Input.insertText', {text:'每週四練'});
      await afterPaint();
      await assertVisible('background');
      assert.ok((await value('#profile-background')).includes('每週四練'));
      assert.equal(await evaluate('scroller.scrollTop'), editingY, '中文組字時保留捲動位置');
      await evaluate("document.querySelector('#profile-form [name=bodyFat]').focus({preventScroll:true})");
      await afterPaint();
      await assertVisible('bodyFat');
      assert.ok(await evaluate(`[...document.querySelectorAll('#profile-form input, #profile-form textarea, #profile-form select')]
        .every(el => parseFloat(getComputedStyle(el).fontSize) >= 16)`), '手機輸入欄位至少 16px');
      await evaluate("window.dispatchEvent(new WheelEvent('wheel')); scroller.scrollTo(0, 0)");
      await resizeKeyboard(initialBottom - 120, 36);
      assert.equal(await evaluate('scroller.scrollTop'), 0, '手動捲離後，候選字列改變高度不會拉回欄位');

      await evaluate(`(async () => {
        const { createRestTimer } = await import('./src/rest.mjs');
        createRestTimer({storage: sessionStorage}).start(120);
      })()`);
      await openProfile();
      await evaluate("document.querySelector('#profile-form [name=bodyFat]').focus({preventScroll:true})");
      await resizeKeyboard(430, 96);
      assert.ok(await evaluate(`(() => {
        const bar = document.querySelector('#rest-bar').getBoundingClientRect();
        return bar.height > 0 && bar.top >= visualViewport.offsetTop && bar.bottom <= visualViewport.offsetTop + visualViewport.height;
      })()`), '休息倒數列仍在可視區');
      await assertVisible('bodyFat');
      await evaluate(`for (const key of ['offsetTop', 'pageTop']) Object.defineProperty(visualViewport, key, { configurable: true, value: 0 });
        visualViewport.dispatchEvent(new Event('scroll'))`);
      await afterPaint();
      await assertVisible('bodyFat');
      await resizeKeyboard(180, 0);
      await assertVisible('bodyFat');
      assert.ok(await evaluate("!document.querySelector('#rest-bar').hidden"), '可視區很矮時仍保留倒數');
    } finally {
      await evaluate("delete visualViewport.height; delete visualViewport.offsetTop; delete visualViewport.pageTop; visualViewport.dispatchEvent(new Event('resize'))");
      if (await evaluate("!document.querySelector('#rest-bar').hidden")) await click('[data-action=skip-rest]');
      await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
    }
  });
  await check('週報整合個人資料，跨週保留草稿，儲存後週報與課表均採用相同背景', async () => {
    await load(fixture);
    await openSetting('ai');
    await click('#report-profile > summary');
    for (const [field, label] of Object.entries({ trainingGoal:'訓練目標', background:'訓練習慣', question:'希望得到的回饋' })) {
      const actual = await evaluate(`(() => {
        const label = document.querySelector('[name=${field}]').labels[0].cloneNode(true);
        label.querySelector('textarea')?.remove();
        return label.textContent.trim();
      })()`);
      assert.equal(actual, label);
    }
    assert.equal(await value('[name=background]'), fixture.profile.background);
    assert.equal(await value('[name=question]'), fixture.profile.question);
    const goal = '優先提升臥推重量。', background = '力量為主，每週訓練四次。', question = '下週臥推要如何調整？';
    await fill('[name=trainingGoal]', goal);
    await fill('[name=background]', background);
    await fill('[name=question]', question);
    await fill('[name=height]', 178.5);
    await fill('#week-date', older);
    assert.equal(await evaluate("document.querySelector('#report-profile').open"), true);
    assert.equal(await value('[name=height]'), '178.5');
    assert.equal(await value('[name=trainingGoal]'), goal);
    assert.equal(await value('[name=background]'), background);
    assert.equal(await value('[name=question]'), question);
    assert.ok((await value(weekOutput)).includes(fixture.profile.background));
    assert.ok(!(await value(weekOutput)).includes(goal));
    await clipboard();
    await evaluate('window.confirmCalls = 0; window.confirm = () => { window.confirmCalls++; return false; }');
    await click(copyWeek); await click(copyPlan);
    assert.equal(await evaluate('window.lastCopy'), null);
    assert.match(await text('#notice'), /請先儲存/);
    await saveProfile();
    const profile = (await readState()).profile;
    assert.equal(profile.trainingGoal, goal);
    assert.equal(profile.background, background);
    assert.equal(profile.question, question);
    assert.equal(profile.height, 178.5);
    const preview = await value(weekOutput);
    assert.match(preview, /## 訓練背景（目前個人資料）/);
    for (const entered of [goal, background, question, '178.5 cm']) assert.ok(preview.includes(entered), entered);
    assert.equal(await copy(copyWeek), preview);
    assert.equal(await copy(copyPlan), await value(planOutput));
    await fill('[name=question]', question + '請列出原因。');
    assert.equal(await value('[name=question]'), question + '請列出原因。');
    const plan = await copy(copyPlan);
    assert.ok(plan.includes(goal) && plan.includes(background));
    assert.ok(!plan.includes(question));
    await evaluate('window.lastCopy = null'); await click(copyWeek);
    assert.equal(await evaluate('window.lastCopy'), null);
    assert.equal(await evaluate('window.confirmCalls'), 0);
    await saveProfile();
    const weekly = await copy(copyWeek);
    assert.equal(weekly, await value(weekOutput));
    assert.match(weekly, /## 希望得到的回饋/);
    assert.ok(weekly.includes(question + '請列出原因。'));
    assert.deepEqual((await readState()).profile.setPresets, fixture.profile.setPresets);
    await clipboard(true); await click(copyWeek);
    await selected(weekOutput, weekly);
  });
  await check('課表草稿與已存版本完整匯出，各自計算肌群組數並在複製失敗時全選課表', async () => {
    await load(fixture);
    await click('[data-tab=plan]');
    assert.equal(await text(copyPlan), '複製本週課表內容');
    assert.equal(await evaluate("document.querySelector('#plan-export').hidden"), true, '課表頁平常不顯示匯出文字');
    await evaluate("document.querySelector('[data-action=copy-plan]').scrollIntoView({block:'center', behavior:'instant'})");
    await screenshot('ai-export-plan.png');
    await clipboard();
    const stored = await copy(copyPlan);
    assert.ok(stored.startsWith('# 目前課表'));
    assert.equal(await evaluate("document.querySelector('#plan-export').hidden"), true, '複製成功不必展開文字');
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
    assert.equal(draft, await value(planOutput));
    assert.deepEqual((await readState()).programs, fixture.programs);
    await clipboard(true); await click(copyPlan);
    await selected(planOutput, draft);
    assert.equal(await evaluate("document.querySelector('#plan-export').hidden"), false, '複製失敗時顯示文字，可以手動複製');
    await openSetting('ai');
    assert.match(await evaluate("document.querySelector('main').textContent"), /課表頁有未儲存的修改，這裡複製已儲存版本/);
    await clipboard();
    assert.equal(await copy(copyPlan), stored);
    await clipboard(true); await click(copyPlan);
    await selected(planOutput, stored);
    assert.equal(await evaluate("document.querySelector('#week-export').open"), false);
    assert.deepEqual((await readState()).programs, fixture.programs);
    await load(original);
  });
}
