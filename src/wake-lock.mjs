// 訓練中螢幕不關：預設關閉，只存在這台裝置。系統隨時可能收回鎖定，回到畫面或下一次點按時再取得。
const KEEP_AWAKE_KEY = 'training-notebook-keep-awake';

export function createKeepAwake({ wakeLock, storage, visible, wanted }) {
  let sentinel = null, requesting = null, visit = null;
  const enabled = () => {
    if (visit !== null) return visit;
    try { return storage?.getItem(KEEP_AWAKE_KEY) === '1'; } catch { return false; }
  };
  const needed = () => Boolean(wakeLock) && enabled() && visible() && wanted();
  async function release() {
    const held = sentinel;
    sentinel = null;
    try { await held?.release(); } catch { /* 系統已先收回。 */ }
  }
  async function sync() {
    if (!needed()) return release();
    if (sentinel || requesting) return requesting;
    requesting = (async () => {
      try {
        const lock = await wakeLock.request('screen');
        sentinel = lock;
        lock.addEventListener('release', () => { if (sentinel === lock) sentinel = null; });
      } catch { /* 省電模式等情況會被拒絕，下一次點按再試。 */ }
    })();
    await requesting;
    requesting = null;
    if (sentinel && !needed()) await release();
  }
  return {
    supported: Boolean(wakeLock), enabled, sync,
    get active() { return Boolean(sentinel); },
    set(value) {
      visit = value;
      try {
        if (value) storage.setItem(KEEP_AWAKE_KEY, '1'); else storage.removeItem(KEEP_AWAKE_KEY);
        visit = null;
      } catch { /* 存不進去時只在這次開啟期間有效。 */ }
      return sync();
    },
  };
}
