// 第三輪功能驗收：訓練中的目標與當天備註、圖表最近一次與 RPE、整份調整、過去的訓練篩選。
import assert from 'node:assert/strict';
import { addDays, addExtraRows, createState, localDate, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
import { pageHelpers } from './browser-helpers.mjs';
import { trainedState } from './data-safety-browser.mjs';

export async function checkThirdRound({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot }) {
  const { load, tab, idle, text, count, closed, fits, pageFits, pick, narrow } = pageHelpers({ evaluate, send, click, waitFor });
  const show = async (selector, name) => { await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: 'start' }); scroller.scrollBy(0, -70)`); await screenshot(name); };

  await check('輔助重量越少，圖形越高：以負值標示，目標線也在同一刻度', () => fresh(async () => {
    const state = trainedState(0, 4), pull = state.exercises.find(move => move.name === '引體向上');
    const source = state.sessions.find(session => session.rows.some(row => row.exercise.id === pull.id));
    state.sessions = [40, 30, 20].map((weight, index) => {
      const session = { ...structuredClone(source), id: `assist-${index}`, date: addDays(localDate(), index * 7 - 21), ended: true };
      for (const row of session.rows) if (row.exercise.id === pull.id) { row.actual.weight = weight; row.weightInterpretation = { loadKind: 'weighted', effectiveWeight: weight }; }
      return session;
    });
    state.progress = { lastDay: source.day, lastSessionId: 'assist-2' };
    for (const program of state.programs) program.effectiveDate = state.sessions[0].date;
    state.profile.historyChartIds = [pull.id];
    state.profile.liftTargets = { [pull.id]: [{ weightBasis: 'assisted', unit: 'kg', weight: 10, value: 8, setAt: localDate() }] };
    state.schemaVersion = 27;
    await load(state);
    await tab('history');
    const heights = await evaluate("[...document.querySelectorAll('.history-chart .chart-line')][0].getAttribute('points').split(' ').map(point => Number(point.split(',')[1]))");
    assert.ok(heights.length === 3 && heights[0] > heights[1] && heights[1] > heights[2], heights.join());
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.chart-extreme')].map(label => label.textContent).sort()"), ['-20', '-40']);
    const goal = await evaluate("Number(document.querySelector('.chart-target line').getAttribute('y1'))");
    assert.ok(goal < heights[2], '目標輔助更少，線在最高點上方');
    await screenshot('chart-assisted.png');
    // 改以徒手為目標：線在 0，訓練中也看得到。
    await click('[data-action=edit-target]');
    await screenshot('target-choice-assisted.png');
    await click('[data-action=target-basis][data-basis=bodyweight]');
    assert.equal(await count('#target-form [name=weight]'), 0);
    await fill('#target-form [name=value]', '5'); await screenshot('target-choice-bodyweight.png');
    await click('#target-form [type=submit]'); await closed(); await idle();
    assert.match(await text('.target-row'), /目標 徒手 × 5/);
    assert.ok(await evaluate("Number(document.querySelector('.chart-target line').getAttribute('y1'))") < heights[2]);
    await screenshot('chart-target-bodyweight.png');
    assert.deepEqual((await readState()).profile.liftTargets[pull.id].map(target => target.weightBasis), ['bodyweight']);
    await tab('training'); await pick('#start-form [name=day]', String(source.day));
    await click('#start-form button.primary'); await waitFor("document.querySelector('.session-target')");
    assert.equal(await text('.session-target'), '目標 徒手 × 5');
  }));

  await check('輔助、徒手、額外負重疊成一張連續上升的圖；目標各在自己那段，同一天兩段一起列出與刪除', () => fresh(async () => {
    // 增減重量：負數是輔助，留白是徒手，正數是外加。
    const steps = [[-30, 6], [-20, 7], [-10, 8], [null, 5], [null, 7], [null, 9], [2.5, 6], [5, 6]];
    const dateOf = index => addDays(localDate(), index * 6 - 46);
    let state = createState(dateOf(0));
    const source = state.exercises.find(move => move.name === '引體向上'), { equipmentOrigin, ...rest } = source;
    const pull = { ...rest, id: 'pull-up-added', name: '引體向上（增減重量）', weightBasis: 'added' };
    state = { ...state, schemaVersion: Math.max(state.schemaVersion, 7), exercises: [...state.exercises, pull] };
    steps.forEach(([weight, value], index) => {
      const session = addExtraRows(startSession(state, 1, dateOf(index), `stage-${index}`), pull, 3, state);
      // 最後一場：第一組外加重量，其餘改做徒手。
      let at = 0;
      session.rows = session.rows.map(row => row.exercise.id === pull.id
        ? updateRow(row, { weight: index === 7 && at++ ? null : weight, value, rpe: 8 }, true) : row);
      state = saveSession(state, { ...session, ended: true, bodyweight: 70 });
    });
    state.profile.historyChartIds = [pull.id];
    state.profile.liftTargets = { [pull.id]: [{ weightBasis: 'weighted', unit: 'kg', weight: 10, value: 5, setAt: localDate() }] };
    state.schemaVersion = 27;
    await load(state); await tab('history');
    assert.equal(await count('.history-chart .chart-panel'), 1);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.chart-stage')].map(zone => zone.dataset.stage)"), ['assisted', 'bodyweight', 'weighted']);
    const heights = () => evaluate("[...document.querySelectorAll('.history-chart .chart-line')].map(line => line.getAttribute('points').split(' ').map(point => Number(point.split(',')[1])))");
    const [line, ...more] = await heights();
    assert.equal(more.length, 0);
    assert.ok(line.length === 8 && line.every((y, index) => !index || y < line[index - 1]), line.join());
    assert.equal(await count('.chart-target'), 1);
    assert.ok(await evaluate("Number(document.querySelector('.chart-target line').getAttribute('y1'))") < line[7]);
    assert.match(await text('.target-row'), /目標 外加 10 kg × 5/);
    await show('.history-chart', 'chart-staged.png');
    await evaluate("document.documentElement.dataset.theme = 'dark'"); await show('.history-chart', 'chart-staged-dark.png'); await evaluate("document.documentElement.dataset.theme = 'light'");
    for (const metric of ['estimate', 'volume']) { await click(`[data-metric=${metric}]`); assert.equal((await heights())[0].length, 8, metric); await show('.history-chart', `chart-staged-${metric}.png`); }
    await click('[data-metric=highest]');
    await narrow(async lang => { await pageFits(lang); await show('.history-chart', `chart-staged-${lang}-320.png`); });
    const before = (await readState()).sessions.at(-1).rows.filter(row => row.exercise.id === pull.id && row.confirmed).length;
    await evaluate("[...document.querySelectorAll('.chart-point')].at(-1).dispatchEvent(new MouseEvent('click', { bubbles: true }))");
    await waitFor("document.querySelector('#chart-point-dialog').open");
    assert.equal(await count('#chart-point-dialog .point-rows li'), before, '當天每一組都列出');
    assert.equal(await count('#chart-point-dialog .point-rows'), 2);
    await screenshot('chart-staged-point.png');
    await click('[data-action=ask-delete-point]');
    assert.match(await text('#chart-point-dialog'), new RegExp(`共 ${before} 組`));
    await click('[data-action=delete-point]'); await closed(); await idle();
    assert.equal(await count('.history-chart .chart-point'), 7);
    await click('[data-action=undo-removal]'); await idle();
    assert.equal(await count('.history-chart .chart-point'), 8);
  }));

  await check('徒手動作的目標可選額外負重與單位；三語與 320 寬不溢出', () => fresh(async () => {
    const state = trainedState(0, 1), row = state.sessions[0].rows.find(entry => entry.exercise.name === '懸垂屈膝抬腿');
    state.profile.historyChartIds = [row.exercise.id];
    await load(state);
    await tab('history'); await click('[data-action=edit-target]');
    await click('[data-action=target-basis][data-basis=weighted]');
    await fill('#target-form [name=weight]', '5'); await fill('#target-form [name=value]', '8');
    await screenshot('target-choice-weighted.png');
    await click('#target-form [type=submit]'); await closed(); await idle();
    assert.match(await text('.target-row'), /目標 外加 5 kg × 8/);
    assert.equal(await count('.chart-target'), 0, '次數圖不畫重量線');
    await narrow(async lang => {
      await tab('history'); await click('[data-action=edit-target]');
      assert.equal(await evaluate("document.querySelector('#target-form [name=unit]').value"), 'kg');
      assert.equal(await fits('dialog[open]'), true, lang); await screenshot(`target-choice-${lang}-320.png`); await click('dialog[open] .close');
    });
    await click('[data-action=edit-target]'); await evaluate('window.confirm = () => true'); await click('[data-action=remove-target]'); await closed(); await idle();
    assert.equal((await readState()).profile.liftTargets[row.exercise.id], undefined);
  }));

  await check('訓練中看得到目標與當天備註：做到當下打勾，摘要列出；引體向上可設目標', () => fresh(async () => {
    const state = trainedState(0, 4), pull = state.exercises.find(move => move.name === '引體向上');
    state.profile.historyChartIds = [pull.id];
    await load(state);
    await tab('history');
    await click('[data-action=edit-target]');
    await fill('#target-form [name=weight]', '30'); await fill('#target-form [name=value]', '6');
    await screenshot('target-assisted-form.png');
    await click('#target-form [type=submit]'); await closed(); await idle();
    assert.match(await text('.target-row'), /目標 輔助 30 kg × 6/);
    assert.equal(await count('.chart-target:not(.reached)'), 1);
    assert.equal((await readState()).schemaVersion, 27);

    const day = state.sessions.find(session => session.rows.some(row => row.exercise.id === pull.id)).day;
    await tab('training');
    await pick('#start-form [name=day]', String(day));
    await click('#start-form button.primary'); await waitFor("document.querySelector('.session-card')");
    const target = await evaluate("document.querySelector('.session-target').closest('[data-item-id]').dataset.itemId"), card = `[data-item-id="${target}"]`;
    assert.equal(await count('.session-target'), 1);
    assert.equal(await text('.session-target'), '目標 輔助 30 kg × 6');

    await click(`${card} [data-action=session-options]`); await click('[data-action=advanced-page][data-page=today]');
    await fill('#session-today-form [name=note]', '左肩有點緊，改窄握');
    await screenshot('move-note-form.png');
    await click('#session-today-form [type=submit]'); await closed(); await idle();
    assert.equal(await text(`${card} .move-note`), '左肩有點緊，改窄握');

    await fill(`${card} [data-row] [name=weight]`, '27.5'); await fill(`${card} [data-row] [name=value]`, '6');
    await click(`${card} [data-row] [data-action=confirm-row]`); await idle();
    assert.equal(await text('.session-target.target-reached'), '✓ 目標 輔助 30 kg × 6');
    await show(card, 'session-target.png');
    await narrow(async lang => {
      await pageFits(lang);
      await click(`${card} [data-action=session-options]`); await click('[data-action=advanced-page][data-page=today]');
      assert.equal(await fits('dialog[open]'), true, lang); await click('dialog[open] .close');
    });
    await evaluate('window.confirm = () => true');
    await click('[data-action=end-session]'); await waitFor("document.querySelector('#summary-title')?.closest('dialog').open");
    await click('.finish-details > summary');
    assert.match(await text('.summary-targets'), /✓ 引體向上 · 輔助 30 kg × 6/);
    await screenshot('summary-target.png');
    await click('[data-action=close-summary]'); await idle();
    const saved = (await readState()).sessions.at(-1);
    assert.deepEqual(saved.moveNotes, { [target]: '左肩有點緊，改窄握' });
  }));

  await check('動作圖表：打開就在最近一次，點下方列 RPE，點開每一組都有 RPE', () => fresh(async () => {
    const state = trainedState(0, 40), bench = state.exercises.find(move => move.name === '槓鈴臥推'), pull = state.exercises.find(move => move.name === '引體向上');
    for (const session of state.sessions) for (const [i, row] of session.rows.entries()) row.actual.rpe = 7 + i % 3 / 2;
    state.profile.historyChartIds = [bench.id, pull.id];
    await load(state);
    await tab('history');
    await click('[data-action=review-weeks][data-weeks="0"]');
    const latest = () => evaluate("[...document.querySelectorAll('.chart-scroll')].every(box => box.scrollWidth > box.clientWidth && box.scrollLeft + box.clientWidth >= box.scrollWidth - 1)");
    assert.equal(await latest(), true);
    await click('[data-action=chart-metric][data-metric=volume]');
    assert.equal(await latest(), true);
    await click('[data-action=chart-metric][data-metric=highest]');
    assert.equal(await evaluate("[...document.querySelectorAll('.history-chart')].every(chart => chart.querySelectorAll('.chart-rpe').length === chart.querySelectorAll('.chart-point').length)"), true);
    // 文字彼此不重疊。
    assert.deepEqual(await evaluate(`(() => { const hits = []; for (const chart of document.querySelectorAll('.chart-scroll svg')) {
      const boxes = [...chart.querySelectorAll('text')].map(node => [node.textContent, node.getBoundingClientRect()]);
      boxes.forEach(([a, p], i) => boxes.slice(i + 1).forEach(([b, q]) => { if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 3 && q.top < p.bottom - 3) hits.push([a, b]); })); } return hits; })()`), []);
    await show('.history-chart', 'chart-rpe.png');
    for (const chart of [1, 2]) {
      await evaluate(`[...document.querySelectorAll('.history-chart:nth-child(${chart}) .chart-point')].at(-1).dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
      await waitFor("document.querySelector('#chart-point-dialog').open");
      assert.equal(await evaluate("[...document.querySelectorAll('.point-rows li')].every(line => /RPE \\d/.test(line.innerText)) && document.querySelectorAll('.point-rows li').length > 1"), true);
      await screenshot(`chart-point-${chart}.png`);
      await click('[data-action=close-chart]');
    }
    await narrow(async lang => { await pageFits(lang); assert.equal(await latest(), true, lang); });
  }));

  await check('點資料點刪除：只刪那個動作並重算，10 秒內可復原；只剩這個動作時整場刪除；推估 PR 圖', () => fresh(async () => {
    const state = trainedState(0, 6), bench = state.exercises.find(move => move.name === '槓鈴臥推');
    state.profile.historyChartIds = [bench.id];
    const own = state.sessions.filter(session => session.rows.some(row => row.exercise.id === bench.id)), wrong = own[0], alone = own.at(-1);
    for (const row of wrong.rows) if (row.exercise.id === bench.id) { row.actual.weight = 750; row.weightInterpretation.effectiveWeight = 750; }
    for (const row of alone.rows) if (row.exercise.id !== bench.id) { row.confirmed = false; row.confirmedAt = null; row.actual.value = null; }
    await load(state);
    await tab('history');
    const points = () => count('.history-chart .chart-point'), before = await points();
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.chart-metric button')].map(button => button.innerText)"), ['訓練重量', '推估 PR', '總訓練量']);
    await click('[data-metric=estimate]');
    assert.equal(await points(), before);
    assert.equal(await count('.history-chart .pr-star'), 0, '推估圖不標實際 PR');
    await click('[data-metric=highest]');
    const open = async last => {
      await evaluate(`[...document.querySelectorAll('.chart-point')].at(${last ? -1 : 0}).dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
      await waitFor("document.querySelector('#chart-point-dialog').open");
    };
    await narrow(async lang => {
      await open(false); assert.equal(await fits('#chart-point-dialog'), true, lang);
      await click('[data-action=ask-delete-point]'); assert.equal(await fits('#chart-point-dialog'), true, lang);
      await click('[data-action=close-chart]'); await pageFits(lang);
    });
    assert.equal(await count('#chart-point-dialog input'), 0, '不提供修改');
    const original = await readState();
    await open(false);
    assert.match(await text('#chart-point-dialog'), /750 kg[^]*推估 PR/);
    await click('[data-action=ask-delete-point]');
    assert.match(await text('#chart-point-dialog'), /槓鈴臥推，共 \d 組[^]*同一天的其他紀錄會保留/);
    assert.deepEqual((await readState()).sessions, original.sessions, '確認前不動資料');
    await click('[data-action=delete-point]'); await closed(); await idle();
    assert.equal(await points(), before - 1);
    let saved = await readState();
    assert.equal(saved.sessions.length, 6);
    assert.ok(saved.sessions.find(session => session.id === wrong.id).rows.every(row => row.confirmed === (row.exercise.id !== bench.id)));
    await screenshot('point-deleted.png');
    await click('[data-action=undo-removal]'); await idle();
    assert.equal(await points(), before);
    assert.deepEqual((await readState()).sessions, original.sessions);
    await open(true); await click('[data-action=ask-delete-point]');
    assert.match(await text('#chart-point-dialog'), /會整場刪除/);
    await click('[data-action=delete-point]'); await closed(); await idle();
    saved = await readState();
    assert.equal(saved.sessions.some(session => session.id === alone.id), false);
    await click('[data-action=undo-removal]'); await idle();
    assert.deepEqual((await readState()).sessions, original.sessions);
  }));

  await check('整份調整：先看前後差異，放進草稿後按儲存才生效', () => fresh(async () => {
    let state = trainedState(0, 1); const plan = saved => saved.programs.find(entry => entry.id === saved.currentProgramId);
    const days = structuredClone(plan(state).days);
    for (const day of days) for (const item of day.items) for (const set of item.sets) {
      const move = state.exercises.find(entry => entry.id === item.exerciseId);
      if (move.weightBasis === 'barbell') set.weight = 100;
      if (move.weightBasis === 'assisted') set.weight = 20;
    }
    state = reviseProgram(state, days, localDate());
    await load(state);
    const before = plan(await readState()), total = days => days.flatMap(day => day.items).flatMap(item => item.sets).length;
    await tab('plan');
    const open = async () => { await click('.plan-tools summary'); await click('[data-action=adjust-plan]'); };
    await open();
    assert.ok(await count('#adjust-changes .reply-change') > 5);
    await fill('#plan-adjust-form [name=percent]', '90');
    assert.equal(await evaluate("document.querySelector('#plan-adjust-form').elements.type.value"), 'weight');
    assert.match(await text('#adjust-changes'), /槓鈴臥推[^]*100 kg → 90 kg/);
    assert.doesNotMatch(await text('#adjust-changes'), /引體向上/);
    await screenshot('plan-adjust.png');
    await narrow(async lang => {
      assert.equal(await fits('dialog[open]'), true, lang);
      await click('dialog[open] .close'); await pageFits(lang); await open();
      await fill('#plan-adjust-form [name=percent]', '90');
    });
    await fill('#plan-adjust-form [name=percent]', '100');
    assert.equal(await evaluate("document.querySelector('#plan-adjust-form [type=submit]').hidden"), true);
    await fill('#plan-adjust-form [name=percent]', '90');
    await click('#plan-adjust-form [type=submit]'); await closed(); await idle();
    assert.equal((await readState()).currentProgramId, before.id, '還沒儲存');
    await click('[data-action=save-plan]'); await idle();
    let saved = plan(await readState());
    const loads = days => days.flatMap(day => day.items).filter(item => state.exercises.find(move => move.id === item.exerciseId).weightBasis === 'barbell').flatMap(item => item.sets.map(set => set.weight));
    assert.ok(loads(saved.days).every(weight => weight === 90));
    await open(); await click('#plan-adjust-form [type=submit]'); await closed();
    await click('[data-action=save-plan]'); await idle();
    saved = plan(await readState());
    assert.equal(total(saved.days), total(before.days) - before.days.flatMap(day => day.items).filter(item => item.sets.length > 1).length);
  }));

  await check('過去的訓練：依月份、訓練日、動作篩選，進出訓練後仍保留，可一鍵清除', () => fresh(async () => {
    const state = trainedState(0, 45);
    await load(state);
    await tab('history');
    await evaluate("document.querySelector('#history-list').open = true");
    const listed = () => count('#history-results .history-button');
    assert.equal(await listed(), 45);
    const month = state.sessions.at(-1).date.slice(0, 7), move = state.sessions[0].rows[0].exercise.id;
    await pick('[data-history-filter=month]', month);
    const inMonth = state.sessions.filter(session => session.date.startsWith(month));
    assert.equal(await listed(), inMonth.length);
    await pick('[data-history-filter=day]', await evaluate("document.querySelector('[data-history-filter=day]').options[1].value"));
    const first = inMonth.filter(session => session.day === 1);
    assert.equal(await listed(), first.length);
    await show('#history-list', 'history-filter.png');
    await narrow(pageFits);
    await click('#history-results .history-button'); await waitFor("document.querySelector('.session-card')");
    await click('[data-action=leave-session]'); await tab('history');
    assert.equal(await listed(), first.length);
    await click('[data-action=clear-history-filter]');
    assert.equal(await listed(), 45);
    await pick('[data-history-filter=move]', move);
    assert.equal(await listed(), state.sessions.filter(session => session.rows.some(row => row.exercise.id === move)).length);
  }));
}
