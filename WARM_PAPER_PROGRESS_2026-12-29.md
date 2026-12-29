# VocabMin 暖紙筆記本執行進度（WARM_PAPER_PROGRESS_2026-12-29）

- **核准方案**：[WARM_PAPER_PLAN_2026-12-29.md](file:///c:/Users/user/Desktop/Apps/vocabmin/WARM_PAPER_PLAN_2026-12-29.md)（4 個拍板點全選 **A**）
- **紅線遵守**：零 Carbon、不動真實資料、4 保護檔 0 行變更、不 push、不部署。
- **統一 Gate**：`npm run lint; npx tsc --noEmit --noUnusedLocals; npm test; npm run build`

---

## 階段狀態總覽

| 階段 | 狀態 | Gate 結果 | 保護檔 0-diff |
|---|---|---|---|
| **P0：暖紙基礎與 Logo/對比修復** | ✅ 完成 | lint / unused / 51/51 test / build (1.70s) | ✅ 0 行變更 |
| **P1a：外殼、設定、問候語與 i18n 清零** | ✅ 完成 | lint / unused / 51/51 test / build (1.21s) | ✅ 0 行變更 |
| **P1b：追劇收詞流、Bottom Sheet 與篩選** | ✅ 完成 | lint / unused / 51/51 test / build (1.21s) | ✅ 0 行變更 |
| **P2：AI Tutor 徹底統一（2 小批）** | ✅ 完成 | lint / unused / 51/51 test / build (1.20s) | ✅ 0 行變更 |
| **P3：`ArticleReaderView` 清零（3 小批）** | ✅ 完成 | lint / unused / 51/51 test / build (1.73s) | ✅ 0 行變更 |
| **P4：衛生守衛與 `/browser` 截圖終審** | ✅ 完成 | lint / unused / **52/52 test** / build | ✅ 0 行變更 |

---

## P0 詳細紀錄
- **已修改/新增檔案**：
  - `public/vocabmin-icon.svg`（新增：暖陶土 `#B45630` 開卷書本徽章）
  - `public/vocabmin-icon.png`（重繪覆蓋：180×180 暖陶土開卷書本 PNG，淘汰舊黑底霓虹大腦）
  - `index.html`（加入 Latin-only `Newsreader` variable Google Font、切換 favicon 至 `.svg`）
  - `src/index.css`（雙模式暖紙 Tokens、WCAG AA 驗算、`--vm-danger-contrast` / `--vm-success-contrast` / `--vm-warn-contrast`、`.vm-btn-primary:disabled` 中性紙質禁用態、暖褐 SVG chevron、2.8% / 2.3% 微紙紋僅鋪 `body`、`.vm-bubble-ai` / `.vm-bubble-user` / `.vm-tab-index`）
  - `src/utils/accent.ts`（重構為 `WARM_ACCENTS`，保留 `NOTION_ACCENTS` aliases；`indigo`→陶土橘、`emerald`→鼠尾草綠、`mocha`→胡桃墨色）
  - `src/utils/categoryHelpers.ts`（8 色低彩度礦物標籤色票）
  - `src/components/ConfirmModal.tsx`（`z-[80]` + 語意對比文字 tokens）
  - `src/components/SettingsModal.tsx`（改接 `WARM_ACCENTS` 與動態 `contrastDark`/`contrastLight`）
  - `src/components/Header.tsx`、`src/components/LoginView.tsx`（切換 `/vocabmin-icon.svg`）
- **Gate**：`npm run lint` ✅、`tsc --noEmit --noUnusedLocals` ✅、`npm test` 51/51 ✅、`npm run build` 1.70s ✅
- **保護檔檢查**：`git diff --stat -- firestore.rules src/utils/syncOrchestrator.ts src/utils/serverHelpers.ts src/services/storage.ts` → 空輸出（0 行變更）。

## P1a & P1b 詳細紀錄
- **P1a 改動**：`src/i18n/{core,home,list}.ts`、`src/components/{Header,LoginView,SettingsModal,HomeView,StudyHubView,WordDetailModal}.tsx`、`src/App.tsx`（34 處 `showToast` + 6 處 `setLoginError` 全數雙語化，靜態檢查 0 處內聯 CJK；`Header` 手機 3 顆全帶字；`SettingsModal` 手機 4 格短標 + 第 1 分頁頂部單行帳號登出條 + L420 冒號依 `lang`；`HomeView` 4 時段問候含 `23–04` 夜深了 + 搜尋空值 `pr-3` + 0 字新手暖紙筆記卡；桌面 `HomeView` / `LoginView` 極細鼠尾草枝葉 SVG ≤1.5KB、零膠帶、手機 0 裝飾）。
- **P1b 改動**：`src/utils/useDialogA11y.ts`（`data-vm-popover-open` Esc 優先守衛）、`src/components/ui/AutoResizeTextarea.tsx`（新增並匯出）、`src/components/ui/ModalShell.tsx`、`src/components/{CategoryCombobox,CategoryManagerModal,AddWordModal,EditWordModal,WordListView}.tsx`（手機 `CategoryCombobox` Bottom Sheet 防遮標題、桌面下展限高、`AddWordModal` `z-[60]` 實色 footer + dirty 確認條 + 批次即時筆數與中性禁用態、`WordListView` 手機 2 層工具列 + 篩選 popover + 分類 Bottom Sheet 接 `useDialogA11y`）。
- **Gate P1a/P1b**：`npm run lint` ✅、`tsc --noEmit --noUnusedLocals` ✅、`npm test` 51/51 ✅、`npm run build` 1.21s ✅、4 保護檔 0 行變更 ✅。

## P2 詳細紀錄
- **2A**：`src/i18n/ai.ts`（補齊 26+ 條中英雙語情境提示、chips 與錯誤文案）、`src/components/MarkdownRenderer.tsx`（移除 `slate-900` 程式碼塊）、`src/components/FloatingAIAssistant.tsx`（升級為右側 `.vm-drawer-right` 暖紙書頁抽屜、`copilot-init` 動態跟隨 `t('ai.fab_welcome')`、chips 精簡並改 `flex-wrap` 杜絕裁切、鼠尾草綠星徽頭像、0 紫藍）。
- **2B**：`src/components/AIAssistantView.tsx`（665→0 舊色票/漸層/`rounded-3xl`；手機 `<md` 改單行標題 + 橫滑 `.vm-tab-index` 活頁籤 + `100dvh` 固定底欄輸入；修復 3 處 `bg-success-soft text-white` 對比；重用 `.vm-bubble-ai` / `.vm-bubble-user`；換新 `/vocabmin-icon.svg`）。
- **Gate P2**：`npm run lint` ✅、`tsc --noEmit --noUnusedLocals` ✅、`npm test` 51/51 ✅、`npm run build` 1.20s ✅、4 保護檔 0 行變更 ✅（`AIAssistantView` chunk 63.21→58.12 kB）。

## P3 詳細紀錄
- **`src/components/ArticleReaderView.tsx`**：1,176 處舊冷色/紫藍漸層/`backdrop-blur`/`rounded-3xl` 全數清零為暖紙 Tokens；修復殘留 `text-indigo-950` 與 7 處淺底 `text-white` 對比地雷；統一彈窗層級至 `z-[60]`、toast 至 `z-[80]`。
- **全站掃描（排除延後死碼 `src/utils/homeConfig.ts`）**：`indigo-`、`violet-`、`purple-`、`bg-slate-`、`text-slate-`、`border-slate-`、`rounded-3xl`、`backdrop-blur`、`bg-gradient-`、`shadow-indigo`、`#2383e2`、`#191919`、`#529cca` 全數 **0 處殘留**。
- **Gate P3**：`npm run lint` ✅、`tsc --noEmit --noUnusedLocals` ✅、`npm test` 51/51 ✅、`npm run build` 1.73s ✅（CSS 144.19→**101.09 kB**、`ArticleReaderView` chunk 125.91→**115.61 kB**）、4 保護檔 0 行變更 ✅。

## P4 詳細紀錄
- **新增靜態守衛**：於 `tests/regression.test.ts` 新增 `Warm Paper guard`（驗證 `WARM_ACCENTS` 全數位於 `firestore.rules` 白名單；掃描全站 `src/**/*.{ts,tsx,css}` 排除延後死碼 `homeConfig.ts`，禁用 `indigo-`/`violet-`/`purple-`/`bg-slate-`/`dark:bg-slate-`/`rounded-3xl`/`backdrop-blur`/`#2383e2`/`#191919`/`#529cca` 與暗色對比地雷；檢查 `.vm-btn-danger:hover` 使用 `var(--vm-danger-contrast)`、`.vm-btn-primary:disabled` 使用 `opacity: 1`；檢查 `App.tsx` `showToast(`/`setLoginError(` 0 處內聯中文）。
- **細節修正**：修復 `ArticleReaderView.tsx` 內 13 處 `hover:bg-accent-hover-soft` → `hover:bg-accent-soft`。
- **`/browser` 實測驗收（純訪客模式，零真實帳號）**：
  - 主機驗證來源：`http://localhost:3000`（`blocked_origins: none`）；最終截圖：`C:/Users/user/.gemini/antigravity/brain/3141dba8-61a9-4f84-a7aa-9d2ec317ea53/browser_evidence/08f02ea2-5961-4cdb-81ce-7a7cf1ad21bf/final_step_92.png`。
  - **Console errors**：`0`；**11/11 檢查項全部 PASS**（LoginView 新 Logo+襯線+桌面枝葉/手機 0 裝飾、HomeView 凌晨 `夜深了`/`Late night`+新手筆記卡+手機頂欄 3 顆全帶字、SettingsModal 4 格短標零截斷+第 1 頁帳號登出條+EN 無全形冒號、AddWordModal Bottom Sheet+Esc 優先守衛+dirty 確認條+批次即時筆數/中性禁用+實色 footer、WordListView 手機 2 層工具列+Bottom Sheet Esc、StudyHubView 襯線字頭、FloatingAIAssistant 右側抽屜+動態歡迎語+chips 不裁切、AIAssistantView 手機單行標題+橫滑活頁籤+立即見輸入框、ArticleReaderView 暖胡桃工具列與去紫藍、EN 訪客全流程 0 中文 toast、乾淨登出回 0 字登入頁）。
  - **依 `/browser` 觀察順手微調 3 項**：
    1. `WordListView.tsx`：桌面 3 顆篩選 `<select>` 加上 `shrink-0 w-auto whitespace-nowrap pr-7`，防箭頭換行。
    2. `AIAssistantView.tsx`：狀態綠點補 `shrink-0` 防擠扁；微調手機高度 `h-[calc(100dvh-256px)]` 與 `pb-16` 緩解雙捲軸。
    3. `src/i18n/ai.ts`：精簡 EN `ai.fab_placeholder` 為 `Ask about a word or phrase…`，避免 390px 截斷。
  - **待觀察小項（非阻斷）**：390×844 閱讀內頁右下角浮動 AI 按鈕在最底緣偶爾輕微壓到右側文字（可於後續視需要加閱讀模式滾動收合）；桌面 `WordListView` 頂欄登出鈕隱藏 `Guest` 字樣（保留圓點與圖示）。
  - **伺服器清理**：測試後已停止本機 `npm run dev` 背景程序。
- **最終 Gate P4**：`npm run lint` ✅、`tsc --noEmit --noUnusedLocals` ✅、`npm test` **52/52** ✅、`npm run build` ✅、4 保護檔 **0 行變更** ✅。
- **Git 狀態**：未 commit、未 push、未部署，工作樹保持乾淨供使用者審閱。
