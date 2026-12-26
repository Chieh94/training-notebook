import assert from 'node:assert/strict';
import { createPlanItem, createState, currentProgram, reviseProgram } from '../src/core.mjs';
import { abortNextDocumentWrite } from './shortcut-settings-browser.mjs';
import { linkNext } from '../src/training-groups.mjs';
import { cardControls } from './beginner-controls-browser.mjs';

export async function checkTrainingGroups({ check, evaluate, send, click, fill, waitFor, saved, readState, screenshot }) {
  const original = await readState();
  const load = async data => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(data)}); } finally { store.close(); }
    })()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
  };
  const date = '2026-12-08';
  const state = createState(date);
  state.profile.shortcutEnabled = true;
  const names = ['上斜啞鈴臥推', '胸靠划船', '啞鈴保加利亞分腿蹲', '啞鈴側平舉'];
  const items = names.map((name, i) => {
    const move = state.exercises.find(m => m.name === name);
    move.equipmentZone = 'kg';
    return { ...createPlanItem(move, 'test-card-' + i, state), restSeconds:[180,120,150,90][i],
      sets:[1,2,3].map(n => ({ id: 'test-set-' + i + '-' + n, weight:10, value:10, rpe:null, warmup:false })) };
  });
  const fixture = reviseProgram(state, [{ day:1, items }], date);
  const plan = i => `[data-item="test-card-${i}"]`;
  const card = i => `[data-item-id="test-card-${i}"]`;
  const menu = async (i, action) => {
    await click(plan(i) + ' .plan-menu summary');
    await click(plan(i) + ' [data-action=' + action + ']');
  };
  const label = selector => evaluate('document.querySelector(' + JSON.stringify(selector) + ').textContent.trim()');
  const rowId = (i,n,side = 'both') => 'row-test-set-' + i + '-' + n + '-' + side + '-1';
  const row = id => '[data-row=' + JSON.stringify(id) + ']';
  const controls = cardControls({click, fill, waitFor, evaluate});
  const tick = async (id, value, weight) => {
    if (weight != null) {
      await controls.manual(row(id), weight); await saved();
    }
    if (value != null) { await fill(row(id) + ' [data-actual=value]', value); await saved(); }
    await click(row(id) + ' [data-action=confirm-row]');
    await waitFor('document.querySelector(' + JSON.stringify(row(id)) + ').classList.contains("done")');
    await saved();
  };
  const hidden = () => evaluate("document.querySelector('#rest-bar').hidden");
  const deadline = () => evaluate("Number(document.querySelector('#rest-bar').dataset.endsAt)");
  const shortcutObserver = () => evaluate(`(() => {
    Object.defineProperty(navigator, 'userAgent', {configurable:true, value:'iPhone'});
    window.groupShortcuts = [];
    document.querySelector('#rest-shortcut').onclick = e => { e.preventDefault(); window.groupShortcuts.push(e.currentTarget.href); };
  })()`);
  const shortcuts = () => evaluate('window.groupShortcuts.map(url => new URL(url).searchParams.get("text"))');
  const options = async (i, page) => {
    await click(card(i) + ' [data-action=session-options]');
    await click(`[data-action=advanced-page][data-page="${page}"]`);
  };
  const append = async () => {
    await click('[data-action=append-drop]');
    await waitFor("!document.querySelector('#exercise-dialog').open"); await saved();
  };
  const children = async id => (await readState()).sessions.at(-1).rows.filter(r => r.dropOf === id);

  await check('課表卡選單連兩張、三張、四張與移出，點標題改秒數、逐組設段與左右微調', async () => {
    await load(fixture);
    await click('[data-tab=plan]');
    assert.equal(await evaluate(`document.querySelector('${plan(3)} [data-action=link-next]')`), null);
    assert.equal(await evaluate("document.querySelector('[data-action=unlink-card]')"), null);
    await menu(0, 'link-next');
    assert.match(await label('.group-heading'), /超級組 A.*2:00/s);
    await menu(1, 'link-next');
    assert.match(await label('.group-heading'), /三連組 A/);
    await menu(2, 'link-next');
    assert.match(await label('.group-heading'), /循環 A/);
    await menu(3, 'unlink-card'); await menu(2, 'unlink-card');
    await click('[data-action=edit-group-rest][data-key=transitionSeconds]');
    await fill('#plan-rest-form input', 15); await click('#plan-rest-form [type=submit]');
    await menu(3, 'plan-drops');
    await fill('#plan-drops-form [name=test-set-3-3]', 2);
    await click('#plan-drops-form [type=submit]');
    for (const seconds of [15,30]) {
      if (seconds === 15) {
        assert.equal(await evaluate(`document.querySelector('${plan(2)} .rest-pills [data-action=plan-side-edit]')`), null, '沒有換邊休息時不顯示');
        await menu(2, 'plan-side-edit');
      } else await click(plan(2) + ' .rest-pills [data-action=plan-side-edit]');
      await click(`#plan-rest-form [data-seconds="${seconds}"]`);
      await click('#plan-rest-form [type=submit]');
    }
    assert.equal(await label(plan(2) + ' [data-action=plan-side-edit]'), '換邊 0:30');
    await click('[data-action=copy-plan]');
    await waitFor("document.querySelector('#plan-markdown').value.includes('超級組 A')");
    const text = await evaluate("document.querySelector('#plan-markdown').value");
    assert.match(text, /超級組 A（組內 15 秒、輪間 120 秒）/);
    assert.match(text, /A2 胸靠划船/); assert.match(text, /左右 30 秒/); assert.match(text, /第 3 組接遞減 2 段/);
    await click('[data-action=save-plan]'); await saved();
    const data = await readState();
    assert.equal(data.schemaVersion, 19);
    assert.deepEqual(currentProgram(data).days[0].items.map(item => item.group || null), ['group-1','group-1',null,null]);
    await screenshot('combo-plan.png');
  });

  await check('換動作與輪間依首次確認排程，重載保留下一列，補記 A1 保留 A2 已延長的倒數', async () => {
    await click('[data-tab=training]'); await shortcutObserver();
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await options(0, 'drops');
    assert.equal(await evaluate("document.querySelector('[data-action=append-drop]')"), null);
    await click('#exercise-dialog [data-action=close-dialog]');
    await tick(rowId(0,1));
    assert.equal(await label('#rest-label'), '換動作');
    assert.match(await label('#rest-next'), /A2 第 1 組/);
    assert.equal(await evaluate("document.querySelector('.next-workout-row').dataset.row"), rowId(1,1));
    assert.deepEqual(await shortcuts(), []);
    await tick(rowId(1,1));
    assert.equal(await label('#rest-label'), '輪間休息');
    assert.match(await label('#rest-next'), /A1 第 2 組/);
    assert.deepEqual(await shortcuts(), ['120']);
    const initial = await deadline();
    await click('[data-action=extend-rest]');
    await send('Page.reload'); await waitFor("document.querySelector('#start-form') && !document.querySelector('#rest-bar').hidden");
    await waitFor("document.querySelector('#rest-next').textContent.includes('A1 第 2 組')");
    assert.equal(await deadline(), initial + 30000);
    await shortcutObserver(); await click('[data-action=open-session]');
    await options(0, 'drops'); await append();
    await options(0, 'drops'); await append();
    const [drop, last] = await children(rowId(0,1));
    await tick(drop.id, 8);
    assert.equal(await evaluate("document.querySelector('.next-workout-row').dataset.row"), last.id);
    assert.equal(await deadline(), initial + 30000);
    await tick(last.id, 7);
    assert.equal(await deadline(), initial + 30000);
    assert.equal(await label('#rest-label'), '輪間休息');
    assert.deepEqual(await shortcuts(), []);
    await screenshot('combo-round-rest.png');
  });

  await check('單側右先做、左右零秒與直接換側，末段重算組休、追加失敗可重試，三段後收起選項', async () => {
    await tick(rowId(2,1,'right'));
    assert.equal(await label('#rest-label'), '左右之間');
    assert.equal(await evaluate("document.querySelector('.next-workout-row').dataset.row"), rowId(2,1,'left'));
    assert.deepEqual(await shortcuts(), []);
    await tick(rowId(2,1,'left'));
    assert.deepEqual(await shortcuts(), ['150']);
    await options(2, 'rest'); await fill('#session-options-form [name=sideRestSeconds]', 0);
    await click('#session-options-form [type=submit]'); await saved();
    await tick(rowId(2,2,'left'));
    assert.equal(await hidden(), true);
    assert.deepEqual(await shortcuts(), ['150']);
    const parent = rowId(3,3);
    await tick(parent);
    const [d1, d2] = await children(parent);
    assert.equal(await hidden(), true);
    assert.equal(await evaluate(`document.querySelector('${row(d1.id)} [data-actual=rpe]')`), null);
    await tick(d1.id, 9, 7.5); assert.equal(await hidden(), true);
    await tick(d2.id, 10, 5);
    const originalEnd = await deadline();
    assert.equal(originalEnd, Date.parse((await children(parent))[1].confirmedAt) + 90000);
    await options(3, 'drops');
    await abortNextDocumentWrite(evaluate); await click('[data-action=append-drop]');
    await waitFor("document.querySelector('#save-status').textContent === '保存失敗' && !document.querySelector('#exercise-dialog').inert");
    assert.equal(await deadline(), originalEnd);
    assert.equal((await children(parent)).length, 2);
    await append();
    assert.equal(await hidden(), true);
    const third = (await children(parent))[2];
    await tick(third.id, 7, 3);
    assert.equal(await deadline(), Date.parse((await children(parent))[2].confirmedAt) + 90000);
    await options(3, 'drops');
    assert.equal(await evaluate("document.querySelector('[data-action=append-drop]')"), null);
    await click('#exercise-dialog [data-action=close-dialog]');
    assert.deepEqual(await shortcuts(), ['150','90','90']);
    assert.equal(currentProgram(await readState()).days[0].items[3].sets[2].dropCount, 2);
    assert.deepEqual((await children(parent)).map(child => child.actual.weight), [7.5,5,3]);
    await screenshot('combo-drop-rows.png');
    await click('[data-action=skip-rest]');
  });
  await check('主組原休息已到期或已略過，末段仍從當次確認重新起算', async () => {
    await options(3, 'rest'); await fill('#session-options-form [name=restSeconds]', 1);
    await click('#session-options-form [type=submit]'); await saved();
    for (const n of [2,1]) {
      const parent = rowId(3,n);
      await tick(parent);
      const originalEnd = await deadline();
      if (n === 2) await waitFor("document.querySelector('#rest-bar.finished:not([hidden])')");
      else await click('[data-action=skip-rest]');
      await options(3, 'drops');
      assert.equal(await label('[data-action=append-drop]'), '第 ' + n + ' 組接一段遞減');
      await append();
      const [drop] = await children(parent);
      await tick(drop.id, 8);
      const confirmed = (await children(parent))[0].confirmedAt;
      assert.equal(await deadline(), Date.parse(confirmed) + 1000);
      assert.ok(await deadline() > originalEnd);
      await click('[data-action=skip-rest]');
    }
  });
  await check('三連組的 0 秒連做與 15 秒換動作，第四輪只剩 A1 時依輪間秒數休息', async () => {
    for (const seconds of [0,15]) {
      const group = structuredClone([items[0],items[1],items[3]]);
      group[0].sets.push({ ...group[0].sets[0], id:'test-set-0-4' });
      linkNext(group, 0, 120); linkNext(group, 1, 90); group[0].transitionSeconds = seconds;
      await load(reviseProgram(state, [{day:1, items:group}], date));
      await shortcutObserver();
      await evaluate("document.querySelector('#start-form').requestSubmit()");
      for (const [current, next] of [[0,1],[1,3]]) {
        await tick(rowId(current,1));
        assert.equal(await hidden(), seconds === 0);
        if (seconds) {
          const row = (await readState()).sessions[0].rows.find(r => r.id === rowId(current,1));
          assert.equal(await label('#rest-label'), '換動作');
          assert.equal(await deadline(), Date.parse(row.confirmedAt) + 15000);
        }
        assert.equal(await evaluate("document.querySelector('.next-workout-row').dataset.row"), rowId(next,1));
      }
      assert.deepEqual(await shortcuts(), []);
      await tick(rowId(3,1)); await tick(rowId(0,4));
      assert.equal(await label('#rest-label'), '輪間休息');
      assert.deepEqual(await shortcuts(), ['120','120']);
      await click('[data-action=skip-rest]');
    }
  });
  await check('把三連組中間卡拖出，離頁還原原群組，儲存後只保留相鄰兩卡與原秒數', async () => {
    const group = structuredClone(items);
    group.forEach(item => { item.sets.length = 1; });
    linkNext(group, 0, 120); linkNext(group, 1, 150); group[0].transitionSeconds = 15;
    await load(reviseProgram(state, [{day:1, items:group}], date));
    await send('Emulation.setTouchEmulationEnabled', {enabled:false});
    await send('Emulation.setDeviceMetricsOverride', {width:1365,height:1600,deviceScaleFactor:1,mobile:false});
    await click('[data-tab=plan]');
    const point = (selector, end = false) => evaluate(`(() => {
      const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x:r.left + r.width / 2, y:${end ? 'r.bottom - 4' : 'r.top + r.height / 2'} };
    })()`);
    const handle = plan(1) + ' .plan-drag-handle';
    const mouse = (type, at, buttons) => send('Input.dispatchMouseEvent', {type,...at,buttons,button:type === 'mouseMoved' ? 'none' : 'left',clickCount:1});
    for (const save of [false,true]) {
      await evaluate(`(async () => {
        await document.fonts.ready;
        scroller.scrollTo({top:0, behavior:'instant'});
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      })()`);
      const from = await point(handle), to = await point(plan(3), true);
      assert.equal(await evaluate(`document.elementFromPoint(${from.x}, ${from.y}).closest('.plan-drag-handle') === document.querySelector(${JSON.stringify(handle)})`), true);
      await mouse('mouseMoved',from,0);
      await mouse('mousePressed',from,1);
      await mouse('mouseMoved',{ x:from.x, y:from.y + 24 },1);
      await waitFor("document.querySelector('.plan-drop-slot')");
      await mouse('mouseMoved',to,1); await mouse('mouseReleased',to,0);
      assert.equal(await label('.group-heading strong'), '超級組 A');
      assert.match(await label(plan(2) + ' h3'), /^A2/);
      assert.equal(await evaluate("document.querySelector('.plan-item:last-of-type').dataset.item"), 'test-card-1');
      if (save) { await click('[data-action=save-plan]'); await saved(); }
      else {
        await click('[data-tab=history]'); await click('[data-tab=plan]');
        assert.equal(await label('.group-heading strong'), '三連組 A');
        assert.match(await label(plan(1) + ' h3'), /^A2/);
      }
    }
    const stored = currentProgram(await readState()).days[0].items;
    assert.equal(stored[0].group, stored[1].group);
    assert.deepEqual([stored[0].transitionSeconds, stored[0].roundRestSeconds, stored[3].group], [15,120,undefined]);
    await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
  });
  await check('組合內不顯示單項休息：訓練中只能改換邊，匯出不列，貼回的休息只提示；移出後恢復原值', async () => {
    const group = structuredClone([items[0],items[1],items[2]]);
    group.forEach(item => { item.sets.length = 1; });
    linkNext(group, 0, 90); linkNext(group, 1, 90); group[0].transitionSeconds = 15;
    const saveState = reviseProgram(state, [{day:1, items:group}], date);
    await load(saveState);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await waitFor(`document.querySelector('${card(0)}')`);
    const restRow = () => evaluate("document.querySelector('[data-action=advanced-page][data-page=rest]')?.textContent ?? null");
    await click(card(1) + ' [data-action=session-options]');
    assert.equal(await restRow(), null);
    await click('#exercise-dialog [data-action=close-dialog]');
    await click(card(2) + ' [data-action=session-options]');
    assert.equal(await restRow(), '換邊休息0:00');
    await click('[data-action=advanced-page][data-page=rest]');
    assert.deepEqual(await evaluate("[...document.querySelectorAll('#session-options-form input')].map(input => input.name)"), ['sideRestSeconds']);
    await screenshot('combo-side-rest-only.png');
    await fill('#session-options-form [name=sideRestSeconds]', 20);
    await click('#session-options-form [type=submit]'); await saved();
    await click(card(2) + ' [data-action=session-options]');
    await click('[data-action=advanced-page][data-page=write]');
    assert.equal(await label('#session-write-form .check'), '換邊休息 0:20');
    await click('#exercise-dialog [data-action=close-dialog]');
    const planned = (await readState()).sessions.at(-1)?.plannedItems ?? [];
    for (const [i, item] of planned.entries()) assert.equal(item.exercise.restSeconds, group[i].restSeconds);

    await load(saveState);
    await click('[data-tab=history]'); await click('[data-action=open-history-ai]');
    assert.doesNotMatch((await evaluate("document.querySelector('#plan-markdown').value")).split('## 課表修改的回覆格式')[0], /休息 \d/);
    await fill('#plan-reply', `【課表修改】\n訓練一｜${names[0]}｜重量不變｜休息 120 秒\n訓練一｜${names[1]}｜2×12｜20 kg｜休息 60 秒\n【結束】`);
    await click('[data-action=show-plan-reply]');
    await waitFor("document.querySelector('#plan-reply-form')");
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.reply-change .near-load')].map(note => note.textContent)"), Array(2).fill('⚠ 此動作在組合內，請改組合的輪間休息'));
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.reply-change input')].map(input => input.checked)"), [false,true]);
    assert.doesNotMatch(await evaluate("document.querySelector('#plan-reply-form').textContent"), /休 \d/);
    await screenshot('combo-reply-rest.png');
    await click('#plan-reply-form [type=submit]');
    await waitFor("document.querySelector('.plan-save:not([hidden])')");
    await click('[data-action=save-plan]'); await saved();
    const stored = currentProgram(await readState()).days[0].items;
    assert.deepEqual(stored[1].sets.map(set => [set.value, set.weight]), [[12,20],[12,20]]);
    assert.deepEqual(stored.map(item => [item.restSeconds, item.transitionSeconds, item.roundRestSeconds]),
      currentProgram(saveState).days[0].items.map(item => [item.restSeconds, item.transitionSeconds, item.roundRestSeconds]));
    assert.equal(await evaluate(`document.querySelector('${plan(1)} [data-plan-rest]')`), null);
    await menu(1, 'unlink-card');
    assert.equal(await label(plan(1) + ' [data-plan-rest]'), '休 2:00');
  });
  await load(original);
}
