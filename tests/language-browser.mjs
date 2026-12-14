import assert from 'node:assert/strict';
import { createState, saveSession, startSession, updateRow } from '../src/core.mjs';

export async function checkLanguages({check, evaluate, send, waitFor, click, fill, readState, screenshot}) {
  await check('英日首頁、訓練確認和摘要、課表及週報可操作，重新整理保留語言與中文匯出', async () => {
    const original = await readState();
    let state = createState('2026-11-02');
    state.profile = {...state.profile, height:175, birthYear:1990, shortcutEnabled:true};
    state.bodyweights = [['2026-11-10',81.2],['2026-11-17',80.9],['2026-12-01',80.5]].map(([date,value]) => ({id:'weight-'+date,date,value,createdAt:date+'T08:00:00Z'}));
    for (const [day,date] of [[2,'2026-11-09'],[2,'2026-11-16'],[2,'2026-11-23'],[1,'2026-11-28'],[2,'2026-11-30']]) {
      const session = startSession(state, day, date);
      session.rows[0] = updateRow(session.rows[0], {value:5,weight:45 + state.sessions.length * 2.5}, true);
      if (date === '2026-11-30') session.bodyweight = 80.7;
      session.ended = true; state = saveSession(state, session);
    }
    const seed = async data => {
      await evaluate(`(async()=>{const s=await (await import('./src/storage.mjs')).openStore();await s.save(${JSON.stringify(data)});s.close()})()`);
      await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
      if (await evaluate("!document.querySelector('#rest-bar').hidden")) await click('[data-action=skip-rest]');
    };
    const change = async language => {
      await click('[data-tab=profile]');
      await waitFor("document.querySelector('[data-section=language]')");
      await click('[data-section=language]'); await click(`[data-action=set-language][data-lang="${language}"]`);
      assert.equal(await evaluate('document.documentElement.lang'), language);
    };
    const weekly = async () => {
      await click('[data-tab=history]'); await fill('#week-date','2026-11-30');
      await click('[data-action=open-history-ai]');
      await evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copiedWeekly=value}}})");
      await click('[data-action=copy-week]'); return evaluate('window.copiedWeekly');
    };
    const visible = async (expected, forbidden) => {
      const text = await evaluate('document.body.innerText');
      assert.match(text, expected); assert.doesNotMatch(text, forbidden);
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    };
    await seed(state);
    await screenshot('v73-showcase-home.png');
    await click('[data-tab=plan]'); await screenshot('v73-showcase-plan.png');
    await click('[data-tab=profile]'); await waitFor("document.querySelector('.settings-list')");
    await screenshot('v73-showcase-settings.png');
    await click('[data-tab=history]'); await click('[data-action=open-history-ai]');
    await click('#report-profile > summary');
    assert.equal(await evaluate("document.querySelector('#bodyweight-records')"), null);
    await screenshot('v73-showcase-body.png');
    await click('[data-tab=history]'); await fill('#week-date','2026-11-30');
    await screenshot('v73-showcase-history.png');
    const chinese = await weekly(); assert.match(chinese, /## 身體資料/);
    for (const language of ['en','ja']) {
      await seed(state); await change(language);
      await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
      assert.equal(await evaluate('document.documentElement.lang'), language);
      for (const width of [320,390]) {
        await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
        await visible(language === 'en' ? /Day 3/ : /トレーニング3/, /其他訓練日|開始訓練|本機已存/);
        assert.equal(await evaluate("Array.from(document.querySelectorAll('.bottom-nav button'), b=>b.scrollWidth <= b.clientWidth+1).every(Boolean)"), true);
        const sameRow = await evaluate(`(() => {
          const title = document.querySelector('.home-choices h2').getBoundingClientRect();
          const picker = document.querySelector('.change-training').getBoundingClientRect();
          return title.right <= picker.left && Math.abs((title.top + title.bottom - picker.top - picker.bottom) / 2) <= 1;
        })()`);
        assert.ok(sameRow, language + ' ' + width + ' px');
        assert.equal(await evaluate("Array.from(document.querySelectorAll('.home-choices > *'),el=>el.getBoundingClientRect()).every(r=>r.left>=0&&r.right<=innerWidth)"), true);
      }
      await screenshot('v73-home-'+language+'.png');
      await click('[data-tab=plan]'); await click('[data-action=exercise-list]');
      const squat = language === 'en' ? 'Low-bar squat' : 'ローバースクワット';
      await fill('#exercise-search', squat);
      assert.equal(await evaluate("document.querySelector('[data-action=exercise-detail][data-id=exercise-1] strong').textContent"), squat);
      await click('[data-action=exercise-detail][data-id=exercise-1]');
      assert.equal(await evaluate("document.querySelector('#page-title').textContent"), squat);
      const source = ['站直，槓架在後肩', '髖、膝一起彎曲', '髖略低於膝，槓仍在後肩'];
      const translated = await evaluate(`import('./src/i18n.mjs').then(({t}) => ${JSON.stringify(source)}.map(key => t(key)))`);
      assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.exercise-frames figcaption'), el => el.textContent)"), translated);
      for (const [index, text] of translated.entries()) assert.notEqual(text, source[index]);
      assert.doesNotMatch(await evaluate("document.querySelector('.exercise-detail').innerText"), /分口徑最佳|最近：|編輯動作/);
      const alt = await evaluate("document.querySelector('.exercise-frames img').alt");
      assert.ok(alt.includes(squat)); assert.match(alt, /1/); assert.doesNotMatch(alt, /第 1 格/);
      await click('[data-action=edit-exercise]');
      assert.equal(await evaluate("document.querySelector('#exercise-form [name=name]').value"), squat);
      await click('#exercise-form [type=submit]');
      await waitFor("!document.querySelector('#exercise-dialog').open");
      assert.equal((await readState()).exercises.find(move => move.id === 'exercise-1').name, '低背槓深蹲');
      await click('[data-action=back-to-exercises]');
      assert.equal(await weekly(),chinese);
      await visible(language === 'en' ? /Copy/i : /コピー/, /複製本週匯出|過去的訓練/);
      await click('[data-tab=training]');
      await evaluate("document.querySelector('#start-form').requestSubmit()");
      await visible(language === 'en' ? /Finish/i : /終了/, /上次|臨時加做|本次備註/);
      await click('[data-action=confirm-row]');
      await waitFor("document.querySelector('[data-row].done')");
      await click('[data-action=end-session]'); await waitFor("document.querySelector('#session-summary').open");
      await visible(language === 'en' ? /summary/i : /まとめ/, /結束摘要|手動時長|未達標/);
      await click('[data-action=close-summary]');
      await click('[data-tab=plan]'); await click('[data-action=add-set]');
      await visible(language === 'en' ? /save/i : /保存/, /儲存課表|未儲存的修改/);
      await click('[data-action=save-plan]'); await waitFor("document.querySelector('.unsaved-note').hidden");
      await change('zh-Hant');
    }
    await seed(original);
  });
}
