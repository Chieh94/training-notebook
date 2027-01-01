// 一下就消失的通知（討論紀錄_279）：出現在畫面中間，約 1.5 秒後消失，點任何地方提早關掉。
// 需要使用者處理的錯誤不走這裡，留在頁首直到處理。
import { esc } from './i18n.mjs';

const SHOW_MS = 1500, FULL_WIDTH = 16, MS_PER_CHARACTER = 70;
// 長的說明按字數多留一點，才讀得完；半形字算半個。
const readingTime = text => SHOW_MS + Math.max(0, [...text].reduce((sum, character) => sum + (character.charCodeAt(0) > 255 ? 1 : .5), 0) - FULL_WIDTH) * MS_PER_CHARACTER;

export function createFlash(box) {
  let current = null, timer;
  const waiting = [];
  function next() {
    clearTimeout(timer);
    current = waiting.shift() ?? null;
    try { box.hidePopover?.(); } catch { /* 本來就沒開。 */ }
    box.hidden = !current;
    if (!current) return;
    box.innerHTML = current.html;
    box.classList.toggle('badge-flash', current.badge);
    // 放在最上層，才會蓋在開著的彈窗上面。
    try { box.showPopover?.(); } catch { /* 舊瀏覽器照一般方式顯示。 */ }
    timer = setTimeout(next, current.ms);
  }
  // 點按鈕照常有作用，提示同時收掉。
  document.addEventListener('pointerdown', () => { if (current) next(); }, true);
  return {
    show(text) {
      // 新的通知直接換掉上一則；徽章排在通知後面，不會被蓋掉。
      if (current?.badge) waiting.unshift(current);
      waiting.unshift({ html: esc(text), badge: false, ms: readingTime(text) });
      next();
    },
    badge(html) { waiting.push({ html, badge: true, ms: SHOW_MS }); if (!current) next(); },
  };
}
