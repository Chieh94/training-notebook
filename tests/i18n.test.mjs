import assert from 'node:assert/strict';
import test from 'node:test';
import { createState } from '../src/core.mjs';
import { exerciseNames } from '../src/i18n-exercises.mjs';
import { displayExerciseName, matchesExerciseName } from '../src/library.mjs';
import { dictionaries, t, getLanguage, setLanguage, dayName, formatDate } from '../src/i18n.mjs';

test('三份介面字典鍵與插值相同，切換語言保留動態文字，未知偏好保持原設定', () => {
  const keys = Object.keys(dictionaries['zh-Hant']).sort();
  const tokens = value => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
  try {
    for (const lang of ['zh-Hant','en','ja']) {
      assert.deepEqual(Object.keys(dictionaries[lang]).sort(), keys);
      for (const key of keys) {
        const value = dictionaries[lang][key];
        assert.ok(value.trim(), key);
        assert.deepEqual(tokens(value), tokens(key), lang + ' · ' + key);
      }
      setLanguage(lang);
      setLanguage('unavailable');
      assert.equal(getLanguage(), lang);
      const name = '練習 <kg> {value}';
      assert.ok(t('{move}動作選項', {move:name}).includes(name));
    }
    assert.equal(dayName(2), 'トレーニング2');
    setLanguage('en'); assert.equal(dayName(2), 'Day 2');
    assert.match(formatDate('2026-11-25'), /Nov/);
    assert.equal(t('unmapped key'), 'unmapped key');
  } finally { setLanguage('zh-Hant'); }
});

test('167 個內建動作名稱在三語皆可顯示、搜尋並辨識為同一動作，個人命名保留', () => {
  const { exercises } = createState('2026-12-09');
  assert.equal(exercises.length, 167);
  assert.deepEqual(new Set(Object.keys(exerciseNames)), new Set(exercises.map(move => move.name)));
  try {
    for (const [index, language] of ['en', 'ja'].entries()) {
      setLanguage(language);
      assert.equal(new Set(exercises.map(move => displayExerciseName(move))).size, 167);
      for (const move of exercises) {
        const translated = exerciseNames[move.name][index];
        assert.notEqual(translated, move.name);
        assert.equal(displayExerciseName(move), translated);
        assert.ok(matchesExerciseName(move, translated.toUpperCase(), true), translated);
        assert.ok(matchesExerciseName(move, move.name, true), move.name);
      }
      const squat = exercises.find(move => move.name === '低背槓深蹲');
      for (const custom of [{ ...squat, name: '我的深蹲' }, { ...squat, customLibraryId: true }, { ...squat, id: 'personal' }]) {
        assert.equal(displayExerciseName(custom), custom.name);
        assert.equal(matchesExerciseName(custom, 'Low-bar squat', true), false);
      }
    }
  } finally { setLanguage('zh-Hant'); }
});
