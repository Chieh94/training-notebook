import { dayName, formatDate, t } from './i18n.mjs';

const completionKey = 'home-guide-completed';
const site = new URL('https://chieh94.github.io/training-notebook/');

// 圖卡裡的手機畫面是示範圖，不能操作，也不讀使用者的資料。
const phone = (html, className = '') => `<div class="guide-phone ${className}">${html}</div>`;
const scene = html => `<div class="guide-scene" aria-hidden="true">${html}</div>`;
const figure = (name, frame) => `<img src="./figures/${name}-${frame}.svg" alt="">`;
const rest = time => `<span class="guide-pill">${t('休 {time}', { time })}</span>`;
const button = (label, primary = false) => `<span class="guide-button${primary ? ' guide-primary' : ''}">${label}</span>`;
const moveHeading = (name, art, detail, pill = '') => `<div class="guide-move">${art ? figure(art, 3) : ''}
  <div><strong>${name}</strong>${pill}${detail ? `<small>${detail}</small>` : ''}</div><b>⋯</b></div>`;
const setsAndReps = (sets, reps) => `${sets} × ${reps}`;

function planScene() {
  const rows = [1, 2, 3, 4, 5].map(number => `<div class="guide-grid guide-plan-row"><b>${number}</b><small>77.5×3</small>
    <span class="guide-field">3</span><span class="guide-field">80</span></div>`).join('');
  return scene(phone(`<div class="guide-tabs">${[1, 2, 3, 4].map(day => `<span${day === 1 ? ' class="guide-primary"' : ''}>${dayName(day)}</span>`).join('')}</div>
    <div class="guide-panel">${moveHeading(t('低背槓深蹲'), 'low-bar-squat', setsAndReps(5, 3), rest('3:00'))}
      <div class="guide-grid guide-plan-row guide-grid-head"><span>${t('組')}</span><span>${t('上次')}</span><span>${t('次')}</span><span>kg</span></div>
      ${rows}<p class="guide-add">＋ ${t('加一組')}</p></div>
    ${button(`✓ ${t('儲存課表')}`, true)}`));
}

function setScene() {
  const rows = [1, 2, 3, 4, 5].map(number => {
    const done = number < 3, cell = done ? '<span>' : '<span class="guide-field">';
    return `<div class="guide-grid guide-set-row${done ? ' guide-done' : ''}"><b>${number}</b><small>77.5×3</small>
      ${cell}80</span>${cell}3</span>${cell}${done ? '7' : ''}</span><i class="guide-check">${done ? '✓' : ''}</i></div>`;
  }).join('');
  return scene(phone(`<div class="guide-panel">${moveHeading(t('低背槓深蹲'), '', '', rest('3:00'))}
      <div class="guide-grid guide-set-row guide-grid-head"><span>${t('組')}</span><span>${t('上次')}</span><span>kg</span><span>${t('次')}</span><span>RPE</span><span>✓</span></div>
      ${rows}<div class="guide-row"><span class="guide-add">＋ ${t('加一組')}</span><span class="guide-pill">${t('每邊 {load}', { load: '25＋5' })}</span></div></div>
    <div class="guide-rest"><strong>2:58</strong><span><b>${t('組間休息')}</b></span>
      <span class="guide-button">${t('+30 秒')}</span><span class="guide-button">${t('略過')}</span></div>`));
}

function progressionScene() {
  const rows = [1, 2, 3, 4, 5].map(number => `<div class="guide-grid guide-change-row"><small>${number}</small><span>80 kg × 3</span><b>82.5 kg × 3</b></div>`).join('');
  return scene(phone(`<div class="guide-panel guide-sheet"><h3>${t('低背槓深蹲')} · ${t('套用升降重')}</h3>
    <div class="guide-segments"><span class="guide-primary">${t('加重')}</span><span>${t('加反覆')}</span></div>
    <div class="guide-choice">82.5 kg，5 × 3</div>
    <div class="guide-grid guide-change-row guide-grid-head"><span>${t('組')}</span><span>${t('目前處方')}</span><span>${t('套用後')}</span></div>${rows}
    <div class="guide-row guide-actions">${button(t('這次略過'))}${button(t('確認套用至課表'), true)}</div></div>`, 'guide-dim'));
}

function chartScene() {
  const points = [[28, 122, 65], [96, 95, 70], [164, 95, 70], [232, 68, 75], [292, 40, 80]];
  const star = 'M0 -9 2.6 -3 9 -2.8 4 1.6 5.6 8 0 4.5 -5.6 8 -4 1.6 -9 -2.8 -2.6 -3Z';
  const marks = points.map(([x, y, load], index) => load > (points[index - 1]?.[2] ?? load)
    ? `<path class="pr-star" d="${star}" transform="translate(${x} ${y})"/>` : `<circle class="chart-dot" cx="${x}" cy="${y}" r="5"/>`).join('');
  const dates = ['2026-12-01', '2026-12-05', '2026-12-10', '2026-12-15', '2026-12-20'].map((date, index) =>
    `<text class="chart-date" x="${points[index][0]}" y="176" text-anchor="middle">${formatDate(date, { short: true, year: false })}</text>`).join('');
  return scene(phone(`<div class="guide-panel"><h3>${t('低背槓深蹲')}</h3>
    <div class="guide-segments"><span class="guide-primary">${t('訓練重量')}</span><span>${t('推估 PR')}</span><span>${t('總訓練量')}</span></div>
    <svg viewBox="0 0 320 188"><line class="chart-axis" x1="14" x2="306" y1="156" y2="156"/>
      <polyline class="chart-line" points="${points.map(([x, y]) => `${x},${y}`).join(' ')}"/>${marks}
      <text class="chart-extreme" x="28" y="146" text-anchor="middle">65</text><text class="chart-extreme" x="292" y="24" text-anchor="middle">80</text>${dates}</svg>
    <div class="guide-row"><small>${t('目前最佳 {record}', { record: '80 kg × 3' })}</small>${button(t('設定目標'))}</div></div>`));
}

function figureScene() {
  const moves = [['bench-press', '槓鈴臥推', '槓鈴總重'], ['incline-db-press', '上斜啞鈴臥推', '單顆啞鈴'], ['incline-barbell-press', '上斜槓鈴臥推', '槓鈴總重']];
  return scene(phone(`<div class="guide-panel guide-frames"><h3>${t('羅馬尼亞硬舉')}</h3>
      <div>${[1, 2, 3].map(frame => figure('romanian-deadlift', frame)).join('')}</div></div>
    <div class="guide-panel"><div class="guide-row"><strong>▾ ${t('胸')}</strong><small>${t('{count} 個動作', { count: 15 })}</small></div>
      ${moves.map(([art, name, basis]) => `<div class="guide-listed">${figure(art, 3)}<div><strong>${t(name)}</strong><small>${t(basis)}</small></div><b>›</b></div>`).join('')}</div>`));
}

function groupScene() {
  const moves = [['incline-db-press', '上斜啞鈴臥推'], ['chest-supported-row', '胸靠划船'], ['rope-triceps-pushdown', '繩索下壓']];
  return scene(phone(`<div class="guide-panel">${moveHeading(t(moves[0][1]), moves[0][0], setsAndReps(3, 10))}</div>
      <div class="guide-menu"><span>${t('套用偏好')}</span><b>${t('與下一張連成一組')}</b><span>${t('設定遞減組')}</span></div>
      <div class="guide-panel guide-group"><div class="guide-row"><strong>${t('三連組')} A</strong><small>${t('組內')} 0:00 · ${t('輪間')} 3:00</small></div>
        ${moves.map(([art, name], index) => moveHeading(`A${index + 1} ${t(name)}`, art, setsAndReps(3, 10))).join('')}</div>`));
}

function weekScene() {
  const shortDate = date => formatDate(date, { short: true, year: false });
  return scene(phone(`<div class="guide-panel"><div class="guide-row"><strong>${t('訓練報告')}</strong><span class="guide-pill">${shortDate('2026-12-21')}–${shortDate('2026-12-27')}</span></div>
      <div class="guide-pair">${button(t('匯出訓練報告'), true)}${button(t('匯入課表修改'))}</div></div>
    <div class="guide-panel"><strong>${t('匯入課表修改')}</strong><div class="guide-paste">${t('貼上 AI 回覆的課表修改')}</div>${button(t('查看修改'), true)}</div>`));
}

const share = '<svg class="guide-share" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 9H5v12h14V9h-3M12 15V3M8 7l4-4 4 4"/></svg>';
const installRow = (label, mark) => `<div class="guide-os-row"><span>${label}</span>${mark}</div>`;
const address = menu => `<div class="guide-os-row"><a href="${site.href}" target="_blank" rel="noopener">${site.host}<wbr>${site.pathname}</a><b class="guide-os-menu" aria-hidden="true">${menu}</b></div>`;
const add = '<b class="guide-os-add" aria-hidden="true">＋</b>';
const installSteps = {
  iphone: () => [
    ['用 Safari 打開，點「⋯」再點「分享」', '沒看到「⋯」就直接點分享圖示', address('⋯') + installRow(t('分享'), share)],
    ['往下滑，點「加入主畫面」', '', installRow(t('加入主畫面'), add)],
    ['開啟「打開為網頁 App」，點「加入」', '', installRow(t('打開為網頁 App'), '<span class="guide-os-switch" aria-hidden="true"></span>')],
    ['以後都從桌面圖示打開', '從圖示打開後再登入，在 Safari 登入的不會帶過來。'],
  ],
  android: () => [
    ['用 Chrome 打開，點網址列旁的「⋮」', '', address('⋮')],
    ['點「安裝並建立捷徑」', '有些版本寫「加到主畫面」', installRow(t('安裝並建立捷徑'), add)],
    ['點「安裝」', '', installRow('健身紀錄', `<b class="guide-os-link">${t('安裝')}</b>`)],
    ['以後都從桌面圖示打開', '第一次打開時登入，換手機紀錄才會跟著你。'],
  ],
};

function installCard(platform) {
  const tab = (id, label) => `<button type="button" data-guide="platform" data-platform="${id}" aria-pressed="${platform === id}">${label}</button>`;
  return `<div class="guide-segments guide-platforms">${tab('iphone', 'iPhone')}${tab('android', 'Android')}</div>
    <ol class="guide-install">${installSteps[platform]().map(([title, note, panel]) => `<li><strong>${t(title)}</strong>
      ${panel ? `${note ? `<small>${t(note)}</small>` : ''}<div class="guide-os">${panel}</div>`
        : `<div class="guide-icon"><img src="./icons/icon-192.png" width="46" height="46" alt=""><small>${t(note)}</small></div>`}</li>`).join('')}</ol>`;
}

const cards = [
  { id: 'install', title: '先把它放到手機桌面', content: installCard },
  { id: 'plan', tone: 'lime', title: '課表照你的方式排', body: '重量、次數、組數都能改，改完按「儲存課表」。', content: planScene },
  { id: 'sets', title: '做完一組，勾一下', body: '上次做多少就在旁邊，勾完自動倒數休息。每邊該掛哪幾片槓片，也幫你算好。', content: setScene },
  { id: 'progression', tone: 'lime', title: '可以加重了，它會說', body: '照你填的次數和吃力程度（RPE）來算，要不要加，還是你自己決定。', content: progressionScene },
  { id: 'charts', title: '有沒有變強，看線就知道', body: '每個動作都有自己的圖表，星星就是破紀錄的那天。', content: chartScene },
  { id: 'figures', tone: 'lime', title: '動作忘了，有圖可以看', body: '內建 160 多個動作，照部位分好，也可以自己新增。', content: figureScene },
  { id: 'groups', title: '超級組、三連組也能排', body: '點動作右上角「⋯」，選「與下一張連成一組」。', content: groupScene },
  { id: 'ai', tone: 'dark', title: '想問 AI，整週一鍵匯出', body: '在課表頁匯出訓練報告，貼給你平常用的 AI，再把它回覆的課表修改匯入。', content: weekScene },
];

// 從桌面圖示打開的人已經放好了，那裡也沒有網址列可以照著做。
const openedFromIcon = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

export function createHomeGuide(dialog, onFinish = () => {}) {
  let completed = false;
  try { completed = localStorage.getItem(completionKey) === '1'; } catch { /* Keep the preference for this visit. */ }
  let step = 0, shown = cards, platform = 'iphone', swipe;

  function entry() {
    return `<div class="home-guide-entry"><button type="button" data-action="open-home-guide" data-completed="${completed}"
      aria-haspopup="dialog" aria-controls="home-guide">${t('使用導覽')}</button></div>`;
  }
  function updateEntry() {
    const button = document.querySelector('[data-action="open-home-guide"]');
    if (button) button.dataset.completed = String(completed);
  }
  function draw() {
    const current = shown[step], last = step === shown.length - 1;
    dialog.dataset.tone = current.tone ?? 'pale';
    dialog.dataset.card = current.id;
    dialog.innerHTML = `<header class="guide-header"><span class="guide-progress" role="img" aria-label="${step + 1}／${shown.length}">
      ${shown.map((_, index) => `<i${index <= step ? ' class="seen"' : ''}></i>`).join('')}</span>
      <button type="button" class="quiet" data-guide="close">${t('關閉')}</button></header>
      <div class="guide-content"><h2 id="home-guide-title" tabindex="-1">${t(current.title)}</h2>
      ${current.body ? `<p class="guide-body">${t(current.body)}</p>` : ''}${current.content(platform)}</div>
      <footer class="guide-footer">${step > 0 ? `<button type="button" data-guide="previous">${t('上一張')}</button>` : ''}
      <button type="button" class="primary" data-guide="${last ? 'finish' : 'next'}">${t(last ? '開始使用' : '下一張')}</button></footer>`;
    if (dialog.open) dialog.querySelector('h2').focus({ preventScroll: true });
  }
  function open() {
    if (dialog.open) return;
    step = 0;
    shown = openedFromIcon() ? cards.filter(card => card.id !== 'install') : cards;
    platform = /Android/.test(navigator.userAgent) ? 'android' : 'iphone';
    draw();
    dialog.showModal();
    dialog.querySelector('h2').focus({ preventScroll: true });
  }
  function changeStep(offset) {
    const next = step + offset;
    if (next < 0 || next >= shown.length) return;
    step = next;
    draw();
  }
  dialog.addEventListener('click', event => {
    const button = event.target.closest('[data-guide]');
    if (!button) return;
    switch (button.dataset.guide) {
      case 'platform':
        platform = button.dataset.platform;
        draw();
        dialog.querySelector(`[data-platform="${platform}"]`).focus({ preventScroll: true });
        break;
      case 'previous': changeStep(-1); break;
      case 'next': changeStep(1); break;
      case 'finish':
        completed = true;
        try { localStorage.setItem(completionKey, '1'); } catch { /* The in-memory completion still applies. */ }
        updateEntry();
        dialog.close();
        onFinish();
        break;
      case 'close': dialog.close(); break;
    }
  });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    changeStep(event.key === 'ArrowLeft' ? -1 : 1);
  });
  // 左右滑換張；上下捲動、兩指手勢不算。
  dialog.addEventListener('touchstart', event => {
    const [touch] = event.touches;
    swipe = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
  }, { passive: true });
  const sideways = (event, distance) => {
    const [touch] = event.changedTouches, x = touch.clientX - swipe.x, y = touch.clientY - swipe.y;
    return Math.abs(x) > distance && Math.abs(x) > Math.abs(y) * 1.5 ? x : 0;
  };
  // 橫滑不交給瀏覽器，否則會變成回上一頁，或讓放開後的下一次輕點失效。
  dialog.addEventListener('touchmove', event => {
    if (swipe && event.cancelable && sideways(event, 5)) event.preventDefault();
  }, { passive: false });
  dialog.addEventListener('touchend', event => {
    if (!swipe) return;
    const x = sideways(event, 50);
    swipe = null;
    if (x) changeStep(x < 0 ? 1 : -1);
  });
  dialog.addEventListener('touchcancel', () => { swipe = null; });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    dialog.replaceChildren();
    document.querySelector('[data-action="open-home-guide"]')?.focus({ preventScroll: true });
  });
  window.addEventListener('storage', event => {
    if (event.key !== completionKey && event.key !== null) return;
    completed = event.newValue === '1';
    updateEntry();
  });
  return { entry, open, completed: () => completed, refreshLanguage() { if (dialog.open) draw(); } };
}
