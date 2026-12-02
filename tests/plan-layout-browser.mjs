import assert from 'node:assert/strict';
import { createState, currentProgram, reviseProgram } from '../src/core.mjs';
import { abortNextDocumentWrite } from './shortcut-settings-browser.mjs';

export async function checkPlanLayout({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot }) {
  const stored = await readState();
  const fixture = createState('2026-11-23');
  const days = currentProgram(fixture).days;
  const load = async state => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(state)}); } finally { store.close(); }
    })()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
  };
  const selectItem = id => `[data-item="${id}"]`;
  const moveNamed = name => fixture.exercises.find(move => move.name === name);
  const addMove = async (query, name) => {
    await click('[data-action=choose-plan-exercise]');
    assert.equal(await evaluate("document.querySelector('#page-title').textContent"), '選擇動作');
    assert.equal(await evaluate("document.querySelector('#page-action').textContent"), '取消');
    await fill('#exercise-search', query);
    await click(`[data-action=pick-exercise][data-id="${moveNamed(name).id}"]`);
    assert.equal(await evaluate("document.activeElement.querySelector('h3')?.textContent"), name);
    return evaluate('document.activeElement.dataset.item');
  };
  const mobile = async width => send('Emulation.setDeviceMetricsOverride', { width, height:844, deviceScaleFactor:1, mobile:true });
  await check('§17.9 預設十一列表格高度、欄位讀屏名稱、固定儲存與兩種手機寬度', async () => {
    await mobile(390);
    await load(fixture); await click('[data-tab=plan]');
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), true);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.plan-item'), c => c.querySelectorAll('.set-editor').length)"), [4,2,2,3]);
    assert.equal(await evaluate("document.querySelector('[data-plan-field=value]').labels[0].textContent"), '低背槓深蹲 第 1 組 目標次數');
    assert.equal(await evaluate("document.querySelectorAll('.set-editor').length"), 11);
    if (await evaluate("!document.querySelector('#rest-bar').hidden")) {
      assert.equal(await evaluate("document.querySelector('.plan-save').getBoundingClientRect().bottom <= document.querySelector('#rest-bar').getBoundingClientRect().top"), true);
      await click('[data-action=skip-rest]');
    }
    const height = await evaluate('document.documentElement.scrollHeight');
    assert.ok(height <= 3337 / 2, `完整頁面高 ${height}px；v7.2 在同一份預設課表為 3337px`);
    assert.equal(await evaluate("Math.abs(document.querySelector('.plan-save').getBoundingClientRect().bottom - document.querySelector('.bottom-nav').getBoundingClientRect().top) < 2"), true);
    assert.equal(await evaluate("document.querySelector('.plan-save button').offsetWidth === document.querySelector('.plan-item').offsetWidth"), true);
    await screenshot('mobile-redesigned-plan.png');
    for (const width of [320,390]) {
      await mobile(width);
      assert.equal(await evaluate(`document.documentElement.scrollWidth === innerWidth &&
        [...document.querySelectorAll('.set-editor')].every(row => {
          const bounds = row.closest('.plan-item').getBoundingClientRect();
          const cells = [...row.children].map(cell => cell.getBoundingClientRect());
          return cells.every(cell => cell.left >= bounds.left && cell.right <= bounds.right &&
            Math.abs((cell.top + cell.bottom) / 2 - (cells[0].top + cells[0].bottom) / 2) < 1);
        })`), true);
    }
  });
  await check('§17.9 天數只裁草稿，五日頁籤、動作選單與快速組數逐欄儲存', async () => {
    await fill('#day-count', 2); await click('[data-tab=history]');
    assert.equal(currentProgram(await readState()).days.length, 4);
    await load(fixture); await click('[data-tab=plan]');
    await fill('#day-count', 5);
    await click('[data-action=select-plan-day][data-day="5"]');
    assert.equal(await evaluate("document.querySelector('.day-tabs .selected').textContent"), '訓練五');
    assert.equal(await evaluate("document.querySelectorAll('.plan-grid').length"), 0);
    await click('[data-action=select-plan-day][data-day="1"]');
    const first = selectItem(days[0].items[0].id), second = selectItem(days[0].items[1].id);
    assert.equal(await evaluate(`document.querySelector('${first} [data-direction="-1"]')`), null);
    assert.equal(await evaluate(`document.querySelector('${selectItem(days[0].items.at(-1).id)} [data-direction="1"]')`), null);
    await click(second + ' summary'); await click(second + ' [data-direction="-1"]');
    assert.equal(await evaluate("document.querySelector('.plan-item').dataset.item"), days[0].items[1].id);
    await click(first + ' [data-action=quick-sets][data-count="4"]');
    assert.equal(await evaluate(`document.querySelectorAll('${first} .set-editor').length`), 8);
    await fill(first + ' [data-plan-field=rpe]', 9);
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), false);
    await click('[data-action=save-plan]'); await saved();
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), true);
    const after = await readState(), actual = currentProgram(after);
    const expected = structuredClone(days);
    expected.push({ day:5, items:[] });
    const items = expected[0].items;
    [items[0],items[1]] = [items[1],items[0]];
    items[1].sets[0].rpe = 9;
    const newSets = actual.days[0].items[1].sets.slice(4);
    assert.equal(new Set(newSets.map(set => set.id)).size, 4);
    items[1].sets.push(...newSets.map(set => ({ id:set.id, value:4, weight:null, rpe:null, warmup:false })));
    assert.deepEqual(actual.days, currentProgram(reviseProgram(fixture, expected, actual.effectiveDate)).days);
  });
  await check('§17.9 既有動作沿用 id、無重量的秒數表頭、次數與 RPE 等欄跨卡對齊', async () => {
    await load(fixture); await click('[data-tab=plan]');
    const row = await addMove('划船', '胸靠划船');
    const bench = await addMove('臥推', '槓鈴臥推');
    await click(selectItem(bench) + ' [data-action=add-set]');
    const plank = await addMove('棒式', '棒式');
    await click(selectItem(plank) + ' [data-action=add-set]');
    assert.equal(await evaluate(`document.querySelector('${selectItem(plank)} .plan-grid-head').innerText.replace(/\\s+/g,'')`), '組秒RPE');
    assert.equal(await evaluate(`document.querySelector('${selectItem(plank)} [data-plan-field=weight]')`), null);
    const coords = selector => evaluate(`['[data-plan-field=value]','[data-plan-field=rpe]','[data-action=remove-set]'].map(s =>
      document.querySelector(${JSON.stringify(selector)}+' '+s).getBoundingClientRect().x)`);
    const expected = await coords(selectItem(bench));
    assert.deepEqual(await coords(selectItem(days[0].items[3].id)), expected);
    assert.deepEqual(await coords(selectItem(plank)), expected);
    await click('[data-action=save-plan]'); await saved();
    const after = await readState();
    assert.equal(currentProgram(after).days[0].items.find(item => item.id === row).exerciseId, moveNamed('胸靠划船').id);
    assert.deepEqual(after.exercises, fixture.exercises);
  });
  await check('§18 課表短欄名、左右共用與自訂快捷三語在 390 px 保留數字欄寬', async () => {
    const state = structuredClone(fixture);
    const items = currentProgram(state).days[0].items;
    [items[1], items[2]] = [items[2], items[1]];
    for (const set of items[0].sets) set.weight = 80;
    for (const set of items[1].sets) set.weight = 16;
    await mobile(390);
    await load(state);
    await click('[data-tab=plan]');
    for (const [lang, title, sides, custom] of [
      ['en', 'Bar kg', 'Both sides', 'Custom…'], ['ja', 'バー kg', '左右共通', 'カスタム…'], ['zh-Hant', '槓鈴 kg', '左右共用', '自訂…'],
    ]) {
      await evaluate(`import('./src/i18n.mjs').then(m => m.setLanguage('${lang}'))`);
      assert.equal(await evaluate("document.querySelector('.plan-grid-head').children[2].textContent"), title);
      assert.equal(await evaluate("document.querySelector('.shared-sides').parentElement.textContent"), '1 ' + sides);
      assert.equal(await evaluate("document.querySelector('[data-action=custom-sets]').textContent"), custom);
      assert.equal(await evaluate("document.querySelector('.plan-item-title small')"), null);
      assert.equal(await evaluate(`document.documentElement.scrollWidth === innerWidth && [...document.querySelectorAll('.set-editor input')]
        .every(input => input.offsetWidth >= 40 && input.getBoundingClientRect().right < innerWidth)`), true);
    }
    await screenshot('v74-plan.png');
  });
  await check('§18 正式組舊重量可清空，熱身組只保留原資料且不觸發提示', async () => {
    const state = structuredClone(fixture);
    const item = currentProgram(state).days[0].items[3];
    item.exerciseId = moveNamed('棒式').id;
    item.sets[0].weight = 12;
    item.sets.push({ ...item.sets[0], id: 'old-warmup', warmup: true, weight: 15 });
    await load(state); await click('[data-tab=plan]');
    const card = selectItem(item.id);
    assert.equal(await evaluate(`document.querySelectorAll('${card} [data-plan-field=weight]').length`), 1);
    assert.equal(await evaluate(`document.querySelector('${card} .old-weight-hint').hidden`), false);
    assert.doesNotMatch(await evaluate(`document.querySelector('${card}').innerText`), /15 kg/);
    await fill(card + ' [data-plan-field=weight]', '');
    assert.equal(await evaluate(`document.querySelector('${card} .old-weight-hint').hidden`), true);
    await click('[data-action=save-plan]'); await saved();
    const sets = currentProgram(await readState()).days[0].items[3].sets;
    assert.equal(sets[0].weight, null);
    assert.equal(sets.at(-1).weight, 15);
    assert.equal(await evaluate(`document.querySelector('${card} .old-weight-hint')`), null);
    assert.equal(await evaluate(`document.querySelector('${card} [data-action=custom-sets]')`), null);
  });
  await check('§18 課表動作設定提示一次，四天共用改動，訓練快照維持原口徑', async () => {
    const state = structuredClone(fixture);
    const row = moveNamed('單手啞鈴划船');
    state.exercises.push({ ...row, id: 'other-row-with-same-name' });
    for (const day of currentProgram(state).days) day.items[0].exerciseId = row.id;
    await load(state); await evaluate("document.querySelector('#start-form').requestSubmit()");
    await click('[data-action=confirm-row]'); await saved();
    await click('[data-tab=plan]');
    await click('.plan-menu summary'); await click('[data-action=plan-exercise-settings]');
    await fill('#exercise-form [name=weightBasis]', 'machine');
    await evaluate("window.planPrompts = []; window.confirm = message => { window.planPrompts.push(message); return true; }");
    await click('#exercise-form [type=submit]'); await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.deepEqual(await evaluate('window.planPrompts'), ['會套用到所有訓練日的這個動作與之後的新訓練，舊紀錄不變。']);
    for (const day of currentProgram(state).days) {
      await click(`[data-action=select-plan-day][data-day="${day.day}"]`);
      assert.equal(await evaluate("document.querySelector('.plan-grid-head').children[2].textContent"), '器械 kg');
    }
    assert.equal((await readState()).sessions[0].plannedItems[0].exercise.weightBasis, 'dumbbell');
    assert.equal((await readState()).exercises.find(move => move.id === 'other-row-with-same-name').weightBasis, 'dumbbell');
    await click('[data-tab=training]');
    assert.equal(await evaluate("document.querySelector('.set-columns .col-weight').textContent"), '單顆 kg');
  });
  await check('§18 有負數的草稿拒改槓鈴，純計時選單排除輔助和負重', async () => {
    const state = structuredClone(fixture);
    state.exercises[0].weightBasis = 'added';
    await load(state); await click('[data-tab=plan]');
    await fill('[data-plan-field=weight]', -12);
    await click('.plan-menu summary'); await click('[data-action=plan-exercise-settings]');
    await fill('#exercise-form [name=weightBasis]', 'barbell');
    await click('#exercise-form [type=submit]');
    assert.match(await evaluate("document.querySelector('#exercise-form [role=alert]').textContent"), /負數/);
    assert.equal((await readState()).exercises[0].weightBasis, 'added');
    await fill('#exercise-form [name=weightBasis]', 'assisted');
    await fill('#exercise-form [name=mode]', 'time');
    assert.equal(await evaluate("document.querySelector('#exercise-form [name=weightBasis]').value"), 'bodyweight');
    assert.equal(await evaluate("document.querySelector('#exercise-form option:is([value=assisted],[value=weighted])')"), null);
    await click('#exercise-dialog [data-action=close-dialog]');
    assert.equal(await evaluate("document.querySelector('[data-plan-field=weight]').value"), '-12');
    await fill('[data-plan-field=weight]', '');
    await click('.plan-menu summary'); await click('[data-action=plan-exercise-settings]');
    await fill('#exercise-form [name=weightBasis]', 'machine');
    await abortNextDocumentWrite(evaluate);
    await click('#exercise-form [type=submit]');
    await waitFor("!document.querySelector('#exercise-form [data-dialog-error]').hidden");
    await click('#exercise-dialog [data-action=close-dialog]');
    await click('[data-action=select-plan-day][data-day="1"]');
    assert.equal(await evaluate("document.querySelector('.plan-grid-head').children[2].textContent"), '額外 kg');
    await click('.plan-menu summary'); await click('[data-action=plan-exercise-settings]');
    await fill('#exercise-form [name=weightBasis]', 'machine');
    await click('#exercise-form [type=submit]'); await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.equal((await readState()).exercises[0].weightBasis, 'machine');
  });
  await check('§18 訓練偏好可刪增、去重與儲存；課表一次追加或收藏，保留正式組空白重量與 RPE', async () => {
    await load(fixture);
    const preferences = async () => { await click('[data-tab=profile]'); await waitFor("document.querySelector('[data-section=preferences]')"); await click('[data-section=preferences]'); };
    const enter = async (sets, reps) => {
      await fill('#preset-form [name=sets]', sets); await fill('#preset-form [name=reps]', reps);
    };
    const submit = async () => { await click('#preset-form [type=submit]'); await waitFor("!document.querySelector('#exercise-dialog').open"); };
    await preferences();
    await click('[data-action=add-preset]'); await enter(11, 0);
    assert.equal(await evaluate("document.querySelector('#preset-form').checkValidity()"), false);
    await enter(4, 8); await submit();
    await click('[data-action=add-preset]'); await enter(4, 8); await submit();
    assert.equal(await evaluate("document.querySelectorAll('.preset-row').length"), 4);
    await click('#profile-form [type=submit]'); await saved();
    assert.deepEqual((await readState()).profile.setPresets, [...fixture.profile.setPresets, { sets:4, reps:8 }]);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')"); await preferences();
    await screenshot('v74-presets.png');
    await click('.preset-row[data-sets="4"][data-reps="4"] [data-action=remove-preset]');
    await click('#profile-form [type=submit]'); await saved();
    await click('[data-tab=plan]');
    const card = selectItem(days[0].items[0].id);
    const custom = card + ' [data-action=custom-sets]';
    await click(custom); await enter(2, 12); await submit();
    assert.equal(await evaluate(`document.querySelectorAll('${card} .set-editor').length`), 6);
    assert.equal(await evaluate(`document.querySelector('${card} [data-action=quick-sets][data-value="12"]')`), null);
    assert.deepEqual(currentProgram(await readState()).days, days);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')"); await click('[data-tab=plan]');
    assert.equal(await evaluate(`document.querySelectorAll('${card} .set-editor').length`), 4);
    await click(custom); await enter(2, 12); await click('#preset-form [name=favorite]'); await submit();
    assert.deepEqual((await readState()).profile.setPresets.at(-1), { sets:2, reps:12 });
    assert.deepEqual(currentProgram(await readState()).days, days);
    await click('[data-action=save-plan]'); await saved();
    const appended = currentProgram(await readState()).days[0].items[0].sets.slice(4);
    assert.deepEqual(appended, appended.map(set => ({ id:set.id, value:12, weight:null, rpe:null, warmup:false })));
    assert.equal(appended.length, 2);
  });
  await load(stored);
}
