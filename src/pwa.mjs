import { prepareForUpdate } from './app.mjs';
import { t } from './i18n.mjs';

const status = document.querySelector('#offline-status');
const panel = document.querySelector('#update-panel');
let registration, applying = false;
let offlineError = '', panelMessage = null;
function statusText() { status.textContent = offlineError ? t(offlineError) : navigator.onLine ? '' : t('離線 · 可繼續記錄'); }
function updateMessage(key, params) {
  panelMessage = { key, params };
  panel.textContent = t(key, params);
}
function showUpdate() {
  if (!registration?.waiting) return;
  panelMessage = null;
  panel.innerHTML = `<div class="notice update-notice"><span>${t('新版本已準備好，資料會保留在本機。')}</span><button type="button" id="apply-update">${t('套用更新並重新開啟')}</button></div>`;
  panel.querySelector('#apply-update').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      if (!await prepareForUpdate()) { button.disabled = false; return; }
      applying = true;
      registration.waiting.postMessage({ type: 'APPLY_UPDATE' });
    } catch (error) {
      applying = false;
      updateMessage('目前無法套用更新：{error}', { error: error.message });
    }
  });
}
async function checkUpdate(manual = false) {
  if (!registration || !navigator.onLine) return;
  try {
    await registration.update();
    if (registration.waiting) showUpdate();
    else if (manual && !registration.installing) {
      updateMessage('目前已是最新版本。');
    }
  } catch {
    if (manual) updateMessage('暫時無法檢查更新，目前版本仍可繼續使用。');
  }
}
statusText();
window.addEventListener('online', () => { statusText(); checkUpdate(); });
window.addEventListener('offline', statusText);
window.addEventListener('ui-language-change', () => {
  statusText();
  if (panelMessage) updateMessage(panelMessage.key, panelMessage.params);
  else if (!applying) showUpdate();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (applying) location.reload(); });
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(result => {
    registration = result;
    document.addEventListener('click', event => {
      if (event.target.closest('[data-action="check-update"]')) checkUpdate(true);
    });
    showUpdate();
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdate();
      });
    });
  }).catch(() => { offlineError = '離線準備失敗，請在本機服務開啟時重新整理'; statusText(); });
} else { offlineError = '此來源無法啟用離線開啟'; statusText(); }
