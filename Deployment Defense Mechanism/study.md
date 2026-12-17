# 學習區與 MCP 配對驗收

2026-12-13（台北）以 6f4b068 為基線。版本由 release.json 管理。Node 22 在基線通過 769 項，改版後通過 775 項，兩者都跳過 6 項。另以 Chromium 141 無頭模式執行五組瀏覽器測試。

## 權限與資料

一般帳號可在聊天室透過 MCP 設定確認配對。首頁維持主倉庫選擇器。配對使用 Local Agent 既有控制連線，必須收到相符的 mainRepository 回應。請同步更新 Local Agent。配對沒有變動 PowerShell 權限或 API Key 使用資格。

討論學習區需要開發者資格。學習倉庫置於獨立的 cluster-study 目錄，根聊天室與學習倉庫共用 ID。節點使用平行子倉庫，階層和關聯另存於 study-map.json。節點數包含根聊天室。單點刪除會刪除該聊天室及文件，子節點升一層。整庫刪除沿用原有確認流程。本機檔案仍由作業系統和使用者控制。

會員備份另需會員資格。先在測試資料庫套用 server/migrations/20261213-study-backup.sql，執行 server/study-backup-regression.sql，再發佈 Worker、Local Agent 與前端。正式環境須另外核對 /health、授權和備份回讀。回退時還原原版應用並保留學習目錄及 cn_study_backup_* 資料。

## 模擬量測

同一執行環境，Playwright、本機 OPFS、無外部服務，約 60 Hz 排程。一般倉庫 360 × 740，學習區 390 × 844。時間涵蓋自動化點擊至輸入框可用，含工具排程成本。每組 30 次，失敗 0 次。一般倉庫用同一筆空聊天室，基線無 MAP 功能。

| 情境 | P50 ms | P95 ms |
| --- | ---: | ---: |
| 一般倉庫基線 | 106.8 | 187.0 |
| 一般倉庫改版後 | 85.7 | 183.5 |
| MAP 開啟節點 | 38.8 | 51.6 |

最後一次縮放測試每組 90 次合成滾輪事件，逐幀送入。FPS 以採樣間隔總數除以總秒數計算。不同執行負載會改變結果。

| 節點數 | 平均 FPS | P95 幀間隔 ms |
| ---: | ---: | ---: |
| 100 | 59.3 | 17.3 |
| 1000 | 49.5 | 28.5 |

執行 node test-support/study-browser-smoke.mjs 可重測學習區。測試涵蓋六種視窗、聊天室往返、一般帳號不可進入學習區、配對取消、錯誤回應、重試與配對直達。帳號和 HTTP 回應為模擬，使用實際控制客戶端。SQL 在本機 PGlite 驗證。尚待 Android、iOS、真實 Local Agent、跨裝置同步、冷暖啟動及受限網路驗收。

## 導覽與切換回歸

2026-12-13 以 ed90220 為基線，在 Chromium 141 無頭模式、390 × 844 視窗、同一 OPFS 兩節點空聊天室測試。從 pointerdown 起算，於 requestAnimationFrame 檢查輸入框已可用或 MAP 已有可見的佈局框。兩個版本各測 30 次往返。數值包含瀏覽器排程，未量測實機螢幕顯示延遲。

| 方向 | 基線 P50 / P95 (ms) | 改版 P50 / P95 (ms) |
| --- | --- | --- |
| MAP → 聊天室 | 12.9 / 13.7 | 12.8 / 13.5 |
| 聊天室 → MAP | 29.8 / 32.3 | 13.3 / 14.7 |

執行 node test-support/study-browser-smoke.mjs 可驗證節點選單初始鎖定、逐層 Logo、工具選單直達首頁、圖標、往返計時與既有角色限制。只保留當前學習倉庫的 MAP。返回列表、切換資料根目錄或失去權限時銷毀。


## Full-screen loading regression

- Initial MAP load, chat entry and first chat creation use the same opaque login-branded top-layer screen. A blocked real storage operation must leave the header, canvas, toolbar and composer invisible and inaccessible; Escape cannot cancel an active load.
- The screen is removed only after storage/render milestones complete, or on error/cancellation; verify no residual modal or hidden app after release.
- Preserve actual stage-driven progress, six-language labels, palette and event timing. No artificial minimum display duration.


## Node mutation progress

- MAP node creation, sibling/copy, attachment creation and deletion use one bottom-left non-modal notice with real storage checkpoints. Initial MAP/chat loading remains full-screen.
- The preview shares the store's coordinate calculation; pending nodes cannot be selected. Deletion leaves the old graph visible until the operation succeeds, and failure restores authoritative state.
- Real storage stalls in browser tests verify progress, no modal, visible header, working grid toggle, disabled pending nodes, and recovery. Graph writes remain serialized; camera and presentation-only tools remain available.

## Unified JSON directory and MAP warm return

- Reuse the published unified table generation when the physical root ID set matches; do not invalidate on every navigation. Keep the visible directory slice across hide/show when no index change occurred. Successful MAP chat-node mutations incrementally patch the combined index; attachment-only changes do not change chat counts.
- For a cold MAP open, verify the root and graph sidecar, optionally preload a bounded complete child row set from the existing JSON index, then reconcile against authoritative child manifests in the background. A missing or oversized index falls back to the verified scan. Cached rows never authorize an operation.
- A parked MAP becomes visible immediately on chat return, without a full-screen overlay. During reconciliation camera/presentation tools remain available; node activation and graph mutations wait until verified. The full-screen screen remains for cold initialization.
- Browser tests hold the real structural lock during warm MAP and unified directory return; verify visible canvas and directory, stale-node protection, layout persistence, and the indexed child count. First-frame and storage reconciliation timings are distinct; 30 chat/MAP round-trips report P50/P95. No new SQL or persistent format.

## Public access and unified type menu

- Current MAP, API Key Agent and ACI preview features are now public to verified non-blocked accounts. Test all membership/developer/blacklist combinations; keep existing grant, path, lease and provider-key verification intact. The historical developer-only assertions above describe earlier releases.
- MAP backup remains member-only: apply `server/migrations/20261213-public-map.sql` after the study backup migration. Verify idempotence, non-developer member access, non-member denial and blacklist precedence. No role records or backup data are changed.
- Use Chat/Map as invariant type names across locales. The creation selector is a themed anchored menu (not OS select), with name field alignment, outside-click dismissal, keyboard navigation and localized accessible names. Existing cover choices and JSON directory preload are unchanged. Menu interactions use shared event chains and frame timing; no network request on selection. Existing Agent HTTP/throughput telemetry remains in place.

## Workspace MAP dock and desktop node menu

- Use the existing mobile-style repository/chat dock for MAP; move the same live canvas on workspace mount/unmount, never create a second graph or session. Keep editor tabs, dirty buffers, Explorer and local workspace binding across repository navigation; account/base-root changes still invalidate the binding. Chat-specific PS/path requests must not reuse a binding from a different physical root.
- Cold MAP loads use a dock-local progress surface, leaving the editor accessible; standalone MAP uses the established full-screen loader. Retain the JSON directory index, parked canvas and background verification. A collapsed or zero-size dock defers canvas geometry until visible.
- Desktop right-click and keyboard menu anchor to the node using client-space rectangles. Prefer right/left, then below/above; clamp to actual canvas, allow scrolling. Long-press layout and activation delay remain unchanged. Preserve camera center on resizing. Record node menu placement and MAP ready with elapsed milliseconds; existing frame and HTTP/transfer instrumentation remain active.
- Verify desktop and narrow mobile-style dock, root and child navigation, hide/show and reparent, editor buffer retention, and anchored menu bounds. No SQL or storage format changes.

## Workspace MAP visual and loader correction

- MAP root, chat nodes and attachments use the same themed node border/background in standalone and programming workspace; generic IDE button styles must not reset them.
- Before first display in the dock, remove directory/chat layout competition and fit the graph to its measured board exactly once. Ignore saved full-screen coordinates on first dock entry, retain shared grid/curve preferences and do not overwrite saved standalone coordinates from dock panning. Warm Chat-to-Map return and hide/show preserve the camera; actual presentation changes fit to the new bounds. Log `learning.map.initial_fit` with board dimensions and durationMs.
- In programming workspace, cold MAP/Chat and repository operation progress reuse the shared `cnLoadingScreen` visual content as a nonmodal dock-local overlay; only the right dock navigation/content is inert, Explorer and editor remain usable. Outside workspace keep the full-screen native modal. Warm MAP return stays nonblocking and node create/delete mini progress remains local.
- Regression: seed offscreen desktop coordinates, enter dock without clicking Fit, require ROOT/chat/attachment within board and themed borders; verify one fit and stable camera after chat return. Hold the structural storage lock and assert the nonmodal overlay covers only the dock, exercise real Explorer toggle while loading, and verify restoration. Standalone full-screen modal tests remain unchanged.

## MAP multi-level toolbar and portable subtree ZIP

- Standalone and dock share one bottom toolbar: Canvas settings (fit, arrange/undo, grid, curved lines), Node actions (select root/chat/attachment, then create/manage/structure/files), Files (import/export). Long-press, right-click and keyboard context key open node actions in the bottom toolbar, not a floating menu. Preserve the activation guard, short-tap Chat/catalog behavior outside selection mode, permissions and global palette. Remove only the global PowerShell audit-log entry from the configuration menu; the underlying shared audit and Chat viewer remain available.
- MAP ZIP is a store-only versioned archive with map.json and opaque data-NNNNNN members. Export includes logical topology, relative positions, links, node metadata/avatar, ordinary Chat entries/files and attachment catalogs/files. Global PS audit logs, account credentials, authorization and physical IDs are not archived. Limits: 1 GiB archive, 128 MiB per binary member, 16 MiB manifest, 1000 nodes, 10000 ZIP entries. No arbitrary ZIP extraction.
- Import validates the whole archive before writes. Its root becomes a new Chat directly beneath the current MAP root, all other parents and links are remapped, fresh local IDs are assigned, and geometry is translated to the right of existing content. The original current MAP and its existing nodes are not replaced. Every error attempts to remove only new repositories/files; a cleanup failure is explicitly surfaced. This portable format is independent of the member cloud backup flow.
- Unit coverage: node-specific tool permissions/locale coverage, native ZIP compatibility, malformed graphs and members, read/write round trip, repeated import, conflict-safe additive restore and failed graph-publication cleanup. Browser smoke includes toolbar navigation, file action toolbar and import as a child of a different MAP. Run CI for browser/device regression before release.
