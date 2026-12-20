# VocabMin 第二輪修復報告（2026-12-20）

對應問題清單：`BUG_REPORT_ROUND2_2026-12-20.md`（Muse 交叉審查）  
協作方式：3 位 Gemini Neon (Medium) 子 Agent 平行審查（A 資料與同步／B AI 與伺服器／C UI、效能與死碼）→ 交叉確認 `firestore.rules` 與擴充功能相容性 → 依 P0 → P1 → P2 + 死碼清理實作 → 持久化迴歸測試與驗證。  
目前狀態：**已完成 P0、P1、核心 P2 與死碼清理並通過本機驗證；未修改／部署 `firestore.rules`，未對外發布，亦未觸碰任何真實資料或洩漏 API key。**

---

## 一、逐項修復對照表（對照 `BUG_REPORT_ROUND2_2026-12-20.md`）

### P0 資料遺失與教錯答案

| # | 問題 | 狀態 | 修改檔案與修法 |
|---|---|---|---|
| 1 | 批次辨識混合輸入靜默丟字 | **已修** | `src/services/storage.ts` `parseBulkText` 新增回傳 `invalidLines: string[]` 與 `format`；`src/components/AddWordModal.tsx` 當 CSV `added > 0` 且仍有 `invalidLines` 時，自動將純英文行交由 `/api/ai/word-all-meanings` 查詢並與 CSV 結果合併顯示，無法辨識項目清楚回報。 |
| 2 | JSON 備份還原遺失音標與星號 | **已修** | `src/services/storage.ts` `parseBulkText` JSON 分支、`src/App.tsx` `handleImportJSON`、`src/components/AddWordModal.tsx` `ParsedWordItem` 皆補讀並保留 `phonetic` 與 `isStarred`（寫入 `vocabmin_word_meta_${uid}` 本機側邊，維持 `firestore.rules` `hasOnly` 相容）。 |
| 3 | 離線編輯既有單字登入同步被雲端覆蓋 | **已修** | 為嚴守線上 `firestore.rules` `hasOnly`（**不新增 `updatedAt` 到雲端**），改於 `src/services/storage.ts` 建立本機專屬 `vocabmin_sync_meta_${uid}` 記錄 dirty 時間戳與純函式 `reconcileLocalAndCloudData`：`dirtyWords[id] > lastSyncedAt` 或較新的本機 `lastReview` 會保留本機並回推雲端（含離線重置 `lastReview: 0`）；`stats` 逐日取 `Math.max`；`settings` 若離線改動則保留並回推（永遠保留本機 API key）。`src/App.tsx` 全數接線，手動拉取雲端會清空 dirty 標記。 |
| 4 | 匯入單字 SRS 時間被重置 | **已修** | `src/App.tsx` `handleAddWords` / `handleImportJSON` 與 `src/services/storage.ts` `parseBulkText` JSON 分支皆保留有效的 `timestamp (> 0)`、`lastReview (>= 0，不覆蓋 0)`、`nextReview (> 0)`。 |
| 5 | 閱讀測驗正規化弄錯正解索引 | **已修** | `src/utils/serverHelpers.ts` 新增共用 `sanitizeReadingQuizQuestions`：在過濾前先以整數索引抓出正解文字 → 去除選項前綴、過濾空項與去重 → 必須恰有 4 個不重複選項才保留並重新映射 `correctAnswerIndex` → 後處理 `explanation` 將 0-based `選項 0/1/2/3` 轉為 `A/B/C/D` 並套用台灣文法術語。統一套用至 `server.ts` 三條路徑（`import-article`、`generate-article`、`generate-quiz`），`generate-quiz` 若 0 題合格回 `502`。 |
| 6 | 弱點考官錯標正解＋題幹洩題 | **已修** | `src/utils/serverHelpers.ts` `postProcessQuizCoachQuestions`：過濾前驗證 `correctIndex` 整數界線（異常直接丟題，絕不預設歸 0）；去重後不足 4 選項直接丟題；重用 `src/utils/cloze.ts` `buildClozeRegex` 遮蔽正解與 `targetTerm` 所有詞形變化並驗證無洩題與存在空格；強化 `breakAnswerPatterns` 防遞增／遞減／交替／單一選項過度集中。`server.ts` `quiz_coach` 若 0 題合格回 `502`。 |

### P1 AI 防護一致性與正確性

| # | 問題 | 狀態 | 修改檔案與修法 |
|---|---|---|---|
| 7 | 只有 tutor 有空回覆／解析防護 | **已修** | `src/utils/serverHelpers.ts` 新增 `parseAiJson(response, requiredFields)`；`server.ts` 新增 `createRequestAbortController(res)`，全面替換 `word_xray`、`writing_clinic`、`vocab_workshop`、`quiz_coach`、`import-article`、`article-lookup`、`analyze-sentence`、`article-chat`、`generate-article`、`extract-vocabulary`、`translate-article`、`generate-quiz`、`enrichWordsWithEnglishDefinitions` 的裸 `JSON.parse`，統一空值／解析失敗回 `502`（有備援端點則優雅落入 fallback）並傳遞 abort signal 與 deadline。 |
| 8 | 文章伴讀重複 prompt、無取消、切文章競態 | **已修** | `src/components/ArticleReaderView.tsx`：僅送出歷史訊息（排除歡迎詞、錯誤泡泡與當前 `userPrompt`，上限 10 筆）；新增 `chatAbortRef` 與 `activeArticleIdRef`，切文章或卸載時取消請求並丟棄過期回應；載入狀態換成 `<AILoadingStatus compact onCancel={...} />`；區分逾時／取消／伺服器訊息／連線失敗，不再一律顯示「網路連線異常」。 |
| 9 | 探索更多釋義去重誤殺一詞多義 | **已修** | 新增共用純函式 `src/utils/meaningDedupe.ts`（`WordDetailModal.tsx` 與 `App.tsx` 共用）：跨詞性同字面放行（`n. 記錄` vs `v. 記錄`）；保留括號消歧內容；子字串比對需 `minLen >= 4` 且比例 `>= 0.6`；token 改全涵蓋或 Jaccard `>= 0.6`；`'other'` 詞性僅做嚴格相等比對。`src/utils/pos.ts` 空詞性預設與後端對齊為 `'other'`。 |
| 10 | Tutor / article-chat 空 reply 邊界 | **已修** | `server.ts`：若 `reply` 為空但有推薦單字則補預設導言（皆空回 `502`）；阻擋包含 ```` ``` ```` 或 JSON 結構（`{`/`[`/`"reply":`）的 raw 字串直出；`article-chat` 歷史截斷 `.slice(-10)`、尾端重複防禦、傳入 `signal` 與 `totalDeadlineMs: 32000`。 |
| 11 | 生詞提煉與承諾不一致 | **已修** | `src/utils/serverHelpers.ts` 新增 `filterExtractedVocabularyWithMeta(items, sourceText)`：驗證 `term` 確實出現於原文；strict 排除 `BASIC_EVERYDAY_WORDS` 與 `A1/A2`；若為空僅放寬 `A2`（仍排除基礎字與 `A1`）並回傳 `relaxedFilter` 旗標。離線抽詞改標 `level: '未分級'`。`generate-article` 不再捏造記者／刊物名，統一標明 `VocabMin AI 原創生成`／`AI 虛擬練習文章（非真實出版出處）`。 |
| 12 | 查詞來源誤標與快取污染 | **已修** | `server.ts`：MW 若僅有 `mw` 標記不再包成 `/.../` IPA，改標 `[MW: ...]`；MW 中文翻譯標示 `英英原文，中文為自動翻譯`；新增 `getKeyFingerprint`（SHA-256 前 8 碼，不存明文金鑰）納入 `mwMeaningsCache`、`wordLookupCache`、`wordAllMeaningsCache` 鍵；新增 `setCacheWithTtl` 對 `typo`/`invalid` 採 5 分鐘短 TTL。`AddWordModal.tsx` 未知來源改預設 `'dictionary'`；`WordDetailModal.tsx` 支援獨立 `'dictionary'` 來源標籤。 |
| 13 | 寫作潤飾無後處理驗證 | **已修** | `src/utils/serverHelpers.ts` 新增 `validateWritingClinicResult`：過濾掉未實際出現在改寫句中的 `upgradedVocabulary`，並偵測指示詞單複數漂移（如 `this apple` → `these apples`），觸發時附加 `qualityWarnings` 與品檢提醒；已接入 `server.ts` `writing_clinic`。 |

### P1 資料一致性與資安

| # | 問題 | 狀態 | 修改檔案與修法 |
|---|---|---|---|
| 14 | 雲端 merge 讓已清空欄位復活 | **已修** | `src/services/storage.ts` `toCloudSafeWord` 移除會破壞 `deleteField()` 的 `JSON.parse(JSON.stringify(...))`，新增 `clearEmptyOptional` 選項；全物件寫入（`syncToCloud`、`saveCloudWordsOnly`、`upsertCloudWords`、`reconcileCloudWordGroup`）清空之 `category`/`defEn` 改發送 `deleteField()` sentinel（符合 `firestore.rules` `isOptStr`）。 |
| 15 | 刪除／清空／改名未同步 word meta | **已修** | `src/services/storage.ts` 新增 `deleteWordMeta`、`clearWordMeta`、`renameWordMeta`；`src/App.tsx` 接線至 `handleDeleteWordGroup`、`handleBatchDeleteWordGroups`、`handleDeleteSingleWord`、`handleClearAllWords`、`handleUpdateWordGroup`。 |
| 16 | 擴充功能 `postMessage` 不驗 origin | **已修** | `src/App.tsx` `handleExtensionMessage` 嚴格驗證 `event.source === window` 與 `event.origin === window.location.origin`（拒絕 `'null'`）並限制 payload 型別與批次上限 500 筆；`extension/content.js` 與 `extension-edge/content.js` 的 `postMessage` targetOrigin 由 `'*'` 改為 `window.location.origin`。 |
| 17 | `updateCloudWord` 對不存在文件靜默失敗 | **已修** | `storage.ts` 四個雲端寫入函式改回傳 `Promise<boolean>`；`App.tsx` 的 `handleUpdateWordReview`、`handleBatchUpdateReview`、`handleBatchStandardizeWords` 改傳完整 `Word` 物件給 `upsertCloudWords`（含 `term`，避免缺失文件被規則拒絕），失敗時保留 dirty 標記供下次同步重推。 |
| 18 | 測試檔不存在無法重現 | **已修** | 新增持久化測試 `tests/regression.test.ts`（17 個測試案例涵蓋 P0/P1 核心純函式），`package.json` 新增 `"test": "tsx --test tests/regression.test.ts"`；`storage.ts` 補 `import.meta.env` 防護可在 Node/`tsx` 直接匯入執行。 |

### P2 UI/UX、無障礙與效能

| # | 問題 | 狀態 | 修改範圍與說明 |
|---|---|---|---|
| 19 | 設計 token 採用率 | **部分完成（本輪重點補強）** | `src/index.css` 新增 `.vm-surface-subtle`、`.vm-divider`；本輪異動的 4 個畫面與所有彈窗／抽屜皆已換用 `vm-modal-surface`、`vm-card`、`vm-input`、`vm-chip*`、`vm-btn-*`。*註：全站既有上千處 `slate-*` / `bg-white` 細部置換留待下一輪分批收斂以控制風險。* |
| 20 | 四個畫面未套用設計系統 | **已修** | `ConfirmModal.tsx`、`CategoryManagerModal.tsx`、`WidgetGalleryDrawer.tsx`、`ArticleReaderView.tsx`（搜尋框、空狀態、文章卡與 6 個彈窗容器）皆已套用 `vm-*` 設計系統元件類別。 |
| 21 | 浮動 AI 按鈕手機仍擋內容 | **已修** | `FloatingAIAssistant.tsx`：手機觸控目標升至 48×48px（`w-12 h-12`）；新增被動 `scroll` 監聽，捲動中縮小半透明（`opacity-45 scale-90`，700ms 後恢復）；手機在測驗尚未作答時暫時隱藏（`hidden sm:flex`），作答後恢復顯示。 |
| 22 | 無障礙基礎 | **已修（基礎全到位）** | `index.html` 移除 `maximum-scale=1.0, user-scalable=no`；`src/index.css` 新增全域 `:focus-visible` ring；新增共用 `src/utils/useDialogA11y.ts`（`Escape` 關閉＋焦點還原），全部 9 個彈窗／抽屜補齊 `role="dialog" aria-modal="true"`；`MobileNav.tsx` 補 `aria-current="page"` 並將文字由 `10px` 升至 `11px`；關鍵輔助文字提升至 `text-slate-500 dark:text-slate-400`。*註：其餘舊元件中大量 `text-[9-10px]` 與 `text-slate-400` 可於後續 UI 微調分批升級。* |
| 23 | 未定義動畫類別與無效色階 | **已修** | `src/index.css` 補齊 `.animate-fadeIn`、`.animate-slideLeft`、`.animate-slideUp`、`.animate-spin-slow`（含 keyframes 與 `prefers-reduced-motion`）；修復全部有效檔案中的 `dark:bg-slate-750`（`CategoryManagerModal`、`StudyHubView`、`WordListView`）與 `dark:bg-teal-850`（`StudyHubView`）；`AIArticleCard.tsx`（含 `animate-fade-in`／`bg-slate-750`）確認為死碼後直接刪除。 |
| 24 | 效能瘦身 | **已修** | `public/assets/ui/mascot-logo.png` 由 **119,138 bytes → 33,564 bytes**（128×128 PNG，省 72%）；刪除兩個未引用的 357 KB `favicon.ico`（省 **713 KB**）；全站 `<img>` 補齊 `width`/`height`、`decoding="async"` 及折疊以下 `loading="lazy"`；`index.html` 與 `index.css` 移除冗餘字體 `Inter` 與 `Noto Sans TC` 900 字重，保留 `Plus Jakarta Sans` + `Noto Sans TC:400;500;700` + `display=swap`。目前 `public/assets/ui/` 6 張圖總計僅 **115,065 bytes（≈ 112.4 KB）**。 |

### P2 小問題批次

| 項目 | 狀態 | 修法 |
|---|---|---|
| A-S1 純英文守衛誤殺 `apple, fruit` | **已修** | `storage.ts` 僅在 `cols.length >= 3` 且無表頭／無引號／無 Tab 的純英文行套用清單守衛，合法 2 欄 CSV（如 `apple, fruit`）不再誤殺。 |
| A-S2 CSV 多行引號欄位被拆壞 | **已修** | `storage.ts` 改用引號感知 `splitCsvRecords` 支援跨行引號與 `""` 跳脫。 |
| A-S3 挖空保留首字母文案對齊 | **已修** | `StudyHubView.tsx` 改顯示「提示：保留首字母 X（共 N 字母，填空處需補 M 字母）」。 |
| A-S4 同句兩種詞形收集全部 matchedForm | **已修** | `src/utils/cloze.ts` `acceptableAnswers` 收集句中所有匹配到的變化形。 |
| A-S6 片語完整句顯示失效 | **已修** | `src/utils/cloze.ts` 直接回傳 `fullSentence`，`StudyHubView.tsx` 直接使用。 |
| A-S8 SRS 衰減最多降 1 級 | **已修** | `src/services/srs.ts` 修正逾期 `> 14` 天時僅 `level === 2 → 1`，`> 5` 天時 `level === 3 → 2`，不再從 L3 直掉 L1。 |
| A-S9 Hard 間隔縮短 | **已修** | `src/services/srs.ts` `rating === 1` 改為 `Math.max(1, Math.round(currentInterval * 0.8))`。 |
| A-S10 取消全勾選被迫全存 | **已修** | `AddWordModal.tsx` 移除強制全存 fallback，禁用送出按鈕並提示「請至少勾選一項有效釋義」。 |
| A-S11 批次 >30 字與含數字 token 靜默丟棄 | **已修** | `AddWordModal.tsx` 於狀態列明示被截斷字數與被略過的非英文／含數字 token 範例。 |
| A-S13 編輯同義條目合併無提示 | **已修** | `App.tsx` `handleUpdateWordGroup` 統計並於 toast 提示「已自動合併移除 N 筆重複釋義」。 |
| A-S14 去重遺失分類等欄位 | **已修** | `App.tsx` `handleDeduplicateWords` 保留非空 `category`、`phonetic`、`isStarred`（OR）與最早 `timestamp`。 |
| B-小1 速測上下文快照過期／語言／劇透／A-B-C-D | **已修** | `HomeView.tsx` 隨目標字編輯與語言切換同步重建；UI 與 payload 皆加 `A/B/C/D` 標號；未作答前遮蔽 `def`/`defEn` 並於 `server.ts` `buildCleanContextualGrounding` 加註嚴禁劇透指示。 |
| B-小2 `parseJsonSafe` 內嵌 fence／單元素陣列 | **已修** | `serverHelpers.ts` 支援內嵌 ```` ``` ```` 區塊並依 `[` 與 `{` 較早出現者優先擷取。 |
| B-小3 `sanitizeChineseDef` 疊字誤改 | **已修** | `serverHelpers.ts` 保護「了了分明、草草了了、是是非非、在在皆是」等合法疊字，仍修正「圓形的的水果」。 |
| B-小5 `generateWithModelFallback` 真正取消底層請求 | **已修** | `server.ts` 在 `runWithTimeout` 內建立 `attemptController` 並傳入 SDK `config.abortSignal`。 |
| B-小6 聯想詞 blocklist 擴充字根比對 | **已修** | `AddWordModal.tsx` 採字根子字串清單＋短字精確比對，避免衍生詞漏網同時不誤殺無害字。 |
| B-小7 探索釋義錯誤／取消誤導、切字不 abort、null throw | **已修** | `WordDetailModal.tsx` 切字／關閉即 abort；先過濾 null／非物件再 `.map`；獨立 `polysemyError`/`polysemyCancelled` 狀態與重試按鈕。 |
| B-小9 伴讀 503 訊息讀不到、重試鈕誤觸 | **已修** | `server.ts` 503 回應補上 `error` 與 `reason: 'NO_API_KEY'`；`ArticleReaderView.tsx` 移除 `|| msg.content.includes('重試')`，僅在 `msg.id.startsWith('err-')` 顯示重試鈕。 |

---

## 二、死碼清理清單（全專案含 `extension/`、`extension-edge/` 零引用驗證）

### 1. 已刪除檔案（3 個）
- `src/components/AIArticleCard.tsx`（20,095 bytes，0 處 import）
- `favicon.ico`（根目錄，356,858 bytes，0 處引用且不被 Vite 供應）
- `public/favicon.ico`（356,858 bytes，0 處引用；`index.html` 使用 `/assets/ui/mascot-logo.png`）

### 2. 已移除 `package.json` 未使用相依（3 個）
- `dependencies.motion`（0 處 import）
- `devDependencies.autoprefixer`（Tailwind v4 `@tailwindcss/vite` 原生處理）
- `devDependencies.esbuild`（無直接呼叫，Vite 與 `tsx` 內建）
> 註：依規範未執行 `npm install`；擁有者下次執行 `npm install` 時會同步更新 `package-lock.json`。

### 3. 已移除未使用函式／欄位／型別／Props
- `server.ts`：`parseCambridgeMarkdown`（238 行）與其專用 `cleanCambridgeMd`（12 行）
- `src/App.tsx`：`handleResetHomeConfig`、`handleClearAll`、16 個未使用的 `<FloatingAIAssistant>` props
- `src/components/FloatingAIAssistant.tsx`：移除上述 16 個未使用的 prop 宣告
- `src/services/srs.ts`：`groupWordsByTerm`
- `src/services/tts.ts`：`private voiceLoaded`
- `src/types/index.ts`：`QuizType`、`QuizQuestion`、`QuizResult`、`WordValidationStatus`、`WordAllMeaningsResult`

### 4. 已移除未使用 import／區域變數（`tsc --noEmit --noUnusedLocals` 已達 **0 錯誤**）
- `src/App.tsx`：`React`、`POS`、`DEFAULT_CATEGORIES`
- `src/components/AddWordModal.tsx`：`Clipboard`、`ArrowRight`、`RotateCcw`
- `src/components/ArticleReaderView.tsx`：`DEFAULT_READER_SETTINGS`、`VolumeX`、`Layers`、`Mic`、`Volume1`、`Edit3`、`MessageSquare`（保留 `isAbortError` 供 #8 使用）
- `src/components/CategoryManagerModal.tsx`：`Sparkles`
- `src/components/Header.tsx`：`Cloud`、`CloudCheck`、`UserIcon`
- `src/components/HomeView.tsx`：`useRef`、`GraduationCap`、`ChevronRight`、`Sliders`、`Layers`、`Wand2`、`EtymologyRoot`
- `src/components/SettingsModal.tsx`：`Sparkles`
- `src/components/StudyHubView.tsx`：`Trophy`、`Flame`、`getWordSecondaryDef`、`t`
- `src/components/WordDetailModal.tsx`：`AlertCircle`
- `src/components/WordListView.tsx`：`Clock`、`Sparkles`、`Check`、`POS`、`setPageSize`
- `src/utils/homeConfig.ts`：`Word`

---

## 三、本機驗證與測試實際輸出

### 1. `npm run lint`（`tsc --noEmit`）
```text
Command exited with code 0.

> react-example@1.8.1 lint
> tsc --noEmit
```

### 2. `npx tsc --noEmit --noUnusedLocals`（移除 `cleanCambridgeMd` 後）
```text
Command exited with code 0.

No output from the command.
```

### 3. `npm test`（`tsx --test tests/regression.test.ts`）
```text
Command exited with code 0.

> react-example@1.8.1 test
> tsx --test tests/regression.test.ts

✔ parseBulkText: JSON preserves phonetic, isStarred, and lastReview: 0 (2.9721ms)
✔ parseBulkText: mixed CSV + plain English list preserves invalidLines (#1) (1.1321ms)
✔ parseBulkText: valid 2-col CSV "apple, fruit" is NOT rejected (A-S1) (0.3283ms)
✔ parseBulkText: 3-word plain English list is routed to invalidLines for AI lookup (0.1114ms)
✔ parseBulkText: multiline quoted CSV keeps record intact (A-S2) (0.1353ms)
✔ reconcileLocalAndCloudData: protects dirty offline edit, newer SRS, offline reset, stats max, and dirty settings (0.5295ms)
✔ toCloudSafeWord: strips forbidden fields and preserves deleteField sentinel for cleared optional fields (0.3922ms)
✔ word meta lifecycle: rename and delete clean up sidecar storage (#15) (0.3441ms)
✔ cloze.ts: collects multiple matched forms (A-S4) and returns intact fullSentence for phrases (A-S6) (0.9503ms)
✔ srs.ts: interval=0 upgrades on Good, Hard shortens interval (A-S9), decay steps down max 1 level (A-S8) (0.3545ms)
✔ sanitizeReadingQuizQuestions: remaps index after filtering empty option, drops invalid, rewrites 選項 0 (0.4724ms)
✔ postProcessQuizCoachQuestions: drops invalid index & <4 options, masks inflections, breaks patterns (0.4111ms)
✔ parseJsonSafe & parseAiJson: handles embedded fence, 1-element array, and empty response (0.332ms)
✔ sanitizeChineseDef preserves valid idioms (B-小3) and collapses particle stutter (0.2154ms)
✔ isSameMeaning: allows cross-POS, short substring, distinct parentheses, and safe other (0.5512ms)
✔ filterExtractedVocabularyWithMeta: grounds terms in sourceText and drops basic words (0.6085ms)
✔ validateWritingClinicResult: drops ungrounded upgradedVocabulary and flags demonstrative drift (0.5275ms)
ℹ tests 17
ℹ suites 0
ℹ pass 17
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 802.8873
```

### 4. `npm run build`（`vite build`）
```text
Command exited with code 0.

> react-example@1.8.1 build
> vite build

vite v8.3.1 building client environment for production...
transforming...
✓ 1712 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                              1.94 kB │ gzip:   0.88 kB
dist/assets/index-B9JqwNVL.css             195.19 kB │ gzip:  24.36 kB
dist/assets/rolldown-runtime-CbXtAM7H.js     0.58 kB │ gzip:   0.36 kB
dist/assets/CambridgeModal-DRRmO4tU.js       3.72 kB │ gzip:   1.45 kB
dist/assets/EditWordModal-Bb5f4jvp.js       13.67 kB │ gzip:   4.43 kB
dist/assets/WordDetailModal-DZy6i7wV.js     23.27 kB │ gzip:   6.30 kB
dist/assets/vendor-icons-BmPWnF-5.js        30.71 kB │ gzip:  10.68 kB
dist/assets/WordListView-urvrU6kN.js        35.19 kB │ gzip:   8.23 kB
dist/assets/SettingsModal-CVgO6zcX.js       36.02 kB │ gzip:   7.87 kB
dist/assets/StudyHubView-CkS_Uwu9.js        45.63 kB │ gzip:  11.82 kB
dist/assets/AddWordModal-DVgKwM78.js        51.87 kB │ gzip:  15.40 kB
dist/assets/AIAssistantView-BNDqq0sh.js     63.43 kB │ gzip:  14.58 kB
dist/assets/ArticleReaderView-DsfieFdQ.js  123.24 kB │ gzip:  27.96 kB
dist/assets/vendor-react-DhVeMq2n.js       210.99 kB │ gzip:  65.84 kB
dist/assets/index-DNvGIUkV.js              325.78 kB │ gzip: 107.59 kB
dist/assets/vendor-firebase-DPucS-eK.js    534.88 kB │ gzip: 157.70 kB

✓ built in 834ms
```

### 5. 深色模式 CSS 與靜態資源檢查
- `dist/assets/index-*.css`：`:where(.dark)` 出現 **514** 次，`prefers-color-scheme` 出現 **0** 次。
- `public/assets/ui/` 檔案大小：`mascot-logo.png` **33,564 B**（原 119,138 B）、`article-cover.jpg` 28,822 B、`hero-study.jpg` 17,647 B、`quiz-complete.jpg` 13,524 B、`empty-words.jpg` 12,254 B、`badge-streak.jpg` 9,254 B（合計 **115,065 B ≈ 112.4 KB**）。

---

## 四、限制與後續待擁有者／Muse 操作事項
1. **未對外發布／未更動 `firestore.rules`**：請擁有者檢視 `git status` 與 `git diff` 後自行提交部署。
2. **線上 AI 實測**：本機沙盒無外網，涉及實際 Gemini／Merriam-Webster 回應的項目（如寫作潤飾後檢提醒、伴讀 503／逾時與取消、弱點考官實際出題品質）請於部署後由 Muse 在線上環境複測。
3. **`package-lock.json` 同步**：已從 `package.json` 移除 `motion`、`autoprefixer`、`esbuild`，擁有者下次執行 `npm install` 時會自動同步 lockfile。
4. **後續 P2 細部美化（非阻斷）**：全站剩餘舊元件中的硬編碼 `slate-*` / `bg-white` 與零星 `text-[9-10px]` / `text-slate-400` 對比度微調，可視需要於額度重置後分批收斂。
