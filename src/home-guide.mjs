import { dayName, formatDate, t } from './i18n.mjs';
import { createRestTimer, restClock } from './rest.mjs';

const completionKey = 'home-guide-completed';

function planExample() {
  return `<div class="guide-example">
    <div class="guide-path">${t('課表')} › ${dayName(1)}</div>
    <div class="guide-row"><strong>${t('低背槓深蹲')}</strong><span>${t('5 組 × 3 下')}</span></div>
    <div class="guide-weight"><span>${t('槓鈴總重')}</span><span class="guide-field" role="img" aria-label="${t('session.weight.blank')}"></span>
      <span aria-hidden="true">→</span><span class="guide-field">40 kg</span></div>
    <span class="guide-sample-action guide-primary guide-highlight">${t('儲存課表')}</span>
  </div><p class="guide-note">${t('健身房的槓片不同？到 {settings} › {equipment}', { settings: t('設定'), equipment: t('槓鈴・槓片・啞鈴・壺鈴') })}</p>`;
}

function setExample(checked) {
  return `<div class="guide-example">
    <div class="guide-path">${dayName(1)} › ${t('低背槓深蹲')}</div>
    <strong data-guide-count>${setCount(checked)}</strong>
    <div class="guide-set-row"><span>${t('第 {number} 組', { number: 1 })}</span><span>40 kg × 3 ${t('下')} · RPE 8</span>
      <button type="button" class="guide-check" data-guide="check" role="checkbox" aria-checked="${checked}"
        aria-label="${t('第 {number} 組', { number: 1 })}" aria-describedby="guide-feedback"><span aria-hidden="true"></span></button></div>
    <p id="guide-feedback" class="guide-feedback" role="status">${t(checked ? '第 1 組已儲存' : '試著勾第 1 組')}</p>
    <div class="guide-rest"${checked ? '' : ' hidden'}><span>${t('組間休息')}</span><strong role="timer" aria-live="off">3:00</strong></div>
  </div><p class="guide-note">${t('RPE 可留白；要加重建議就每組都填。')}</p>`;
}

function setCount(checked) {
  return t('{done}／5 組', { done: checked ? 1 : 0 });
}

function progressionExample() {
  return `<div class="guide-example">
    <div class="guide-row guide-path"><span>${t('課表')} › ${dayName(1)}</span><span>${t('可加重')}</span></div>
    <div class="guide-row"><strong>${t('低背槓深蹲')}</strong><span class="guide-sample-action">${t('預覽調整')}</span></div>
    <div class="guide-change"><div><small>${t('目前處方')}</small><strong>40 kg</strong></div><span aria-hidden="true">→</span>
      <div><small>${t('套用後')}</small><strong>42.5 kg</strong></div></div>
    <div class="guide-row"><span class="guide-sample-action">${t('關閉')}</span>
      <span class="guide-sample-action guide-primary">${t('確認套用至課表')}</span></div>
  </div>`;
}

function weekExample() {
  const shortDate = date => formatDate(date, { short: true, year: false });
  return `<div class="guide-example">
    <div class="guide-path">${t('設定')} › ${t('本週訓練報告')}</div>
    <div class="guide-row"><strong>${t('週報')}</strong><span>${shortDate('2026-12-07')}–${shortDate('2026-12-13')}</span></div>
    <span class="guide-sample-action guide-primary guide-highlight guide-copy">${t('複製週報')}</span>
  </div>`;
}

function iphoneExample() {
  const site = new URL('https://chieh94.github.io/training-notebook/');
  return `<ol class="guide-install-steps">
    <li><strong>${t('用 Safari 開啟網址，點「分享」')}</strong>
      <div class="guide-ios-panel guide-ios-row guide-ios-toolbar">
        <a href="${site.href}" target="_blank" rel="noopener">${site.host}<wbr><span>${site.pathname}</span></a>
        <span class="guide-ios-share" aria-hidden="true"></span>
      </div></li>
    <li><strong>${t('往下滑動分享選單，點「加入主畫面」')}</strong>
      <div class="guide-ios-panel guide-ios-row">
        <span>${t('加入主畫面')}</span><span class="guide-ios-plus" aria-hidden="true">+</span>
      </div></li>
    <li><strong>${t('有網頁 App 選項就開啟，再點「加入」')}</strong>
      <div class="guide-ios-panel">
        <div class="guide-ios-row"><span>${t('加入主畫面')}</span><b class="guide-ios-add">${t('加入')}</b></div>
        <div class="guide-ios-row"><span>${t('打開為網頁 App')}</span><span class="guide-ios-switch" aria-hidden="true"></span></div>
      </div></li>
  </ol>
  <p class="guide-install-result"><img src="./icons/icon-192.png" width="40" height="40" alt="">
    <span>${t('回到主畫面，點「健身紀錄」圖示就能開啟。')}</span></p>`;
}

function groupExample() {
  const exercises = ['上斜啞鈴臥推', '胸靠划船', '繩索三頭下壓'];
  return `<ol class="guide-combo">
    <li><strong>${t('點動作卡右上角的「⋯」')}</strong>
      <div class="guide-mini-card guide-highlight"><span>${t(exercises[0])}</span><b>⋯</b></div>
      <div class="guide-mini-card"><span>${t(exercises[1])}</span><span>⋯</span></div></li>
    <li><strong>${t('選「與下一張連成一組」')}</strong>
      <div class="guide-mini-menu"><span>${t('升降重規則')}</span><b>${t('與下一張連成一組')}</b><span>${t('設定遞減組')}</span></div></li>
    <li><strong>${t('在第二張卡再連一次，就變成三連組')}</strong>
      <div class="guide-mini-group"><div class="group-heading"><strong>${t('三連組')} A</strong><span>${t('組內')} 0:00</span><span>${t('輪間')} 2:30</span></div>
        ${exercises.map((name, i) => `<div class="guide-mini-card">A${i + 1} ${t(name)}<span>⋯</span></div>`).join('')}</div></li>
  </ol>`;
}

const steps = [
  {
    title: '編輯課表',
    body: () => t('設定訓練重量、反覆與組數，按「{save}」。', { save: t('儲存課表') }),
    example: planExample,
  },
  {
    title: '自動記錄與組休倒數',
    body: () => `${t('練完一組，填寫 RPE 並按方框')}<br>${t('系統會記錄數據並開始組休倒數。')}`,
    example: setExample,
  },
  {
    title: '根據紀錄給予課表調整建議',
    body: () => t('訓練後，編輯課表時會提示升降重或反覆增減。'),
    example: progressionExample,
  },
  {
    title: '複製週報',
    body: () => t('一鍵複製週訓練紀錄，方便數據分析與討論。'),
    example: weekExample,
  },
  {
    title: '超級組、三連組與循環訓練設定',
    example: groupExample,
  },
  {
    title: '如何加到 iPhone 主畫面？',
    example: iphoneExample,
  },
];

export function createHomeGuide(dialog) {
  let completed = false;
  try { completed = localStorage.getItem(completionKey) === '1'; } catch { /* Keep the preference for this visit. */ }
  // A practice tap owns only this in-memory timer, even if a workout rest is already running.
  const demoRest = createRestTimer();
  let step = 0, checked = false, nextTick;

  const entryLabel = () => t(completed ? '？ 使用指引' : '？ 看圖解');
  function entry() {
    return `<div class="home-guide-entry"><button type="button" data-action="open-home-guide" data-completed="${completed}"
      aria-haspopup="dialog" aria-controls="home-guide">${entryLabel()}</button></div>`;
  }
  function updateEntry() {
    const button = document.querySelector('[data-action="open-home-guide"]');
    if (button) {
      button.dataset.completed = String(completed);
      button.textContent = entryLabel();
    }
  }
  function updateClock() {
    const clock = dialog.querySelector('[role="timer"]');
    if (!dialog.open || !clock || !checked) return;
    const timer = demoRest.read();
    const remaining = timer?.remaining ?? 0;
    clock.textContent = restClock(remaining);
    if (remaining === 0) {
      dialog.querySelector('.guide-rest span').textContent = t('休息結束');
      return;
    }
    const untilNextSecond = timer.endsAt - Date.now() - (remaining - 1) * 1000;
    nextTick = setTimeout(updateClock, Math.max(1, untilNextSecond));
  }
  function draw() {
    clearTimeout(nextTick);
    const current = steps[step], last = step === steps.length - 1;
    const previous = step > 0 ? `<button type="button" data-guide="previous">${t('上一步')}</button>` : '';
    dialog.innerHTML = `<header class="guide-header"><span>${step + 1}／${steps.length}</span>
      <button type="button" class="quiet" data-guide="close">${t('稍後再看')}</button></header>
      <div class="guide-content"><h2 id="home-guide-title" tabindex="-1">${t(current.title)}</h2>
      ${current.body ? `<p class="guide-body">${current.body()}</p>` : ''}${current.example(checked)}</div>
      <footer class="guide-footer">${previous}
      <button type="button" class="primary" data-guide="${last ? 'finish' : 'next'}">${t(last ? 'guide.finish' : '下一步')}</button></footer>`;
    if (dialog.open) {
      dialog.querySelector('h2').focus({ preventScroll: true });
      updateClock();
    }
  }
  function open() {
    if (dialog.open) return;
    step = 0;
    checked = false;
    demoRest.skip();
    draw();
    dialog.showModal();
    dialog.querySelector('h2').focus({ preventScroll: true });
  }
  function changeStep(offset) {
    const next = step + offset;
    if (next < 0 || next >= steps.length) return;
    step = next;
    draw();
  }
  function checkSet(button) {
    if (checked) return;
    checked = true;
    demoRest.start(180);
    button.setAttribute('aria-checked', 'true');
    dialog.querySelector('[data-guide-count]').textContent = setCount(true);
    dialog.querySelector('[role="status"]').textContent = t('第 1 組已儲存');
    dialog.querySelector('.guide-rest').hidden = false;
    updateClock();
  }
  dialog.addEventListener('click', event => {
    const button = event.target.closest('[data-guide]');
    if (!button) return;
    switch (button.dataset.guide) {
      case 'check': checkSet(button); break;
      case 'previous': changeStep(-1); break;
      case 'next': changeStep(1); break;
      case 'finish':
        completed = true;
        try { localStorage.setItem(completionKey, '1'); } catch { /* The in-memory completion still applies. */ }
        updateEntry();
        dialog.close();
        break;
      case 'close': dialog.close(); break;
    }
  });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const action = event.key === 'ArrowLeft' ? 'previous' : 'next';
    dialog.querySelector(`[data-guide="${action}"]`)?.click();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    clearTimeout(nextTick);
    demoRest.skip();
    document.querySelector('[data-action="open-home-guide"]')?.focus({ preventScroll: true });
  });
  window.addEventListener('storage', event => {
    if (event.key !== completionKey && event.key !== null) return;
    completed = event.newValue === '1';
    updateEntry();
  });
  return { entry, open, refreshLanguage() { if (dialog.open) draw(); } };
}
