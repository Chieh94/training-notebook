import { exerciseNames } from './i18n-exercises.mjs';
import { appStrings } from './i18n-app.mjs';
import { planStrings } from './i18n-plan.mjs';
import { settingsStrings } from './i18n-settings.mjs';
import { cloudStrings } from './i18n-cloud.mjs';
import { achievementStrings } from './i18n-achievements.mjs';
import { figureStrings } from './exercise-figures.mjs';

export const dictionaries = { 'zh-Hant': {}, en: {}, ja: {} };
for (const group of [appStrings, planStrings, settingsStrings, cloudStrings, achievementStrings, figureStrings, exerciseNames]) {
  for (const [key, [english, japanese]] of Object.entries(group)) {
    dictionaries['zh-Hant'][key] = key;
    if (english) dictionaries.en[key] = english;
    if (japanese) dictionaries.ja[key] = japanese;
  }
}

// Context-specific labels whose Chinese text also appears in another role.
for (const [key, [zh, en, ja]] of Object.entries({
  'plan.history': ['歷史紀錄', 'History', '履歴'],
  'nav.training': ['訓練', 'Training', '筋トレ'],
  'nav.achievements': ['成就', 'Badges', '実績'],
  'finish.sets': ['組', 'sets', 'セット'],
  'achievement.pullup': ['引體向上', 'Pull-up', '懸垂'],
  'history.done': ['完成', 'Done', '完了'],
  'session.weight.bodyweight': ['徒手', 'BW', '自重'],
  'growth.push': ['推', '1', '押'],
  'growth.pull': ['拉', '2', '引'],
  'growth.squat': ['蹲', '3', '脚'],
  'growth.deadlift': ['硬舉', 'Deadlift', 'デッドリフト'],
  'growth.sessions': ['次', 'total', '回'],
  'session.weight.reference': ['體重 kg', 'BW kg', '体重 kg'],
})) {
  dictionaries['zh-Hant'][key] = zh;
  dictionaries.en[key] = en;
  dictionaries.ja[key] = ja;
}

let language = 'zh-Hant';
try {
  const saved = globalThis.localStorage?.getItem('ui-language');
  if (Object.hasOwn(dictionaries, saved)) language = saved;
} catch { /* Private browsing can disable preference storage. */ }
if (globalThis.document) document.documentElement.lang = language;

export function getLanguage() { return language; }
export function setLanguage(next) {
  if (!Object.hasOwn(dictionaries, next)) return;
  language = next;
  try { globalThis.localStorage?.setItem('ui-language', next); } catch { /* Keep the preference for this visit. */ }
  if (globalThis.document) document.documentElement.lang = next;
  if (globalThis.window) window.dispatchEvent(new Event('ui-language-change'));
}

// Notifications can arrive already localized from storage or the sync controller.
export function messageKey(text) {
  const table = dictionaries[language];
  if (language === 'zh-Hant' || Object.hasOwn(table, text)) return text;
  return Object.keys(table).find(key => table[key] === text) ?? text;
}

export function sourceText(key, values = {}) {
  return key.replace(/\{(\w+)\}/g, (token, name) => Object.hasOwn(values, name) ? String(values[name]) : token);
}
export function t(key, values) {
  const table = dictionaries[language];
  const text = Object.hasOwn(table, key) ? table[key] : (Object.hasOwn(dictionaries['zh-Hant'], key) ? dictionaries['zh-Hant'][key] : key);
  return values ? sourceText(text, values) : text;
}
export function dayName(day) {
  const number = language === 'zh-Hant' ? (['','一','二','三','四','五','六','七'][day] ?? day) : day;
  return t('訓練{day}', {day:number});
}
// 純文字，放進 HTML 要先跳脫。
export const dayTitle = (day, name) => name ? `${dayName(day)} · ${name}` : dayName(day);
export function formatDate(value, {short = false, year = !short} = {}) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return value;
  const [, y, m, d] = parts;
  if (language === 'zh-Hant') return short ? (year ? y + '/' : '') + Number(m) + '/' + Number(d) : value;
  const date = new Date(Number(y), Number(m) - 1, Number(d), 12);
  return new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'ja-JP', {
    year: year ? 'numeric' : undefined, month: language === 'en' ? 'short' : 'numeric', day: 'numeric',
  }).format(date);
}

// 放進 HTML 前的文字跳脫，各畫面共用。
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
