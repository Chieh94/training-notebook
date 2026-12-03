# 覆核 54｜Google 登入

2026-12-04（台北）。依討論紀錄 53 的 P155 C、§2.7，以 P154 提交 `09aac23` 為基底。雲端設定的未登入畫面只有「用 Google 登入」一顆按鈕，中、英、日三種語言皆已更新。

## 登入與資料處理

- 點按後產生一次性的隨機 verifier，將它暫存在本機，並以 S256 challenge 導向 Supabase 的 Google 授權頁。返回網址取目前 App 路徑，去除 query 與 hash。
- 回程使用授權碼與 verifier 換取 App session。取用 verifier 後立即移除，並從瀏覽紀錄清掉登入參數。成功後回到設定的雲端區，沿用原本的首次同步、衝突和切換帳號流程。
- 使用者取消、授權碼遭拒或瀏覽器找不到 verifier 時，畫面顯示「Google 登入沒有完成，請再試一次。」原本的登入與本機訓練資料均保留。裝置離線點登入時留在 App，使用既有的離線提示。
- 已登入裝置使用原本的 session 和 refresh token。保留 `requestOTP`、`verifyOTP` 供日後回退，資料格式與雲端資料表維持現行版本。

## 離線驗收

| 檢查 | 驗證內容 |
| --- | --- |
| PKCE | 驗算每次授權網址的 S256 challenge，檢查 redirect、換碼請求與一次性取用。成功、失敗、缺 verifier、回程帶錯誤及登出後才收到延遲回應均有測試。 |
| 雲端設定 | 從 Google 按鈕出發，以瀏覽器攔截的假授權頁回程。核對三語按鈕、失敗重試、首次上傳、既有帳號續用與切換帳號時的確認卡片。 |
| 首頁快取 | 在離線且清掉瀏覽器 HTTP 快取後，開啟帶 `?code=` 的首頁，驗證 Service Worker 從快取提供 App、缺少 verifier 的提示與備份資料一致性。 |

完整 `node --test` 通過 283／283，失敗、略過、取消皆為 0。完整 `node tools/browser-check.mjs` 通過 85／85，瀏覽器執行錯誤 0。假授權、換碼與同步由本機測試攔截回應，只連線至回環位址。最終快取內容雜湊以 `ed69f569` 開頭。

## 部署前設定與實機驗收

依 §2.5 第 1–6 步，由使用者在 Google Cloud 設定 OAuth 同意畫面及網頁用戶端，在 Supabase 開啟 Google provider 並設定允許的 App 返回網址。Google 用戶端密鑰只填入 Supabase。後台的 Email 登入先保留供回退。

| 設定位置 | 網址 |
| --- | --- |
| Google 網頁用戶端的授權重新導向 URI | `https://qdpiguoxuchtuzbdcohz.supabase.co/auth/v1/callback` |
| Supabase 允許的正式 App 返回網址 | `https://chieh94.github.io/training-notebook/` |

本輪只做本機測試，正式服務設定與發布另行處理。上線後待於電腦、iPhone Safari 分頁及 iPhone 主畫面 App 各做一次真實登入，並核對原帳號雲端資料。若主畫面 App 停在 Safari 視窗或回來仍未登入，依 §2.7 記下重現步驟後停下討論。
