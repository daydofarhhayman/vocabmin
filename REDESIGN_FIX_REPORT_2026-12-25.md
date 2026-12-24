# VocabMin 重設計與修復總報告（REDESIGN FIX REPORT）

- **報告日期**：2026-12-25
- **專案版本**：`1.8.1`（`APP_VERSION` 已與 `package.json` 透過回歸測試鎖定一致）
- **依據文件**：
  - [UI_REDESIGN_BRIEF_2026-12-24.md](file:///c:/Users/user/Desktop/Apps/vocabmin/UI_REDESIGN_BRIEF_2026-12-24.md)
  - [REDESIGN_PLAN_2026-12-24.md](file:///c:/Users/user/Desktop/Apps/vocabmin/REDESIGN_PLAN_2026-12-24.md)
  - [REDESIGN_PROGRESS_2026-12-25.md](file:///c:/Users/user/Desktop/Apps/vocabmin/REDESIGN_PROGRESS_2026-12-25.md)
- **邊界遵守**：
  - 未使用 Carbon 模型（審查使用 `Gemini Neon (High)`）。
  - 全程僅以**訪客模式**於 `http://localhost:3000` 測試，結束時已登出並確認訪客測試資料清除；未觸碰真實使用者資料。
  - **保護檔案 0 行變更**（`git diff` 為空）：`firestore.rules`、`src/utils/syncOrchestrator.ts`、`src/utils/serverHelpers.ts`；`src/services/storage.ts` 僅 5 行核准改動（`APP_VERSION`、`schemaVersion`、`appVersion`、`customCategories: []`）。
  - **未執行** `git commit`、`git push`、publish 或部署；待使用者確認後再進行發布流程。

---

## 1. 簡報問題逐項對照（`UI_REDESIGN_BRIEF_2026-12-24.md` §1 / §3）

### 1.1 美感 / UI（U1–U7）
| 項目 | 修復內容與位置 | 狀態 |
|---|---|---|
| **U1** 系統性視覺重做（Notion 風） | `src/index.css` 建立暖中性淺/深色 `@theme inline` tokens，所有 `.vm-*` 收斂進 `@layer components`（修正 Tailwind v4 cascade 覆寫）；新建 `src/components/ui/`（`Button`、`Switch`、`Badge`、`EmptyState`、`ModalShell`、`DictSourceBadge`）；清除 radial mesh、光暈、毛玻璃與浮動動畫；`index.html` 移除外部 Google Fonts 改採系統字堆疊。 | ✅ 完成 |
| **U2** 首頁資訊過載 | 重寫 `src/components/HomeView.tsx` 為 Notion 單欄 3 區（頁首 inline 指標＋搜尋/快速收詞列＋MRU 分類膠囊、動態今日行動 Callout、最近收錄 6–8 字清單＋可折疊目標與熟練度條）；廢除 `isEditMode` 並刪除 `src/components/WidgetGalleryDrawer.tsx`。 | ✅ 完成 |
| **U3** 元件樣式不一致 | 全站共用 Notion tokens 與 `.vm-btn-*` / `.vm-input` / `.vm-chip`；重做 `Header`、`LoginView`、`ConfirmModal`、`CambridgeModal`、`CategoryManagerModal`、`AddWordModal`、`EditWordModal`、`WordDetailModal`、`WordListView`、`StudyHubView`、`SettingsModal`、`MobileNav`、`MarkdownRenderer`。`ArticleReaderView` 與 `AIAssistantView` 採最小手術（見 §6 誠實揭露）。 | ✅ 完成（兩巨檔採最小手術） |
| **U4** 深色模式完整度與無效 class | 修正 `SettingsModal`、`ConfirmModal`、`FloatingAIAssistant`、`AIAssistantView`（含 Tab 6 深色純白按鈕 `bg-slate-900 dark:bg-white` 改為 `vm-btn-primary`）；清除 `py-0.2`、`scrollbar-none` 等無效 class；`tests/regression.test.ts` 靜態衛生掃描 `PENDING_CLEANUP_FILES` 已清空為 **0 例外**；補上 `prefers-reduced-motion` 與 `select.vm-input option` 深色色票。 | ✅ 完成 |
| **U5** 手機遮擋與 ≥48px 熱區 | `FloatingAIAssistant` 於測驗/複習、Modal、批次列時 **100% 隱藏**，常駐時縮為 48×48 表面按鈕；Toast 移至 FAB 上方不重疊；`MobileNav`、`Header`、Bottom Sheet、選項卡皆強化 ≥48px 觸控目標；隱藏手機版重複 `+` 按鈕。 | ✅ 完成 |
| **U6** Header / 溢出 / 版本一致 | 重做 `Header.tsx` 為不透字 Notion 頂欄；WordList 表格與 Settings 匯出鈕修正截斷與溢位；`APP_VERSION` 統一單一來源並加入單元測試防漂移；`exportJSON` 補齊 `schemaVersion` 與 `appVersion`。 | ✅ 完成 |
| **U7** 空狀態矛盾與統計不一致 | `HomeView` 使用 `unique` 計算且 0 單字時顯示引導新增文案（不再誤報已複習完）；`StudyHubView` Lv0–1 為空自動放寬並以純衍生狀態呈現提示。 | ✅ 完成 |

### 1.2 中英文切換（I1–I5）
| 項目 | 修復內容與位置 | 狀態 |
|---|---|---|
| **I1** 全站 i18n 字典化 | 新建 `src/i18n/` 分域字典（`core.ts`、`list.ts`、`home.ts`、`reader.ts`、`ai.ts`、`prefs.ts`、`index.tsx`）；裝置級 `vocabmin_ui_prefs_v1`（`{ lang, darkMode }`）首次造訪偵測 `navigator.language`，登出後保留不閃回；加入 zh/en key 100% 對稱、非空與插值變數一致性自動測試。 | ✅ 完成（兩巨檔深層文案見 §6） |
| **I2** 速測切語言舊快照 | 新建 `src/utils/studyOptions.ts`，`StudyHubView` 改存結構化選項參考並即時投影（切換 zh/en 不重洗、不丟作答），補單元測試驗證。 | ✅ 完成 |
| **I3** 查詞來源標示誠實化 | 新建 `DictSourceBadge.tsx`（`formatDictSourceText`）；`server.ts` `article-lookup` / `word-all-meanings` 補齊 `dictionaryEdition` / `translationProvider`；中英釋義來源分開標示並補單元測試。 | ✅ 完成 |
| **I4** 首頁中文搜尋無反應 | `HomeView.tsx` 搜尋列偵測中文查詢並顯示匹配結果與「問 AI 怎麼說」引導；縮短英文手機 placeholder（`'Search or add an English word…'`）避免 390px 截斷。 | ✅ 完成 |
| **I5** 術語與排版小錯 | 修正 `AIAssistantView.tsx` `CEFR ` 缺空格；`server.ts` `L1058` API Key 路徑提示更新為 `設定 > 進階金鑰`。 | ✅ 完成 |

### 1.3 個性化設定（S1–S3）
| 項目 | 修復內容與位置 | 狀態 |
|---|---|---|
| **S1** 設定單一來源與假開關清零 | 新建 `src/contexts/SettingsContext.tsx`（含 `sanitizeSettingsForCloud` 白名單守門）；重做 `SettingsModal.tsx` 4 分區（一般與外觀 / 學習與語音 / 同步與備份 / 進階金鑰），移除無效 `themeStyle` UI；TTS 語速/聲音/試聽連動 `src/services/tts.ts`；`appNickname` 400ms debounce；`reviewLimit` 與 StudyHub 雙向同步；`autoAILookup` 接通 `ArticleReaderView.tsx`（`L627` 連動手動查詢按鈕 UI）；`readerSettings` Pull 同步接通。 | ✅ 完成 |
| **S2** 深色模式未套用設定彈窗 | `SettingsModal` 全面改用 Notion surface/ink/border tokens 並受全域 `.dark` 與 `data-accent` 控制。 | ✅ 完成 |
| **S3** 版本號不一致 | `APP_VERSION` 統一自 `src/data/changelog.ts` 讀取，並在 `tests/regression.test.ts` 斷言等於 `package.json.version`。 | ✅ 完成 |

### 1.4 使用者追加重點：看美劇學英文（新增流程 + 分類系統）
- 新建 `src/utils/categoryHelpers.ts`：確定性根名稱 Hash 8 色柔和色點、MRU 排序、`vocabmin_last_cat_${uid}` / `vocabmin_batch_draft_${uid}` 登出自動清除、`executeSafeCategoryMerge`（先搬字後靜默刪分類）、`parseTvDraftLines`（含修正 `24/7` 前導數字誤截 bug）。
- 新建 `src/components/CategoryCombobox.tsx`：搜尋、原地 Enter 新建、50 字元上限、N/50 配額提示；改用 `createPortal(..., document.body)` + flip-up 定位確保浮於所有卡片之上。
- 重做 `AddWordModal.tsx`：雙分頁（單詞極速收錄＋追劇批次草稿本）、保留上次分類、不關窗「儲存並繼續」、選填台詞直存 `ex`、可編輯英英釋義欄（`defEn`）、批次保留 `meanings[]` 行內切換義項、`<DictSourceBadge />`。
- 重做 `CategoryManagerModal.tsx`（合併分類 A→B、移除 `window.confirm`）、`WordDetailModal.tsx`（頂部 48px `CategoryCombobox` 2 步換分類）、`WordListView.tsx`（去雙捲軸、桌面 220px `/` 階層側欄、手機 Portal `z-[100]` Bottom Sheet、桌面 1 步換分類、`▶ 複習此分類`、Shift+Click 多選與移動 5 秒 Undo、刪除走 `ConfirmModal`）。
- 新帳號 `DEFAULT_SETTINGS.customCategories` 預設為 `[]`（保留舊帳號 `undefined` 回退相容）。

---

## 2. 變更檔案與設計系統 / 素材清單

### 2.1 Git 變更摘要（共 28 筆修改/刪除，外加新增模組）
- **新增檔案/目錄**：
  - `src/components/ui/`（`Button.tsx`、`Switch.tsx`、`Badge.tsx`、`EmptyState.tsx`、`ModalShell.tsx`、`DictSourceBadge.tsx`、`index.ts`）
  - `src/components/CategoryCombobox.tsx`
  - `src/contexts/SettingsContext.tsx`
  - `src/i18n/`（`prefs.ts`、`core.ts`、`list.ts`、`home.ts`、`reader.ts`、`ai.ts`、`index.tsx`）
  - `src/utils/accent.ts`、`src/utils/categoryHelpers.ts`、`src/utils/studyOptions.ts`
- **刪除檔案**：`src/components/WidgetGalleryDrawer.tsx`
- **修改檔案**：`index.html`、`server.ts`（+39/-? 行，僅 Tier 1/2 語系與來源欄位，Tier 3 / 弱點考官零觸碰）、`src/index.css`、`src/main.tsx`、`src/App.tsx`、`src/services/storage.ts`（僅 5 行核准改動）、`src/services/tts.ts`、`src/utils/wordLang.ts`、`tests/regression.test.ts`、及 19 個元件（`Header`、`HomeView`、`LoginView`、`MobileNav`、`SettingsModal`、`StudyHubView`、`WordListView`、`WordDetailModal`、`AddWordModal`、`EditWordModal`、`CategoryManagerModal`、`ConfirmModal`、`CambridgeModal`、`AILoadingStatus`、`FloatingAIAssistant`、`MarkdownRenderer`、`ArticleReaderView` [75 行最小手術]、`AIAssistantView` [20 行最小手術]）。

### 2.2 設計系統 Tokens 與強調色白名單映射
- 暖中性 Notion 淺/深色表面與三階文字 token 定義於 `src/index.css` `@theme inline`。
- 3 組克制強調色透過 `[data-accent="indigo|mocha|emerald"]` 映射至 `firestore.rules` 既有白名單：
  - `indigo` → Notion 藍 / Notion Blue
  - `mocha` → 極簡暖墨 / Graphite
  - `emerald` → 鼠尾草綠 / Sage

### 2.3 素材處置清單
| 檔案 | 大小 | 處置狀態 |
|---|---|---|
| `public/vocabmin-icon.png` | 133,271 B | 保留作為品牌 Icon（WebP 壓縮延後，詳見 §6） |
| `public/assets/ui/article-cover.jpg` | 28,822 B | 已自 `src/` 移除引用（實體檔保留未刪，待使用者確認） |
| `public/assets/ui/hero-study.jpg` | 17,647 B | 已自 `src/` 移除引用（實體檔保留未刪，待使用者確認） |
| `public/assets/ui/quiz-complete.jpg` | 13,524 B | 已自 `src/` 移除引用（實體檔保留未刪，待使用者確認） |
| `public/assets/ui/empty-words.jpg` | 12,254 B | 已自 `src/` 移除引用（實體檔保留未刪，待使用者確認） |
| `public/assets/ui/badge-streak.jpg` | 9,254 B | 已自 `src/` 移除引用（實體檔保留未刪，待使用者確認） |

---

## 3. 自動化驗證輸出（`GATE5_CLOSE`）

執行指令：`npm run lint; npx tsc --noEmit --noUnusedLocals; npm test; npm run build`
結果：**`GATE5_CLOSE lint=0 unused=0 test=0 build=0`**

- **`npm run lint` (`tsc --noEmit`)**：通過（0 errors）
- **`npx tsc --noEmit --noUnusedLocals`**：通過（0 unused errors）
- **`npm test` (`tsx --test tests/regression.test.ts`)**：**51 / 51 pass，0 fail**（`duration_ms 2244.6087`）
  - 含新增 9 項護欄測試：Phase 0 版本一致性、Phase 1 i18n 對稱/插值/非空、settings 白名單合規、靜態無效 CSS 掃描（0 例外）、Phase 2 分類色點/MRU/空預設與安全合併、Phase 3 I2 測驗即時重投影、Phase 4 I3 來源誠實標籤、Phase 5 `getWordSecondaryDef` 不重複顯示中文回歸。
- **`npm run build` (`vite build`)**：**built in 1.68s**（1,731 modules transformed）
  - `dist/assets/index-R_pdFeRc.css`：**139.95 kB**（gzip 19.56 kB）← Phase 0 基準 197.63 kB（**-29.2%**）
  - `dist/assets/index-DyHFXODA.js`：**200.03 kB**（gzip 64.96 kB）← Phase 0 基準 349.82 kB（**-42.8%**）

---

## 4. 訪客模式瀏覽器實測摘要（Midpoint + Final QA）

> 驗證來源皆為主機觀測到的本機 `http://localhost:3000`（無阻擋來源）；全程僅用訪客模式，結束已登出並確認測試資料清除。

- **中期實測（`Midpoint QA Browser Tester`）**：截圖證據 `C:/Users/user/.gemini/antigravity/brain/8cc0fc47-7c7e-446d-8b04-bb1547dae6b5/browser_evidence/a16f1f18-507b-4af4-8bce-1e14cafafbfe/final_step_100.png`。抓出 7 項實際 UI 瑕疵（Dropdown 遮擋、手機 Bottom Sheet 層級、缺 `defEn` 輸入欄、Table 溢位、Toast 壓 FAB、手機設定強調色截字與分頁不捲動、手機重複 `+` 按鈕、中文重複顯示），全數在進入 Phase 4 前修復。
- **最終驗收（`Final QA Browser Verifier`）**：截圖證據 `C:/Users/user/.gemini/antigravity/brain/8cc0fc47-7c7e-446d-8b04-bb1547dae6b5/browser_evidence/29cc4e03-349d-435a-9a73-908ebd7fe74b/final_step_98.png`，**0 筆 Console Error**。
  - **PASS**：WordList 卡片無重複中文、`CategoryCombobox` Portal 層級、Table 右欄不溢位、Toast 不壓 FAB、`AddWordModal` 英英欄可新增、`CategoryManagerModal` 內嵌合併分類無 `window.confirm`、`ArticleReaderView` 深/淺色無溢位且 `autoAILookup=手動` 顯示手動按鈕與 `Escape` 關閉、Settings 4 分區設定重整保留、手機單一 `+` 鈕、Bottom Sheet 浮於 MobileNav 上、MobileNav 英文單行均分、登出回到登入頁維持 **深色 + English** 並清除訪客測試資料（如 `resilient`）。
  - **抓出並已修復之 5 項細部瑕疵**（已通過 `GATE5_CLOSE` 靜態/單元測試/建置；依額度紀律未再重開第 3 輪瀏覽器截圖）：
    1. `src/index.css`：`select.vm-input` 改用 `appearance: none` + 對稱上下 padding + 內嵌 chevron SVG + 深色 `option` 色票（修正 Windows Chrome 文字偏上對齊）。
    2. `src/components/AIAssistantView.tsx`：Tab 6「一鍵檢查並補齊資料」按鈕改為 `vm-btn-primary`（消除深色模式純白按鈕）。
    3. `src/i18n/home.ts`：英文搜尋 placeholder 縮短為 `'Search or add an English word…'`（修正 390px 尾端截字）。
    4. `src/components/SettingsModal.tsx`：Sync & Backup 按鈕列改 `flex flex-wrap gap-2` 並移除 `truncate`（修正省略截斷）。
    5. `src/i18n/core.ts` & `src/App.tsx`：歡迎回來與登出成功/異常 Toast 改接 `translate()`。

---

## 5. 獨立最終審查結果（Independent Final Auditor）

- **審查模型**：`Gemini Neon (High)`
- **總體判定**：**`PASS WITH NOTES`**
- **核查通過**：保護檔案 0 行變更、`storage.ts` 僅 5 行核准改動、無密鑰外洩、無無效 CSS class、無白底 JPG 殘留引用、無 commit/push/deploy。
- **提出的 2 項 Must-fix + 1 項建議拋光（均已修復並通過 `GATE5_CLOSE`）**：
  1. `StudyHubView.tsx`：移除 `useMemo` 內呼叫 `setDidAutoRelax`，改為純衍生值 `{ eligibleWords, didAutoRelax }`。
  2. `server.ts`：為 `/api/ai/analyze-sentence` 補上 `isEnUi` 英文/繁中 Prompt 分支。
  3. `FloatingAIAssistant.tsx`：本地化最後 3 處硬編碼中文字串並套用 `vm-input` / `vm-btn-primary`。

---

## 6. 誠實揭露：刻意延後與不在範圍項目

1. **巨無霸元件深層文案與局部樣式**：`src/components/ArticleReaderView.tsx`（4,914 行）與 `src/components/AIAssistantView.tsx`（2,371 行）依方案 §5 額度與最小手術原則，未做整檔重寫與全量中文抽離；`ArticleReaderView.tsx:4515` 既有的刪除文章 `window.confirm` 亦保留未改。
2. **手動同步 Toast 文案**：`src/App.tsx:1913-1920`（`handleManualSync`）的 4 則同步狀態提示仍為繁中，因嚴守不觸碰同步流程邊界而保留。
3. **素材清理與壓縮**：`public/vocabmin-icon.png`（133 KB）尚未壓縮為 WebP；`public/assets/ui/` 下 5 張白底 JPG 已從 `src/` 移除所有引用，但實體檔未刪除，留待使用者決定是否清理。
4. **第 5 輪同步殘留項目**：依簡報與指示明確排除——`firestore.rules`、`src/utils/syncOrchestrator.ts`、`src/utils/serverHelpers.ts`、`server.ts` Tier 3 / `generate-quiz` 弱點考官後處理均保持 0 行變更。
5. **收尾 5 項細部修正未重跑第 3 輪瀏覽器截圖**：已通過 `tsc`、51/51 測試與 `vite build`；建議使用者在部署前本機目視確認 WordList `<select>` 垂直置中、AIAssistantView Tab 6 深色按鈕與 390px 英文搜尋框。
