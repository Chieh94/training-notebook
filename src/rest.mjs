import { t } from './i18n.mjs';
import { rowStatus } from './core.mjs';

const storageKey = 'fitness.active-rest';
const finishedDisplayMs = 4000;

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

  function read() {
    if (!active) return null;
    const difference = active.endsAt - now();
    if (difference <= -finishedDisplayMs) return skip();
    if (difference <= 0 && !active.notified) {
      active.notified = true;
      persist();
      onElapsed();
    }
    return { endsAt: active.endsAt, remaining: Math.max(0, Math.ceil(difference / 1000)), finished: difference <= 0 };
  }

  function start(seconds, confirmedAtMs = now()) {
    if (!Number.isSafeInteger(seconds) || seconds < 0 || !Number.isFinite(confirmedAtMs)) throw new Error(t('請填有效的休息秒數與確認時間'));
    active = { endsAt: confirmedAtMs + seconds * 1000, notified: false };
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
  return { start, add30, skip, read };
}
