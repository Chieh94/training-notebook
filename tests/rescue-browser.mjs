// 第二階段驗收：壞資料救援（R5）、同步重試（R8）、刪除復原（S2）、本機草稿（R6）。
import assert from 'node:assert/strict';
import { exportJSON } from '../src/storage.mjs';
import { trainedState } from './data-safety-browser.mjs';

const RETRY_URL = '/rest/v1/training_documents';

export async function checkRescue({ check, fresh, evaluate, send, click, waitFor, readState, screenshot, fixture }) {
  const store = body => evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();try{${body}}finally{s.close()}})()`);
  // 直接改 IndexedDB 裡的原始內容，模擬一筆讀不進來的資料。
  const corrupt = body => evaluate(`new Promise((resolve,reject)=>{const open=indexedDB.open('personal-strength');open.onsuccess=()=>{const db=open.result,tx=db.transaction('documents','readwrite'),docs=tx.objectStore('documents');docs.get('current').onsuccess=event=>{const record=event.target.result;(${body})(record);docs.put(record)};tx.oncomplete=()=>{db.close();resolve(true)};tx.onabort=()=>reject(tx.error)}})`);
  const reload = async selector => { await send('Page.reload'); await waitFor(`document.querySelector(${JSON.stringify(selector)})`); };
  const captureDownload = () => evaluate("(()=>{window.files=[];const create=URL.createObjectURL;URL.createObjectURL=blob=>{window.files.push(blob);return create(blob)}})()");
  const badRpe = 'record => { record.state.sessions[0].rows[0].actual.rpe = 99; }';

  await check('R5 壞資料時可下載原始資料，還原備份後正常開啟，壞掉的內容仍留著', () => fresh(async () => {
    const good = trainedState(0, 3);
    await store(`await s.save(${JSON.stringify(good)}); await s.importJSON(${JSON.stringify(exportJSON(good))});`);
    const before = await readState();
    await corrupt(badRpe);
    await reload('[data-rescue=restore]');
    assert.match(await evaluate("document.querySelector('#rescue').innerText"), /3 筆訓練/);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    await screenshot('rescue.png');
    await captureDownload();
    await click('[data-rescue=download]');
    const original = JSON.parse(await evaluate('window.files[0].text()'));
    assert.equal(original.sessions[0].rows[0].actual.rpe, 99);
    assert.equal(original.sessions.length, 3);
    await click('[data-rescue=restore]');
    await waitFor("document.querySelector('#start-form')");
    assert.deepEqual((await readState()).sessions, before.sessions);
    const kept = await store('return {copy:await s.damagedCopy(), bundle:await s.loadBundle()}');
    assert.equal(kept.copy.state.sessions[0].rows[0].actual.rpe, 99);
    assert.deepEqual([kept.bundle.sync.baseRevision, kept.bundle.sync.editSeq, kept.bundle.sync.syncedSeq], [0, 1, 0]);
    await click('[data-tab=profile]');
    await waitFor("document.querySelector('[data-section=backups]')");
    await click('[data-section=backups]');
    await waitFor("document.querySelector('[data-action=export-damaged]')");
    await captureDownload();
    await click('[data-action=export-damaged]');
    assert.equal(JSON.parse(await evaluate('window.files[0].text()')).sessions[0].rows[0].actual.rpe, 99);
  }));

  await check('R5 沒有備份時可匯入檔案；選錯檔案不會改動內容', () => fresh(async () => {
    const good = trainedState(0, 2);
    await store(`await s.save(${JSON.stringify(good)});`);
    await corrupt(badRpe);
    await reload('[data-rescue=import]');
    assert.equal(await evaluate("document.querySelector('[data-rescue=restore]')"), null);
    const choose = text => evaluate(`(()=>{const data=new DataTransfer();data.items.add(new File([${JSON.stringify(text)}],'b.json',{type:'application/json'}));document.querySelector('#rescue input[type=file]').files=data.files})()`);
    const failure = () => evaluate("document.querySelector('[data-rescue-error]').hidden ? '' : document.querySelector('[data-rescue-error]').textContent");
    await click('[data-rescue=import]');
    await waitFor("!document.querySelector('[data-rescue-error]').hidden");
    assert.equal(await failure(), '請先選擇備份檔。');
    await choose('{"schemaVersion":1}');
    await click('[data-rescue=import]');
    await waitFor("document.querySelector('[data-rescue-error]').textContent !== '請先選擇備份檔。'");
    assert.equal(await store('return (await s.inspectDamage()).raw.state.sessions[0].rows[0].actual.rpe'), 99);
    await choose(exportJSON(good));
    await click('[data-rescue=import]');
    await waitFor("document.querySelector('#start-form')");
    assert.equal((await readState()).sessions.length, 2);
  }));

  await check('R5 只有同步資訊壞掉時保留全部紀錄；較新版本的資料不提供取代', () => fresh(async () => {
    const good = trainedState(0, 2);
    await store(`await s.save(${JSON.stringify(good)});`);
    const before = await readState();
    await corrupt('record => { record.sync.syncedSeq = record.sync.editSeq + 5; }');
    await reload('[data-rescue=restore]');
    assert.match(await evaluate("document.querySelector('.rescue-choice').innerText"), /保留目前紀錄，重設同步資訊/);
    await click('[data-rescue=restore]');
    await waitFor("document.querySelector('#start-form')");
    assert.deepEqual((await readState()).sessions, before.sessions);
    await corrupt('record => { record.state.schemaVersion = 999; }');
    await reload('#rescue');
    assert.match(await evaluate("document.querySelector('#rescue').innerText"), /較新版本/);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-rescue]'),b=>b.dataset.rescue)"), ['download']);
  }));

  await check('R5 已登入時可改從雲端下載，不會把資料傳上去', () => fresh(async () => {
    fixture.rows.clear();
    const cloud = trainedState(0, 4);
    fixture.seed('a', JSON.parse(exportJSON(cloud)));
    await store(`await s.save(${JSON.stringify(trainedState(0, 2))});`);
    await corrupt(badRpe);
    const owner = fixture.accounts.a;
    await evaluate(`localStorage.setItem('training-notebook-auth-v1', ${JSON.stringify(JSON.stringify({ access_token: 'access-a', refresh_token: 'refresh-a', expires_at: 9999999999, user: owner }))})`);
    const uploads = fixture.uploads.length;
    await reload('[data-rescue=cloud]');
    await click('[data-rescue=cloud]');
    await waitFor("document.querySelector('#start-form')");
    await waitFor("document.querySelector('#header-cloud-status').textContent === '已同步'");
    assert.equal((await readState()).sessions.length, 4);
    assert.equal(fixture.uploads.length, uploads);
  }));

  await check('R8 雲端短暫忙線後自動重試，不用再按同步', () => fresh(async () => {
    fixture.rows.clear();
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "window.retryDelays=[];const realTimeout=window.setTimeout;window.setTimeout=(fn,delay,...rest)=>{if(delay===10000||delay===30000){window.retryDelays.push(delay);delay=50}return realTimeout(fn,delay,...rest)};" });
    await store(`await s.save(${JSON.stringify(trainedState(0, 2))});`);
    await evaluate(`localStorage.setItem('training-notebook-auth-v1', ${JSON.stringify(JSON.stringify({ access_token: 'access-a', refresh_token: 'refresh-a', expires_at: 9999999999, user: fixture.accounts.a }))})`);
    fixture.failNext(RETRY_URL); fixture.failNext(RETRY_URL);
    await reload('#start-form');
    await waitFor("document.querySelector('#header-cloud-status').textContent === '已同步'");
    assert.deepEqual(await evaluate("window.retryDelays.filter((delay,index)=>index<2)"), [10000, 30000]);
    assert.equal([...fixture.rows.values()][0].session_count, 2);
    fixture.rows.clear();
  }));
}
