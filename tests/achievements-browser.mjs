// 成就頁與訓練結算畫面驗收（討論紀錄_278）：徽章、獎盃、操作類成就提示、手動時長、窄螢幕三語與黑色背景。
import assert from 'node:assert/strict';
import { addDays, createState, startSession, saveSession, updateRow } from '../src/core.mjs';
import { ACTION_IDS } from '../src/achievements.mjs';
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
    const real = await today(), now = /-(01-01|02-14)$/.test(real) ? addDays(real, -1) : real; // 避開日期類的成就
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
    assert.doesNotMatch(shown, /新徽章|新成就|破紀錄 \d|\+\d/);
    assert.equal(await count('.finish-stats > span'), 2);
    assert.equal(await count('.finish-records'), 0);
  }));

  await check('成就頁：標題寫已拿到幾枚，分成訓練與探索兩段，每一列一樣高；一次性成就與獎盃寫出條件', () => fresh(async () => {
    await load(await inProgress(62.5)); await tab('achievements');
    assert.match(await text('#page-title'), /^成就 \d+／47$/);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.achievement-list')].map(list => list.children.length)"), [19, 28]);
    const heights = await evaluate("[...document.querySelectorAll('.achievement-list li > *')].map(row => Math.round(row.getBoundingClientRect().height))");
    assert.equal(new Set(heights).size, 1, String(heights));
    const shown = await text('.achievements');
    assert.doesNotMatch(shown, /隱藏|App 功能|月下獨舉|早起的鳥兒|詭祕/);
    for (const expected of [/開工大吉/, /肌肉才是真愛\s*2 月 14 日完成訓練/, /煉體大成\s*解鎖訓練成就的全部階段\s*\d+／90/, /全知者\s*解鎖全部探索成就\s*\d+／27/]) assert.match(shown, expected);
    // 五級成就不放灰字，點開才看條件；做一次就完成的保留說明。
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.achievement-list')].map(list => list.lastElementChild.dataset.once)"), ['body', 'explorer'], '獎盃沒拿到時在最後');
    assert.equal(await evaluate("document.querySelector('.achievement-list:last-child li').dataset.once"), 'start', '已完成的在前面');
    assert.equal(await count('[data-action=achievement] small'), 0);
    assert.equal(await count('[data-once] small'), 29);
    assert.match(await text('[data-action=achievement][data-id=bench]'), /吉力急推之力\s*0\.\d+／1$/);
    const file = selector => evaluate(`document.querySelector('${selector} .medal img').getAttribute('src').split('/').at(-1)`);
    assert.deepEqual([await file('[data-id=target]'), await file('[data-once=start]'), await file('[data-once=newyear]'), await file('[data-once=body]')], ['medal-0.webp', 'medal-once.webp', 'medal-0.webp', 'trophy-body-0.webp']);
    await waitFor("[...document.querySelectorAll('.medal img')].every(image => image.complete)");
    assert.equal(await evaluate("[...document.querySelectorAll('.medal img')].every(image => image.naturalWidth > 0)"), true, '徽章圖都載得到');
    await screenshot('achievements.png');
    await click('[data-action=achievement][data-id=bench]');
    assert.equal(await count('.achievement-tiers li'), 5);
    assert.match(await text('.achievement-tiers'), /臥推 PR 體重 0\.5 倍\s*\d{4}-\d\d-\d\d[\s\S]*體重 1 倍\s*還差 \d+ kg/);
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
    assert.match(await toast(), /新成就\s*關燈練功/);
    await idle();
    assert.equal((await readState()).meta.updatedAt, meta.updatedAt);
    await openToday(); await click('[data-action=open-plates]');
    await waitFor(async () => /槓片數學家/.test(await toast()));
    assert.deepEqual(await evaluate("(box => [box.classList.contains('badge-flash'), box.getBoundingClientRect().height > 0])(document.querySelector('#flash'))"), [true, true]);
    await screenshot('achievement-toast.png');
    await click('[data-action=close-plates]');
    await waitFor("!document.querySelector('#flash').matches(':popover-open')");
    await click('[data-action=confirm-row]'); await idle();
    assert.deepEqual(Object.keys((await readState()).profile.achievements).sort(), ['dark', 'plates', 'weigh']);
    assert.equal((await readState()).schemaVersion, 32);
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
    assert.equal(await evaluate("document.querySelector('[data-once=editor] .medal').classList.contains('medal-once')"), true);
  }));

  await check('看完使用導覽得到「看完說明書」', () => fresh(async () => {
    await load(await inProgress(62.5));
    await click('[data-action=open-home-guide]');
    while (await count('[data-guide=next]')) await click('[data-guide=next]');
    await click('[data-guide=finish]');
    await waitFor(async () => /新成就\s*看完說明書/.test(await toast()));
  }));

  await check('全部拿到時：兩座獎盃點亮，圖片載得到', () => fresh(async () => {
    const state = await inProgress(62.5), date = await today();
    state.profile.achievements = Object.fromEntries([...ACTION_IDS].map(id => [id, date])); state.schemaVersion = 32;
    await load(state); await tab('achievements');
    assert.deepEqual(await evaluate("['body', 'explorer'].map(id => document.querySelector(`[data-once=${id}] img`).getAttribute('src').split('/').at(-1))"), ['trophy-body.webp', 'trophy-explorer.webp']);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.achievement-list')].map(list => list.firstElementChild.dataset.once)"), ['body', 'explorer'], '獎盃拿到後置頂');
    await waitFor("[...document.querySelectorAll('.medal img')].every(image => image.complete)");
    await evaluate("document.querySelector('[data-once=body]').scrollIntoView({ block: 'center' })"); await screenshot('trophies.png');
    await evaluate("document.querySelector('[data-once=explorer]').scrollIntoView({ block: 'center' })"); await screenshot('trophies-app.png');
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
