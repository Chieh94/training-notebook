import test from 'node:test';
import assert from 'node:assert/strict';
import { createDrafts, DRAFT_DAYS } from '../src/drafts.mjs';

function memory() {
  const define = (target, name, value) => Object.defineProperty(target, name, { value, enumerable: false });
  const storage = {};
  define(storage, 'getItem', name => Object.hasOwn(storage, name) ? storage[name] : null);
  define(storage, 'setItem', (name, value) => { storage[name] = String(value); });
  define(storage, 'removeItem', name => { delete storage[name]; });
  return storage;
}
// 只實作用到的部分：同名鎖一次一個持有者，closeTab 代表分頁關閉。
function lockManager() {
  const held = new Map();
  const tab = () => {
    const mine = new Set();
    return {
      close() { for (const name of mine) held.delete(name); },
      async request(name, options, callback) {
        if (held.has(name)) {
          if (options.ifAvailable) return callback(null);
          await new Promise((resolve, reject) => {
            const poll = setInterval(() => { if (!held.has(name)) { clearInterval(poll); resolve(); } }, 5);
            options.signal?.addEventListener('abort', () => { clearInterval(poll); reject(new Error('aborted')); });
          });
        }
        held.set(name, true); mine.add(name);
        try { return await callback({ name }); } finally { held.delete(name); mine.delete(name); }
      },
    };
  };
  return { tab };
}
let sequence = 0;
async function openTab(manager, storage, tabStorage = memory(), now = () => 1000) {
  const locks = manager.tab();
  const drafts = createDrafts({ storage, tabStorage, locks, now, newId: () => `tab-${++sequence}` });
  await drafts.open();
  return { drafts, tabStorage, close: () => locks.close() };
}

test('R6 重新整理後接回同一分頁的草稿；清除後不再出現', async () => {
  const manager = lockManager(), storage = memory();
  const first = await openTab(manager, storage);
  first.drafts.save('session', { session: { id: 'a' } });
  setTimeout(() => first.close(), 30); // 舊頁面稍晚才放開。
  const again = await openTab(manager, storage, first.tabStorage);
  assert.equal((await again.drafts.claim('session')).session.id, 'a');
  assert.equal(await again.drafts.claim('plan'), null);
  again.drafts.save('session', null);
  assert.equal(await again.drafts.claim('session'), null);
  assert.deepEqual(Object.keys(storage), []);
});
test('R6 另一個分頁還開著時不拿走它的草稿；關閉後由新開的 App 接手一次', async () => {
  const manager = lockManager(), storage = memory();
  const first = await openTab(manager, storage), second = await openTab(manager, storage);
  first.drafts.save('session', { session: { id: 'a' } });
  assert.equal(await second.drafts.claim('session'), null);
  first.close();
  const reopened = await openTab(manager, storage);
  assert.equal((await reopened.drafts.claim('session')).session.id, 'a');
  assert.equal(await second.drafts.claim('session'), null, '已被接手的不會再給別的分頁');
});
test('R6 複製分頁不會共用同一份草稿', async () => {
  const manager = lockManager(), storage = memory();
  const first = await openTab(manager, storage);
  const copied = memory(); copied.setItem('training-notebook-tab', first.tabStorage.getItem('training-notebook-tab'));
  const copy = await openTab(manager, storage, copied);
  assert.notEqual(copied.getItem('training-notebook-tab'), first.tabStorage.getItem('training-notebook-tab'));
  copy.drafts.save('plan', { days: [] });
  assert.equal(await first.drafts.claim('plan'), null);
});
test('R6 過久與壞掉的草稿會清掉；儲存空間不能用時照常運作', async () => {
  const manager = lockManager(), storage = memory();
  const first = await openTab(manager, storage);
  first.drafts.save('session', { session: { id: 'a' } }); first.close();
  storage.setItem('training-notebook-draft-v1:plan:broken', '{');
  storage.setItem('other-setting', 'keep');
  const later = await openTab(manager, storage, memory(), () => 1000 + DRAFT_DAYS * 86400000);
  assert.equal(await later.drafts.claim('session'), null);
  assert.deepEqual(Object.keys(storage), ['other-setting']);
  const blocked = createDrafts({ storage: undefined, tabStorage: undefined, locks: null });
  await blocked.open();
  blocked.save('session', { session: {} });
  assert.equal(await blocked.claim('session'), null);
});
