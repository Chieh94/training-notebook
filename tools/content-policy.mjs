import { createHash } from 'node:crypto';

// 正式站（GitHub Pages）不能送回應標頭，同一份政策另以 <meta> 寫進 index.html；本機伺服器兩者都送。
export const SUPABASE_ORIGIN = 'https://qdpiguoxuchtuzbdcohz.supabase.co';

export function contentPolicy(html = '', { meta = false } = {}) {
  const hashes = { script: [], style: [] };
  for (const [, tag, source] of html.replace(/\r\n?/g, '\n').matchAll(/<(script|style)\b[^>]* data-login-bootstrap[^>]*>([\s\S]*?)<\/\1>/g)) {
    hashes[tag].push("'sha256-" + createHash('sha256').update(source).digest('base64') + "'");
  }
  const policy = `default-src 'self'; script-src 'self' ${hashes.script.join(' ')}; style-src 'self' ${hashes.style.join(' ')}; img-src 'self' data:; connect-src 'self' ${SUPABASE_ORIGIN}; worker-src 'self'; object-src 'none'; base-uri 'self'`;
  // frame-ancestors 只在回應標頭有效，放進 <meta> 會被瀏覽器忽略並警告。
  return meta ? policy : `${policy}; frame-ancestors 'none'`;
}

export function metaPolicyTag(html) {
  return `<meta http-equiv="Content-Security-Policy" content="${contentPolicy(html, { meta: true })}">`;
}

// 放在 charset 之後、任何內嵌樣式或腳本之前；重寫時先拿掉舊標籤，雜湊只取決於內嵌內容。
export function withMetaPolicy(html) {
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  const stripped = html.replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*">\r?\n?[ \t]*/, '');
  const charset = /(<meta charset="utf-8">)(\r?\n)([ \t]*)/;
  if (!charset.test(stripped)) throw new Error('index.html 缺少 <meta charset="utf-8">');
  return stripped.replace(charset, (_, tag, newline, indent) => `${tag}${eol}${indent}${metaPolicyTag(stripped)}${eol}${indent}`);
}

export function currentMetaPolicy(html) {
  return /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html)?.[1] ?? null;
}
