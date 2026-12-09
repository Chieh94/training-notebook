import { prepareForUpdate, waitForFirstLogin, progress, setUpdateChecking } from './app.mjs';
import { t } from './i18n.mjs';
import { createUpdates } from './update.mjs';

const status = document.querySelector('#offline-status');
const panel = document.querySelector('#update-panel');
let offlineError = '', panelMessage = null, showButton = false, updates;
function statusText() { status.textContent = offlineError ? t(offlineError) : navigator.onLine ? '' : t('離線 · 可繼續記錄'); }
function display(message, ready) {
  panelMessage = message;
  showButton = ready;
  panel.textContent = message ? t(message) : '';
  if (!ready) return;
  panel.insertAdjacentHTML('beforeend', `<div class="notice update-notice"><span>${t('新版本已準備好，資料會保留在本機。')}</span><button type="button" id="apply-update">${t('套用更新並重新開啟')}</button></div>`);
}
panel.addEventListener('click', event => {
  const button = event.target.closest('#apply-update');
  if (button) {
    button.disabled = true;
    updates?.apply().finally(() => { button.disabled = false; });
  }
});
document.addEventListener('click', event => {
  if (!event.target.closest('[data-action="check-update"]')) return;
  if (updates) void updates.check();
  else display('暫時無法檢查更新，目前版本仍可繼續使用。', false);
});
statusText();
window.addEventListener('online', () => { statusText(); updates?.background(); });
window.addEventListener('offline', () => { statusText(); updates?.offline(); });
window.addEventListener('ui-language-change', () => { statusText(); display(panelMessage, showButton); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) updates?.background(); });
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(registration => {
    updates = createUpdates({ registration, workers: navigator.serviceWorker, prepare: prepareForUpdate, waitForLogin: waitForFirstLogin,
      openProgress: () => progress.open('update'), checking: setUpdateChecking, display, reload: () => location.reload() });
  }).catch(() => { offlineError = '離線準備失敗，請在本機服務開啟時重新整理'; statusText(); });
} else { offlineError = '此來源無法啟用離線開啟'; statusText(); }
