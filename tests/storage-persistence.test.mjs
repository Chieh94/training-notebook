import test from 'node:test';
import assert from 'node:assert/strict';
import { storagePersistence, MAX_BACKUPS } from '../src/storage.mjs';

function fakeStorage({ persisted = false, grant = false, fail = false } = {}) {
  const calls = [];
  return { calls, async persisted() { calls.push('persisted'); if (fail) throw new Error('x'); return persisted; },
    async persist() { calls.push('persist'); return grant; } };
}

test('P300 只查狀態時不請求永久保存', async () => {
  const storage = fakeStorage();
  assert.equal(await storagePersistence(storage), 'not-persisted');
  assert.deepEqual(storage.calls, ['persisted']);
});

test('P300 已永久保存就不再請求；未保存時請求並回報結果', async () => {
  const kept = fakeStorage({ persisted: true });
  assert.equal(await storagePersistence(kept, { request: true }), 'persisted');
  assert.deepEqual(kept.calls, ['persisted']);
  assert.equal(await storagePersistence(fakeStorage({ grant: true }), { request: true }), 'persisted');
  assert.equal(await storagePersistence(fakeStorage({ grant: false }), { request: true }), 'not-persisted');
});

test('P300 不支援或出錯的瀏覽器不顯示狀態', async () => {
  assert.equal(await storagePersistence(undefined), 'unsupported');
  assert.equal(await storagePersistence({}), 'unsupported');
  assert.equal(await storagePersistence(fakeStorage({ fail: true }), { request: true }), 'unsupported');
});

test('P301 自動備份上限與雲端歷史相同', () => { assert.equal(MAX_BACKUPS, 20); });
