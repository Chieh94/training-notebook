import assert from 'node:assert/strict';

import { fixtureState, WEEK } from './fixtures.mjs';
import { addExtraRows, currentProgram, saveSession, startSession, updateRow } from '../src/core.mjs';

async function writeState(evaluate, state) {
  await evaluate(`(async () => {
    const store = await (await import('./src/storage.mjs')).openStore();
    await store.save(${JSON.stringify(state)}); store.close();
  })()`);
}

export async function checkTrainingTable({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot }) {
  await check('四組訓練表、同日上次欄、複製未確認、失敗切換與動作選單', async () => {
    const state = fixtureState();
    const sets = currentProgram(state).days[0].items[0].sets;
    sets.forEach(set => { set.rpe = 8; });
    const previous = startSession(state, 1, WEEK);
    previous.rows = previous.rows.map((row, i) => i < 3
      ? updateRow(row, {weight:100, value:[5,5,4][i], rpe:[8,8.5,9][i]}, true) : row);
    previous.ended = true;
    await writeState(evaluate, saveSession(state, previous));
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await fill('#start-form [name=day]', 1);
    await fill('#start-form [name=date]', '2026-11-23');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    assert.equal(await evaluate("document.querySelectorAll('[data-row]').length"), 4);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-row] .col-previous'), e=>e.textContent.trim())"), ['100×5＠8','100×5＠8.5','100×4＠9','—']);
    const ids = await evaluate("Array.from(document.querySelectorAll('[data-row]'), r=>r.dataset.row)");
    const row = index => `[data-row="${ids[index]}"]`;
    assert.equal(await evaluate("document.querySelector('[data-actual=rpe]').placeholder"), '8');
    assert.equal(await evaluate("document.querySelector('[data-actual=rpe]').value"), '');
    assert.equal(await evaluate("document.querySelector('[data-actual=weight]').value"), '100');
    assert.equal(await evaluate("document.querySelector('[data-actual=value]').value"), '5');
    await click(row(1) + ' [data-action=use-previous]');
    await waitFor(`document.querySelector('${row(1)} [data-actual=rpe]').value==='8.5'`);
    assert.equal(await evaluate(`document.querySelector('${row(1)} [data-actual=weight]').value`), '100');
    assert.equal(await evaluate(`document.querySelector('${row(1)} [data-actual=value]').value`), '5');
    assert.equal((await readState()).sessions.length, 1);
    assert.match(await evaluate("document.querySelector('#session-totals').textContent"), /完成\s*0\s*／\s*4/);
    const fits = await evaluate("document.querySelectorAll('[data-row]')[3].getBoundingClientRect().bottom < document.querySelector('.bottom-nav').getBoundingClientRect().top && document.documentElement.scrollWidth <= innerWidth");
    assert.equal(fits, true);
    await screenshot('phase-three-training.png');
    await click(row(1) + ' [data-action=toggle-failed]');
    await waitFor(`document.querySelector('${row(1)}').textContent.includes('失敗')`);
    await click(row(1) + ' [data-action=confirm-row]'); await saved();
    assert.equal((await readState()).sessions.at(-1).rows[1].failed, true);
    await click('[data-action=session-options]');
    await waitFor("document.querySelector('#session-options-form')");
    assert.match(await evaluate("document.querySelector('#previous-exercise-detail').textContent"), /2026-11-23/);
    await fill('#session-options-form [name=note]', '踩穩再下');
    await fill('#session-options-form [name=restSeconds]', 90);
    await evaluate("document.querySelector('#session-options-form').requestSubmit()");
    await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.equal((await readState()).exercises[0].restSeconds, 90);
    assert.match(await evaluate("document.querySelector('.exercise-note').textContent"), /踩穩再下/);
    await click('[data-action=leave-session]');
  });

  await check('補改同日較早場次或本組，PR 標章即時重算', async () => {
    let state = fixtureState();
    for (const weight of [100, 105]) {
      const session = startSession(state, 1, WEEK);
      session.rows[0] = updateRow(session.rows[0], {weight, value:weight === 100 ? 5 : 3}, true);
      session.ended = true;
      state = saveSession(state, session);
    }
    await writeState(evaluate, state);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    const [first, second] = state.sessions;
    const open = async id => {
      await click('[data-tab=history]');
      await click('#history-list > summary');
      await click(`[data-action=open-session][data-id="${id}"]`);
      await waitFor("document.querySelector('[data-row]')");
    };
    const badgeCount = "document.querySelectorAll('[data-row] .pr-badge').length";
    const expectHistoryStar = async expected => {
      await click('[data-tab=history]');
      assert.equal(await evaluate("document.querySelectorAll('.history-chart .pr-star').length"), expected);
    };
    const expectSummaryAndReport = async expected => {
      await click('[data-action=end-session]');
      await waitFor("document.querySelector('#session-summary')?.open");
      assert.equal(await evaluate("document.querySelectorAll('#session-summary li').length"), expected);
      await click('[data-action=close-summary]');
      await click('[data-tab=week]'); await fill('#week-date', WEEK);
      const report = await evaluate("document.querySelector('#weekly-markdown').value");
      const pr = report.slice(report.indexOf('本週 PR')).split(/\n(?=#)/)[0];
      assert.match(pr, expected ? /105 kg/ : /無/);
    };
    await open(second.id);
    assert.equal(await evaluate(badgeCount), 1);
    assert.match(await evaluate("document.querySelector('[data-action=use-previous]').textContent"), /100×5/);
    await fill('[data-actual=weight]', 90); await saved();
    await waitFor(badgeCount + ' === 0');
    await fill('[data-actual=weight]', 105); await saved();
    await waitFor(badgeCount + ' === 1');
    await expectSummaryAndReport(1);
    await expectHistoryStar(1);
    await open(first.id);
    await fill('[data-actual=weight]', 110); await saved();
    await open(second.id);
    assert.equal(await evaluate(badgeCount), 0);
    await expectSummaryAndReport(0);
    await expectHistoryStar(0);
    await click('[data-tab=training]');
  });

  await check('訓練時長、部分完成與零組的結束摘要', async () => {
    let state = fixtureState();
    const first = startSession(state, 1, WEEK);
    first.rows[0] = updateRow(first.rows[0], {weight:95}, true);
    state = saveSession(state, first);
    let session = startSession(state, 1, WEEK);
    session = addExtraRows(session, state.exercises[0]);
    session.bodyweight = 78;
    for (const [index, time] of [[0,'10:00'],[1,'10:32'],[2,'11:00'],[4,'11:32']]) {
      session.rows[index] = updateRow(session.rows[index], {weight:100,value:index === 1 ? 3 : 5}, true, WEEK+'T'+time+':00+08:00');
    }
    state = saveSession(state, session);
    await writeState(evaluate, state);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await click(`[data-action=open-session][data-id="${session.id}"]`);
    const totals = "document.querySelector('#session-totals').textContent";
    assert.match(await evaluate(totals), /已記錄 1:32/);
    await click('[data-action=confirm-row]'); await saved();
    assert.match(await evaluate(totals), /已記錄 1:32/);
    const finish = async () => {
      await click('[data-action=end-session]');
      await waitFor("document.querySelector('#session-summary')?.open");
      return (await evaluate("document.querySelector('#session-summary').innerText")).replace(/\s+/g, '');
    };
    const summary = await finish();
    for (const expected of ['92分','完成3／4','未完成1','未達標1','加做1','78kg','深蹲']) {
      assert.ok(summary.includes(expected), expected + ' in ' + summary);
    }
    await fill('#session-summary [name=manualDuration]', 100); await saved();
    assert.equal((await readState()).sessions.at(-1).manualDuration, 100);
    assert.match(await evaluate("document.querySelector('#session-summary').innerText"), /100\s*分/);
    await click('[data-action=close-summary]');
    await waitFor("document.querySelector('#start-form')");
    const start = async () => {
      await fill('#start-form [name=day]', 1);
      await evaluate("document.querySelector('#start-form').requestSubmit()");
    };
    await start();
    await click('[data-action=end-session]');
    await waitFor("document.querySelector('#start-form')");
    assert.equal((await readState()).sessions.length, 2);
    assert.equal(await evaluate("Boolean(document.querySelector('#session-summary')?.open)"), false);
    await start();
    await click('[data-action=confirm-row]'); await saved();
    assert.match(await evaluate(totals), /已記錄 —/);
    await fill('[data-actual=value]', ''); await saved();
    const empty = await finish();
    assert.ok(empty.includes('完成0／4') && empty.includes('未完成4'), empty);
    await click('[data-action=close-summary]');
    await waitFor("document.querySelector('#start-form')");
    assert.equal(await evaluate("document.querySelector('#start-form [name=day]').value"), '2');
    assert.equal((await readState()).sessions.length, 3);
    await click('[data-tab=week]'); await fill('#week-date', WEEK);
    assert.match(await evaluate("document.querySelector('#weekly-markdown').value"), /時長\s*100\s*分/);
    await click('[data-tab=training]');
  });

  await check('歷史第一張圖顯示兩筆體重、極值與點選日期', async () => {
    let state = fixtureState();
    for (const [date, weight] of [[WEEK,78],['2026-11-24',null],['2026-11-25',77.5]]) {
      const session = startSession(state, 1, date);
      session.rows[0] = updateRow(session.rows[0], {}, true);
      session.bodyweight = weight;
      state = saveSession(state, session);
    }
    await writeState(evaluate, state);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=history]');
    const first = 'article.history-chart:first-of-type';
    assert.match(await evaluate(`document.querySelector('${first} h2').textContent`), /體重/);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${first} .chart-extreme'), e=>Number(e.textContent)).sort((a,b)=>a-b)`), [77.5,78]);
    const points = first + ' [data-action=chart-point]';
    assert.equal(await evaluate(`document.querySelectorAll('${points}').length`), 2);
    await evaluate(`document.querySelectorAll('${points}')[1].dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
    await waitFor("document.querySelector('#chart-point-dialog').open");
    const detail = await evaluate("document.querySelector('#chart-point-dialog').innerText");
    assert.match(detail, /2026-11-25/);
    assert.match(detail, /77.5\s*kg/);
    await click('[data-action=close-chart]');
    await click('[data-tab=training]');
  });

  await check('槓片面板使用該列目標與個人庫存，試算保留原重量', async () => {
    const state = fixtureState();
    state.profile.plates = [{weight:5,pairs:2}];
    await writeState(evaluate, state);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await fill('[data-actual=weight]',43);
    await click('[data-action=open-plates]');
    await waitFor("document.querySelector('#plate-calculator').open");
    assert.equal(await evaluate("document.querySelector('[name=plateTarget]').value"), '43');
    const result = "document.querySelector('#plate-result').textContent";
    assert.match(await evaluate(result), /可配\s*40\s*kg/);
    assert.match(await evaluate(result), /5\s*×\s*2/);
    assert.ok(await evaluate("document.querySelectorAll('#plate-calculator .plate-block').length > 0"));
    await fill('[name=plateTarget]',30);
    assert.match(await evaluate(result), /每邊.*5/s);
    await click('[data-action=close-plates]');
    assert.equal(await evaluate("document.querySelector('[data-actual=weight]').value"), '43');
    await click('[data-action=leave-session]');
  });
}
