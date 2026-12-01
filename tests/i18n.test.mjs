import assert from 'node:assert/strict';
import test from 'node:test';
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
