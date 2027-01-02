// 第二輪功能驗收：備用課表、目標重量。
import assert from 'node:assert/strict';
import { pageHelpers, featureFormat } from './browser-helpers.mjs';
import { trainedState } from './data-safety-browser.mjs';

export async function checkPlansAndTargets({ check, fresh, evaluate, send, click, fill, waitFor, readState, screenshot }) {
  const page = pageHelpers({ evaluate, send, click, waitFor });
  const { load, tab, idle, text, count, fits, moved, narrow } = page;
  const plan = state => state.programs.find(entry => entry.id === state.currentProgramId);
  const today = await page.today();

  await check('備用課表：複製、修改、換回、改名與刪除，兩份內容與下次訓練日各自獨立', () => fresh(async () => {
    const state = trainedState(0, 1), original = structuredClone(plan(state).days);
    await load(state);
    await tab('plan');
    assert.match(await text('.plan-choice'), /自訂/);
    await click('[data-action=choose-plan]'); await click('[data-action=new-plan]');
    assert.equal(await text('dialog[open] h2'), '新課表');
    await fill('#plan-name-form [name=name]', '出差（只有啞鈴）');
    await click('#plan-name-form [type=submit]');
    await waitFor("document.querySelector('.plan-choice')?.innerText.includes('出差')"); await idle();
    // 改成一天，原本那份不受影響。
    await evaluate("window.confirm = () => true");
    await evaluate("(() => { const select = document.querySelector('#day-count'); select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await click('[data-action=save-plan]'); await idle();
    let saved = await readState();
    assert.equal(plan(saved).days.length, 1);
    assert.equal(featureFormat(saved, 26), 26);
    await tab('training');
    assert.match(await text('.plan-name'), /出差/);
    await tab('plan'); await click('[data-action=choose-plan]');
    assert.equal(await count('dialog[open] .plan-remove'), 2);
    await screenshot('plan-list.png');
    await click('[data-action=switch-plan][data-id=plan-1]');
    await waitFor("document.querySelector('.plan-choice')?.innerText.includes('自訂')"); await idle();
    saved = await readState();
    assert.deepEqual(plan(saved).days, original);
    await tab('plan'); await click('[data-action=choose-plan]'); await click('[data-action=edit-plan-name][data-id=plan-2]');
    await fill('#plan-name-form [name=name]', '旅館'); await click('#plan-name-form [type=submit]');
    await waitFor("!document.querySelector('dialog[open]')"); await idle();
    await narrow(async lang => {
      assert.equal(await evaluate('scroller.scrollWidth <= innerWidth'), true, lang);
      await click('[data-action=choose-plan]'); assert.equal(await fits('dialog[open]'), true, lang);
      await click('dialog[open] [data-action=edit-plan-name][data-id=plan-2]'); assert.equal(await fits('dialog[open]'), true, lang);
      await click('dialog[open] .close');
    });
    await click('[data-action=choose-plan]'); await evaluate("window.confirm = text => { window.asked = text; return true; }");
    await click('[data-action=remove-plan][data-id=plan-2]');
    await waitFor("!document.querySelector('dialog[open]')"); await idle();
    assert.doesNotMatch(await evaluate('window.asked'), /改用/);
    saved = await readState();
    assert.deepEqual(saved.plans.filter(entry => !entry.deleted).map(entry => entry.id), ['plan-1']);
    assert.deepEqual(saved.sessions, state.sessions);
    // 只剩一份時沒有刪除鈕；刪正在用的會換到另一份。
    await click('[data-action=choose-plan]'); assert.equal(await count('.plan-remove'), 0);
    await click('[data-action=pick-template][data-id=beginner]'); await waitFor("document.querySelector('.plan-choice')?.innerText.includes('新手')"); await idle();
    await click('[data-action=choose-plan]'); await click('[data-action=remove-plan][data-id=plan-3]');
    await waitFor("document.querySelector('.plan-choice')?.innerText.includes('自訂')"); await idle();
    assert.match(await evaluate('window.asked'), /刪除「新手」[^]*刪除後改用「自訂」/);
    assert.deepEqual(plan(await readState()).days, original);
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
      assert.equal(await evaluate('scroller.scrollWidth <= innerWidth'), true, lang);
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
    await show('target-reached.png');
    assert.equal(await count('.chart-past-target'), 0);
    await set(90, 3);
    assert.equal(await count('.chart-target:not(.reached)'), 1);
    assert.equal(await evaluate("document.querySelector('.chart-past-target text').textContent"), '✓ 85');
    await show('target-past.png');
    await narrow(async lang => assert.equal(await evaluate('scroller.scrollWidth <= innerWidth'), true, lang));
    // 推估 PR 與總訓練量的圖不畫目標。
    await page.pick('[data-chart-metric]', 'estimate'); assert.equal(await count('.chart-past-target'), 0); await page.pick('[data-chart-metric]', 'highest');
    await click(button);
    assert.match(await text('.target-history'), /85 kg × 3/);
    await screenshot('target-next.png');
    await click('[data-action=remove-target]'); await waitFor("!document.querySelector('dialog[open]')"); await idle();
    const list = (await readState()).profile.liftTargets[id];
    assert.deepEqual(list.map(target => [target.weight, target.doneAt]), [[85, today]]);
    assert.equal(await count('.chart-target'), 0);
    assert.equal(await count('.chart-past-target'), 1);
  }));
}
