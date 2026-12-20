# VocabMin 第三輪修復報告（2026-12-20）

本報告逐項對應 [BUG_REPORT_ROUND3_2026-12-20.md](file:///c:/Users/user/Desktop/Apps/vocabmin/BUG_REPORT_ROUND3_2026-12-20.md)，先由 3 位平行 Gemini Neon (High) 研究審查員完成資料同步、AI／後端、UI／無障礙審查後實作，未修改 `firestore.rules`、未接觸真實使用者資料、未讀取或輸出任何 API Key、未自行部署。

---

## 一、嚴重項目（#1–#3，資料正確性）

| # | 問題 | 狀態 | 修改檔案 | 根因與修法 |
| --- | --- | --- | --- | --- |
| 1 | 批次 JSON/CSV 匯入 SRS 在 UI 層被重置 | ✅ 已修並測試 | [wordBatch.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/wordBatch.ts)、[AddWordModal.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/AddWordModal.tsx)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | `ParsedWordItem` 原本缺少 `level`/`interval`/`easeFactor`/`timestamp`/`lastReview`/`nextReview` 欄位導致 UI 映射丟失並重置為 `level: 0`。新增 `src/utils/wordBatch.ts`（`ParsedWordItem`、`mapBulkWordsToParsedItems`、`mapSelectedBatchToPartialWords`、`prepareWordsToAdd`）全程透傳，並加入端到端迴歸測試。 |
| 2 | 離線刪除／跨裝置刪除／清空全部會復活 | ✅ 已修並測試 | [storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | `SyncMeta` 新增 `deletedIds`（tombstone）與 `pendingClearAt`，新增 `markWordsDeleted`/`clearDeletedWords`/`markPendingClearAll`/`clearPendingClearAll`。`clearCloudWords` 寫入 `lastClearedAt`、`hasSynced: true`、`wordCount: 0`；`syncFromCloud` 回傳 `hasSynced` 與 `lastClearedAt`，僅在 `!hasSynced && lastClearedAt === 0` 時才種回本機字庫（改用 `upsertCloudWords`）。`reconcileLocalAndCloudData` 完整處理 tombstone、遠端刪除、遠端清空與本機待清空，回傳 `wordIdsToDeleteFromCloud`、`needsCloudClear`、`resolvedDeletedIds`。 |
| 3 | 分類操作沒接 dirty；無 term 局部寫入違反 rules | ✅ 已修並測試 | [storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | 重構 `deleteCloudCategory`、`renameCloudCategory`、`batchUpdateCloudWordsCategory`，改為回傳 `Promise<boolean>` 並使用 `toCloudSafeWord` upsert **完整 Word**（必含 `term`）；`App.tsx` 全部 5 個分類 handler（add/rename/delete/updateTerm/batch）補上 dirty 標記，僅在雲端回傳 `true` 時清除 dirty，失敗時顯示真實警告 toast。 |

---

## 二、中度項目（#4–#17）

| # | 問題 | 狀態 | 修改檔案 | 修法摘要 |
| --- | --- | --- | --- | --- |
| 4 | dirty 判斷用全域 `lastSyncedAt` 受時鐘偏移影響 | ✅ 已修並測試 | [storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts) | 匯出 `isSameCloudWord`／`isSameCloudSettings`，dirty 存在時改以內容比對為準：內容不同一律保留本機並推回，內容相同則列入 `alreadySyncedDirtyWordIds` 清除冗餘 dirty。 |
| 5 | `saveCloudSettings`／`saveCloudStats` 吞錯回 `void` | ✅ 已修 | [storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | 改回 `Promise<boolean>`（含 `clearCloudWords`、`deleteCloudWordsByIds`、`deleteCloudWordsByTerm`、`batchDeleteCloudWordsByTerms`、`deleteCloudWordById`），成功才清除 dirty。 |
| 6 | `handleImportJSON` 缺更新/dirty/防呆/真實 toast | ✅ 已修 | [App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | 改為 `async`：防護非字串 `term`/`def`、既有字合併更新 SRS/音標/星號（含 meta）與補齊缺少的 `defEn`/`ex`/`category`、標記 dirty、改用 `upsertCloudWords` + 個別雲端寫入（不再呼叫 `saveCloudWordsOnly`），並依實際 `cloudOk` 顯示真實提示。另修正 3 處 TS narrowing 寫法。 |
| 7 | `handleAddWords` ID 碰撞與非法數值 | ✅ 已修並測試 | [wordBatch.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/wordBatch.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | `prepareWordsToAdd` 偵測已存在或超長 ID 自動重新產生，並透過 `clampSrsFields` clamp `level` (0–3 整數)、`interval` (≥1)、`easeFactor` (1.3–5.0，非正值預設 2.5) 與時間戳上限。 |
| 8 | meta 復活路徑與 `wordAnalyses` phonetic 未清 | ✅ 已修並測試 | [storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | 新增 `clearWordAnalysesPhonetic`，串接 `updateWordMeta`（明確傳入 `phonetic: ''`）、`syncWordMetaFromWords`、`deleteWordMeta`、`clearWordMeta`；`handleUpdateWordGroup` 區分 `'phonetic' in item` 並清理取消星號／清空音標的 meta。 |
| 9 | 登入/拉取/重置 decay 全庫覆寫雲端 | ✅ 已修 | [srs.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/srs.ts)、[storage.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/services/storage.ts)、[App.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/App.tsx) | `applySRSDecay` 改回傳 `{ updated, count, decayedWords }`；登入整合與拉取時僅 upsert `wordsToPush ∪ decayedWords`。`saveCloudWordsOnly` 新增 `{ expectedLastSyncedAt? }` 防護避免以舊快照覆蓋較新遠端資料。 |
| 10 | `parseAiJson` 漏網（`word-all-meanings`、`smart_categorize`） | ✅ 已修 | [server.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/server.ts) | `smart_categorize` 改用 `parseAiJson(..., ['groups'])`，解析失敗或空群組回傳 502。`word-all-meanings` Gemini 路徑改用 `parseAiJson`＋`VALID_WORD_STATUSES` 白名單（`valid`/`inflected`/`typo`/`invalid`），`forceAI` 失敗回 502，`inflected` 空 `meanings` 改用 `SHORT_CACHE_TTL_MS`。 |
| 11 | `enrichWordsWithEnglishDefinitions` 無 abort signal | ✅ 已修 | [server.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/server.ts) | 新增 `signal?: AbortSignal` 參數並於 AbortError 時重新拋出；`/api/ai/enrich-library` 建立 `createRequestAbortController(res)` 一路傳入，中止時回 499／靜默結束。 |
| 12 | `stripOptionPrefix` 誤吃 `"A dog runs"` 首字 | ✅ 已修並測試 | [serverHelpers.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/serverHelpers.ts) | 改為 `/^[A-D](?:\.(?=\s|$)|[)）、:：])\s*/i` 並 export 供測試；強制須有標點才剝除。 |
| 13 | `import-article`／`generate-article` `keyVocabulary` 未 grounding 與捏造作者 | ✅ 已修 | [server.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/server.ts) | 兩端點皆先經過 `filterExtractedVocabularyWithMeta(rawKeyVocab, content)` 再補詞義、`level` 預設改 `'未分級'`；`import-article` prompt 禁止捏造出版商，並於後處理驗證作者是否出現於原文或 URL，否則標為 `未知作者`／`使用者提供文字`。 |
| 14 | `extract-vocabulary` `level` 缺失預設 `'B2'` | ✅ 已修 | [server.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/server.ts) | 改為 `level: v.level || '未分級'`。 |
| 15 | `ArticleReaderView` 8 overlay 無 dialog 語意/Esc，2 抽屜未套 vm 表面 | ✅ 已修 | [ArticleReaderView.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/ArticleReaderView.tsx)、[index.css](file:///c:/Users/user/Desktop/Apps/vocabmin/src/index.css) | 於 `if (currentArticle)` 前宣告 8 個 ref 與 8 個 `useDialogA11y` hook，所有 8 個 overlay 補齊 `ref`/`tabIndex={-1}`/`role="dialog"`/`aria-modal="true"`/`aria-label`/`focus:outline-none` 與背景點擊關閉；巢狀開啟的 #1 Word Inspector 與 #6 Flashcards 提升至 `z-[60]`；新增 `.vm-modal-surface.vm-drawer-right` 套用至 #3 AI 伴讀抽屜與 #4 生詞抽屜。 |
| 16 | `useDialogA11y` 無 focus trap 與初始焦點 | ✅ 已修 | [useDialogA11y.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/useDialogA11y.ts) 與全部 8 個 modal | 加入模組層級 `activeDialogStack`（僅最上層 dialog 響應 Escape）、開啟時 `requestAnimationFrame` 初始聚焦（保留既有 `autoFocus`）、動態 `Tab`/`Shift+Tab` focus trap 與關閉焦點還原；同步將 `dialogRef` + `tabIndex={-1}` 接至 `AddWordModal`、`CambridgeModal`、`CategoryManagerModal`、`ConfirmModal`、`EditWordModal`、`FloatingAIAssistant`、`SettingsModal`、`WidgetGalleryDrawer`、`WordDetailModal`。 |
| 17 | 浮動按鈕僅於 `quiz` 未作答隱藏；scroll 監聽缺 capture | ✅ 已修 | [FloatingAIAssistant.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/FloatingAIAssistant.tsx) | 隱藏條件擴及 `home`／`review`／`quiz` 未作答狀態；scroll 監聽改 `{ passive: true, capture: true }`（搭配 `removeEventListener('scroll', handleScroll, true)`）並於 `isOpen` 時略過監聽。 |

---

## 三、小問題批次

- **`parseBulkText`**：修正第一行空白造成表頭偵測失效；`parseFiniteNumber(null)` 回 `undefined`（`null` 不再誤轉為 `0`，保留明確 `lastReview: 0`）；`easeFactor` 負值預設 `2.5`、正值 clamp `[1.3, 5.0]`；3 欄英文 CSV（如 `"apple, red fruit, eat it"`）不再誤殺；POS 統一 `normalizePos`（預設 `'other'`）。
- **批次混合匯入**（[AddWordModal.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/AddWordModal.tsx)）：追蹤 `duplicateWithCsvCount`、明確說明 30 字上限僅計 AI 待查項目、於開始 AI 分批查詢前即先填入已解析 CSV 項目以防止取消時遺失。
- **`postMessage` payload 驗證**：`sanitizeExtensionWordPayload` 比照 `firestore.rules` 欄位型別／長度限制，單筆不合法直接跳過並回報數量，不導致整批失敗。
- **`toCloudSafeWord` 與地雷函式清理**：所有字串 trim、清空 `ex` 與 `category`/`defEn` 一致使用 `deleteField()`；刪除未使用的 `updateCloudWord` 與 `batchUpdateCloudWords`。
- **測驗解析與弱點考官**：`normalizeOptionNumberReferences` 區分 0-based（含選項 0）與 1-based（含選項 4）改寫為選項 A–D；`postProcessQuizCoachQuestions` 使用 `rng` 進行 `breakAnswerPatterns` 換位、加入 `targetTerm` leak 檢查、正規化 `explanationZh` 台灣文法術語與選項編號。
- **伴讀 `selectedContext` 去重**：若 `currentPrompt` 已含 `selectedContext`，不再重複注入 `systemInstruction`。
- **全方位防劇透（anti-spoiler）**：`server.ts` `buildCleanContextualGrounding` 與前端 `StudyHubView`、`HomeView`、`FloatingAIAssistant` 在未作答時全面遮蔽 `def`/`defEn`（`cloze` 額外遮蔽 `term`/`options` 並改送 `clozeSentence`、`speedQuiz` 遮蔽 `sentence`），並從 `wordsSummarySource` 排除未作答目標字。
- **快取 TTL 一致化**：將 `setCacheWithLimit`/`getCacheWithTtl`/`setCacheWithTtl` 提升至頂端，全部 6 個快取（`freeDictPhoneticCache`、`wordLookupCache`、`mwMeaningsCache`、`cambridgeMeaningsCache`、`wordAllMeaningsCache`、`sentenceAnalysisCache`）統一使用 `LONG_CACHE_TTL_MS`／`SHORT_CACHE_TTL_MS`。
- **寫作診所感官形容詞後檢**：`validateWritingClinicResult` 新增提示性檢查（偵測原句未出現之 `crisp`/`juicy`/`tangy` 等形容詞）。
- **無障礙焦點環與對比度**：補齊全部 **27** 處無補償 `outline-none` 控制項的 `focus:ring-2`（`AddWordModal` 8、`EditWordModal` 7、`WordDetailModal` 4、`WordListView` 4、`HomeView` 2、`CategoryManagerModal` 1、`SettingsModal` 1）；將 `SettingsModal`、`AddWordModal` 及 `ArticleReaderView` 彈窗副標之高影響裸 `text-slate-400` 升為 `text-slate-500 dark:text-slate-400`（保留 3 處深底例外：`ArticleReaderView.tsx:1903`、`MarkdownRenderer.tsx:367`、`WordListView.tsx:1010`）。
- **`package-lock.json` 狀態檢查**：專案根目錄目前**不存在** `package-lock.json`（未被追蹤亦未在 `.gitignore`），`render.yaml` 使用 `npm install --legacy-peer-deps && npm run build`。建議擁有者於本機確認依賴版本穩定後決定是否執行 `npm install --legacy-peer-deps` 產生並提交 lockfile。

---

## 四、額外發現並同步修復的 React Rules-of-Hooks Bug

審查期間由 UI 審查員額外抓出 2 處既有 Rules-of-Hooks 違規並已一併修復：
1. [EditWordModal.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/EditWordModal.tsx)：原本 `if (!isOpen || !word) return null;` 位於 `useDialogA11y` 之前，已將 `dialogRef` 與 `useDialogA11y` 移至 early return 之上。
2. [WordDetailModal.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/WordDetailModal.tsx)：原本 `if (!isOpen || !group) return null;` 位於 `polysemyAbortRef` 與 cleanup `useEffect` 之前，已全數移至 early return 之上，並移除重複的手動 `Escape` handler。

---

## 五、`firestore.rules` 確認

**無需修改 `firestore.rules`**（保持原狀）：
- `isValidMetaData` 已允許 `lastClearedAt`（`isOptTimestampMs`）、`hasSynced`、`wordCount`、`lastSyncedAt`。
- `isValidWord` 要求 create/update 均含 `term`（1–200 字元），本輪分類與 batch helper 已全面改為 upsert 完整 Word（必含 `term`），且 `defEn`/`category`/`ex` 屬選填欄位可安全使用 `deleteField()`。

---

## 六、留待額度重置後項目

依指示不阻斷本次發布：
- 全站 `slate-*` 硬編碼收斂至設計 token（優先順序：`ArticleReaderView` / `AIAssistantView` / `SettingsModal`）。
- `9–10px` 小字批次升級。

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
Duration: 14s
Command exited with code 0.

No output from the command.
```

### 3. `npm test`
```text
Command exited with code 0.

> react-example@1.8.1 test
> tsx --test tests/regression.test.ts

✔ parseBulkText: JSON preserves phonetic, isStarred, and lastReview: 0 (4.7031ms)
✔ parseBulkText: mixed CSV + plain English list preserves invalidLines (#1) (4.3538ms)
✔ parseBulkText: valid 2-col CSV "apple, fruit" is NOT rejected (A-S1) (0.5431ms)
✔ parseBulkText: 3-word plain English list is routed to invalidLines for AI lookup (0.3301ms)
✔ parseBulkText: multiline quoted CSV keeps record intact (A-S2) (0.5131ms)
✔ reconcileLocalAndCloudData: protects dirty offline edit, newer SRS, offline reset, stats max, and dirty settings (2.1158ms)
✔ toCloudSafeWord: strips forbidden fields and preserves deleteField sentinel for cleared optional fields (1.4116ms)
✔ word meta lifecycle: rename and delete clean up sidecar storage (#15) (1.9631ms)
✔ cloze.ts: collects multiple matched forms (A-S4) and returns intact fullSentence for phrases (A-S6) (4.5514ms)
✔ srs.ts: interval=0 upgrades on Good, Hard shortens interval (A-S9), decay steps down max 1 level (A-S8) (1.2066ms)
✔ sanitizeReadingQuizQuestions: remaps index after filtering empty option, drops invalid, rewrites 選項 0 (1.5038ms)
✔ postProcessQuizCoachQuestions: drops invalid index & <4 options, masks inflections, breaks patterns (1.6352ms)
✔ parseJsonSafe & parseAiJson: handles embedded fence, 1-element array, and empty response (1.1184ms)
✔ sanitizeChineseDef preserves valid idioms (B-小3) and collapses particle stutter (0.6906ms)
✔ isSameMeaning: allows cross-POS, short substring, distinct parentheses, and safe other (1.8951ms)
✔ filterExtractedVocabularyWithMeta: grounds terms in sourceText and drops basic words (2.0886ms)
✔ validateWritingClinicResult: drops ungrounded upgradedVocabulary and flags demonstrative drift (3.3826ms)
✔ Round 3 #1: batch import preserves SRS fields through UI mapper pipeline (1.934ms)
✔ Round 3 #2: reconcileLocalAndCloudData handles tombstones, remote delete, remote clear-all, and pendingClearAt (0.4201ms)
✔ Round 3 #3: toCloudSafeWord always preserves term and deletes cleared ex/category (0.4995ms)
✔ Round 3 #4: content-based dirty check resists clock skew and clears already-synced dirty IDs (0.6357ms)
✔ Round 3 #7: prepareWordsToAdd regenerates colliding IDs & clamps SRS; sanitizeExtensionWordPayload validates (0.981ms)
✔ Round 3 #8: clearing phonetic in updateWordMeta clears cached wordAnalyses phonetic (0.4497ms)
✔ Round 3 #12: stripOptionPrefix preserves "A dog runs" and strips punctuated prefixes (0.355ms)
✔ Round 3 smalls: parseBulkText leading blank, 3-col English CSV, null lastReview, negative easeFactor (0.5665ms)
✔ Round 3 smalls: quiz 1-based rewrite, targetTerm leak drop, grammar norm, and sensory adjective warning (2.6194ms)
ℹ tests 26
ℹ suites 0
ℹ pass 26
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2253.5132
```

### 4. `npm run build`
```text
Duration: 13s
Command exited with code 0.

> react-example@1.8.1 build
> vite build

vite v8.3.1 building client environment for production...
transforming...
✓ 1713 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                              1.94 kB │ gzip:   0.88 kB
dist/assets/index-ClyMEMFx.css             196.18 kB │ gzip:  24.52 kB
dist/assets/rolldown-runtime-CbXtAM7H.js     0.58 kB │ gzip:   0.36 kB
dist/assets/CambridgeModal-DIYQoA2B.js       3.80 kB │ gzip:   1.51 kB
dist/assets/EditWordModal-DMK7kYTs.js       14.12 kB │ gzip:   4.49 kB
dist/assets/WordDetailModal-LsUdgXZA.js     23.58 kB │ gzip:   6.36 kB
dist/assets/vendor-icons-BmPWnF-5.js        30.71 kB │ gzip:  10.68 kB
dist/assets/WordListView-CvvmVhZJ.js        35.45 kB │ gzip:   8.28 kB
dist/assets/SettingsModal-D8g8jvZb.js       36.38 kB │ gzip:   7.92 kB
dist/assets/StudyHubView-CySPs_OA.js        45.73 kB │ gzip:  11.87 kB
dist/assets/AddWordModal-Bs5uUXq4.js        52.58 kB │ gzip:  15.50 kB
dist/assets/AIAssistantView-BFempw5r.js     63.43 kB │ gzip:  14.57 kB
dist/assets/ArticleReaderView-D8l336qZ.js  125.04 kB │ gzip:  28.33 kB
dist/assets/vendor-react-DhVeMq2n.js       210.99 kB │ gzip:  65.84 kB
dist/assets/index-CHV1qYln.js              338.91 kB │ gzip: 111.19 kB
dist/assets/vendor-firebase-DPucS-eK.js    534.88 kB │ gzip: 157.70 kB

✓ built in 2.79s
```

### 5. 深色模式 CSS 確認
`dist/assets/index-ClyMEMFx.css`：`where(.dark` 出現 **514** 次，無 `prefers-color-scheme: dark` 外漏。

---

## 八、擁有者部署步驟（未自行發布）

1. 確認是否要於本機執行 `npm install --legacy-peer-deps` 以產生並提交 `package-lock.json`（目前專案無 lockfile）。
2. 檢視 `git status` 與 `git diff`，確認僅含預期變更後 commit 並 push 至遠端分支。
3. Render／部署平台會依 `render.yaml` 自動執行 `npm install --legacy-peer-deps && npm run build` 並啟動服務；`firestore.rules` 未變動，無需重部署 rules。
4. 上線後建議以測試帳號抽測：
   - 批次 JSON 匯入含 `level: 3`、`interval: 45`、`easeFactor: 2.75` 的單字，重新整理後仍維持原 SRS 狀態。
   - 離線刪除單字／清空全部後重新連網，確認不會從雲端復活。
   - 離線新增／重新命名／刪除分類後重新連網，確認同步至雲端且無 rules 拒絕錯誤。
   - 在 `ArticleReaderView` 開啟各彈窗與雙側抽屜按 `Escape` 與 `Tab` 確認焦點循環與關閉順序正常。
   - 在首頁速測／複習／測驗未作答狀態開啟 AI 隨身助教，確認不洩露答案與手機版 FAB 正確隱藏。
