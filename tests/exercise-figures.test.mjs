import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { createState } from '../src/core.mjs';
import { exerciseFigure, exerciseFigureNames } from '../src/exercise-figures.mjs';
import { dictionaries } from '../src/i18n.mjs';
import { cacheVersion } from '../tools/cache-version.mjs';

const directory = new URL('../figures/', import.meta.url);
const defaultSlugs = {
  低背槓深蹲: 'low-bar-squat', 羅馬尼亞硬舉: 'romanian-deadlift',
  啞鈴保加利亞分腿蹲: 'db-bulgarian-split-squat', 懸垂屈膝抬腿: 'hanging-knee-raise',
  槓鈴臥推: 'bench-press', 引體向上: 'pull-up', 上斜啞鈴臥推: 'incline-db-press',
  反向划船: 'inverted-row', 硬舉: 'deadlift', 安德森前蹲: 'anderson-front-squat',
  腿彎舉: 'leg-curl', 單側農夫走路: 'single-arm-farmer-carry',
  槓鈴站姿肩推: 'standing-press', 單手屈肘壺鈴行走: 'single-arm-kb-rack-carry',
};
const chestSlugs = {
  上斜槓鈴臥推: 'incline-barbell-press', 地板臥推: 'barbell-floor-press',
  下斜槓鈴臥推: 'decline-barbell-press', 啞鈴臥推: 'dumbbell-bench-press',
  啞鈴飛鳥: 'dumbbell-fly', '雙槓撐體（胸）': 'chest-dip', 伏地挺身: 'push-up',
  史密斯上斜臥推: 'smith-incline-press', 機械坐姿推胸: 'seated-machine-chest-press',
  蝴蝶機夾胸: 'pec-deck-fly', '滑輪夾胸（高到低）': 'high-to-low-cable-fly',
  低滑輪上胸夾胸: 'low-to-high-cable-fly', 暫停臥推: 'bench-press',
};
const backSlugs = {
  反手引體向上: 'chin-up', 胸靠划船: 'chest-supported-row', 槓鈴划船: 'barbell-row',
  潘德雷划船: 'pendlay-row', 'T 槓划船': 't-bar-row', 架上拉: 'rack-pull',
  單手啞鈴划船: 'one-arm-dumbbell-row', 滑輪下拉: 'lat-pulldown',
  窄握滑輪下拉: 'close-grip-lat-pulldown', 單手滑輪下拉: 'single-arm-lat-pulldown',
  坐姿滑輪划船: 'seated-cable-row', 機械划船: 'machine-row', 直臂滑輪下壓: 'straight-arm-pulldown',
  '反向划船（正手）': 'inverted-row-overhand', '反向划船（反手）': 'inverted-row-underhand',
};

function frameFiles(slug) {
  return [1, 2, 3, 'thumb'].map(frame => slug + '-' + frame + '.svg');
}

test('全部 167 個內建動作均有圖，沿用與共用的動作對應各自的定稿代號', () => {
  const state = createState('2026-12-03');
  const ids = new Set(state.programs[0].days.flatMap(day => day.items.map(item => item.exerciseId)));
  const defaults = state.exercises.filter(move => ids.has(move.id)).map(move => move.name);
  assert.deepEqual(defaults.sort(), Object.keys(defaultSlugs).sort());
  const knownNames = new Set(state.exercises.map(move => move.name));
  const mappedNames = new Set(exerciseFigureNames);
  assert.equal(knownNames.size, 167);
  assert.deepEqual(mappedNames, knownNames);
  assert.equal(new Set(exerciseFigureNames.map(name => exerciseFigure(name).slug)).size, 161);
  const shared = {
    停頓硬舉: 'deadlift', 停頓羅馬尼亞硬舉: 'romanian-deadlift', 俯臥腿彎舉: 'leg-curl',
    手提箱走路: 'single-arm-farmer-carry', 壺鈴倒提走: 'single-arm-kb-rack-carry',
  };
  for (const [name, slug] of Object.entries({ ...defaultSlugs, ...chestSlugs, ...backSlugs, ...shared })) {
    assert.ok(mappedNames.has(name), name);
    assert.equal(exerciseFigure(name).slug, slug, name);
  }
  assert.equal(exerciseFigure('低背槓深蹲（自訂）'), undefined);
  assert.equal(exerciseFigure('exercise-1'), undefined);
});

test('每組都有三格中文圖說，每格都有英、日翻譯', () => {
  for (const name of exerciseFigureNames) {
    const { captions } = exerciseFigure(name);
    assert.equal(captions.length, 3, name);
    for (const caption of captions) {
      assert.ok(caption.trim(), name);
      assert.equal(dictionaries['zh-Hant'][caption], caption);
      for (const lang of ['en', 'ja']) {
        const translation = dictionaries[lang][caption];
        assert.ok(translation?.trim(), lang + ' ' + caption);
        assert.notEqual(translation, caption, lang + ' ' + caption);
      }
    }
  }
});

test('暫停臥推共用槓鈴臥推圖檔及前兩格圖說，末格標示停頓時間', () => {
  const bench = exerciseFigure('槓鈴臥推');
  const paused = exerciseFigure('暫停臥推');
  assert.equal(paused.slug, bench.slug);
  assert.deepEqual(paused.captions.slice(0, 2), bench.captions.slice(0, 2));
  const caption = paused.captions[2];
  assert.notEqual(caption, bench.captions[2]);
  assert.equal(caption, '槓輕觸胸並停住約 1 秒，再推起');
  assert.match(dictionaries.en[caption], /\b(?:a|one|1)[\s-]+second\b/i);
  assert.match(dictionaries.ja[caption], /[1１一]\s*秒/);
});

test('每個代號都有三張 SVG，縮圖只裁切替代文字所指格次的 viewBox', async () => {
  const expected = [...new Set(exerciseFigureNames.flatMap(name => frameFiles(exerciseFigure(name).slug)))].sort();
  assert.deepEqual((await readdir(directory)).sort(), expected);
  const viewBox = /viewBox="([^"]+)"/;
  for (const name of exerciseFigureNames) {
    const { slug, thumbFrame } = exerciseFigure(name);
    const images = await Promise.all(frameFiles(slug).map(file =>
      readFile(new URL(file, directory), 'utf8')));
    for (const svg of images) {
      assert.match(svg, /<svg\b/);
      assert.doesNotMatch(svg, /<metadata\b/);
    }
    assert.ok([1, 2, 3].includes(thumbFrame), name);
    const source = images[thumbFrame - 1], thumb = images[3];
    const crop = thumb.match(viewBox)[1];
    const [, , width, height] = crop.split(/\s+/).map(Number);
    assert.ok(width > 0 && height > 0 && Math.abs(width / height - 44 / 54) < 0.0001, slug);
    assert.notEqual(source.match(viewBox)[1], crop, slug);
    assert.equal(thumb, source.replace(viewBox, 'viewBox="' + crop + '"'), slug);
  }
});

test('App 預先快取的圖片剛好是預設課表十四組的五十六張', async () => {
  const expected = Object.values(defaultSlugs).flatMap(frameFiles).sort();
  assert.equal(expected.length, 56);
  const { assets, figures } = await cacheVersion();
  assert.deepEqual([...figures].sort(), expected.map(file => './figures/' + file));
  // 動作圖放不分版的圖檔快取，發布新版時不必重抓。
  assert.equal(assets.some(asset => asset.startsWith('./figures/')), false);
  assert.ok(assets.includes('./src/exercise-figures.mjs'));
});
