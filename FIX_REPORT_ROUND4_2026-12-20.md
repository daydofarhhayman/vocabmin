# VocabMin 第四輪修復報告（2026-12-20）

本報告逐項對應 [BUG_REPORT_ROUND4_2026-12-20.md](file:///c:/Users/user/Desktop/Apps/vocabmin/BUG_REPORT_ROUND4_2026-12-20.md)。本輪先派 3 位平行 Gemini Neon (High) 研究審查員（資料同步／AI 與後端／UI 與無障礙）交叉檢視，再逐項實作與撰寫整合層／單元迴歸測試。未修改 `firestore.rules`、未接觸真實使用者資料、未讀取或輸出任何 API Key、未執行 `git push` 或對外發布。

---

## 一、嚴重項目（S-A1）

| ID | 問題 | 狀態 | 修改檔案 | 根因、修法與對應測試 |
| --- | --- | --- | --- | --- |
| S-A1 | 手動 Pull（`handlePullFromCloud`）直接覆寫本機並 `clearAllSyncMeta`，繞過 tombstone / `pendingClear` / dirty | ✅ 已修並測試 | [syncOrchestrator.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/syncOrchestrator.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | 抽出 `executeCloudPullReconciliation`，讓**登入初始同步**與**手動 Pull**共用同一條 reconcile 管線：保留本機 dirty 編輯、執行 tombstone 刪除與 `pendingClear`、合併較高統計並補推、合併文章、清理已移除的 `wordMeta`，絕不呼叫 `clearAllSyncMeta`。對應測試：`Round 4 S-A1 & M-A5: manual pull reconciles tombstones, dirty words, higher stats, and missing cloud settings`。 |

---

## 二、中度項目 — 資料同步（M-A1 – M-A7）

| ID | 問題 | 狀態 | 修改檔案 | 修法與測試狀態 |
| --- | --- | --- | --- | --- |
| M-A1 | 手動 Push `syncToCloud` 無 `expectedLastSyncedAt` 防護 | ✅ 已修並測試 | [types/index.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/types/index.ts)、[storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts)、[syncOrchestrator.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/syncOrchestrator.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | `syncToCloud` 改串接 `cloudSyncQueue`，新增 `{ expectedLastSyncedAt?, forceOverwrite? }` 防護：遠端 `lastSyncedAt > expectedLastSyncedAt` 時回傳 `{ success: false, conflict: true, code: 'sync-conflict' }` 並保留所有本機 dirty 標記。`handleManualSync` 改走 `executeManualPush` 並顯示衝突提示。對應測試：`Round 4 M-A1 & M-A4`。 |
| M-A2 | `pendingClear` 無條件全刪雲端含他裝置清空後新增字，且 `lastClearedAt` 推至 `Date.now()` | ✅ 已修並測試 | [storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts)、[syncOrchestrator.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/syncOrchestrator.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | `reconcileLocalAndCloudData` 在 `pendingClearAt > 0` 時保留 `cw.timestamp > pendingClearAt` 的雲端新字（除非有更新 tombstone）；`clearCloudWords(uid, { clearBeforeTimestamp })` 僅刪除 `timestamp <= cutoff` 文件，並寫入 `lastClearedAt: Math.max(remoteLastClearedAt, cutoff)` 與精確剩餘 `wordCount`。對應測試：`Round 4 M-A2`。 |
| M-A3 | 刪除以 term 全庫掃刪雲端（`deleteCloudWordsByTerm`/`batchDeleteCloudWordsByTerms`） | ✅ 已修（無 mock-Firestore 單獨測試） | [App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | `handleDeleteWordGroup` 與 `handleBatchDeleteWordGroups` 已改呼叫 `storage.deleteCloudWordsByIds(removedIds, user.uid)`，精準刪除本機移除的 doc ID，不再掃刪他裝置同 term 新釋義。（未單獨撰寫 Firestore SDK mock 測試，僅確認呼叫路徑切換與型別／建置通過。） |
| M-A4 | dirty 清除競態（await 期間新編輯被舊寫入完成清掉） | ✅ 已修並測試 | [storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts)、[syncOrchestrator.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/syncOrchestrator.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | `storage` 新增單調遞增 `nextMetaTimestamp()`，全部 `mark*` 回傳時間戳、全部 `clear*` 支援 `upTo` 比對（僅在目前時間戳 `<= threshold` 時清除）；同步更新 `App.tsx` 所有 async cloud 寫入點與分類 handler。對應測試：`Round 4 M-A1 & M-A4`、`Round 4 M-A4: category dirty handlers`、`Round 4 M-A4: monotonic timestamps`。 |
| M-A5 | 雲端 `settings` doc 缺失時 `settingsDirty` 被無條件清除 | ✅ 已修並測試 | [storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts)、[syncOrchestrator.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/syncOrchestrator.ts) | `syncFromCloud` 在 `!settingsSnap.exists()` / `!statsSnap.exists()` 時保留 `undefined`（移除未 await 的背景寫入與偽造預設）；`reconcileLocalAndCloudData` 在 `!cloudSettings` 時設 `settingsNeedPush = true`；orchestrator 僅在寫入成功或雲端 doc 確實存在時才清除 `settingsDirtyAt`/`statsDirtyAt`。對應測試：`Round 4 S-A1 & M-A5`。 |
| M-A6 | `handleImportJSON` 以較高 `level` 覆寫較新 SRS、ID 命中不更新 `term`/`def`/`pos`、O(n²) `unshift`、`updatedCount` 重複計 | ✅ 已修並測試 | [wordBatch.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/wordBatch.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | 抽出純函式 `mergeImportedWords`（Map 索引＋獨立 `newOrder` O(M+N)、僅在 `rawLastReview > existing.lastReview` 時採用 SRS、ID 命中更新 `term`/`def`/`pos` 並回傳 `renamedTerms`、去重 `touchedWords` 與分開計數 `importedCount`/`updatedCount`）與 `mergeDailyStats`；`App.tsx` 改呼叫兩者並在外部套用 meta 更新。對應測試：`Round 4 M-A6 & M-A7`（含 2,000 筆 O(N) 計時驗證，實測 < 10ms）。 |
| M-A7 | Firestore doc ID 僅驗長度，未擋 `/`、`.`、`..`、`__.*__` | ✅ 已修並測試 | [wordBatch.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/wordBatch.ts)、[storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts) | 新增並匯出 `isValidFirestoreDocId`（非空、`<= 200`、無 `/`、非 `.`/`..`、非 `/^__.*__$/`、無控制字元），套用至 `prepareWordsToAdd`、`sanitizeExtensionWordPayload`、`mergeImportedWords` 及 `storage.ts` 全部雲端 doc 寫刪方法。對應測試：`Round 4 M-A6 & M-A7`。 |

### 測試過程中額外攔截的真實 Bug
- **`storage.getSyncMeta` 遺漏 `statsDirtyAt` 與 `lastCloudSyncedAt`**：原本 `getSyncMeta` 反序列化時只保留 `dirtyWords`/`deletedIds`/`pendingClearAt`/`settingsDirtyAt`，導致 `setLastCloudSyncedAt` 與 `markStatsDirty` 寫入後讀回變 `undefined`。已由 `Round 4 M-A1 & M-A4` 整合測試當場抓出並修復（[storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts#L497-L504)）。

---

## 三、中度項目 — AI／後端（M-B1 – M-B3）

| ID | 問題 | 狀態 | 修改檔案 | 修法與測試狀態 |
| --- | --- | --- | --- | --- |
| M-B1 | 弱點考官 `breakAnswerPatterns` 換位後 `explanationZh` 選項字母未更新；`indexMap` 去重對位偏差 | ✅ 已修並測試 | [serverHelpers.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/serverHelpers.ts) | `postProcessQuizCoachQuestions` 改為先 shuffle → `breakAnswerPatterns` → 再以**去重前** `rawOptions` 對**最終** `item.options` 建立 `finalIndexMap`，單次同步重映 `選項 A–D` 後再執行數字正規化，空白解析 fallback 也採用最終 `item.correctIndex`。對應測試：`Round 4 M-B1`（含 3 題 ascending、3 題 dominant index＋空白 fallback、以及去重前重複選項 `indexMap`）。 |
| M-B2 | `word-all-meanings` 未知 `status` 仍預設 `valid` | ✅ 已修並測試（helper 層） | [serverHelpers.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/serverHelpers.ts)、[server.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/server.ts) | 新增並匯出 `resolveWordAllMeaningsStatus(rawStatus, forceAI)`：白名單以外（未知／空值／非字串）在 `forceAI` 回 `reject_502`、非 `forceAI` 回 `fallback`（擲錯轉入 Step 3 辭典備援），不再靜默預設 `'valid'`；同時補強 `forceAI` 下 `validMeanings.length === 0` 回 502。對應測試：`Round 4 M-B2`。 |
| M-B3 | `smart_categorize` 保留 AI 捏造 term | ✅ 已修並測試（helper 層） | [serverHelpers.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/serverHelpers.ts)、[server.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/server.ts) | 新增並匯出 `sanitizeSmartCategorizeGroups(rawGroups, validTerms)`：先檢查 `category` 非空再寫入 `assignedLower`（防止空分類偷吃合法詞），並直接丟棄不在 `validTermMap` 的捏造 term；全幻覺回 `[]` 觸發 502。對應測試：`Round 4 M-B3`。 |

---

## 四、中度項目 — UI／無障礙（M-C1 – M-C2）

| ID | 問題 | 狀態 | 修改檔案 | 修法與測試狀態 |
| --- | --- | --- | --- | --- |
| M-C1 | `CategoryManagerModal` 編輯時停用 `useDialogA11y`，失去 Escape / focus trap 並打斷輸入 | ✅ 已修（無 jsdom 元件互動測試） | [useDialogA11y.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/useDialogA11y.ts)、[CategoryManagerModal.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/CategoryManagerModal.tsx) | `useDialogA11y` 新增 `options?: { onEscape?: () => void }`（存於 ref 不觸發 effect 重跑，並忽略 IME `isComposing`/`keyCode === 229`）。`CategoryManagerModal` 全程保持 `useDialogA11y(isOpen, ...)` 啟用，`onEscape` 編輯中取消編輯並將焦點移回 `dialogRef.current`，非編輯時關閉視窗；關閉時重置 `editingCategory`/`errorMessage`。 |
| M-C2 | `aria-modal="true"` 無背景 `inert` / `aria-hidden` | ✅ 已修並測試（純 diff helper 層） | [useDialogA11y.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/useDialogA11y.ts) | 本專案全部 17 個 dialog 皆 inline 掛載於 `#root` 內（無 `createPortal`），因此實作 ancestor-sibling `syncInertForElement`：向上走訪至 `document.body` 將所有背景兄弟節點（跳過 `SCRIPT`/`STYLE`/`LINK`/`META`/`TEMPLATE`/`NOSCRIPT`）設為 `inert` + `aria-hidden="true"`，並以 diff 快照還原原有屬性；掛載前先捕獲 `prevFocused`，卸載時先 un-inert 再還原焦點（且僅最上層關閉時還原）。對應測試：`Round 4 M-C2 & Small UI`。 |

---

## 五、小問題批次

| 項目 | 狀態 | 修改檔案與說明 |
| --- | --- | --- |
| `import-article` topic-only 模式作者驗證後門 | ✅ 已修（無 HTTP 端點測試） | [server.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/server.ts)：偵測 `isTopicOnly = !isHttpSource && !sourceContent`，移除 `|| !sourceContent` 後門；topic-only 模式強制標示 `author: 'VocabMin AI 原創生成'`、`source: 'AI 虛擬練習文章（非真實出版出處）'`。 |
| `normalizeOptionNumberReferences` 歧義啟發式 | ✅ 已修並測試 | [serverHelpers.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/serverHelpers.ts)：移除歧義 `1..3` 推測改寫，避免把 1-based 的「選項 2 錯誤」誤改成正解字母；修正小數點邊界 `(?!(?:\d|\.\d))`；混合 `0` 與 `4`（且無 index 4）時保持原樣。對應測試：`Round 4 Small 2`。 |
| `/api/ai/enrich-library` 無 AI 備援忽略 abort signal | ✅ 已修（無 HTTP 取消測試） | [server.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/server.ts)：新增 `combineAbortSignal` 與 `throwIfAborted`，串接至 `fetchFreeDictionaryPhonetic`、`fetchBilingualWordDetails`（4 處 `fetch` 與全部 `catch`）與 `/api/ai/enrich-library` `!ai` 分支，取消時立即停止後續請求並回 499。 |
| `stats` 無 dirty 追蹤、手動 Pull 丟本機較高統計 | ✅ 已修並測試 | [storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts)、[syncOrchestrator.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/syncOrchestrator.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx)：`SyncMeta` 新增 `statsDirtyAt`，`recordActivity`/`handleImportJSON` 標記 dirty 並以 `upTo` 清除；手動 Pull 走 `reconcileLocalAndCloudData` 取 `Math.max`。對應測試：`Round 4 S-A1 & M-A5`、`Round 4 M-A6 & M-A7`。 |
| 匯入 `unshift` O(n²)、`updatedCount` 重複計 | ✅ 已修並測試 | 併入 M-A6 `mergeImportedWords`。對應測試：`Round 4 M-A6 & M-A7`（2,000 筆實測通過）。 |
| 初始聚焦落在關閉鈕 + 發現既有 `Shift+Tab` 逃逸 bug | ✅ 已修（`resolveTabTrapAction` 已測試） | [useDialogA11y.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/useDialogA11y.ts)：初始焦點改聚焦可聚焦容器 `container`（保留既有 `autoFocus` 優先權），並修復焦點落在 `container` 上按 `Shift+Tab` 時會逃出 dialog 的邊界判斷（補上 `active === container`）。對應測試：`Round 4 M-C2 & Small UI`。 |

---

## 六、`firestore.rules` 確認

**無需修改 `firestore.rules`**（未動）：所有寫入（`expectedLastSyncedAt` 讀取、`clearCloudWords` 選擇性刪除與 `lastClearedAt`/`wordCount` 更新、`mergeImportedWords` 欄位長度 clamp 與 doc ID 驗證、`saveCloudSettings`/`saveCloudStats`）皆符合現有規則。

---

## 七、驗證結果（實際輸出）

### 1. `npm run lint`
```text
Command exited with code 0.

> react-example@1.8.1 lint
> tsc --noEmit
```

### 2. `npx tsc --noEmit --noUnusedLocals`
```text
Command exited with code 0.

No output from the command.
```

### 3. `npm test`
```text
Command exited with code 0.

> react-example@1.8.1 test
> tsx --test tests/regression.test.ts

✔ parseBulkText: JSON preserves phonetic, isStarred, and lastReview: 0 (2.0374ms)
✔ parseBulkText: mixed CSV + plain English list preserves invalidLines (#1) (2.6292ms)
✔ parseBulkText: valid 2-col CSV "apple, fruit" is NOT rejected (A-S1) (0.3048ms)
✔ parseBulkText: 3-word plain English list is routed to invalidLines for AI lookup (0.1567ms)
✔ parseBulkText: multiline quoted CSV keeps record intact (A-S2) (0.2492ms)
✔ reconcileLocalAndCloudData: protects dirty offline edit, newer SRS, offline reset, stats max, and dirty settings (1.2132ms)
✔ toCloudSafeWord: strips forbidden fields and preserves deleteField sentinel for cleared optional fields (0.7191ms)
✔ word meta lifecycle: rename and delete clean up sidecar storage (#15) (0.6108ms)
✔ cloze.ts: collects multiple matched forms (A-S4) and returns intact fullSentence for phrases (A-S6) (1.6301ms)
✔ srs.ts: interval=0 upgrades on Good, Hard shortens interval (A-S9), decay steps down max 1 level (A-S8) (0.6478ms)
✔ sanitizeReadingQuizQuestions: remaps index after filtering empty option, drops invalid, rewrites 選項 0 (1.1093ms)
✔ postProcessQuizCoachQuestions: drops invalid index & <4 options, masks inflections, breaks patterns (1.0378ms)
✔ parseJsonSafe & parseAiJson: handles embedded fence, 1-element array, and empty response (0.5664ms)
✔ sanitizeChineseDef preserves valid idioms (B-小3) and collapses particle stutter (0.3389ms)
✔ isSameMeaning: allows cross-POS, short substring, distinct parentheses, and safe other (0.6095ms)
✔ filterExtractedVocabularyWithMeta: grounds terms in sourceText and drops basic words (0.8389ms)
✔ validateWritingClinicResult: drops ungrounded upgradedVocabulary and flags demonstrative drift (1.1079ms)
✔ Round 3 #1: batch import preserves SRS fields through UI mapper pipeline (0.8971ms)
✔ Round 3 #2: reconcileLocalAndCloudData handles tombstones, remote delete, remote clear-all, and pendingClearAt (0.2822ms)
✔ Round 3 #3: toCloudSafeWord always preserves term and deletes cleared ex/category (0.1772ms)
✔ Round 3 #4: content-based dirty check resists clock skew and clears already-synced dirty IDs (0.4258ms)
✔ Round 3 #7: prepareWordsToAdd regenerates colliding IDs & clamps SRS; sanitizeExtensionWordPayload validates (0.6692ms)
✔ Round 3 #8: clearing phonetic in updateWordMeta clears cached wordAnalyses phonetic (0.5141ms)
✔ Round 3 #12: stripOptionPrefix preserves "A dog runs" and strips punctuated prefixes (0.2626ms)
✔ Round 3 smalls: parseBulkText leading blank, 3-col English CSV, null lastReview, negative easeFactor (0.4109ms)
✔ Round 3 smalls: quiz 1-based rewrite, targetTerm leak drop, grammar norm, and sensory adjective warning (1.3529ms)
✔ Round 4 S-A1 & M-A5: manual pull reconciles tombstones, dirty words, higher stats, and missing cloud settings (2.6397ms)
✔ Round 4 M-A1 & M-A4: manual push aborts on remote conflict and preserves mid-await concurrent edit (0.656ms)
✔ Round 4 M-A2: pendingClear preserves cloud words added after pendingClearAt and sets lastClearedAt=pendingClearAt (0.7308ms)
✔ Round 4 M-A4: category dirty handlers handle partial failures and mid-await word edits (1.9055ms)
✔ Round 4 M-A6 & M-A7: mergeImportedWords, isValidFirestoreDocId, mergeDailyStats, and 2k O(N) perf (9.5714ms)
✔ Round 4 M-A4: monotonic timestamps prevent earlier clear from wiping newer same-ms edit (0.427ms)
✔ Round 4 M-B1: explanationZh stays synced after breakAnswerPatterns swaps & pre-filter dedupe indexMap (1.4987ms)
✔ Round 4 M-B2: resolveWordAllMeaningsStatus rejects unknown/missing status instead of coercing to valid (0.279ms)
✔ Round 4 M-B3: sanitizeSmartCategorizeGroups drops AI-hallucinated terms and empty groups (0.3354ms)
✔ Round 4 Small 2: normalizeOptionNumberReferences avoids corrupting ambiguous 1-based distractors (0.3253ms)
✔ Round 4 M-C2 & Small UI: syncInertForElement handles stacked/cross-depth dialogs and resolveTabTrapAction wraps from container (1.5939ms)
ℹ tests 37
ℹ suites 0
ℹ pass 37
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1202.7729
```

### 4. `npm run build`
```text
Command exited with code 0.

> react-example@1.8.1 build
> vite build

vite v8.3.1 building client environment for production...
transforming...
✓ 1714 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                              1.94 kB │ gzip:   0.88 kB
dist/assets/index-ClyMEMFx.css             196.18 kB │ gzip:  24.52 kB
dist/assets/rolldown-runtime-CbXtAM7H.js     0.58 kB │ gzip:   0.36 kB
dist/assets/CambridgeModal-Cq7gFJsl.js       3.80 kB │ gzip:   1.50 kB
dist/assets/EditWordModal-CmsK_W08.js       14.12 kB │ gzip:   4.49 kB
dist/assets/WordDetailModal-CoflLnEs.js     23.58 kB │ gzip:   6.36 kB
dist/assets/vendor-icons-BmPWnF-5.js        30.71 kB │ gzip:  10.68 kB
dist/assets/WordListView-DHqInE92.js        35.57 kB │ gzip:   8.34 kB
dist/assets/SettingsModal-4dGz38nW.js       36.38 kB │ gzip:   7.92 kB
dist/assets/StudyHubView-DnOroGu-.js        45.73 kB │ gzip:  11.87 kB
dist/assets/AddWordModal-BdYSjsdG.js        52.58 kB │ gzip:  15.50 kB
dist/assets/AIAssistantView-Cxhg9OfU.js     63.43 kB │ gzip:  14.57 kB
dist/assets/ArticleReaderView-6qqU0eDB.js  125.04 kB │ gzip:  28.33 kB
dist/assets/vendor-react-DhVeMq2n.js       210.99 kB │ gzip:  65.84 kB
dist/assets/index-h4p-SmsA.js              349.70 kB │ gzip: 114.79 kB
dist/assets/vendor-firebase-DPucS-eK.js    534.88 kB │ gzip: 157.70 kB

✓ built in 1.30s
```

---

## 八、部署提醒（未自行 push 或 publish）

本輪僅完成本地修復與驗證，**未執行 `git push` 或對外發布**。請擁有者確認變更後依既有流程操作：
1. 檢視 `git status`／`git diff`（確認不含敏感檔與預期外變更）後 commit 並 **push 至 GitHub**。
2. 前往 **Google AI Studio** 按下 **Publish** 以取得最新線上網址。
3. `firestore.rules` 本輪無變動，無需重部署規則。
