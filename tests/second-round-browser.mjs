// 第二輪功能驗收：最近紀錄、還原以前的課表、組間時間。
import assert from 'node:assert/strict';
import { trainedState } from './data-safety-browser.mjs';

export async function checkSecondRound({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot }) {
  const reload = async () => { await send('Page.reload'); await waitFor("document.querySelector('.bottom-nav button.active')"); };
  const load = async state => {
    await evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();await s.save(${JSON.stringify(state)});s.close()})()`);
    await reload();
  };
  const tab = name => click(`[data-tab=${name}]`);
  const idle = () => evaluate("import('./src/app.mjs').then(app => app.whenIdle())");
  const text = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).innerText`);
  const width = value => send('Emulation.setDeviceMetricsOverride', { width: value, height: 844, deviceScaleFactor: 1, mobile: true });
  const dialogFits = () => evaluate("(() => { const box = document.querySelector('dialog[open]'); return box.scrollWidth <= box.clientWidth; })()");
  const plan = state => state.programs.find(entry => entry.id === state.currentProgramId).days;
  const today = await evaluate("import('./src/core.mjs').then(core => core.localDate())");
  const moved = days => evaluate(`import('./src/core.mjs').then(core => core.addDays('${today}', ${days}))`);
  const language = lang => evaluate(`import('./src/i18n.mjs').then(i18n => i18n.setLanguage('${lang}'))`);

  // 三場同一天的訓練，每組相隔 gap 秒。
  async function history(gaps) {
    const state = trainedState(0, 1), source = state.sessions[0];
    const dates = [];
    for (let index = 0; index < gaps.length; index++) dates.push(await moved(-7 * (gaps.length - index)));
    state.sessions = gaps.map((gap, index) => {
      const session = { ...structuredClone(source), id: `round-${index}`, date: dates[index], ended: true, notes: index ? '' : '睡不好' };
      let time = Date.parse(`${dates[index]}T10:00:00Z`);
      for (const row of session.rows) if (row.confirmed) { time += gap * 1000; row.actual.rpe = 8; row.confirmedAt = new Date(time).toISOString(); }
      return session;
    });
    state.progress = { lastDay: source.day, lastSessionId: `round-${gaps.length - 1}` };
    for (const program of state.programs) program.effectiveDate = dates[0];
    return state;
  }

  await check('最近紀錄：訓練中看這個動作前幾場的各組、RPE 與備註；三語與 320 寬不溢出', () => fresh(async () => {
    const state = await history([200, 230, 260]);
    await load(state);
    await evaluate(`(() => { const form = document.querySelector('#start-form'); form.elements.day.value = '${state.sessions[0].day}'; form.requestSubmit(); })()`);
    await waitFor("document.querySelector('.session-toolbar')");
    const item = await evaluate("document.querySelector('[data-item-id]').dataset.itemId");
    const open = async () => { await click(`[data-action=session-options][data-id="${item}"]`); await click('dialog[open] [data-page=recent]'); };
    await open();
    assert.equal(await evaluate("document.querySelectorAll('.recent-sessions section').length"), 3);
    assert.match(await text('.recent-sessions section:last-child'), /睡不好/);
    assert.match(await text('.recent-sessions li'), /RPE/);
    await screenshot('recent-sessions.png');
    await click('dialog[open] [data-page=main]');
    await click('dialog[open] [data-action=close-dialog]');
    try {
      await width(320);
      for (const lang of ['en', 'ja', 'zh-Hant']) { await language(lang); await open(); assert.equal(await dialogFits(), true, lang); await click('dialog[open] [data-action=close-dialog]'); }
    } finally { await width(390); }
  }));

  await check('還原以前的課表：列出差異，放進草稿可放棄，儲存後才生效，歷史不變', () => fresh(async () => {
    const state = trainedState(0, 1), original = structuredClone(plan(state));
    const next = await evaluate(`import('./src/core.mjs').then(core => { const state = ${JSON.stringify(state)}; const days = structuredClone(core.currentProgram(state).days);
      days[0].items.pop(); days[0].items[0].sets.pop(); return core.reviseProgram(state, days, '${today}'); })`);
    await load(next);
    const sets = items => items.map(item => [item.exerciseId, item.sets.map(set => [set.value, set.weight])]);
    const open = async () => { await tab('plan'); await click('.plan-tools summary'); await click('[data-action=plan-versions]'); await click('.version-list [data-action=show-plan-version]'); };
    await open();
    assert.equal(await evaluate("document.querySelectorAll('.reply-change').length"), 2);
    await screenshot('plan-version.png');
    await click('dialog[open] [data-action=plan-versions]');
    await waitFor("document.querySelector('.version-list')");
    await click('.version-list [data-action=show-plan-version]');
    await click('[data-action=restore-plan-version]');
    await waitFor("document.querySelector('.plan-save:not([hidden])')");
    assert.deepEqual(plan(await readState()), plan(next));
    await evaluate('window.confirm = () => true');
    await click('.plan-tools summary'); await click('[data-action=discard-plan]');
    await waitFor("document.querySelector('.plan-save').hidden");
    await open(); await click('[data-action=restore-plan-version]');
    await click('[data-action=save-plan]');
    await waitFor("document.querySelector('.plan-save').hidden");
    await idle();
    const saved = await readState();
    assert.deepEqual(sets(plan(saved)[0].items), sets(original[0].items));
    assert.deepEqual(saved.sessions, next.sessions);
  }));

  await check('組間時間：結束摘要、舊場次與長期回顧都列出；三語與 320 寬不溢出', () => fresh(async () => {
    const state = await history([200, 260]);
    await load(state);
    await tab('history');
    assert.equal(await evaluate("document.querySelector('#review-times').open"), false, '組間時間平常收起');
    await click('#review-times > summary');
    assert.match(await text('.review-card .time-table tbody tr'), /3:20\s+4:20$/);
    await click('#history-list summary');
    await click('#history-list [data-action=open-session]');
    await waitFor("document.querySelector('.session-details .time-table')");
    assert.match(await text('.session-details .time-table tbody tr'), /4:20\s+\d+ 分$/);
    await click('[data-action=end-session]');
    await waitFor("document.querySelector('#session-summary[open] .time-table')");
    await screenshot('set-times.png');
    await click('[data-action=close-summary]');
    try {
      await width(320);
      for (const lang of ['en', 'ja', 'zh-Hant']) {
        await language(lang); await tab('plan'); await tab('history');
        await evaluate("document.querySelector('#review-times').open = true");
        assert.equal(await evaluate("(() => { const table = document.querySelector('.review-card .time-table'); return table.scrollWidth <= table.parentElement.clientWidth && document.documentElement.scrollWidth <= innerWidth; })()"), true, lang);
      }
    } finally { await width(390); }
  }));
}
