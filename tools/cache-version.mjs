import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const workerURL = new URL('sw.js', root);

export async function cacheVersion() {
  const source = await readFile(workerURL, 'utf8');
  const { CACHE_NAME, ASSETS, PRECACHED_FIGURES } = runInNewContext(`${source}\n({ CACHE_NAME, ASSETS, PRECACHED_FIGURES });`, {
    self: { addEventListener() {} },
  }, { timeout: 1000 });
  const hash = createHash('sha256');
  for (const asset of ASSETS) {
    const file = asset === './' ? './index.html' : asset;
    let content = await readFile(new URL(file, root));
    // Git 在 Windows 可能轉換換行；文字資源統一 LF，圖示仍逐位元組計算。
    if (/\.(html|css|mjs|webmanifest|svg)$/.test(file)) {
      content = Buffer.from(content.toString('utf8').replace(/\r\n/g, '\n'));
    }
    hash.update(`${asset}\0${content.length}\0`).update(content);
  }
  return { source, assets: Array.from(ASSETS), figures: Array.from(PRECACHED_FIGURES), current: CACHE_NAME, expected: `training-notebook-${hash.digest('hex')}` };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const version = await cacheVersion();
  if (process.argv[2] === '--write') {
    await writeFile(workerURL, version.source.replace(
      /const CACHE_NAME = '[^']+';/,
      `const CACHE_NAME = '${version.expected}';`,
    ));
  }
  console.log(version.expected);
}
