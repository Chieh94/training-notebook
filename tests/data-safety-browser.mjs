// 第一階段資料安全驗收：封存（P318）。
import assert from 'node:assert/strict';
import { addDays, createState, localDate, saveSession, startSession, updateRow, weekStart } from '../src/core.mjs';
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
  const notice = () => evaluate("document.querySelector('#notice').hidden ? '' : document.querySelector('#notice').textContent");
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
    future.rows[0] = updateRow(future.rows[0], { value: 5, weight: 60 }, true, `${today}T10:00:00.000Z`);
    state = saveSession(state, future);
    await load(state);
    await click('[data-action=open-session][data-id=future]');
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
