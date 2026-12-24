import test from 'node:test';
import assert from 'node:assert/strict';
import { setLanguage, t } from '../src/i18n.mjs';
import { assertDate, exportWeekly, formatRow, recordSetLabel, recordSetPosition } from '../src/core.mjs';
import { exportJSON, validateState } from '../src/storage.mjs';
import { createSupabaseClient } from '../src/supabase.mjs';
import { completeDay, fixtureState, WEEK } from './fixtures.mjs';

test('英日訓練結果使用介面語言，動作名、JSON 與 Markdown 的逐組結果維持原值', () => {
  const state = completeDay(fixtureState(), 1);
  const session = state.sessions[0], row = session.rows[0];
  row.failed = true;
  const json = exportJSON(state), report = exportWeekly(state, WEEK, WEEK);
  try {
    for (const [lang, result, set] of [['en', 'failed on rep', 'Set 1'], ['ja', '回目で失敗', '1セット目']]) {
      setLanguage(lang);
      assert.ok(formatRow(row, false, t).includes(result));
      assert.equal(recordSetLabel(session, row, t), `深蹲 · ${set}`);
      assert.equal(recordSetPosition(session, row, t), set);
      assert.equal(exportWeekly(state, WEEK, WEEK), report);
      assert.equal(exportJSON(state), json);
    }
  } finally { setLanguage('zh-Hant'); }
});

test('英日資料格式錯誤保留欄位與數值，Google 與 Email 驗證碼登入的錯誤和離線說明採用介面語言', async () => {
  const state = fixtureState();
  state.profile.height = 300;
  const client = createSupabaseClient({
    location: { href: 'http://127.0.0.1/?error=access_denied' },
    history: { replaceState() {} },
    online: () => false,
  });
  try {
    for (const [lang, field, range, date, otp, retry, offline] of [
      ['en', 'Height', 'between 50 and 250', 'date', '6-digit code', 'Please try again', 'offline'],
      ['ja', '身長', '50〜250', '日付', '6桁の認証コード', 'もう一度お試しください', 'オフライン'],
    ]) {
      setLanguage(lang);
      assert.throws(() => validateState(state), error => error.message.includes(field) && error.message.includes(range));
      assert.throws(() => assertDate('2026-02-30'), error => error.message.includes(date));
      await assert.rejects(client.verifyOTP('test@example.invalid', 'x'), error => error.message.includes(otp));
      await assert.rejects(client.requestOTP('test@example.invalid'), error => error.message.includes(offline));
      await assert.rejects(client.completeGoogleSignIn(), error => error.message.includes(retry));
      await assert.rejects(client.signInWithGoogle(), error => error.message.includes(offline));
    }
  } finally { setLanguage('zh-Hant'); }
});
