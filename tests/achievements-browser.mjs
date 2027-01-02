// 成就頁與訓練結算畫面驗收（討論紀錄_278）：徽章、隱藏成就、操作類成就提示、手動時長、窄螢幕三語與黑色背景。
import assert from 'node:assert/strict';
import { addDays, createState, startSession, saveSession, updateRow } from '../src/core.mjs';
import { pageHelpers } from './browser-helpers.mjs';
import { liftState } from './strength-fixtures.mjs';
import { lowContrastText } from './theme-browser.mjs';

const KEY = 'training-notebook-achievements';
export async function checkAchievements({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot }) {
  const { load, idle, text, count, closed, tab, fits, pageFits, narrow, today, language } = pageHelpers({ evaluate, send, click, waitFor });
  const quiet = () => evaluate("Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))).then(() => true)");
  const toast = () => evaluate("(box => box.matches(':popover-open') ? box.innerText : '')(document.querySelector('#flash'))");
  const clipped = root => evaluate(`[...document.querySelectorAll('${root} :is(h2, button, span, strong, small, b, em)')].filter(node => node.scrollWidth > node.clientWidth + 1 && node.clientWidth && getComputedStyle(node).display !== 'inline').map(node => node.innerText)`);
  const finish = async () => { await click('[data-action=end-session]'); await waitFor("document.querySelector('#session-summary').open"); await quiet(); };
  // 練過 offsets 那幾天，今天正在練；bench 是今天的重量。
  const inProgress = async (bench, before = [9, 7, 5]) => {
    const real = await today(), now = /-(01-01|02-14)$/.test(real) ? addDays(real, -1) : real; // 避開日期類的隱藏成就
    const moves = { 低背槓深蹲: [100, 5], 槓鈴臥推: [60, 5], 硬舉: [120, 5] }, all = liftState((before.length ? before : [5]).map(days => [addDays(now, -days), moves]));
    const state = before.length ? all : { ...all, sessions: [], progress: createState(now).progress };
    const session = startSession(state, 1, now, 'now');
    session.rows = session.rows.map(row => updateRow(row, { value: 5, weight: row.exercise.name === '槓鈴臥推' ? bench : row.exercise.name === '硬舉' ? 120 : 100 }, true, new Date(`${now}T12:00:00`).toISOString()));
    const next = saveSession(state, { ...session, bodyweight: 75 });
    return { ...next, profile: { ...next.profile, sex: 'male' } };
  };
  // 結束過的訓練不在首頁，一律從紀錄頁開。
  const openToday = async () => {
    await tab('history'); await evaluate("document.querySelector('#history-list').open = true");
    await click('#history-list [data-action=open-session][data-id=now]'); await waitFor("document.querySelector('[data-row]')");
  };

  await check('結算畫面：完成組數、進步與破紀錄、新徽章、段位進度與本週次數一頁看完，文字收在詳細', () => fresh(async () => {
    await load(await inProgress(62.5)); await openToday(); await finish();
    const shown = await text('.finish');
    for (const expected of [/訓練完成/, /1\s*動作進步/, /1\s*破紀錄/, /新徽章/, /槓鈴臥推\s*62\.5 kg × 5 下\s*\+2\.5 kg/, /★\s*\+2\.8 kg[\s\S]*還差 \d+ kg/, /本週達標/]) assert.match(shown, expected);
    assert.equal(await evaluate("document.querySelector('.finish-ring').textContent.replace(/\\s/g, '')"), '9／9組');
    assert.equal(await count('.finish-ring.complete'), 1);
    assert.doesNotMatch(shown, /手動時長|本次 PR|體重 75/);
    assert.deepEqual(await evaluate("(box => [Math.max(box.scrollHeight - box.clientHeight, 0)])(document.querySelector('#session-summary'))"), [0], '812 高一頁放得下');
    await screenshot('finish.png');
    await click('.finish-details > summary');
    assert.match(await text('.finish-details'), /手動時長[\s\S]*本次 PR[\s\S]*體重 75 kg/);
    await fill('#session-summary [name=manualDuration]', 48); await idle();
    assert.equal(await text('#summary-minutes'), '48');
    assert.equal((await readState()).sessions.at(-1).manualDuration, 48);
    // 收合後數字不合格時，按「好」會展開並指出來。
    await evaluate("(input => { input.value = '-1'; })(document.querySelector('#session-summary [name=manualDuration]')); document.querySelector('.finish-details').open = false");
    await click('[data-action=close-summary]');
    assert.deepEqual(await evaluate("[document.querySelector('#session-summary').open, document.querySelector('.finish-details').open]"), [true, true]);
    await fill('#session-summary [name=manualDuration]', 48); await idle();
    await click('[data-action=close-summary]'); await waitFor("document.querySelector('.home-hero')");
  }));

  await check('第一次訓練就能看結算畫面：還沒有成長卡，也拿得到徽章', () => fresh(async () => {
    await load(await inProgress(60, [])); await openToday(); await finish();
    assert.equal(await count('.finish-growth'), 0);
    assert.match(await text('.finish'), /新徽章/);
  }));

  await check('沒有新徽章時顯示下一枚與進度，沒破紀錄就不顯示那一格', () => fresh(async () => {
    const state = await inProgress(60, [12, 11, 10, 9]), { date } = state.sessions[0];
    state.bodyweights = [{ id: 'weight', date, value: 75, createdAt: `${date}T00:00:00.000Z` }];
    await load(state); await openToday(); await finish();
    const shown = await text('.finish');
    assert.match(shown, /下一枚徽章/);
    assert.doesNotMatch(shown, /新徽章|隱藏成就|破紀錄 \d|\+\d/);
    assert.equal(await count('.finish-stats > span'), 2);
    assert.equal(await count('.finish-records'), 0);
  }));

  await check('成就頁：標題寫已拿到幾枚，每一列一樣高，點開看五級日期；隱藏成就只列拿到的', () => fresh(async () => {
    await load(await inProgress(62.5)); await tab('achievements');
    assert.match(await text('#page-title'), /^成就 \d+／34$/);
    assert.equal(await count('.achievement-list:first-child li'), 9);
    const heights = await evaluate("[...document.querySelectorAll('.achievement-list li > *')].map(row => Math.round(row.getBoundingClientRect().height))");
    assert.equal(new Set(heights).size, 1, String(heights));
    const found = await count('.achievement-list:last-child li:not(.unknown)');
    assert.match(await text('.unknown'), new RegExp(`還有 ${25 - found} 個隱藏成就\\s*拿到才會揭曉`));
    assert.match(await text('.achievements'), /開工大吉/);
    assert.doesNotMatch(await text('.achievements'), /肌肉才是真愛/);
    // 第 281 輪：一般成就不放灰字，點開才看條件；隱藏成就保留說明。徽章是黑底。
    assert.equal(await count('.achievement-list:first-child small'), 0);
    assert.equal(await count('.achievement-list:last-child small'), found + 1);
    assert.match(await text('[data-action=achievement][data-id=bench]'), /臥推\s*0\.\d+／1$/);
    assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-id=target] .medal-0 .face')).fill"), 'rgb(28, 34, 32)');
    await screenshot('achievements.png');
    await click('[data-action=achievement][data-id=bench]');
    assert.equal(await count('.achievement-tiers li'), 5);
    assert.match(await text('.achievement-tiers'), /推估 PR 體重 0\.5 倍\s*\d{4}-\d\d-\d\d[\s\S]*體重 1 倍\s*還差 \d+ kg/);
    assert.equal(await evaluate("(box => [...document.querySelectorAll('.achievement-detail > *')].every(node => { const part = node.getBoundingClientRect(); return Math.abs(part.left + part.right - box.left - box.right) < 2; }))(document.querySelector('#exercise-dialog').getBoundingClientRect())"), true, '徽章與名稱置中');
    assert.equal(await count('#exercise-dialog .hint'), 0);
    await screenshot('achievement-detail.png');
    await click('[data-action=close-dialog]'); await closed();
    await tab('training');
    assert.match(await text('#page-title'), /訓練/);
  }));

  await check('操作類成就：第一次做到時短暫提示、不另外存檔；跟著下一次存檔寫入，做過的不再提示', () => fresh(async () => {
    await load(await inProgress(62.5));
    const { meta } = await readState();
    await click('[data-action=set-theme][data-theme-value=dark]');
    assert.match(await toast(), /隱藏成就\s*關燈練功/);
    await idle();
    assert.equal((await readState()).meta.updatedAt, meta.updatedAt);
    await openToday(); await click('[data-action=open-plates]');
    await waitFor(async () => /槓片數學家/.test(await toast()));
    assert.deepEqual(await evaluate("(box => [box.classList.contains('badge-flash'), box.getBoundingClientRect().height > 0])(document.querySelector('#flash'))"), [true, true]);
    await screenshot('achievement-toast.png');
    await click('[data-action=close-plates]');
    await waitFor("!document.querySelector('#flash').matches(':popover-open')");
    await click('[data-action=confirm-row]'); await idle();
    assert.deepEqual(Object.keys((await readState()).profile.achievements).sort(), ['dark', 'plates']);
    assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('${KEY}')).dates`), {});
    await click('[data-action=open-plates]');
    assert.equal(await toast(), '');
    await click('[data-action=close-plates]');
  }));

  await check('改課表得到「我是編劇」；以前就改過的開啟時直接記下，不跳提示', () => fresh(async () => {
    await load(liftState([[await today(), { 槓鈴臥推: [60, 8] }]])); await tab('plan');
    await click('[data-action=add-set]'); await click('[data-action=save-plan]'); await idle();
    await waitFor(async () => /我是編劇/.test(await toast())); // 先顯示「已儲存」，再換徽章
    const state = await readState();
    assert.ok(state.profile.achievements.editor);
    delete state.profile.achievements;
    await evaluate(`localStorage.removeItem('${KEY}')`);
    await load(state); await idle();
    await waitFor(`JSON.parse(localStorage.getItem('${KEY}') ?? '{}').dates?.editor`);
    assert.equal(await toast(), '');
    await tab('achievements');
    assert.match(await text('.achievements'), /我是編劇/);
  }));

  await check('320 寬三語：底部五格、成就頁、五級明細與結算畫面不溢出、不截字；黑色背景讀得清楚', () => fresh(async () => {
    const state = await inProgress(62.5);
    state.profile.rankStyle = 'body';
    await load(state);
    await narrow(async lang => {
      await tab('achievements'); await pageFits(lang);
      assert.deepEqual(await clipped('.achievements'), [], lang);
      assert.deepEqual(await clipped('.bottom-nav'), [], lang);
      await screenshot(`achievements-320-${lang}.png`);
      await click('[data-action=achievement][data-id=squat]');
      assert.equal(await fits('#exercise-dialog'), true, lang);
      await screenshot(`achievement-detail-320-${lang}.png`);
      await click('[data-action=close-dialog]'); await closed();
      await openToday(); await finish();
      assert.equal(await fits('#session-summary'), true, lang);
      assert.deepEqual(await clipped('.finish'), [], lang);
      await screenshot(`finish-320-${lang}.png`);
      await click('[data-action=close-summary]'); await waitFor("document.querySelector('.home-hero')");
    });
    await language('zh-Hant');
    for (const theme of ['light', 'dark']) {
      await tab('training'); await click(`[data-action=set-theme][data-theme-value=${theme}]`);
      await tab('achievements'); assert.deepEqual(await evaluate(lowContrastText), [], theme);
      await screenshot(`achievements-${theme}.png`);
      await openToday(); await finish();
      await click('.finish-details > summary');
      assert.deepEqual(await evaluate(lowContrastText), [], theme);
      await click('[data-action=close-summary]'); await waitFor("document.querySelector('.home-hero')");
    }
  }));
}
