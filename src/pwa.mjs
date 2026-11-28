import { prepareForUpdate } from './app.mjs';

const status = document.querySelector('#offline-status');
const panel = document.querySelector('#update-panel');
let registration, applying = false;
function statusText() { status.textContent = navigator.onLine ? '本機版' : '離線 · 可繼續記錄'; }
function showUpdate() {
  if (!registration?.waiting) return;
  panel.innerHTML = '<div class="notice update-notice"><span>新版本已準備好，資料會保留在本機。</span><button type="button" id="apply-update">套用更新並重新開啟</button></div>';
  panel.querySelector('#apply-update').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      if (!await prepareForUpdate()) { button.disabled = false; return; }
      applying = true;
      registration.waiting.postMessage({ type: 'APPLY_UPDATE' });
    } catch (error) {
      applying = false;
      panel.textContent = `目前無法套用更新：${error.message}`;
    }
  });
}
async function checkUpdate(manual = false) {
  if (!registration || !navigator.onLine) return;
  try {
    await registration.update();
    if (registration.waiting) showUpdate();
    else if (manual && !registration.installing) {
      panel.textContent = '目前已是最新版本。';
    }
  } catch {
    if (manual) panel.textContent = '暫時無法檢查更新，目前版本仍可繼續使用。';
  }
}
statusText();
window.addEventListener('online', () => { statusText(); checkUpdate(); });
window.addEventListener('offline', statusText);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (applying) location.reload(); });
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(result => {
    registration = result;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'small quiet update-check'; button.textContent = '檢查更新';
    button.addEventListener('click', () => checkUpdate(true));
    document.querySelector('.status-area').append(button);
    showUpdate();
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdate();
      });
    });
  }).catch(() => { status.textContent = '離線準備失敗，請在本機服務開啟時重新整理'; });
} else status.textContent = '此來源無法啟用離線開啟';
