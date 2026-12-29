# VocabMin Phase 1–3 實作進度（2026-12-30）

依 [IMPLEMENT_BRIEF_2026-12-30.md](file:///home/hatch/workspace/projects/vocabmin/IMPLEMENT_BRIEF_2026-12-30.md) 與 [DISCUSSION_2026-12-30.md](file:///home/hatch/workspace/projects/vocabmin/DISCUSSION_2026-12-30.md) 核准之 6 項推薦方案 A 順序實作。

## 紅線檢查清單
- [x] 不使用 Carbon 模型
- [x] 不動真實資料（僅單元測試 / 訪客模式邏輯）
- [x] 保護檔 0 行變更：`firestore.rules`、`src/services/storage.ts`、`src/utils/syncOrchestrator.ts`、`src/utils/serverHelpers.ts`
- [x] 不 commit、不 push、不部署

## 階段進度總覽
- [x] Step 0: 環境安裝與基線檢查（`npm install` 完成；241 packages）
- [x] Phase 1: P0 功能缺陷修復（A5、A4、A6、U1/E1/E2/E3、U3/A1）+ Gate 1 **PASS**
- [x] Phase 2: 英文模式全站 i18n 清倉（E5、U2/E4、A2）+ Gate 2 **PASS**
- [x] Phase 3: 全站暖紙手帳一致化、側邊欄整併與每日裝飾（A3、E6、U4、U5）+ Gate 3 **PASS**

---

## Phase 1：P0 功能缺陷修復、範例文章刪除與獨立 Progress 頁

### 實作內容
- **A5 Add Word 禁用態與辨識度**：
  - `src/index.css`：新增 `--vm-disabled-bg`、`--vm-disabled-text`、`--vm-disabled-border`（淺/深色）；將 `.vm-btn-primary:disabled` / `.vm-btn-secondary:disabled` / `.vm-btn-danger:disabled` 改為凹陷淡底＋虛線邊框＋`opacity: 1`＋`cursor: not-allowed`（維持既有回歸防護 guard）。
  - `src/components/AddWordModal.tsx`：單字分頁 Footer 的「儲存並關閉」「儲存並繼續」補上 `disabled={!canSaveSingle}`，並加上單行原因提示 `add.save_disabled_hint`。
- **A4 0 單字空狀態收斂**：
  - `src/components/StudyHubView.tsx`：`words.length === 0` 時提前呈現暖紙虛線 `vm-quote-card` 空狀態（含「新增第一個單字」與「閱讀文章」CTA），隱藏所有模式/範圍/熟練度/題數與開關控制項。
  - `src/components/WordListView.tsx`：`words.length === 0` 時隱藏搜尋列、詞性/熟練度/排序下拉、檢視切換與多選鈕，呈現 `vm-quote-card` 空狀態。
- **U1 + E1 + E2 + E3 範例文章刪除、防復活與還原**：
  - 新增 `src/utils/articleDeletion.ts`：實作本機 per-UID tombstone（`vocabmin_deleted_default_articles_${uid}`）、`filterDeletedDefaultArticles`、`buildRestoredArticles`、`countMissingDefaultArticles` 及修補後的 `mergeArticleRecords`（接收 `lastSyncedAt`、`deletedDefaultIds`、`cloudHasSynced`，避免已刪預設/自訂文章復活）。
  - `src/App.tsx`：在 `syncAdapter` 內記錄最後拉取之 `lastSyncedAt` 與 `hasSynced` 並透傳至 `mergeArticleRecords`（不動保護檔）；統一 `handleDeleteArticle` 為單一雲端刪除路徑（消除 E2 雙重寫入競態，且絕不刪除字庫單字）；新增 `handleRestoreDefaultArticles` 並在 `SettingsModal` 露出「還原範例文章」按鈕。
  - `src/components/ArticleReaderView.tsx`：移除 `art.isCustom` 限制讓所有文章（含 6 篇範例文章）皆可刪除（桌面 hover 顯示、手機常顯且 ≥44px 熱區）；刪光 0 篇文章時區分「空書架」（含還原範例/匯入/AI 生成）與「篩選無結果」。
- **A6 閱讀器返回列表與續讀書籤**：
  - `src/App.tsx`：新增 `navigateToTab`——切離 `'reader'` 或點擊 Read 時重置 `activeReaderArticleId = null`；傳遞 `onClearInitialArticleId`；保留 AI/外部直開特定文章能力。
  - `src/components/ArticleReaderView.tsx`：點擊文章時更新 `lastReadTimestamp`；書架頂端顯示輕量 `WashiTape`（sage）「上次讀到／Continue reading」續讀書籤條。
- **U3 + A1 獨立 Progress 頁**：
  - `src/types/index.ts`：`ViewTab` 新增 `'progress'`。
  - 新增 `src/utils/progressStats.ts`、`src/i18n/progress.ts`、`src/components/ProgressView.tsx`（含 4 摘要卡、14/30 天純 SVG 堆疊趨勢圖、熟練度分佈與未來 7 天到期統計、每日目標 ±5 調整器、弱項優先分類排行可點去複習、0 單字暖紙空狀態）。
  - 移除 `HomeView.tsx` 內嵌 `showHomeProgress` 折疊區與 `App.tsx` 對應狀態；`DesktopSidebar` 的 Progress 直達 `'progress'`；手機版 `HomeView` 右上 streak pill 改為可點按鈕直達 `'progress'`（維持底部 `MobileNav` 5 分頁）。
- 新增回歸測試：`tests/regression.test.ts`（`articleDeletion` tombstone/防復活/安全還原、`progressStats` 0 單字無 `NaN`/趨勢/排行）。

### Gate 1 驗證結果
- `npm run lint && npx tsc --noEmit --noUnusedLocals && npm test && npm run build`：**PASS**（Exit 0，`dist/` 建置成功 1.54s，保護檔 `git diff --stat` 為空）

---

## Phase 2：英文模式全站 i18n 清倉

### 實作內容
- **E5 零星漏翻修復**：
  - `src/App.tsx`：將確認彈窗 fallback `'確定'` 改為 `translate(settingsRef.current.lang, 'common.confirm')`。
  - `src/components/HomeView.tsx`：將愛心按鈕 `aria-label="Next quote"` / `title="Next quote"` 改為 `t('home.next_quote')`（新增至 `src/i18n/home.ts`）。
- **U2 + E4 `AIAssistantView.tsx` 全前端雙語化**：
  - 新增 `src/i18n/aiStudio.ts` 並註冊進 `src/i18n/index.tsx`（完整中英對照涵蓋六大模組）。
  - 全部 7 個 `/api/ai/*` 請求皆補傳 `uiLang: settings?.lang || lang`。
  - `id === 'welcome-v2'` 改於渲染層動態套用 `t('aiStudio.welcome_content')` 與雙語延伸提問（保留舊對話紀錄）。
  - 英文模式於 5 個進階結構化分頁頂端顯示誠實的雙語提示條 `t('ai.bilingual_note')`（Stage 2 後端 prompt 延後）。
- **A2 `ArticleReaderView.tsx`、`defaultArticles.ts` 與 `changelog.ts` 雙語化**：
  - 全面擴充 `src/i18n/reader.ts` 並完成 `ArticleReaderView.tsx` 介面文字全量替換；`tts.getFormattedEnglishVoices(lang)` 與 `article-chat` / `analyze-sentence` 皆傳遞即時 `lang`。
  - `src/utils/defaultArticles.ts` 新增獨立對照表 `DEFAULT_ARTICLE_EN_META`（6 篇範例文章之英文摘要與測驗詳解，不動 `Article` 物件欄位以嚴格符合 `firestore.rules` `hasOnly` 限制）。
  - `src/data/changelog.ts` 為最新 5 版（`1.8.1`–`1.7.6`）補齊 `changesEn`；`SettingsModal.tsx` 於英文模式先顯示雙語新版，較早純中文版收合於「Earlier versions (Traditional Chinese)」摺疊區。
- **靜態 CJK 殘留稽核**：
  - `AIAssistantView.tsx`：161 → **9 行**（僅 2 處 `'未分類'` sentinel、6 處 JSX 註解、1 處中文模式寫作範例）。
  - `ArticleReaderView.tsx`：354 → **7 行**（僅 1 處 regex 逾時關鍵字、3 處快取錯誤字串相容判斷、3 處 JSX 註解）。

### Gate 2 驗證結果
- `npm run lint && npx tsc --noEmit --noUnusedLocals && npm test && npm run build`：**PASS**（Exit 0，54/54 測試通過，保護檔 `git diff --stat` 為空）

---

## Phase 3：側邊欄整併、全站暖紙手帳一致化與 Home 每日裝飾

### 實作內容
- **A3 單字庫重複分類欄整併**：
  - `src/App.tsx`：提升 `selectedListCategory` 與 `isCatManagerOpen` 狀態，集中掛載 lazy `CategoryManagerModal`（安全合併與刪除皆沿用 `executeSafeCategoryMerge`）。
  - `src/components/WordListView.tsx`：移除桌面重複 `w-56` 分類側欄與收合控制（釋放 224px 寬度），保留手機版 Bottom Sheet。
  - `src/components/DesktopSidebar.tsx`：升級為唯一完整桌面分類樹；中間導覽與分類區改為 `flex-1 min-h-0 overflow-y-auto vm-scrollbar`，保護底部 Daily Goal 小卡與使用者資訊列不被擠出畫面；在 `list` 頁自動展開全部／收藏／未分類與 `/` 階層分類樹、0 字分類切換、管理鈕與目前選中高亮；非 `list` 頁維持精簡 6 項與展開切換。
- **E6 清除桌面重複工具鈕**：
  - `src/components/HomeView.tsx`：移除桌面右上角與側邊欄重複的暗色模式與設定鈕，保留可點擊 streak pill（→ Progress）與 `+ Add Word`。
- **U4 全站暖紙手帳一致化（克制原則，閱讀內頁零雜訊）**：
  - `LoginView.tsx`：`vm-journal-card` 登入卡＋頂部 `sage` 和紙膠帶＋手寫副標。
  - `StudyHubView.tsx`：`font-serif` 標題＋Setup / 題目 / 結算卡改 `vm-journal-card`，結算卡附 1 條 `terracotta` 和紙膠帶與手寫鼓勵語。
  - `WordListView.tsx`：`font-serif` 標題＋網格卡片與表格改 `vm-journal-card`，空狀態改 `vm-quote-card`。
  - `AddWordModal.tsx` & `SettingsModal.tsx`：標題統一 `font-serif`。
  - `AIAssistantView.tsx`：Hero 與 Tutor 對話容器改 `vm-journal-card`（與右側 `AITutorPanel` 統一風格），Hero 右上貼 1 條桌面限定 `terracotta` 和紙膠帶。
  - `ArticleReaderView.tsx`（僅書架頁；長文閱讀紙面保持 100% 純淨）：書架標題改 `font-serif`、卡片改 `vm-journal-card`、空狀態改 `vm-quote-card`、續讀書籤條附 `sage` 和紙膠帶。
- **U5 Home 每日裝飾輪替與 SVG Token 修復**：
  - `src/index.css`：新增 `--vm-leaf-stroke`、`--vm-leaf-fill`、`--vm-coffee-fill` 及 2 款新和紙膠帶（`--vm-tape-wheat` / `.vm-washi-wheat`、`--vm-tape-mist` / `.vm-washi-mist`），淺/深色同步。
  - `src/components/ui/JournalDecor.tsx` & `index.ts`：清除 `BotanicalSprig` / `SproutIcon` / `CoffeeDoodle` 硬編色碼改用 CSS 變數；`WashiTape` 支援 4 色；新增 6 款輕量 `aria-hidden` `pointer-events-none` SVG 塗鴉與 `DailyMarginalia` 分派器（共 7 款）。
  - 新增 `src/utils/dailyTheme.ts`：`djb2` 日期 hash（`YYYY-MM-DD`），包含 18 則雙語名言、18 句雙語手寫短註記、7 款塗鴉與 4 色膠帶 × 6 種微傾角；`HomeView.tsx` 監聽 `visibilitychange` 跨午夜自動更新，固定版面結構與 Try chips，愛心鈕仍可手動切換名言。
- 新增回歸測試：`tests/regression.test.ts`（`dailyTheme` 同日決定性、多日輪替多樣性與索引邊界）。

### Gate 3 驗證結果
- `npm run lint && npx tsc --noEmit --noUnusedLocals && npm test && npm run build`：**PASS**（Exit 0，55/55 測試通過）
- 保護檔變更確認（`git diff --stat -- firestore.rules src/services/storage.ts src/utils/syncOrchestrator.ts src/utils/serverHelpers.ts`）：**0 行變更**
- Git 操作確認：**未 commit、未 push、未部署**

---

## 誠實揭露延後與環境限制項
1. **AI 進階模組 Stage 2（延後，依核准方案 6A）**：`server.ts` 內 4 個文章 API 與 AI Studio 進階結構化模組（X 光室／寫作門診／主題工坊／弱點考官／智慧分類）之後端英文輸出 prompt 未改動；前端已完整英文化、補傳 `uiLang` 並在英文模式顯示誠實雙語提示條。
2. **更新日誌（依核准方案 6A）**：僅最新 5 版（`1.8.1`–`1.7.6`）提供英文譯文，較早版本於英文模式預設收合並標註 `Earlier versions (Traditional Chinese)`。
3. **跨裝置離線並發刪除範例文章（依核准方案 1A）**：因嚴格不動保護檔 `firestore.rules` 與 `src/services/storage.ts`，目前採修補 `mergeArticleRecords`（補傳 `lastSyncedAt`、`cloudHasSynced`）＋本機 per-UID tombstone＋空書架／設定頁「還原範例文章」；清快取後本機 tombstone 會重置。
4. **實機視覺截圖**：本輪為 headless CLI 執行環境，未啟動 `/browser` 截取 1440×900 / 390×844 之英／中／深色實機截圖，建議使用者本機 `npm run dev` 或 `/browser` 做最後目視驗收後再行 commit 與部署。



