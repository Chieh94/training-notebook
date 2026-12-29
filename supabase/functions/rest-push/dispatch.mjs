const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxLateMs = 60_000;
const retryDelayMs = 1000;

// 此功能僅服務 iPhone 主畫面 App。不要讓訂閱欄位成為任意 HTTP 目的地。
export function isApplePushEndpoint(value) {
  if (typeof value !== 'string' || !/^https:\/\/(?:[a-z0-9-]+\.)*push\.apple\.com\/[^\s#]+$/.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password && !url.port && !url.hash;
  } catch { return false; }
}

export async function dispatchDue(jobs, { claim, expire, send, now = Date.now,
  wait = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  const counts = { sent: 0, expired: 0, skipped: 0, failed: 0 };
  // 排程領取後就刪除，Apple 忙線或連線中斷時要在這裡再送一次；同一則通知的標籤相同，不會疊成兩則。
  async function deliver(subscription, payload) {
    try {
      const status = await send(subscription, payload);
      if (status !== 429 && status < 500) return status;
    } catch { /* 逾時或斷線，再送一次。 */ }
    await wait(retryDelayMs);
    return send(subscription, payload);
  }
  async function dispatch(job) {
    const deadline = Date.parse(job?.deadline);
    const lateMs = now() - deadline;
    if (!uuid.test(job?.user_id) || !uuid.test(job?.device_id) || !Number.isSafeInteger(job.version)
        || job.version < 1 || !Number.isFinite(lateMs) || lateMs < 0 || lateMs > maxLateMs) return 'skipped';
    // 資料庫在同一交易中核對目前版本、截止時間並取走排程。
    const target = await claim(job);
    if (!target || now() - deadline > maxLateMs) return 'skipped';
    if (!isApplePushEndpoint(target.subscription?.endpoint)) return 'failed';
    const status = await deliver(target.subscription, {
      type: 'rest-ended', deviceId: job.device_id, version: job.version,
    });
    if (status === 404 || status === 410) {
      await expire(job, target.registration_id);
      return 'expired';
    }
    return status >= 200 && status < 300 ? 'sent' : 'failed';
  }
  // 一次函式呼叫處理整批；限制並行數以免同時擠滿 Edge 的連線額度。
  const iterator = jobs.values();
  async function worker() {
    for (const job of iterator) {
      try { counts[await dispatch(job)]++; }
      catch { counts.failed++; } // 回應只列結果數量，訂閱網址和金鑰不進記錄。
    }
  }
  await Promise.all(Array.from({ length: Math.min(5, jobs.length) }, worker));
  return counts;
}

export function createRestPushHandler({ secret, claim, expire, send, now, wait }) {
  return async request => {
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    if (!secret || secret.length < 32 || request.headers.get('X-Rest-Cron-Secret') !== secret)
      return new Response(null, { status: 403 });
    let batch;
    try { batch = await request.json(); } catch { return new Response(null, { status: 400 }); }
    if (!Array.isArray(batch?.jobs)) return new Response(null, { status: 400 });
    const result = await dispatchDue(batch.jobs, { claim, expire, send, now, wait });
    return Response.json(result, { status: result.failed ? 502 : 200 });
  };
}
