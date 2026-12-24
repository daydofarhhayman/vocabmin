# VocabMin 重設計執行進度（REDESIGN PROGRESS）

- **開始日期**：2026-12-25
- **完成日期**：2026-12-25
- **依據方案**：`REDESIGN_PLAN_2026-12-24.md`（§6 三項決策照建議預設值）
- **邊界提醒**：禁用 Carbon、不動真實資料（僅訪客模式實測）、不改 `firestore.rules` 與第 5 輪同步殘留、不自行 `git commit` / `git push` 或部署

---

## Phase 0：基準鎖定與版本護欄 — ✅ 已完成

- **完成項目**：
  1. 修改 `src/services/storage.ts`：匯入 `APP_VERSION`（來自 `src/data/changelog.ts`），在 `exportJSON` 備份物件補齊 `schemaVersion: '7.2-react'` 與 `appVersion: APP_VERSION`（保留 `version: '7.2-react'` 確保舊版匯入相容，零改動同步邏輯）。
  2. 修改 `tests/regression.test.ts`：新增斷言 `APP_VERSION === package.json.version`。
- **Gate 0 結果**：`lint=0 unused=0 test=0 build=0`
- **測試數**：43 / 43 通過（原 42 + 新增 1）
- **建置時間**：1.63s（`dist/assets/index-Dy9Cx0kU.css` 197.63 kB；主 JS 基準 349.82 kB）
- **截圖矩陣**：依方案 §5 額度紀律，僅在 Phase 3 末與 Phase 5 執行。

---

## Phase 1：地基三件套（Notion Tokens + i18n 引擎 + Settings 單一來源） — ✅ 已完成

- **完成項目**：
  1. `index.html` 移除外連 Google Fonts；`src/index.css` 全面重構為 Notion 淺/深暖中性 `@theme inline` tokens，所有 `.vm-*` 收進 `@layer components`，清除 radial mesh/光暈/毛玻璃/浮動動畫，加入 `prefers-reduced-motion` 與 `.vm-scrollbar`，並以 `[data-accent="indigo|mocha|emerald"]` 映射至 `firestore.rules` 合法白名單。
  2. 新建 `src/components/ui/`：`Button`、`Switch`、`Badge`、`EmptyState`、`ModalShell`、`DictSourceBadge`（I3 誠實雙語來源標籤）。
  3. 新建 `src/i18n/` 型別安全分域字典（`core`/`list`/`home`/`reader`/`ai`/`prefs`）與 `vocabmin_ui_prefs_v1` 裝置級 `{ lang, darkMode }` 持久化（首次造訪偵測 `navigator.language`、登出不閃回預設）。
  4. 新建 `src/contexts/SettingsContext.tsx`（含 `sanitizeSettingsForCloud` 白名單守門）；重做 `SettingsModal.tsx` 為 Notion 4 分區（一般與外觀 / 學習與語音 / 同步與備份 / 進階金鑰），加入 TTS 語速與聲音選擇＋試聽、`appNickname` 400ms debounce、移除無效 `themeStyle` UI、消除 `window.confirm()`。
  5. 重做 `LoginView.tsx`（加語言切換、移除白底 `hero-study.jpg` 與光暈）、`ConfirmModal.tsx`、`CambridgeModal.tsx`、`AILoadingStatus.tsx`、`main.tsx` 與 `App.tsx` 外殼（移除環境光暈與重複 Toast 定位，接線 `readerSettings`）。
  6. `tests/regression.test.ts` 新增 3 項守門測試（i18n 對稱/插值一致、settings 白名單合規、靜態無效 CSS class 掃描）。
- **Gate 1 結果**：`lint=0 unused=0 test=0 build=0`（首次執行抓到 `cat.merge_desc` 插值不一致並已修復）
- **測試數**：46 / 46 通過

---

## Phase 2：看美劇核心重做（新增單字流程 + 分類系統） — ✅ 已完成

- **完成項目**：
  1. 新建 `src/utils/categoryHelpers.ts`（確定性根名稱 Hash 8 色、MRU 排序、`vocabmin_last_cat_${uid}` / `vocabmin_batch_draft_${uid}` 登出自動清除、`executeSafeCategoryMerge` 先搬字後刪分類、放寬 `parseTvDraftLines`）。
  2. 新建 `src/components/CategoryCombobox.tsx`（搜尋、原地 Enter 新建、上限 50 字元、N/50 配額提示、跨裝置一致柔和色點＋字數；中期實測後升級為 `createPortal(..., document.body)` 並加上 flip-up 定位避免被鄰近卡片遮擋）。
  3. 重做 `Header.tsx`（Notion 風格、全 i18n、48px 手機熱區、常駐「＋新增」按鈕）、`AddWordModal.tsx`（雙分頁：單詞極速收錄＋追劇批次草稿本、保留上次分類、不關窗「儲存並繼續」、選填台詞直存 `ex` 與一鍵複用 `/api/ai/article-lookup`、批次保留 `meanings[]` 行內切換義項、`<DictSourceBadge />`）、`EditWordModal.tsx`、`WordDetailModal.tsx`（頂部 48px `CategoryCombobox` 2 步換分類、I3 誠實來源）、`CategoryManagerModal.tsx`（新增合併分類、移除 `window.confirm`）、`WordListView.tsx`（去雙捲軸、桌面 220px 可收合 `/` 虛擬階層側欄、手機 48px Bottom Sheet [Portal `z-[100]`]、桌面 1 步換分類、`▶ 複習此分類`、Shift+Click 多選與移動 5 秒 Undo、刪除走 `ConfirmModal`）。
  4. `storage.ts` 新帳號 `DEFAULT_SETTINGS.customCategories` 設為 `[]`（保留 `undefined` 舊帳號回退相容）；`App.tsx` 加入 `Cmd/Ctrl+K` 與 `N` 快捷鍵、登出清除 ephemeral、`handleDeleteCategory` 支援 `silent`。
  5. 測試抓出並修復 `parseTvDraftLines` 正則誤截 `24/7` 前導數字之真實 bug。
- **Gate 2 結果**：`lint=0 unused=0 test=0 build=0`
- **測試數**：48 / 48 通過

---

## Phase 3：首頁減法 + StudyHub I2 + 全站外殼統一 + 中期實測 — ✅ 已完成

- **完成項目**：
  1. 重做 `HomeView.tsx`（Notion 單欄 3 區：頁首 inline `unique` 指標＋搜尋/快速收詞列修復 I4 中文 Enter＋MRU 分類膠囊、動態今日行動 Callout 修 U7 空狀態矛盾、最近收錄 6–8 字清單＋可折疊目標與熟練度條；傳入 `articles` prop 修復 `L2437` 漏傳 `uid`；廢除 `isEditMode` 與刪除 `WidgetGalleryDrawer.tsx`；移除全部白底 JPG）。
  2. 新建 `src/utils/studyOptions.ts` 與重做 `StudyHubView.tsx`（結構化選項參考即時投影修 I2 切語不重洗不丟作答、`initialStudyCategory` / `STARRED` / `today_added` 篩選、Lv0–1 為空自動放寬、雙向回寫 `reviewLimit`、結算閉環與移除白底 JPG、48px 選項觸控、右上靜態問 AI 鈕）。
  3. 統一 `MobileNav.tsx`、`MarkdownRenderer.tsx`、`FloatingAIAssistant.tsx`（測驗作答/Modal/批次列 100% 隱藏、克制 48×48 表面 FAB、修 `bg-emerald-50` / `border-rose-200` 深色漏洞）。
  4. 新增 I2 測驗選項語言即時重投影單元測試。
  5. **中期訪客模式瀏覽器實測（`Midpoint QA Browser Tester`）完成並全數修復所抓 7 項問題**：`CategoryCombobox` Portal 層級、手機 Bottom Sheet Portal `z-[100]`、`AddWordModal` 補 `defEn` 輸入欄、WordList Table 檢視防溢位、Toast 上移避開 FAB、`SettingsModal` 手機強調色單欄直排與分頁自動捲動、隱藏手機版重複 `+` 按鈕、修復 `getWordSecondaryDef` 在 `defEn` 為空時重複顯示中文。
- **Gate 3 結果**：`lint=0 unused=0 test=0 build=0`（49 / 49 通過；CSS 197.63 → 139.6 kB，主 JS 349.82 → 200.2 kB）

---

## Phase 4：巨無霸模組最小手術（閱讀器 + AI 工作台）+ 後端 I3/Tier 1 語系 — ✅ 已完成

- **完成項目**：
  1. `ArticleReaderView.tsx`（零重構 60 state 與 8 overlay `useDialogA11y`）：接通 `autoAILookup` 真開關（`L627` 連接既有手動查詢按鈕 UI）、`externalReaderSettings` Pull 同步、`speechRate`/`voiceURI` 連動全域設定、移除重複 Toast 改接全域 Toast、清除剩餘 3 處無效 class（`py-0.2` ×2、`scrollbar-none`）、`uiLang` 傳入 `article-chat` / `analyze-sentence`。
  2. `AIAssistantView.tsx`（不動 AI 指令邏輯）：修復全部 3 處確認深色淺色殘留（`L1731`、`L2035`、`L2353`）、修復 `CEFR ` 空格、`mode === 'tutor'` 傳入 `uiLang`。
  3. `server.ts`（嚴守 Tier 1/2 最小改動，Tier 3 / 弱點考官零觸碰）：修正 `L1058` 舊 API Key 設定路徑提示（`設定 > 進階金鑰`）；`article-lookup` / `word-all-meanings` 補齊 `dictionaryEdition` / `translationProvider` 結構化來源欄位；`tutor` / `article-chat` / `analyze-sentence` 支援 `uiLang`（`analyze-sentence` 快取鍵納入語系）。
  4. `App.tsx` 高頻 toast / `ConfirmModal` 文案接上 `translate()`。
  5. `tests/regression.test.ts` 清空 `PENDING_CLEANUP_FILES`（全站 0 例外通過靜態衛生掃描）並新增 I3 `formatDictSourceText` 單元測試與 `getWordSecondaryDef` 回歸測試。
- **Gate 4 結果**：`lint=0 unused=0 test=0 build=0`
- **測試數**：50 / 50 通過

---

## Phase 5：總驗收矩陣 + 獨立審查 + 最終拋光 + 修復報告 — ✅ 已完成

- **獨立最終審查（`Independent Final Auditor` / `Gemini Neon (High)`）**：判定 **`PASS WITH NOTES`**
  - 確認 `firestore.rules`、`src/utils/syncOrchestrator.ts`、`src/utils/serverHelpers.ts` 均 **0 行變更**；`src/services/storage.ts` 僅 5 行核准改動。
  - 所提 **2 項 Must-fix + 1 項建議拋光皆已修復**：
    1. `StudyHubView.tsx`：移除 `useMemo` 內 `setDidAutoRelax`，改為純衍生值 `{ eligibleWords, didAutoRelax }`。
    2. `server.ts`：補上 `/api/ai/analyze-sentence` 之 `isEnUi` 中英文 Prompt 分支。
    3. `FloatingAIAssistant.tsx`：清除最後 3 處硬編碼中文字串，並套用 `vm-input` / `vm-btn-primary`。
- **最終訪客模式瀏覽器驗收（`Final QA Browser Verifier`）**：主機驗證來源 `http://localhost:3000`（無阻擋來源，**0 console error**）
  - 通過項目：WordList `defEn` 不重複、`CategoryCombobox` Portal、Table 無溢位、Toast 不壓 FAB、`AddWordModal` 英英欄、`CategoryManagerModal` 合併分類、`ArticleReaderView` 深淺色無溢位與 `autoAILookup=手動` + `Escape`、Settings 4 分區重整保留、手機單一 `+` 按鈕、Bottom Sheet 浮於 MobileNav 上、MobileNav 英文單行均分、登出回到 Login 保留深色 + English 並清空訪客資料。
  - 抓出 **5 項細部瑕疵並已於收尾階段全數修復**（見下）：
    1. `src/index.css`：`select.vm-input` 改用 `appearance: none` + 對稱上下 padding + 內嵌 chevron SVG + 深色 `option` 色票，修正 Windows Chrome 文字偏上對齊。
    2. `src/components/AIAssistantView.tsx`：Tab 6「一鍵檢查並補齊資料」按鈕由 `bg-slate-900 dark:bg-white` 改為 `vm-btn-primary`。
    3. `src/i18n/home.ts`：縮短英文搜尋框 placeholder 為 `'Search or add an English word…'`，避免 390px 尾端截字。
    4. `src/components/SettingsModal.tsx`：Sync & Backup 匯出/匯入鈕改為 `flex flex-wrap gap-2` 並移除 `truncate`，避免省略截斷。
    5. `src/i18n/core.ts` & `src/App.tsx`：將歡迎回來與登出成功/異常 Toast 改接 `translate()`。
- **Gate 5 最終收尾（`GATE5_CLOSE`）**：
  - `lint=0 unused=0 test=0 build=0`
  - **測試數**：**51 / 51 通過**（`duration_ms 2244.6087`）
  - **建置產物**：`dist/assets/index-R_pdFeRc.css` **139.95 kB**（gzip 19.56 kB，較基準 197.63 kB **-29.2%**）；`dist/assets/index-DyHFXODA.js` **200.03 kB**（gzip 64.96 kB，較基準 349.82 kB **-42.8%**）；建置時間 **1.68s**。
- **收尾作業**：已關閉本機開發伺服器背景任務，產出 [REDESIGN_FIX_REPORT_2026-12-25.md](file:///c:/Users/user/Desktop/Apps/vocabmin/REDESIGN_FIX_REPORT_2026-12-25.md)，停下等待使用者確認後續部署。
