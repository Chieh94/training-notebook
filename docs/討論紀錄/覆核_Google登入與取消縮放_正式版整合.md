# Google 登入與取消雙指縮放整合驗收

2026-12-04，台北。程式候選版 `65ea61a` 位於本機分支 `codex/google-zoom-integration`。基底為通過 iPhone 驗收的 `3adbde8`，依序整合 `09aac23` 與 `96f5b59`。原分支上的覆核 53、54 記錄初版，本輪依使用者要求保留可操作的 Email 驗證碼。

## 正式站與發布判斷

12:57 核對遠端 `master` 為 `3adbde8e8b4843e78bdfc52e92bf7b913b7abcb3`。正式站首頁、Service Worker、App 主程式、雲端介面、Supabase 用戶端和休息推播六個檔案逐位元符合該提交。正式 Supabase 的公開設定回報 `external.google=false`、`external.email=true`。[正式站](https://chieh94.github.io/training-notebook/) · [Supabase 公開設定端點](https://qdpiguoxuchtuzbdcohz.supabase.co/auth/v1/settings)

兩項前端功能可包在同一版。目前 Google 尚未開啟，應暫緩同批發布。取得正式後台授權後，由使用者直接在 Supabase 填入 Google Client Secret，啟用 Google 並保留 Email。Google 網頁用戶端的授權重新導向 URI 為 `https://qdpiguoxuchtuzbdcohz.supabase.co/auth/v1/callback`，Supabase 允許的 App 返回網址為 `https://chieh94.github.io/training-notebook/`。確認設定後，另取得這兩項功能的發布授權。[Supabase Google 登入設定](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

## 本機驗證

`node --test` 通過 317/317，失敗、略過與取消皆為 0。完整 `node tools/browser-check.mjs` 通過 98/98，瀏覽器執行錯誤為 0。本機 Chrome 使用獨立設定檔，雲端帳號、訓練資料與推播訂閱皆為測試資料。本機工作區另保存了 [完整瀏覽器結果](../../../browser-1796360557704/results.json) 與 [正式版升級結果](../../../up-mx8ipqo8/result.json)。

| 項目 | 測試方式與結果 |
| --- | --- |
| Google 登入回呼 | 本機瀏覽器從按鈕導向模擬授權頁，以 PKCE S256 交換一次性授權碼並清除網址中的登入參數。涵蓋成功、取消、換碼失敗、離線、缺 verifier、重試與登出後的延遲回應。從首頁與 `index.html` 進入都指向同一個 App 返回網址。Google 換碼進行中時，套用更新會等候換碼完成。 |
| 原帳號與舊紀錄 | 以模擬 Email 驗證碼登入後登出，用 Google 回到相同 Supabase 使用者 ID。成功下載另一台裝置的新修訂，逐筆比對訓練紀錄、讀取雲端歷史，額外上傳 0 次。不同 ID 仍會觸發既有的切換帳號確認。有未上傳資料時可回原帳號繼續同步。 |
| 休息推播 | Google 回呼、同步、推播共用同一個 Supabase client。以模擬訂閱驗證註冊與登出撤銷使用同一帳號及裝置 ID，切換帳號後推播開關關閉。驗證排程、延長、略過、前景提示音與舊版通知失效。 |
| 手勢與輸入 | 在 Chrome 158 以 390 × 844 觸控視窗重播相同雙指手勢。正式基底從 1 放大到 3.84 倍，整合版維持 1 倍。單指可上下捲動、點選數字格輸入 12、拖曳調整課表順序。修正嚴格網頁樣式政策下的圖表寬度後，10 筆資料的圖寬 720 px，328 px 視窗內單指實際橫移 125 px。 |
| Service Worker 升級 | 於同一個本機 `/training-notebook/` 路徑先安裝正式版，建立 1 筆 60 kg × 8 訓練、已登入的 Email 帳號及模擬推播收據。在舊畫面按「檢查更新」與「套用更新」，從正式快取 `397f4f0a` 升至 `362e495f`。關閉舊分頁與伺服器後，離線從新分頁開啟成功。更新與離線時各核對 85 個預快取項目的 SHA-256，全部符合。整份訓練文件、登入狀態、推播開關及第 17 版收據均與更新前相同。 |

## 正式環境待驗

先用既有帳號記下一筆舊訓練的日期、動作和數值。驗收時選擇相同已驗證 Email 的 Google 帳號，核對 Supabase 使用者 ID、該筆訓練與雲端歷史；出現意外的空帳號或帳號切換提示時，取消並以原 Email 驗證碼核對。Supabase 的身分連結在後台完成，本機測試使用指定的測試帳號 ID。[Supabase 身分連結](https://supabase.com/docs/guides/auth/auth-identity-linking)

| 環境 | 實測與通過條件 |
| --- | --- |
| 桌機瀏覽器 | 套用更新後原登入仍有效。以 Google 真實登入、取消一次再重試，返回設定的雲端同步頁，重新整理後仍登入。核對既有紀錄及雲端歷史，再用原 Email 實收驗證碼登入同一帳號。 |
| iPhone Safari 分頁 | 從分頁發起並完成 Google 授權，回到 App、重開後可續用原帳號。測試雙指捏合、連點、單指上下捲動、歷史圖左右滑動、數字鍵盤輸入及課表拖曳。 |
| iPhone 主畫面 App | 由既有圖示啟動並套用更新，核對舊紀錄、登入與推播開關。從圖示內發起 Google 授權，確認回到同一主畫面 App；如停在 Safari 或回 App 仍未登入，記錄所在視窗並用原 Email 入口。重做手勢與鍵盤測試，啟用螢幕鎖定推播並確認一組，再讓螢幕鎖定，驗證僅收到一次到時提醒與系統通知音，再檢查前景選定鈴聲及登出後的推播開關。 |
