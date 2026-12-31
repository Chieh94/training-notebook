// 首頁力量成長驗收（討論紀錄_263）：新使用者不變、三關與兩種訓練方式、性別體重、段位表、升級動畫、窄螢幕三語與黑色背景。
import assert from 'node:assert/strict';
import { addDays } from '../src/core.mjs';
import { pageHelpers } from './browser-helpers.mjs';
import { liftState } from './strength-fixtures.mjs';
import { lowContrastText } from './theme-browser.mjs';

const KEY = 'training-notebook-growth';
export async function checkHomeGrowth({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot }) {
  const page = pageHelpers({ evaluate, send, click, waitFor }), { load, idle, text, count, closed, narrow, pageFits, today } = page;
  // 在新頁面的程式執行前設定「上次看到」的記號，不受舊頁面還在寫入影響。
  const reopen = async mark => {
    const source = mark ? `localStorage.setItem('${KEY}', ${JSON.stringify(JSON.stringify(mark))})` : `localStorage.removeItem('${KEY}')`;
    const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source });
    await evaluate('window.beforeReload = true');
    await send('Page.reload'); await waitFor("!window.beforeReload && document.querySelector('.home-growth')"); await idle();
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  };
  const open = async (state, mark = null) => { await load(state); await reopen(mark); };
  const ago = async list => { const now = await today(); return list.map(([days, moves]) => [addDays(now, -days), moves]); };
  const machines = async load => liftState(await ago([9, 7, 5, 3].map((days, index) => [days, { 機械坐姿推胸: [load + index, 9], 滑輪下拉: [load + index, 9], 高腳杯深蹲: [45 + load + index, 9, 'lb'] }])));
  const barbell = async (squat, extra = {}) => ({ ...liftState(await ago([[9, { 低背槓深蹲: [140, 1], 槓鈴臥推: [90, 1], 硬舉: [190, 1] }], [2, { 低背槓深蹲: [squat, 1], 槓鈴臥推: [90, 1], 硬舉: [190, 1] }]])), ...extra });

  await check('沒練滿兩次時首頁和以前一樣；練滿後出現兩張卡，點曲線到紀錄頁', () => fresh(async () => {
    assert.equal(await count('.home-growth'), 0);
    await load(liftState(await ago([[3, { 腿推: [80, 10] }]])));
    assert.equal(await count('.home-growth'), 0);
    await open(await machines(20));
    assert.equal(await count('.growth-card'), 2);
    assert.match(await text('.growth-card'), /力量成長[\s\S]*器械訓練[\s\S]*%[\s\S]*解鎖三大項[\s\S]*機械坐姿推胸[\s\S]*23／40 kg[\s\S]*滑輪下拉[\s\S]*高腳杯深蹲[\s\S]*68／65 lb/);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.growth-quests li')].map(row => row.className)"), ['', '', 'passed']);
    assert.match(await text('.growth-card:last-child'), /累積訓練[\s\S]*4\s*次/);
    assert.equal(await evaluate("document.querySelectorAll('.growth-grid :is(.trained, .pr)').length"), 4);
    await screenshot('growth-quests.png');
    await click('.growth-chart'); await waitFor("document.querySelector('[data-tab=history].active')");
  }));

  await check('訓練方式：維持器械訓練改看自己的級數，再改晉級時先存好再選課表，不自動換課表', () => fresh(async () => {
    await open(await machines(20));
    const plan = (await readState()).currentProgramId;
    await click('[data-action=growth-mode]');
    assert.match(await text('#exercise-dialog'), /訓練方式[\s\S]*維持器械訓練[\s\S]*晉級自由槓鈴訓練/);
    await click('[data-action=growth-machine]'); await closed(); await idle();
    assert.equal((await readState()).profile.growthMode, 'machine');
    assert.match(await text('.growth-card'), /Lv\.\d[\s\S]*第 \d 級[\s\S]*再進步 \d\.\d% 升級/);
    assert.equal(await count('.growth-quests'), 0);
    await screenshot('growth-own.png');
    await click('[data-action=growth-mode]'); await click('[data-action=growth-barbell]');
    await waitFor("document.querySelector('#exercise-dialog[open] [data-action=new-plan]')");
    const saved = await readState();
    assert.deepEqual([saved.profile.growthMode, saved.currentProgramId], ['barbell', plan]);
    await click('[data-action=close-dialog]'); await closed();
    assert.match(await text('.growth-card'), /自由槓鈴訓練[\s\S]*三大項 0／3[\s\S]*還差深蹲、臥推、硬舉/);
  }));

  await check('三關都過時跳一次解鎖三大項；關掉後不再跳，卡片上仍可晉級', () => fresh(async () => {
    await open(await machines(40));
    await waitFor("document.querySelector('#exercise-dialog[open] .growth-unlock')");
    await screenshot('growth-unlock.png');
    await click('[data-action=close-dialog]'); await closed();
    await page.reload(); await waitFor("document.querySelector('.home-growth')"); await idle();
    assert.equal(await count('dialog[open]'), 0);
    assert.equal(await count('.growth-part [data-action=growth-barbell]'), 1);
  }));

  await check('三大項：填性別與體重後出現段位，體重另記一筆；點段位看全部', () => fresh(async () => {
    await open(await barbell(145));
    assert.match(await text('.growth-card'), /三大項總和[\s\S]*性別與體重[\s\S]*425\s*kg/);
    assert.equal(await count('.growth-rank'), 0);
    await click('[data-action=growth-body]');
    await fill('#growth-body-form [name=weight]', '75');
    await click('#growth-body-form [type=submit]');
    assert.equal(await count('#exercise-dialog[open]'), 1, '沒選性別不能存');
    await click('#growth-body-form [value=male]'); await click('#growth-body-form [type=submit]'); await closed(); await idle();
    const state = await readState();
    assert.deepEqual([state.profile.sex, state.bodyweights.length, state.bodyweights[0].value, state.bodyweights[0].date], ['male', 1, 75, await today()]);
    assert.match(await text('.growth-card'), /男・75 kg[\s\S]*初學[\s\S]*升上新手還差 5 kg/);
    await screenshot('growth-rank.png');
    await click('[data-action=growth-body]');
    assert.equal(await evaluate("document.querySelector('#growth-body-form').elements.weight.value"), '75');
    await fill('#growth-body-form [name=weight]', '76.5'); await click('#growth-body-form [type=submit]'); await closed(); await idle();
    assert.deepEqual((await readState()).bodyweights.map(entry => entry.value), [76.5], '同一天取代');
    await click('.growth-rank');
    assert.equal(await count('.growth-ranks li'), 6);
    assert.match(await text('.growth-ranks .current'), /初學/);
    assert.match(await text('#exercise-dialog'), /和參賽選手比/);
    await screenshot('growth-ranks.png');
  }));

  await check('總和升上新段位時播一次升級畫面，按繼續回首頁；減少動態效果時不播動畫', () => fresh(async () => {
    const date = addDays(await today(), -9), weight = [{ id: 'weight', date, value: 75, createdAt: `${date}T08:00:00.000Z` }];
    const state = await barbell(160, { bodyweights: weight });
    await open({ ...state, profile: { ...state.profile, sex: 'male' } }, { owner: null, rank: { place: 5, sex: 'male', value: 420 } });
    await waitFor("document.querySelector('#rank-up[open]')");
    assert.match(await text('#rank-up'), /升級[\s\S]*新手[\s\S]*三大項總和 440 kg[\s\S]*繼續/);
    await waitFor("document.getAnimations().every(animation => animation.playState === 'finished')");
    await screenshot('growth-rank-up.png');
    assert.deepEqual(await evaluate("(() => { const box = document.querySelector('#rank-up').getBoundingClientRect(); return [box.x, box.y, box.width === innerWidth, box.height >= innerHeight - 1]; })()"), [0, 0, true, true]);
    await click('#rank-up button'); await closed();
    await page.reload(); await waitFor("document.querySelector('.home-growth')"); await idle();
    assert.equal(await count('dialog[open]'), 0);
    try {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await reopen({ owner: null, rank: { place: 5, sex: 'male', value: 420 } });
      await waitFor("document.querySelector('#rank-up[open]')");
      assert.equal(await evaluate("document.querySelector('#rank-up').getAnimations({ subtree: true }).length"), 0);
    } finally { await send('Emulation.setEmulatedMedia', { features: [] }); }
  }));

  await check('320 寬三種語言與黑色背景：卡片與彈窗不溢出、文字對比足夠', () => fresh(async () => {
    const date = addDays(await today(), -9), base = await barbell(145);
    const ranked = { ...base, profile: { ...base.profile, sex: 'female' }, bodyweights: [{ id: 'weight', date, value: 102.5, createdAt: `${date}T08:00:00.000Z` }] };
    const machine = await machines(20), own = { ...machine, profile: { ...machine.profile, growthMode: 'machine' } };
    const partial = { ...machine, profile: { ...machine.profile, growthMode: 'barbell' } };
    const clipped = root => evaluate(`[...document.querySelectorAll('${root} :is(h2, button, span, strong, div, li, p)')].filter(node => node.scrollWidth > node.clientWidth + 1 && node.clientWidth && getComputedStyle(node).display !== 'inline').map(node => node.className || node.innerText)`);
    const readable = async () => {
      for (const theme of ['light', 'dark']) {
        await evaluate(`document.documentElement.dataset.theme = '${theme}'`);
        await evaluate("Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))).then(() => true)");
        assert.deepEqual((await evaluate(lowContrastText)).filter(line => !line.includes('★') && !line.includes('✓')), [], theme);
      }
      await evaluate("delete document.documentElement.dataset.theme");
    };
    for (const [name, state] of Object.entries({ machine, own, partial, ranked })) {
      await open(state);
      await narrow(async lang => {
        await pageFits(`${name} ${lang}`);
        assert.deepEqual(await clipped('.home-growth'), [], `${name} ${lang}`);
        if (name === 'ranked') {
          for (const action of ['growth-body', 'growth-ranks']) { await click(`[data-action=${action}]`); assert.deepEqual(await clipped('#exercise-dialog'), [], `${action} ${lang}`); await click('[data-action=close-dialog]'); await closed(); }
        }
        if (name === 'machine') { await click('[data-action=growth-mode]'); assert.deepEqual(await clipped('#exercise-dialog'), [], lang); await click('[data-action=close-dialog]'); await closed(); }
      });
      await readable();
    }
    await click('.growth-rank'); await readable();
  }));
}
