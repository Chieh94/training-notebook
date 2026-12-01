// P60 A：只連本專案；登入資訊只在互動終端與記憶體，報表不含識別資料。
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual, promisify } from 'node:util';
import { createState } from '../src/core.mjs';
import { PROJECT_URL, PUBLISHABLE_KEY } from '../src/supabase.mjs';
import { permissionCases } from './check-supabase-permissions.mjs';

export { PROJECT_URL };
const root = fileURLToPath(new URL('../', import.meta.url));
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
  && value !== '00000000-0000-0000-0000-000000000000';
const tables = ['training_documents', 'training_history'];
const reasonText = {
  INPUT: '輸入不符要求，未繼續測試。', NETWORK: '連線失敗或逾時，已停止。',
  CHECK: '檢查未符合預期，已停止；請看最後一項 FAIL。',
  AUTH: '驗證碼登入未成功；請核對終端所填 Email，重新執行並使用該輪最新驗證碼。',
  OTP: '驗證碼錯誤或已過期（otp_expired）；請重新執行並輸入該輪寄出的最新驗證碼。',
  CODE_LENGTH: '驗證碼需為 6 位數；若最新郵件為 8 位，請先將此專案的 Email OTP Length 設為 6，再重新執行取得新驗證碼。',
  IDENTITY: '甲乙是同一帳號，已停止；請改用另一個 Email 建立專用全新乙帳號。',
  EXISTING: '乙已有主表或歷史資料，已停止；請使用專用全新乙帳號。',
  INTERRUPTED: '操作中止或本機檢查失敗，未繼續測試。',
};
class CheckFailure extends Error { constructor(reason) { super(reasonText[reason]); this.reason = reason; } }

export function parseArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index++) {
    const flag = args[index];
    if (flag === '--help' && args.length === 1) return { help: true };
    if (!['--owner-id', '--report'].includes(flag) || options[flag] || !args[index + 1] || args[index + 1].startsWith('--')) {
      throw new CheckFailure('INPUT');
    }
    options[flag] = args[++index];
  }
  if (options['--owner-id'] && !uuid(options['--owner-id'])) throw new CheckFailure('INPUT');
  return { ownerId: options['--owner-id'], reportPath: options['--report'] };
}

export function containsPrivilegedKey(text) {
  if (/\bsb_secret_[A-Za-z0-9_-]{10,}/.test(text) || /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text)) return true;
  for (const token of text.match(/\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g) || []) {
    try { if (JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).role === 'service_role') return true; } catch {}
  }
  return false;
}

export async function scanRepositorySecrets() {
  const { stdout } = await promisify(execFile)('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  const files = new Set([...stdout.split('\0').filter(Boolean), 'tools/check-cross-account.mjs', 'tests/cross-account.test.mjs']);
  for (const name of files) if (containsPrivilegedKey(await readFile(path.join(root, name), 'utf8'))) return false;
  return true;
}

// route 不接受完整網址、其他來源或任意 API；重新導向一律拒絕。
export function projectRequester(fetchImpl = globalThis.fetch) {
  return async (route, { method = 'GET', body, token } = {}) => {
    if (typeof route !== 'string' || !route.startsWith('/') || route.startsWith('//')
        || !['GET', 'POST', 'PATCH'].includes(method)) throw new CheckFailure('INPUT');
    const url = new URL(route, PROJECT_URL);
    if (url.origin !== PROJECT_URL || !/^\/(?:auth\/v1\/(?:otp|verify|logout)|rest\/v1\/(?:training_documents|training_history|rpc\/(?:upload_training|save_training_conflict)))$/.test(url.pathname)) {
      throw new CheckFailure('INPUT');
    }
    let response;
    try {
      response = await fetchImpl(url.href, {
        method, headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20000),
      });
    } catch { throw new CheckFailure('NETWORK'); }
    let data = null;
    try { data = await response.json(); } catch {}
    return { status: response.status, data };
  };
}

const ok = response => response.status >= 200 && response.status < 300;
const denied = response => [401, 403].includes(response.status) && response.data?.code === '42501';
const authCodes = new Set(['otp_expired', 'otp_disabled', 'over_email_send_rate_limit', 'email_address_invalid', 'signup_disabled']);
const safeCode = value => typeof value === 'string' && (/^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(value) || authCodes.has(value)) ? value : null;
const responseCode = data => safeCode(data?.error_code) ?? safeCode(data?.code);

export async function checkCrossAccount({ ownerId, email, readCode, fetchImpl = globalThis.fetch,
  checkRepo = scanRepositorySecrets, onResult = () => {} } = {}) {
  const report = { project: PROJECT_URL, startedAt: new Date().toISOString(), passed: false, results: [],
    limitations: [
      '甲直接寫表以乙直接寫自己的兩表代表相同 authenticated 角色權限。',
      '只持有乙憑證，未取得甲資料、修訂與副本的前後快照；甲 UUID 由使用者提供，工具無法證明該帳號存在。',
      '不刪除測試帳號或資料；不驗雙機與 iPhone 實機。',
    ] };
  const request = projectRequester(fetchImpl);
  let token = null, accountId = null;
  const record = async (name, passed, response = null, reason = 'CHECK') => {
    const result = { name, passed: !!passed, status: response?.status ?? null, code: responseCode(response?.data) };
    report.results.push(result);
    await onResult(result);
    if (!passed) throw new CheckFailure(reason);
  };
  const authenticated = (route, options) => request(route, { ...options, token });
  const read = (table, who, columns = '*') => authenticated(`/rest/v1/${table}?user_id=eq.${encodeURIComponent(who)}&select=${columns}`);
  try {
    if (!uuid(ownerId) || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof readCode !== 'function') throw new CheckFailure('INPUT');
    ownerId = ownerId.toLowerCase(); email = email.trim();
    await record('前端與 repo：未發現高權限金鑰', await checkRepo());
    for (const item of permissionCases()) {
      const response = await request(item.route, { method: item.method, body: item.body });
      await record(item.name, denied(response), response);
    }
    let response = await request('/auth/v1/otp', { method: 'POST', body: { email, create_user: true } });
    await record('乙驗證碼寄送', ok(response), response);
    let code = await readCode();
    if (!/^[0-9]{6}$/.test(code)) throw new CheckFailure('CODE_LENGTH');
    response = await request('/auth/v1/verify', { method: 'POST', body: { type: 'email', email, token: code } });
    code = null;
    if (typeof response.data?.access_token === 'string') token = response.data.access_token;
    accountId = typeof response.data?.user?.id === 'string' ? response.data.user.id.toLowerCase() : null;
    const authReason = !ok(response) && responseCode(response.data) === 'otp_expired' ? 'OTP' : 'AUTH';
    await record('驗證碼登入成功', ok(response) && token && uuid(accountId)
      && typeof response.data?.user?.email === 'string' && response.data.user.email.toLowerCase() === email.toLowerCase(), response, authReason);
    response = null; // 不保留完整登入回應；不用 refresh token。
    await record('甲乙為不同帳號', accountId !== ownerId, null, 'IDENTITY');
    for (const table of tables) {
      const own = await read(table, accountId, 'user_id');
      await record(`乙開始前 ${table} 為空`, ok(own) && Array.isArray(own.data) && own.data.length === 0, own, 'EXISTING');
    }
    for (const table of tables) {
      const other = await read(table, ownerId, 'user_id');
      await record(`乙讀不到甲 ${table}`, ok(other) && Array.isArray(other.data) && other.data.length === 0, other);
    }
    for (const [label, who] of [['乙自己', accountId], ['甲', ownerId]]) {
      for (const table of tables) {
        // 若權限誤開，NOT NULL 仍會擋住；約束錯誤不能充當權限測試成功。
        const body = { user_id: who, data: null, schema_version: 1, revision: 1, session_count: 0,
          ...(table === 'training_documents' ? { upload_id: randomUUID(), updated_at: new Date().toISOString(), device: 'P60-check' }
            : { created_at: new Date().toISOString(), kind: 'conflict' }) };
        const inserted = await authenticated(`/rest/v1/${table}`, { method: 'POST', body });
        await record(`乙直接新增${label} ${table} 被拒`, denied(inserted), inserted);
        const updated = await authenticated(`/rest/v1/${table}?user_id=eq.${who}`, { method: 'PATCH', body: { data: null } });
        await record(`乙直接修改${label} ${table} 被拒`, denied(updated), updated);
      }
    }
    for (const name of ['upload_training', 'save_training_conflict']) {
      for (const parameter of ['user_id', 'p_user_id']) {
        const body = { p_base_revision: -1, p_data: null, [parameter]: ownerId,
          ...(name === 'upload_training' ? { p_upload_id: randomUUID(), p_device: 'P60-check' } : {}) };
        const rejected = await authenticated(`/rest/v1/rpc/${name}`, { method: 'POST', body });
        await record(`${name} 不接受頂層 ${parameter}`, rejected.status === 404 && rejected.data?.code === 'PGRST202', rejected);
      }
    }
    const first = { ...createState(new Date().toISOString().slice(0, 10)), user_id: ownerId, p_user_id: ownerId };
    first.profile.background = 'P60 乙帳號測試資料（第一次）';
    const second = structuredClone(first); second.profile.background = 'P60 乙帳號測試資料（第二次）';
    for (const [base, data] of [[0, first], [1, second]]) {
      const uploadId = randomUUID();
      const uploaded = await authenticated('/rest/v1/rpc/upload_training', { method: 'POST',
        body: { p_base_revision: base, p_data: data, p_upload_id: uploadId, p_device: 'P60-check' } });
      await record(`乙函式上傳成功 r${base + 1}`, ok(uploaded) && uploaded.data?.status === 'ok'
        && uploaded.data.revision === base + 1 && uploaded.data.upload_id === uploadId, uploaded);
      const own = await read('training_documents', accountId);
      await record(`資料內夾帶甲 id 仍只讀回乙主表 r${base + 1}`, ok(own) && own.data?.length === 1
        && own.data[0].user_id === accountId && own.data[0].revision === base + 1
        && own.data[0].upload_id === uploadId && isDeepStrictEqual(own.data[0].data, data), own);
    }
    const before = await read('training_documents', accountId);
    await record('乙衝突副本前主表可讀', ok(before) && before.data?.length === 1 && before.data[0].revision === 2, before);
    const normal = await read('training_history', accountId);
    await record('乙第二次上傳產生自己的 r1 一般歷史', ok(normal) && normal.data?.length === 1
      && normal.data[0].user_id === accountId && normal.data[0].kind === 'normal' && normal.data[0].revision === 1
      && isDeepStrictEqual(normal.data[0].data, first), normal);
    const conflict = structuredClone(second); conflict.profile.background = 'P60 乙帳號衝突副本';
    const saved = await authenticated('/rest/v1/rpc/save_training_conflict', { method: 'POST', body: { p_base_revision: 2, p_data: conflict } });
    await record('乙函式保存衝突副本成功', ok(saved) && saved.data?.status === 'ok' && saved.data.revision === 2, saved);
    const history = await read('training_history', accountId);
    await record('衝突資料內夾帶甲 id 仍只歸乙，且一般歷史保留', ok(history) && history.data?.length === 2
      && history.data.every(row => row.user_id === accountId)
      && history.data.some(row => row.kind === 'normal' && row.revision === 1 && isDeepStrictEqual(row.data, first))
      && history.data.some(row => row.kind === 'conflict' && row.revision === 2 && isDeepStrictEqual(row.data, conflict)), history);
    const after = await read('training_documents', accountId);
    await record('保存衝突副本未改乙主表及修訂', ok(after) && isDeepStrictEqual(before.data, after.data), after);
    for (const table of tables) {
      const other = await read(table, ownerId, 'user_id');
      await record(`測試後乙仍讀不到甲 ${table}`, ok(other) && Array.isArray(other.data) && other.data.length === 0, other);
    }
    report.passed = true;
  } catch (error) { report.stoppedReason = reasonText[error instanceof CheckFailure ? error.reason : 'INTERRUPTED']; }
  finally {
    if (token) {
      try {
        const loggedOut = await authenticated('/auth/v1/logout?scope=local', { method: 'POST' });
        await record('乙測試 session 已登出', ok(loggedOut), loggedOut);
      } catch { report.passed = false; report.logoutFailed = true; }
    }
    token = null; accountId = null; email = null; ownerId = null;
    report.finishedAt = new Date().toISOString();
  }
  return report;
}

async function question(label) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try { return (await terminal.question(label)).trim(); } finally { terminal.close(); }
}
export async function hiddenCode({ input = process.stdin, output = process.stdout } = {}) {
  output.write('乙的 6 位數驗證碼（不顯示；Ctrl+C 取消）：');
  return new Promise((resolve, reject) => {
    let value = '', finished = false;
    const finish = (error) => {
      if (finished) return;
      finished = true;
      input.off('keypress', receive); input.setRawMode(false); input.pause(); output.write('\n');
      const result = value; value = ''; error ? reject(error) : resolve(result);
    };
    const receive = (char, key = {}) => {
      if (key.ctrl && ['c', 'd'].includes(key.name)) { finish(new CheckFailure('INTERRUPTED')); return; }
      if (key.ctrl || key.meta) return;
      if (['return', 'enter'].includes(key.name)) { finish(); return; }
      if (key.name === 'backspace') value = value.slice(0, -1);
      else if (/^\d$/.test(char)) value += char;
    };
    // 內建 parser 跨 chunk 辨識 ESC[200~/201~ 等控制序列，不能從 raw bytes 抽數字。
    emitKeypressEvents(input);
    input.on('keypress', receive); input.setRawMode(true); input.resume();
  });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log('用法：node tools/check-cross-account.mjs [--owner-id 甲UUID] [--report 新報表.json]\n'
      + '只連固定 Supabase 專案；先確認新版 SQL 已重貼。甲 UUID 可在終端輸入。\n'
      + '乙 Email 與驗證碼只在終端輸入；驗證碼不回顯，不接受 argv／環境變數／檔案憑證。\n'
      + '請用專用全新乙帳號；測試會建立乙主表與兩種歷史，不刪除資料。報表不含 Email、UUID、驗證碼或 token。');
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new CheckFailure('INPUT');
  console.log(`P60 A 權限檢查：${PROJECT_URL}\n請使用專用全新乙帳號；測試會建立乙自己的資料與歷史。`);
  if ((await question('已在此專案重貼新版 supabase/schema.sql 並成功？輸入 yes 繼續：')).toLowerCase() !== 'yes') throw new CheckFailure('INPUT');
  const ownerId = options.ownerId ?? await question('甲的真實 User UID（本專案 Authentication → Users）：');
  const email = await question('乙的 Email：');
  const report = await checkCrossAccount({ ownerId, email, readCode: hiddenCode, onResult: result => {
    console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.name}${result.status ? ` HTTP ${result.status}` : ''}${result.code ? ` ${result.code}` : ''}`);
  } });
  if (options.reportPath) {
    const destination = path.resolve(options.reportPath);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    console.log(`去識別報表：${destination}`);
  }
  console.log(report.passed ? '可執行的 P60 A 檢查通過。' : report.stoppedReason || '檢查未全部通過。');
  for (const limitation of report.limitations) console.log(`範圍：${limitation}`);
  if (report.logoutFailed) console.log('測試 session 登出未成功；本工具不保存憑證，請待此 session 到期。');
  if (!report.passed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(() => { console.error('工具已停止：請確認互動終端、參數與新報表路徑；未輸出登入資訊。'); process.exitCode = 1; });
}
