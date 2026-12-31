import assert from 'node:assert/strict';
import { addExercise, addExtraRows, createState, currentProgram, MUSCLES, reviseProgram, saveSession, startSession, updateRow } from '../src/core.mjs';
import { exerciseFigure } from '../src/exercise-figures.mjs';

export async function checkExerciseList({ check, evaluate, send, waitFor, click, fill, saved, readState, screenshot, withOfflineFigures }) {
  const library = createState('2026-11-23');
  const customName = '自訂三頭臥推';
  let fixture = addExercise(structuredClone(library), { name: customName, muscle: '三頭', mode: 'reps', weightBasis: 'barbell' });
  const byName = name => fixture.exercises.find(move => move.name === name);
  const archived = byName('槓鈴站姿肩推');
  const days = structuredClone(currentProgram(fixture).days);
  for (const day of days) day.items = day.items.filter(item => item.exerciseId !== archived.id);
  fixture = reviseProgram(fixture, days, '2026-11-24');
  const squat = byName('低背槓深蹲');
  const bench = byName('槓鈴臥推');
  const extra = byName(customName);
  squat.note = '握距：兩手食指對齊槓上刻線。';
  const earlier = addExtraRows(startSession(fixture, 2, '2026-11-24'), { ...extra, weightBasis: 'dumbbell', equipmentZone: 'kg' });
  earlier.rows[0] = updateRow(earlier.rows[0], { value: 5, weight: 60, rpe: 8 }, true);
  earlier.rows[earlier.rows.length - 1] = updateRow(earlier.rows.at(-1), { value: 8, weight: 22 }, true);
  earlier.ended = true;
  fixture = saveSession(fixture, earlier);
  const session = addExtraRows(startSession(fixture, 1, '2026-11-24'), extra);
  session.rows[0] = updateRow(session.rows[0], { value: 4, weight: 100, rpe: 8 }, true);
  session.rows[session.rows.length - 1] = updateRow(session.rows.at(-1), { value: 8, weight: 55 }, true);
  session.ended = true;
  fixture = saveSession(fixture, session);

  const detailButton = id => `[data-action="exercise-detail"][data-id="${id}"]`;
  const back = '[data-action=back-to-exercises]';
  const edit = '[data-action=edit-exercise]';
  const openList = async () => {
    await click('[data-tab=profile]');
    await waitFor("document.querySelector('[data-section=exercises]')");
    await click('[data-section=exercises]');
    await waitFor("document.querySelector('#exercise-search')");
  };
  const groups = "Array.from(document.querySelectorAll('details.exercise-group')).filter(el => el.checkVisibility())";
  const visibleNames = () => evaluate(`Array.from(document.querySelectorAll('details.exercise-group[open] [data-action=exercise-detail]'))
    .filter(el => el.checkVisibility()).map(el => el.querySelector('strong').textContent)`);
  const readFrames = () => evaluate(`(async () => Promise.all(Array.from(document.querySelectorAll('.exercise-frames figure'), async figure => {
    const img = figure.querySelector('img');
    await img.decode();
    const { top, left, right, bottom } = img.getBoundingClientRect();
    const caption = figure.querySelector('figcaption');
    return { src:new URL(img.currentSrc).pathname, alt:img.alt, text:caption.textContent,
      left, right, top, below:caption.getBoundingClientRect().top >= bottom - 1 };
  })))()`);
  const cachedFigureStatuses = files => evaluate(`Promise.all(${JSON.stringify(files)}.map(async path => {
    const response = await caches.match(path, { cacheName:'training-notebook-figures-v1' });
    return response?.status ?? null;
  }))`);

  const loadList = async state => {
    await evaluate(`(async () => {
      const store = await (await import('./src/storage.mjs')).openStore();
      try { await store.save(${JSON.stringify(state)}); } finally { store.close(); }
    })()`);
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    await openList();
  };

  await check('新動作清單背部 17 項、其餘 10 部位各 15 項，摺疊與搜尋保留原展開狀態', async () => {
    await waitFor("navigator.serviceWorker.controller?.state === 'activated'");
    await send('Network.clearBrowserCache');
    await loadList(library);
    const titles = await evaluate(`${groups}.map(group => group.querySelector('summary').textContent.trim())`);
    assert.equal(titles.length, 11);
    for (const muscle of MUSCLES) {
      const count = muscle === '背' ? 17 : 15;
      assert.ok(titles.some(label => label.includes(muscle) && label.includes(`${count} 個動作`)), muscle);
    }
    assert.equal(await evaluate(`${groups}.some(group => group.open)`), false);

    for (const word of ['滑輪', '划船']) {
      await fill('#exercise-search', word);
      const expected = library.exercises.filter(move => move.name.includes(word)).map(move => move.name).sort();
      assert.deepEqual((await visibleNames()).sort(), expected);
    }
    await fill('#exercise-search', '沒有這個動作名稱');
    assert.deepEqual(await visibleNames(), []);
    await fill('#exercise-search', '');
    assert.equal(await evaluate(`${groups}.filter(group => group.open).length`), 0);
    await click('details.exercise-group > summary');
    const opened = await evaluate(`${groups}.filter(group => group.open).map(group => group.querySelector('summary').textContent)`);
    assert.equal(opened.length, 1);
    assert.equal((await visibleNames()).length, 15);
    await fill('#exercise-search', '滑輪');
    await fill('#exercise-search', '');
    assert.deepEqual(await evaluate(`${groups}.filter(group => group.open).map(group => group.querySelector('summary').textContent)`), opened);
  });

  const setMobileHeight = height => send('Emulation.setDeviceMetricsOverride', { width:390, height, deviceScaleFactor:1, mobile:true });
  await check('第 3 至 11 批九部位各展開 15 個動作，逐項核對縮圖、替代文字並截取完整清單', async () => {
    await setMobileHeight(844);
    await openList();
    const muscles = ['肩', '二頭', '三頭', '股四頭', '膕繩', '臀', '小腿', '核心', '握力／前臂'];
    try {
      for (const [index, muscle] of muscles.entries()) {
        const group = `details.exercise-group[data-muscle="${muscle}"]`;
        await click(group + ' > summary');
        const moves = library.exercises.filter(move => move.muscle === muscle);
        assert.equal(moves.length, 15, muscle);
        const thumbs = await evaluate(`Promise.all(Array.from(document.querySelectorAll('${group}[open] .exercise-button'), async row => {
          const img = row.querySelector('img.exercise-thumb');
          await img.decode();
          const {width, height} = img.getBoundingClientRect();
          return [row.dataset.id, row.querySelector('strong').textContent, new URL(img.currentSrc).pathname, img.alt, width, height];
        }))`);
        assert.deepEqual(thumbs, moves.map(({ id, name }) => {
          const { slug, thumbFrame } = exerciseFigure(name);
          return [id, name, `/figures/${slug}-${thumbFrame}.svg`, `${name} 第 ${thumbFrame} 格`, 44, 54];
        }), muscle);
        const height = await evaluate(`Math.ceil(document.querySelector('${group}').getBoundingClientRect().height
          + document.querySelector('.bottom-nav').getBoundingClientRect().height + 12)`);
        await setMobileHeight(height);
        await evaluate(`document.querySelector('${group}').scrollIntoView({block:'start', behavior:'instant'})`);
        await waitFor(`(() => {
          const rect = document.querySelector('${group}').getBoundingClientRect();
          return innerWidth === 390 && rect.top >= -1 && rect.bottom <= document.querySelector('.bottom-nav').getBoundingClientRect().top;
        })()`);
        await screenshot(`batch-${String(index + 3).padStart(2, '0')}-list.png`);
        await click(group + ' > summary');
      }
    } finally {
      await setMobileHeight(844);
    }
  });

  await check('啞鈴側平舉詳情首次載入三格和修訂圖說，離線重開仍可讀取', async () => {
    const lateral = byName('啞鈴側平舉');
    const files = [1, 2, 3].map(n => `/figures/dumbbell-lateral-raise-${n}.svg`);
    await fill('#exercise-search', lateral.name);
    await waitFor("navigator.serviceWorker.controller?.state === 'activated'");
    await evaluate(`document.querySelector('${detailButton(lateral.id)} img').decode()`);
    const openLateral = async () => {
      await click(detailButton(lateral.id));
      assert.equal(await evaluate("document.querySelector('#page-title').textContent"), lateral.name);
      const frames = await readFrames();
      assert.deepEqual(frames.map(frame => frame.src), files);
      assert.deepEqual(frames.map(frame => frame.text), ['雙肘微彎，持鈴站穩', '雙肘帶動，向外略向前抬', '肘近肩高，手腕略低於肘']);
    };
    // 縮圖直接裁切其中一格，列表只先下載那一格。
    const lateralThumb = exerciseFigure(lateral.name).thumbFrame;
    assert.deepEqual(await cachedFigureStatuses(files), [1, 2, 3].map(n => n === lateralThumb ? 200 : null));
    await openLateral();
    assert.deepEqual(await cachedFigureStatuses(files), [200, 200, 200]);
    await withOfflineFigures(async () => {
      await openList();
      await fill('#exercise-search', lateral.name);
      await openLateral();
    });
    await click(back);
  });

  await check('390×844 動作清單並列縮圖與肌群首字，詳情三格同列、圖說、備註及最近紀錄', async () => {
    await loadList(fixture);
    await fill('#exercise-search', '臥推');
    await evaluate('scroller.scrollTo(0,0)');
    const readThumb = move => evaluate(`(async () => {
      const row = document.querySelector(${JSON.stringify(detailButton(move.id))});
      const thumb = row.querySelector('.exercise-thumb');
      if (thumb.tagName === 'IMG') await thumb.decode();
      const { width, height, left, top, bottom } = thumb.getBoundingClientRect();
      return { width, height, inView: left >= 0 && top >= 0 && bottom < innerHeight,
        src:thumb.tagName === 'IMG' ? new URL(thumb.currentSrc).pathname : null,
        label:thumb.alt ?? thumb.textContent.trim(), text:row.innerText };
    })()`);
    const known = await readThumb(bench);
    await fill('#exercise-search', extra.name);
    const fallback = await readThumb(extra);
    assert.equal(known.src, `/figures/bench-press-${exerciseFigure('槓鈴臥推').thumbFrame}.svg`);
    assert.match(known.label, /槓鈴臥推.*3/);
    assert.equal(fallback.src, null);
    assert.equal(fallback.label, '三');
    for (const thumb of [known, fallback]) {
      assert.deepEqual([thumb.width, thumb.height, thumb.inView], [44, 54, true]);
      assert.match(thumb.text, /槓鈴總重/);
      assert.doesNotMatch(thumb.text, /重量×次數/);
      assert.doesNotMatch(thumb.text, /最近/);
    }
    await fill('#exercise-search', '臥推');
    await evaluate("Promise.all(Array.from(document.querySelectorAll('details.exercise-group[open] img'), img => img.decode()))");
    await screenshot('v76-exercise-list.png');
    for (const [move, slug, captions, recent] of [
      [bench, 'bench-press', ['雙腳踩穩，伸臂持槓在肩上方', '上臂向腳側約 45°，屈肘下放', '槓輕觸胸，雙腕在肘正上方'], /60 kg × 5 次數＠8/],
      [squat, 'low-bar-squat', ['站直，槓架在後肩', '髖、膝一起彎曲', '髖略低於膝，槓仍在後肩'], /100 kg × 4 次數＠8/],
    ]) {
      await fill('#exercise-search', move.name);
      await click(detailButton(move.id));
      assert.equal(await evaluate("document.querySelector('#page-title').textContent"), move.name);
      const frames = await readFrames();
      assert.deepEqual(frames.map(f => f.src), [1, 2, 3].map(n => `/figures/${slug}-${n}.svg`));
      assert.deepEqual(frames.map(f => f.text), captions);
      frames.forEach((frame, index) => {
        assert.ok(frame.alt.includes(move.name) && frame.alt.includes(String(index + 1)), frame.alt);
        assert.ok(frame.below && frame.left >= 0 && frame.right <= 390 && frame.right > frame.left);
        assert.equal(Math.round(frame.top), Math.round(frames[0].top));
        if (index) assert.ok(frames[index - 1].right <= frame.left + 1);
      });
      assert.equal(await evaluate('scroller.scrollWidth <= innerWidth'), true);
      const note = await evaluate("document.querySelector('.exercise-detail .exercise-note')?.textContent ?? null");
      if (move.note) assert.ok(note?.includes(move.note));
      else assert.equal(note, null);
      assert.match(await evaluate("document.querySelector('.exercise-recent').textContent"), recent);
      assert.equal(await evaluate(`document.querySelector('${edit}').textContent.trim()`), '編輯動作');
      await screenshot('v76-' + slug + '.png');
      await click(back);
      assert.equal(await evaluate("document.querySelector('#exercise-search').value"), move.name);
    }
  });

  await check('啞鈴臥推詳情載入三格並存入圖檔快取，離線重開仍可讀取', async () => {
    const chest = 'details.exercise-group[data-muscle="胸"]';
    const dumbbell = byName('啞鈴臥推');
    const files = [1, 2, 3].map(n => `/figures/dumbbell-bench-press-${n}.svg`);
    await waitFor("navigator.serviceWorker.controller?.state === 'activated'");
    await fill('#exercise-search', '');
    if (!await evaluate(`document.querySelector('${chest}').open`)) await click(chest + ' > summary');
    assert.equal((await visibleNames()).length, 15);
    const count = await evaluate(`(async () => {
      const thumbs = document.querySelectorAll('${chest}[open] img.exercise-thumb');
      await Promise.all(Array.from(thumbs, img => img.decode()));
      scroller.scrollTo(0, 0);
      return thumbs.length;
    })()`);
    assert.equal(count, 15);
    await screenshot('chest-exercise-list-390x844.png');

    await click(detailButton(dumbbell.id));
    assert.equal(await evaluate("document.querySelector('#page-title').textContent"), dumbbell.name);
    assert.deepEqual((await readFrames()).map(frame => frame.src), files);
    assert.deepEqual(await cachedFigureStatuses(files), [200, 200, 200]);
    await screenshot('dumbbell-bench-press-390x844.png');

    await withOfflineFigures(async () => {
      await openList();
      await fill('#exercise-search', dumbbell.name);
      await click(detailButton(dumbbell.id));
      assert.deepEqual((await readFrames()).map(frame => frame.src), files);
    });
    await click(back);
  });

  await check('背部展開顯示 17 張縮圖，單手啞鈴划船三格首次讀取後可離線重開，反向划船（反手）顯示專屬三格', async () => {
    await openList();
    const group = 'details.exercise-group[data-muscle="背"]';
    await click(group + ' > summary');
    assert.equal((await visibleNames()).length, 17);
    const thumbs = await evaluate(`(async () => {
      const images = document.querySelectorAll('${group}[open] img.exercise-thumb');
      await Promise.all(Array.from(images, img => img.decode()));
      return images.length;
    })()`);
    assert.equal(thumbs, 17);
    await screenshot('back-exercise-list-390x844.png');

    const row = byName('單手啞鈴划船');
    const files = [1, 2, 3].map(n => `/figures/one-arm-dumbbell-row-${n}.svg`);
    const rowThumb = exerciseFigure(row.name).thumbFrame;
    assert.deepEqual(await cachedFigureStatuses(files), [1, 2, 3].map(n => n === rowThumb ? 200 : null));
    await click(detailButton(row.id));
    assert.equal(await evaluate("document.querySelector('#page-title').textContent"), row.name);
    assert.deepEqual((await readFrames()).map(frame => frame.src), files);
    assert.deepEqual(await cachedFigureStatuses(files), [200, 200, 200]);
    await withOfflineFigures(async () => {
      await openList();
      await fill('#exercise-search', row.name);
      await click(detailButton(row.id));
      assert.deepEqual((await readFrames()).map(frame => frame.src), files);
    });
    await click(back);

    const inverted = byName('反向划船（反手）');
    await fill('#exercise-search', inverted.name);
    await click(detailButton(inverted.id));
    assert.equal(await evaluate("document.querySelector('#page-title').textContent"), inverted.name);
    assert.deepEqual((await readFrames()).map(frame => frame.src), [1, 2, 3].map(n => `/figures/inverted-row-underhand-${n}.svg`));
    await screenshot('inverted-row-underhand-390x844.png');
    await click(back);
  });

  await check('暫停臥推共用槓鈴臥推三格與縮圖，第三格提示停頓約一秒', async () => {
    const pause = byName('暫停臥推');
    const button = detailButton(pause.id);
    await fill('#exercise-search', pause.name);
    const thumb = await evaluate(`(async () => {
      const img = document.querySelector(${JSON.stringify(button + ' img')});
      await img.decode();
      return new URL(img.currentSrc).pathname;
    })()`);
    assert.equal(thumb, `/figures/bench-press-${exerciseFigure(pause.name).thumbFrame}.svg`);
    await click(button);
    assert.equal(await evaluate("document.querySelector('#page-title').textContent"), pause.name);
    const frames = await readFrames();
    assert.deepEqual(frames.map(frame => frame.src), [1, 2, 3].map(n => `/figures/bench-press-${n}.svg`));
    assert.deepEqual(frames.map(frame => frame.text),
      ['雙腳踩穩，伸臂持槓在肩上方', '上臂向腳側約 45°，屈肘下放', '槓輕觸胸並停住約 1 秒，再推起']);
    await click(back);
  });

  await check('無圖動作保留最近紀錄、不同重量口徑各列一筆最佳、空紀錄隱藏最佳', async () => {
    await fill('#exercise-search', extra.name); await click(detailButton(extra.id));
    assert.equal(await evaluate("document.querySelector('.exercise-frames')"), null);
    const best = await evaluate("Array.from(document.querySelectorAll('.exercise-best li'), item => item.textContent)");
    assert.equal(best.length, 2);
    assert.ok(best.some(text => text.includes('單顆啞鈴') && text.includes('22 kg')));
    assert.ok(best.some(text => text.includes('槓鈴總重') && text.includes('55 kg')));
    const recent = await evaluate("document.querySelector('.exercise-recent').textContent");
    assert.match(recent, /55 kg × 8 次數/); assert.doesNotMatch(recent, /22 kg/);
    await click(back);
    await fill('#exercise-search', archived.name); await click(detailButton(archived.id));
    assert.equal(await evaluate("document.querySelector('.exercise-best')"), null);
    assert.match(await evaluate("document.querySelector('.exercise-recent').textContent"), /尚無記錄/);
    await click(back);
  });

  await check('動作設定依目前課表、過去版本與加做紀錄停用刪除；未引用的動作刪除後重開仍保留結果', async () => {
    const deletion = '[data-action=delete-exercise]';
    for (const move of [byName('低背槓深蹲'), archived, extra]) {
      await fill('#exercise-search', move.name);
      await click(detailButton(move.id)); await click(edit);
      assert.equal(await evaluate(`document.querySelector('${deletion}').disabled`), true, move.name);
      assert.match(await evaluate("document.querySelector('#exercise-dialog').innerText"), /已用於課表或紀錄/);
      await click('#exercise-dialog [data-action=close-dialog]');
      await click(back);
    }
    const unused = byName('蝴蝶機夾胸');
    await fill('#exercise-search', unused.name);
    await click(detailButton(unused.id)); await click(edit);
    assert.equal(await evaluate(`document.querySelector('${deletion}').disabled`), false);
    await click(deletion);
    await waitFor("!document.querySelector('#exercise-dialog').open"); await saved();
    await send('Page.reload'); await waitFor("document.querySelector('#start-form')");
    assert.equal((await readState()).exercises.some(move => move.id === unused.id), false);
    await openList();
    await fill('#exercise-search', unused.name);
    assert.deepEqual(await visibleNames(), []);
  });

  await check('課表打字建議包含預建動作，儲存課表沿用原 id', async () => {
    await click('[data-tab=plan]');
    const move = byName('地板臥推');
    const before = await readState();
    await click('[data-action=choose-plan-exercise]');
    await fill('#exercise-search', move.name);
    assert.equal(await evaluate("document.querySelectorAll('[data-action=create-plan-exercise]').length"), 0);
    await click(`[data-action=pick-exercise][data-id="${move.id}"]`);
    assert.equal(await evaluate("document.querySelector('#exercise-dialog').open"), false);
    assert.equal(await evaluate("document.querySelector('.exercise-detail')"), null);
    await click('[data-action=save-plan]'); await saved();
    const after = await readState();
    assert.deepEqual(after.exercises, before.exercises);
    assert.equal(currentProgram(after).days[0].items.at(-1).exerciseId, move.id);
    await click('[data-tab=training]');
  });
}
