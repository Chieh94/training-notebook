// 首頁力量成長驗收（討論紀錄_263）：新使用者、三關與兩種訓練方式、性別體重、段位表、升級動畫、窄螢幕三語與黑色背景。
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

  const clipped = root => evaluate(`[...document.querySelectorAll('${root} :is(h2, button, span, strong, div, li, p)')].filter(node => node.scrollWidth > node.clientWidth + 1 && node.clientWidth && !node.matches('.growth-route, .growth-path li') && getComputedStyle(node).display !== 'inline').map(node => node.className || node.innerText)`);

  // 升級路線的連線與公斤數本來就會超出自己那一格，改查字有沒有互相蓋住或超出卡片。
  const pathOverlaps = () => evaluate(`(() => { const names = [...document.querySelectorAll('.growth-path :is(span, small)')].filter(node => node.offsetWidth).map(node => { const range = document.createRange(); range.selectNodeContents(node); return [node.textContent, range.getBoundingClientRect()]; });
    const card = document.querySelector('.growth-card').getBoundingClientRect();
    return names.filter(([, box], index) => box.left < card.left || box.right > card.right || names.slice(0, index).some(([, other]) => box.left < other.right && other.left < box.right && box.top < other.bottom - 1 && other.top < box.bottom - 1)).map(([name]) => name); })()`);

  await check('第一次打開就有升級路線和三個解鎖任務；練了之後任務跟著前進', () => fresh(async () => {
    assert.match(await text('.growth-card'), /^新手\s*器械訓練[\s\S]*EXP 0／22 kg\s*每項做滿 3 組 × 8 下[\s\S]*0\s*\/40 kg\s*還差 40 kg[\s\S]*0\s*\/30 kg\s*還差 30 kg\s*新手\s*入門\s*還差 110 kg\s*(？？？\s*){3}$/);
    await narrow(async lang => { await pageFits(lang); assert.deepEqual(await clipped('.home-growth'), [], lang); });
    await screenshot('growth-first-open.png');
    await open(await machines(20));
    assert.equal(await count('.growth-card'), 1);
    assert.match(await text('.growth-card'), /^新手[\s\S]*EXP 10／22 kg[\s\S]*機械坐姿推胸\s*23\s*\/40 kg\s*還差 17 kg[\s\S]*滑輪下拉[\s\S]*高腳杯深蹲\s*68\s*\/65 lb\s*✓ 達標\s*新手\s*入門\s*還差 34 kg\s*(？？？\s*){3}$/);
    assert.deepEqual([await count('.growth-stats .done'), await count('.growth-stars .lit'), await evaluate("document.querySelector('.growth-gain').textContent")], [1, 4, '+2 kg']);
    await screenshot('growth-quests.png');
    assert.match(await text('.home-date'), /^今天 \d+\/\d+ \([日一二三四五六]\)$/);
  }));

  await check('訓練方式：維持器械訓練改看自己的級數，再改晉級時先存好再選課表，不自動換課表', () => fresh(async () => {
    await open(await machines(20));
    const plan = (await readState()).currentProgramId;
    await click('[data-action=growth-mode]');
    assert.match(await text('#exercise-dialog'), /訓練方式[\s\S]*繼續器械訓練[\s\S]*換成自由槓鈴/);
    await click('[data-action=growth-machine]'); await closed(); await idle();
    assert.equal((await readState()).profile.growthMode, 'machine');
    assert.match(await text('.growth-card'), /^器械 Lv\.\d\s*器械訓練[\s\S]*EXP [\d.]+／5 %[\s\S]*機械坐姿推胸\s*23\s*kg[\s\S]*高腳杯深蹲\s*68\s*lb\s*(Lv\.\d\s*){2,4}(？？？\s*)+$/);
    await screenshot('growth-own.png');
    await click('[data-action=growth-mode]'); await click('[data-action=growth-barbell]');
    await waitFor("document.querySelector('#exercise-dialog[open] [data-action=new-plan]')");
    const saved = await readState();
    assert.deepEqual([saved.profile.growthMode, saved.currentProgramId], ['barbell', plan]);
    await click('[data-action=close-dialog]'); await closed();
    assert.match(await text('.growth-card'), /^入門\s*自由槓鈴訓練[\s\S]*三大項 0／3\s*還差深蹲、臥推、硬舉[\s\S]*硬舉\s*—\s*入門\s*初階\s*(？？？\s*){3}$/);
  }));

  await check('三關都過時跳一次解鎖三大項；關掉後不再跳，卡片上仍可晉級', () => fresh(async () => {
    await open(await machines(40));
    await waitFor("document.querySelector('#exercise-dialog[open] .growth-unlock')");
    await screenshot('growth-unlock.png');
    await click('[data-action=close-dialog]'); await closed();
    await page.reload(); await waitFor("document.querySelector('.home-growth')"); await idle();
    assert.equal(await count('dialog[open]'), 0);
    assert.match(await text('.growth-card'), /EXP 22／22 kg[\s\S]*繼續器械訓練\s*換成自由槓鈴[\s\S]*入門\s*可以晉級/);
    assert.deepEqual([await count('.growth-part [data-action=growth-barbell]'), await count('.growth-part [data-action=growth-machine]'), await count('.growth-stars .lit')], [1, 1, 5]);
    await screenshot('growth-passed.png');
    await narrow(async lang => { await pageFits(lang); assert.deepEqual(await clipped('.home-growth'), [], lang); assert.deepEqual(await pathOverlaps(), [], lang); await screenshot(`growth-passed-${lang}.png`); });
  }));

  await check('三大項：填性別與體重後出現段位，體重另記一筆；點段位看全部', () => fresh(async () => {
    await open(await barbell(145));
    assert.match(await text('.growth-card'), /^入門\s*性別與體重[\s\S]*三大項 3／3\s*填性別與體重就能看程度\s*深蹲\s*145\s*kg[\s\S]*臥推\s*90\s*kg[\s\S]*硬舉\s*190\s*kg/);
    assert.equal(await count('[data-action=growth-ranks]'), 0);
    await click('[data-action=growth-body]');
    await fill('#growth-body-form [name=weight]', '75');
    await click('#growth-body-form [type=submit]');
    assert.equal(await count('#exercise-dialog[open]'), 1, '沒選性別不能存');
    await click('#growth-body-form [value=male]'); await click('#growth-body-form [type=submit]'); await closed(); await idle();
    const state = await readState();
    assert.deepEqual([state.profile.sex, state.bodyweights.length, state.bodyweights[0].value, state.bodyweights[0].date], ['male', 1, 75, await today()]);
    assert.match(await text('.growth-card'), /^高階\s*男・75 kg[\s\S]*EXP 22／33 kg\s*\+5 kg[\s\S]*深蹲\s*145\s*kg[\s\S]*初階\s*中階\s*高階\s*菁英\s*還差 \d+ kg\s*？？？$/);
    assert.deepEqual([await count('.growth-rank .barbell'), await count('.growth-path .now .rank-icon-4'), await count('.growth-path .next .rank-icon-5')], [1, 1, 1]);
    await screenshot('growth-rank.png');
    await click('[data-action=growth-body]');
    assert.equal(await evaluate("document.querySelector('#growth-body-form').elements.weight.value"), '75');
    await fill('#growth-body-form [name=weight]', '76.5'); await click('#growth-body-form [type=submit]'); await closed(); await idle();
    assert.deepEqual((await readState()).bodyweights.map(entry => entry.value), [76.5], '同一天取代');
    assert.equal(await count('.growth-next .growth-bar'), 1);
    assert.equal(await count('.growth-next .gained'), 1, '上次增加的那一段另外上色');
    const under = await evaluate("(() => { const box = name => document.querySelector(name).getBoundingClientRect(), gain = box('.growth-gain text'), yellow = box('.growth-next .gained'), middle = at => at.left + at.width / 2; return [Math.abs(middle(gain) - middle(yellow)) < 2, gain.top >= yellow.bottom - 2, ...['.growth-gain text', '.growth-ends span'].map(name => getComputedStyle(document.querySelector(name)).fontSize)]; })()");
    assert.deepEqual(under.slice(0, 2), [true, true], '增加的公斤數在黃色那一段正下方'); assert.equal(under[2], under[3], '和小境界名稱同字級');
    assert.equal(await count('.growth-stats > div'), 3);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.growth-path li')].map(node => node.className)"), ['passed', 'passed', 'now', 'next', 'locked']);
    assert.doesNotMatch(await text('.home-growth'), /三大項總和/);
    // 名稱那一塊與最下面的路線都點得開；路線實際點在目前位置的圖示上。
    assert.equal(await evaluate("(() => { const box = document.querySelector('.growth-path .now i').getBoundingClientRect(); return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2).dataset.action; })()"), 'growth-ranks');
    await click('.growth-route .growth-open'); assert.equal(await count('.growth-ranks li'), 5);
    await click('[data-action=close-dialog]'); await closed();
    await click('.growth-open');
    assert.equal(await count('.growth-ranks li'), 5);
    assert.match(await text('.growth-ranks .current'), /高階/);
    assert.match(await text('.rank-hidden'), /^隱藏程度\s*晉級後逐一解鎖$/);
    assert.doesNotMatch(await text('#exercise-dialog'), /競技選手|頂尖選手|世界頂尖/);
    assert.equal(await count('.growth-stars i'), 5);
    await screenshot('growth-ranks.png');
  }));

  await check('點彈窗外的空白處就關閉；打到一半先收鍵盤，從裡面拖到外面與存檔中不關', () => fresh(async () => {
    const press = async (from, to = from) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...from });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...to });
    };
    const outside = { x: 4, y: 4 }, opened = () => count('dialog[open]');
    await open(await barbell(145));
    await click('[data-action=growth-body]'); await press(outside); await closed();
    await click('[data-action=growth-body]'); await evaluate("document.querySelector('#growth-body-form').elements.weight.focus()"); await send('Input.insertText', { text: '75' });
    await press(outside);
    assert.equal(await opened(), 1, '第一下只收鍵盤');
    assert.equal(await evaluate("document.querySelector('#growth-body-form').elements.weight.value + document.activeElement.matches('input')"), '75false');
    await evaluate("document.querySelector('#exercise-dialog').inert = true"); await press(outside);
    assert.equal(await opened(), 1, '存檔中不關'); await evaluate("document.querySelector('#exercise-dialog').inert = false");
    const inside = await evaluate("(() => { const { x, y } = document.querySelector('#exercise-dialog h2').getBoundingClientRect(); return { x: x + 5, y: y + 5 }; })()");
    await press(inside, outside); await press(outside, inside); await press(inside);
    assert.equal(await opened(), 1, '要在外面按下並放開');
    await press(outside); await closed();
    assert.equal((await readState()).bodyweights.length, 0);
    // 其他彈窗都走同一段；使用導覽與升級畫面佔滿整頁，沒有外面可點。
    const ids = await evaluate("[...document.querySelectorAll('dialog')].map(box => box.id)");
    assert.deepEqual(ids.sort(), ['chart-point-dialog', 'dumbbell-picker', 'exercise-dialog', 'history-chart-dialog', 'home-guide', 'plate-calculator', 'rank-up', 'session-summary', 'tab-conflict', 'task-progress']);
    for (const id of ['chart-point-dialog', 'dumbbell-picker', 'history-chart-dialog', 'plate-calculator', 'task-progress']) {
      await evaluate(`document.querySelector('#${id}').showModal()`); await press(outside);
      assert.equal(await count(`#${id}[open]`), id === 'task-progress' ? 1 : 0, id);
      await evaluate(`document.querySelector('#${id}').close()`);
    }
  }));

  await check('手機一頁看得到整個成長面板，不用捲動；使用導覽排在開始訓練同一列', () => fresh(async () => {
    const date = addDays(await today(), -9), base = await barbell(145);
    const ranked = { ...base, profile: { ...base.profile, sex: 'male' }, bodyweights: [{ id: 'weight', date, value: 75, createdAt: `${date}T08:00:00.000Z` }] };
    for (const [name, state] of Object.entries({ machine: await machines(20), ranked })) {
      await open(state);
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      // 模擬從主畫面開啟的 iPhone，未登入時登入按鈕在頁首、不佔下方版面：上方 47、下方 34 的安全區。
      const view = await evaluate(`(async () => {
        document.querySelector('.app-page').style.paddingTop = '47px'; document.querySelector('.bottom-nav').style.paddingBottom = '34px';
        document.documentElement.style.setProperty('--nav-height', document.querySelector('.bottom-nav').offsetHeight + 'px');
        await new Promise(requestAnimationFrame);
        const box = selector => document.querySelector(selector).getBoundingClientRect(), guide = box('[data-action=open-home-guide]'), edit = box('.start-training');
        return { scroll: scroller.scrollHeight - scroller.clientHeight, gap: box('.bottom-nav').top - box('.growth-card:last-child').bottom, row: Math.abs(guide.top + guide.height / 2 - edit.top - edit.height / 2), apart: edit.left - guide.right, starts: box('.start-training').height };
      })()`);
      assert.ok(view.scroll <= 0 && view.gap >= 0 && view.row <= 1 && view.apart > 0 && view.starts >= 44, `${name} ${JSON.stringify(view)}`);
      await screenshot(`growth-one-page-${name}.png`);
      await evaluate("document.querySelector('.app-page').style.paddingTop = document.querySelector('.bottom-nav').style.paddingBottom = ''");
    }
  }));

  await check('首頁高度夠時成長面板撐到導覽列，不留一大塊空白；視窗拉高也一樣', () => fresh(async () => {
    await open(await barbell(145));
    for (const [width, height] of [[390, 780], [390, 844], [430, 960]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      const gap = await evaluate("document.querySelector('.bottom-nav').getBoundingClientRect().top - document.querySelector('.growth-card').getBoundingClientRect().bottom");
      assert.ok(gap >= 0 && gap <= 12, `${width}x${height} ${gap}`);
      await screenshot(`growth-fill-${height}.png`);
    }
  }));

  await check('267 電腦版和手機同一套單欄版面：成長卡上下排、左右對齊，訓練與課表表格不超出卡片，彈窗同寬', () => fresh(async () => {
    await open(await barbell(145));
    try {
      await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
      const edges = selector => evaluate(`[...document.querySelectorAll('${selector}')].map(node => node.getBoundingClientRect()).map(box => [box.left, box.right])`);
      const [column] = await edges('.home-hero');
      assert.equal(column[1] - column[0], 430);
      assert.deepEqual(await edges('.growth-card, .bottom-nav'), [column, column]);
      await click('[data-action=growth-body]');
      assert.deepEqual(await edges('#exercise-dialog'), [column]);
      await click('[data-action=close-dialog]'); await closed();
      const inside = card => evaluate(`[...document.querySelectorAll('${card} *')].filter(node => { const box = node.getBoundingClientRect(); return box.width && (box.left < ${column[0]} || box.right > ${column[1]}); }).map(node => node.className || node.tagName)`);
      for (const lang of ['en', 'ja', 'zh-Hant']) {
        await page.language(lang);
        await click('[data-tab=plan]'); await click('[data-action=expand-card]');
        assert.deepEqual(await inside('.plan-item'), [], lang);
        await click('[data-action=expand-card]'); await click('[data-tab=training]');
        await click('#start-form [type=submit]'); await waitFor("document.querySelector('.session-row')");
        assert.deepEqual(await inside('.session-card'), [], lang);
        await screenshot(`desktop-session-${lang}.png`);
        await click('[data-action=leave-session]'); await waitFor("document.querySelector('#start-form')");
      }
    } finally { await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); }
  }));

  await check('總和多一顆星時在卡片上播：進度條跑滿、星星亮起、從頭開始；減少動態效果時直接是結果', () => fresh(async () => {
    const date = addDays(await today(), -9), base = await barbell(165);
    const state = { ...base, profile: { ...base.profile, sex: 'male' }, bodyweights: [{ id: 'weight', date, value: 75, createdAt: `${date}T08:00:00.000Z` }] };
    const look = () => evaluate("({ stars: document.querySelectorAll('.growth-stars .lit').length, exp: document.querySelector('.growth-exp').innerText, width: document.querySelector('.growth-next rect').getAttribute('width'), running: document.querySelector('.growth-next rect').getAnimations().length })");
    await open(state);
    const final = await look();
    assert.equal(final.running, 0, '第一次不播');
    const place = 20 + final.stars, mark = { owner: null, ladder: { place: place - 1, sex: 'male', value: 430 } };
    await reopen(mark);
    await waitFor("document.querySelector('.growth-stars .earned')");
    await screenshot('growth-star.png');
    await waitFor("!document.querySelector('.growth-next rect').getAnimations().length");
    assert.deepEqual(await look(), final);
    assert.equal(await count('dialog[open]'), 0);
    try {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await reopen(mark);
      assert.deepEqual(await look(), final);
    } finally { await send('Emulation.setEmulatedMedia', { features: [] }); }
  }));

  await check('總和升上新段位時播一次升級畫面，按繼續回首頁；減少動態效果時不播動畫', () => fresh(async () => {
    const date = addDays(await today(), -9), weight = [{ id: 'weight', date, value: 75, createdAt: `${date}T08:00:00.000Z` }];
    const state = await barbell(225, { bodyweights: weight });
    await open({ ...state, profile: { ...state.profile, sex: 'male' } }, { owner: null, ladder: { place: 25, sex: 'male', value: 412 } });
    await waitFor("document.querySelector('#rank-up[open]')");
    assert.match(await text('#rank-up'), /升級[\s\S]*菁英[\s\S]*三大項總和 505 kg[\s\S]*繼續/);
    assert.match(await text('.rank-reveal'), /^解鎖隱藏程度\s*競技選手$/);
    await waitFor("document.getAnimations().every(animation => animation.playState === 'finished')");
    await screenshot('growth-rank-up.png');
    assert.deepEqual(await evaluate("(() => { const box = document.querySelector('#rank-up').getBoundingClientRect(); return [box.x, box.y, box.width === innerWidth, box.height >= innerHeight - 1]; })()"), [0, 0, true, true]);
    await click('#rank-up button'); await closed();
    await page.reload(); await waitFor("document.querySelector('.home-growth')"); await idle();
    assert.equal(await count('dialog[open]'), 0);
    try {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await reopen({ owner: null, ladder: { place: 25, sex: 'male', value: 412 } });
      await waitFor("document.querySelector('#rank-up[open]')");
      assert.equal(await evaluate("document.querySelector('#rank-up').getAnimations({ subtree: true }).length"), 0);
    } finally { await send('Emulation.setEmulatedMedia', { features: [] }); }
  }));

  await check('268 升上競技選手時揭曉下一段，更高的仍鎖著；三種語言窄螢幕不溢出', () => fresh(async () => {
    const date = addDays(await today(), -9), state = await barbell(330, { bodyweights: [{ id: 'weight', date, value: 75, createdAt: `${date}T08:00:00.000Z` }] });
    const mark = { owner: null, ladder: { place: 30, sex: 'male', value: 505 } };
    await open({ ...state, profile: { ...state.profile, sex: 'male' } }, mark);
    await waitFor("document.querySelector('#rank-up[open]')");
    assert.match(await text('#rank-up'), /競技選手[\s\S]*610 kg[\s\S]*解鎖隱藏程度\s*頂尖選手/);
    await waitFor("document.getAnimations().every(animation => animation.playState === 'finished')");
    await screenshot('growth-reveal.png');
    await click('#rank-up button'); await closed();
    await click('.growth-open');
    assert.equal(await count('.growth-ranks li'), 7); assert.equal(await count('.rank-hidden'), 1);
    assert.match(await text('.growth-ranks li:first-child'), /頂尖選手\s*704 kg/);
    await screenshot('growth-ranks-revealed.png');
    await click('[data-action=close-dialog]'); await closed();
    await narrow(async lang => {
      await reopen(mark);
      await waitFor("document.querySelector('#rank-up[open]') && document.getAnimations().every(animation => animation.playState === 'finished')");
      assert.deepEqual(await evaluate("[...document.querySelectorAll('#rank-up, #rank-up *')].filter(node => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== 'inline' && !node.closest('svg')).map(node => node.className || node.tagName)"), [], lang);
      await screenshot(`growth-reveal-${lang}.png`);
      await click('#rank-up button'); await closed();
      await click('.growth-open'); assert.deepEqual(await clipped('#exercise-dialog'), [], lang);
      assert.equal(await evaluate("[...document.querySelectorAll('.growth-ranks li > span')].every(node => node.getBoundingClientRect().height < 30)"), true, `重量不折行 ${lang}`);
      await screenshot(`growth-ranks-${lang}.png`);
      await click('[data-action=close-dialog]'); await closed();
    });
  }));

  await check('269 段位表可換名稱版本：彈窗留著直接換，首頁、升星與升級畫面一起換成圖示與小境界；窄螢幕三語不溢出', () => fresh(async () => {
    const date = addDays(await today(), -9), at = async (squat, rankStyle) => {
      const state = await barbell(squat, { bodyweights: [{ id: 'weight', date, value: 75, createdAt: `${date}T08:00:00.000Z` }] });
      return { ...state, profile: { ...state.profile, sex: 'male', ...rankStyle && { rankStyle } } };
    };
    const choose = async value => {
      await evaluate(`(() => { const select = document.querySelector('#rank-style'); select.value = '${value}'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await waitFor(`document.querySelector('#exercise-dialog[open] #rank-style')?.value === '${value}' && document.querySelectorAll('.growth-ranks details').length === ${value === 'standard' ? 0 : 5}`); await idle();
    };
    await open(await at(165));
    await click('.growth-open'); await screenshot('style-standard.png');
    await choose('cultivation');
    assert.equal((await readState()).profile.rankStyle, 'cultivation');
    assert.match(await text('.growth-ranks'), /^化神\s*500 kg\s*元嬰\s*第四重．幻寂\s*338 kg\s*✓\s*金丹\s*圓滿大成\s*278 kg/);
    await screenshot('style-cultivation.png');
    assert.match(await text('#exercise-dialog'), /^[^]*境界[^]*隱藏境界/); assert.doesNotMatch(await text('.rank-head h2'), /程度|段位/);
    await choose('body'); await screenshot('style-body.png');
    await click('.growth-ranks .current summary');
    assert.match(await text('.growth-ranks .current details ol'), /^第一重．抱元\s*338 kg\s*✓[^]*第四重．通明\s*436 kg\s*✓\s*第五重．盛神\s*468 kg$/);
    assert.doesNotMatch(await text('.growth-ranks .current summary'), /通明/, '展開後標題不重複小境界');
    await screenshot('style-body-open.png');
    await click('.growth-ranks .current summary'); assert.equal(await count('.growth-ranks details[open]'), 0);
    assert.match(await text('.growth-ranks .current'), /煉神\s*第四重．通明/);
    await click('[data-action=close-dialog]'); await closed();
    assert.match(await text('.growth-rank'), /^淬骨鍛肌\s*男・75 kg ⌄\s*修煉中：9／32 kg\s*通明\s*盛神\s*\+25 kg$/);
    await screenshot('style-body-home.png');
    await page.reload(); await waitFor("document.querySelector('.growth-path .rank-icon-4')"); await idle();
    // 升一重：在卡片上播，結束後文字是新的一重。
    await reopen({ owner: null, ladder: { place: 23, sex: 'male', value: 430 } });
    await waitFor("document.querySelector('.growth-rank .growth-stars .earned')");
    await waitFor("!document.querySelector('.growth-next rect').getAnimations().length");
    assert.equal(await evaluate("document.querySelector('.growth-rank .growth-stars').getAttribute('aria-label')"), '煉神第四重．通明'); assert.equal(await count('.growth-rank .growth-stars .lit'), 4); assert.equal(await text('.growth-exp'), '修煉中：9／32 kg'); assert.match(await text('.growth-ends'), /^通明\s*盛神\s*\+25 kg$/);
    await click('.growth-open'); await choose('standard'); await click('[data-action=close-dialog]'); await closed();
    assert.equal(await count('.growth-rank .barbell'), 1); assert.equal(await count('.growth-stars .lit'), 4);
    await open(await at(800, 'cultivation'));
    assert.match(await text('.growth-rank'), /逆天改命[^]*圓滿大成[^]*學無止境$/); await screenshot('style-full.png');
    await click('.growth-open'); assert.equal((await text('.growth-ranks')).match(/圓滿大成/g).length, 8, '全部練滿'); await screenshot('style-full-table.png'); await click('[data-action=close-dialog]'); await closed();
    for (const style of ['cultivation', 'body']) {
      const mark = { owner: null, ladder: { place: 30, sex: 'male', value: 505 } };
      await open(await at(330, style), mark);
      await waitFor("document.querySelector('#rank-up[open]') && document.getAnimations().every(animation => animation.playState === 'finished')");
      await screenshot(`style-${style}-up.png`);
      await click('#rank-up button'); await closed();
      await narrow(async lang => {
        await pageFits(`${style} ${lang}`); assert.deepEqual(await clipped('.home-growth'), [], `${style} ${lang}`);
        assert.deepEqual(await pathOverlaps(), [], `${style} ${lang}`);
        assert.match(await text('.growth-rank'), style === 'body' ? /淬骨鍛肌[^]*叩闕\s*抱樸(\s*\+\d+ kg)?$/ : /逆天改命[^]*玉璞\s*渡劫(\s*\+\d+ kg)?$/, `${lang} 名稱維持中文`);
        await screenshot(`style-${style}-home-${lang}.png`);
        await click('.growth-open'); await click('.growth-ranks .current summary'); assert.deepEqual(await clipped('#exercise-dialog'), [], `${style} ${lang}`);
        assert.ok(await evaluate("[...document.querySelectorAll('.growth-ranks details[open] b, .growth-ranks .current small')].every(node => node.getBoundingClientRect().right <= (node.closest('strong') ?? node).nextElementSibling.getBoundingClientRect().left)"), `小境界不蓋到重量 ${style} ${lang}`);
        await screenshot(`style-${style}-${lang}.png`);
        await click('[data-action=close-dialog]'); await closed();
      });
    }
  }));

  await check('299 三個版本的首頁排版一致：名稱、五格圖案、經驗條與三大項都在同一個位置', () => fresh(async () => {
    const date = addDays(await today(), -9), base = await barbell(145), seen = [];
    for (const rankStyle of ['standard', 'cultivation', 'body']) {
      await open({ ...base, profile: { ...base.profile, sex: 'male', rankStyle }, bodyweights: [{ id: 'weight', date, value: 75, createdAt: `${date}T08:00:00.000Z` }] });
      assert.equal(await count('.growth-rank .growth-stars .lit'), 3);
      seen.push(await evaluate("['strong', '.growth-stars', '.growth-stars i:last-child', '.growth-bar', '.growth-pill'].map(name => document.querySelector('.growth-rank ' + name)).concat(document.querySelector('.growth-stats')).map(node => { const box = node.getBoundingClientRect(); return [box.left, box.top, box.height].map(Math.round); })"));
    }
    for (const list of seen) { list[4].shift(); assert.deepEqual(list, seen[0]); }
  }));

  await check('320 寬三種語言與黑色背景：卡片與彈窗不溢出、文字對比足夠', () => fresh(async () => {
    const date = addDays(await today(), -9), base = await barbell(145);
    const ranked = { ...base, profile: { ...base.profile, sex: 'female' }, bodyweights: [{ id: 'weight', date, value: 102.5, createdAt: `${date}T08:00:00.000Z` }] };
    const machine = await machines(20), own = { ...machine, profile: { ...machine.profile, growthMode: 'machine' } };
    const partial = { ...machine, profile: { ...machine.profile, growthMode: 'barbell' } };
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
        assert.deepEqual(await pathOverlaps(), [], `${name} ${lang}`);
        await screenshot(`growth-${name}-${lang}.png`);
        if (name === 'ranked') {
          assert.ok(await evaluate("(() => { const box = document.querySelector('.growth-rank').getBoundingClientRect(), button = document.querySelector('.growth-rank .growth-pill').getBoundingClientRect(), name = document.querySelector('.growth-rank strong').getBoundingClientRect(); return Math.abs(box.right - button.right) < 1 && name.right <= button.left; })()"), `性別與體重固定在右邊 ${lang}`);
          for (const action of ['growth-body', 'growth-ranks']) { await click(`[data-action=${action}]`); assert.deepEqual(await clipped('#exercise-dialog'), [], `${action} ${lang}`); await click('[data-action=close-dialog]'); await closed(); }
        }
        if (name === 'machine') { await click('[data-action=growth-mode]'); assert.deepEqual(await clipped('#exercise-dialog'), [], lang); await click('[data-action=close-dialog]'); await closed(); }
      });
      await readable();
    }
    await click('.growth-open'); await readable();
  }));
}
