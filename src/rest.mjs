import { t } from './i18n.mjs';
import { rowStatus } from './core.mjs';

const storageKey = 'fitness.active-rest';
const recoverKey = 'fitness.last-rest';
const finishedDisplayMs = 4000;
// 離開太久才回來就不再提醒這次休息。
const returnWindowMs = 10 * 60000;

export { clockText as restClock } from './set-times.mjs';

export function firstEffectiveConfirmation(before, after) {
  return !before.confirmed && !before.confirmedAt && Boolean(after.confirmedAt) && rowStatus(after).done;
}

export function shortcutURL(name, seconds) {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(seconds)}`;
}

// 每個分頁保留自己的截止時刻。重新載入時只讀取此短期狀態，不放入訓練資料或備份。
export function createRestTimer({ storage, sourceStorage, recoverStorage, now = Date.now, onElapsed = () => {} } = {}) {
  let active = null;
  let sourceRowId;
  const sourcePrefix = 'fitness.rest-source.';
  try {
    const saved = JSON.parse(storage?.getItem(storageKey) ?? 'null');
    if (Number.isFinite(saved?.endsAt) && typeof saved.notified === 'boolean') active = saved;
    if (active?.sourceKey?.startsWith(sourcePrefix)) {
      const source = JSON.parse(sourceStorage?.getItem(active.sourceKey) ?? 'null');
      if (source?.endsAt === active.endsAt) sourceRowId = source.sourceRowId;
    }
    // Closed tabs may leave a receipt. Only discard expired receipts from this timer.
    for (let i = (sourceStorage?.length ?? 0) - 1; i >= 0; i--) {
      const key = sourceStorage.key(i);
      if (key?.startsWith(sourcePrefix) && JSON.parse(sourceStorage.getItem(key))?.endsAt <= now()) sourceStorage.removeItem(key);
    }
  } catch { /* 儲存無法使用時，頁面內仍可計時。 */ }

  function saveRecovery() {
    try {
      if (active) recoverStorage?.setItem(recoverKey, JSON.stringify({ ...active, sourceRowId }));
    } catch { /* 關掉重開時不接續，頁面內仍可計時。 */ }
  }
  // 「休息結束」從使用者看得到畫面的那一刻起算 4 秒；離開期間到時的，回來才開始算。
  const expired = timer => now() - timer.endsAt >= returnWindowMs ||
    (Number.isFinite(timer.seenAt) && now() - timer.seenAt >= finishedDisplayMs);
  // 關掉 App 再開：接續還沒到的倒數，或剛到時但還沒看過的「休息結束」。
  function recover() {
    if (active) return false;
    try {
      const saved = JSON.parse(recoverStorage?.getItem(recoverKey) ?? 'null');
      if (!Number.isFinite(saved?.endsAt) || typeof saved.notified !== 'boolean' || expired(saved)) return false;
      ({ sourceRowId, ...active } = saved);
    } catch { return false; }
    persist();
    return true;
  }

  function persist() {
    saveRecovery();
    if (active?.sourceKey && sourceRowId) {
      try { sourceStorage?.setItem(active.sourceKey, JSON.stringify({ sourceRowId, endsAt: active.endsAt })); } catch { /* Keep the in-memory source. */ }
    }
    try {
      if (active) storage?.setItem(storageKey, JSON.stringify(active));
      else storage?.removeItem(storageKey);
    } catch { /* 保留本頁記憶體中的倒數。 */ }
  }

  function skip() {
    if (active?.sourceKey?.startsWith(sourcePrefix)) {
      try { sourceStorage?.removeItem(active.sourceKey); } catch { /* Keep the per-tab reset. */ }
    }
    try {
      if (active && JSON.parse(recoverStorage?.getItem(recoverKey) ?? 'null')?.endsAt === active.endsAt) recoverStorage.removeItem(recoverKey);
    } catch { /* 留著也會因過期而不顯示。 */ }
    active = null;
    sourceRowId = undefined;
    persist();
    return null;
  }

  function read({ notifyElapsed = true, visible = true } = {}) {
    if (!active) return null;
    const difference = active.endsAt - now();
    if (expired(active)) return skip();
    if (difference <= 0 && visible && !Number.isFinite(active.seenAt)) {
      active.seenAt = now();
      persist();
    }
    if (difference <= 0 && !active.notified) {
      active.notified = true;
      persist();
      if (notifyElapsed) onElapsed(active.endsAt);
    }
    return { endsAt: active.endsAt, remaining: Math.max(0, Math.ceil(difference / 1000)), finished: difference <= 0 };
  }

  function start(seconds, confirmedAtMs = now(), sessionId, position, pushOwner) {
    if (!Number.isSafeInteger(seconds) || seconds < 0 || !Number.isFinite(confirmedAtMs)) throw new Error(t('請填有效的休息秒數與確認時間'));
    if (active) skip();
    active = { endsAt: confirmedAtMs + seconds * 1000, notified: false, sessionId };
    // null also records a local-only rest; old timers have no owner field.
    if (pushOwner !== undefined) active.pushOwner = pushOwner;
    if (position) {
      sourceRowId = position.sourceRowId;
      Object.assign(active, { kind: position.kind, nextRowId: position.nextRowId });
      if (sourceStorage) active.sourceKey = sourcePrefix + crypto.randomUUID();
    }
    persist();
    return read();
  }

  function add30() {
    const current = read();
    if (!current || current.finished) return current;
    active.endsAt += 30000;
    persist();
    return read();
  }

  function restoreSessionId(sessions) {
    if (!active || active.sessionId) return;
    // 舊版只存截止時刻。多個場次都可能符合時，保留原倒數與未知歸屬。
    const matches = sessions.filter(session => session.rows.some(row => {
      if (!row.confirmedAt) return false;
      const originalDeadline = Date.parse(row.confirmedAt) + row.exercise.restSeconds * 1000;
      const extension = active.endsAt - originalDeadline;
      return extension >= 0 && extension % 30000 === 0;
    }));
    if (matches.length === 1) {
      active.sessionId = matches[0].id;
      persist();
    }
  }
  return { start, add30, skip, read, recover, restoreSessionId,
    owns(sessionId, rowId, endsAt) {
      return !!active && active.sessionId === sessionId && sourceRowId === rowId && active.endsAt === endsAt && endsAt > now();
    },
    get kind() { return active?.kind; }, get nextRowId() { return active?.nextRowId; },
    get sourceRowId() { return active ? sourceRowId : undefined; },
    get sessionId() { return active?.sessionId; }, get pushOwner() { return active?.pushOwner; }, get endsAt() { return active?.endsAt; } };
}
