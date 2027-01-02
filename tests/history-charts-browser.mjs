import assert from 'node:assert/strict';
import { ARCHIVE_STRENGTH_VERSION, addDays, addExtraRows, createState, historyChartIds, localDate, nextDay, saveSession, startSession, updateRow } from '../src/core.mjs';
import { archiveBefore } from '../src/retention.mjs';
import { abortNextDocumentWrite } from './shortcut-settings-browser.mjs';

function chartData(extraCharts = false) {
  let state = createState('2026-12-01');
  const byName = new Map(state.exercises.map(move => [move.name, move]));
  const extra = extraCharts ? state.exercises.filter(move => move.id.startsWith('library-') && move.weightBasis === 'barbell').slice(0, 12) : [];
  const dates = [
    ['2026-12-01', ['槓鈴臥推', '硬舉', '胸靠划船', ...extra.map(move => move.name)]],
    ['2026-12-02', ['上斜啞鈴臥推', '羅馬尼亞硬舉']],
    ['2026-12-03', ['硬舉', '安德森前蹲']],
  ];
  for (const [date, names] of dates) {
    let session = startSession(state, 1, date);
    for (const name of names) {
      const start = session.rows.length;
      session = addExtraRows(session, byName.get(name), 1, state);
      for (let i = start; i < session.rows.length; i++) {
        const row = updateRow(session.rows[i], { weight: 40, value: 5 }, true);
        row.warmup = name === '安德森前蹲';
        session.rows[i] = row;
      }
    }
    session.ended = true;
    session.bodyweight = 76;
    state = saveSession(state, session);
  }
  if (extraCharts) state.profile.historyChartIds = extra.map(move => move.id);
  return state;
}

export async function checkHistoryCharts({ check, fresh, send, evaluate, click, fill, waitFor, readState, openSetting, screenshot, fixture }) {
  const base = chartData();
  const id = name => base.exercises.find(move => move.name === name).id;
  const [bench, dead, romanian, incline, row] = ['槓鈴臥推', '硬舉', '羅馬尼亞硬舉', '上斜啞鈴臥推', '胸靠划船'].map(id);
  const editor = '#history-chart-dialog', edit = '[data-action=edit-history-charts]', done = '[data-chart-done]';
  const item = id => `${editor} [data-item="${id}"]`;
  const chartNames = () => evaluate("Array.from(document.querySelectorAll('.history-chart h2'), h => h.textContent)");
  const order = (section = 'checked') => evaluate(`Array.from(document.querySelectorAll('[data-chart-${section}] [data-item]'), el => el.dataset.item)`);
  const stored = async () => (await readState()).profile.historyChartIds;
  const editSeq = () => evaluate(`(async () => {
    const store = await (await import('./src/storage.mjs')).openStore();
    try { return (await store.loadBundle()).sync.editSeq; } finally { store.close(); }
  })()`);
  const toggle = id => click(item(id) + ' input');
  const closed = () => waitFor(`!document.querySelector('${editor}').open`);
  const history = () => click('[data-tab=history]');
  const reload = async () => {
    await evaluate('window.historyBeforeReload = true');
    await send('Page.reload');
    await waitFor("!window.historyBeforeReload && document.querySelector('#start-form')");
  };
  const load = async state => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(state)}); } finally { store.close(); }
    })()`);
    await reload(); await history();
  };
  const key = async (key, code) => {
    const event = { key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
    await send('Input.dispatchKeyEvent', { ...event, type: 'keyDown', ...(key === 'Enter' ? { text: '\r' } : {}) });
    await send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
  };
  const point = (selector, yFraction = .5) => evaluate(`(() => {
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height * ${yFraction} };
  })()`);
  const touch = (type, pos) => send('Input.dispatchTouchEvent', { type, touchPoints: pos ? [pos] : [] });

  await fresh(async () => {
    await check('P260–P261 預設順序、有效候選與日期歸位；未改完成、Esc、遮罩均保留原設定與同步序號', async () => {
      await load(base);
      assert.deepEqual(await chartNames(), ['槓鈴臥推', '硬舉']);
      const before = await editSeq();
      assert.equal(await evaluate(`document.querySelector('.history-chart-tools').contains(document.querySelector('${edit}'))
        && document.querySelector('.review-weeks').nextElementSibling.nextElementSibling.matches('.history-charts')`), true);
      await click(edit);
      assert.deepEqual(await order(), [bench, dead]);
      assert.deepEqual(await order('available'), [romanian, incline, row]);
      assert.equal(await evaluate("document.querySelector('[data-chart-available] .plan-drag-handle')"), null);
      await screenshot('mobile-history-chart-editor.png');
      await click(done); await closed();
      await click(edit); await toggle(romanian); await toggle(bench);
      assert.deepEqual(await order(), [dead, romanian]);
      assert.deepEqual(await order('available'), [incline, bench, row]);
      await toggle(bench);
      assert.deepEqual(await order(), [dead, romanian, bench]);
      await key('Escape', 27); await closed();
      await click(edit); await toggle(row);
      const top = await evaluate(`document.querySelector('${editor}').getBoundingClientRect().top`);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: 12, y: top / 2, button: 'left', clickCount: 1 });
      await closed();
      assert.equal(await stored(), undefined);
      assert.equal(await editSeq(), before);
      assert.equal(await evaluate(`document.activeElement.matches('${edit}')`), true);
    });

    await check('P262 鍵盤上移／下移後保留焦點，保存失敗可重試，已選無圖點的 ID 隨順序保存', async () => {
      await click(edit); await toggle(romanian);
      await evaluate(`document.querySelector('${item(romanian)} summary').focus()`);
      await key('Enter', 13);
      assert.equal(await evaluate(`document.querySelector('${item(romanian)} details').open`), true);
      await key('Tab', 9);
      assert.equal(await evaluate('document.activeElement.dataset.direction'), '-1');
      await key('Enter', 13);
      assert.deepEqual(await order(), [bench, romanian, dead]);
      assert.equal(await evaluate("document.activeElement.closest('[data-item]').dataset.item"), romanian);
      await key('Tab', 9); await key('Enter', 13);
      assert.deepEqual(await order(), [bench, dead, romanian]);
      assert.equal(await evaluate("document.activeElement.closest('[data-item]').dataset.item"), romanian);
      await key('Enter', 13);
      assert.deepEqual(await order(), [bench, romanian, dead]);
      await abortNextDocumentWrite(evaluate);
      await click(done);
      await waitFor(`document.querySelector('${editor}').open && !document.querySelector('${editor} [role=alert]').hidden`);
      assert.equal(await stored(), undefined);
      await click(done); await closed();
      assert.deepEqual(await stored(), [bench, id('低背槓深蹲'), romanian, id('槓鈴站姿肩推'), id('引體向上'), dead]);
      await reload(); await history();
      assert.deepEqual(await chartNames(), ['槓鈴臥推', '羅馬尼亞硬舉', '硬舉']);
    });
    await check('編輯圖表期間其他分頁已儲存，完成時保留較新資料，重新勾選可接續保存', async () => {
      await click(edit); await toggle(incline);
      await evaluate(`(async () => {
        const store = await (await import('./src/storage.mjs')).openStore();
        try {
          const state = await store.load();
          state.profile.historyChartIds = [${JSON.stringify(row)}];
          state.profile.background = '其他分頁的修改';
          await store.save(state);
        } finally { store.close(); }
      })()`);
      await click(done); await closed();
      assert.deepEqual(await stored(), [row]);
      assert.deepEqual(await chartNames(), ['胸靠划船']);
      await waitFor(`document.activeElement.matches('${edit}')`);
      await click(edit); await toggle(incline); await click(done); await closed();
      assert.deepEqual(await stored(), [row, incline]);
      assert.equal((await readState()).profile.background, '其他分頁的修改');
    });
  });

  await check('P262 手指拖曳只換已勾項目，邊緣只捲清單，取消手勢或拖到未勾區都保留順序', () => fresh(async () => {
    const long = chartData(true), ids = long.profile.historyChartIds;
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 550, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await load(long); await click(edit);
    const start = await point(item(ids[0]) + ' summary');
    const second = await point(item(ids[1]), .85);
    await touch('touchStart', start); await touch('touchMove', second); await touch('touchEnd');
    const reordered = [ids[1], ids[0], ...ids.slice(2)];
    assert.deepEqual(await order(), reordered);
    const screenY = await evaluate('scroller.scrollTop');
    const edge = await point('.history-chart-options', .98);
    await touch('touchStart', await point(item(ids[1]) + ' summary')); await touch('touchMove', edge);
    await waitFor("document.querySelector('.history-chart-options').scrollTop > 40");
    await touch('touchCancel');
    assert.deepEqual(await order(), reordered);
    assert.equal(await evaluate('scroller.scrollTop'), screenY);
    await evaluate(`document.querySelector('${item(ids.at(-2))}').scrollIntoView({block:'center', behavior:'instant'})`);
    await touch('touchStart', await point(item(ids.at(-2)) + ' summary'));
    await touch('touchMove', await point('[data-chart-available] [data-item]')); await touch('touchEnd');
    assert.deepEqual(await order(), reordered);
    assert.deepEqual(await stored(), ids);
    await click(done); await closed();
    assert.deepEqual(await stored(), reordered);
  }));

  await check('P264 A 共用動作改名與首次固定 ID 同筆保存；寫入失敗完整回滾，改成預設名稱也不會新增圖表', () => fresh(async () => {
    const editName = async (moveId, name) => {
      await openSetting('exercises');
      await click(`[data-action=exercise-detail][data-id="${moveId}"]`);
      await click('[data-action=edit-exercise]');
      await fill('#exercise-form [name=name]', name);
    };
    const submit = '#exercise-form [type=submit]';
    await load(base); await editName(bench, '寬握臥推');
    await abortNextDocumentWrite(evaluate); await click(submit);
    await waitFor("document.querySelector('#exercise-form [data-dialog-error]')?.hidden === false");
    const failed = await readState();
    assert.equal(failed.exercises.find(move => move.id === bench).name, '槓鈴臥推');
    assert.equal(failed.profile.historyChartIds, undefined);
    await click(submit); await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.deepEqual(await stored(), historyChartIds(base));
    await reload(); await history();
    assert.deepEqual(await chartNames(), ['寬握臥推', '硬舉']);
    const legacy = structuredClone(base);
    legacy.exercises.find(move => move.name === '槓鈴站姿肩推').name = '舊肩推';
    await load(legacy); await editName(row, '槓鈴站姿肩推'); await click(submit);
    await waitFor("!document.querySelector('#exercise-dialog').open");
    assert.deepEqual(await stored(), historyChartIds(legacy));
    await history();
    assert.deepEqual(await chartNames(), ['槓鈴臥推', '硬舉']);
  }));

  await check('P260 選取順序可從另一台取回，全取消寫入空清單，重開及全新裝置都只留編輯', async () => {
    fixture.seed('a', base);
    const cloudIds = () => fixture.rows.get(fixture.accounts.a.id).data.profile.historyChartIds;
    const signIn = async () => {
      await openSetting('cloud'); await click('[data-action=cloud-google]');
      await waitFor("document.querySelector('#cloud-status')?.textContent === '已同步' && !document.querySelector('#task-progress').open");
      await history();
    };
    const assertEmpty = async () => {
      assert.deepEqual(await stored(), []);
      assert.deepEqual(await chartNames(), []);
      assert.equal(await evaluate(`document.querySelector('${edit}').checkVisibility()`), true);
    };
    await fresh(async () => {
      await signIn(); await click(edit); await toggle(row); await toggle(romanian); await click(done); await closed();
      const expected = [...historyChartIds(base), row, romanian];
      await waitFor(() => JSON.stringify(cloudIds()) === JSON.stringify(expected));
    });
    await fresh(async () => {
      await signIn();
      assert.deepEqual(await chartNames(), ['槓鈴臥推', '硬舉', '胸靠划船', '羅馬尼亞硬舉']);
      await click(edit);
      for (const moveId of await order()) await toggle(moveId);
      await click(done); await closed();
      await waitFor(() => cloudIds()?.length === 0);
      await reload(); await history(); await assertEmpty();
    });
    await fresh(async () => { await signIn(); await assertEmpty(); });
  });

  await check('P312 新的一場第一次計次時，一年前的訓練壓成每週摘要；圖表摘要點可點開', () => fresh(async () => {
    let old = createState('2025-06-02'), date = '2025-06-02';
    for (let i = 0; i < 120; i++) {
      const session = startSession(old, nextDay(old), date);
      session.rows = session.rows.map(entry => updateRow(entry, { value: entry.target.value ?? 5,
        weight: entry.exercise.weightBasis === 'bodyweight' ? null : 40 + (i % 7) * 2.5 }, true, `${date}T10:00:00.000Z`));
      session.ended = true;
      old = saveSession(old, session);
      date = addDays(date, i % 4 === 3 ? 4 : 1);
    }
    await load(old);
    assert.equal((await readState()).sessions.length, 120);
    await click('[data-tab=training]');
    await waitFor("document.querySelector('#start-form')");
    // P318：截止日只看裝置的今天，和選的訓練日期無關；這裡補登昨天的訓練。
    const today = localDate(), before = archiveBefore(today);
    await fill('#start-form [name=date]', addDays(today, -1));
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await waitFor("document.querySelector('.session-toolbar')");
    await click('[data-action=confirm-row]');
    await waitFor("document.querySelector('#save-status').textContent === '本機已存'");
    let state;
    await waitFor(async () => (state = await readState()).archive);
    assert.equal(state.schemaVersion, ARCHIVE_STRENGTH_VERSION);
    assert.equal(state.archive.before, before);
    assert.ok(state.sessions.every(session => session.date >= before || session.id === state.progress.lastSessionId));
    assert.ok(state.sessions.length < 121 && state.archive.points.length > 0);
    await history();
    await click('[data-action=review-weeks][data-weeks="0"]');
    const point = await evaluate("(() => { const el = Array.from(document.querySelectorAll('.history-chart .chart-point')).find(p => /2025/.test(p.getAttribute('aria-label'))); return Boolean(el); })()");
    assert.equal(point, true, '圖表有一年前的摘要點');
    await evaluate("Array.from(document.querySelectorAll('.history-chart .chart-point')).find(p => /2025/.test(p.getAttribute('aria-label'))).dispatchEvent(new MouseEvent('click', { bubbles: true }))");
    await waitFor("document.querySelector('#chart-point-dialog').open");
    const text = await evaluate("document.querySelector('#chart-point-dialog').textContent");
    assert.match(text, /一年前的紀錄只保留每週摘要|2025/);
    assert.equal(await evaluate("document.querySelector('[data-action=ask-delete-point]')"), null, '每週摘要不提供刪除');
    await screenshot('p312-archive-point.png');
    await click('[data-action=close-chart]');
  }));
}
