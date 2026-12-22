// R6：還沒存的內容只留在這台裝置的 localStorage，不同步、不計次，也不進備份檔。
// 每個分頁各存一份，並用 Web Lock 表示仍在使用；App 被系統關閉後，下次開啟接回沒有分頁使用的那份。
const PREFIX = 'training-notebook-draft-v1:';
const TAB_KEY = 'training-notebook-tab';
export const DRAFT_DAYS = 30;
const RELOAD_WAIT = 1000;

export function createDrafts({ storage, tabStorage, locks = globalThis.navigator?.locks, now = Date.now, newId = () => crypto.randomUUID() }) {
  let tabId = null;
  const key = (kind, id = tabId) => `${PREFIX}${kind}:${id}`;
  const attempt = operation => { try { return operation(); } catch { return null; } };
  const read = name => attempt(() => {
    const draft = JSON.parse(storage.getItem(name));
    return draft && now() - draft.savedAt < DRAFT_DAYS * 86400000 ? draft : null;
  });
  const remove = name => attempt(() => storage.removeItem(name));
  // 取得後一直持有到分頁關閉。wait 用於重新整理：舊頁面放開的時間可能比新頁面啟動稍晚。
  async function hold(id, wait) {
    if (!locks?.request) return true;
    const waiting = new AbortController(), timer = setTimeout(() => waiting.abort(), RELOAD_WAIT);
    const options = wait ? { signal: waiting.signal } : { ifAvailable: true };
    return new Promise(resolve => {
      locks.request(`${PREFIX}${id}`, options, lock => {
        clearTimeout(timer);
        resolve(Boolean(lock));
        return lock ? new Promise(() => {}) : undefined;
      }).catch(() => resolve(false));
    });
  }
  // 沒有其他分頁使用時才執行，做完就放開。
  async function whenFree(id, operation) {
    if (!locks?.request) return operation();
    return locks.request(`${PREFIX}${id}`, { ifAvailable: true }, lock => lock ? operation() : null).catch(() => null);
  }
  const names = () => attempt(() => Object.keys(storage).filter(name => name.startsWith(PREFIX))) ?? [];
  const idOf = name => name.slice(name.lastIndexOf(':') + 1);
  async function open() {
    const previous = attempt(() => tabStorage.getItem(TAB_KEY));
    const saved = Boolean(previous) && names().some(name => idOf(name) === previous);
    if (previous && await hold(previous, saved)) tabId = previous;
    else { tabId = newId(); await hold(tabId, false); }
    attempt(() => tabStorage.setItem(TAB_KEY, tabId));
    for (const name of names()) if (!read(name)) await whenFree(idOf(name), () => remove(name));
  }
  return {
    open,
    // 先拿這個分頁自己的；沒有時接手最新一份沒有分頁使用的。
    async claim(kind) {
      const own = read(key(kind));
      if (own) return own;
      const others = names().filter(name => name.startsWith(`${PREFIX}${kind}:`))
        .map(name => ({ name, draft: read(name) })).filter(entry => entry.draft)
        .sort((a, b) => b.draft.savedAt - a.draft.savedAt);
      for (const { name } of others) {
        const taken = await whenFree(idOf(name), () => {
          const latest = read(name);
          if (!latest) return null;
          storage.setItem(key(kind), JSON.stringify(latest));
          remove(name);
          return latest;
        });
        if (taken) return taken;
      }
      return null;
    },
    save(kind, value) {
      if (!tabId) return;
      if (value) attempt(() => storage.setItem(key(kind), JSON.stringify({ ...value, savedAt: now() })));
      else remove(key(kind));
    },
  };
}
