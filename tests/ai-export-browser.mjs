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
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.settings-group')].map(group =>
      [...group.querySelectorAll('button')].map(row => row.dataset.action === 'open-setting' ? row.dataset.section : row.dataset.action))`), [
      ['cloud'], ['ai'], ['exercises', 'equipment', 'shortcut'], ['language', 'backups', 'check-update'],
    ]);
    assert.match(await text('[data-section=equipment]'), /槓鈴・槓片・啞鈴.*槓 20 kg/s);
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
  await check('器材設定、兩種本週訓練報告入口、週報內容與空週返回', async () => {
    await waitFor("document.querySelector('.settings-list [data-section=equipment]')");
    await click('[data-section=equipment]');
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#profile-form .card h2'), h => h.textContent)"),
      ['空槓', '槓片', '啞鈴（單顆）']);
    await click('#settings-back');
    assert.equal(await text('[data-section=ai] > span'), '本週訓練報告');
    await click('[data-section=ai]');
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
    assert.equal(await text('#settings-back'), '‹ 歷史');
    assert.equal(weekStart(await value('#week-date')), thisWeek, '歷史頁傳入空的本週');
    assert.match(await value(weekOutput), /## 身體資料\n/);
    await click('#settings-back');
    assert.ok(await evaluate("document.querySelector('#history-list')"));
    assert.equal(weekStart(await value('#week-date')), thisWeek);
    await openSetting('ai');
    await click('#report-profile > summary');
    await click('[data-action=add-bodyweight]');
    assert.equal(await value('#bodyweight-form [name=date]'), today);
    await click('[data-action=close-bodyweight]');
    const counted = startSession(fixture, 1, today);
    counted.rows[0] = updateRow(counted.rows[0], { value: 5 }, true);
    await load(saveSession(fixture, counted));
    await openSetting('ai');
    assert.equal(weekStart(await value('#week-date')), thisWeek, '本週已計次時預設本週');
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
    assert.equal(await evaluate("document.querySelector('#plan-export').open"), false);
    await evaluate("document.querySelector('[data-action=copy-plan]').scrollIntoView({block:'center', behavior:'instant'})");
    await screenshot('ai-export-plan.png');
    await click('#plan-export > summary');
    await waitFor("document.querySelector('#plan-markdown').value.startsWith('# 目前課表')");
    const preview = await value(planOutput);
    await click('#plan-export > summary');
    await clipboard();
    const stored = await copy(copyPlan);
    assert.equal(stored, preview);
    assert.ok(stored.includes('自 ' + older + ' 起'));
    assert.match(stored, /\| 股四頭 \| 7 \|/);
    const order = ['訓練一', '訓練二', '訓練三', '訓練四'];
    assert.deepEqual(stored.match(/^## 訓練[一二三四]$/gm), order.map(day => '## ' + day));
    assert.ok(!stored.slice(stored.indexOf('## 訓練一')).includes('RPE'));
    await fill('[data-plan-field=value]', '-1');
    const invalid = await copy(copyPlan);
    assert.match(invalid, /^# 課表草稿（尚未儲存）/);
    assert.match(invalid, /未設定[^\n；]*85 kg/);
    await click('[data-action=add-set]');
    const draft = await copy(copyPlan);
    assert.match(draft, /\| 股四頭 \| 8 \|/);
    assert.equal(draft, await value(planOutput));
    assert.deepEqual((await readState()).programs, fixture.programs);
    await clipboard(true); await click(copyPlan);
    await selected(planOutput, draft);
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
