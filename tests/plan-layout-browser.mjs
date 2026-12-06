import assert from 'node:assert/strict';
import { currentProgram, reviseProgram } from '../src/core.mjs';
import { legacyState } from './fixtures.mjs';
import { abortNextDocumentWrite } from './shortcut-settings-browser.mjs';

export async function checkPlanLayout({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot, openSetting }) {
  const stored = await readState();
  const fixture = legacyState('2026-11-23');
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
  await check('P151 課表沒有目標 RPE，390 px 無水平捲動，儲存只清空新版本各天的 RPE', async () => {
    const legacy = structuredClone(fixture);
    const oldProgram = currentProgram(legacy);
    for (const day of oldProgram.days) for (const item of day.items) for (const set of item.sets) set.rpe = 8;
    oldProgram.days[0].items[0].sets.forEach(set => { set.weight = 80; });
    await mobile(390);
    await load(legacy);
    await click('[data-tab=plan]');
    assert.equal(await evaluate("document.querySelector('[data-plan-field=rpe]')"), null);
    assert.doesNotMatch(await evaluate("document.querySelector('main').innerText"), /RPE/i);
    assert.deepEqual(await evaluate('[document.documentElement.scrollWidth, innerWidth, innerHeight]'), [390, 390, 844]);
    await screenshot('rpe51-plan.png');
    await click('[data-action=save-plan]'); await saved();
    const after = await readState();
    assert.deepEqual(after.programs.find(program => program.id === oldProgram.id), oldProgram);
    const current = currentProgram(after);
    assert.notEqual(current.id, oldProgram.id);
    assert.ok(current.days.every(day => day.items.every(item => item.sets.every(set => set.rpe === null))));
  });
  await check('§17.9 舊版十一列表格高度、欄位讀屏名稱、固定儲存與兩種手機寬度', async () => {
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
  await check('390×844 課表輸入期間儲存列隨頁面捲動，鍵盤收起後恢復固定', async () => {
    await mobile(390);
    await load(fixture); await click('[data-tab=plan]');
    await evaluate("document.querySelector('[data-plan-field=value]').focus({preventScroll:true})");
    assert.ok(await evaluate("parseFloat(getComputedStyle(document.activeElement).fontSize) >= 16"));
    await fill('[data-plan-field=value]', 13);
    const footerTop = () => evaluate("document.querySelector('.plan-save').getBoundingClientRect().top + scrollY");
    const pinned = () => evaluate("Math.abs(document.querySelector('.plan-save').getBoundingClientRect().bottom - document.querySelector('.bottom-nav').getBoundingClientRect().top) < 2");
    assert.equal(await pinned(), true);
    try {
      await evaluate(`Object.defineProperty(visualViewport, 'height', {configurable:true, value:465});
        visualViewport.dispatchEvent(new Event('resize'))`);
      assert.equal(await evaluate("getComputedStyle(document.querySelector('.plan-save')).position"), 'static');
      const start = await footerTop();
      for (const [offset, scroll] of [[84,180],[35,320],[0,110]]) {
        await evaluate(`Object.defineProperty(visualViewport, 'offsetTop', {configurable:true, value:${offset}});
          window.scrollTo(0,${scroll}); visualViewport.dispatchEvent(new Event('scroll'))`);
        assert.equal(await evaluate('scrollY'), scroll);
        assert.ok(Math.abs(await footerTop() - start) <= 1);
      }
      await evaluate("window.scrollBy(0, document.querySelector('.plan-save').getBoundingClientRect().bottom - visualViewport.height + 15)");
      const point = await evaluate(`(() => {
        const button = document.querySelector('[data-action=save-plan]');
        const {left,top,width,height} = button.getBoundingClientRect();
        const x = left+width/2, y = top+height/2;
        return {x,y,visible:y < visualViewport.height && document.elementFromPoint(x,y) === button};
      })()`);
      assert.equal(point.visible, true);
      await send('Input.dispatchMouseEvent', {type:'mousePressed', button:'left', clickCount:1, x:point.x,y:point.y});
      await send('Input.dispatchMouseEvent', {type:'mouseReleased', button:'left', clickCount:1, x:point.x,y:point.y});
      await saved();
      assert.equal(currentProgram(await readState()).days[0].items[0].sets[0].value, 13);
    } finally {
      await evaluate("delete visualViewport.height; delete visualViewport.offsetTop; visualViewport.dispatchEvent(new Event('resize'))");
    }
    assert.equal(await pinned(), true);
    await load(fixture); await click('[data-tab=plan]');
  });
  await check('§17.9 天數只裁草稿，五日頁籤、動作選單與逐組增刪儲存', async () => {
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
    assert.equal(await evaluate("document.querySelector('[data-action=quick-sets], [data-action=custom-sets]')"), null);
    await click(first + ' [data-action=add-set]');
    await click(first + ' [data-action=add-set]');
    const newRows = await evaluate(`Array.from(document.querySelectorAll('${first} .set-editor'), row => row.dataset.set).slice(-2)`);
    assert.notEqual(newRows[0], newRows[1]);
    await click(`${first} [data-set="${newRows[1]}"] [data-action=remove-set]`);
    assert.equal(await evaluate(`document.querySelectorAll('${first} .set-editor').length`), 5);
    await fill(`${first} [data-set="${newRows[0]}"] [data-plan-field=value]`, 4);
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), false);
    await click('[data-action=save-plan]'); await saved();
    assert.equal(await evaluate("document.querySelector('.unsaved-note').hidden"), true);
    const after = await readState(), actual = currentProgram(after);
    const expected = structuredClone(days);
    expected.push({ day:5, items:[] });
    const items = expected[0].items;
    [items[0],items[1]] = [items[1],items[0]];
    const newSets = actual.days[0].items[1].sets.slice(4);
    assert.equal(newSets.length, 1);
    items[1].sets.push(...newSets.map(set => ({ id:set.id, value:4, weight:null, rpe:null, warmup:false })));
    assert.deepEqual(actual.days, currentProgram(reviseProgram(fixture, expected, actual.effectiveDate)).days);
  });
  await check('§17.9 既有動作沿用 id、無重量的秒數表頭、主要數值與刪組欄跨卡對齊', async () => {
    await load(fixture); await click('[data-tab=plan]');
    const row = await addMove('划船', '胸靠划船');
    const bench = await addMove('臥推', '槓鈴臥推');
    await click(selectItem(bench) + ' [data-action=add-set]');
    const plank = await addMove('棒式', '棒式');
    await click(selectItem(plank) + ' [data-action=add-set]');
    assert.equal(await evaluate(`document.querySelector('${selectItem(plank)} .plan-grid-head').innerText.replace(/\\s+/g,'')`), '組秒');
    assert.equal(await evaluate(`document.querySelector('${selectItem(plank)} [data-plan-field=weight]')`), null);
    const coords = selector => evaluate(`['[data-plan-field=value]','[data-action=remove-set]'].map(s =>
      document.querySelector(${JSON.stringify(selector)}+' '+s).getBoundingClientRect().x)`);
    const expected = await coords(selectItem(bench));
    assert.deepEqual(await coords(selectItem(days[0].items[3].id)), expected);
    assert.deepEqual(await coords(selectItem(plank)), expected);
    await click('[data-action=save-plan]'); await saved();
    const after = await readState();
    assert.equal(currentProgram(after).days[0].items.find(item => item.id === row).exerciseId, moveNamed('胸靠划船').id);
    assert.deepEqual(after.exercises, fixture.exercises);
  });
  await check('§18 課表短欄名與左右共用三語在 390 px 保留數字欄寬', async () => {
    const state = structuredClone(fixture);
    const items = currentProgram(state).days[0].items;
    [items[1], items[2]] = [items[2], items[1]];
    for (const set of items[0].sets) set.weight = 80;
    for (const set of items[1].sets) set.weight = 16;
    await mobile(390);
    await load(state);
    await click('[data-tab=plan]');
    for (const [lang, title, sides] of [
      ['en', 'Bar kg', 'Both sides'], ['ja', 'バー kg', '左右共通'], ['zh-Hant', '槓鈴 kg', '左右共用'],
    ]) {
      await evaluate(`import('./src/i18n.mjs').then(m => m.setLanguage('${lang}'))`);
      assert.equal(await evaluate("document.querySelector('.plan-grid-head').children[2].textContent"), title);
      assert.equal(await evaluate("document.querySelector('.shared-sides').parentElement.textContent"), '1 ' + sides);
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
  await check('上斜啞鈴臥推依分區編輯單顆重量，課表草稿、存檔與重新開啟可往返磅數', async () => {
    const state = structuredClone(fixture);
    const move = state.exercises.find(move => move.name === '上斜啞鈴臥推');
    const item = currentProgram(state).days[0].items[0];
    item.exerciseId = move.id;
    item.sets[0].weight = 11.34;
    item.sets[1].weight = 16.123;
    item.sets.push({ ...item.sets[0], id:'incline-warmup', weight:4.54, warmup:true });
    await load(state); await click('[data-tab=plan]');
    const card = selectItem(item.id);
    const weight = card + ' [data-plan-field=weight]';
    const value = () => evaluate(`document.querySelector('${weight}').value`);
    const header = () => evaluate(`document.querySelector('${card} .plan-grid-head').children[2].textContent`);
    assert.equal(await header(), '單顆 lb');
    assert.equal(await value(), '25');
    assert.match(await evaluate(`document.querySelector('${weight}').labels[0].textContent`), /目標重量 lb/);
    assert.match(await evaluate(`document.querySelector('${card} .hint').textContent`), /10 lb/);
    await fill(weight, 27.01);
    await click('#plan-export summary');
    await waitFor("document.querySelector('#plan-markdown').value.includes('27.01 lb')");
    await click('[data-action=save-plan]'); await saved();
    const savedSets = currentProgram(await readState()).days[0].items[0].sets;
    assert.equal(savedSets[0].weight, 12.25);
    assert.equal(savedSets[0].weightLb, 27.01);
    assert.equal(savedSets[1].weight, 16.123);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=plan]');
    assert.equal(await value(), '27.01');
    await click(card + ' .plan-menu summary'); await click(card + ' [data-action=plan-exercise-settings]');
    await fill('#exercise-form [name=equipmentZone]', 'kg');
    await evaluate('window.confirm = () => true');
    await click('#exercise-form [type=submit]'); await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.equal(await header(), '單顆 kg');
    assert.equal(await value(), '12.25');
    // 同一公斤值也可明確改用公斤輸入。
    await fill(weight, 12.25);
    await click('[data-action=save-plan]'); await saved();
    const kgSet = currentProgram(await readState()).days[0].items[0].sets[0];
    assert.equal(kgSet.weight, 12.25);
    assert.equal(kgSet.weightLb, undefined);
  });
  await check('P178 器械可先保存 lb 及原生級距，課表與當次輸入保留原始磅數', async () => {
    const state = structuredClone(fixture);
    const item = currentProgram(state).days[0].items[0];
    item.exerciseId = moveNamed('腿彎舉').id;
    await load(state); await click('[data-tab=plan]');
    const card = selectItem(item.id);
    await click(card + ' .plan-menu summary'); await click(card + ' [data-action=plan-exercise-settings]');
    await fill('#exercise-form [name=machineUnit]', 'lb');
    await fill('#exercise-form [name=machineStep]', 5);
    await evaluate('window.confirm = () => true');
    await click('#exercise-form [type=submit]'); await waitFor("!document.querySelector('#exercise-dialog').open");
    const configured = await readState();
    assert.equal(configured.schemaVersion, 10);
    assert.equal(currentProgram(configured).progressionDefaults, undefined);
    assert.equal(configured.exercises.find(move => move.id === item.exerciseId).machineStep, 5);
    assert.equal(await evaluate(`document.querySelector('${card} .plan-grid-head').children[2].textContent`), '器械 lb');
    await fill(card + ' [data-plan-field=weight]', 16.35);
    await click('[data-action=save-plan]'); await saved();
    await click('[data-tab=training]');
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    const row = `[data-item-id="${item.id}"] [data-row]`;
    assert.equal(await evaluate(`document.querySelector('${row} [data-actual=weight]').value`), '16.35');
    await fill(row + ' [data-actual=weight]', 12.25);
    await click(row + ' [data-action=confirm-row]'); await saved();
    const session = (await readState()).sessions.at(-1);
    assert.equal(session.rows[0].target.weightLb, 16.35);
    assert.equal(session.rows[0].actual.weightLb, 12.25);
    assert.equal(session.rows[0].actual.weight, 5.56);
    await openSetting('ai');
    await fill('#week-date', session.date);
    assert.match(await evaluate("document.querySelector('#weekly-markdown').value"), /16\.35 lb[^\n]+12\.25 lb/);
    await openSetting('backups');
    await evaluate(`(async () => {
      const storage = await import('./src/storage.mjs');
      const store = await storage.openStore();
      try {
        const file = new File([storage.exportJSON(await store.load())], 'pounds.json', { type: 'application/json' });
        const transfer = new DataTransfer();
        transfer.items.add(file);
        const form = document.querySelector('#import-form');
        form.elements.backup.files = transfer.files;
        form.requestSubmit();
      } finally { store.close(); }
    })()`);
    await waitFor("document.querySelector('#notice').textContent.includes('匯入完成')");
    const restored = await readState();
    assert.deepEqual(restored.sessions.at(-1), session);
    assert.equal(restored.schemaVersion, 10);
    assert.equal(currentProgram(restored).progressionDefaults, undefined);
  });
  await check('自訂與手輸磅數可區分同一公斤值，移除器材後歷史補改與帶入上次沿用原數字', async () => {
    const state = structuredClone(fixture);
    const move = state.exercises.find(entry => entry.name === '上斜啞鈴臥推');
    const item = currentProgram(state).days[0].items[0];
    item.exerciseId = move.id;
    move.restSeconds = 0;
    state.profile.equipmentZones = { lb:[27, 27.01] };
    await load(state);
    const start = async () => {
      await fill('#start-form [name=day]', 1);
      await evaluate("document.querySelector('#start-form').requestSubmit()");
    };
    const card = `[data-item-id="${item.id}"]`;
    const rows = async () => evaluate(`Array.from(document.querySelectorAll('${card} [data-row]'), row => '[data-row="' + row.dataset.row + '"]')`);
    const pick = ' [data-action=open-dumbbell]';
    const confirm = ' [data-action=confirm-row]';
    const text = selector => evaluate(`document.querySelector('${selector}').textContent.trim()`);
    await start();
    const [first, second] = await rows();
    await click(first + pick);
    await click('#dumbbell-picker [data-weight="27.01"]');
    await waitFor("!document.querySelector('#dumbbell-picker').open");
    await click(first + confirm); await saved();
    await click(second + pick);
    await click('#dumbbell-picker [data-action=manual-dumbbell]');
    await fill(second + ' [data-actual=weight]', 27.005);
    await click(second + confirm); await saved();
    assert.equal(await text(first + pick), '27.01 lb');
    assert.equal(await text(second + pick), '27.005 lb');
    const entries = (await readState()).sessions[0].rows.filter(row => row.itemId === item.id);
    assert.deepEqual(entries.slice(0,2).map(({actual}) => [actual.weight, actual.weightLb]), [[12.25, 27.01], [12.25, 27.005]]);
    await click('[data-action=end-session]'); await waitFor("document.querySelector('#session-summary').open");
    await click('[data-action=close-summary]');
    await waitFor("!document.querySelector('#session-summary').open");
    await openSetting('equipment');
    await click('[data-dumbbell-zone=lb] [data-weight="27.01"]');
    await click('#profile-form [type=submit]'); await saved();
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=history]'); await click('[data-action=open-history-ai]');
    const report = await evaluate("document.querySelector('#weekly-markdown').value");
    assert.match(report, /27\.01 lb/); assert.match(report, /27\.005 lb/);
    await click('#settings-back'); await click('#history-list > summary'); await click('#history-list [data-action=open-session]');
    await fill(second + ' [data-actual=weight]', 27.014); await saved();
    await click('[data-action=leave-session]'); await start();
    const [, next] = await rows();
    assert.match(await text(next + ' [data-action=use-previous]'), /27\.014 lb/);
    await click(next + ' [data-action=use-previous]');
    assert.equal(await text(next + pick), '27.014 lb');
    await click(next + confirm); await saved();
    const copied = (await readState()).sessions.at(-1).rows.filter(row => row.itemId === item.id)[1];
    assert.deepEqual([copied.actual.weight, copied.actual.weightLb], [12.25, 27.014]);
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
    assert.deepEqual(await evaluate('window.planPrompts'), ['要更新這個動作的共用設定嗎？各訓練日會沿用新設定，已在課表卡上指定的器材或休息時間優先。']);
    for (const day of currentProgram(state).days) {
      await click(`[data-action=select-plan-day][data-day="${day.day}"]`);
      assert.equal(await evaluate("document.querySelector('.plan-grid-head').children[2].textContent"), '器械 kg');
    }
    assert.equal((await readState()).sessions[0].plannedItems[0].exercise.weightBasis, 'dumbbell');
    assert.equal((await readState()).exercises.find(move => move.id === 'other-row-with-same-name').weightBasis, 'dumbbell');
    await click('[data-tab=training]');
    assert.equal(await evaluate("document.querySelector('.set-columns .col-weight').textContent"), '單顆 lb');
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
  await check('課表內切換器材與組間休息，草稿可放棄，儲存後新訓練採用各項設定', async () => {
    await load(fixture); await click('[data-tab=plan]');
    const [first, second, third] = days[0].items;
    const card = selectItem(first.id);
    const basis = value => `[data-action=plan-weight-basis][data-basis="${value}"]`;
    const restStep = delta => `${card} [data-action=plan-rest-step][data-delta="${delta}"]`;
    const pressed = value => evaluate(`document.querySelector('${card} ${basis(value)}').getAttribute('aria-pressed')`);
    const firstRest = () => evaluate(`document.querySelector('${card} [data-plan-rest]').textContent.match(/[0-9]+:[0-9]{2}/)?.[0]`);
    const setRest = async seconds => {
      await click(card + ' [data-plan-rest]');
      await fill('#plan-rest-form [name=restSeconds]', seconds);
      await click('#plan-rest-form [type=submit]');
      await waitFor("!document.querySelector('#exercise-dialog').open");
    };
    assert.equal(await pressed('barbell'), 'true');
    assert.equal(await firstRest(), '3:00');
    await click(card + ' ' + basis('dumbbell'));
    await click(restStep(-30));
    assert.equal(await pressed('dumbbell'), 'true');
    assert.equal(await firstRest(), '2:30');
    assert.deepEqual(currentProgram(await readState()).days, days);
    await click('[data-tab=history]'); await click('[data-tab=plan]');
    assert.equal(await pressed('dumbbell'), 'true');
    assert.equal(await firstRest(), '2:30');
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=plan]');
    assert.equal(await pressed('barbell'), 'true');
    assert.equal(await firstRest(), '3:00');
    await click(card + ' ' + basis('dumbbell'));
    await click(selectItem(second.id) + ' ' + basis('bodyweight'));
    await click(selectItem(third.id) + ' ' + basis('barbell'));
    await setRest(15); await click(restStep(-30));
    assert.equal(await firstRest(), '0:00');
    assert.equal(await evaluate(`document.querySelector('${restStep(-30)}').disabled`), true);
    await click(restStep(30)); assert.equal(await firstRest(), '0:30');
    await setRest(137);
    await abortNextDocumentWrite(evaluate);
    await click('[data-action=save-plan]');
    await waitFor("document.querySelector('#save-status').textContent === '保存失敗'");
    assert.deepEqual(currentProgram(await readState()).days, days);
    assert.equal(await firstRest(), '2:17');
    await click('[data-action=save-plan]'); await saved();
    const after = await readState();
    assert.equal(after.programs.length, fixture.programs.length + 1);
    const item = currentProgram(after).days[0].items[0];
    assert.equal(item.weightBasis, 'dumbbell');
    assert.equal(item.restSeconds, 137);
    assert.deepEqual(after.exercises, fixture.exercises);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await click('[data-tab=plan]');
    assert.equal(await pressed('dumbbell'), 'true');
    assert.equal(await firstRest(), '2:17');
    await click('[data-tab=training]'); await fill('#start-form [name=day]', 1);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    const workoutCard = id => `[data-item-id="${id}"]`;
    assert.equal(await evaluate(`document.querySelector('${workoutCard(first.id)} .rest-setting').textContent`), '休 2:17');
    assert.equal(await evaluate(`Boolean(document.querySelector('${workoutCard(first.id)} [data-action=open-dumbbell]'))`), true);
    assert.equal(await evaluate(`Boolean(document.querySelector('${workoutCard(second.id)} [data-bodyweight-reference]'))`), true);
    assert.equal(await evaluate(`Boolean(document.querySelector('${workoutCard(third.id)} .plate-toggle'))`), true);
    await click(workoutCard(first.id) + ' [data-action=open-dumbbell]');
    await fill('#dumbbell-picker [name=equipmentZone]', 'kg');
    await waitFor("!document.querySelector('#dumbbell-picker').inert && document.querySelector('#dumbbell-picker [data-weight=\"12\"]')?.textContent === '12 kg'");
    await click('#dumbbell-picker [data-action=choose-dumbbell][data-weight="12"]');
    await waitFor("!document.querySelector('#dumbbell-picker').open");
    await click(workoutCard(third.id) + ' .plate-toggle');
    await fill('#plate-calculator [name=plateTarget]', 100);
    assert.ok(await evaluate("document.querySelector('#plate-result [data-weight]')"));
    await click('[data-action=close-plates]');
    await click(workoutCard(first.id) + ' [data-action=confirm-row]'); await saved();
    const stored = await readState(), session = stored.sessions.at(-1);
    assert.deepEqual(stored.exercises, fixture.exercises);
    const row = session.rows.find(row => row.itemId === first.id);
    assert.equal(row.actual.weight, 12);
    assert.equal(row.exercise.equipmentZone, 'kg');
    assert.equal(await evaluate("Number(document.querySelector('#rest-bar').dataset.endsAt)"), Date.parse(row.confirmedAt) + 137_000);
    await click('[data-action=skip-rest]');
  });
  await check('同一動作的四張訓練卡分別沿用課表休息與動作預設，編輯備註不覆寫秒數', async () => {
    const draft = structuredClone(days);
    const items = draft[0].items;
    const exerciseId = items[0].exerciseId;
    for (const item of items) item.exerciseId = exerciseId;
    items[0].restSeconds = 90;
    items[1].restSeconds = 150;
    await load(reviseProgram(fixture, draft, '2026-11-23'));
    await fill('#start-form [name=day]', 1);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await click('[data-action=confirm-row]'); await saved();
    await click('[data-action=skip-rest]');
    const restButton = index => `[data-item-id="${items[index].id}"] [data-action=edit-rest]`;
    const edit = async (index, existing, field, value) => {
      await click(restButton(index));
      assert.equal(await evaluate("document.querySelector('#session-options-form [name=restSeconds]').value"), String(existing));
      await fill(`#session-options-form [name=${field}]`, value);
      await click('#session-options-form [type=submit]'); await waitFor("!document.querySelector('#exercise-dialog').open");
    };
    const verify = async (expected, defaultRest) => {
      const after = await readState(), session = after.sessions.at(-1);
      assert.equal(after.exercises.find(move => move.id === exerciseId).restSeconds, defaultRest);
      assert.deepEqual(currentProgram(after).days[0].items.map(item => item.restSeconds), [90, 150, undefined, undefined]);
      assert.deepEqual(session.plannedItems.map(item => item.exercise.restSeconds), expected);
      for (const row of session.rows) {
        assert.equal(row.exercise.restSeconds, expected[items.findIndex(item => item.id === row.itemId)]);
        assert.equal(row.exercise.note, '維持穩定');
      }
    };
    await edit(0, 90, 'note', '維持穩定');
    await verify([90, 150, 180, 180], 180);
    await edit(0, 90, 'restSeconds', 75);
    await verify([75, 150, 180, 180], 180);
    await edit(2, 180, 'restSeconds', 100);
    await verify([75, 150, 100, 100], 100);
  });
  await load(stored);
}
