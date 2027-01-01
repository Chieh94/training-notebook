import assert from 'node:assert/strict';
import { createState, nextDay, sessionSummary, startSession, saveSession, updateRow } from '../src/core.mjs';
import { dayName, dictionaries } from '../src/i18n.mjs';

export async function checkRedesignedHome({ check, evaluate, send, waitFor, click, fill, readState, screenshot }) {
  const resume = '.home-hero [data-action=open-session]';
  const reload = async state => {
    await evaluate(`(async()=>{const store=await (await import('./src/storage.mjs')).openStore(); await store.save(${JSON.stringify(state)}); store.close()})()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
  };
  const viewport = (width, height = 844) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor:1, mobile:width <= 680 });
  const edges = selector => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)}), element => {
    const { left, right } = element.getBoundingClientRect();
    return [left, right];
  })`);
  const expectEdges = async (selector, expected, label) => {
    const bounds = await edges(selector);
    assert.ok(bounds.length > 0, `${label} ${selector}`);
    for (const pair of bounds) assert.deepEqual(pair, expected, `${label} ${selector}`);
  };
  const record = (state, day, date, completed, ended) => {
    const session = startSession(state, day, date);
    session.rows = session.rows.map((row, i) => i < completed ? updateRow(row, {value:5,weight:40}, true) : row);
    session.ended = ended;
    return saveSession(state, session);
  };
  await check('首頁依選取日循環排列，未確認直接返回保留排程，320 與 390 寬容納膠囊', async () => {
    const original = await readState();
    let state = createState('2026-11-23');
    state = record(state, 1, '2026-11-28', 5, true);
    state = record(state, 2, '2026-11-30', 8, true);
    await reload(state);
    const selected = () => evaluate("Number(document.querySelector('#start-form [name=day]').value)");
    assert.equal(await selected(),3);
    assert.deepEqual(await evaluate("Array.from(document.querySelector('#start-form [name=day]').options, el=>Number(el.value))"),[1,2,3,4]);
    assert.equal(await evaluate("document.querySelector('.home-preview').open"),false);
    await click('.home-preview > summary');
    assert.match(await evaluate("document.querySelector('.home-exercises').textContent"),/硬舉/);
    await click('.home-preview > summary');
    assert.equal(await evaluate("document.querySelector('.unfinished-sessions')"), null);
    for (const width of [320,390]) {
      await viewport(width);
      const layout = await evaluate(`(() => {
        const form=document.querySelector('#start-form'), card=form.closest('.card').getBoundingClientRect();
        const items=Array.from(form.querySelectorAll('select,input[type=date],[data-action=go-plan]'), el=>el.getBoundingClientRect());
        return {fit:scroller.scrollWidth <= innerWidth && items.every(r=>r.left>=card.left && r.right<=card.right+1), top:items.map(r=>r.top+r.height/2)};
      })()`);
      assert.ok(layout.fit, String(width));
      assert.ok(layout.top[0] !== layout.top[1], '日期在換訓練日上方');
    }
    await screenshot('v73-home.png');
    await viewport(1365,950); await screenshot('v73-desktop.png'); await viewport(390);
    await fill('#start-form [name=day]', '1');
    assert.equal(await selected(),1);
    await fill('#start-form [name=date]', '2026-11-30');
    await fill('#start-form [name=day]', 4); await click('#start-form [type=submit]');
    await waitFor("document.querySelector('[data-action=leave-session]')");
    assert.equal(await evaluate("document.querySelector('.session-progress h1').textContent"), '訓練四');
    await click('[data-action=leave-session]');
    assert.deepEqual((await readState()).sessions, state.sessions);
    assert.deepEqual((await readState()).progress, state.progress);
    await fill('#start-form [name=date]', '2026-11-30');
    await fill('#start-form [name=day]', 4); await click('#start-form [type=submit]');
    await click('[data-action=confirm-row]');
    await waitFor("document.querySelector('[data-row].done') && document.querySelector('#save-status').dataset.saved === 'true'");
    const started = (await readState()).sessions.at(-1);
    assert.deepEqual([started.day, started.date], [4, '2026-11-30']);
    await click('[data-action=leave-session]');
    if (await evaluate("!document.querySelector('#rest-bar').hidden")) await click('[data-action=skip-rest]');
    state = record(state, 1, '2026-11-29', 2, false);
    state = record(state, 2, '2026-12-01', 8, false);
    await reload(state);
    const unfinished = await evaluate("Array.from(document.querySelectorAll('#main [data-action=open-session]'), el=>el.dataset.id)");
    assert.deepEqual(unfinished, state.sessions.slice(-2).reverse().map(row=>row.id));
    assert.match(await evaluate("document.querySelector('.resume-description').textContent"), /已記\s*8\s*／\s*15\s*組/);
    await screenshot('v73-home-unfinished.png');
    await click(resume);
    assert.match(await evaluate("document.querySelector('#session-totals').innerText"), /完成\s*8\s*／\s*15/);
    await click('[data-action=leave-session]');
    assert.deepEqual((await readState()).progress, state.progress);
    await reload(original);
  });

  const entry = '[data-action=open-home-guide]';
  const textOf = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent.trim()`);
  await check('P252 同日以最後開的場次續練，其他場次能續練，也可另選天數及日期開新場', async () => {
    const original = await readState();
    let data = createState('2026-12-01');
    data = record(data, 2, '2026-12-04', 2, false);
    data = record(data, 3, '2026-12-04', 1, false);
    data = record(data, 1, '2026-12-02', 3, false);
    data = record(data, 4, '2026-12-06', 1, true);
    const [sameDay, latest, backdated] = data.sessions;
    await viewport(375,667);
    await reload(data);
    assert.equal(await textOf(resume), '繼續訓練');
    assert.equal(await evaluate(`document.querySelector('${resume}').dataset.id`), latest.id);
    assert.equal(await textOf('.home-hero .eyebrow'), '尚未結束');
    assert.match(await textOf('.home-hero h2'), /12\/4 · 訓練三$/);
    const { actual, planned } = sessionSummary(latest);
    const description = [`已記 ${actual}／${planned} 組`, ...latest.plannedItems.map(item => item.exercise.name)];
    assert.equal(await textOf('.resume-description'), description.join(' · '));
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.unfinished-sessions .resume-card'), b=>b.dataset.id)"), [sameDay.id, backdated.id]);
    assert.ok(await evaluate("!!document.querySelector('.new-training #start-form [name=day]')"));
    assert.equal(await evaluate("document.querySelector('.new-training').open"), false);
    await screenshot('p252-resume-375.png');
    await click(`.resume-card[data-id="${sameDay.id}"]`);
    assert.equal(await textOf('.session-progress h1'), '訓練二');
    const pull = sameDay.plannedItems.find(item => item.exercise.name === '引體向上');
    const row = sameDay.plannedItems.find(item => item.exercise.name === '反向划船');
    const pullCard = `[data-item-id="${pull.id}"]`;
    const rowCard = `[data-item-id="${row.id}"]`;
    assert.equal(await evaluate(`document.querySelectorAll('${pullCard} .session-row .set-rack-button').length`), 0);
    assert.equal(await evaluate(`document.querySelectorAll('${rowCard} .session-row [data-action=edit-set-rack]').length`), row.sets.length);
    await evaluate(`document.querySelector('${pullCard}').scrollIntoView({block:'center'})`);
    await screenshot('assisted-375.png');
    await click('[data-action=leave-session]');
    const toggle = '.new-training > summary';
    assert.equal(await textOf(toggle), `改開新的訓練（${dayName(nextDay(data))}）`);
    await click(toggle);
    assert.equal(await evaluate("document.querySelector('.new-training').open"), true);
    assert.equal(await evaluate("Number(document.querySelector('#start-form [name=day]').value)"), nextDay(data));
    assert.equal(await evaluate("document.querySelector('#start-form [name=date]').value"), await evaluate("new Date().toLocaleDateString('sv-SE')"));
    await fill('#start-form [name=day]', '2');
    await fill('#start-form [name=date]', '2026-12-07');
    assert.equal(await textOf(toggle), '改開新的訓練（訓練二）');
    assert.match(await textOf('.home-hero h2'), /12\/4 · 訓練三$/);
    assert.equal(await textOf('.resume-description'), description.join(' · '));
    await screenshot('p252-new-375.png');
    await click('#start-form [type=submit]');
    await click('[data-action=confirm-row]');
    await waitFor("document.querySelector('.session-row.done') && document.querySelector('#save-status').dataset.saved === 'true'");
    const sessions = (await readState()).sessions;
    assert.deepEqual(sessions.slice(0,-1), data.sessions);
    assert.deepEqual([sessions.at(-1).day, sessions.at(-1).date, sessions.at(-1).ended], [2, '2026-12-07', false]);
    await click('[data-action=leave-session]');
    assert.equal(await evaluate(`document.querySelector('${resume}').dataset.id`), sessions.at(-1).id);
    if (await evaluate("!document.querySelector('#rest-bar').hidden")) await click('[data-action=skip-rest]');
    await reload(original);
  });
  const stepIs = (number, total = 8) => waitFor(`document.querySelector('#home-guide[open] .guide-progress')?.getAttribute('aria-label') === '${number}／${total}'`);
  const guideSettled = () => evaluate("Promise.all(document.querySelector('#home-guide').getAnimations().map(a=>a.finished))");
  const guideClosed = () => waitFor("!document.querySelector('#home-guide').open");
  const guidePages = [
    ['先把它放到手機桌面'],
    ['課表照你的方式排', '重量、次數、組數都能改，改完按「儲存課表」。'],
    ['做完一組，勾一下', '上次做多少就在旁邊，勾完自動倒數休息。每邊該掛哪幾片槓片，也幫你算好。'],
    ['可以加重了，它會說', '照你填的次數和吃力程度（RPE）來算，要不要加，還是你自己決定。'],
    ['有沒有變強，看線就知道', '每個動作都有自己的圖表，星星就是破紀錄的那天。'],
    ['動作忘了，有圖可以看', '內建 160 多個動作，照部位分好，也可以自己新增。'],
    ['超級組、三連組也能排', '點動作右上角「⋯」，選「與下一張連成一組」。'],
    ['想問 AI，整週一鍵匯出', '在課表頁匯出訓練報告，貼給你平常用的 AI，再把它回覆的課表修改匯入。'],
  ];
  // 每張都要文字正確、不超出左右、示範畫面不能操作，捲到底看得到最後一塊。
  async function expectGuidePage(number, language = 'zh-Hant') {
    const [title, body] = guidePages[number - 1], strings = dictionaries[language];
    assert.equal(await textOf('#home-guide-title'), strings[title]);
    assert.equal(await evaluate("document.querySelector('.guide-body')?.textContent ?? null"), body ? strings[body] : null);
    const layout = await evaluate(`(async () => {
      const dialog = document.querySelector('#home-guide'), content = dialog.querySelector('.guide-content');
      const images = [...content.querySelectorAll('img')];
      await Promise.all(images.map(image => image.decode()));
      const box = content.getBoundingClientRect();
      const wide = [...content.querySelectorAll('*')].filter(el => !el.closest('.guide-tabs') && el.getBoundingClientRect().right > box.right + 1).map(el => el.className);
      const scene = content.querySelector('.guide-scene');
      content.scrollTo(0, content.scrollHeight);
      const last = content.lastElementChild.getBoundingClientRect();
      const result = { wide, fits: content.scrollWidth === content.clientWidth && dialog.scrollWidth === dialog.clientWidth,
        reachable: last.bottom <= box.bottom + 1, controls: scene ? scene.querySelectorAll('button, a, input, [data-action], [id]').length : 0,
        hidden: !scene || scene.getAttribute('aria-hidden') === 'true' };
      content.scrollTo(0, 0);
      return result;
    })()`);
    assert.deepEqual(layout, { wide: [], fits: true, reachable: true, controls: 0, hidden: true }, `${language} 第 ${number} 張`);
  }
  const bottom = () => evaluate('new Promise(resolve => { scroller.scrollTo(0, scroller.scrollHeight); requestAnimationFrame(() => requestAnimationFrame(resolve)); })');
  async function tap(selector, pointer = 'touch') {
    const center = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)}), r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      return { x, y, reachable: el.contains(document.elementFromPoint(x, y)) };
    })()`);
    assert.ok(center.reachable, selector + ' must receive the tap');
    if (pointer === 'mouse') {
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', {
        type, x:center.x, y:center.y, button:'left', clickCount:1,
      });
    } else {
      await send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{x:center.x, y:center.y}] });
      await send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
    }
  }
  async function tapEntry() {
    await evaluate(`document.querySelector('${entry}').scrollIntoView({ block:'center' })`);
    await tap(entry);
  }
  await check('P250 在 375 px 用手指與滑鼠取消或前往課表儲存，Tab 可恢復焦點框', async () => {
    const original = await readState();
    await reload(createState('2026-12-01'));
    await viewport(375,667);
    const opener = '.settings-list [data-action=progression-defaults]';
    const savePlan = '[data-action=save-plan]';
    const tabKey = async () => {
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key:'Tab', code:'Tab', windowsVirtualKeyCode:9 });
    };
    const activate = async (selector, pointer) => {
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center'})`);
      await tap(selector, pointer);
    };
    try {
      for (const pointer of ['touch', 'mouse']) {
        await send('Emulation.setTouchEmulationEnabled', { enabled:pointer==='touch', maxTouchPoints:1 });
        await click('[data-tab=profile]');
        await waitFor(`document.querySelector('${opener}')`);
        await evaluate(`document.querySelector('${opener}').focus()`);
        await tabKey();
        assert.ok(await evaluate("document.activeElement.matches(':focus-visible') && getComputedStyle(document.activeElement).outlineWidth === '3px'"));
        await activate(opener, pointer);
        await waitFor("document.querySelector('#exercise-dialog').open");
        await activate('#progression-form .actions [data-action=close-dialog]', pointer);
        await waitFor(`!document.querySelector('#exercise-dialog').open && document.activeElement !== document.querySelector('${opener}')`);
        assert.equal(await evaluate(`getComputedStyle(document.querySelector('${opener}')).outlineStyle`), 'none');
        await activate(opener, pointer);
        await waitFor("document.querySelector('#exercise-dialog').open");
        await activate('#progression-form [type=submit]', pointer);
        await waitFor(`document.querySelector('${savePlan}')`);
        assert.notEqual(await evaluate('document.activeElement.dataset.action'), 'save-plan');
        await evaluate(`document.querySelector('${savePlan}').focus({preventScroll:true})`);
        assert.equal(await evaluate('getComputedStyle(document.activeElement).outlineStyle'), 'none');
        if (pointer === 'touch') await screenshot('p250-save-375.png');
      }
      await click('[data-tab=training]');
      await evaluate("document.querySelector('#start-form [name=date]').focus()");
      assert.equal(await evaluate("getComputedStyle(document.querySelector('.picker-pill .pill-face')).outlineStyle"), 'none');
      await tabKey();
      assert.ok(await evaluate("getComputedStyle(document.activeElement.closest('.picker-pill').querySelector('.pill-face')).outlineWidth === '3px'"));
    } finally {
      await send('Emulation.setTouchEmulationEnabled', { enabled:false });
      await viewport(390);
      await reload(original);
    }
  });
  // 有成長卡時，使用導覽排在「編輯這天課表」同一列。
  async function checkEntryInRow() {
    await bottom(); await bottom(); // 換語言時導覽列高度晚一格更新，第二次才是真的底。
    assert.ok(await evaluate("document.querySelector('.growth-card:last-child').getBoundingClientRect().bottom <= document.querySelector('.bottom-nav').getBoundingClientRect().top"), '捲到底看得到最後一張卡');
    const row = await evaluate(`(async () => {
      const entry = document.querySelector('.home-edit [data-action=open-home-guide]'), edit = document.querySelector('.home-edit [data-action=go-plan]');
      entry.scrollIntoView({ block:'center' }); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const hit = el => { const r=el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2)); };
      const a = entry.getBoundingClientRect(), b = edit.getBoundingClientRect(), hero = document.querySelector('.home-hero').getBoundingClientRect();
      return { height:a.height, inset:a.left-hero.left, apart:b.left-a.right, level:Math.abs(a.top+a.height/2-b.top-b.height/2), singleLine:entry.scrollWidth===entry.clientWidth, reachable:[entry,edit].every(hit), fits:scroller.scrollWidth===innerWidth };
    })()`);
    assert.ok(row.height === 40 && Math.abs(row.inset)<1 && row.apart>=0 && row.level<=1 && row.singleLine && row.reachable && row.fits, JSON.stringify(row));
  }
  async function checkEntryLayout() {
    if (await evaluate("!!document.querySelector('.home-growth')")) return checkEntryInRow();
    await bottom();
    const geometry = await evaluate(`(() => {
      const entry = document.querySelector('[data-action=open-home-guide]'), nav = document.querySelector('.bottom-nav');
      const last = [...document.querySelectorAll('#main .home-hero, #main .day-card')].at(-1);
      const card = last.getBoundingClientRect(), b = entry.getBoundingClientRect();
      const hit = el => { const r=el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2)); };
      const css = getComputedStyle(entry);
      return { height:b.height, above:b.top-card.bottom, below:nav.getBoundingClientRect().top-b.bottom,
        inset:b.left-document.querySelector('.home-hero').getBoundingClientRect().left,
        font:css.fontSize, background:css.backgroundColor, singleLine:entry.scrollWidth===entry.clientWidth && css.whiteSpace==='nowrap',
        reachable:[last,entry,...nav.querySelectorAll('button')].every(hit), fits:scroller.scrollWidth===innerWidth };
    })()`);
    assert.equal(geometry.height, 40);
    assert.equal(geometry.font, '16px');
    assert.equal(geometry.background, 'rgb(255, 255, 255)');
    assert.ok(geometry.above >= 0 && Math.abs(geometry.below-10)<1 && Math.abs(geometry.inset)<1 &&
      geometry.reachable && geometry.fits && geometry.singleLine, JSON.stringify(geometry));
    return geometry;
  }
  function unfinishedHome() {
    let data = createState('2026-12-01');
    for (let index = 0; index < 8; index++) data = record(data, index % 4 + 1, '2026-12-0' + (index + 1), 1, false);
    return data;
  }
  async function checkHomeLanguages() {
    await viewport(320,568);
    for (const [lang, label, resumeLabel, newLabel] of [
      ['en', 'App tour', 'Resume workout', 'Start a new workout (Day 1)'],
      ['ja', '使い方ガイド', 'トレーニングを再開', '新しいトレーニングを開始（トレーニング1）'],
    ]) {
      await evaluate(`import('./src/i18n.mjs').then(m=>m.setLanguage('${lang}'))`);
      assert.equal(await textOf(entry), label);
      assert.equal(await textOf(resume), resumeLabel);
      assert.equal(await textOf('.new-training summary'), newLabel);
      await checkEntryLayout();
    }
    await evaluate("import('./src/i18n.mjs').then(m=>m.setLanguage('zh-Hant'))");
  }
  await check('使用導覽：還沒有成長卡時固定在導覽列上方 10 px，有成長卡時和編輯課表同一列，都不擋其他按鈕', async () => {
    const original = await readState();
    for (const [hasSessions, data] of [[false,createState('2026-12-01')],[true,unfinishedHome()]]) {
      await reload(data);
      for (const [w,h] of [[320,568],[375,667],[390,844]]) {
        await viewport(w,h);
        assert.equal(await textOf(entry), '使用導覽');
        const layout = await checkEntryLayout();
        assert.equal(Boolean(layout), !hasSessions, '有成長卡才換位置');
        if (hasSessions) await screenshot('guide-entry-'+w+'.png');
      }
    }
    await checkHomeLanguages();
    await reload(original);
  });

  const installTitles = () => evaluate("Array.from(document.querySelectorAll('.guide-install > li > strong'), el => el.textContent)");
  await check('使用導覽八張圖卡三種語言在 320、390、橫放與電腦都看得到全部內容，第一張依手機教放到桌面', async () => {
    await send('Emulation.setTouchEmulationEnabled', { enabled:true, maxTouchPoints:2 });
    for (const [width, height] of [[320,568],[390,844],[844,390],[1365,950]]) {
      await viewport(width,height);
      for (const lang of ['en', 'ja', 'zh-Hant']) {
        await evaluate(`import('./src/i18n.mjs').then(m=>m.setLanguage('${lang}'))`);
        await click(entry); await stepIs(1); await guideSettled();
        assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.guide-footer button'), b => b.dataset.guide)"), ['next']);
        for (let number = 1; number <= 8; number++) {
          await stepIs(number); await expectGuidePage(number, lang);
          if (width === 390 && lang === 'zh-Hant') await screenshot('guide-card-'+number+'.png');
          if (number < 8) await tap('[data-guide=next]');
        }
        await tap('[data-guide=close]'); await guideClosed();
      }
    }
    await viewport(390); await tapEntry(); await stepIs(1); await guideSettled();
    assert.equal(await evaluate("document.querySelector('.guide-install a').href"), 'https://chieh94.github.io/training-notebook/');
    const iphone = ['用 Safari 打開，點「⋯」再點「分享」', '往下滑，點「加入主畫面」', '開啟「打開為網頁 App」，點「加入」', '以後都從桌面圖示打開'];
    const android = ['用 Chrome 打開，點網址列旁的「⋮」', '點「安裝並建立捷徑」', '點「安裝」', '以後都從桌面圖示打開'];
    assert.deepEqual(await installTitles(), iphone);
    await tap('[data-platform=android]');
    assert.deepEqual(await installTitles(), android);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-guide=platform]'), b => b.getAttribute('aria-pressed'))"), ['false', 'true']);
    await expectGuidePage(1);
    await tap('[data-guide=close]'); await guideClosed();
    // 手機判斷與桌面圖示只看開啟當下的環境。
    const pretend = (name, value) => evaluate(`Object.defineProperty(navigator, '${name}', { configurable:true, value:${JSON.stringify(value)} })`);
    const restore = name => evaluate(`delete navigator.${name}`);
    await pretend('userAgent', 'Mozilla/5.0 (Linux; Android 16) Chrome/150');
    await tapEntry(); await stepIs(1); await guideSettled();
    assert.deepEqual(await installTitles(), android);
    await tap('[data-guide=close]'); await guideClosed(); await restore('userAgent');
    await pretend('standalone', true);
    await tapEntry(); await stepIs(1, 7); await guideSettled();
    await expectGuidePage(2);
    for (let number = 2; number <= 7; number++) { await tap('[data-guide=next]'); await stepIs(number, 7); }
    assert.equal(await textOf('[data-guide=finish]'), '開始使用');
    await tap('[data-guide=close]'); await guideClosed(); await restore('standalone');
    await send('Emulation.setTouchEmulationEnabled', { enabled:false });
  });

  await check('使用導覽可左右滑與按方向鍵換張，不影響訓練與倒數，離開或看完後從第一張重看', async () => {
    const original = await readState(), fixture = unfinishedHome();
    await reload(fixture);
    const workout = await readState(), rest = () => evaluate("sessionStorage.getItem('fitness.active-rest')");
    const originalRest = await rest();
    const swipe = async (from, to) => {
      await send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{x:from[0], y:from[1]}] });
      await send('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[{x:to[0], y:to[1]}] });
      await send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
    };
    await send('Emulation.setTouchEmulationEnabled', { enabled:true, maxTouchPoints:2 });
    for (const [w,h] of [[320,568],[390,844]]) {
      await viewport(w,h); await tapEntry(); await stepIs(1); await guideSettled();
      assert.ok(await evaluate("(r => r.top <= 1 && Math.abs(r.bottom-innerHeight) < 1 && r.width === innerWidth)(document.querySelector('#home-guide').getBoundingClientRect())"));
      await swipe([w-40,300],[60,310]); await stepIs(2);
      await swipe([w-40,300],[w-60,120]); await stepIs(2);
      await swipe([60,300],[w-40,310]); await stepIs(1);
      await swipe([60,300],[w-40,310]); await stepIs(1);
      await tap('[data-guide=next]'); await stepIs(2);
      await tap('[data-guide=previous]'); await stepIs(1);
      await tap('[data-guide=close]');
      await waitFor("!document.querySelector('#home-guide').open && document.activeElement.matches('[data-action=open-home-guide]')");
      await waitFor("document.querySelector('#home-guide').childElementCount === 0");
    }
    await tapEntry(); await stepIs(1); await guideSettled();
    for (let n = 2; n <= 8; n++) { await tap('[data-guide=next]'); await stepIs(n); }
    await tap('[data-guide=finish]'); await guideClosed();
    await send('Page.reload'); await waitFor("document.querySelector('[data-action=open-home-guide]')");
    assert.equal(await textOf(entry), '使用導覽');
    assert.equal(await evaluate(`document.querySelector('${entry}').dataset.completed`), 'true');
    await checkHomeLanguages();
    for (const [w,h] of [[320,568],[390,844]]) { await viewport(w,h); await checkEntryLayout(); }
    assert.deepEqual(await readState(), workout);
    assert.equal(await rest(), originalRest);
    await send('Emulation.setTouchEmulationEnabled', { enabled:false });
    await viewport(1365,950); await click(entry); await stepIs(1); await guideSettled();
    assert.ok(await evaluate("Math.abs(document.querySelector('#home-guide').getBoundingClientRect().left-document.querySelector('.home-guide-entry').getBoundingClientRect().left)<1"));
    for (const [key,code] of [['ArrowRight',39],['ArrowLeft',37],['Escape',27]]) {
      await send('Input.dispatchKeyEvent', {type:'keyDown',key,windowsVirtualKeyCode:code});
      await send('Input.dispatchKeyEvent', {type:'keyUp',key,windowsVirtualKeyCode:code});
      if (key==='ArrowRight') await stepIs(2);
      if (key==='ArrowLeft') await stepIs(1);
    }
    await waitFor("!document.querySelector('#home-guide').open && document.activeElement.matches('[data-action=open-home-guide]')");
    await viewport(390); await reload(original);
  });

  await check('四個頁籤的頁首、內容與導覽列切換時對齊，窄螢幕保留內容邊距', async () => {
    const original = await readState();
    await reload(createState('2026-12-01'));
    const pages = [
      ['training', ['.home-hero', '.home-edit']],
      ['plan', ['.plan-page', '.plan-item']],
      ['history', ['.history-chart-tools', '.history-charts', '#history-list']],
      ['achievements', ['.achievements', '.achievement-list']],
      ['profile', ['.settings-list', '.settings-group']],
    ];
    for (const [width, height] of [[1920, 960], [1365, 960], [1024, 960], [864, 960], [750, 844], [681, 844], [390, 844], [320, 568]]) {
      await viewport(width, height);
      await click('[data-tab=plan]');
      const available = await evaluate('document.body.clientWidth');
      const navInset = Math.max(0, (available - 430) / 2);
      const contentInset = Math.max(width <= 680 ? 16 : 28, navInset);
      const tabs = await edges('.bottom-nav button');
      for (const [tab, selectors] of pages) {
        await click(`[data-tab=${tab}]`);
        await waitFor(`document.querySelector(${JSON.stringify(selectors[0])})`);
        const label = `${width}px ${tab}`;
        for (const selector of ['.app-header', ...selectors]) {
          await expectEdges(selector, [contentInset, available - contentInset], label);
        }
        const guide = await edges(entry);
        if (tab === 'training') assert.equal(guide[0][0], contentInset, label);
        else assert.equal(guide.length, 0, label);
        await expectEdges('.bottom-nav', [navInset, available - navInset], label);
        assert.deepEqual(await edges('.bottom-nav button'), tabs, label);
        if (tab === 'history' || tab === 'profile') await screenshot(`${tab}-aligned-${width}.png`);
        if (tab === 'training' && width === 1920) await screenshot('desktop-training-aligned.png');
      }
    }
    await viewport(390);
    await reload(original);
  });

  await check('組休中開歷史與課表、設定器材與動作詳情，桌面卡片、儲存列和浮窗仍對齊', async () => {
    const original = await readState();
    await viewport(1365, 960);
    await reload(createState('2026-12-01'));
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await click('[data-action=confirm-row]');
    await waitFor("document.querySelector('.session-row.done') && document.querySelector('#rest-bar:not([hidden])')");
    const [reference] = await edges('.session-card');
    const checkPage = async (label, selectors) => {
      for (const selector of ['.app-header', '#rest-bar:not([hidden])', '.bottom-nav', ...selectors]) {
        await expectEdges(selector, reference, label);
      }
    };
    await click('[data-tab=history]');
    await checkPage('歷史', ['#history-list']);
    await click('[data-tab=plan]');
    await waitFor("document.querySelector('.plan-report')");
    await checkPage('課表', ['.plan-top', '.plan-report', '.plan-edit-actions', '#plan-overview']);
    await click('[data-tab=profile]');
    await waitFor("document.querySelector('.settings-list')");
    await click('[data-action=open-setting][data-section=equipment]');
    await waitFor("document.querySelector('.setting-save')");
    await checkPage('器材', ['#profile-form', '#profile-form > .card', '.setting-save button']);
    await click('#settings-back');
    await waitFor("document.querySelector('.settings-list')");
    await click('[data-action=open-setting][data-section=exercises]');
    await fill('#exercise-search', '低背槓深蹲');
    await click('[data-action=exercise-detail]');
    await checkPage('動作詳情', ['.exercise-detail', '.exercise-records']);
    await click('[data-action=skip-rest]');
    await viewport(390);
    await reload(original);
  });

  await check('訓練中的儲存提示、卡片、組休與導覽列桌面對齊，切到課表仍對齊，手機保留各自邊距', async () => {
    const original = await readState();
    const fixture = createState('2026-12-01');
    const assertEdges = async (selector, width, mobileInset) => {
      const halfWidth = width <= 680 ? width / 2 - mobileInset : 430 / 2;
      const center = await evaluate('document.body.clientWidth / 2');
      await expectEdges(selector, [center - halfWidth, center + halfWidth], `${width}px`);
    };
    for (const [width, height] of [[1920, 960], [1365, 960], [1024, 960], [864, 960], [390, 844], [320, 568]]) {
      await viewport(width, height);
      await reload(fixture);
      await evaluate("document.querySelector('#start-form').requestSubmit()");
      await click('[data-action=confirm-row]');
      await waitFor("document.querySelector('.session-row.done') && document.querySelector('#rest-bar:not([hidden])')");

      await click('[data-tab=plan]');
      await assertEdges('.plan-item', width, 16);
      await assertEdges('#rest-bar:not([hidden])', width, 8);
      await assertEdges('.bottom-nav', width, 0);
      const planTabs = await edges('.bottom-nav button');
      await screenshot(`plan-rest-${width}.png`);

      await click('[data-action=save-plan]');
      await waitFor("document.querySelector('#notice:not([hidden])')?.textContent === '已儲存'");
      await click('[data-tab=training]');
      await assertEdges('#notice:not([hidden])', width, 12);
      assert.equal(await textOf('#notice'), '已儲存');
      await assertEdges('.session-card', width, 12);
      await assertEdges('.session-heading', width, 12);
      await assertEdges('#rest-bar:not([hidden])', width, 8);
      await assertEdges('.bottom-nav', width, 0);
      assert.deepEqual(await edges('.bottom-nav button'), planTabs, `${width}px 五個頁籤切頁位置`);
      await screenshot(`recording-rest-${width}.png`);
      await click('[data-action=skip-rest]');
    }
    await viewport(390);
    await reload(original);
  });

  await check('組休倒數中看英日文使用導覽，按鈕不被擋，訓練實績與倒數不變', async () => {
    const original = await readState();
    await reload(createState('2026-12-01'));
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await waitFor("document.querySelector('[data-action=confirm-row]')");
    assert.equal(await evaluate("document.querySelector('[data-action=open-home-guide]')"), null);
    await click('[data-action=confirm-row]');
    await waitFor("!document.querySelector('#rest-bar').hidden && document.querySelector('#save-status').dataset.saved === 'true'");
    await click('[data-action=leave-session]');
    const workout = await readState();
    const realRest = await evaluate("sessionStorage.getItem('fitness.active-rest')");
    assert.ok(JSON.parse(realRest).endsAt > Date.now());
    await viewport(320,568);
    const setLanguage = code => evaluate(`import('./src/i18n.mjs').then(m=>m.setLanguage(${JSON.stringify(code)}))`);
    for (const [language, finish] of [['en','Get started'], ['ja','使ってみる']]) {
      await setLanguage(language); await bottom();
      assert.ok(await evaluate("document.querySelector('#rest-bar').getBoundingClientRect().bottom <= document.querySelector('[data-action=open-home-guide]').getBoundingClientRect().top"));
      await click(entry); await stepIs(1);
      for (let number = 1; number <= 8; number++) {
        await stepIs(number); await expectGuidePage(number, language);
        if (number < 8) await click('[data-guide=next]');
      }
      assert.equal(await textOf('[data-guide=finish]'), finish);
      // 開著時換語言，留在同一張。
      await setLanguage('zh-Hant'); await stepIs(8); await expectGuidePage(8);
      await click('[data-guide=close]'); await guideClosed();
    }
    assert.deepEqual(await readState(), workout);
    assert.equal(await evaluate("sessionStorage.getItem('fitness.active-rest')"), realRest);
    await setLanguage('zh-Hant'); await click('[data-action=skip-rest]');
    await viewport(390); await reload(original);
  });
}
