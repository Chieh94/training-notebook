// 瀏覽器驗收共用的操作；每份驗收只取用到的。
import assert from 'node:assert/strict';
import { ACHIEVEMENT_VOLUME_VERSION } from '../src/core.mjs';
import { needsNewFormat } from '../src/achievements.mjs';
// 操作過程會順便拿到第 285 輪的成就而升到格式 32；這時只確認是這個原因，其餘仍比對該功能自己的格式。
export const featureFormat = (state, own) => state.schemaVersion === ACHIEVEMENT_VOLUME_VERSION && needsNewFormat(state.profile.achievements) ? own : state.schemaVersion;

export function pageHelpers({ evaluate, send, click, waitFor }) {
  const reload = async () => { await send('Page.reload'); await waitFor("document.querySelector('.bottom-nav button.active')"); };
  const load = async state => {
    await evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();await s.save(${JSON.stringify(state)});s.close()})()`);
    await reload();
  };
  const tab = name => click(`[data-tab=${name}]`);
  const idle = () => evaluate("import('./src/app.mjs').then(app => app.whenIdle())");
  const text = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).innerText`);
  const count = selector => evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  const closed = () => waitFor("!document.querySelector('dialog[open]')");
  const width = value => send('Emulation.setDeviceMetricsOverride', { width: value, height: 844, deviceScaleFactor: 1, mobile: true });
  const language = lang => evaluate(`import('./src/i18n.mjs').then(i18n => i18n.setLanguage('${lang}'))`);
  const fits = selector => evaluate(`(() => { const box = document.querySelector(${JSON.stringify(selector)}); return box.scrollWidth <= box.clientWidth; })()`);
  const pageFits = async lang => assert.equal(await evaluate('scroller.scrollWidth <= innerWidth'), true, lang);
  const pick = (selector, value) => evaluate(`(() => { const select = document.querySelector(${JSON.stringify(selector)}); select.value = ${JSON.stringify(value)}; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  // 320 寬依序看三種語言，看完恢復 390。
  const narrow = async inspect => {
    try {
      await width(320);
      for (const lang of ['en', 'ja', 'zh-Hant']) { await language(lang); await inspect(lang); }
    } finally { await width(390); }
  };
  // 依頁面自己的日期推算，和 App 看到的今天一致。
  const today = () => evaluate("import('./src/core.mjs').then(core => core.localDate())");
  const moved = async days => evaluate(`import('./src/core.mjs').then(core => core.addDays('${await today()}', ${days}))`);
  return { reload, load, tab, idle, text, count, closed, width, language, fits, pageFits, pick, narrow, today, moved };
}

// 訓練報告在課表頁：選週、匯出，以及把 AI 回覆貼回來。
export function reportHelpers({ evaluate, click, fill, waitFor }) {
  const exportsOpen = "document.querySelector('#exercise-dialog').open && !!document.querySelector('#exercise-dialog .export-section')";
  // 課表頁「課表工具 › 匯出與匯入」；已經開著就不再開。
  const openExports = async () => {
    if (await evaluate(exportsOpen)) return;
    await click('.plan-tools > summary');
    await click('.plan-tools [data-action=exports]');
    await waitFor(exportsOpen);
  };
  const closeExports = async () => {
    if (await evaluate(exportsOpen)) await click('#exercise-dialog [data-action=close-dialog]');
  };
  const copyPlan = async () => {
    await openExports();
    await click('[data-action=copy-plan]');
    await waitFor("document.querySelector('#export-markdown').value");
    const copied = await evaluate("document.querySelector('#export-markdown').value");
    await waitFor("document.querySelector('#export-preview').open || !document.querySelector('#exercise-dialog').open");
    await closeExports();
    return copied;
  };
  const exportReport = async date => {
    await click('[data-tab=plan]');
    await waitFor("document.querySelector('.plan-tools')");
    await openExports();
    if (date) await fill('#report-date', date);
    await click('[data-action=copy-week]');
    await waitFor("document.querySelector('#export-markdown').value");
    const report = await evaluate("document.querySelector('#export-markdown').value");
    await waitFor("document.querySelector('#export-preview').open || !document.querySelector('#exercise-dialog').open");
    await closeExports();
    return report;
  };
  const pasteReply = async reply => {
    if (!await evaluate("document.querySelector('#exercise-dialog').open && !!document.querySelector('#plan-reply')")) {
      await openExports();
      await click('[data-action=import-plan-reply]');
    }
    await waitFor("document.querySelector('#exercise-dialog').open && document.querySelector('#plan-reply')");
    await fill('#plan-reply', reply);
    await click('#plan-reply-input [type=submit]');
  };
  return { openExports, closeExports, copyPlan, exportReport, pasteReply };
}

// 訓練頁「＋ 新增動作」：搜尋後點選；名稱不只對到一個動作時傳 id。
export const extraAdder = ({ click, fill, waitFor }) => async (name, id) => {
  await click('[data-action=choose-extra-exercise]');
  await fill('#exercise-search', name);
  await click(`#exercise-dialog [data-action=add-extra]${id ? `[data-id="${id}"]` : ''}`);
  await waitFor("!document.querySelector('#exercise-dialog').open");
};
// 打開一場舊訓練，不指定就是最新的。沒有進圖表的動作也要能測，所以直接送出「打開」，不從圖表點。
export const historyOpener = ({ evaluate, click, waitFor }) => async id => {
  await click('[data-tab=history]');
  await waitFor("document.querySelector('.history-charts')");
  await evaluate(`(async () => {
    const store = await (await import('./src/storage.mjs')).openStore(), { sessions } = await store.load(); store.close();
    const latest = sessions.map((session, order) => ({ ...session, order })).sort((a, b) => b.date.localeCompare(a.date) || b.order - a.order)[0];
    const button = Object.assign(document.createElement('button'), { type: 'button' });
    Object.assign(button.dataset, { action: 'open-session', id: ${JSON.stringify(id ?? null)} ?? latest.id });
    document.querySelector('#main').append(button); button.click();
  })()`);
  await waitFor("document.querySelector('.session-toolbar')");
};
