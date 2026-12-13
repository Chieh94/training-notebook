import test from 'node:test';
import assert from 'node:assert/strict';
import { cacheVersion } from '../tools/cache-version.mjs';

test('離線資源內容必須與 sw.js 的快取版本一致', async () => {
  const { current, expected, versions, expectedVersions } = await cacheVersion();
  assert.equal(current, expected,
    '離線資源已變動，請先執行 node tools/cache-version.mjs --write，再重跑 node --test。');
  // 每檔雜湊決定換版時哪些檔可沿用前版快取，必須與內容一致。
  assert.deepEqual(versions, expectedVersions,
    '逐檔版本與內容不符，請先執行 node tools/cache-version.mjs --write。');
});
