import assert from 'node:assert/strict';
import { createState, saveSession, startSession, updateRow } from '../src/core.mjs';
import { abortNextDocumentWrite } from './shortcut-settings-browser.mjs';

export async function checkDeleteSession({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot }) {
  const remove = '[data-action=delete-session]:not([hidden])', cancel = '[data-action=cancel-training]';
  const original = await readState();
  const date = '2026-12-02';
  const initial = createState('2026-11-23');
  const finished = startSession(initial, 2, '2026-11-30');
  finished.rows[0] = updateRow(finished.rows[0], finished.rows[0].actual, true);
  finished.ended = true;
  const baseline = saveSession(initial, finished);

  const reload = async () => {
    await send('Page.reload');
    await waitFor("document.querySelector('#start-form')");
  };
  const load = async state => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(state)}); } finally { store.close(); }
    })()`);
    await reload();
  };
  const start = async () => {
    await fill('#start-form [name=date]', date);
    await evaluate("document.querySelector('#start-form').requestSubmit()");
    await waitFor("document.querySelector('.session-toolbar')");
  };
  const hero = () => evaluate("document.querySelector('.home-hero h2').textContent");
  const timerEnd = () => evaluate("document.querySelector('#rest-bar:not([hidden])')?.dataset.endsAt ?? null");
  const confirmRow = async () => {
    await click('[data-action=confirm-row]');
    await waitFor(`document.querySelector('${cancel}') && !document.querySelector('#rest-bar').hidden`);
    await saved();
  };
  const confirmDeletion = async (button = remove, notice = '已刪除這次訓練') => {
    await click(button);
    await waitFor("document.querySelector('#start-form') && !document.querySelector('#flash').hidden && document.querySelector('#flash').textContent === '" + notice + "'");
  };
  const answerNextPrompt = answer => evaluate(`(() => {
    const nativeConfirm = window.confirm;
    window.confirm = message => { window.confirm = nativeConfirm; window.deletePrompt = message; return ${answer}; };
  })()`);
  let mistaken;
  await check('訓練三未確認可直接取消，填過未確認先詢問；確認一組後按「－ 取消訓練」，不同意就保留紀錄與倒數', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await load(baseline);
    assert.equal(await hero(), '訓練三');
    await start();
    assert.equal(await evaluate(`Boolean(document.querySelector('${remove}'))`), false);
    assert.equal(await evaluate("document.querySelector('.session-details')"), null);
    await evaluate('window.deletePrompt = null; window.realConfirm = window.confirm; true');
    await answerNextPrompt(false); // 沒填過時不詢問，直接回首頁。
    await click(cancel);
    await waitFor("document.querySelector('#start-form')");
    assert.equal(await evaluate('window.deletePrompt'), null);
    await evaluate('window.confirm = window.realConfirm; true');
    assert.deepEqual((await readState()).sessions, baseline.sessions);
    await start();
    await fill('.session-row [data-actual=value]', 7);
    await answerNextPrompt(false); await click(cancel);
    await waitFor('Boolean(window.deletePrompt)');
    assert.equal(await evaluate('window.deletePrompt'), '取消這次訓練？填過的內容不會保留。');
    assert.equal(await evaluate("document.querySelector('.session-row [data-actual=value]').value"), '7');
    await answerNextPrompt(true); await click(cancel);
    await waitFor("document.querySelector('#start-form')");
    assert.deepEqual((await readState()).sessions, baseline.sessions);
    await start();
    await confirmRow();
    const beforeCancel = await readState();
    mistaken = beforeCancel.sessions.at(-1);
    assert.equal(beforeCancel.progress.lastDay, 3);
    const endsAt = await timerEnd();
    const layout = await evaluate(`(async () => {
      const button = document.querySelector('${cancel}'), add = document.querySelector('[data-action=choose-extra-exercise]');
      button.scrollIntoView({ block: 'center' });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = button.getBoundingClientRect();
      const style = getComputedStyle(button), other = add.getBoundingClientRect();
      return { title: button.textContent.trim(), add: add.textContent, beside: rect.top === other.top && rect.left >= other.right, red: style.color === style.borderTopColor && style.color !== getComputedStyle(add).color,
        visible: rect.top >= 0 && rect.bottom <= document.querySelector('#rest-bar').getBoundingClientRect().top };
    })()`);
    assert.deepEqual(layout, { title: '－ 取消訓練', add: '＋ 新增動作', beside: true, red: true, visible: true });
    await screenshot('mobile-delete-session.png');
    await evaluate('window.deletePrompt = null');
    await answerNextPrompt(false);
    await click(cancel);
    await waitFor('Boolean(window.deletePrompt)');
    const message = await evaluate('window.deletePrompt');
    assert.match(message, /取消 (?:2026\/)?12\/2 · 訓練三（已記 1 組）？這次訓練會刪除，10 秒內可以復原。/);
    assert.deepEqual(await readState(), beforeCancel);
    assert.equal(await timerEnd(), endsAt);
    assert.equal(await evaluate("document.querySelector('.session-progress h1').textContent"), '訓練三');
  });
  await check('從首頁續練後取消，停止該場倒數，恢復訓練三並扣除歷史與本週次數', async () => {
    await click('[data-action=leave-session]');
    assert.match(await hero(), /12\/2 · 訓練三$/);
    assert.equal(await evaluate("document.querySelector('.new-training summary').textContent"), '改開新的訓練（訓練四）');
    const resume = `[data-action=open-session][data-id="${mistaken.id}"]`;
    await click('.home-hero ' + resume);
    const before = await readState();
    const endsAt = await timerEnd();
    await abortNextDocumentWrite(evaluate);
    await click(cancel);
    await waitFor("document.querySelector('#save-status').textContent === '保存失敗'");
    assert.deepEqual(await readState(), before);
    assert.equal(await timerEnd(), endsAt);
    assert.equal(await evaluate(`document.querySelector('${cancel}').closest('[inert]')`), null);
    await confirmDeletion(cancel, '已取消這次訓練');
    assert.equal(await hero(), '訓練三');
    assert.equal(await timerEnd(), null);
    assert.equal(await evaluate("document.querySelector('.unfinished-sessions')"), null);
    const remaining = await readState();
    assert.deepEqual(remaining.sessions, baseline.sessions);
    assert.deepEqual(remaining.progress, baseline.progress);
    await screenshot('mobile-deleted-home.png');
    await click('[data-tab=history]');
    assert.equal(await evaluate("document.querySelector('#history-list summary').textContent"), '過去的訓練 · 1 次');
    assert.equal(await evaluate(`document.querySelector('#history-list ${resume}')`), null);
  });
  await check('歷史可刪舊的已結束訓練，保留另一場的排程與倒數，再刪唯一一場回到訓練一', async () => {
    await click('[data-tab=training]');
    await start();
    await confirmRow();
    const newest = (await readState()).sessions.at(-1);
    const endsAt = await timerEnd();
    await click('[data-action=leave-session]');
    await reload();
    await click('[data-tab=history]');
    await waitFor("(d => d && (d.open = true))(document.querySelector('#history-list'))");
    const old = `#history-list [data-action=open-session][data-id="${finished.id}"]`;
    assert.match(await evaluate(`document.querySelector('${old}').textContent`), /已結束/);
    await click(old);
    await confirmDeletion();
    assert.match(await hero(), /12\/2 · 訓練三$/);
    assert.equal(await timerEnd(), endsAt);
    assert.deepEqual((await readState()).sessions, [newest]);
    await click(`.home-hero [data-action=open-session][data-id="${newest.id}"]`);
    await confirmDeletion(cancel, '已取消這次訓練');
    assert.equal(await hero(), '訓練一');
    assert.equal(await timerEnd(), null);
    await reload();
    assert.equal(await hero(), '訓練一');
    assert.deepEqual((await readState()).sessions, []);
  });
  await check('英文與日文的訓練刪除按鈕、含日期與組數的確認視窗、完成提示', async () => {
    const changeLanguage = async lang => {
      await click('[data-tab=profile]');
      await waitFor("document.querySelector('[data-action=open-setting][data-section=language]')");
      await click('[data-action=open-setting][data-section=language]');
      await click(`[data-action=set-language][data-lang="${lang}"]`);
    };
    for (const [lang, buttonText, prompt, notice] of [
      ['en', 'Delete this workout', /Delete Nov 30(?:, 2026)? · Day 2 \(sets logged: 1\)\? You can undo this for 10 seconds\./, 'Workout deleted'],
      ['ja', 'このトレーニングを削除', /(?:2026\/)?11\/30 · トレーニング2（記録済み：1セット）を削除しますか？ 削除後10秒間は元に戻せます。/, 'トレーニングを削除しました'],
    ]) {
      await load(baseline);
      await changeLanguage(lang);
      await click('[data-tab=history]');
      await waitFor("(d => d && (d.open = true))(document.querySelector('#history-list'))");
      await click(`#history-list [data-id="${finished.id}"]`);
      assert.equal(await evaluate(`document.querySelector('${remove}').textContent.trim()`), buttonText);
      await answerNextPrompt(true);
      await click(remove);
      await waitFor("document.querySelector('#start-form')");
      assert.match(await evaluate('window.deletePrompt'), prompt);
      assert.equal(await evaluate("document.querySelector('#flash').textContent"), notice);
    }
    await changeLanguage('zh-Hant');
    await load(original);
  });
}
