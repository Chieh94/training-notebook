import assert from 'node:assert/strict';
import { createState, startSession, saveSession, updateRow } from '../src/core.mjs';

export async function checkRedesignedHome({ check, evaluate, send, waitFor, click, fill, readState, screenshot }) {
  const other = '[data-action=start-day]';
  const resume = '.unfinished-sessions [data-action=open-session]';
  const reload = async state => {
    await evaluate(`(async()=>{const store=await (await import('./src/storage.mjs')).openStore(); await store.save(${JSON.stringify(state)}); store.close()})()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
  };
  const viewport = (width, height = 844) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor:1, mobile:width < 700 });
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
    const unfinished = await evaluate(`Array.from(document.querySelectorAll('${resume}'), el=>({id:el.dataset.id,text:el.innerText}))`);
    assert.deepEqual(unfinished.map(row=>row.id), state.sessions.slice(-2).reverse().map(row=>row.id));
    assert.match(unfinished[0].text, /已記\s*8\s*／\s*12\s*組/);
    await screenshot('v73-home-unfinished.png');
    await click(resume);
    assert.match(await evaluate("document.querySelector('#session-totals').innerText"), /完成\s*8\s*／\s*12/);
    await click('[data-action=leave-session]');
    assert.deepEqual((await readState()).progress, state.progress);
    await reload(original);
  });
}
