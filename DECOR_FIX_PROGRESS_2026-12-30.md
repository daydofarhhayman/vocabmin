# VocabMin 全站手帳裝飾補齊進度報告（2026-12-30）

依 [DECOR_FIX_BRIEF_2026-12-30.md](DECOR_FIX_BRIEF_2026-12-30.md) 與 [DECOR_AUDIT_2026-12-30.md](DECOR_AUDIT_2026-12-30.md) 盤點結果，完成全站 7 個畫面之手帳裝飾補齊（首頁 `HomeView.tsx` 與文章閱讀內文模式保持原樣零改動），並於本機 dev 訪客模式完成桌面 `1440×900` 與手機 `390×844` 逐畫面截圖與人工目視驗收。

## 紅線檢查清單
- [x] 不使用 Carbon 模型
- [x] 不動真實資料（僅於本機 dev 匿名訪客模式進行唯讀截圖，0 新增／編輯／刪除）
- [x] 保護檔 0 行變更：`firestore.rules`、`src/services/storage.ts`、`src/utils/syncOrchestrator.ts`、`src/utils/serverHelpers.ts`
- [x] 首頁 `src/components/HomeView.tsx` 0 行變更；文章閱讀內文（`ArticleReaderView.tsx` 本文閱讀視圖）0 雜訊未更動
- [x] 專案 `package.json` / `package-lock.json` 未更動（截圖用 `playwright-core` 裝於對話暫存目錄）
- [x] 未執行 `git commit`、未執行 `git push`、未部署

---

## 變更檔案與設計重點

### 1. 每日主題頁級裝飾輪替 helper
- [src/utils/dailyTheme.ts](src/utils/dailyTheme.ts)：新增 `DailyPageDecor` 型別與 `getDailyPageDecor(dateStr, pageKey)`，依本地日期與頁面鍵值決定性派生 `washiVariant` / `altWashiVariant`（保證雙色不同）、`washiRotateClass` / `altWashiRotateClass`（保證傾角錯開）與 `doodleId`（7 款既有 `JournalDecor` SVG 塗鴉）。
- [tests/regression.test.ts](tests/regression.test.ts)：新增 `getDailyPageDecor` 回歸測試（同日決定性、雙膠帶異色與異傾角、21 天輪替多樣性與跨頁變化）。

### 2. 中英雙語手寫註記 i18n（100% key parity）
- [src/i18n/home.ts](src/i18n/home.ts)：新增 `study.empty_note`、`study.setup_note`
- [src/i18n/reader.ts](src/i18n/reader.ts)：新增 `reader.shelf_note`
- [src/i18n/list.ts](src/i18n/list.ts)：新增 `list.empty_note`、`list.collection_note`、`add.single_note`、`add.batch_note`
- [src/i18n/aiStudio.ts](src/i18n/aiStudio.ts)：新增 `aiStudio.hero_note`
- [src/i18n/core.ts](src/i18n/core.ts)：新增 `settings.sidebar_note`、`settings.note_general`、`settings.note_learning`、`settings.note_sync`、`settings.note_keys`

### 3. 各畫面裝飾補齊（全數沿用既有 `JournalDecor` CSS 變數元件，深色模式同步、`pointer-events-none select-none aria-hidden`）
- [src/components/StudyHubView.tsx](src/components/StudyHubView.tsx)：標題手繪底線＋小枝葉；空狀態卡（雙端可見）頂端和紙膠帶＋每日塗鴉＋手寫註記與彎箭頭＋右下植物枝葉；有字 setup 卡與 summary 結算卡補上每日輪替膠帶與手寫鼓勵。
- [src/components/ArticleReaderView.tsx](src/components/ArticleReaderView.tsx)（**僅書架視圖，閱讀內文零改動**）：標題手繪底線＋小枝葉；搜尋與分類膠囊之間加入手寫註記＋彎箭頭＋每日塗鴉；文章卡片第 1 與第 3 張頂端貼異色小膠帶；續讀書籤條與空書架狀態改用每日輪替膠帶與雙端顯示。
- [src/components/WordListView.tsx](src/components/WordListView.tsx)：桌面標題手繪底線＋小枝葉、手機分類鈕旁小枝葉；空狀態卡頂端和紙膠帶＋每日塗鴉＋手寫註記與彎箭頭＋右下植物枝葉；有單字時補上篩選列上方手寫註記與列表／首卡膠帶。
- [src/components/AIAssistantView.tsx](src/components/AIAssistantView.tsx)：Hero 頂端膠帶改雙端顯示並依 `dailyTheme` 輪替；標題手繪底線＋小枝葉＋副標旁雙語手寫註記；桌面選中模組卡頂端貼小膠帶；歡迎氣泡右上浮嵌每日塗鴉。同時修正初始歡迎狀態自動 `scrollIntoView` 導致頂部膠帶與歡迎語被捲出視窗的問題。
- [src/components/SettingsModal.tsx](src/components/SettingsModal.tsx)：外層彈窗頂部置中和紙膠帶（將 `overflow-hidden` 移至內層避免裁切）；標題手繪底線＋小枝葉；桌面左欄底部小塗鴉＋手寫字；擴充 `SectionHeader` 支援選填手寫註記，覆蓋 4 個分頁且不遮擋表單。
- [src/components/AddWordModal.tsx](src/components/AddWordModal.tsx)：彈窗頂部置中和紙膠帶；標題手繪底線＋小枝葉（手機 390px 分頁切換自動換列避免擠壓關閉鈕）；單詞極速收錄空白態底部加手寫註記＋彎箭頭＋每日塗鴉；草稿本分頁加手寫註記＋塗鴉＋輸入框右上小膠帶。
- [src/components/ProgressView.tsx](src/components/ProgressView.tsx)：標題手繪底線＋小枝葉（空狀態與有字兩分支）；空狀態卡與摘要卡移除膠帶 `hidden sm:block` 改雙端可見，空狀態卡右下角補淡雅植物枝葉。

---

## Gate 實測結果

```bash
npm run lint && npx tsc --noEmit --noUnusedLocals && npm test && npm run build
```

- `npm run lint` (`tsc --noEmit`)：**PASS**
- `npx tsc --noEmit --noUnusedLocals`：**PASS**
- `npm test` (`tsx --test tests/regression.test.ts`)：**PASS（56 / 56 通過，0 失敗）**
- `npm run build` (`vite build`)：**PASS（`dist/` 建置成功，1.94s）**
- 保護檔與首頁變更（`git diff --stat -- firestore.rules src/services/storage.ts src/utils/syncOrchestrator.ts src/utils/serverHelpers.ts src/components/HomeView.tsx`）：**空輸出（0 行變更）**

---

## 截圖驗收總表（本機 dev 訪客模式、`decor-fix/`）

- 截圖環境：本機 `npm run dev`（`http://127.0.0.1:3000`），Playwright Chromium 匿名訪客模式（淺色＋深色抽檢，0 console error）。
- 以下處數以**主內容區／彈窗本身**計算（不含共用左欄常駐 2 處：`你的單字，你的故事`＋嫩芽）。
- 所有 18 個桌面／手機視窗實測 `document.documentElement.scrollWidth === window.innerWidth`（**零水平溢出**）。

| # | 畫面名稱 | 桌面 `1440×900` | 手機 `390×844` | 主區可見裝飾處數（桌面 / 手機） | 裝飾細項 | 390px 溢出 |
| :-: | --- | --- | --- | :-: | --- | :-: |
| 1 | 首頁（未改動） | [01-home-desktop.png](decor-fix/01-home-desktop.png) | [01-home-mobile.png](decor-fix/01-home-mobile.png) | **11 / 10** | 既有首頁裝飾完整保留（膠帶、手繪底線、枝葉、咖啡杯、手寫註記、愛心、彎箭頭） | 無 (`390/390`) |
| 2 | 學習進度 | [02-progress-desktop.png](decor-fix/02-progress-desktop.png) | [02-progress-mobile.png](decor-fix/02-progress-mobile.png) | **5 / 5** | 標題底線＋小枝葉、空狀態卡頂端膠帶、雙葉嫩芽、手寫鼓勵語、右下植物枝葉 | 無 (`390/390`) |
| 3 | 複習 | [03-review-desktop.png](decor-fix/03-review-desktop.png) | [03-review-mobile.png](decor-fix/03-review-mobile.png) | **7 / 7** | 標題底線＋小枝葉、空狀態卡頂端膠帶、每日塗鴉（星光沙漏）、手寫註記＋彎箭頭、右下植物枝葉 | 無 (`390/390`) |
| 4 | 閱讀書架 | [04-reader-desktop.png](decor-fix/04-reader-desktop.png) | [04-reader-mobile.png](decor-fix/04-reader-mobile.png) | **7 / 6** | 標題底線＋小枝葉、篩選區手寫註記＋彎箭頭＋咖啡杯塗鴉、第 1 與第 3 張（手機首張）文章卡膠帶 | 無 (`390/390`) |
| 5 | 單字庫 | [05-wordlist-desktop.png](decor-fix/05-wordlist-desktop.png) | [05-wordlist-mobile.png](decor-fix/05-wordlist-mobile.png) | **7 / 6** | 桌面標題底線＋小枝葉（手機分類鈕旁小枝葉）、空狀態卡膠帶、每日塗鴉（書桌燈）、手寫註記＋彎箭頭、右下植物枝葉 | 無 (`390/390`) |
| 6 | AI tutor | [06-ai-tutor-desktop.png](decor-fix/06-ai-tutor-desktop.png) | [06-ai-tutor-mobile.png](decor-fix/06-ai-tutor-mobile.png) | **6 / 5** | Hero 頂端膠帶、標題底線＋小枝葉、雙語手寫註記、桌面選中模組卡小膠帶、歡迎氣泡鋼筆塗鴉 | 無 (`390/390`) |
| 7 | 設定彈窗 | [07-settings-desktop.png](decor-fix/07-settings-desktop.png) | [07-settings-mobile.png](decor-fix/07-settings-mobile.png) | **6 / 5** | 彈窗頂部膠帶、標題底線＋小枝葉、左欄／分區手寫註記＋茶杯塗鴉（不擋表單） | 無 (`390/390`) |
| 8 | 新增單字（單詞） | [08-add-word-desktop.png](decor-fix/08-add-word-desktop.png) | [08-add-word-mobile.png](decor-fix/08-add-word-mobile.png) | **6 / 6** | 彈窗頂部膠帶、標題底線＋小枝葉、空白態手寫註記＋彎箭頭＋茶杯塗鴉 | 無 (`390/390`) |
| 8b | 新增單字（草稿本） | [08b-add-word-batch-desktop.png](decor-fix/08b-add-word-batch-desktop.png) | [08b-add-word-batch-mobile.png](decor-fix/08b-add-word-batch-mobile.png) | **6 / 6** | 彈窗頂部膠帶、標題底線＋小枝葉、手寫註記＋茶杯塗鴉＋草稿框右上膠帶 | 無 (`390/390`) |

### 深色模式抽檢
- [09-dark-check-desktop.png](decor-fix/09-dark-check-desktop.png)（複習頁深色模式）
- [09b-dark-reader-desktop.png](decor-fix/09b-dark-reader-desktop.png)（閱讀書架深色模式）
- 膠帶半透明度、枝葉線條、手寫註記與塗鴉在深夜暖棕背景上皆對比自然、不刺眼。

### 驗收過程中發現並修復之問題
1. **AI tutor 初始載入捲動裁切**：`AIAssistantView` 原於掛載時無條件呼叫 `chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })`，導致僅有歡迎訊息時 `<main>` 與對話框微幅下捲，裁切 Hero 頂端膠帶並隱藏歡迎語開頭。已限定僅在非初始歡迎狀態才自動捲動到底部，重拍確認 [06-ai-tutor-desktop.png](decor-fix/06-ai-tutor-desktop.png) 與 [06-ai-tutor-mobile.png](decor-fix/06-ai-tutor-mobile.png) 頂部膠帶與塗鴉皆完整露出。
2. **中文字型環境備註**：本 Linux 無頭截圖環境未安裝中文楷體（`Kaiti TC` / `BiauKai` / `DFKai-SB`），因此 `font-hand` 中文手寫註記在截圖上回退顯示為系統黑體；英文與實際具備楷體之 macOS/Windows/iOS 裝置會呈現完整手寫筆觸。本次未變更全域字型設定。
