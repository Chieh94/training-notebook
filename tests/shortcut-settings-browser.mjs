import assert from 'node:assert/strict';

export function abortNextDocumentWrite(evaluate) {
  return evaluate(`(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = original.apply(this, args);
      if (this.name === 'documents') {
        IDBObjectStore.prototype.put = original;
        this.transaction.abort();
      }
      return request;
    };
  })()`);
}

export async function checkShortcutSettings({ check, evaluate, waitFor, click, fill, saved, readBundle, screenshot, openShortcutSettings, shortcutShareUrl }) {
  const toggle = '[name=shortcutEnabled]';
  const name = '[name=shortcutName]';
  const submit = '#profile-form button[type=submit]';
  const addLabel = '加入「健身休息」捷徑';
  const configuredLabel = '✓ 已設定捷徑';
  const savedName = '健身休息 & 放鬆';
  const expectedURL = `shortcuts://run-shortcut?name=${encodeURIComponent(savedName)}&input=text&text=5`;
  const labels = () => evaluate(`Array.from(document.querySelectorAll('#profile-form a, #profile-form button'),
    el => el.textContent.trim()).filter(text => text.includes('捷徑') || text === '測試')`);
  const testControl = "[...document.querySelectorAll('#profile-form a, #profile-form button')].find(el => el.textContent.trim() === '測試')";
  const shareLink = `document.querySelector('#profile-form a[href="${shortcutShareUrl}"]')`;
  const timer = () => evaluate(`({ hidden: document.querySelector('#rest-bar').hidden,
    deadline: document.querySelector('#rest-bar').dataset.endsAt ?? null, stored: sessionStorage.getItem('fitness.active-rest') })`);
  const clickTest = async () => {
    const before = await readBundle();
    const rest = await timer();
    const urls = await evaluate(`(() => {
      const urls = [];
      function intercept(event) {
        const link = event.target.closest('a');
        if (link?.protocol === 'shortcuts:' && !event.defaultPrevented) {
          urls.push(link.href);
          event.preventDefault();
        }
      }
      window.addEventListener('click', intercept);
      try { (${testControl}).click(); } finally { window.removeEventListener('click', intercept); }
      return urls;
    })()`);
    assert.deepEqual(urls, [expectedURL], '按下當下送出已儲存名稱與 5 秒');
    assert.deepEqual(await readBundle(), before, '個人設定、訓練資料及同步序號維持相同');
    assert.deepEqual(await timer(), rest, '頁內倒數維持原本狀態及截止時間');
  };

  await check('勾選並儲存才顯示同列的已設定與測試，測試採已存名稱且不啟動頁內倒數', async () => {
    await openShortcutSettings(shortcutShareUrl);
    assert.deepEqual(await labels(), [addLabel]);
    const initialColor = await evaluate(`getComputedStyle(${shareLink}).backgroundColor`);
    await click(toggle);
    await fill(name, savedName);
    assert.deepEqual(await labels(), [addLabel]);
    await click(submit); await saved();
    assert.deepEqual(await labels(), [configuredLabel, '測試']);
    const profile = (await readBundle()).state.profile;
    assert.equal(profile.shortcutEnabled, true);
    assert.equal(profile.shortcutName, savedName);
    assert.notEqual(await evaluate(`getComputedStyle(${shareLink}).backgroundColor`), initialColor);
    assert.equal(await evaluate(`(() => {
      const share = ${shareLink}.getBoundingClientRect();
      const test = (${testControl}).getBoundingClientRect();
      return test.left >= share.right && test.top < share.bottom && test.bottom > share.top;
    })()`), true, '原分享網址和測試按鈕並排');
    // 重新讀入已存設定，截取手機視窗中的穩定畫面。
    await openShortcutSettings(shortcutShareUrl);
    assert.deepEqual(await labels(), [configuredLabel, '測試']);
    assert.deepEqual(await evaluate('[innerWidth, innerHeight]'), [390, 844]);
    await screenshot('mobile-shortcut-saved.png');
    await click(toggle);
    await fill(name, '未儲存的名稱');
    assert.deepEqual(await labels(), [configuredLabel, '測試']);
    assert.deepEqual(await timer(), { hidden: true, deadline: null, stored: null });
    await clickTest();
  });

  await check('捷徑存檔失敗後，儲存槓片仍保留原捷徑設定，成功關閉才恢復加入連結', async () => {
    await abortNextDocumentWrite(evaluate);
    await click(submit);
    await waitFor("document.querySelector('#save-status').textContent === '保存失敗'");
    await click('[data-tab=training]');
    await click('[data-tab=profile]');
    await waitFor("document.querySelector('[data-section=shortcut]')");
    assert.equal(await evaluate("document.querySelector('[data-section=shortcut] .setting-detail').textContent"), '已設定');
    await click('[data-section=equipment]');
    await evaluate("document.querySelector('#profile-form').requestSubmit()"); await saved();
    await click('#settings-back');
    await click('[data-section=shortcut]');
    await waitFor("document.querySelector('#profile-form [name=shortcutEnabled]')");
    assert.equal(await evaluate("document.querySelector('[name=shortcutName]').value"), savedName);
    assert.deepEqual(await labels(), [configuredLabel, '測試']);
    await clickTest();
    if (await evaluate(`document.querySelector('${toggle}').checked`)) await click(toggle);
    await click(submit); await saved();
    assert.deepEqual(await labels(), [addLabel]);
    assert.equal(await evaluate(`${shareLink}.textContent`), addLabel);
    assert.equal((await readBundle()).state.profile.shortcutEnabled, false);
  });

  await check('分享連結留空且已儲存為開，只有測試按鈕，測試保留進行中的休息倒數', async () => {
    await openShortcutSettings('');
    assert.deepEqual(await labels(), []);
    await click(toggle);
    await fill(name, savedName);
    await click(submit); await saved();
    assert.deepEqual(await labels(), ['測試']);
    await evaluate("(async () => { const { createRestTimer } = await import('./src/rest.mjs'); createRestTimer({ storage: sessionStorage }).start(180); })()");
    await openShortcutSettings('');
    assert.deepEqual(await labels(), ['測試']);
    const rest = await timer();
    assert.equal(rest.hidden, false);
    assert.ok(Number(rest.deadline) > Date.now());
    await clickTest();
    await click('[data-action=skip-rest]');
    await click(toggle);
    await click(submit); await saved();
  });
}
