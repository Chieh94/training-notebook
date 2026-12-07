import { t } from './i18n.mjs';
import { rowStatus } from './core.mjs';

const storageKey = 'fitness.active-rest';
const finishedDisplayMs = 4000;

export function restClock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function firstEffectiveConfirmation(before, after) {
  return !before.confirmed && !before.confirmedAt && Boolean(after.confirmedAt) && rowStatus(after).done;
}

export function shortcutURL(name, seconds) {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(seconds)}`;
}

// 每個分頁保留自己的截止時刻。重新載入時只讀取此短期狀態，不放入訓練資料或備份。
export function createRestTimer({ storage, now = Date.now, onElapsed = () => {} } = {}) {
  let active = null;
  try {
    const saved = JSON.parse(storage?.getItem(storageKey) ?? 'null');
    if (Number.isFinite(saved?.endsAt) && typeof saved.notified === 'boolean') active = saved;
  } catch { /* 儲存無法使用時，頁面內仍可計時。 */ }

  function persist() {
    try {
      if (active) storage?.setItem(storageKey, JSON.stringify(active));
      else storage?.removeItem(storageKey);
    } catch { /* 保留本頁記憶體中的倒數。 */ }
  }

  function skip() {
    active = null;
    persist();
    return null;
  }

  function read({ notifyElapsed = true } = {}) {
    if (!active) return null;
    const difference = active.endsAt - now();
    if (difference <= -finishedDisplayMs) return skip();
    if (difference <= 0 && !active.notified) {
      active.notified = true;
      persist();
      if (notifyElapsed) onElapsed(active.endsAt);
    }
    return { endsAt: active.endsAt, remaining: Math.max(0, Math.ceil(difference / 1000)), finished: difference <= 0 };
  }

  function start(seconds, confirmedAtMs = now(), sessionId) {
    if (!Number.isSafeInteger(seconds) || seconds < 0 || !Number.isFinite(confirmedAtMs)) throw new Error(t('請填有效的休息秒數與確認時間'));
    active = { endsAt: confirmedAtMs + seconds * 1000, notified: false, sessionId };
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
  return { start, add30, skip, read, restoreSessionId,
    get sessionId() { return active?.sessionId; }, get endsAt() { return active?.endsAt; } };
}
