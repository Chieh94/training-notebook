import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { createState } from '../src/core.mjs';
import { exerciseFigure } from '../src/exercise-figures.mjs';
import { dictionaries } from '../src/i18n.mjs';
import { cacheVersion } from '../tools/cache-version.mjs';

const directory = new URL('../figures/', import.meta.url);
const slugs = {
  低背槓深蹲: 'low-bar-squat', 羅馬尼亞硬舉: 'romanian-deadlift',
  啞鈴保加利亞分腿蹲: 'db-bulgarian-split-squat', 懸垂屈膝抬腿: 'hanging-knee-raise',
  槓鈴臥推: 'bench-press', 引體向上: 'pull-up', 上斜啞鈴臥推: 'incline-db-press',
  胸靠划船: 'chest-supported-row', 硬舉: 'deadlift', 安德森前蹲: 'anderson-front-squat',
  腿彎舉: 'leg-curl', 單側農夫走路: 'single-arm-farmer-carry',
  槓鈴站姿肩推: 'standing-press', 單手屈肘壺鈴行走: 'single-arm-kb-rack-carry',
};

test('預設課表十四個動作以名稱取得三格圖說，每格均有英日翻譯', () => {
  const state = createState('2026-12-03');
  const ids = new Set(state.programs[0].days.flatMap(day => day.items.map(item => item.exerciseId)));
  const names = state.exercises.filter(move => ids.has(move.id)).map(move => move.name);
  assert.deepEqual(names.sort(), Object.keys(slugs).sort());
  for (const name of names) {
    const { slug, captions } = exerciseFigure(name);
    assert.equal(slug, slugs[name], name);
    assert.equal(captions.length, 3, name);
    for (const caption of captions) {
      assert.equal(dictionaries['zh-Hant'][caption], caption);
      for (const lang of ['en', 'ja']) assert.ok(dictionaries[lang][caption]?.trim(), lang + ' ' + caption);
    }
  }
  assert.equal(exerciseFigure('低背槓深蹲（自訂）'), undefined);
  assert.equal(exerciseFigure('exercise-1'), undefined);
});

test('五十六張 SVG 均可讀取，縮圖只裁切第三格 viewBox，全部隨 App 快取', async () => {
  const expected = Object.values(slugs).flatMap(slug => [1, 2, 3, 'thumb'].map(frame => slug + '-' + frame + '.svg')).sort();
  assert.deepEqual((await readdir(directory)).sort(), expected);
  const viewBox = /viewBox="([^"]+)"/;
  for (const slug of Object.values(slugs)) {
    const [first, second, third, thumb] = await Promise.all([1, 2, 3, 'thumb'].map(frame =>
      readFile(new URL(slug + '-' + frame + '.svg', directory), 'utf8')));
    for (const svg of [first, second, third, thumb]) {
      assert.match(svg, /<svg\b/);
      assert.doesNotMatch(svg, /<metadata\b/);
    }
    const crop = thumb.match(viewBox)[1];
    const [, , width, height] = crop.split(/\s+/).map(Number);
    assert.ok(width > 0 && height > 0 && Math.abs(width / height - 44 / 54) < 0.0001, slug);
    assert.notEqual(third.match(viewBox)[1], crop, slug);
    assert.equal(thumb, third.replace(viewBox, 'viewBox="' + crop + '"'), slug);
  }
  const { assets } = await cacheVersion();
  assert.deepEqual(assets.filter(asset => asset.startsWith('./figures/')).sort(), expected.map(file => './figures/' + file));
  assert.ok(assets.includes('./src/exercise-figures.mjs'));
});
