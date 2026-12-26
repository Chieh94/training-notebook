// 黑色背景驗收：首頁日月按鈕與設定開關同步、重新開啟仍記得且不閃白、不跟系統深色、三語窄螢幕不溢出、文字對比。
import assert from 'node:assert/strict';

// 量目前畫面上所有文字與實際底色的對比；底色由偽元素畫的按鈕另外排除。
export const lowContrastText = `(() => {
  const parse = color => { const parts = color.match(/[\\d.]+/g).map(Number); return parts.length < 4 ? [...parts, 1] : parts; };
  const over = (top, below) => [0, 1, 2].map(i => top[i] * top[3] + below[i] * (1 - top[3]));
  const luminance = color => { const [r, g, b] = color.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const modal = [...document.querySelectorAll('dialog:modal')].at(-1);
  return [...(modal ?? document.body).querySelectorAll('*')].flatMap(element => {
    const text = element.matches('input:not([type=checkbox],[type=radio])') ? element.value : [...element.childNodes].filter(node => node.nodeType === 3).map(node => node.data).join('').trim();
    const box = element.getBoundingClientRect();
    if (!text || box.width < 3 || box.height < 3 || element.matches(':disabled, option, .picker-pill input, .day-tabs .selected') || !element.checkVisibility({ opacityProperty: true })) return [];
    const layers = [];
    for (let node = element; node; node = node.parentElement) layers.unshift(parse(getComputedStyle(node).backgroundColor));
    const below = layers.reduce((base, layer) => over(layer, base), [0, 0, 0]);
    const style = getComputedStyle(element);
    const ink = over(parse(element.namespaceURI.endsWith('svg') ? style.fill : style.color), below);
    const [light, dark] = [luminance(ink), luminance(below)].sort((a, b) => b - a);
    const ratio = (light + .05) / (dark + .05);
    return ratio < 4.5 ? [ratio.toFixed(2) + ' ' + element.tagName + '.' + element.getAttribute('class') + ' ' + text.slice(0, 24)] : [];
  });
})()`;

export async function checkTheme({ check, evaluate, send, waitFor, click, screenshot }) {
  const root = 'document.documentElement';
  const pressed = () => evaluate("[...document.querySelectorAll('#theme-choice button')].map(b => b.getAttribute('aria-pressed')).join()");
  const settled = () => evaluate("Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))).then(() => true)");
  const colorScheme = value => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
  const reload = async () => { await send('Page.reload'); await waitFor("document.querySelector('.home-hero')"); };

  await check('黑色背景預設關閉且不跟系統；首頁日月並排、設定開關同步，重新開啟仍記得', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await colorScheme('dark');
    await reload();
    assert.equal(await evaluate(`getComputedStyle(document.body).backgroundColor`), 'rgb(245, 244, 239)', '系統深色時仍是亮色');
    assert.equal(await pressed(), 'true,false');
    await click('[data-theme-value=dark]');
    assert.equal(await pressed(), 'false,true');
    assert.equal(await evaluate(`getComputedStyle(document.body).backgroundColor`), 'rgb(0, 0, 0)');
    assert.equal(await evaluate("document.querySelector('meta[name=theme-color]').content"), '#000000');
    await click('[data-theme-value=dark]');
    assert.equal(await pressed(), 'false,true', '再按月亮仍是黑色');
    await settled(); await screenshot('theme-home-dark.png');
    await click('[data-tab=profile]');
    assert.equal(await evaluate("document.querySelector('#theme-choice').hidden"), true, '日月按鈕只在首頁');
    assert.equal(await evaluate("document.querySelector('[data-action=toggle-theme]').ariaChecked"), 'true');
    await settled(); await screenshot('theme-settings-dark.png');
    await reload();
    assert.equal(await evaluate(`${root}.dataset.theme`), 'dark');
    assert.equal(await pressed(), 'false,true');
    await click('[data-tab=profile]'); await click('[data-action=toggle-theme]');
    assert.equal(await evaluate("document.querySelector('[data-action=toggle-theme]').ariaChecked"), 'false');
    await click('[data-tab=training]');
    assert.equal(await pressed(), 'true,false');
    await reload();
    assert.equal(await pressed(), 'true,false');
    await colorScheme('light');
  });

  const guideContrast = async label => {
    await click('[data-action=open-home-guide]');
    for (let card = 1; card <= 8; card++) {
      await settled();
      assert.deepEqual(await evaluate(lowContrastText), [], `${label} 使用導覽第 ${card} 張`);
      await click(card < 8 ? '[data-guide=next]' : '[data-guide=close]');
    }
  };
  await check('黑色背景三語在 320 寬不溢出，四個頁面文字對比都達 4.5', async () => {
    await click('[data-theme-value=dark]');
    for (const language of ['zh-Hant', 'en', 'ja']) {
      await evaluate(`import('./src/i18n.mjs').then(m => m.setLanguage('${language}'))`);
      await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 1, mobile: true });
      for (const tab of ['training', 'plan', 'history', 'profile']) {
        await click(`[data-tab=${tab}]`); await settled();
        assert.ok(await evaluate(`${root}.scrollWidth <= innerWidth`), `${language} ${tab}`);
        assert.deepEqual(await evaluate(lowContrastText), [], `${language} ${tab}`);
        if (tab !== 'training') continue;
        assert.ok(await evaluate(`(() => { const a = document.querySelector('.status-area').getBoundingClientRect(), b = document.querySelector('#theme-choice').getBoundingClientRect();
          return a.right <= b.left && b.right <= innerWidth && b.width >= 80; })()`), `${language} 日月按鈕不壓到狀態`);
        await screenshot(`theme-home-320-${language}.png`);
        await guideContrast(language + ' 黑色');
      }
    }
    await evaluate("import('./src/i18n.mjs').then(m => m.setLanguage('zh-Hant'))");
    await click('[data-tab=training]'); await click('[data-theme-value=light]');
    await guideContrast('亮色');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  });
}
