# VocabMin 暖紙修正輪進度紀錄（WARM_PAPER_FIX_PROGRESS_2026-12-29）

- **修正輪簡報**：[WARM_PAPER_FIX_BRIEF_2026-12-29.md](file:///c:/Users/user/Desktop/Apps/vocabmin/WARM_PAPER_FIX_BRIEF_2026-12-29.md)
- **參考圖**：[WARM_PAPER_REFERENCE_2026-12-29.webp](file:///c:/Users/user/Desktop/Apps/vocabmin/WARM_PAPER_REFERENCE_2026-12-29.webp)
- **紅線遵守**：零 Carbon、不動真實資料（純訪客模式實測）、4 保護檔 **0 行變更**、未 commit / 未 push / 未部署。
- **統一 Gate**：`npm run lint; npx tsc --noEmit --noUnusedLocals; npm test; npm run build`

---

## 本輪核心改動（從極簡淡米色 SaaS → 參考圖三欄暖紙手帳）

### Phase 1：紙紋飽和度、手寫字體、手帳元素與雙語文案
- **`index.html`**：Google Fonts 增載 `Caveat`（500/600）與 `Newsreader`（ital/opsz/wght）。
- **`src/index.css`**：
  - 加深暖羊皮紙底色與層次：`--vm-canvas: #EFE6D5`、`--vm-sidebar: #E9DEC9`、`--vm-ai-panel: #ECE2CF`、`--vm-surface: #F8F1E4`、`--vm-surface-elevated: #FBF7EE`、`--vm-accent: #B85831`、雙模式紙紋透明度（Light `0.042` / Dark `0.032`）與暖色漸層暈光。
  - 深色同步「深夜暖棕書房」：`--vm-canvas: #1B1612`、`--vm-sidebar: #211B16`、`--vm-ai-panel: #221C17`、深色和紙膠帶與陰影層次。
  - 新增 `@theme inline` 註冊 `--color-sidebar`、`--color-ai-panel`、`--font-hand`。
  - 新增 `@layer components` 手帳樣式：`.vm-journal-card`、`.vm-quote-card`（虛線邊框）、`.vm-washi-terracotta`、`.vm-washi-sage`、`.vm-num-0..3`（4 色低彩度礦物圓圈編號，雙模式 WCAG AA 對比）。
- **`src/components/ui/JournalDecor.tsx`**（新增並於 `src/components/ui/index.ts` 匯出）：
  - `WashiTape`（陶土／鼠尾草半透明和紙膠帶）、`BrushUnderline`（手繪陶土底線）、`BotanicalSprig`（小枝／分支插圖）、`CoffeeDoodle`（冒煙愛心咖啡杯）、`HandDrawnHeart`（手繪愛心）、`CurvedArrow`、`SproutIcon`（嫩芽圖示）。
- **`src/i18n/{core,home,ai}.ts`**：補齊三欄側欄、名言輪播（預設 Rudyard Kipling 引言）、星期手寫註記、和紙複習卡與右側 AI 助教面板雙語 keys，**中英 100% key 對齊**。

### Phase 2：桌面左側邊欄 ＋ 右側常駐 AI Tutor 面板
- **`src/components/DesktopSidebar.tsx`**（新增，`lg:flex`）：
  - Logo＋`VocabMin`（雙色襯線）＋手寫副標（`your words, your story` / `你的單字，你的故事`）。
  - 主導覽（Home / Word List 含真實字數 / Study 含真實到期橘紅徽章 / Read 含文章數 / Progress / AI Tutor）。
  - `MY CATEGORIES`（真實分類清單含礦物色點與真實字數，點擊直接跳單字庫並篩選該分類；0 分類顯示建立按鈕）＋分隔線＋`Review Later` 與 `Starred` 真實計數。
  - 底部 `Daily goal` 卡片（嫩芽圖示、真實進度條、剩餘字數連結）與使用者區（含深淺切換、設定、登出按鈕，全桌面分頁一鍵可達）。
- **`src/components/AITutorPanel.tsx`**（新增，`mode: 'docked' | 'drawer'`）：
  - 完整抽出 `FloatingAIAssistant` 的對話狀態、`localStorage` scope（`vocabmin_copilot_v2_${uid}`）、`/api/ai/assistant` 串接、`AbortController`、TTS、推薦單字收錄卡與情境 banner。
  - `docked` 模式（桌面首頁 `xl:flex` 常駐右欄）：頂部鼠尾草和紙膠帶、線上綠點圓徽、新對話與放大鈕、歡迎泡泡＋**真實最新單字互動練習卡**（發音、`Simpler example`、`Daily dialogue`、`Quiz me`）、圓角輸入框（左 `+`、右陶土上箭頭送出）與底部雙 pill chips。
- **`src/components/FloatingAIAssistant.tsx`**（重構）：改包 `AITutorPanel mode="drawer"`，並支援 `hideDesktopDockedTrigger`（`xl:hidden` 避免桌面首頁出現重複浮動鈕）。

### Phase 3：手帳風 `HomeView` 與三欄外殼串接
- **`src/components/HomeView.tsx`**（重寫）：
  - 頂列：完整日期＋日曆圖示、右側連續天數膠囊、深淺切換、設定、`+ Add word` 陶土按鈕。
  - 問候區：大 `Newsreader` 襯線問候語＋手繪底線＋小枝插圖、雙行副標；右側動態星期手寫註記（如 `Tuesday study time` / `週二學習時光`）＋手繪箭頭＋愛心咖啡杯（手機版同步保留、尺寸收斂不擠壓）。
  - 搜尋列：暖白圓角搜尋框＋`⌘ K`＋內嵌陶土 `Look up →` 按鈕＋即時下拉搜尋／快速收詞／中文問 AI；下方 Try chips（`serendipity`、`ephemeral`、`Could you say that again?`）＋右側 Enter 提示。
  - 雙欄 Bento：
    - 左 `TODAY'S REVIEW` 卡：頂中陶土和紙膠帶、分支插圖、真實到期數大襯線字、陶土＋鼠尾草雙色進度條、真實待複習單字 chips（`+N more`）、`Start review →` 按鈕與 `Preview all`。
    - 右虛線名言卡：手繪愛心（點擊輪播 3 則名言，預設 Rudyard Kipling）、襯線引言＋底線作者＋底部手寫 `small words, daily.`＋箭頭。
  - 可折疊學習進度與熟練度分佈卡（支援左欄 `Progress` 連動開合）。
  - `Recent words` 表格卡：1–6 pastel 圓圈編號、襯線單字＋音標、釋義、斜體襯線例句（無例句則顯示分類標籤）、發音／收藏星號（真寫入 `onToggleStarTerm`）／詳情按鈕。0 字空狀態完整保留追劇筆記本 starter 分類與片語按鈕。
- **`src/components/WordListView.tsx`**：新增 `initialCategory` / `onClearInitialCategory` 支援側欄分類直跳篩選。
- **`src/components/Header.tsx`**：手機／平板頂欄套用 `--vm-sidebar` 暖紙底色，保留 3 顆帶字按鈕。
- **`src/App.tsx`**：`lg:flex-row` 三欄架構（手機頂欄 `< lg`、桌面左欄 `lg+`、中欄首頁 `max-w-[920px]`、首頁右欄常駐 AI `xl+`），串接 `initialListCategory`、`showHomeProgress`、`dockedAIPrompt` 與 `onToggleStarTerm`。

---

## `/browser` 實測截圖與並排比對

- **實測環境**：純訪客模式（`http://localhost:3000`），透過「匯入 JSON 備份」寫入訪客本機 4 個參考字（`ephemeral`、`nostalgia`、`resilient`、`serendipity` 含音標、例句、4 分類、`serendipity` 收藏星號）與 3 天 `dailyStats`，零動真實資料。
- **Console Errors**：**0**（全流程、全分頁零錯誤）。
- **Horizontal Overflow**：桌面與手機（`390×844`）整頁均 **無水平捲軸**（`overflowSuspected: false`）。
- **主機驗證來源**：`http://localhost:3000`（`blocked_origins: none`）
- **最終 host 驗證截圖**：`C:/Users/user/.gemini/antigravity/brain/516eeab7-4483-4f64-ac5e-9e4d1b29d530/browser_evidence/3d173f33-fe8f-4ab1-a22b-5113c6730e4c/final_step_49.png`

### 截圖清單（可與參考圖並排檢視）
| 視窗／模式 | 截圖路徑 | 檢查結果 |
|---|---|---|
| **桌面淺色 (EN)** | `C:\Users\user\.gemini\antigravity\brain\3d173f33-fe8f-4ab1-a22b-5113c6730e4c\browser_sandbox\screenshots\step_24_shot_1_desktop_light_en.png` | 暖羊皮紙底色、左欄 Logo/導覽/分類/Daily goal、中欄問候手繪底線/咖啡塗鴉/搜尋框 `Look up →`/和紙膠帶複習卡/Kipling 虛線名言卡/1–4 粉彩編號 Recent words 全數到位 |
| **桌面深色 (EN)** | `C:\Users\user\.gemini\antigravity\brain\3d173f33-fe8f-4ab1-a22b-5113c6730e4c\browser_sandbox\screenshots\step_28_shot_1_desktop_dark_en.png` | 深夜暖棕書房配色一致、和紙膠帶與虛線名言卡層次清晰、對比易讀 |
| **桌面淺色 (ZH)** | `C:\Users\user\.gemini\antigravity\brain\3d173f33-fe8f-4ab1-a22b-5113c6730e4c\browser_sandbox\screenshots\step_30_shot_1_desktop_light_zh.png` | 中文介面、`週二學習時光` 手寫註記、`今日複習`、`最近收錄` 與雙語狀態切換正常 |
| **手機 390×844 (ZH)** | `C:\Users\user\.gemini\antigravity\brain\3d173f33-fe8f-4ab1-a22b-5113c6730e4c\browser_sandbox\screenshots\step_38_shot_1_mobile_light_zh.png` | 收斂單欄＋底部 5 格導覽＋頂欄 3 顆全帶字，完整保留手繪底線、枝葉、咖啡塗鴉、和紙膠帶、名言卡，零遮擋 |
| **手機 AI 抽屜** | `C:\Users\user\.gemini\antigravity\brain\3d173f33-fe8f-4ab1-a22b-5113c6730e4c\browser_sandbox\screenshots\step_45_shot_1_mobile_ai_drawer.png` | 滑出抽屜寬度貼齊、chips 與輸入框不裁切 |

> **視窗寬度誠實說明**：`/browser` 內建 webview 窗格在要求 `1440×900` 時實際渲染寬度為 `1028px`（`html` `1012.8px`），低於 Tailwind `xl` 斷點 `1280px`，因此截圖中右側常駐 AI 面板依設計收折為浮動按鈕（實測點開抽屜正常）。在使用者真實桌面瀏覽器 `1280px+`／`1440×900` 下，三欄（`248px` 左欄 ＋ 中欄 ＋ `328–356px` 右常駐 AI 面板）會完整並列顯示。

---

## 截圖後順手微調 4 項（已重跑 Gate 全過）
1. **`src/components/DesktopSidebar.tsx`**：副標補 `whitespace-nowrap` 並微調字級 `text-[16px]`、`pl-[44px]`，修正中文「你的單字，你的故事」尾字「事」換行。
2. **`src/components/DesktopSidebar.tsx`**：底部頭像改 `w-8 h-8`、側欄略加寬至 `w-[240px] xl:w-[248px]`、`"Keep going!"` 改 `whitespace-nowrap`，避免截斷成 `"Keep goi..."`。
3. **`src/components/HomeView.tsx`**：`TODAY'S REVIEW` 卡右側枝葉上移至 `bottom-12 w-16 h-24 opacity-65`，避免壓到 `Preview all` / `瀏覽全部` 文字。
4. **`src/i18n/home.ts`**：英文副標彎引號 `’` 改直引號 `'`，消除 CJK fallback 字體造成的異常寬字距（`"Let' s"` → `"Let's"`）。

---

## 最終 Gate 驗證結果
- `npm run lint` (`tsc --noEmit`)：✅ **PASS**
- `npx tsc --noEmit --noUnusedLocals`：✅ **PASS**
- `npm test`：✅ **52/52 PASS**（含 `Warm Paper guard` 全站靜態衛生、對比地雷、i18n 100% parity）
- `npm run build`：✅ **PASS**（`dist/` built in **973ms**）
- **4 保護檔 0 行變更**（`git diff --stat -- firestore.rules src/utils/syncOrchestrator.ts src/utils/serverHelpers.ts src/services/storage.ts`）：✅ 空輸出
- **伺服器清理**：已停止本機 `npm run dev` 背景程序；未 commit / 未 push / 未部署，停下等待使用者確認。

## 已知微項（非阻斷）
- `/browser` 窗格實測寬度 `1028px` 下尚未親眼拍到 `1440×900` 展開態右欄 AI 面板；建議使用者本機開全螢幕 `1440×900` 瀏覽並確認右欄比例。
- `WordListView`「最新收錄」排序選單箭頭、`ArticleReaderView` 頂部難度 chip 列在窄桌面寬度偶有微幅裁切／換行（屬既有頁面小樣式，不影響主流程）。
