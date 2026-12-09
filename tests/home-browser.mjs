import assert from 'node:assert/strict';
import { createState, nextDay, sessionSummary, startSession, saveSession, updateRow } from '../src/core.mjs';
import { dayName, dictionaries, sourceText } from '../src/i18n.mjs';

export async function checkRedesignedHome({ check, evaluate, send, waitFor, click, fill, readState, screenshot }) {
  const other = '[data-action=start-day]';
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
    const order = () => evaluate(`Array.from(document.querySelectorAll('${other}'), el => Number(el.dataset.day))`);
    assert.deepEqual(await order(), [4,1,2]);
    const lastDay = await evaluate("new Date().getFullYear() === 2026 ? '11/30' : '2026/11/30'");
    assert.ok((await evaluate("document.querySelector('[data-action=start-day][data-day=\"2\"]').innerText")).includes('上次 ' + lastDay));
    assert.match(await evaluate("document.querySelector('[data-action=start-day][data-day=\"4\"]').innerText"), /還沒做過/);
    assert.equal(await evaluate("document.querySelector('.unfinished-sessions')"), null);
    for (const width of [320,390]) {
      await viewport(width);
      const layout = await evaluate(`(() => {
        const form=document.querySelector('#start-form'), card=form.closest('.card').getBoundingClientRect();
        const items=Array.from(form.querySelectorAll('select,input[type=date],[data-action=go-plan]'), el=>el.getBoundingClientRect());
        return {fit:document.documentElement.scrollWidth <= innerWidth && items.every(r=>r.left>=card.left && r.right<=card.right+1), top:items.map(r=>r.top+r.height/2)};
      })()`);
      assert.ok(layout.fit, String(width));
      if (width===390) assert.ok(Math.max(...layout.top)-Math.min(...layout.top)<8, '三顆膠囊在同一列');
    }
    await screenshot('v73-home.png');
    await viewport(1365,950); await screenshot('v73-desktop.png'); await viewport(390);
    await fill('#start-form [name=day]', '1');
    assert.deepEqual(await order(), [2,3,4]);
    await fill('#start-form [name=date]', '2026-11-30');
    await click('[data-action=start-day][data-day="4"]');
    await waitFor("document.querySelector('[data-action=leave-session]')");
    assert.equal(await evaluate("document.querySelector('.session-progress h1').textContent"), '訓練四');
    await click('[data-action=leave-session]');
    assert.deepEqual((await readState()).sessions, state.sessions);
    assert.deepEqual((await readState()).progress, state.progress);
    await fill('#start-form [name=date]', '2026-11-30');
    await click('[data-action=start-day][data-day="4"]');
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
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.home-hero + .unfinished-sessions .resume-card'), b=>b.dataset.id)"), [sameDay.id, backdated.id]);
    assert.ok(await evaluate("!!document.querySelector('.unfinished-sessions + .other-days')"));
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
  const stepIs = number => waitFor(`document.querySelector('#home-guide[open] .guide-header > span')?.textContent === '${number}／6'`);
  const guidePages = [
    ['編輯課表', '設定訓練重量、反覆與組數，按「{save}」。'],
    ['自動記錄與組休倒數', '練完一組，填寫 RPE 並按方框', '系統會記錄數據並開始組休倒數。'],
    ['根據紀錄給予課表調整建議', '訓練後，編輯課表時會提示升降重或反覆增減。'],
    ['複製週報', '一鍵複製週訓練紀錄，方便數據分析與討論。'],
    ['超級組、三連組與循環訓練設定'],
    ['如何加到 iPhone 主畫面？'],
  ];
  async function expectGuidePage(number, language = 'zh-Hant') {
    const [title, ...lines] = guidePages[number - 1], strings = dictionaries[language];
    assert.equal(await textOf('#home-guide-title'), strings[title]);
    const body = lines.map(line => sourceText(strings[line], { save: strings['儲存課表'] })).join('\n');
    assert.equal(await evaluate("document.querySelector('.guide-body')?.innerText ?? null"), lines.length ? body : null);
  }
  const bottom = () => evaluate('new Promise(resolve => { window.scrollTo(0, document.scrollingElement.scrollHeight); requestAnimationFrame(() => requestAnimationFrame(resolve)); })');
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
      await evaluate("document.querySelector('#start-form [name=day]').focus()");
      assert.equal(await evaluate("getComputedStyle(document.querySelector('.picker-pill .pill-face')).outlineStyle"), 'none');
      await tabKey();
      assert.ok(await evaluate("getComputedStyle(document.activeElement.closest('.picker-pill').querySelector('.pill-face')).outlineWidth === '3px'"));
    } finally {
      await send('Emulation.setTouchEmulationEnabled', { enabled:false });
      await viewport(390);
      await reload(original);
    }
  });
  async function checkEntryLayout() {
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
        reachable:[last,entry,...nav.querySelectorAll('button')].every(hit), fits:document.documentElement.scrollWidth===innerWidth };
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
    for (const day of [1,2,3,4]) data = record(data, day, '2026-12-0'+day, 1, false);
    return data;
  }
  async function checkHomeLanguages(completed) {
    await viewport(320,568);
    for (const [lang, label, resumeLabel, newLabel] of [
      ['en', completed ? '? User guide' : '? Quick guide', 'Resume workout', 'Start a new workout (Day 1)'],
      ['ja', completed ? '？ 使い方ガイド' : '？ 使い方を見る', 'トレーニングを再開', '新しいトレーニングを開始（トレーニング1）'],
    ]) {
      await evaluate(`import('./src/i18n.mjs').then(m=>m.setLanguage('${lang}'))`);
      assert.equal(await textOf(entry), label);
      assert.equal(await textOf(resume), resumeLabel);
      assert.equal(await textOf('.new-training summary'), newLabel);
      await checkEntryLayout();
    }
    await evaluate("import('./src/i18n.mjs').then(m=>m.setLanguage('zh-Hant'))");
  }
  await check('P251 圖解膠囊固定在導覽列上方 10 px，捲到底仍能看見末張卡並點到各按鈕', async () => {
    const original = await readState();
    for (const [hasSessions, data] of [[false,createState('2026-12-01')],[true,unfinishedHome()]]) {
      await reload(data);
      for (const [w,h] of [[320,568],[375,667],[390,844]]) {
        await viewport(w,h);
        assert.equal(await textOf(entry), '？ 看圖解');
        const layout = await checkEntryLayout();
        if (hasSessions) {
          const fromBottom = await evaluate("document.querySelector('.home-guide-entry').getBoundingClientRect().top");
          const distance = await evaluate("new Promise(resolve=>{const y=scrollY; window.scrollBy(0,-48); requestAnimationFrame(()=>resolve(y-scrollY));})");
          assert.ok(distance >= 47);
          assert.equal(await evaluate("document.querySelector('.home-guide-entry').getBoundingClientRect().top"), fromBottom);
          await bottom();
          console.log(`首頁圖解 ${w}×${h}：高 ${layout.height}，上 ${layout.above}，下 ${layout.below} CSS px`);
          await screenshot('guide-entry-'+w+'.png');
        }
      }
    }
    await checkHomeLanguages(false);
    await reload(original);
  });

  await check('首頁六頁圖解依序顯示定案文字，iPhone 安裝步驟保留網址、圖示與完成提示', async () => {
    await send('Emulation.setTouchEmulationEnabled', { enabled:true, maxTouchPoints:2 });
    for (const [width, height] of [[320,568],[390,844]]) {
      await viewport(width,height); await bottom(); await tap(entry); await stepIs(1);
      await evaluate("Promise.all(document.querySelector('#home-guide').getAnimations().map(a=>a.finished))");
      assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.guide-footer button'), b => b.textContent)"), ['下一步']);
      await expectGuidePage(1);
      assert.equal(await textOf('.guide-note'), '健身房的槓片不同？到 設定 › 槓鈴・槓片・啞鈴・壺鈴');
      const bodyLine = await evaluate("parseFloat(getComputedStyle(document.querySelector('.guide-body')).lineHeight)");
      for (const number of [2, 3, 4, 5, 6]) {
        await tap('[data-guide=next]'); await stepIs(number);
        await expectGuidePage(number);
        if (number === 2) assert.equal(await textOf('.guide-note'), 'RPE 可留白；要加重建議就每組都填。');
        if (number === 5) assert.equal(await textOf('.guide-combo li > strong'), '點動作卡右上角的「⋯」');
        if (number >= 5) {
          const gap = await evaluate(`(() => {
            const title = document.querySelector('#home-guide-title'), first = document.querySelector('.guide-content ol > li');
            return first.getBoundingClientRect().top - title.getBoundingClientRect().bottom - parseFloat(getComputedStyle(title).marginBottom);
          })()`);
          assert.ok(Math.abs(gap - bodyLine) <= 1, `第 ${number} 頁標題下方留一行，實測 ${gap} px`);
        }
      }
      assert.equal(await evaluate("document.querySelector('.guide-ios-toolbar a').href"), 'https://chieh94.github.io/training-notebook/');
      assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.guide-install-steps li > strong'), el=>el.textContent)"), [
        '用 Safari 開啟網址，點「分享」', '往下滑動分享選單，點「加入主畫面」', '有網頁 App 選項就開啟，再點「加入」',
      ]);
      assert.equal(await evaluate("document.querySelector('.guide-install-steps small')"), null);
      assert.equal(await textOf('.guide-install-result'), '回到主畫面，點「健身紀錄」圖示就能開啟。');
      assert.ok(await evaluate(`(async () => {
        const icon = document.querySelector('.guide-install-result img'), content = document.querySelector('.guide-content');
        await icon.decode();
        return icon.src === document.querySelector('link[rel=apple-touch-icon]').href && content.scrollWidth === content.clientWidth;
      })()`));
      await screenshot('guide-iphone-'+width+'.png');
      assert.ok(await evaluate(`(() => {
        const result = document.querySelector('.guide-install-result'), content = document.querySelector('.guide-content');
        result.scrollIntoView({block:'nearest'});
        const r = result.getBoundingClientRect(), c = content.getBoundingClientRect();
        return r.top >= c.top - 1 && r.bottom <= c.bottom + 1;
      })()`));
      assert.equal(await textOf('[data-guide=previous]'), '上一步');
      assert.equal(await textOf('[data-guide=finish]'), '完成');
      await tap('[data-guide=previous]'); await stepIs(5);
      await tap('[data-guide=close]'); await waitFor("!document.querySelector('#home-guide').open");
      assert.equal(await textOf(entry), '？ 看圖解');
    }
    await send('Emulation.setTouchEmulationEnabled', { enabled:false });
  });

  await check('手機試勾儲存並倒數，同組不重啟，離開與完成後從第一張重看', async () => {
    const original = await readState(), fixture = unfinishedHome();
    await reload(fixture);
    const workout = await readState(), rest = () => evaluate("sessionStorage.getItem('fitness.active-rest')");
    const originalRest = await rest();
    await send('Emulation.setTouchEmulationEnabled', { enabled:true, maxTouchPoints:2 });
    for (const [w,h] of [[320,568],[390,844]]) {
      await viewport(w,h); await bottom(); await tap(entry); await stepIs(1);
      await evaluate("Promise.all(document.querySelector('#home-guide').getAnimations().map(a=>a.finished))");
      assert.equal(await evaluate("document.querySelector('[data-guide=previous]') === null"), true);
      assert.equal(await evaluate("Math.abs(document.querySelector('#home-guide').getBoundingClientRect().bottom-innerHeight)<1"), true);
      await tap('[data-guide=next]'); await stepIs(2);
      assert.equal(await textOf('[data-guide-count]'), '0／5 組');
      assert.equal(await evaluate("document.querySelector('.guide-rest').hidden"), true);
      await tap('[data-guide=check]');
      await waitFor("document.querySelector('[data-guide=check]').getAttribute('aria-checked') === 'true'");
      assert.equal(await textOf('[data-guide-count]'), '1／5 組');
      assert.equal(await textOf('.guide-feedback'), '第 1 組已儲存');
      assert.equal(await textOf('.guide-rest [role=timer]'), '3:00');
      await waitFor("document.querySelector('.guide-rest [role=timer]').textContent==='2:59'");
      const visible = await evaluate(`['.guide-feedback','.guide-rest'].every(s => {
        const el=document.querySelector(s), r=el.getBoundingClientRect();
        return r.top>=0 && r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      })`);
      assert.ok(visible, 'saved feedback and timer simultaneously visible');
      await screenshot('guide-saved-rest-'+w+'.png');
      await tap('[data-guide=check]');
      assert.equal(await textOf('[data-guide-count]'), '1／5 組');
      assert.match(await textOf('.guide-rest [role=timer]'), /^2:/);
      await tap('[data-guide=next]'); await stepIs(3);
      assert.match(await textOf('.guide-example'), /40 kg.*42\.5 kg/s);
      assert.equal(await evaluate("document.querySelector('.guide-example button')"), null);
      await tap('[data-guide=previous]'); await stepIs(2);
      assert.equal(await textOf('[data-guide-count]'), '1／5 組');
      assert.match(await textOf('.guide-rest [role=timer]'), /^2:/);
      await tap('[data-guide=close]');
      await waitFor("!document.querySelector('#home-guide').open && document.activeElement.matches('[data-action=open-home-guide]')");
      assert.equal(await textOf(entry), '？ 看圖解');
    }
    await tap(entry); await stepIs(1);
    await evaluate("Promise.all(document.querySelector('#home-guide').getAnimations().map(a=>a.finished))");
    for (const n of [2,3,4]) { await tap('[data-guide=next]'); await stepIs(n); }
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.guide-example .guide-sample-action'),s=>s.textContent)"), ['複製週報']);
    await tap('[data-guide=next]'); await stepIs(5);
    assert.equal(await textOf('[data-guide=previous]'), '上一步');
    assert.equal(await evaluate("document.querySelectorAll('.guide-combo li').length"), 3);
    assert.equal(await evaluate("document.querySelector('.guide-combo button, .guide-combo a, .guide-combo input')"), null);
    assert.match(await textOf('.guide-combo li:last-child'), /在第二張卡再連一次.*三連組.*A1.*A2.*A3/s);
    await screenshot('guide-combo.png');
    await tap('[data-guide=previous]'); await stepIs(4);
    await tap('[data-guide=next]'); await stepIs(5);
    await tap('[data-guide=next]'); await stepIs(6);
    await tap('[data-guide=finish]'); await waitFor("!document.querySelector('#home-guide').open");
    assert.equal(await textOf(entry), '？ 使用指引');
    await send('Page.reload'); await waitFor("document.querySelector('[data-action=open-home-guide]')");
    assert.equal(await textOf(entry), '？ 使用指引');
    await checkHomeLanguages(true);
    for (const [w,h] of [[320,568],[390,844]]) { await viewport(w,h); await checkEntryLayout(); }
    await screenshot('guide-completed.png');
    assert.deepEqual(await readState(), workout);
    assert.equal(await rest(), originalRest);
    await send('Emulation.setTouchEmulationEnabled', { enabled:false });
    await viewport(1365,950); await click(entry); await stepIs(1);
    await evaluate("Promise.all(document.querySelector('#home-guide').getAnimations().map(a=>a.finished))");
    assert.ok(await evaluate("Math.abs(document.querySelector('#home-guide').getBoundingClientRect().left-document.querySelector('.home-guide-entry').getBoundingClientRect().left)<1"));
    for (const [key,code] of [['ArrowRight',39],['ArrowLeft',37],['Escape',27]]) {
      await send('Input.dispatchKeyEvent', {type:'keyDown',key,windowsVirtualKeyCode:code});
      await send('Input.dispatchKeyEvent', {type:'keyUp',key,windowsVirtualKeyCode:code});
      if (key==='ArrowRight') { await stepIs(2); assert.equal(await textOf('[data-guide-count]'), '0／5 組'); }
      if (key==='ArrowLeft') await stepIs(1);
    }
    await waitFor("!document.querySelector('#home-guide').open && document.activeElement.matches('[data-action=open-home-guide]')");
    await viewport(390); await reload(original);
  });

  await check('四個頁籤的頁首、內容與導覽列切換時對齊，窄螢幕保留內容邊距', async () => {
    const original = await readState();
    await reload(createState('2026-12-01'));
    const pages = [
      ['training', ['.home-hero', '.day-card']],
      ['plan', ['.plan-page', '.plan-item']],
      ['history', ['.week-card', '.history-charts', '#history-list']],
      ['profile', ['.settings-list', '.settings-group']],
    ];
    for (const [width, height] of [[1920, 960], [1365, 960], [1024, 960], [864, 960], [750, 844], [681, 844], [390, 844], [320, 568]]) {
      await viewport(width, height);
      await click('[data-tab=plan]');
      const available = await evaluate('document.body.clientWidth');
      const navInset = Math.max(0, (available - 790) / 2);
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

  await check('組休中開歷史週報、設定器材與動作詳情，桌面卡片、儲存列和浮窗仍對齊', async () => {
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
    await click('[data-action=open-history-ai]');
    await waitFor("document.querySelector('#report-profile')");
    await checkPage('週報', ['.week-card', '#report-profile', '.ai-exports']);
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
      const halfWidth = width <= 680 ? width / 2 - mobileInset : 790 / 2;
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
      assert.deepEqual(await edges('.bottom-nav button'), planTabs, `${width}px 四個頁籤切頁位置`);
      await screenshot(`recording-rest-${width}.png`);
      await click('[data-action=skip-rest]');
    }
    await viewport(390);
    await reload(original);
  });

  await check('英日文六張圖解可翻頁，試勾保留進行中的訓練實績與正式組休', async () => {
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
    for (const [language, blank, saved, copy, webApp, finish] of [
      ['en','Unset','Set 1 saved','Copy weekly report','Open as Web App','Finish'],
      ['ja','未入力','1セット目を保存しました','週報をコピー','ウェブアプリとして開く','完了'],
    ]) {
      await setLanguage(language); await bottom();
      assert.ok(await evaluate("document.querySelector('#rest-bar').getBoundingClientRect().bottom <= document.querySelector('[data-action=open-home-guide]').getBoundingClientRect().top"));
      await click(entry); await stepIs(1);
      await expectGuidePage(1, language);
      assert.equal(await evaluate("document.querySelector('.guide-field[role=img]').getAttribute('aria-label')"), blank);
      await click('[data-guide=next]'); await stepIs(2);
      await expectGuidePage(2, language);
      await click('[data-guide=check]');
      assert.equal(await textOf('.guide-feedback'), saved);
      await click('[data-guide=next]'); await stepIs(3);
      await expectGuidePage(3, language);
      await click('[data-guide=next]'); await stepIs(4);
      await expectGuidePage(4, language);
      assert.equal(await textOf('.guide-copy'), copy);
      await click('[data-guide=next]'); await stepIs(5);
      await expectGuidePage(5, language);
      assert.equal(await textOf('.guide-combo li > strong'), dictionaries[language]['點動作卡右上角的「⋯」']);
      await click('[data-guide=next]'); await stepIs(6);
      await expectGuidePage(6, language);
      assert.equal(await textOf('.guide-ios-row + .guide-ios-row span'), webApp);
      assert.equal(await textOf('[data-guide=finish]'), finish);
      assert.ok(await evaluate("document.querySelector('.guide-content').scrollWidth === document.querySelector('.guide-content').clientWidth"));
      await click('[data-guide=close]');
    }
    assert.deepEqual(await readState(), workout);
    assert.equal(await evaluate("sessionStorage.getItem('fitness.active-rest')"), realRest);
    await setLanguage('zh-Hant'); await click('[data-action=skip-rest]');
    await viewport(390); await reload(original);
  });
}
