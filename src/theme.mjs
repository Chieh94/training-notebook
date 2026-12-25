// 黑色背景：預設亮色，只存在這台裝置，不跟系統的深色模式。index.html 開頭的內嵌腳本先套用，避免開啟時閃白。
const THEME_KEY = 'training-notebook-theme';
const root = document.documentElement;

export const isDark = () => root.dataset.theme === 'dark';

// 首頁的日月按鈕與設定頁的開關顯示同一個狀態。
export function paintTheme() {
  const dark = isDark();
  document.querySelector('meta[name=theme-color]').content = dark ? '#000000' : '#214b3b';
  for (const button of document.querySelectorAll('#theme-choice button')) {
    button.setAttribute('aria-pressed', String((button.dataset.themeValue === 'dark') === dark));
  }
  document.querySelector('[data-action=toggle-theme]')?.setAttribute('aria-checked', String(dark));
}
function apply(dark) {
  if (dark) root.dataset.theme = 'dark'; else delete root.dataset.theme;
  paintTheme();
}
export function setDark(dark) {
  try {
    if (dark) localStorage.setItem(THEME_KEY, 'dark'); else localStorage.removeItem(THEME_KEY);
  } catch { /* 存不進去時只在這次開啟期間有效。 */ }
  apply(dark);
}
window.addEventListener('storage', event => {
  if (event.key === THEME_KEY) apply(event.newValue === 'dark');
});
paintTheme();
