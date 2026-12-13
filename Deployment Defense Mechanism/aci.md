# Agent 協作部署與回退

## 上線前

1. 在測試環境確認 Worker 既有 REMOTE_AGENT Durable Object 綁定、cn_agent_grants、cn_drive_bindings、開發者名單及既有 study backup migration 均可用。此變更不新增 Neon 資料表。Task Board 使用既有 SQLite Durable Object 類別的獨立實例，按帳號與有效授權分隔，再按儲存身分與 ROOT 路徑的摘要分區。
2. 執行 node --test、版本檢查、Worker dry-run 及 test-support/study-browser-smoke.mjs。測試授權、交易與模型使用替身，不會送出付費請求。線上驗收仍需測試帳號、有效授權及受控的 API 額度。
3. 備份既有 Chat 與 Map 儲存區。舊的 cluster-study 資料留在原處。備份選單按 Chat 或 Map 分開選擇，各自使用原有同步端點。先用測試資料檢查增量與差異模式，確認聊天、封面、附件及座標可往返。
4. 先部署 Worker，再發佈前端。確認同一帳號已配對正確的倉庫，聊天室開啟 Agent 回應，於任務看板選取既有 MCP 授權並啟用協作。確認 MCP agent_status 回報 online，再以唯一 operation_id 測試 agent_set_level。確認 8 被拒絕，1 至 7 可用。付費測試需另行控制額度。
5. 確認關閉分頁、撤銷授權、切換帳號或 ROOT 後不能接手舊任務。檢查同一筆 agent_trigger 重送只執行一次，租約結果未知時標示 RECOVERY，先核對實際資料再決定如何處理。

## 運行邊界

- 一份 MCP 授權同時連接一個已配對的瀏覽器聊天室。MCP 以查詢方式拉取任務，無法喚醒離線分頁。未連接時仍可直接使用 API Key Agent。
- 觸發的回合只提供目前聊天室的文字查詢與協作工具。禁止遞迴觸發、修改自主等級、呼叫本機命令。委派未指定等級時最高 L7。使用者在本機設定的 L8 不作為委派預設權限。
- 看板限制、輪詢、保留期間與租約見 aci.js。一般終態保留七天，仍受依賴及待查證任務保留。重送在任務保留期內去重。不要將機密或憑證寫入任務。看板資料包含提示及結果，並未加入倉庫檔案同步。
- 附件以小型 base64 載荷建立，分段讀取。提供者或客戶端的大小限制仍生效。過大或結果未知時請查證，不要自動重送寫入。

## 回退

停用協作並撤銷待撤的 MCP 授權，清點未完成工作及 RECOVERY 任務。先回退前端，再回退 Worker。保留 Durable Object 的既有綁定及儲存，不刪除正式資料。舊版仍可透過原本的學習區開啟 Map。若需復原檔案，先對照個別儲存區備份與最新寫入。
