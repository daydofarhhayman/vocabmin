# VocabMin 第四輪修復清單（2026-12-20 第三輪獨立審查）

3 位獨立審查員驗證第三輪宣稱：主修復大方向成立，但仍有 1 嚴重＋多項中度殘留，多集中在手動同步路徑繞過新機制。

## 嚴重
- S-A1 手動 Pull（handlePullFromCloud, App.tsx:1949-1960）直接覆寫本機並 clearAllSyncMeta，繞過 tombstone/pendingClear/dirty，離線刪除/清空會復活且標記被抹除。修法：pull 走 reconcileLocalAndCloudData，或有待同步標記時禁止/警告。

## 中度（資料同步）
- M-A1 手動 Push syncToCloud 無 expectedLastSyncedAt 防護，舊快照全庫覆寫刪其他裝置新字（App.tsx:1924-1935, storage.ts:1124-1142）。
- M-A2 pendingClear 執行 clearCloudWords 無條件全刪，含其他裝置清空後新增字，lastClearedAt 推到 now 連帶誤判（App.tsx:426-433, storage.ts:1306-1330）。
- M-A3 刪除以 term 掃雲端（deleteCloudWordsByTerm/batchDeleteCloudWordsByTerms），誤刪其他裝置同 term 新釋義；改用 deleteCloudWordsByIds(removedIds)。
- M-A4 dirty 清除競態：await 期間新編輯的 dirty 被舊寫入完成一併清除；清除前比對 dirty 時間戳。
- M-A5 settings dirty 在雲端 doc 缺失路徑被無條件清除（storage.ts:967-970, App.tsx:385-387）。
- M-A6 handleImportJSON 以 level 高低採用 SRS 覆寫較新進度；id 命中不更新 term/def/pos（App.tsx:1611-1636）。
- M-A7 id 合法性只驗長度，含 `/` 或 `.`/`..` 的 id 讓 Firestore batch 整批失敗（wordBatch.ts:198-204）。

## 中度（AI）
- M-B1 弱點考官 breakAnswerPatterns 換位後 explanationZh 選項字母未更新，解析指向錯誤選項（serverHelpers.ts:442-457）；indexMap 去重對位亦可能偏。
- M-B2 word-all-meanings 未知 status 仍預設 valid（server.ts:3202-3203），白名單未改語意。
- M-B3 smart_categorize 保留 AI 捏造 term（server.ts:1529），未 grounding。

## 中度（UI）
- M-C1 CategoryManager 編輯時 useDialogA11y 停用，Escape/focus trap 全失且焦點被還原打斷輸入（CategoryManagerModal.tsx:70）。
- M-C2 aria-modal 無 inert 背景，螢幕閱讀器可瀏覽背景。

## 小問題批次
- import-article topic-only 模式作者驗證後門（server.ts:1887）。
- normalizeOptionNumberReferences 歧義啟發式可能改錯，補測試。
- enrich 無 AI 備援路徑無 abort signal（server.ts:1930-1952）。
- stats 無 dirty 追蹤、手動 pull 丟本機較高統計。
- 匯入 unshift O(n²)、updatedCount 重複計。
- 初始聚焦落在關閉鈕，改聚焦容器/標題。

## 測試要求
- 新增整合層測試：手動 pull/push、pendingClear 後新增字、分類 dirty handler、importJSON、弱點考官換位觸發情境（≥3 題）、未知 status。
- 報告宣稱「已測試」須有對應測試，勿灌水。

## 規則
多 agent 討論後實作；不用 Carbon（Neon High）；不動真實資料、不外洩 key、不自行部署、不改 firestore.rules。額度 16:00 重置，重置前保留 15%。跑 lint/test/build，產出 FIX_REPORT_ROUND4_2026-12-20.md 附測試實際輸出。
