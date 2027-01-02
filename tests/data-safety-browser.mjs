// 第一階段資料安全驗收：封存（P318）。
import assert from 'node:assert/strict';
import { historyOpener } from './browser-helpers.mjs';
import { addDays, createState, currentProgram, localDate, reviseProgram, saveSession, startSession, updateRow, weekStart } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';

// count 場超過一年、recent 場在一年內；每場都已結束且有體重。
export function trainedState(count, recent, today = localDate()) {
  const boundary = addDays(weekStart(today), -364);
  const dates = [...Array.from({ length: count }, (_, i) => addDays(boundary, i - count)),
    ...Array.from({ length: recent }, (_, i) => addDays(today, i - recent))];
  let state = createState(dates[0]);
  dates.forEach((date, i) => {
    const session = startSession(state, i % 4 + 1, date, `past-${i}`);
    session.rows = session.rows.map((row, n) => updateRow(row, { value: row.target.value ?? 5,
      weight: row.exercise.weightBasis === 'bodyweight' ? null : 40 + i + n % 3 }, true, `${date}T10:00:00.000Z`));
    Object.assign(session, { bodyweight: 70, ended: true });
    state = saveSession(state, session);
  });
  // 和 App 讀回時相同的整理（例如徒手動作帶入體重）。
  return parseBackup(exportJSON(state));
}

export async function checkArchiveSafety({ check, fresh, evaluate, send, click, fill, waitFor, saved, readState, screenshot }) {
  const today = localDate();
  const rowCount = state => state.sessions.reduce((sum, session) => sum + session.rows.length, 0);
  const backups = () => evaluate("(async()=>{const s=await (await import('./src/storage.mjs')).openStore();const list=await s.listBackups();s.close();return list})()");
  const load = async state => {
    await evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();await s.save(${JSON.stringify(state)});s.close()})()`);
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
    await evaluate("window.asked=[];window.confirm=message=>{window.asked.push(message);return window.answer??true}");
  };
  const notice = () => evaluate("[...document.querySelectorAll('#notice, #flash')].find(box => !box.hidden)?.textContent ?? ''");
  const startAndConfirm = async (date = today) => {
    await fill('#start-form [name=date]', date);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await waitFor("document.querySelector('.session-toolbar')");
    await fill('.session-row [data-actual=weight]', 50);
    await click('[data-action=confirm-row]');
    await waitFor("document.querySelector('.session-row.done')");
    await saved();
    await evaluate("import('./src/app.mjs').then(app => app.whenIdle())");
  };

  await check('P318 訓練日期選不到未來，直接塞值也擋下且資料不變；過去日期仍可補登', () => fresh(async () => {
    const state = trainedState(20, 20);
    await load(state);
    const future = addDays(today, 365);
    assert.equal(await evaluate("document.querySelector('#start-form [name=date]').max"), today);
    await fill('#start-form [name=date]', future);
    assert.equal(await evaluate("document.querySelector('#start-form [name=date]').value"), today, '選未來日期會回到今天');
    assert.equal(await notice(), '訓練日期不能晚於今天。');
    await evaluate(`(()=>{const input=document.querySelector('#start-form [name=date]');input.removeAttribute('max');input.value='${future}';document.querySelector('#start-form').requestSubmit()})()`);
    await waitFor("!document.querySelector('.session-toolbar')");
    assert.deepEqual((await readState()).sessions, state.sessions);
    await evaluate("window.answer=false");
    await startAndConfirm(addDays(today, -3));
    assert.equal((await readState()).sessions.at(-1).date, addDays(today, -3));
  }));

  await check('P318 五場以內自動封存：先多一份完整備份，場次與逐組正確，還原後完全相同', () => fresh(async () => {
    const state = trainedState(5, 12);
    await load(state);
    const count = (await backups()).length;
    await startAndConfirm();
    await waitFor(async () => (await readState()).archive);
    const after = await readState(), list = await backups();
    assert.deepEqual(await evaluate('window.asked'), []);
    assert.equal(after.sessions.length, 13);
    assert.deepEqual(after.sessions.slice(0, 12), state.sessions.slice(5));
    assert.equal(list.length, count + 1);
    assert.deepEqual(list[0].state.sessions.slice(0, 17), state.sessions, '備份含封存前每一場');
    assert.equal(rowCount(list[0].state), rowCount(state) + after.sessions.at(-1).rows.length);
    await evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();await s.restoreBackup(${list[0].id});s.close()})()`);
    const restored = await readState();
    assert.deepEqual(restored.sessions, list[0].state.sessions);
    assert.equal(restored.archive, undefined);
  }));

  await check('P325 封存時清理一年前沒用到的課表版本：完整備份還在，現用課表與訓練不變', () => fresh(async () => {
    let state = trainedState(0, 12);
    // 一年多前連續改了六次課表，沒有任何訓練用到這些版本；4 場舊訓練用第一版。
    const [first] = state.programs, old = trainedState(4, 0), dates = Array.from({ length: 6 }, (_, i) => addDays(today, -500 + i));
    first.effectiveDate = old.programs[0].effectiveDate = addDays(today, -520);
    let plans = { ...old, sessions: [] };
    dates.forEach((date, i) => {
      const days = structuredClone(currentProgram(plans).days);
      days[0].items[0].sets.forEach(set => { set.weight = 60 + i; });
      plans = reviseProgram(plans, days, date);
    });
    state = parseBackup(exportJSON({ ...plans, sessions: [...old.sessions, ...state.sessions.map(session => ({ ...session, id: `recent-${session.id}` }))],
      progress: { ...state.progress, lastSessionId: `recent-${state.progress.lastSessionId}` } }));
    await load(state);
    await startAndConfirm();
    await waitFor(async () => (await readState()).archive);
    const after = await readState(), [backup] = await backups();
    assert.equal(state.programs.length, 7);
    assert.ok(after.programs.length < state.programs.length);
    assert.deepEqual(currentProgram(after), currentProgram(state));
    assert.deepEqual(after.sessions.slice(0, 12), state.sessions.slice(4));
    assert.deepEqual(backup.state.programs, state.programs, '備份含全部舊版本');
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
    await evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();await s.restoreBackup(${backup.id});s.close()})()`);
    assert.deepEqual((await readState()).programs, state.programs);
  }));

  await check('P318 超過五場先詢問：取消時訓練照存、舊紀錄不動；同意才備份並封存', () => fresh(async () => {
    const state = trainedState(6, 10);
    await load(state);
    await evaluate('window.answer=false');
    const count = (await backups()).length;
    await startAndConfirm();
    await waitFor('window.asked.length === 1');
    const asked = await evaluate('window.asked[0]');
    assert.match(asked, /有 6 場一年前的訓練/); assert.ok(asked.includes(today));
    let after = await readState();
    assert.equal(after.sessions.length, 17); assert.equal(after.archive, undefined);
    assert.equal((await backups()).length, count);
    await click('[data-action=leave-session]');
    await evaluate('window.answer=true');
    await waitFor("document.querySelector('.new-training')");
    await evaluate("document.querySelector('.new-training').open=true");
    await startAndConfirm();
    await waitFor(async () => (await readState()).archive);
    after = await readState();
    assert.equal(after.sessions.length, 12); assert.equal((await backups()).length, count + 1);
  }));

  await check('P318 手機日期跳快一年：不會自動清掉紀錄，取消後全部保留', () => fresh(async () => {
    const state = trainedState(0, 30);
    await load(state);
    const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const Real=Date,shift=370*864e5;
      Date=class extends Real{constructor(...args){args.length?super(...args):super(Real.now()+shift)}static now(){return Real.now()+shift}};})()` });
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
    await evaluate("window.asked=[];window.confirm=message=>{window.asked.push(message);return false}");
    await startAndConfirm(await evaluate("document.querySelector('#start-form [name=date]').value"));
    await waitFor('window.asked.length === 1');
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    const after = await readState();
    assert.deepEqual(after.sessions.slice(0, 30), state.sessions);
    assert.equal(after.archive, undefined);
  }));

  for (const [name, fault] of [
    ['備份寫入失敗', "const add=IDBObjectStore.prototype.add;IDBObjectStore.prototype.add=function(...args){if(this.name==='backups')throw new DOMException('空間不足','QuotaExceededError');return add.apply(this,args)}"],
    ['備份讀回不完整', "const add=IDBObjectStore.prototype.add;IDBObjectStore.prototype.add=function(value){const copy=structuredClone(value);copy.state.sessions.pop();return add.call(this,copy)}"],
    ['封存內容寫入後不符', "const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,...rest){if(this.name==='documents'&&value.state.archive){value=structuredClone(value);value.state.sessions[0].rows.pop()}return put.call(this,value,...rest)}"],
  ]) {
    await check(`P318 ${name}：禁止封存並整筆回滾，本次訓練仍已保存`, () => fresh(async () => {
      const state = trainedState(4, 6);
      await load(state);
      const count = (await backups()).length;
      await evaluate(`(()=>{${fault}})()`);
      await startAndConfirm();
      await waitFor(async () => await notice() === '舊紀錄沒有封存，原始資料完整保留。');
      const after = await readState();
      assert.equal(after.sessions.length, 11);
      assert.deepEqual(after.sessions.slice(0, 10), state.sessions);
      assert.equal(after.archive, undefined);
      assert.equal((await backups()).length, count, '不留下半套備份');
    }));
  }

  await check('P318 既有的未來日期訓練仍可開啟、編輯與刪除，且不觸發封存', () => fresh(async () => {
    let state = trainedState(5, 8);
    const future = startSession(state, 1, addDays(today, 400), 'future');
    future.ended = true;
    future.rows[0] = updateRow(future.rows[0], { value: 5, weight: 60 }, true, `${today}T10:00:00.000Z`);
    state = saveSession(state, future);
    await load(state);
    await historyOpener({ click, waitFor })('future');
    await fill('[data-session-field=notes]', '未來日期');
    await saved();
    assert.equal((await readState()).sessions.at(-1).notes, '未來日期');
    assert.equal((await readState()).sessions.length, 14);
    await screenshot('data-safety-future-session.png');
    await click('[data-action=delete-session]');
    await waitFor("document.querySelector('#start-form')"); await saved();
    assert.deepEqual((await readState()).sessions, state.sessions.slice(0, 13));
  }));
}

// P320：兩個分頁同時開著時，不互相覆蓋、不清掉未存輸入，同一場兩邊都改就詢問。
export async function checkTabSafety({ check, fresh, secondWindow, evaluate, send, click, fill, waitFor, saved, readState, screenshot, origin }) {
  const today = localDate();
  const notes = '[data-session-field=notes]';
  const asking = "document.querySelector('#tab-conflict').open";
  const open = async id => {
    await click('[data-tab=history]');
    await evaluate("document.querySelector('#history-list')?.setAttribute('open','')");
    await waitFor(`document.querySelector('[data-action=open-session][data-id="${id}"]')`);
    await click(`[data-action=open-session][data-id="${id}"]`);
    await waitFor("document.querySelector('.session-toolbar')");
  };
  // 每打一個字就會存檔；游標還在欄位裡時不換畫面，所以 hold 之後對方的更新還沒進到這一頁。
  const hold = () => evaluate(`document.querySelector('${notes}').focus()`);
  const type = value => evaluate(`(()=>{const el=document.querySelector('${notes}');el.focus();el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  const leave = () => evaluate(`document.querySelector('${notes}').blur()`);
  const typed = () => evaluate(`document.querySelector('${notes}')?.value`);
  const noteOf = async id => (await readState()).sessions.find(session => session.id === id)?.notes;
  const pause = () => new Promise(resolve => setTimeout(resolve, 400));
  const choose = async value => { await click(`#tab-conflict button[value=${value}]`); await saved(); };
  const twoTabs = operation => fresh(async () => {
    const state = trainedState(0, 6);
    await evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();await s.save(${JSON.stringify(state)});s.close()})()`);
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
    await secondWindow(origin + '/', async inFirst => {
      await waitFor("document.querySelector('#start-form')");
      await operation(inFirst, state);
    });
  });

  await check('P320 兩分頁輪流記同一場：另一頁自動更新，甲兩組乙一組都在', () => twoTabs(async first => {
    const confirm = async n => { await evaluate(`(()=>{const row=document.querySelectorAll('.session-row')[${n}];row.querySelector('[data-actual=weight]').value=60;row.querySelector('[data-action=confirm-row]').click()})()`); await saved(); };
    const done = "document.querySelectorAll('.session-row.done').length";
    await first(async () => {
      await evaluate("document.querySelector('#start-form').requestSubmit()");
      await waitFor("document.querySelector('.session-toolbar')");
      await confirm(0); await confirm(1);
    });
    const { id } = (await readState()).sessions.at(-1);
    await waitFor(async () => { await click('[data-tab=history]'); return evaluate(`Boolean(document.querySelector('[data-action=open-session][data-id="${id}"]'))`); });
    await open(id);
    assert.equal(await evaluate(done), 2);
    await confirm(2);
    await first(async () => { await waitFor(`${done} === 3`); await confirm(3); });
    await waitFor(`${done} === 4`);
    const session = (await readState()).sessions.at(-1);
    assert.equal(session.rows.filter(row => row.confirmed).length, 4);
    assert.equal((await readState()).sessions.length, 7);
  }));

  await check('P320 不同場次：對方存檔時不清掉正在打的字，兩邊修改都保留', () => twoTabs(async (first, state) => {
    const rpe = '.session-row [data-actual=rpe]';
    await first(async () => {
      await open('past-1'); await type('甲打到一半'); await saved(); await leave();
      // 不合格的值還沒存，屬於未保存的輸入。
      await evaluate(`(()=>{const el=document.querySelector('${rpe}');el.value='11';el.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    });
    await open('past-2'); await type('乙的備註'); await saved(); await leave();
    await first(async () => {
      await pause();
      assert.equal(await typed(), '甲打到一半');
      assert.equal(await evaluate(`document.querySelector('${rpe}').value`), '11', '未存的輸入留在畫面');
      await type('甲打完了'); await saved();
      assert.equal(await evaluate(asking), false, '不同場次不詢問');
    });
    assert.equal(await noteOf('past-1'), '甲打完了');
    assert.equal(await noteOf('past-2'), '乙的備註');
    // 甲離開欄位後畫面也換成最新，再存一次不會把乙的備註蓋回去。
    await first(async () => { await evaluate(`(()=>{const el=document.querySelector('${rpe}');el.value='8';el.dispatchEvent(new Event('input',{bubbles:true}))})()`); await saved(); await leave(); await open('past-2'); assert.equal(await typed(), '乙的備註'); await open('past-3'); await type('甲第二筆'); await saved(); });
    assert.equal(await noteOf('past-2'), '乙的備註');
    assert.deepEqual((await readState()).sessions.map(session => session.id), state.sessions.map(session => session.id));
  }));

  await check('P320 同一場兩邊都改：明確提示，選這一頁只取代這一場', () => twoTabs(async first => {
    await first(async () => { await open('past-1'); await hold(); });
    await open('past-1'); await type('乙的版本'); await saved(); await leave();
    await first(async () => {
      await pause(); await type('甲的版本'); await waitFor(asking);
      assert.match(await evaluate("document.querySelector('#tab-conflict').innerText"), /另一個分頁也改了這場訓練/);
      assert.equal(await noteOf('past-1'), '乙的版本', '選擇前資料不動');
      await send('Page.bringToFront');
      await screenshot('tab-conflict-375.png');
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, button: 'left', clickCount: 1, x: 4, y: 4 });
      assert.equal(await evaluate(asking), true, '必須選一份，點外面不關');
      await choose('mine');
    });
    assert.equal(await noteOf('past-1'), '甲的版本');
    await waitFor(`document.querySelector('${notes}').value === '甲的版本'`);
  }));

  await check('P320 同一場兩邊都改：選另一個分頁，畫面換成對方內容，之後可正常存檔', () => twoTabs(async first => {
    await first(async () => { await open('past-1'); await hold(); });
    await open('past-1'); await type('乙的版本'); await saved(); await leave();
    await first(async () => {
      await type('甲的版本'); await waitFor(asking); await choose('theirs');
      await waitFor(`document.querySelector('${notes}').value === '乙的版本'`);
      assert.equal(await noteOf('past-1'), '乙的版本');
      await type('甲看過後再改'); await saved();
      assert.equal(await evaluate(asking), false);
    });
    assert.equal(await noteOf('past-1'), '甲看過後再改');
  }));

  await check('P320 一頁刪除、另一頁正在編輯同一場：提示已刪除，可選擇保留', () => twoTabs(async first => {
    await first(async () => { await open('past-1'); await hold(); });
    await open('past-1'); await click('[data-action=delete-session]');
    await waitFor(async () => !(await readState()).sessions.some(session => session.id === 'past-1'));
    await first(async () => {
      await pause(); await type('還要留著'); await waitFor(asking);
      assert.match(await evaluate("document.querySelector('#tab-conflict').innerText"), /已刪除/);
      await choose('mine');
    });
    assert.equal(await noteOf('past-1'), '還要留著');
    assert.equal((await readState()).sessions.length, 6);
  }));

  await check('P320 課表草稿未存時，另一頁記訓練：草稿保留，兩邊都存得進去', () => twoTabs(async first => {
    const value = '[data-plan-field=value]';
    await first(async () => { await click('[data-tab=plan]'); await waitFor(`document.querySelector('${value}')`); await fill(value, 13); });
    await open('past-2'); await type('乙的備註'); await saved(); await leave();
    await first(async () => {
      await pause(); assert.equal(await evaluate(`document.querySelector('${value}').value`), '13');
      const programs = (await readState()).programs.length;
      await waitFor(async () => {
        if ((await readState()).programs.length > programs) return true;
        await click('[data-action=save-plan]'); await pause(); return false;
      });
      await saved();
    });
    const state = await readState();
    assert.equal(state.programs.find(program => program.id === state.currentProgramId).days[0].items[0].sets[0].value, 13);
    assert.equal(await noteOf('past-2'), '乙的備註');
  }));

  await check('P320 兩頁各開一場新訓練：兩場都保存', () => twoTabs(async first => {
    const start = async () => { await evaluate("document.querySelector('#start-form').requestSubmit()"); await waitFor("document.querySelector('.session-toolbar')"); };
    const record = async weight => { await fill('.session-row [data-actual=weight]', weight); await click('[data-action=confirm-row]'); await saved(); };
    await first(start); await start();
    await first(() => record(61)); await fill('.session-row [data-actual=weight]', 62); await click('[data-action=confirm-row]'); await saved();
    const state = await readState();
    assert.deepEqual(state.sessions.slice(6).map(session => session.rows[0].actual.weight), [61, 62]);
    assert.equal(state.progress.lastSessionId, state.sessions.at(-1).id);
    assert.equal(state.sessions.at(-1).date, today);
  }));

  await check('P320 另一頁換了帳號：這一頁的資料不會混進去，輸入留在畫面', () => twoTabs(async first => {
    const bind = (accountId, state) => evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();const r=await s.atomicSync({}, {${state ? `state:${JSON.stringify(state)},` : ''}sync:{accountId:'${accountId}'${state ? ",modifiedAt:'2026-12-01T00:00:00.000Z'" : ''}}});s.close();return Boolean(r)})()`);
    assert.ok(await bind('account-a'));
    await first(async () => { await send('Page.reload'); await waitFor("document.querySelector('#start-form')"); await open('past-1'); await hold(); });
    const other = trainedState(0, 2);
    other.sessions.forEach(session => { session.notes = '乙帳號'; });
    assert.ok(await bind('account-b', other));
    await first(async () => {
      await type('甲帳號的內容');
      await waitFor("document.querySelector('#save-status').dataset.label === '保存失敗'");
      assert.match(await evaluate("document.querySelector('#notice').textContent"), /已切換帳號/);
      assert.equal(await typed(), '甲帳號的內容');
    });
    assert.deepEqual((await readState()).sessions.map(session => session.notes), ['乙帳號', '乙帳號']);
  }));
}
