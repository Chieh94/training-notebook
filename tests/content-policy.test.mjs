import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { contentPolicy, currentMetaPolicy, withMetaPolicy, SUPABASE_ORIGIN } from '../tools/content-policy.mjs';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('P299 index.html 內的 CSP 與本機伺服器政策一致（只少 frame-ancestors）', () => {
  const meta = currentMetaPolicy(html);
  assert.ok(meta, '請執行 node tools/cache-version.mjs --write');
  assert.equal(meta, contentPolicy(html, { meta: true }), '內嵌腳本或樣式改過，請執行 node tools/cache-version.mjs --write');
  assert.equal(contentPolicy(html), `${meta}; frame-ancestors 'none'`);
  assert.doesNotMatch(meta, /frame-ancestors|unsafe-inline|unsafe-eval/);
  assert.match(meta, new RegExp(`connect-src 'self' ${SUPABASE_ORIGIN.replaceAll('.', '\\.')}(;|$)`));
  assert.equal(withMetaPolicy(html), html, '重寫不應再改動已是最新的 index.html');
});

test('P299 CSP 在任何內嵌樣式或腳本之前，且每段內嵌都有雜湊', () => {
  const at = html.indexOf('http-equiv="Content-Security-Policy"');
  assert.ok(at > 0 && at < html.search(/<(style|script)\b/));
  const inline = [...html.matchAll(/<(script|style)\b([^>]*)>/g)].filter(([, , attrs]) => !/\bsrc=/.test(attrs));
  assert.ok(inline.length >= 3);
  for (const [tag] of inline) assert.match(tag, /data-login-bootstrap/, `${tag} 沒有雜湊，正式站會被擋`);
});

test('P299 重寫 meta 時保留換行格式並取代舊政策', () => {
  const sample = '<head>\r\n  <meta charset="utf-8">\r\n  <meta http-equiv="Content-Security-Policy" content="default-src *">\r\n  <script data-login-bootstrap>1</script>\r\n';
  const next = withMetaPolicy(sample);
  assert.equal((next.match(/Content-Security-Policy/g) || []).length, 1);
  assert.doesNotMatch(next, /default-src \*/);
  assert.doesNotMatch(next.replaceAll('\r\n', ''), /\n/);
});
