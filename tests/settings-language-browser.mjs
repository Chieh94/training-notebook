import assert from 'node:assert/strict';
import { settingsStrings } from '../src/i18n-settings.mjs';

export async function checkSettingsLanguages({ check, evaluate, waitFor, click, send, openSetting, readBundle, screenshot }) {
  await check('375 px 作者資訊列與子頁可往返，三語全文、作者署名與聯絡信箱正確', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
    const texts = selector => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)}), node => node.textContent.trim())`);
    for (const [lang, title] of [['en', 'About the author'], ['ja', '作者について'], ['zh-Hant', '作者資訊']]) {
      await openSetting('language');
      await click(`[data-action=set-language][data-lang="${lang}"]`);
      await click('#settings-back');
      assert.deepEqual(await texts('[data-section=author] > span'), [title, '', '›']);
      await click('[data-section=author]');
      assert.deepEqual(await texts('#page-title'), [title]);
      const localized = key => lang === 'zh-Hant' ? key : settingsStrings[key][lang === 'en' ? 0 : 1];
      const greeting = { en: 'Hi there!', ja: 'こんにちは！', 'zh-Hant': '哈囉，你好！' };
      assert.deepEqual(await texts(`.author-info[lang="${lang}"] strong`), [greeting[lang]]);
      assert.deepEqual(await texts('.author-info p'), [
        '哈囉，你好！',
        '這是我利用空閒時間做的健身筆記 App。',
        '它除了幫你記下每次訓練的數據，還可以：',
        '我自己覺得蠻好用的，拿出來跟親朋好友們分享，希望你們會喜歡。',
      ].map(localized));
      assert.deepEqual(await texts('.author-info ul > li'), [
        '組間休息自動計時，不用另外開計時器',
        '訓練中直接告訴你，單邊要放哪幾片槓片',
        '編輯下週課表時，自動建議該加重還是減重',
        '一鍵複製紀錄或課表，方便討論訓練安排',
      ].map(localized));
      assert.deepEqual(await texts('.author-info dl > *'), [localized('作者'), lang === 'en' ? 'Jay Yao' : '姚捷', localized('聯絡信箱'), 'jay199094@gmail.com']);
      assert.deepEqual(await texts('.author-info dd a[href="mailto:jay199094@gmail.com"]'), ['jay199094@gmail.com']);
      assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'));
      if (lang === 'zh-Hant') await screenshot('author-info-375.png');
      await click('#settings-back');
      await waitFor("document.querySelector('.settings-list')");
    }
  });

  const pages = [
    ['cloud', 'Cloud sync', 'クラウド同期'],
    ['ai', 'Weekly training report', '週間トレーニングレポート'],
    ['equipment', 'Barbells, plates, dumbbells & kettlebells', 'バーベル・プレート・ダンベル・ケトルベル'],
    ['shortcut', 'Rest timer and shortcut', '休憩タイマーとショートカット'],
    ['backups', 'Backup and restore', 'バックアップと復元'],
    ['language', 'Language', '言語'],
  ];
  await check('設定各子頁英日切換與重新開啟、讀屏名稱、320 與 390 寬、本機資料隔離', async () => {
    const original = await readBundle();
    const { profile } = original.state;
    for (const lang of ['en', 'ja']) {
      const index = lang === 'en' ? 1 : 2;
      await openSetting('language');
      await click(`[data-action=set-language][data-lang="${lang}"]`);
      await waitFor(`document.documentElement.lang === '${lang}'`);
      assert.equal(await evaluate("document.querySelector('[data-action=set-language][aria-pressed=true]').dataset.lang"), lang);
      await send('Page.reload');
      await waitFor("document.querySelector('#start-form')");
      assert.equal(await evaluate('document.documentElement.lang'), lang);
      if (lang === 'en') {
        const { browserContextId } = await send('Target.createBrowserContext', {}, null);
        try {
          const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId }, null);
          const other = (await send('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
          await send('Page.enable', {}, other);
          await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, other);
          await send('Page.navigate', { url: await evaluate('location.href') }, other);
          await waitFor(async () => (await send('Runtime.evaluate', { expression: "Boolean(document.querySelector('#start-form'))" }, other)).result?.value);
          assert.equal((await send('Runtime.evaluate', { expression: 'document.documentElement.lang' }, other)).result.value, 'zh-Hant');
        } finally { await send('Target.disposeBrowserContext', { browserContextId }, null); }
      }
      for (const width of [320, 390]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
        await click('[data-tab=profile]'); await waitFor("document.querySelector('.settings-list')");
        assert.equal(await evaluate("document.querySelector('[data-section=language] .setting-detail').textContent"), lang === 'en' ? 'English' : '日本語');
        await click('[data-section=exercises]');
        assert.equal(await evaluate("document.querySelector('#page-title').textContent"), lang === 'en' ? 'Exercise library' : '種目一覧');
        await click('#settings-back');
        assert.ok(await evaluate("document.querySelector('.settings-list')"));
        for (const page of pages) {
          await openSetting(page[0]);
          assert.equal(await evaluate("document.querySelector('#page-title').textContent"), page[index]);
          if (page[0] === 'ai') {
            assert.equal(await evaluate("document.querySelector('#report-profile > summary').textContent.trim()"),
              lang === 'en' ? 'Personal details' : '個人情報');
            assert.equal(await evaluate("document.querySelector('#week-export > summary').textContent.trim()"),
              lang === 'en' ? 'Preview weekly report' : '週報をプレビュー');
            await click('#report-profile > summary');
          }
          if (page[0] === 'cloud') {
            assert.equal(await evaluate("document.querySelector('[data-action=cloud-google]').textContent"),
              lang === 'en' ? 'Sign in with Google' : 'Google でログイン');
            assert.equal(await evaluate("document.querySelector('#cloud-email-form button').textContent"),
              lang === 'en' ? 'Send code' : '認証コードを送信');
          }
          const alignedHeader = await evaluate(`(() => {
            const back = document.querySelector('#settings-back').getBoundingClientRect();
            const status = document.querySelector('.status-area').getBoundingClientRect();
            const title = document.querySelector('#page-title').getBoundingClientRect();
            return back.right <= status.left && Math.abs((back.top + back.bottom) - (status.top + status.bottom)) < 2
              && title.top >= Math.max(back.bottom, status.bottom) && title.left === back.left;
          })()`);
          assert.ok(alignedHeader, `設定子頁兩行頁首 / ${lang} / ${width} / ${page[0]}`);
          assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true, `${lang} / ${width} / ${page[0]}`);
          const fixedText = await evaluate(`(() => {
            const view = document.querySelector('main').cloneNode(true);
            view.querySelectorAll('textarea, [data-action=set-language] [lang]').forEach(node => node.remove());
            return view.textContent + Array.from(view.querySelectorAll('[aria-label]'), node => node.getAttribute('aria-label')).join(' ');
          })()`);
          if (lang === 'en') assert.doesNotMatch(fixedText, /\p{Script=Han}/u, page[0]);
          else assert.doesNotMatch(fixedText, /匯出|檢查更新|捷徑名稱|對數|槓片|刪除這筆|儲存|訓練背景/, page[0]);
          if (page[0] === 'ai') {
            const fields = [
              ['trainingGoal', 'Training goal', 'トレーニング目標'],
              ['background', 'Training habits', 'トレーニング習慣'],
              ['question', 'Feedback requested', '希望するフィードバック'],
            ];
            for (const [field, en, ja] of fields) {
              const input = `textarea[name="${field}"]`;
              const { label, value } = await evaluate(`(() => {
                const el = document.querySelector('${input}');
                const label = el.labels[0].cloneNode(true);
                label.querySelector('textarea')?.remove();
                return {label: label.textContent.trim(), value: el.value};
              })()`);
              assert.equal(label, lang === 'en' ? en : ja);
              assert.equal(value, profile[field] ?? '');
            }
            await click('[data-action=add-bodyweight]');
            assert.equal(await evaluate("document.querySelector('#bodyweight-dialog-title').textContent"), lang === 'en' ? 'Log body weight' : '体重を記録');
            await click('[data-action=close-bodyweight]');
          }
          if (page[0] === 'shortcut') {
            assert.equal(await evaluate("document.querySelector('[name=shortcutName]').value"), profile.shortcutName);
            assert.equal(await evaluate("document.querySelector('[name=shortcutName]').labels[0].querySelector('span').textContent"), lang === 'en' ? 'Shortcut name' : 'ショートカット名');
          }
          if (page[0] === 'equipment') {
            assert.equal(await evaluate("document.querySelector('[data-action=remove-plate]').getAttribute('aria-label')"), lang === 'en' ? 'Remove this plate size' : 'このプレートを削除');
            const hint = await evaluate("document.querySelector('[data-kettlebell-zone]').closest('.card').querySelector('.hint').textContent");
            assert.match(hint, lang === 'en' ? /kettlebell card in your plan.*card’s unit.*Load suggestions/ : /プランに登録したケトルベルのカード.*カードと同じ単位の在庫.*重量調整の提案/);
            assert.match(hint, lang === 'en' ? /“Extra exercise” at the bottom of the workout screen uses the exercise’s shared equipment settings/ : /トレーニング画面下部の「種目を追加」では、その種目に共通の器具設定/);
          }
        }
      }
    }
    await click('[data-action=set-language][data-lang="zh-Hant"]');
    assert.equal(await evaluate('document.documentElement.lang'), 'zh-Hant');
    assert.deepEqual(await readBundle(), original);
    await click('[data-tab=training]');
  });
}
