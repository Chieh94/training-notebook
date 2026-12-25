import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageGate } from '../src/storage.mjs';
import { embeddedBrowser } from '../src/cloud-ui.mjs';

const leave = (page, persisted = true) => page.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }));
class Transaction extends EventTarget {
  aborted = false;
  abort() { this.aborted = true; this.dispatchEvent(new Event('abort')); }
}

test('P391 Safari 核心離開頁面時中止交易，回來後重做，期間不開新的', async () => {
  const page = new EventTarget(), gate = createPageGate(page, true), opened = [];
  const operation = () => new Promise((resolve, reject) => {
    const transaction = gate.track(new Transaction()); opened.push(transaction);
    transaction.addEventListener('abort', () => reject(new Error('aborted')));
    transaction.addEventListener('complete', () => resolve('done'));
  });
  const first = gate.run(operation);
  leave(page); assert.equal(opened[0].aborted, true);
  const second = gate.run(operation);
  await new Promise(resolve => setTimeout(resolve, 5)); assert.equal(opened.length, 1);
  page.dispatchEvent(new Event('pageshow'));
  await new Promise(resolve => setTimeout(resolve, 5)); assert.equal(opened.length, 3);
  for (const transaction of opened.slice(1)) transaction.dispatchEvent(new Event('complete'));
  assert.deepEqual(await Promise.all([first, second]), ['done', 'done']);
});

test('P391 頁面真的關閉或其他瀏覽器不中止；一般失敗照常回報', async () => {
  for (const [webkit, persisted] of [[true, false], [false, true]]) {
    const page = new EventTarget(), gate = createPageGate(page, webkit), transaction = gate.track(new Transaction());
    leave(page, persisted); assert.equal(transaction.aborted, false);
    assert.equal(await gate.run(async () => 1), 1);
  }
  await assert.rejects(createPageGate(new EventTarget(), true).run(async () => { throw new Error('壞了'); }), /壞了/);
});

test('P391 辨認聊天與社群 App 內建的瀏覽器', () => {
  const phone = 'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) ';
  for (const agent of ['Chrome/140.0 Mobile Safari/537.36 Line/15.1.0/IAB', 'Chrome/140.0 Mobile Safari/537.36 [FBAN/EMA;FBAV/400]', 'Version/4.0 Instagram 300.0'])
    assert.equal(embeddedBrowser(phone + agent), true, agent);
  for (const agent of ['Chrome/140.0 Mobile Safari/537.36', 'Chrome/140.0 Mobile Safari/537.36 EdgA/140.0', 'SamsungBrowser/28 Mobile Safari/537.36'])
    assert.equal(embeddedBrowser(phone + agent), false, agent);
  assert.equal(embeddedBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1'), false);
});
