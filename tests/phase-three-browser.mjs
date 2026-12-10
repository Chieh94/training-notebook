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
  await check('器械腿推 100 kg × 10 有重量欄、無槓片，確認後達標並寫入週報', async () => {
    const state = fixtureState();
    Object.assign(state.exercises[0], { name: '腿推', weightBasis: 'machine', restSeconds: 0 });
    currentProgram(state).days[0].items[0].sets[0].value = 10;
    await writeState(evaluate, state);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await fill('#start-form [name=day]', 1);
    await fill('#start-form [name=date]', WEEK);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    assert.equal(await evaluate("document.querySelector('.set-columns .col-weight button').textContent"), '器械重量 kg ⌄');
    assert.equal(await evaluate("document.querySelector('[data-action=open-plates]')"), null);
    const machineActions = await evaluate(`(() => {
      const footer = document.querySelector('.session-card-footer');
      const buttons = [...footer.querySelectorAll('button')];
      return { actions: buttons.map(button => button.dataset.action),
        leftInset: buttons[0].getBoundingClientRect().left - footer.getBoundingClientRect().left };
    })()`);
    assert.deepEqual(machineActions.actions, ['add-session-set']);
    assert.ok(machineActions.leftInset <= 2, '器械卡的加組按鈕靠左');
    await click('[data-action=confirm-row]'); await saved();
    assert.equal(await evaluate("document.querySelector('[data-row] .row-status').textContent"), '達標');
    await click('[data-action=leave-session]');
    await click('[data-tab=history]'); await fill('#week-date', WEEK);
    await click('[data-action=open-history-ai]');
    assert.match(await evaluate("document.querySelector('#weekly-markdown').value"), /器械 100 kg × 10/);
    await click('[data-tab=training]');
  });

  await check('P151 歷史重開保留計畫與實際 RPE，新場次週報只列當次手填 RPE 並計入平均', async () => {
    const state = fixtureState();
    state.exercises[0].restSeconds = 0;
    currentProgram(state).days[0].items[0].sets[0].rpe = 9;
    const old = startSession(state, 1, WEEK);
    delete old.planIncludesRpe;
    old.plannedItems[0].sets[0].rpe = 9;
    old.rows[0].target.rpe = 9;
    old.rows[0] = updateRow(old.rows[0], { rpe:7.5 }, true);
    old.ended = true;
    const legacy = saveSession(state, old);
    await writeState(evaluate, legacy);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=history]');
    await fill('#week-date', WEEK);
    const report = async () => {
      await click('[data-action=open-history-ai]');
      const text = await evaluate("document.querySelector('#weekly-markdown').value");
      await click('#settings-back');
      return text;
    };
    const oldReport = await report();
    assert.ok(oldReport.includes('| 100 kg × 5 下＠9 | 100 kg × 5 下＠7.5 |'));
    await click('#history-list > summary');
    await click(`#history-list [data-action=open-session][data-id="${old.id}"]`);
    assert.equal(await evaluate("document.querySelector('[data-actual=rpe]').value"), '7.5');
    await click('[data-action=leave-session]');
    await click('[data-tab=training]');
    await fill('#start-form [name=day]', 1);
    await fill('#start-form [name=date]', '2026-11-30');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    const rows = await evaluate("Array.from(document.querySelectorAll('[data-row]'), element => element.dataset.row)");
    for (const [index, rpe] of [7, 8].entries()) {
      const selector = `[data-row="${rows[index]}"]`;
      await fill(selector + ' [data-actual=rpe]', rpe);
      await click(selector + ' [data-action=confirm-row]'); await saved();
    }
    await click('[data-action=leave-session]');
    await click('[data-tab=history]');
    await fill('#week-date', '2026-11-30');
    const newReport = await report();
    assert.ok(newReport.includes('| 100 kg × 5 下 | 100 kg × 5 下＠7 |'));
    assert.ok(newReport.includes('| 100 kg × 5 下 | 100 kg × 5 下＠8 |'));
    assert.ok(newReport.includes('正式組平均 RPE：7.5（2 筆）'));
    await fill('#week-date', WEEK);
    assert.ok((await report()).includes('| 100 kg × 5 下＠9 | 100 kg × 5 下＠7.5 |'));
    assert.deepEqual((await readState()).sessions[0], legacy.sessions[0]);
  });

  await check('四組 RPE 預設空白無淡字、同日上次帶重量次數、複製未確認、失敗切換與動作選單', async () => {
    const state = fixtureState();
    const sets = currentProgram(state).days[0].items[0].sets;
    sets.forEach(set => { set.rpe = 8; });
    const previous = startSession(state, 1, WEEK);
    delete previous.planIncludesRpe;
    previous.plannedItems[0].sets = structuredClone(sets);
    previous.rows.forEach(row => { row.target.rpe = 8; });
    previous.rows = previous.rows.map((row, i) => i < 3
      ? updateRow(row, {weight:[100,95,100][i], value:[5,6,4][i], rpe:[8,8.5,9][i]}, true) : row);
    previous.ended = true;
    await writeState(evaluate, saveSession(state, previous));
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await fill('#start-form [name=day]', 1);
    await fill('#start-form [name=date]', '2026-11-23');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    assert.equal(await evaluate("document.querySelectorAll('[data-row]').length"), 4);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-row] .col-previous'), e=>e.textContent.trim())"), ['100×5＠8','95×6＠8.5','100×4＠9','—']);
    const ids = await evaluate("Array.from(document.querySelectorAll('[data-row]'), r=>r.dataset.row)");
    const row = index => `[data-row="${ids[index]}"]`;
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-actual=rpe]'), input => [input.value, input.placeholder])"),
      [['',''], ['',''], ['',''], ['','']]);
    assert.equal(await evaluate("document.querySelector('[data-actual=weight]').value"), '100');
    assert.equal(await evaluate("document.querySelector('[data-actual=value]').value"), '5');
    await click(row(1) + ' [data-action=use-previous]');
    await waitFor(`document.querySelector('${row(1)} [data-actual=weight]').value==='95'`);
    assert.equal(await evaluate(`document.querySelector('${row(1)} [data-actual=value]').value`), '6');
    assert.equal(await evaluate(`document.querySelector('${row(1)} [data-actual=rpe]').value`), '');
    assert.equal((await readState()).sessions.length, 1);
    assert.match(await evaluate("document.querySelector('#session-totals').textContent"), /完成\s*0\s*／\s*4/);
    const fits = await evaluate("document.querySelectorAll('[data-row]')[3].getBoundingClientRect().bottom < document.querySelector('.bottom-nav').getBoundingClientRect().top && document.documentElement.scrollWidth <= innerWidth");
    assert.equal(fits, true);
    await screenshot('phase-three-training.png');
    await click(row(1) + ' [data-action=toggle-failed]');
    await waitFor(`document.querySelector('${row(1)}').textContent.includes('失敗')`);
    await click(row(1) + ' [data-action=confirm-row]'); await saved();
    assert.equal((await readState()).sessions.at(-1).rows[1].failed, true);
    assert.equal(await evaluate("document.querySelectorAll('.session-heading').length === document.querySelectorAll('.session-heading .rest-setting').length"), true);
    assert.equal(await evaluate("document.querySelector('.rest-setting').textContent"), '休 3:00');
    await fill(row(0) + ' [data-actual=rpe]', 11);
    await fill(row(0) + ' [data-actual=value]', 8);
    await click('.rest-setting');
    assert.equal(await evaluate("document.querySelector('#exercise-dialog').open"), false);
    assert.equal(await evaluate(`document.querySelector('${row(0)} [data-actual=value]').value`), '8');
    await fill(row(0) + ' [data-actual=rpe]', 8);
    await click('.rest-setting');
    await waitFor("document.querySelector('#session-options-form')");
    assert.equal(await evaluate("document.activeElement.name"), 'restSeconds');
    assert.equal(await evaluate("document.querySelector('#previous-exercise-detail')"), null);
    await fill('#session-options-form [name=restSeconds]', 90);
    await evaluate("document.querySelector('#session-options-form').requestSubmit()");
    await waitFor("!document.querySelector('#exercise-dialog').open");
    const afterRest = await readState();
    assert.equal(afterRest.exercises[0].restSeconds, state.exercises[0].restSeconds);
    assert.equal(afterRest.sessions.at(-1).plannedItems[0].exercise.restSeconds, 90);
    assert.equal(await evaluate("document.querySelector('.rest-setting').textContent"), '休 1:30');
    await click('[data-action=session-options]');
    await click('[data-action=advanced-page][data-page=note]');
    await fill('#session-options-form [name=note]', '踩穩再下');
    await click('#session-options-form [type=submit]');
    await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.equal((await readState()).exercises[0].note, '踩穩再下');
    await click(row(0) + ' [data-action=confirm-row]'); await saved();
    const confirmed = (await readState()).sessions.at(-1).rows[0];
    assert.equal(confirmed.actual.rpe, 8);
    assert.equal(confirmed.target.rpe, null);
    assert.equal(await evaluate("Number(document.querySelector('#rest-bar').dataset.endsAt)"), Date.parse(confirmed.confirmedAt) + 90_000);
    await click('[data-action=skip-rest]');
    assert.match(await evaluate("document.querySelector('.exercise-note').textContent"), /踩穩再下/);
    await click('[data-action=session-options]');
    assert.equal(await evaluate("document.querySelector('#previous-exercise-detail')"), null);
    await click('[data-action=advanced-page][data-page=note]');
    assert.equal(await evaluate("document.querySelector('#session-options-form [name=note]').value"), '踩穩再下');
    await click('[data-action=close-dialog]');
    await click('[data-action=leave-session]');
  });

  await check('單側上次欄對應組號與左右重量，只確認兩筆左側時固定列顯示完成 1／2', async () => {
    const state = fixtureState();
    Object.assign(state.exercises[0], { name:'單側農夫走路', mode:'steps', weightBasis:'dumbbell', equipmentZone:'kg', unilateral:true });
    const item = currentProgram(state).days[0].items[0];
    item.sets = item.sets.slice(0, 2).map(set => ({...set, value:30, weight:24}));
    const previous = startSession(state, 1, WEEK);
    previous.rows = previous.rows.map((row, index) => updateRow(row, {weight:row.side === 'left' ? 24 : 26, value:30+index}, true));
    previous.ended = true;
    await writeState(evaluate, saveSession(state, previous));
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await fill('#start-form [name=day]', 1);
    await fill('#start-form [name=date]', WEEK);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-row]'), row => [
      row.querySelector('.set-index').textContent.trim(), row.querySelector('.col-previous').textContent.trim()])`),
      [['1左','30 步'],['1右','31 步'],['2左','32 步'],['2右','33 步']]);
    const rowIds = await evaluate("Array.from(document.querySelectorAll('[data-row]'), row => row.dataset.row)");
    for (const id of rowIds) {
      await click(`[data-row="${id}"] [data-action=use-previous]`); await saved();
    }
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-row]'), row => [
      row.querySelector('.col-weight button').textContent.trim(), row.querySelector('[data-actual=value]').value, row.classList.contains('done')])`),
      [['24 kg ⌄','30',false],['26 kg ⌄','31',false],['24 kg ⌄','32',false],['26 kg ⌄','33',false]]);
    for (const group of ['1左','2左']) {
      await evaluate(`Array.from(document.querySelectorAll('[data-row]')).find(row =>
        row.querySelector('.set-index').textContent.trim() === ${JSON.stringify(group)}).querySelector('[data-action=confirm-row]').click()`);
      await saved();
    }
    assert.match(await evaluate("document.querySelector('#session-totals').textContent"), /完成\s*1\s*／\s*2/);
    await click('[data-action=leave-session]');
  });

  await check('補改同日較早場次或本組，PR 標章即時重算', async () => {
    let state = fixtureState();
    state.profile.historyChartIds = [state.exercises[0].id];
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
      await click('[data-tab=history]'); await fill('#week-date', WEEK);
      await click('[data-action=open-history-ai]');
      const report = await evaluate("document.querySelector('#weekly-markdown').value");
      await click('#settings-back');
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
    assert.match(await evaluate(totals), /1:32\s*・\s*完成/);
    assert.match(await evaluate(totals), /完成\s*3\s*／\s*4/);
    await click('[data-action=confirm-row]'); await saved();
    assert.match(await evaluate(totals), /1:32\s*・\s*完成/);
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
    assert.match(await evaluate(totals), /—\s*・\s*完成/);
    await fill('[data-actual=value]', ''); await saved();
    const empty = await finish();
    assert.ok(empty.includes('完成0／4') && empty.includes('未完成4'), empty);
    await click('[data-action=close-summary]');
    await waitFor("document.querySelector('#start-form')");
    assert.equal(await evaluate("document.querySelector('#start-form [name=day]').value"), '2');
    assert.equal((await readState()).sessions.length, 3);
    await click('[data-tab=history]'); await fill('#week-date', WEEK);
    await click('[data-action=open-history-ai]');
    assert.match(await evaluate("document.querySelector('#weekly-markdown').value"), /時長\s*100\s*分/);
    await click('[data-tab=training]');
  });

  await check('週報的個人資料顯示最新體重，可展開同日量測、獨立存檔及刪除手動紀錄', async () => {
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
    assert.equal(await evaluate("document.querySelector('#bodyweight-records')"), null);
    await click('[data-tab=profile]');
    await waitFor("document.querySelector('[data-action=open-setting][data-section=ai]')");
    await click('[data-action=open-setting][data-section=ai]');
    await fill('#week-date', WEEK);
    await click('#report-profile > summary');
    const latest = "document.querySelector('#bodyweight-records .latest-weight strong').textContent";
    const rowWeights = () => evaluate("Array.from(document.querySelectorAll('.weight-entries li strong'), e => e.textContent)");
    const deleteWeight = '#bodyweight-records [data-action=delete-bodyweight]';
    assert.equal(await evaluate(latest), '77.5 kg');
    assert.equal(await evaluate("document.querySelector('#bodyweight-records svg')"), null);
    assert.equal(await evaluate("document.querySelector('#bodyweight-records details').open"), false);
    await click('#bodyweight-records summary');
    assert.deepEqual(await rowWeights(), ['77.5 kg', '78 kg']);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.weight-entries time'), e => e.dateTime)"), ['2026-11-25', WEEK]);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.weight-entries small'), e => e.textContent)"), ['訓練記錄', '訓練記錄']);
    assert.equal(await evaluate(`document.querySelector('${deleteWeight}')`), null);
    await fill('[name=height]', 300);
    assert.equal(await evaluate("document.querySelector('[name=height]').validity.rangeOverflow"), true);
    await click('#profile-form [type=submit]');
    assert.equal((await readState()).profile.height, null);
    await fill('[name=height]', 175);
    await fill('[name=sex]', 'male');
    await fill('[name=birthYear]', 1990);
    await evaluate("window.nativeConfirm = window.confirm; window.confirm = message => { window.leavePrompt = message; return false; }");
    await click('#settings-back');
    await click('[data-tab=history]');
    assert.match(await evaluate('window.leavePrompt'), /請先儲存這一頁/);
    assert.equal(await evaluate("document.querySelector('[name=height]').value"), '175');
    await evaluate("window.confirm = window.nativeConfirm");
    const addWeight = async (date, weight) => {
      await click('[data-action=add-bodyweight]');
      assert.equal(await evaluate("document.querySelector('#bodyweight-form [name=date]').value === new Date().toLocaleDateString('sv-SE')"), true);
      await fill('#bodyweight-form [name=date]', date);
      await fill('#bodyweight-form [name=weight]', weight);
      await click('#bodyweight-form [type=submit]');
      await waitFor("!document.querySelector('#bodyweight-dialog').open");
      await saved();
    };
    await addWeight('2026-11-25', 79.5);
    await addWeight('2026-11-25', 80.5);
    assert.equal(await evaluate(latest), '80.5 kg');
    assert.match(await evaluate("document.querySelector('#weekly-markdown').value"), /平均 79\.25 kg/);
    assert.equal(await evaluate("document.querySelector('#bodyweight-records details').open"), true);
    assert.deepEqual(await rowWeights(), ['80.5 kg', '79.5 kg', '77.5 kg', '78 kg']);
    assert.equal(await evaluate(`document.querySelectorAll('${deleteWeight}').length`), 2);
    assert.equal((await readState()).profile.height, null, '體重獨立存入，不會順帶儲存固定欄位草稿');
    assert.equal(await evaluate("document.querySelector('[name=height]').value"), '175');
    await click(deleteWeight);
    await waitFor(`${latest} === '79.5 kg'`);
    await click(deleteWeight);
    await waitFor(`${latest} === '77.5 kg'`);
    assert.match(await evaluate("document.querySelector('#weekly-markdown').value"), /平均 77\.75 kg/);
    assert.deepEqual(await rowWeights(), ['77.5 kg', '78 kg']);
    assert.equal(await evaluate("document.querySelector('#bodyweight-records details').open"), true);
    assert.equal((await readState()).bodyweights.length, 0);
    await click('#profile-form [type=submit]'); await saved();
    await addWeight('2026-11-26', 79.8);
    await addWeight('2026-11-30', 80.7);
    await addWeight('2026-12-01', 80.5);
    await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=profile]'); await waitFor("document.querySelector('.settings-list')");
    assert.equal(await evaluate("document.querySelectorAll('.settings-list .settings-group').length"), 3);
    assert.equal(await evaluate("document.querySelector('[data-section=body]')"), null);
    const reachable = selector => evaluate(`(() => { const node = document.querySelector(${JSON.stringify(selector)});
      node.scrollIntoView({block:'center', behavior:'instant'});
      const rect = node.getBoundingClientRect(); return rect.top >= 0 && rect.bottom <= document.querySelector('.bottom-nav').getBoundingClientRect().top;
    })()`);
    assert.equal(await reachable('.settings-list .settings-group:last-child button:last-of-type'), true);
    await evaluate("window.scrollTo({top:0, behavior:'instant'})");
    await screenshot('mobile-v73-settings.png');
    await click('[data-section=equipment]');
    assert.equal(await evaluate("document.querySelectorAll('#plate-inventory [data-plate]').length"), 7);
    assert.equal(await reachable('#plate-inventory [data-plate]:last-child'), true);
    await click('#settings-back');
    await click('[data-section=ai]');
    await click('#report-profile > summary');
    assert.equal(await evaluate("document.querySelector('[name=height]').value"), '175');
    assert.equal(await evaluate(latest), '80.5 kg');
    await screenshot('mobile-v73-body.png');
    await click('[data-tab=training]');
  });

  await check('臥推卡底列於 change 更新每邊槓片，跟隨未確認組與末組，試算不回寫', async () => {
    const state = fixtureState();
    Object.assign(state.exercises[0], { name:'窄握槓鈴臥推（胸前停頓）', muscle:'胸', restSeconds:0, trackRack:true });
    state.profile.plates = [{weight:20,pairs:2}, {weight:5,pairs:2}];
    const item = currentProgram(state).days[0].items[0];
    item.sets = item.sets.slice(0, 3).map((set, i) => ({ ...set, weight:[60,70,100][i] }));
    await writeState(evaluate, state);
    await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    const plateButton = '.session-card-footer [data-action=open-plates]';
    const label = () => evaluate(`document.querySelector('${plateButton}').textContent.trim()`);
    assert.equal(await label(), '每邊 20');
    await evaluate(`(() => {
      const weight = document.querySelector('[data-actual=weight]');
      weight.value = '43';
      weight.dispatchEvent(new Event('input', {bubbles:true}));
    })()`);
    assert.equal(await label(), '每邊 20');
    await evaluate("document.querySelector('[data-actual=weight]').dispatchEvent(new Event('change',{bubbles:true}))");
    assert.equal(await label(), '≈ 每邊 5×2');
    assert.equal((await readState()).sessions.length, 0);
    await click(plateButton);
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
    assert.equal(await label(), '≈ 每邊 5×2');

    const rowIds = await evaluate("Array.from(document.querySelectorAll('[data-row]'), row => row.dataset.row)");
    const confirm = async index => {
      await click(`[data-row="${rowIds[index]}"] [data-action=confirm-row]`);
      await saved();
    };
    await confirm(0);
    assert.equal(await label(), '每邊 20＋5');
    await confirm(2);
    assert.equal(await label(), '每邊 20＋5');
    await confirm(1);
    assert.equal(await label(), '每邊 20×2');
    await click(plateButton);
    assert.equal(await evaluate("document.querySelector('[name=plateTarget]').value"), '100');
    await click('[data-action=close-plates]');
    await click('[data-action=leave-session]');
  });

  await check('320、390 與桌面寬度可捲至訓練卡底列，左側加組、右側完整槓片試算皆可點', async () => {
    const state = fixtureState();
    Object.assign(state.exercises[0], { name: '窄握槓鈴臥推（胸前停頓）', trackRack: true, restSeconds: 0 });
    const plates = [25, 20, 15, 10, 5, 2.5, 1.25, 1, 0.5, 0.25];
    state.profile.plates = plates.map(weight => ({ weight, pairs: 1 }));
    const target = state.profile.barWeight + 2 * plates.reduce((total, value) => total + value);
    const item = currentProgram(state).days[0].items[0];
    item.sets = Array.from({ length: 24 }, (_, index) => ({ ...item.sets[0], id: 'long-' + index, weight: target }));
    await writeState(evaluate, state);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    const footerSelector = '.session-card-footer';
    const plateSelector = footerSelector + ' [data-action=open-plates]';
    assert.equal(await evaluate("document.querySelectorAll('.session-heading [data-action=open-plates]').length"), 1);
    assert.ok(await evaluate("['edit-rest', 'edit-rack', 'session-options'].every(action => document.querySelector('.session-title [data-action=' + action + ']'))"));

    for (const [width, height, mobile] of [[320, 700, true], [390, 844, true], [1365, 950, false]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
      await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
      await evaluate("window.scrollTo({top:0, behavior:'instant'})");
      assert.ok(await evaluate("document.querySelector('.session-card-footer').getBoundingClientRect().top >= innerHeight"), '長卡需向下捲動');
      await evaluate("document.querySelector('.session-card-footer').scrollIntoView({block:'center', behavior:'instant'})");
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      const measured = await evaluate(`(() => {
        const footer = document.querySelector('.session-card-footer');
        const card = footer.closest('.session-heading');
        const lastRow = [...card.querySelectorAll('[data-row]')].at(-1).getBoundingClientRect();
        const bounds = footer.getBoundingClientRect();
        const add = footer.querySelector('[data-action=add-session-set]');
        const plate = footer.querySelector('[data-action=open-plates]');
        const left = add.getBoundingClientRect(), right = plate.getBoundingClientRect();
        const center = rect => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
        const hit = button => {
          const { x, y } = center(button.getBoundingClientRect());
          return button.contains(document.elementFromPoint(x, y));
        };
        return {
          scrolled: scrollY > 0 && bounds.top >= lastRow.bottom - 1,
          aligned: Math.abs(left.left - bounds.left) <= 2 && Math.abs(bounds.right - right.right) <= 2,
          sameLine: left.right <= right.left && Math.min(left.bottom, right.bottom) > Math.max(left.top, right.top),
          fits: bounds.left >= 0 && bounds.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth,
          clickable: hit(add) && hit(plate), add: center(left), plate: center(right),
          truncated: plate.scrollWidth > plate.clientWidth && getComputedStyle(plate).textOverflow === 'ellipsis'
            && getComputedStyle(plate).whiteSpace === 'nowrap',
        };
      })()`);
      for (const key of ['scrolled', 'aligned', 'sameLine', 'fits', 'clickable']) assert.ok(measured[key], width + ' px ' + key);
      if (width === 320) assert.ok(measured.truncated, '最窄畫面省略長組合，試算顯示全部槓片');
      const tap = async point => {
        if (mobile) {
          await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
          await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } else {
          await send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 });
          await send('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 });
        }
      };
      await tap(measured.plate);
      await waitFor("document.querySelector('#plate-calculator').open");
      assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#plate-result .plate-block'), el => Number(el.dataset.weight))"), plates);
      await click('[data-action=close-plates]');
      const rowCount = () => evaluate("document.querySelectorAll('.session-heading [data-row]').length");
      const before = await rowCount();
      await tap(measured.add); await waitFor(async () => await rowCount() === before + 1);
      assert.equal(await evaluate(`document.querySelector('${plateSelector}').textContent.trim()`), '每邊 ' + plates.join('＋'));
      if (width === 390) await screenshot('training-card-footer-390.png');
    }
    await click('[data-action=leave-session]');
  });

  await check('逐字輸入與 Backspace 保留欄位位置及已確認列的狀態，離開欄位才更新顯示', async () => {
    const state = fixtureState();
    state.exercises[0].restSeconds = 0;
    currentProgram(state).days[0].items[0].sets[1].weight = 60;
    await writeState(evaluate, state);
    await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await click('[data-action=confirm-row]'); await saved();
    const label = () => evaluate("document.querySelector('.plate-toggle').textContent.trim()");
    const selectInput = (index, field) => evaluate(`(() => {
      const input = document.querySelectorAll('[data-actual=${field}]')[${index}];
      input.focus(); input.select();
    })()`);
    const backspace = async () => {
      const key = {key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8};
      await send('Input.dispatchKeyEvent', {type:'rawKeyDown',...key});
      await send('Input.dispatchKeyEvent', {type:'keyUp',...key});
    };
    const fieldTops = () => evaluate("Array.from(document.querySelectorAll('.session-heading input, .session-heading button'), field => field.getBoundingClientRect().top)");
    const storageValue = async (index, field) => (await readState()).sessions.at(-1).rows[index].actual[field];
    await selectInput(1, 'weight');
    const initial = await fieldTops();
    assert.equal(await label(), '每邊 20');
    for (const [key, expected] of [['1',1], ['0',10], ['0',100], ['Backspace',10], ['Backspace',1]]) {
      if (key === 'Backspace') await backspace();
      else await send('Input.insertText', {text:key});
      await saved();
      assert.equal(await storageValue(1,'weight'), expected);
      assert.equal(await label(), '每邊 20');
      const measured = await fieldTops();
      assert.equal(measured.length, initial.length);
      measured.forEach((top, index) => assert.ok(Math.abs(top-initial[index]) <= 1, `欄位 ${index}：${initial[index]} → ${top}`));
    }
    await evaluate('document.activeElement.blur()');
    assert.equal(await label(), '槓片');
    const rowStyle = () => evaluate(`(() => {
      const row = document.querySelector('[data-row]');
      return [row.offsetHeight, row.querySelector('.row-status').offsetHeight, getComputedStyle(row).backgroundColor,
        row.querySelector('.row-status').textContent, row.querySelector('.confirm').textContent.trim()];
    })()`);
    await selectInput(0, 'value');
    const before = await rowStyle();
    assert.deepEqual(before.slice(3), ['達標','✓']);
    await backspace(); await saved();
    assert.equal(await storageValue(0,'value'), null);
    assert.deepEqual(await rowStyle(), before);
    await send('Input.insertText', {text:'2'}); await saved();
    assert.equal(await storageValue(0,'value'), 2);
    assert.deepEqual(await rowStyle(), before);
    await evaluate('document.activeElement.blur()');
    assert.equal((await rowStyle())[3], '未達標');
    await click('[data-action=leave-session]');
  });

  await check('390×844 鍵盤開啟時聚焦欄位可見，上下滑動時休息列固定且可延長或略過', async () => {
    const state = fixtureState();
    await writeState(evaluate, state);
    await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await click('[data-action=confirm-row]'); await saved();
    const focus = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).focus({preventScroll:true})`);
    const afterPaint = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const keyboard = async open => {
      await evaluate(`
      ${open ? "Object.defineProperty(visualViewport, 'height', { configurable:true, value:465 });" : "delete visualViewport.height; delete visualViewport.offsetTop;"}
      visualViewport.dispatchEvent(new Event('resize'));
      `);
      await afterPaint();
    };
    const navVisible = () => evaluate("document.querySelector('.bottom-nav').offsetHeight > 0");
    const assertRestPanel = async () => {
      const panel = await evaluate(`(() => {
        const bar = document.querySelector('#rest-bar');
        const time = bar.querySelector('#rest-time');
        const [extend, skip] = Array.from(bar.querySelectorAll('button'), b => b.getBoundingClientRect());
        const bounds = bar.getBoundingClientRect();
        return { height:bounds.height, font:getComputedStyle(time).fontSize, label:bar.querySelector('#rest-label').textContent,
          lowerRow:time.getBoundingClientRect().bottom <= extend.top && extend.top === skip.top && extend.right < skip.left,
          targets:extend.height >= 46 && skip.height >= 46 && Math.abs(extend.width - skip.width) <= 1,
          fits:bounds.left >= 0 && bounds.right <= innerWidth && bar.scrollWidth === bar.clientWidth };
      })()`);
      assert.deepEqual(panel, {height:128, font:'48px', label:'組間休息', lowerRow:true, targets:true, fits:true});
    };
    await assertRestPanel();
    await evaluate("window.scrollTo(0,0)");
    await focus('[data-session-field=manualDuration]');
    assert.equal(await navVisible(), true);
    assert.ok(await evaluate('document.activeElement.getBoundingClientRect().bottom > 465'));
    await keyboard(true);
    await waitFor("document.querySelector('.bottom-nav').offsetHeight === 0");
    await assertRestPanel();
    const geometry = () => evaluate(`(() => {
      const input = document.activeElement;
      const rect = input.getBoundingClientRect();
      const bar = document.querySelector('#rest-bar').getBoundingClientRect();
      const toolbar = document.querySelector('.session-toolbar').getBoundingClientRect();
      const covered = [rect.left+8, rect.right-8].some(x => [rect.top+8,rect.bottom-8].some(y => document.elementFromPoint(x,y) !== input));
      return { topBar:Math.abs(toolbar.bottom - bar.top) <= 1, inputVisible:!covered && rect.top >= bar.bottom
        && rect.bottom <= visualViewport.offsetTop + visualViewport.height, input:input.name,
        width:document.documentElement.clientWidth, height:document.documentElement.clientHeight };
    })()`);
    assert.deepEqual(await geometry(), {topBar:true,inputVisible:true,input:'manualDuration',width:390,height:844},
      await evaluate(`JSON.stringify({input:document.activeElement.getBoundingClientRect(), rest:document.querySelector('#rest-bar').getBoundingClientRect(),
        visibleTop:visualViewport.offsetTop, visibleHeight:visualViewport.height, scrollY})`));
    const deadline = () => evaluate("Number(document.querySelector('#rest-bar').dataset.endsAt)");
    const started = await deadline();
    const dock = () => evaluate(`(() => {
      const bar = document.querySelector('#rest-bar').getBoundingClientRect();
      const toolbar = document.querySelector('.session-toolbar').getBoundingClientRect();
      return { top:bar.top - visualViewport.offsetTop, gap:bar.top - toolbar.bottom };
    })()`);
    const anchor = (await dock()).top;
    const assertDock = async () => {
      const { top, gap } = await dock();
      assert.ok(Math.abs(top - anchor) <= 1 && Math.abs(gap) <= 1, `休息列位置 ${top}，原位置 ${anchor}，工具列間距 ${gap}`);
    };
    const pan = async (y, offset, height) => {
      await evaluate(`window.scrollTo(0, ${y});
        Object.defineProperty(visualViewport, 'offsetTop', {configurable:true, value:${offset}});
        visualViewport.dispatchEvent(new Event('scroll'));`);
      if (height) await evaluate(`Object.defineProperty(visualViewport, 'height', {configurable:true, value:${height}});
        visualViewport.dispatchEvent(new Event('resize'));`);
      await afterPaint();
      assert.equal(await evaluate('scrollY'), y, '手動捲離焦點後仍保留捲動位置');
      await assertDock();
    };
    await focus('[data-actual=value]');
    await afterPaint();
    await send('Emulation.setTouchEmulationEnabled', {enabled:true});
    const finger = y => [{ x:195, y }];
    try {
      const before = await evaluate('scrollY');
      await evaluate("document.addEventListener('scrollend', () => { window.restSwipeFinished = true; }, {once:true})");
      await send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:finger(360)});
      for (const y of [335, 300, 265, 230]) await send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:finger(y)});
      await send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
      await waitFor(`window.restSwipeFinished && scrollY > ${before + 20}`);
      await assertDock();
    } finally {
      await send('Emulation.setTouchEmulationEnabled', {enabled:false});
    }
    const deepScroll = await evaluate('document.scrollingElement.scrollHeight - innerHeight - 110');
    await pan(deepScroll, 72, 450);
    assert.equal(await evaluate('document.activeElement.name'), 'value');
    assert.ok(await evaluate('document.activeElement.getBoundingClientRect().bottom < visualViewport.offsetTop'));
    await focus('[data-session-field=notes]');
    await pan(0, 18, 465);
    assert.equal(await evaluate('document.activeElement.name'), 'notes');
    assert.ok(await evaluate('document.activeElement.getBoundingClientRect().top > visualViewport.offsetTop + visualViewport.height'));
    assert.equal(await deadline(), started);
    const tap = async selector => {
      const point = await evaluate(`(() => { const r=document.querySelector('${selector}').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
      await send('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',clickCount:1,...point});
      await send('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',clickCount:1,...point});
    };
    await tap('[data-action=extend-rest]');
    assert.equal(await deadline(), started + 30000);
    assert.equal(await navVisible(), false);
    assert.equal(await evaluate('document.activeElement.name'), 'notes');
    await screenshot('review48-keyboard-rest.png');
    await keyboard(false);
    assert.equal(await navVisible(), true);
    assert.ok(await evaluate("Math.abs(document.querySelector('#rest-bar').getBoundingClientRect().bottom - document.querySelector('.bottom-nav').getBoundingClientRect().top) <= 1"));
    await send('Emulation.setDeviceMetricsOverride', {width:320,height:844,deviceScaleFactor:1,mobile:true});
    await keyboard(true);
    await assertRestPanel();
    await tap('[data-action=skip-rest]');
    assert.equal(await evaluate("document.querySelector('#rest-bar').hidden"), true);
    await keyboard(false);
    await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
    await click('[data-action=leave-session]');
  });

  await check('休息截止、返回前景、捷徑參數與更新', async () => {
    const state = fixtureState();
    state.profile.shortcutEnabled = true;
    state.profile.shortcutName = '健身 休息 & 伸展';
    await writeState(evaluate, state);
    const originalUA = await evaluate('navigator.userAgent');
    await send('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });
    const clock = await send('Page.addScriptToEvaluateOnNewDocument', {source:`
      const realNow = Date.now.bind(Date);
      window.restOffset = 0;
      Date.now = () => realNow() + window.restOffset;
      window.shortcutCalls = [];
      document.addEventListener('click', e => {
        const link = e.target.closest('a');
        if (link?.protocol === 'shortcuts:') {
          e.preventDefault(); window.shortcutCalls.push(link.href);
        }
      }, true);`});
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    if (await evaluate("!document.querySelector('#rest-bar').hidden")) await click('[data-action=skip-rest]');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    const confirm = () => click('[data-action=confirm-row]');
    await fill('[data-actual=value]', '');
    await confirm();
    assert.equal(await evaluate("document.querySelector('#rest-bar').hidden"), true);
    assert.deepEqual(await evaluate("window.shortcutCalls"), []);
    await fill('[data-actual=value]', 5);
    await confirm(); await saved();
    await waitFor("window.shortcutCalls.length === 1");
    const deadline = await evaluate("Number(document.querySelector('#rest-bar').dataset.endsAt)");
    const first = (await readState()).sessions[0].rows[0].confirmedAt;
    assert.equal(deadline, Date.parse(first) + 180_000);
    assert.match(await evaluate("document.querySelector('#rest-time').textContent"), /3:00|2:59/);
    const url = new URL(await evaluate("window.shortcutCalls[0]"));
    assert.equal(url.protocol, 'shortcuts:');
    assert.equal(url.hostname, 'run-shortcut');
    assert.deepEqual(Object.fromEntries(url.searchParams), {name:state.profile.shortcutName,input:'text',text:'180'});
    await evaluate("window.restOffset = 60000; document.dispatchEvent(new Event('visibilitychange'))");
    await waitFor("/2:00|1:59/.test(document.querySelector('#rest-time').textContent)");
    await confirm(); await saved();
    assert.equal(await evaluate("window.shortcutCalls.length"), 1);
    assert.equal(await evaluate("Number(document.querySelector('#rest-bar').dataset.endsAt)"), deadline);
    assert.equal((await readState()).sessions[0].rows[0].confirmedAt, first);
    await click('[data-action=extend-rest]');
    assert.equal(await evaluate("Number(document.querySelector('#rest-bar').dataset.endsAt)"), deadline + 30000);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    assert.equal(await evaluate("Number(document.querySelector('#rest-bar').dataset.endsAt)"), deadline + 30000);
    await evaluate(`window.restOffset = ${deadline + 30000} - Date.now() + 100; document.dispatchEvent(new Event('visibilitychange'))`);
    await waitFor("document.querySelector('#rest-bar').classList.contains('finished')");
    assert.deepEqual(await evaluate("['#rest-time', '#rest-label'].map(id => document.querySelector(id).textContent)"), ['0:00', '休息結束']);
    await click('[data-action=skip-rest]');
    assert.equal(await evaluate("document.querySelector('#rest-bar').hidden"), true);
    await send('Page.removeScriptToEvaluateOnNewDocument', {identifier:clock.identifier});
    await send('Network.setUserAgentOverride', {userAgent:originalUA});
    await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
    state.profile.shortcutEnabled = false;
    await writeState(evaluate, state);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
  });
}
