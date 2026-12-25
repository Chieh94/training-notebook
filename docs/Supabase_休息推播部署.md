# 在 Supabase 網頁部署休息推播

由專案擁有者操作。先在 Supabase Dashboard 選擇健身紀錄現有專案，核對 Project ref 為 `qdpiguoxuchtuzbdcohz`。以下步驟只新增休息推播所需的資源。

## 1. 建立訂閱、排程與權限

開啟 **SQL Editor → New query**，貼上整份 [rest-push.sql](../supabase/rest-push.sql)，按 **Run**。成功後在 Table Editor 可看到 `rest_push_subscriptions` 和 `rest_push_schedules`，兩張表都已啟用 RLS。App 使用登入者的權杖登記裝置、設定或取消自己的排程。原訓練資料無須搬移。

## 2. 設定 Edge Secrets 和 Vault

在 **Edge Functions → Secrets** 新增下列四個值。用文字編輯器在自己的電腦打開檔案，只將值貼入指定的密鑰欄位。這組公私鑰要配對使用。

| Edge Secret 名稱 | 貼入的值 |
| --- | --- |
| `VAPID_PUBLIC_KEY` | [前端公鑰](../src/rest-push-key.mjs) 中單引號內的整串文字，省略引號。 |
| `VAPID_PRIVATE_KEY` | 本機 `.local/rest-push-secrets/vapid-private.txt` 的完整值。 |
| `VAPID_SUBJECT` | 可聯絡到專案擁有者的電子郵件，前面加上 `mailto:`。 |
| `REST_PUSH_CRON_SECRET` | 本機 `.local/rest-push-secrets/cron-secret.txt` 的完整值。 |

再開啟專案的 **Vault → Add new secret**，名稱填 `rest_push_cron_secret`，值貼入同一個 `cron-secret.txt` 的內容。Cron 用此密鑰向 Edge Function 表明身分。VAPID 私鑰只需貼入 Edge Secrets。Edge 執行環境另會提供 `SUPABASE_URL` 與 `SUPABASE_SERVICE_ROLE_KEY`。

## 3. 建立 Edge Function

1. 在 **Edge Functions** 選擇使用網頁編輯器建立函式，名稱填 `rest-push`。
2. 用 [index.ts](../supabase/functions/rest-push/index.ts) 完整取代預設入口。在編輯器中新增同層檔案 `dispatch.mjs`，貼上 [dispatch.mjs](../supabase/functions/rest-push/dispatch.mjs) 的完整內容。保留兩個檔名及入口的相對匯入路徑。部署時由 Supabase 解析入口指定版本的 Web Push 套件。
3. 將此函式的 **Verify JWT** 關閉並部署。入口會檢查 `X-Rest-Cron-Secret` 後才處理工作。用 Dashboard 的測試工具送出 POST、JSON body `{"jobs":[]}`、不帶此標頭，預期為 **403**。加上正確標頭測同一空批次，預期為 **200**，各項計數均為零。此測試不會發送通知。

## 4. 啟用唯一的 5 秒 Cron

在專案確認可使用 **Cron（pg_cron）**、**pg_net** 和 **Vault**。回到 SQL Editor，貼上整份 [rest-push-cron.sql](../supabase/rest-push-cron.sql)，以同一管理帳號執行。這會建立名為 `rest-push-due` 的工作，以及每天清理執行紀錄的 `purge-cron-history`。用以下查詢驗證 `rest-push-due` 只有一列、`active` 為真、`schedule` 是 `5 seconds`。

```sql
select jobid, jobname, schedule, active
from cron.job
where jobname = 'rest-push-due';
```

所有帳號共用這個工作。沒有排程到期時，Edge Invocations 應維持原數；同一輪有多筆到期時，資料庫會合併為一次函式呼叫。略過、送出及被取代的舊排程會從排程表移除。裝置訂閱另存最後的版本號，供資料庫拒絕較舊的請求。

如果服務中斷超過一分鐘，恢復時會清掉截止已超過一分鐘的工作，避免為上一段休息補響。若通知超過 10 秒才到，仍請記錄實際延遲並依下列實機規則判斷。

若要暫停整個專案的派送，可在 Cron 頁面停用 `rest-push-due`。若只想停用自己 iPhone 的螢幕鎖定提醒，可到 iPhone「設定 › 通知 › 健身紀錄」關閉通知。

## iPhone 實機驗收

前端另經授權發布並套用更新後，從 iPhone 主畫面開啟 App，登入同步帳號，再確認一組已設定休息秒數的動作。首次出現系統通知詢問時點「允許」。確認螢幕鎖定提醒排程成功後，iPhone 計時器捷徑不會同時啟動。

| 操作 | 實機要確認的結果 |
| --- | --- |
| 保持 App 在前景，等倒數結束 | 到時聽到所選的休息提示音，確認同一組只提醒一次。 |
| 看到「螢幕鎖定提醒已排程」後，按側邊按鈕讓螢幕鎖定，或切到其他 App | 兩種情況各測一次，確認「休息結束」通知及 iOS 系統提示音，並記錄延遲。可先播放音樂，確認音樂能繼續。測試聲音時，開啟「設定 › 通知 › 健身紀錄 › 聲音」、關閉靜音模式並調高提示音量。[Apple 通知設定](https://support.apple.com/zh-tw/108781) |
| 倒數中加 30 秒、略過、確認下一組或結束訓練 | 延長後以新截止時間為準。作廢的倒數不再出現舊提醒。 |
| 在 iPhone 系統設定關閉通知，再回到 App 確認一組 | 倒數到時仍可聽到所選的休息提示音。需要捷徑時可自行勾選並儲存。 |

若螢幕鎖定後收不到通知，或多次延遲超過 10 秒，依討論 47 關閉推播、回報裝置結果並停在此處。
