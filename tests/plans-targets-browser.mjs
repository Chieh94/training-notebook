// 第二輪功能驗收：備用課表、目標重量。
import assert from 'node:assert/strict';
import { trainedState } from './data-safety-browser.mjs';

export async function checkPlansAndTargets({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot }) {
  const load = async state => {
    await evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();await s.save(${JSON.stringify(state)});s.close()})()`);
    await send('Page.reload'); await waitFor("document.querySelector('.bottom-nav button.active')");
  };
  const tab = name => click(`[data-tab=${name}]`);
  const idle = () => evaluate("import('./src/app.mjs').then(app => app.whenIdle())");
  const text = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).innerText`);
  const count = selector => evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  const width = value => send('Emulation.setDeviceMetricsOverride', { width: value, height: 844, deviceScaleFactor: 1, mobile: true });
  const language = lang => evaluate(`import('./src/i18n.mjs').then(i18n => i18n.setLanguage('${lang}'))`);
  const fits = selector => evaluate(`(() => { const box = document.querySelector(${JSON.stringify(selector)}); return box.scrollWidth <= box.clientWidth; })()`);
  const plan = state => state.programs.find(entry => entry.id === state.currentProgramId);
  const today = await evaluate("import('./src/core.mjs').then(core => core.localDate())");
  const moved = days => evaluate(`import('./src/core.mjs').then(core => core.addDays('${today}', ${days}))`);
  const narrow = async inspect => {
    try {
      await width(320);
      for (const lang of ['en', 'ja', 'zh-Hant']) { await language(lang); await inspect(lang); }
    } finally { await width(390); }
  };

  await check('備用課表：複製、修改、換回、改名與刪除，兩份內容與下次訓練日各自獨立', () => fresh(async () => {
    const state = trainedState(0, 1), original = structuredClone(plan(state).days);
    await load(state);
    await tab('plan');
    assert.match(await text('.plan-choice'), /平常/);
    await click('[data-action=choose-plan]'); await click('[data-action=new-plan]');
    await fill('#plan-name-form [name=name]', '出差（只有啞鈴）');
    await click('#plan-name-form [type=submit]');
    await waitFor("document.querySelector('.plan-choice')?.innerText.includes('出差')"); await idle();
    // 改成一天，原本那份不受影響。
    await evaluate("window.confirm = () => true");
    await evaluate("(() => { const select = document.querySelector('#day-count'); select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await click('[data-action=save-plan]'); await idle();
    let saved = await readState();
    assert.equal(plan(saved).days.length, 1);
    assert.equal(saved.schemaVersion, 26);
    await tab('training');
    assert.match(await text('.plan-name'), /出差/);
    await tab('plan'); await click('[data-action=choose-plan]');
    assert.equal(await count('.plan-option'), 2);
    await screenshot('plan-list.png');
    await click('[data-action=switch-plan][data-id=plan-1]');
    await waitFor("document.querySelector('.plan-choice')?.innerText.includes('平常')"); await idle();
    saved = await readState();
    assert.deepEqual(plan(saved).days, original);
    await tab('plan'); await click('[data-action=choose-plan]'); await click('[data-action=edit-plan-name][data-id=plan-2]');
    await fill('#plan-name-form [name=name]', '旅館'); await click('#plan-name-form [type=submit]');
    await waitFor("!document.querySelector('dialog[open]')"); await idle();
    await narrow(async lang => {
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, lang);
      await click('[data-action=choose-plan]'); assert.equal(await fits('dialog[open]'), true, lang);
      await click('dialog[open] [data-action=edit-plan-name][data-id=plan-2]'); assert.equal(await fits('dialog[open]'), true, lang);
      await click('dialog[open] .close');
    });
    await click('[data-action=choose-plan]'); await click('[data-action=edit-plan-name][data-id=plan-2]'); await click('[data-action=remove-plan]');
    await waitFor("!document.querySelector('dialog[open]')"); await idle();
    saved = await readState();
    assert.deepEqual(saved.plans.filter(entry => !entry.deleted).map(entry => entry.id), ['plan-1']);
    assert.deepEqual(saved.sessions, state.sessions);
  }));

  await check('備用課表：有未儲存的修改時先問，取消就留在原本那份', () => fresh(async () => {
    const state = await evaluate(`import('./src/plan-switch.mjs').then(plans => plans.copyPlan(${JSON.stringify(trainedState(0, 1))}, '出差', '${today}'))`);
    await load(state);
    await tab('plan'); await click('[data-action=add-set]');
    await evaluate('window.asked = 0; window.confirm = () => { window.asked++; return false; }');
    await click('[data-action=choose-plan]'); await click('[data-action=switch-plan]');
    assert.equal(await evaluate('window.asked'), 1);
    await idle();
    assert.equal((await readState()).currentProgramId, state.currentProgramId);
    await click('dialog[open] .close');
    assert.equal(await evaluate("document.querySelector('.plan-save').hidden"), false);
  }));

  await check('目標重量：虛線在目標高度，達成後變淺綠並打勾，可填下一個；三語與 320 寬不溢出', () => fresh(async () => {
    const state = trainedState(0, 1), source = state.sessions[0];
    const id = source.rows.find(row => row.confirmed && row.exercise.weightBasis === 'barbell').exercise.id;
    const lift = (session, weight, value) => {
      for (const row of session.rows) if (row.exercise.id === id && row.confirmed) {
        Object.assign(row.actual, { weight, value });
        row.weightInterpretation = { loadKind: 'weighted', effectiveWeight: weight };
      }
    };
    const weights = [70, 72.5, 75, 77.5], dates = [];
    for (let index = 0; index < weights.length; index++) dates.push(await moved(-7 * (weights.length - index)));
    state.sessions = weights.map((weight, index) => {
      const session = { ...structuredClone(source), id: `goal-${index}`, date: dates[index], ended: true };
      lift(session, weight, 5);
      return session;
    });
    state.progress = { lastDay: source.day, lastSessionId: 'goal-3' };
    for (const program of state.programs) program.effectiveDate = dates[0];
    state.profile.historyChartIds = [id];
    await load(state);
    await tab('history');
    const button = '[data-action=edit-target]', set = async (weight, value) => {
      await click(button); await fill('#target-form [name=weight]', String(weight)); await fill('#target-form [name=value]', String(value));
      await click('#target-form [type=submit]'); await waitFor("!document.querySelector('dialog[open]')"); await idle();
    };
    assert.equal(await count('.chart-target'), 0);
    await set(85, 3);
    assert.equal(await count('.chart-target:not(.reached)'), 1);
    assert.match(await text('.target-row'), /目標 85 kg × 3[^]*77\.5 kg/);
    const show = async name => { await evaluate("document.querySelector('.history-chart').scrollIntoView()"); await screenshot(name); };
    await show('target.png');
    await narrow(async lang => {
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, lang);
      await click(button); assert.equal(await fits('dialog[open]'), true, lang); await click('dialog[open] .close');
    });
    // 今天做到了。
    const done = await readState(), last = { ...structuredClone(done.sessions.at(-1)), id: 'goal-done', date: today };
    lift(last, 85, 3);
    done.sessions.push(last); done.progress = { lastDay: last.day, lastSessionId: last.id };
    await load(done);
    await tab('history');
    assert.equal(await count('.chart-target.reached'), 1);
    assert.match(await evaluate("document.querySelector('.chart-target text').textContent"), /✓ 目標 85 kg × 3/);
    assert.match(await text(button), /填下一個目標/);
    assert.match(await text('.review-target'), /✓ 目標 85 kg × 3/);
    await show('target-reached.png');
    await set(90, 3);
    assert.equal(await count('.chart-target:not(.reached)'), 1);
    await click(button);
    assert.match(await text('.target-history'), /85 kg × 3/);
    await screenshot('target-next.png');
    await click('[data-action=remove-target]'); await waitFor("!document.querySelector('dialog[open]')"); await idle();
    const list = (await readState()).profile.liftTargets[id];
    assert.deepEqual(list.map(target => [target.weight, target.doneAt]), [[85, today]]);
    assert.equal(await count('.chart-target'), 0);
  }));
}
