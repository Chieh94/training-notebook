import assert from 'node:assert/strict';
import { currentProgram, saveSession, sessionSummary, startSession, updateRow } from '../src/core.mjs';
import { legacyState } from './fixtures.mjs';

const priorDate = '2026-11-24';
const currentDate = '2026-12-01';

function trainingTwo() {
  let state = legacyState(priorDate);
  state.exercises.forEach(move => { move.restSeconds = 0; });
  const [bench, pull, incline, row] = currentProgram(state).days[1].items;
  state.exercises.find(move => move.id === pull.exerciseId).weightBasis = 'added';
  bench.sets.forEach((set, i) => { set.weight = [82.5, 85, 85, 87.5][i]; });
  incline.sets.forEach(set => { set.weight = 24; });
  row.sets.forEach(set => { set.weight = 22; });
  const previous = startSession(state, 2, priorDate);
  previous.rows = previous.rows.map(entry => updateRow(entry, {
    weight: entry.itemId === bench.id ? 80 : entry.target.weight,
    value: entry.itemId === pull.id ? 6 : entry.target.value, rpe: 8,
  }, true));
  previous.ended = true;
  state = saveSession(state, previous);
  const current = startSession(state, 2, currentDate);
  const confirmed = [0,4,7,9,10];
  confirmed.forEach((index, i) => {
    current.rows[index] = updateRow(current.rows[index], { rpe: 8 }, true,
      new Date(Date.parse(currentDate + 'T09:00:00+08:00') + [0,10,20,30,42][i] * 60_000).toISOString());
  });
  return saveSession(state, current);
}

function mixedWorkout() {
  let state = legacyState(priorDate);
  const day = currentProgram(state).days[0];
  const names = ['引體向上', '懸吊', '棒式', '單側農夫走路'];
  day.items.forEach((item, index) => {
    const move = state.exercises.find(move => move.name === names[index]);
    if (index < 2) move.weightBasis = 'added';
    move.restSeconds = 0;
    if (move.name === '單側農夫走路') {
      move.note = 'Grip'.repeat(55);
      move.equipmentZone = 'kg';
    }
    item.exerciseId = move.id;
    item.sets.forEach(set => {
      set.weight = null;
      set.value = index === 0 ? 6 : 30;
    });
  });
  day.items[1].sets[1].weight = -20;
  const previous = startSession(state, 1, priorDate);
  const [pull, , , farmer] = day.items;
  previous.rows = previous.rows.map(row => {
    if (row.itemId === pull.id) return updateRow(row, { weight: -20 }, true);
    if (row.itemId === farmer.id) return updateRow(row, { weight: 20, value: 30 }, true);
    return row;
  });
  previous.ended = true;
  state = saveSession(state, previous);
  return state;
}

export async function checkSessionRepair({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot }) {
  const viewport = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width === 390 });
  const load = async state => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(state)}); } finally { store.close(); }
    })()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
  };
  const group = id => `.session-heading[data-item-id="${id}"]`;
  const action = (scope, name) => `${scope} [data-action="${name}"]`;
  const field = (row, name) => `${row} [data-actual="${name}"]`;
  const rows = async scope => (await evaluate(`Array.from(document.querySelectorAll('${scope} [data-row]'), el => el.dataset.row)`))
    .map(id => `[data-row="${id}"]`);
  const value = selector => evaluate(`document.querySelector('${selector}').value`);
  const count = selector => evaluate(`document.querySelectorAll('${selector}').length`);
  const confirm = async row => { await click(action(row, 'confirm-row')); await saved(); };
  const dimensions = async () => evaluate(`(() => {
    const groups = Array.from(document.querySelectorAll('.session-heading'));
    const cols = ['set','previous','weight','value','rpe','confirm'];
    const center = rect => (rect.left + rect.right) / 2;
    const anchor = name => center(groups[0].querySelector('.set-columns .col-' + name).getBoundingClientRect());
    const errors = [];
    for (const group of groups) {
      const head = group.querySelector('.set-columns');
      const unit = group.querySelector('h2').textContent.trim();
      for (const name of ['value','rpe','confirm']) {
        if (Math.abs(center(head.querySelector('.col-' + name).getBoundingClientRect()) - anchor(name)) > 1) errors.push(unit + ' 標題 ' + name);
      }
      for (const row of group.querySelectorAll('[data-row]')) {
        const rects = [];
        for (const name of cols) {
          const cell = row.querySelector('.col-' + name);
          const label = head.querySelector('.col-' + name);
          if (!cell && !label) continue;
          const rect = cell.getBoundingClientRect();
          if (!rect.width || Math.abs(center(rect) - center(label.getBoundingClientRect())) > 1) errors.push(unit + ' 欄位 ' + name);
          rects.push(rect);
        }
        if (Math.max(...rects.map(rect => rect.top)) >= Math.min(...rects.map(rect => rect.bottom))) errors.push(unit + ' 換行');
      }
    }
    if (document.documentElement.scrollWidth > innerWidth) errors.push('水平溢出');
    return errors;
  })()`);

  const state = trainingTwo();
  const [benchItem, pullItem] = currentProgram(state).days[1].items;
  const bench = group(benchItem.id), pull = group(pullItem.id);
  await check('訓練二四動作各欄單行對齊，手機與桌面保存同一場 0:42・完成 5／12', async () => {
    await viewport(390, 844); await load(state);
    await click(`[data-action=open-session][data-id="${state.sessions.at(-1).id}"]`);
    await waitFor("document.querySelector('.session-progress')");
    if (await evaluate("!document.querySelector('#rest-bar').hidden")) await click('[data-action=skip-rest]');
    assert.equal(await evaluate("document.querySelector('#rest-bar').hidden"), true);
    assert.equal(await count('.session-heading'), 4);
    assert.equal((await rows(bench)).length, 4); assert.equal((await rows(pull)).length, 3);
    assert.match(await evaluate("document.querySelector('.session-progress').textContent"), /訓練二[\s\S]*0:42[\s\S]*完成\s*5\s*／\s*12/);
    assert.equal(await count(field(pull, 'weight')), 0);
    assert.equal(await evaluate(`document.querySelector('${action(pull, 'use-previous')}').textContent`), '徒手×6@8');
    for (const [width, height, filename] of [[390,844,'review21-mobile.png'], [1365,950,'review21-desktop.png']]) {
      await viewport(width, height);
      assert.deepEqual(await dimensions(), []);
      await evaluate(`(async () => {
        await document.fonts.ready;
        const card = document.querySelector('.session-card'), bar = document.querySelector('.session-toolbar');
        window.scrollTo(0, Math.max(0, card.getBoundingClientRect().top + scrollY - bar.offsetHeight - 5));
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      })()`);
      await screenshot(filename);
    }
    await viewport(390, 844);
  });

  await check('槓片選第一個未確認組、全確認選最後一組；面板試算不回寫，各動作可接續加一組', async () => {
    const benchRows = await rows(bench);
    assert.equal(await count(action(bench, 'open-plates')), 1);
    assert.equal(await count(action(bench + ' [data-row]', 'open-plates')), 0);
    const target = '#plate-calculator [name=plateTarget]';
    const openPlates = async () => {
      await click(action(bench, 'open-plates')); await waitFor("document.querySelector('#plate-calculator').open");
    };
    await openPlates(); assert.equal(await value(target), '85'); await click('[data-action=close-plates]');
    for (const row of benchRows.slice(1)) await confirm(row);
    await openPlates(); assert.equal(await value(target), '87.5');
    await fill(target, 90); await click('[data-action=close-plates]');
    assert.deepEqual(await Promise.all(benchRows.map(row => value(field(row, 'weight')))), ['82.5','85','85','87.5']);
    const beforeAdd = await readState();
    await evaluate(`(() => {
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        const request = original.apply(this, args);
        if (this.name === 'documents') {
          IDBObjectStore.prototype.put = original;
          this.transaction.abort();
        }
        return request;
      };
      document.querySelector('${action(bench, 'add-session-set')}').click();
    })()`);
    await waitFor("document.querySelector('#save-status').textContent === '保存失敗'");
    assert.deepEqual(await readState(), beforeAdd);
    assert.equal(await count(bench + ' [data-row]'), 4);
    await click(action(bench, 'add-session-set')); await saved();
    const extra = (await rows(bench)).at(-1);
    assert.equal(await count(bench + ' [data-row]'), 5);
    assert.equal(await evaluate(`document.querySelector('${extra} .set-index').textContent.trim()`), '5');
    assert.equal(await count(extra + ' .extra-badge'), 1);
    await fill(field(extra, 'value'), 4); await confirm(extra);
    const summary = sessionSummary((await readState()).sessions.at(-1));
    assert.deepEqual([summary.planned, summary.added], [12,1]);
    assert.match(await evaluate("document.querySelector('#session-totals').textContent"), /完成\s*8\s*／\s*12/);
  });

  await check('自體重預設收起、明填零與留白在 JSON 分開，手動收起 5 kg 後改別組及確認仍保留', async () => {
    const pullRows = await rows(pull);
    const toggle = action(pull, 'toggle-weight');
    assert.equal(await count(pull + ' [data-row].done'), 1);
    await click(action(pullRows[0], 'use-previous')); await saved();
    assert.equal(await count(pull + ' [data-row].done'), 0);
    await confirm(pullRows[0]);
    await click(toggle);
    assert.equal(await value(field(pullRows[0], 'weight')), '');
    await fill(field(pullRows[1], 'weight'), 0); await saved();
    await fill(field(pullRows[2], 'weight'), 5); await saved();
    await click(toggle);
    await fill(field(pullRows[0], 'value'), 7); await saved();
    await confirm(pullRows[1]); await confirm(pullRows[2]);
    assert.equal(await count(field(pull, 'weight')), 0);
    const json = await evaluate(`(async () => {
      const {openStore, exportJSON} = await import('./src/storage.mjs');
      const store = await openStore();
      try { return JSON.parse(exportJSON(await store.load())); } finally { store.close(); }
    })()`);
    const stored = json.sessions.at(-1).rows.filter(row => row.itemId === pullItem.id);
    assert.deepEqual(stored.map(row => row.actual.weight), [null,0,5]);
    assert.equal(stored[0].weightInterpretation.effectiveWeight, 0);
    assert.ok(stored.every(row => row.confirmed));
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await click(`[data-action=open-session][data-id="${json.sessions.at(-1).id}"]`);
    assert.equal(await value(field(pullRows[2], 'weight')), '5', '重開依已填重量展開');
    assert.equal(await value(field(pullRows[1], 'weight')), '0');
    assert.equal(await evaluate(`document.querySelector('${pullRows[1]} .original-weight').textContent`), '徒手');
  });

  await check('上次輔助與重量×秒數負目標自動展開，手動收起保留 −20，純秒數無重量', async () => {
    const mixed = mixedWorkout();
    await load(mixed);
    await fill('#start-form [name=day]', 1); await fill('#start-form [name=date]', currentDate);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    const [pull, hang, plank] = currentProgram(mixed).days[0].items.map(item => group(item.id));
    const pullRows = await rows(pull), hangRows = await rows(hang);
    assert.equal(await count(field(pull, 'weight')), pullRows.length, '上次 -20 時自動展開');
    assert.equal(await value(field(hangRows[1], 'weight')), '-20', '次組有 -20 kg 目標時整個懸吊展開');
    assert.equal(await count(field(plank, 'weight')), 0);
    assert.equal(await count(action(plank, 'toggle-weight')), 0);
    await click(action(pullRows[0], 'use-previous')); await confirm(pullRows[0]);
    await click(action(hang, 'toggle-weight')); await click(action(pull, 'toggle-weight'));
    await fill(field(pullRows[1], 'value'), 8); await saved();
    // 收起重量後再改 RPE 並更新，藏起來的 −20 仍要留著。
    await fill(field(pullRows[0], 'rpe'), 8); await saved();
    await confirm(hangRows[1]); await confirm(pullRows[0]);
    assert.equal(await count(field(pull, 'weight')), 0); assert.equal(await count(field(hang, 'weight')), 0);
    const stored = (await readState()).sessions.at(-1);
    const loads = stored.rows.filter(row => row.confirmed).map(row => row.actual.weight);
    assert.deepEqual(loads, [-20,-20]);
    assert.deepEqual(await dimensions(), []);
  });

  await check('單側加組左右同列號、兩側確認才算一組；組號下同時顯示 PR 與失敗', async () => {
    const current = (await readState()).sessions.at(-1);
    const last = current.plannedItems.at(-1);
    const farmer = group(last.id);
    const initial = await rows(farmer);
    await click(action(initial[0], 'open-dumbbell'));
    await click('#dumbbell-picker [data-action=manual-dumbbell]');
    await fill(field(initial[0], 'weight'), 25); await saved(); await confirm(initial[0]);
    await click(action(initial[0], 'toggle-failed')); await saved();
    const badges = await evaluate(`(() => {
      const container = document.querySelector('${initial[0]} .col-set'), number = container.querySelector('.set-index');
      const pr = container.querySelector('.pr-badge'), fail = container.querySelector('.failed-badge');
      const below = el => el && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().top >= number.getBoundingClientRect().bottom - 1;
      return [number.textContent.trim(), Boolean(below(pr)), Boolean(below(fail))];
    })()`);
    assert.deepEqual(badges, ['1左',true,true]);
    await click(action(farmer, 'add-session-set')); await saved();
    const all = await rows(farmer);
    assert.equal(all.length, initial.length + 2);
    const extra = all.slice(-2);
    const next = last.sets.length + 1;
    const denominator = sessionSummary(current).planned;
    for (const [index, side] of ['左','右'].entries()) {
      const row = extra[index];
      assert.equal(await evaluate(`document.querySelector('${row} .set-index').textContent.trim()`), next + side);
      await fill(field(row, 'value'), 30); await saved(); await confirm(row);
      const summary = sessionSummary((await readState()).sessions.at(-1));
      assert.equal(summary.planned, denominator);
      assert.equal(summary.added, (index + 1) / 2);
    }
    assert.deepEqual(await dimensions(), []);
    await click('[data-action=leave-session]');
  });

  await check('手機很長的上次數值單行截斷，點擊帶入完整重量、主要數值並保留當次 RPE', async () => {
    const stress = trainingTwo();
    const previousRow = stress.sessions[0].rows[0];
    const actual = { weight: 123456.789, value: 12345, rpe: 8.5 };
    stress.sessions[0].rows[0] = updateRow(previousRow, actual, true);
    await load(stress);
    await click(`[data-action=open-session][data-id="${stress.sessions.at(-1).id}"]`);
    const first = (await rows(bench))[0];
    const previous = action(first, 'use-previous');
    assert.equal(await evaluate(`(() => {
      const button = document.querySelector('${previous}');
      return [button, button.parentElement].some(el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis');
    })()`), true);
    await click(previous); await saved();
    assert.equal(await value(field(first, 'weight')), String(actual.weight));
    assert.equal(await value(field(first, 'value')), String(actual.value));
    assert.equal(await value(field(first, 'rpe')), '8');
    assert.equal((await readState()).sessions.at(-1).rows[0].actual.rpe, 8);
    await click('[data-action=leave-session]');
  });
}
