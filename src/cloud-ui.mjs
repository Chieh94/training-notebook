import { esc, t } from './i18n.mjs';
import { differenceList, sideDetails } from './differences.mjs';

// 同步區獨立更新，網路回應不重新繪製正在輸入的課表或訓練。
const dateText = value => value ? new Date(value).toLocaleString(document.documentElement.lang || 'zh-Hant', { hour12: false }) : '—';

// 聊天與社群 App 內建的瀏覽器有自己的儲存空間，Google 也不允許在裡面登入。
export const embeddedBrowser = userAgent => /\bLine\/|FBAN\/|FBAV\/|FB_IAB|Instagram|; wv\)/.test(userAgent);

// 顏色與形狀依 Google 品牌規範，不能改。
const googleMark = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

export function createCloudUI({ getController, beforeAction, onError }) {
  let snapshot = { status: '待同步', account: null, lastSyncedAt: null, busy: false, error: null };
  let conflict = null, accountSwitch = null, history = null, email = '', waiting = false, authAction = null, formError = null, googleError = null;
  let googleNavigation = false, onHome = false, homeSignedIn = true;
  const action = (name, label, disabled = false) => `<button type="button" data-action="cloud-${name}" ${disabled ? 'disabled' : ''}>${esc(t(label))}</button>`;
  // 驗證成功後，首次同步完成前可能仍帶著上次的狀態文字；以這次錯誤與選擇判斷。
  const loginSyncPending = () => ['google', 'login'].includes(authAction) && snapshot.account && !snapshot.error && !conflict && !accountSwitch;

  function setLoginState(pending, error = null) {
    authAction = pending ? 'google' : null;
    formError = googleError = error;
    paint();
  }

  // 首頁左上角的快速登入，放在頁首才不會擠動下方版面；窄螢幕改用短文字。內建瀏覽器不能用 Google 登入，上方已提示改用別的瀏覽器。
  function paintHomeLogin() {
    const box = document.querySelector('#home-login'), error = document.querySelector('#home-login-error');
    box.hidden = !onHome || homeSignedIn || embeddedBrowser(navigator.userAgent);
    error.hidden = box.hidden || !googleError;
    error.textContent = error.hidden ? '' : t(googleError);
    const loggingIn = authAction === 'google', label = t(loggingIn ? '登入中…' : '用 Google 登入');
    box.innerHTML = box.hidden ? '' : `<button type="button" class="google-button" data-action="cloud-google" aria-label="${esc(label)}" ${snapshot.busy || authAction ? 'disabled' : ''}>${googleMark}${loggingIn ? `<span>${label}</span>` : `<span class="wide-label">${label}</span><span class="short-label">${t('登入')}</span>`}</button>`;
  }

  function renderConflict() {
    if (!conflict || accountSwitch) return '';
    const busy = snapshot.busy || !!authAction;
    const localCount = conflict.local.sessionCount, cloudCount = conflict.cloud.session_count;
    const recommended = `<span class="cloud-recommendation">${t('建議')}</span>`;
    return `<section id="cloud-conflict" class="card cloud-attention" tabindex="-1" aria-labelledby="cloud-conflict-title"><h2 id="cloud-conflict-title">${t('兩台資料不同，請選一份')}</h2><div class="cloud-comparison"><div><h3>${t('這台')} ${localCount > cloudCount ? recommended : ''}</h3><p>${esc(dateText(conflict.local.modifiedAt))}</p><p>${esc(t('{count} 筆訓練', { count: localCount }))}</p>${sideDetails(conflict.differences.mine)}</div><div><h3>${t('雲端')} ${cloudCount > localCount ? recommended : ''}</h3><p>${esc(dateText(conflict.cloud.updated_at))}</p><p>${esc(t('{count} 筆訓練', { count: cloudCount }))}</p>${sideDetails(conflict.differences.theirs)}</div></div>${differenceList(conflict.differences, t('這台'), t('雲端'))}<p class="hint">${t('沒選的那份會先留在雲端歷史，之後仍可還原。')}</p><div class="actions">${action('local', '使用這台', busy)}${action('remote', '使用雲端', busy)}${action('cancel', '取消', busy)}</div></section>`;
  }
  function scrollToConflict() {
    const card = document.querySelector('#cloud-conflict');
    if (!card) return false;
    card.scrollIntoView({ block: 'start', behavior: 'instant' });
    return true;
  }
  function contents() {
    const busy = snapshot.busy || !!authAction;
    const loggingIn = loginSyncPending();
    const status = loggingIn ? '已登入，同步中…' : snapshot.status;
    // 還沒登入時沒有東西在等同步。
    let body = !snapshot.account && !loggingIn && status === '待同步' ? '' : `<p id="cloud-status" role="status">${esc(t(status))}</p>`;
    const error = formError || (!accountSwitch?.blocked && snapshot.error);
    if (error) body += `<p class="cloud-error" role="alert">${esc(t(error))}</p>`;
    if (!snapshot.account) {
      body += `<div class="actions"><button type="button" class="primary" data-action="cloud-google" ${busy ? 'disabled' : ''}>${t(authAction === 'google' ? '登入中…' : '用 Google 登入')}</button></div>`;
      body += `<form id="cloud-email-form" class="space-top"><label class="field"><span>${t('Email')}</span><input name="email" type="email" autocomplete="email" required value="${esc(email)}" ${waiting || authAction === 'otp' ? 'readonly' : ''}></label><div class="actions"><button type="submit" ${busy ? 'disabled' : ''}>${t(authAction === 'otp' ? '寄送中…' : waiting ? '重新寄送驗證碼' : '寄送驗證碼')}</button>${waiting ? action('change-email', '更換 Email', busy) : ''}</div></form>`;
      if (waiting) body += `<p id="cloud-auth-message" role="status">${esc(t('驗證碼已寄到 {email}', { email }))}</p><form id="cloud-code-form" class="space-top"><label class="field"><span>${t('6 位數驗證碼')}</span><input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label><div class="actions"><button type="submit" class="primary" ${busy ? 'disabled' : ''}>${t(authAction === 'login' ? '登入中…' : '登入')}</button></div></form>`;
    } else {
      body += `<p class="cloud-email">${esc(snapshot.account.email)}</p><p>${t('上次同步：')}<time>${esc(dateText(snapshot.lastSyncedAt))}</time></p>${snapshot.emptyCloud && !accountSwitch ? `<p id="cloud-empty" class="hint">${t('登入時這個帳號的雲端沒有紀錄。如果以前用過，可能是用別的帳號登入。')}</p>` : ''}<div class="actions">${action('sync', snapshot.busy || loggingIn ? '同步中…' : '立即同步', busy)}${action('history', '雲端歷史', busy || !!accountSwitch)}${action('logout', '登出')}</div>`;
    }
    if (accountSwitch) {
      body += `<section id="cloud-account-choice" class="cloud-choice cloud-attention"><h3>${t('切換帳號')}</h3>`;
      if (accountSwitch.blocked) body += `<p>${t('這台有原帳號還沒上傳的修改，請先用原帳號登入同步。')}</p>`;
      else body += `<p>${t(accountSwitch.cloud ? '改用這個帳號的雲端資料？' : '這個帳號的雲端尚無資料，要讓這台從空白開始？')}</p><p>${t('原帳號的紀錄仍在雲端，用原帳號登入就能取回。')}</p>`;
      body += `<div class="actions">${accountSwitch.blocked ? '' : action('account-accept', accountSwitch.cloud ? '改用此帳號的資料' : '這台從空白開始', busy)}${action('account-cancel', '取消並登出')}</div></section>`;
    }
    if (history && snapshot.account && !accountSwitch) {
      body += `<section id="cloud-history" class="cloud-choice"><h3>${t('雲端歷史')}</h3>${history.length ? history.map(row => `<div class="backup-item"><div><p>${esc(dateText(row.created_at ?? row.updated_at))}</p><small>${esc(t('{count} 筆訓練', { count: row.session_count }))} · ${t(row.kind === 'conflict' ? '衝突副本' : '一般')}</small></div><button type="button" data-action="cloud-restore" data-id="${esc(row.id)}" ${busy ? 'disabled' : ''}>${t('還原')}</button></div>`).join('') : `<p>${t('尚無雲端歷史。')}</p>`}</section>`;
    }
    return body + `<details class="login-help"><summary>${t('登入有問題？')}</summary><button type="button" data-action="export-login-log">${t('匯出本機登入診斷')}</button></details>`;
  }
  function cloudNote() {
    const needsAttention = Boolean(conflict || accountSwitch);
    const label = needsAttention ? t('需要處理') : snapshot.account ? t('已登入 · {status}', { status: t(snapshot.status) }) : t('未登入');
    return `<small id="settings-cloud-status" class="${needsAttention ? 'cloud-error' : ''}">${esc(label)}</small>`;
  }
  function alertText() {
    if (snapshot.status === '衝突') return '兩台資料不同，請選一份';
    if (snapshot.status === '需重新登入') return '已登出，新紀錄只存在這台。點這裡重新登入';
    if (snapshot.status !== '失敗') return snapshot.status;
    return snapshot.willRetry ? '雲端同步失敗，紀錄已存在這台，會自動重試' : '雲端同步失敗，紀錄已存在這台';
  }
  // 被登出時，首頁左上角已有登入按鈕，只在旁邊用紅字標「已登出」；其他頁仍用整條提醒。
  function paintStatus() {
    paintHomeLogin();
    const signedOut = snapshot.status === '需重新登入' && !document.querySelector('#home-login').hidden;
    const headerStatus = document.querySelector('#header-cloud-status'), alert = document.querySelector('#sync-alert');
    headerStatus.hidden = !signedOut && (!snapshot.account || loginSyncPending());
    headerStatus.textContent = t(signedOut ? '已登出' : snapshot.status);
    headerStatus.classList.toggle('error', ['失敗', '需重新登入', '請更新 App'].includes(snapshot.status));
    alert.hidden = signedOut || !!loginSyncPending() || !['失敗', '衝突', '需重新登入', '請更新 App'].includes(snapshot.status);
    alert.textContent = t(alertText());
  }
  function paint() {
    const note = document.querySelector('#settings-cloud-status');
    if (note) note.outerHTML = cloudNote();
    paintStatus();
    // 只更新選擇卡片，不重畫目前頁面的輸入與草稿。
    const card = document.querySelector('#cloud-conflict');
    const markup = renderConflict();
    if (card) card.outerHTML = markup;
    else if (markup) document.querySelector('#main')?.insertAdjacentHTML('afterbegin', markup);
    const panel = document.querySelector('#cloud-panel');
    if (panel) {
      const input = panel.querySelector('[name="email"]');
      if (input) email = input.value;
      const code = panel.querySelector('[name="code"]')?.value;
      const focused = panel.contains(document.activeElement) ? document.activeElement.name : null;
      const helping = panel.querySelector('.login-help')?.open;
      panel.innerHTML = contents();
      if (helping) panel.querySelector('.login-help').open = true;
      if (code && panel.querySelector('[name="code"]')) panel.querySelector('[name="code"]').value = code;
      if (focused) panel.querySelector(`[name="${focused}"]`)?.focus();
    }
  }
  window.addEventListener('ui-language-change', paint);
  return {
    render: () => `<section class="card" id="cloud-panel">${contents()}</section>`,
    renderConflict,
    showHomeLogin(home, signedIn) { onHome = home; homeSignedIn = signedIn; paintStatus(); },
    cloudNote,
    scrollToConflict,
    setLoginState,
    resumeLogin() {
      if (googleNavigation) { googleNavigation = false; setLoginState(false); }
    },
    onStatus(value) {
      if (snapshot.account?.id !== value.account?.id) history = null;
      snapshot = value; homeSignedIn = Boolean(value.account);
      if (value.account) { waiting = false; email = value.account.email || ''; }
      paint();
    },
    onConflict(value) { conflict = value; paint(); if (value) scrollToConflict(); },
    onAccountSwitch(value) { accountSwitch = value; paint(); },
    async handleClick(button) {
      const name = button.dataset.action;
      if (!name?.startsWith('cloud-')) return false;
      if (name === 'cloud-google') {
        if (authAction || snapshot.busy || snapshot.account) return true;
        setLoginState(true);
        try {
          await beforeAction();
          await getController().signInWithGoogle();
          googleNavigation = true;
        } catch (error) {
          setLoginState(false, error.messageKey || 'Google 登入沒有完成，請再試一次。');
        }
        return true;
      }
      try {
        await beforeAction();
        const controller = getController();
        if (name === 'cloud-sync') await controller.sync();
        if (name === 'cloud-history') { history = await controller.listHistory(); paint(); }
        if (name === 'cloud-local') await controller.resolveConflict('local');
        if (name === 'cloud-remote') await controller.resolveConflict('cloud');
        if (name === 'cloud-cancel') controller.cancelConflict();
        if (name === 'cloud-account-accept') await controller.resolveAccountSwitch('accept');
        if (name === 'cloud-account-cancel') await controller.resolveAccountSwitch('cancel');
        if (name === 'cloud-change-email') { waiting = false; paint(); }
        if (name === 'cloud-logout') {
          const result = await controller.logout();
          if (result?.needsConfirmation && confirm(t('還有未上傳的修改，確定登出？'))) await controller.logout(true);
        }
        if (name === 'cloud-restore' && confirm(t('還原這份雲端歷史？目前資料會先留成恢復副本。'))) {
          await controller.restoreHistory(button.dataset.id); history = null; paint();
        }
      } catch (error) { onError(error.message); }
      return true;
    },
    async handleSubmit(form) {
      if (!['cloud-email-form', 'cloud-code-form'].includes(form.id)) return false;
      if (authAction || snapshot.busy || snapshot.account) return true;
      const values = new FormData(form);
      authAction = form.id === 'cloud-email-form' ? 'otp' : 'login'; formError = googleError = null;
      if (form.id === 'cloud-email-form') email = String(values.get('email')).trim();
      paint();
      try {
        await beforeAction();
        if (form.id === 'cloud-email-form') { await getController().requestOTP(email); waiting = true; }
        else await getController().verifyOTP(email, String(values.get('code')).trim());
      } catch (error) { formError = error.messageKey || error.message; }
      finally { authAction = null; paint(); }
      return true;
    },
  };
}
