import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json; charset=utf-8' };
function contentPolicy(html = '') {
  const hashes = { script: [], style: [] };
  for (const [, tag, source] of html.replace(/\r\n?/g, '\n').matchAll(/<(script|style)\b[^>]* data-login-bootstrap[^>]*>([\s\S]*?)<\/\1>/g)) {
    hashes[tag].push("'sha256-" + createHash('sha256').update(source).digest('base64') + "'");
  }
  return `default-src 'self'; script-src 'self' ${hashes.script.join(' ')}; style-src 'self' ${hashes.style.join(' ')}; img-src 'self' data:; connect-src 'self' https://qdpiguoxuchtuzbdcohz.supabase.co; worker-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`;
}
const assetPolicy = contentPolicy();
export function createServer({ transform } = {}) {
  return http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      const name = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
      if (!/^(index\.html|styles\.css|sw\.js|manifest\.webmanifest|src\/[a-z0-9-]+\.mjs|icons\/[a-z0-9-]+\.(svg|png)|figures\/[a-z0-9-]+-(1|2|3|thumb)\.svg)$/.test(name)) {
        response.writeHead(404).end('Not found'); return;
      }
      let data = await readFile(path.join(root, name));
      // Pair the policy with these exact trusted bytes, before any test-only transformation.
      const policy = name === 'index.html' ? contentPolicy(data.toString('utf8')) : assetPolicy;
      if (transform) data = transform(name, data);
      response.writeHead(200, {
        'Content-Type': types[path.extname(name)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': policy,
      });
      response.end(data);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Local resource unavailable');
    }
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  const server = createServer();
  server.on('error', error => { console.error(error.message); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log(`訓練筆記：http://127.0.0.1:${port}（僅本機）`));
}
