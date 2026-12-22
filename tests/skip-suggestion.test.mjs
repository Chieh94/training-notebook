import test from 'node:test';
import assert from 'node:assert/strict';
import { createState } from '../src/core.mjs';
import { exportJSON, parseBackup } from '../src/storage.mjs';
import { suggestionKey } from '../src/progression-ui.mjs';

test('P356 略過只認同一場、同一個建議內容；換場次或改紀錄後建議不同就會再出現', () => {
  const preview = (id, action, weight) => ({ session: { id }, result: { action }, choices: [{ sets: [{ weight, value: 8 }] }] });
  const key = suggestionKey(preview('a', 'increase', 105));
  assert.equal(suggestionKey(preview('a', 'increase', 105)), key);
  for (const other of [preview('b', 'increase', 105), preview('a', 'deload', 105), preview('a', 'increase', 102.5)]) assert.notEqual(suggestionKey(other), key);
  assert.ok(suggestionKey({ session: { id: 'a' }, result: { action: 'bodyweight' }, choices: [{ kind: 'externalLoad' }] }));
});

test('P356 略過紀錄隨備份保存、資料格式不變，內容錯誤不收', () => {
  const state = createState('2026-12-22');
  state.profile.skippedSuggestions = { card: 'a|increase|105x8' };
  const restored = parseBackup(exportJSON(state));
  assert.deepEqual(restored.profile.skippedSuggestions, state.profile.skippedSuggestions);
  assert.equal(restored.schemaVersion, state.schemaVersion);
  state.profile.skippedSuggestions = { card: 5 };
  assert.throws(() => exportJSON(state), /個人資料/);
});
