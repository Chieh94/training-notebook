// 第三階段驗收（R7）：寫入次數、備註合併寫入、備份清單。
import assert from 'node:assert/strict';
import { historyOpener } from './browser-helpers.mjs';
import { exportJSON } from '../src/storage.mjs';
import { trainedState } from './data-safety-browser.mjs';

const COUNTERS = `window.puts = 0; window.backupReads = 0;
  const put = IDBObjectStore.prototype.put, get = IDBObjectStore.prototype.get;
  IDBObjectStore.prototype.put = function (value) { if (value.key === 'current') window.puts++; return put.apply(this, arguments); };
  IDBObjectStore.prototype.get = function () { if (this.name === 'backups') window.backupReads++; return get.apply(this, arguments); };`;

export async function checkSaveSpeed({ check, fresh, evaluate, send, click, waitFor, readState }) {
  const store = body => evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();try{${body}}finally{s.close()}})()`);
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const idle = () => evaluate("import('./src/app.mjs').then(app => app.whenIdle())");
  const puts = () => evaluate('window.puts');
  const notes = '[data-session-field=notes]';
  const reload = async () => { await send('Page.reload'); await waitFor("document.querySelector('#start-form')"); };
  const open = async state => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: COUNTERS });
    await store(`await s.save(${JSON.stringify(state)});`);
    await reload();
  };
  const startCounted = async () => {
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await waitFor("document.querySelector('.session-toolbar')");
    await click('[data-action=confirm-row]');
    await waitFor("document.querySelector('.session-row.done')");
    await idle(); await pause(200);
  };
  // 備註在結束後的訓練裡填。
  const openPast = () => historyOpener({ click, waitFor })('past-1');
  // 只送 input 事件，等同還在欄位裡打字。
  const type = text => evaluate(`(()=>{const input=document.querySelector('${notes}');input.value=${JSON.stringify(text)};input.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  const savedNote = async () => (await readState()).sessions.at(-1).notes;

  await check('R7 勾一組只寫入一次；切頁、看設定與讀取資料都不寫入', () => fresh(async () => {
    await open(trainedState(0, 2));
    await startCounted();
    const before = await puts();
    await click('.session-row:not(.done) [data-action=confirm-row]');
    await waitFor("document.querySelectorAll('.session-row.done').length === 2");
    await idle(); await pause(300);
    assert.equal(await puts() - before, 1);
    await click('[data-action=leave-session]');
    for (const tab of ['history', 'plan', 'profile', 'training']) { await click(`[data-tab=${tab}]`); await pause(100); }
    await readState();
    assert.equal(await puts() - before, 1);
  }));

  await check('R7 備註連打 12 個字最多寫入兩次；切到背景時立刻存', () => fresh(async () => {
    await open(trainedState(0, 2));
    await openPast();
    const before = await puts();
    for (let i = 1; i <= 12; i++) { await type('字'.repeat(i)); await pause(80); }
    assert.equal(await evaluate("document.querySelector('#save-status').textContent"), '正在保存…');
    await waitFor("document.querySelector('#save-status').textContent === '本機已存'");
    assert.ok(await puts() - before <= 2, String(await puts() - before));
    assert.equal(await savedNote(), '字'.repeat(12));
    await type('切出去前');
    await evaluate("(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden})()");
    await pause(300);
    assert.equal(await savedNote(), '切出去前');
    await type('返回前');
    await click('[data-action=leave-session]');
    await idle();
    assert.equal(await savedNote(), '返回前');
  }));

  await check('R7 打完備註馬上重新整理也不遺失；之後在別處改過就不蓋掉', () => fresh(async () => {
    await open(trainedState(0, 2));
    await openPast();
    await type('最後一句');
    await reload();
    await idle();
    assert.equal(await savedNote(), '最後一句');
    const id = (await readState()).sessions.at(-1).id;
    const draft = before => evaluate(`(async()=>{const {SCHEMA_VERSION}=await import('./src/core.mjs');localStorage.setItem('training-notebook-draft-v1:note:closed',JSON.stringify({schemaVersion:SCHEMA_VERSION,accountId:null,id:'${id}',before:${JSON.stringify(before)},notes:'沒寫完',savedAt:Date.now()}))})()`);
    await draft('舊內容');
    await reload(); await idle();
    assert.equal(await savedNote(), '最後一句');
    await draft('最後一句');
    await reload(); await idle();
    assert.equal(await savedNote(), '沒寫完');
    assert.equal(await evaluate("Object.keys(localStorage).filter(name=>name.startsWith('training-notebook-draft-v1:')).length"), 0);
  }));

  await check('R7 備份清單只讀新的備份，筆數、順序與還原結果不變', () => fresh(async () => {
    const small = trainedState(0, 1), large = trainedState(0, 3);
    await open(small);
    await store(`await s.importJSON(${JSON.stringify(exportJSON(large))}); await s.importJSON(${JSON.stringify(exportJSON(small))});`);
    await reload();
    const list = () => evaluate("Array.from(document.querySelectorAll('.backup-item small'), item => item.textContent)");
    const openList = async () => {
      await click('[data-tab=profile]');
      await click('[data-section=backups]');
      await waitFor("document.querySelector('[data-action=restore-backup]')");
    };
    await openList();
    assert.deepEqual(await list(), ['3 次訓練 · 1 個課表版本', '1 次訓練 · 1 個課表版本']);
    const reads = await evaluate('window.backupReads');
    await click('[data-tab=training]');
    await openList();
    assert.equal(await evaluate('window.backupReads'), reads, '看過的備份不再整份讀出');
    await click('[data-action=restore-backup]');
    await waitFor("document.querySelectorAll('[data-action=restore-backup]').length === 3 || document.querySelector('#start-form')");
    await idle();
    assert.equal((await readState()).sessions.length, 3);
    const summaries = await store('return [await s.backupSummaries(), (await s.listBackups()).map(b => ({ id: b.id, createdAt: b.createdAt, sessions: b.state.sessions.length, plans: b.state.programs.length }))]');
    assert.deepEqual(summaries[0], summaries[1]);
  }));

  await check('R7 沿用檢查過的內容時，外部改動與其他分頁的寫入都不會混淆', () => fresh(async () => {
    await open(trainedState(0, 2));
    const result = await store(`
      const other = await (await import('./src/storage.mjs')).openStore();
      const first = await s.load();
      first.sessions[0].notes = '直接改讀出的物件';
      const untouched = (await s.load()).sessions[0].notes;
      const mine = await s.load(), theirs = await other.load();
      await other.save({ ...theirs, sessions: theirs.sessions.map((x, i) => i ? x : { ...x, notes: '另一頁' }) }, { base: theirs });
      await s.save({ ...mine, sessions: mine.sessions.map((x, i) => i ? { ...x, notes: '這一頁' } : x) }, { base: mine });
      const both = (await s.load()).sessions.map(x => x.notes);
      let rejected = '';
      const bad = structuredClone(await s.load()); bad.sessions[0].rows[0].actual.rpe = 99;
      try { await s.save(bad); } catch (error) { rejected = error.message; }
      const after = (await other.load()).sessions.map(x => x.notes); other.close();
      return { untouched, both, rejected, after };`);
    assert.deepEqual([result.untouched, result.both, result.after], ['', ['另一頁', '這一頁'], ['另一頁', '這一頁']]);
    assert.match(result.rejected, /RPE/);
  }));
}
