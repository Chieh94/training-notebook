import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { withMetaPolicy } from './content-policy.mjs';

const root = new URL('../', import.meta.url);
const workerURL = new URL('sw.js', root);

export async function cacheVersion() {
  const source = await readFile(workerURL, 'utf8');
  const { CACHE_NAME, ASSETS, PRECACHED_FIGURES, ASSET_VERSIONS } = runInNewContext(`${source}\n({ CACHE_NAME, ASSETS, PRECACHED_FIGURES, ASSET_VERSIONS });`, {
    self: { addEventListener() {} },
  }, { timeout: 1000 });
  const hash = createHash('sha256');
  const versions = {};
  for (const asset of ASSETS) {
    const file = asset === './' ? './index.html' : asset;
    let content = await readFile(new URL(file, root));
    // Git 在 Windows 可能轉換換行；文字資源統一 LF，圖示仍逐位元組計算。
    if (/\.(html|css|mjs|webmanifest|svg)$/.test(file)) {
      content = Buffer.from(content.toString('utf8').replace(/\r\n/g, '\n'));
    }
    hash.update(`${asset}\0${content.length}\0`).update(content);
    versions[asset] = createHash('sha256').update(content).digest('hex').slice(0, 16);
  }
  return { source, assets: Array.from(ASSETS), figures: Array.from(PRECACHED_FIGURES), versions: { ...ASSET_VERSIONS }, expectedVersions: versions,
    current: CACHE_NAME, expected: `training-notebook-${hash.digest('hex')}` };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (process.argv[2] === '--write') {
    // 先更新 index.html 的內容安全政策，快取雜湊才會包含它。
    const indexURL = new URL('index.html', root);
    const html = await readFile(indexURL, 'utf8');
    const next = withMetaPolicy(html);
    if (next !== html) await writeFile(indexURL, next);
  }
  const version = await cacheVersion();
  if (process.argv[2] === '--write') {
    await writeFile(workerURL, version.source.replace(
      /const CACHE_NAME = '[^']+';/,
      `const CACHE_NAME = '${version.expected}';`,
    ).replace(
      /const ASSET_VERSIONS = \{[^}]*\};/,
      `const ASSET_VERSIONS = ${JSON.stringify(version.expectedVersions)};`,
    ));
  }
  console.log(version.expected);
}
