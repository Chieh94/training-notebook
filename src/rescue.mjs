import { getLanguage, t } from './i18n.mjs';
import { parseBackup } from './storage.mjs';
import { checkedCloud, sessionCount } from './sync.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const when = value => { const date = new Date(value); return Number.isNaN(date.getTime()) ? t('時間不明') : date.toLocaleString(getLanguage()); };

// 原始內容照存，不整理也不檢查，之後才有機會人工修復。
export const damagedFile = record => JSON.stringify(record.state ?? null, null, 2);

// R5：本機資料讀不進來時的畫面。沒有 store 或資料其實完好時，只說明原因。
export async function showRescue(main, { error, store, api, download, reload = () => location.reload() }) {
  let damage = { damaged: false, raw: null, newer: false, choices: [] };
  try { if (store) damage = await store.inspectDamage(); } catch { /* 連原始內容都讀不到時，只能顯示原因。 */ }
  const signedIn = Boolean(api.getSession());
  const button = (choice, index) => {
    const title = choice.kind === 'current' ? t('保留目前紀錄，重設同步資訊') : t('還原最近一份可用的備份');
    return `<section class="stack rescue-choice"><p><strong>${title}</strong><br><small>${esc(t('{time} · {count} 筆訓練', { time: when(choice.createdAt), count: sessionCount(choice.state) }))}</small></p>
      <button type="button" class="${index ? '' : 'primary'}" data-rescue="restore" data-index="${index}">${t('用這份重新開啟')}</button></section>`;
  };
  const repair = damage.damaged && !damage.newer ? `
    <p>${t('取代前會先把目前讀不出來的內容另外留存，之後仍可到「備份與還原」下載。')}</p>
    ${damage.choices.length ? damage.choices.map(button).join('') : `<p>${t('這台裝置沒有可用的備份。')}</p>`}
    ${signedIn ? `<section class="stack rescue-choice"><p><strong>${t('改用雲端的資料')}</strong><br><small>${t('還沒上傳的修改不會包含在內。')}</small></p><button type="button" data-rescue="cloud">${t('從雲端下載')}</button></section>` : ''}
    <section class="stack rescue-choice"><label class="field"><span>${t('選擇 JSON 備份檔')}</span><input class="file-input" type="file" accept="application/json,.json"></label>
      <button type="button" data-rescue="import">${t('用這個檔案重新開啟')}</button></section>` : '';
  main.innerHTML = `<section class="card stack" id="rescue"><h1>${t('暫時無法開啟本機資料')}</h1><p>${esc(t(error.message))}</p>
    ${damage.newer ? `<p>${t('這份資料由較新版本的 App 儲存，請更新 App 後再開啟。')}</p>`
    : damage.damaged ? '' : `<p class="muted">${t('請確認瀏覽器允許這個網站使用本機儲存空間，再重新整理。')}</p>`}
    ${damage.raw ? `<p>${t('先下載一份原始資料留底。')}</p><button type="button" data-rescue="download">${t('下載原始資料')}</button>` : ''}
    ${repair}<p class="notice error" role="alert" data-rescue-error hidden></p></section>`;
  // 有救援選項時收起蓋在上面的「請重新整理」提示。
  if (damage.raw) document.querySelector('#login-recovery').hidden = true;
  const panel = main.querySelector('#rescue'), failure = panel.querySelector('[data-rescue-error]');
  const actions = {
    download() { download(damagedFile(damage.raw), 'training-notebook-original.json', 'application/json'); },
    async restore(target) { await replace(damage.choices[Number(target.dataset.index)].state); },
    async import() {
      const file = panel.querySelector('input[type=file]').files[0];
      if (!file) throw new Error(t('請先選擇備份檔。'));
      await replace(parseBackup(await file.text()));
    },
    async cloud() {
      const accountId = api.getSession()?.user.id;
      const cloud = checkedCloud(await api.readCloud());
      if (!cloud) throw new Error(t('雲端沒有這個帳號的資料。'));
      await replace(cloud.data, { accountId, baseRevision: cloud.revision, modifiedAt: cloud.updated_at, lastSyncedAt: new Date().toISOString() });
    },
  };
  async function replace(state, sync) {
    if (!confirm(t('要用這份資料取代讀不出來的內容嗎？共 {count} 筆訓練。', { count: sessionCount(state) }))) return;
    await store.replaceDamaged(state, sync);
    reload();
  }
  panel.addEventListener('click', async event => {
    const target = event.target.closest('[data-rescue]');
    if (!target || panel.inert) return;
    failure.hidden = true; panel.inert = true;
    try { await actions[target.dataset.rescue](target); }
    catch (reason) { failure.textContent = t(reason.message); failure.hidden = false; }
    finally { panel.inert = false; }
  });
}
