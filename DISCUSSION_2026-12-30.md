# VocabMin 問題盤點、四立場辯論與改進方案討論（2026-12-30）

> **基線版本**：commit `0a1ffb1`（`feat(ui): Warm Paper Notebook P0-P4 and 3-column journal fix round`）  
> **文件性質**：本輪**僅做盤點與方案討論，未修改任何程式碼、未 commit、未 push、未部署**。待使用者拍板後再進入實作。

---

## 1. 執行摘要與盤點範圍

### 1.1 方法與透明度聲明
- 本報告結合兩項證據來源：
  1. **全站靜態程式碼與介面／樣式結構逐檔盤點**（以 `0a1ffb1` 為準，含 `src/`、`src/i18n/`、`server.ts`、`firestore.rules` 之精確行號驗證）。
  2. **助理本機瀏覽器實測發現**（已完整納入本報告，見 A1–A6）。
- **環境說明**：本輪 CLI 執行環境未啟動獨立 `/browser` 截圖工作階段，因此**本報告不附、亦不捏造任何截圖檔案路徑**。所有介面結構、狀態邏輯、響應式斷點與顏色對比結論，皆來自對應元件 JSX/CSS 程式碼與助理實測回報之交叉驗證；進入實作階段後，驗收關卡須以本機 `/browser` 補拍 1440×900（桌面）與 390×844（手機）之英／中／深色截圖確認。

### 1.2 問題總覽表（5 項使用者回報 + 6 項助理實測 + 6 項深挖潛在問題）

| 編號 | 來源 | 嚴重度 | 問題摘要 | 關聯檔案（關鍵行號） |
| :--- | :--- | :---: | :--- | :--- |
| **U1** | 使用者 | **P0** | 範例文章不能刪除（刪除按鈕只在 `art.isCustom` 渲染） | `src/components/ArticleReaderView.tsx` L4496、`src/utils/defaultArticles.ts` |
| **U2** | 使用者 | **P1** | AI Tutor 全頁切到英文模式仍幾乎整頁中文 | `src/components/AIAssistantView.tsx`（161 行非註解中文、無 `useI18n`） |
| **U3** | 使用者 | **P0** | Home 與 Progress 是同一個畫面（Progress 只切換 Home 內摺疊區） | `src/components/DesktopSidebar.tsx` L155、`src/App.tsx` L245/L2151、`src/components/HomeView.tsx` L755 |
| **U4** | 使用者 | **P1** | 除了 Home 外其他畫面仍偏向平面卡片，缺少暖紙手帳感 | `WordListView.tsx`、`StudyHubView.tsx`、`ArticleReaderView.tsx`、`AIAssistantView.tsx`、`SettingsModal.tsx`、`AddWordModal.tsx`、`LoginView.tsx` |
| **U5** | 使用者 | **P2** | Home 小裝飾與名言固定不變，希望每天不一樣 | `src/components/HomeView.tsx` L106、`src/components/ui/JournalDecor.tsx`、`src/utils/homeConfig.ts` |
| **A1** | 助理實測 | **P0** | Progress 在 **0 單字時點了畫面完全沒變化**（只有側邊欄高亮移動） | `src/components/HomeView.tsx` L755（`totalUnique > 0 && showProgress`） |
| **A2** | 助理實測 | **P1** | 英文模式文章列表與閱讀器幾乎整頁中文 | `src/components/ArticleReaderView.tsx`（354 行非註解中文、無 `useI18n`）、`src/i18n/reader.ts`（22 key 全站 0 引用） |
| **A3** | 助理實測 | **P1** | 單字庫與左側邊欄出現重複分類欄 | `src/components/DesktopSidebar.tsx` L234–275、`src/components/WordListView.tsx` L502–530 |
| **A4** | 助理實測 | **P1** | 複習頁在 **0 單字時開關、下拉、模式切換仍可操作** | `src/components/StudyHubView.tsx` L371–505（底部才換 `<EmptyState>`） |
| **A5** | 助理實測 | **P0** | Add Word 按鈕 0 個時看不出可否點 | `src/components/AddWordModal.tsx` L975–991、`src/index.css` L456–485 |
| **A6** | 助理實測 | **P1** | 閱讀器跳走再回來直接回文章而非列表 | `src/App.tsx` L2296（未傳 `onClearInitialArticleId`、未清 `activeReaderArticleId`）、`ArticleReaderView.tsx` L70/L216 |
| **E1** | 程式碼深挖 | **P0** | **跨裝置刪除文章必定復活**：`mergeArticles` 漏傳第 3 參數 `lastSyncedAt`，且範例文章 ID 不含時間戳 | `src/App.tsx` L50–142、L216；`src/utils/syncOrchestrator.ts` L199–201 |
| **E2** | 程式碼深挖 | **P0** | **刪文章雙重雲端寫入競態**：同時呼叫全量 `saveCloudArticles` 與 `deleteCloudArticle` | `src/components/ArticleReaderView.tsx` L4501–4504、`src/App.tsx` L336–340 |
| **E3** | 程式碼深挖 | **P1** | **刪光文章後空狀態錯誤**：仍顯示「找不到符合篩選條件的文章」與無效「重置篩選」 | `src/components/ArticleReaderView.tsx` L4453 |
| **E4** | 程式碼深挖 | **P1** | `AIAssistantView.tsx` 7 個 `/api/ai/*` 請求有 6 個未傳 `uiLang`；且 `welcome-v2` 歡迎詞硬寫中文進 `localStorage` | `src/components/AIAssistantView.tsx` L148、L430 vs L510/L552/L595/L645/L688/L774 |
| **E5** | 程式碼深挖 | **P2** | `SettingsModal` 更新日誌全中文（206 行）；`App.tsx` 確認框 fallback `'確定'`；`HomeView.tsx` `aria-label="Next quote"` 反向漏翻英文；`JournalDecor.tsx` 部分 SVG 寫死色碼 | `src/data/changelog.ts`、`src/App.tsx` L2318/L2363、`src/components/HomeView.tsx` L723–724、`src/components/ui/JournalDecor.tsx` |
| **E6** | 程式碼深挖 | **P2** | 桌面版 `HomeView` 右上角暗色模式／設定鈕與 `DesktopSidebar` 左下角重複；`homeConfig.ts` 閒置 7 則 `DAILY_QUOTES` 與 7 組 `DAILY_ROOTS`（94 行中文） | `src/components/HomeView.tsx` L314–335、`src/components/DesktopSidebar.tsx` L379–395、`src/utils/homeConfig.ts` |

---

## 2. 全站逐畫面結構與問題盤點

以下逐一檢視 10 個畫面／殼層在桌面（1440×900）、手機（390×844）、深色模式與英／中雙語下的程式結構與介面問題。

### 2.1 Home（`HomeView.tsx` + `DesktopSidebar.tsx` + `AITutorPanel.tsx`）
- **現況**：全站唯一完整具備暖紙手帳感的頁面——使用 `vm-journal-card`、`vm-quote-card`、`WashiTape`、`BrushUnderline`、`BotanicalSprig`、`CoffeeDoodle`、`HandDrawnHeart`、`CurvedArrow` 與 `font-hand`。右側 `AITutorPanel`（`xl+`）也已使用 `WashiTape` 與 `useI18n`。
- **發現問題**：
  - **U5 固定裝飾與名言**：`HomeView.tsx` L106 `const [quoteIdx, setQuoteIdx] = useState(0)` 預設永遠第 0 則，且只有 3 則名言；枝葉、咖啡塗鴉、和紙膠帶顏色／傾角與 Try chips（`serendipity`、`ephemeral`、`Could you say that again?`）完全寫死。反觀 `src/utils/homeConfig.ts` 裡已有一組 7 則 `DAILY_QUOTES` 與 7 組 `DAILY_ROOTS`（附 `dayOfYear` 邏輯），目前完全未被 `HomeView` 使用。
  - **E5 反向漏翻與色碼寫死**：`HomeView.tsx` L723–724 的 `aria-label="Next quote"`／`title="Next quote"` 在中文模式殘留英文；`JournalDecor.tsx` 中 `BotanicalSprig`（`#6A7F58`、`#A9BA94`）、`SproutIcon`（`#5C7A52`、`#9DB88D`）及 `CoffeeDoodle` 咖啡液面（`#7A5236`）未使用 CSS 變數，深色模式缺乏對比與暖胡桃調性連動。
  - **E6 工具鈕重複**：桌面版 `lg+` 同時在 `HomeView.tsx` L314–335（右上）與 `DesktopSidebar.tsx` L379–395（左下）渲染暗色模式切換與設定鈕。
  - **手機 390×844 空間觀察**：問候標題與手寫星期註記＋咖啡杯同列（flex justify-between），在 390px 寬度須持續嚴控 `CoffeeDoodle` 尺寸與換行，避免擠壓標題或 `BrushUnderline`。

### 2.2 Progress（目前寄生於 `HomeView.tsx` L755 + `DesktopSidebar.tsx` L155）
- **驗證 U3**：`DesktopSidebar.tsx` L155 的 `progress` 並非獨立 `ViewTab`（`src/types/index.ts` 的 `ViewTab` 沒有 `'progress'`），點擊只切回 `'home'` 並 flip `showHomeProgress` 布林值。
- **驗證 A1（0 單字點了零反應）**：`HomeView.tsx` L755 寫死：
  ```tsx
  {totalUnique > 0 && showProgress && ( ... )}
  ```
  因此 0 單字時點擊 Progress，**主畫面完全沒有任何變化**（連捲動目標或空狀態提示都沒有），只有左側側邊欄的 active 高亮移動，極容易讓新使用者以為按鈕壞了。
- **有單字時也過於單薄**：目前展開的區塊只包含「今日目標進度條（含 ±5）」和「熟練度 4 段長條」，沒有趨勢圖、連續天數、分類掌握度、閱讀進度等應有的學習回顧資訊。
- **手機版缺口**：`MobileNav.tsx`（5 分頁）沒有 Progress 入口；`HomeView.tsx` L876 的 `home.progress_toggle` 按鈕也受限於 `totalUnique > 0`，手機 0 單字用戶完全找不到 Progress。

### 2.3 Word List（`WordListView.tsx` + `DesktopSidebar.tsx`）
- **驗證 A3（重複分類欄）**：桌面 `lg+` 同時出現兩個分類側欄：
  1. `DesktopSidebar.tsx` L234–275（240–248px，`MY CATEGORIES`）：僅顯示前 6 個扁平分類（`metas.slice(0, 6)`）、無「未分類」、無 `/` 虛擬階層、無分類管理入口、在 list 頁也不高亮目前選中的分類。
  2. `WordListView.tsx` L502–530（224px `w-56`）：完整分類樹（全部／收藏／未分類／階層／管理鈕）。
  兩欄合計佔去約 **464–472px**（在 1440px 視窗上吃掉約 1/3 橫向寬度！），且資訊不對稱、功能重複。
- **0 單字空狀態控制項殘留**：`WordListView.tsx` L615 的搜尋欄、詞性／熟練度／排序下拉、網格／列表切換與批次多選鈕，在 `words.length === 0`（L811）時依然全部渲染並可點擊操作，缺乏乾淨的首次使用引導。
- **視覺與手帳感缺口（U4）**：主標題使用 `text-xl font-bold`（非 `font-serif`），卡片與表格都是標準平面 `vm-card` / `border-subtle`，沒有暖紙層次、膠帶或手寫小註記。

### 2.4 Study（`StudyHubView.tsx`）
- **驗證 A4（0 單字時設定與開關仍可操作）**：`StudyHubView.tsx` L371–505 在 `words.length === 0` 時，4 種模式卡片、複習範圍 `<select>`、熟練度 chips、本輪題數 `<select>`、「只練已到期」`<Switch>`（L487）與「答對自動下一題」`<Switch>`（L495）**全部保持可點擊、可切換狀態**，直到頁面最底部 L505 才把開始按鈕換成 `<EmptyState>`。這造成強烈的操作無效感。
- **視覺與手帳感缺口（U4）**：Setup 卡、Active Question 卡、Summary 卡全為平面 `vm-card`；標題使用 sans `text-xl font-bold`。只有答題文字本身套了 `font-serif`。翻卡、答題進度與完成結算非常適合加入輕量手帳卡片感（例如膠帶貼紙或手寫鼓勵語）。

### 2.5 Read — 文章列表與閱讀器（`ArticleReaderView.tsx` + `defaultArticles.ts` + `App.tsx`）
- **驗證 U1（不能刪除範例文章）**：`ArticleReaderView.tsx` L4496 寫死 `{art.isCustom && ( ... <Trash2 /> )}`。`src/utils/defaultArticles.ts` 的 6 篇範例文章（`art-flow-focus`、`art-ai-education`、`art-coffee-science`、`art-space-oceans`、`art-sustainable-architecture`、`art-serendipity-history`）皆無 `isCustom: true`，因此列表與閱讀器內部都**沒有任何刪除按鈕**。
- **驗證並深化助理初步判斷（E1 跨裝置復活 + E2 雙重寫入競態 + E3 刪光空狀態）**：
  - `storage.ts` L794–808 `getLocalArticles` 只有在 `localStorage` 鍵不存在（`data === null`）時才回傳 `DEFAULT_ARTICLES`；單機寫入 `"[]"` 不會立刻復活，但換裝置或清快取會回傳預設 6 篇。
  - **E1 跨裝置必定復活**：`App.tsx` L216 呼叫：
    ```ts
    mergeArticles: (local, cloud) => mergeArticleRecords(cloud, local)
    ```
    **漏傳第 3 參數 `lastSyncedAt`**！即使補傳，`mergeArticleRecords`（`App.tsx` L50–142）是靠 `localArt.id.match(/(\d{13})/)` 或 `lastReadTimestamp` 推斷建立時間；但範例文章 ID 如 `art-flow-focus` 不含 13 位數時間戳，若未曾閱讀則 `artTs === 0`，會永遠被當成「本機新建立文章」重新塞回 `mergedMap`，並由 `syncOrchestrator.ts` L199–201 **反向推回雲端導致全裝置復活**。
  - **E2 雙重雲端寫入競態**：`ArticleReaderView.tsx` L4501–4504 刪文時同時觸發 `onArticlesChange?.(updated)`（`App.tsx` L336–340 全量覆寫 `saveCloudArticles`）與 `storage.deleteCloudArticle(art.id)` 並行競爭，網路延遲下可能造成 `meta.articleCount` 與雲端文件集合短暫不一致。
  - **E3 刪光後空狀態誤導**：`ArticleReaderView.tsx` L4453 只檢查 `filteredArticles.length === 0`，不區分 `articles.length === 0`（書架全空）與篩選無結果。刪光文章後會看到「找不到符合篩選條件的文章」與無效的「重置篩選」按鈕，且無「還原範例文章」入口。
- **驗證 A2（英文模式幾乎整頁中文）**：`ArticleReaderView.tsx`（4,914 行）完全未導入 `useI18n`，含 **354 行非註解中文**；而 `src/i18n/reader.ts` 早已定義 22 個中英雙語 key，全站引用次數卻是 **0**。此外 `defaultArticles.ts` 的 6 篇文章 `summary` 與 `quiz[].explanation` 全數為中文（72 行）。
- **驗證 A6（跳走再回來直接回文章而非列表）**：`App.tsx` L2296 渲染 `<ArticleReaderView>` 時傳了 `initialArticleId={activeReaderArticleId}` 與 `onActiveArticleChange={setActiveReaderArticleId}`，但**從未傳入 `onClearInitialArticleId`**（`ArticleReaderView.tsx` L70 宣告了 prop 卻無實作）；切去其他分頁後 `activeReaderArticleId` 持續保留，所以再點 Read 時 L216 `useEffect` 會直接強制重開原本那篇文章。甚至使用者在文章內再點左側欄 `Read`，也無法退回書架。
- **視覺與手帳感缺口（U4）**：4,914 行內 `vm-card` 僅 2 處、`vm-journal-card` 0、`vm-quote-card` 0、`WashiTape` 0、`font-hand` 0；標題用 `font-black`，分類／難度 pills 仍保留舊版厚重圓角與 `font-bold` 視覺語彙。

### 2.6 AI Tutor 全頁（`AIAssistantView.tsx`）vs 右側面板／抽屜（`AITutorPanel.tsx` / `FloatingAIAssistant.tsx`）
- **驗證 U2**：右側 `AITutorPanel.tsx` 已完整接入 `useI18n`（含 `uiLang: lang`）；但全頁 `AIAssistantView.tsx`（2,399 行）**未導入 `useI18n`**，含 **161 行非註解中文**，六大分頁標籤、歡迎訊息、範例按鈕、輸入提示與各模組欄位全為中文。
- **深挖額外問題（E4）**：
  1. 檔案內 7 處 `/api/ai/*` 請求中，只有 L430（Tutor 對話）帶入 `uiLang: settings?.lang || 'zh'`，其餘 6 處（L510 單字 X 光室、L552 寫作門診、L595 主題工坊、L645 弱點考官、L688 智慧分類、L774 enrich-library）**皆未傳入 `uiLang`**。且其回傳 JSON 結構與型別直接綁定中文語意欄位（如 `coreDefZh`、`overallCommentZh`、`explanationZh`）。
  2. `DEFAULT_TUTOR_WELCOME`（L148，`id: 'welcome-v2'`）直接以中文字串寫入 `localStorage`（`vocabmin_ai_studio_tutor_v2_${storageScope}`）。若只替換初始值而不針對 `id === 'welcome-v2'` 在渲染層動態翻譯，已使用過的裝置切到英文模式仍會一直看到中文歡迎詞。
- **視覺與手帳感缺口（U4）**：全頁 `vm-card` 僅 1 處、`vm-journal-card` 0、`WashiTape` 0、`font-hand` 0，與右側貼著和紙膠帶、使用鼠尾草頭像的 `AITutorPanel` 存在明顯風格斷層。

### 2.7 Add Word（`AddWordModal.tsx`）
- **驗證 A5（0 個時按鈕看不出可否點）**：問題由**雙重根因**疊加造成：
  1. **邏輯層**：單字分頁 Footer 的 `儲存並關閉`（L975）與 `儲存並繼續`（L982）**根本沒有設 `disabled`**！即使 `term` 與 `senses` 皆空，兩顆按鈕仍以完整主色呈現可點擊態，點下去才會在上方捲動區彈出紅字錯誤（若視窗較矮，用戶甚至看不到錯誤位置）。
  2. **樣式層**：`src/index.css` L456–485 的 `.vm-btn-primary:disabled` 與 `.vm-btn-secondary:disabled` 寫成 `opacity: 1`＋`--vm-surface-hover`（暖卡其底）＋`--vm-text-muted`（深褐字），與啟用中的次要按鈕／chips 顏色非常接近！結果批次分頁的 `解析草稿`（L825）與 `匯入已選 (0)`（L991）雖然有 `disabled` 屬性，視覺上仍與可點按鈕高度混淆。
- **視覺與手帳感缺口（U4）**：標準表單 Modal，標題與分類列偏實用工具風，缺少暖紙便籤感。

### 2.8 Settings（`SettingsModal.tsx` + `changelog.ts`）
- **現況**：主體介面已完整 `useI18n`，深色／淺色／三色主題切換與無障礙對話框完備。
- **問題**：更新日誌直接渲染 `src/data/changelog.ts`（**206 行非註解中文**），英文模式展開後整段全中文；視覺上為標準左右分欄彈窗，缺少暖紙襯線標題與一致的卡片邊框語彙。

### 2.9 Login（`LoginView.tsx`）
- **現況**：已套用暖紙色票、serif 標題與 1 處桌面限定鼠尾草葉脈 SVG。
- **缺口**：右側登入卡仍是平面 `vm-card-elevated`，加上一條克制的和紙膠帶或小手寫副標即可與 Home 無縫銜接。

### 2.10 Mobile 殼層（`Header.tsx` + `MobileNav.tsx` + `FloatingAIAssistant.tsx`）
- **現況**：頂部精簡 Header + 底部 5 分頁 `MobileNav`（Home / Study / Read / List / AI，**無 Progress 入口**）+ 滾動自動半透明的右下 AI 浮動球。
- **風險**：後續全站手帳化與 Home 每日裝飾輪替，必須以 390px 為硬邊界，大型邊飾在 `< sm` 隱藏或縮小，確保零水平捲動、零文字遮擋與觸控目標 ≥ 44px。

---

## 3. 全站英文模式中文殘留量化總表

以 Python 正則掃描 `[\u4e00-\u9fff]`，區分總含中文行數與非註解行數，並對照 `useI18n` 接入狀態：

| 檔案 | 總含中文行數 | 非註解行數 | `useI18n` | 英文模式殘留分析 |
| :--- | :---: | :---: | :---: | :--- |
| `src/components/ArticleReaderView.tsx` | 355 | 354 | **False** | **最嚴重**：整個書架列表、閱讀工具列、查詞彈窗、測驗、匯入/生成 Modal 全中文；`src/i18n/reader.ts` 22 key 全閒置 |
| `src/data/changelog.ts` | 210 | 206 | **False** | Settings 展開更新日誌後整段中文 |
| `src/components/AIAssistantView.tsx` | 161 | 161 | **False** | **次嚴重**：全頁 6 大模組 UI 全中文＋6/7 API 未傳 `uiLang`＋`welcome-v2` cache 硬寫中文 |
| `src/utils/homeConfig.ts` | 94 | 94 | **False** | 舊版 widget 定義與中文 preset 說明（目前未於 UI 渲染，建議清理或雙語化） |
| `src/utils/translations.ts` | 96 | 96 | **False** | 舊版翻譯資料（確認是否仍被引用，未逐一改動） |
| `src/utils/defaultArticles.ts` | 72 | 72 | **False** | 6 篇範例文章的 `summary` 與 `quiz[].explanation` 全中文（`translationZh` 本身是雙語譯文屬正常） |
| `src/utils/serverHelpers.ts` | 57 | 50 | **False** | 後端字典/AI helper 與 prompt |
| `src/services/storage.ts` | 29 | 29 | **False** | 保護檔，含 `'未分類'` 等資料常數 |
| `src/components/ui/DictSourceBadge.tsx` | 17 | 17 | **False** | 以 `lang` prop 控管雙語，實際 UI 已分流 |
| `src/components/HomeView.tsx` | 10 | 10 | True | 僅 `'未分類'` sentinel 與中文模式 AI prompt 分支；但 **L723–724 `aria-label/title="Next quote"` 反向漏翻英文** |
| `src/components/AddWordModal.tsx` | 9 | 9 | True | 僅 `'未分類'` sentinel 判斷與 1 處註解 |
| `src/components/WordListView.tsx` | 8 | 8 | True | 僅 `'未分類'` sentinel 與 `lang === 'en'` 分流 |
| `src/components/CategoryCombobox.tsx` | 7 | 7 | True | 僅 `'未分類'` sentinel 判斷 |
| `src/App.tsx` | 6 | 6 | **False** | L2318、L2363 `confirmText: config.confirmText \|\| '確定'` **英文模式確認彈窗會露餡中文**；其餘 4 行為 `'未分類'` sentinel |
| `src/components/AITutorPanel.tsx` | 4 | 4 | True | 僅 `'未分類'` sentinel 與中文模式 prompt 分支 |
| `src/components/StudyHubView.tsx` | 3 | 3 | True | 僅 `'未分類'` sentinel 判斷 |
| `src/components/EditWordModal.tsx` | 3 | 3 | True | 僅 `'未分類'` sentinel 判斷 |
| `src/components/WordDetailModal.tsx` | 3 | 3 | True | 僅 `'未分類'` sentinel 判斷 |
| `src/components/LoginView.tsx` | 1 | 1 | True | 語言切換鈕顯示 `'繁中'`（故意顯示目標語言名稱，正常） |

**後端 `server.ts` `uiLang` 支援盤點**：
- **已支援 `uiLang`**：`/api/ai/assistant`（含 `/api/ai/chat`，L1049/L1591）、`/api/ai/analyze-sentence`（L4034）、`/api/ai/article-chat`（L4174）。
- **未看到 `uiLang` 欄位解析**：`/api/ai/import-article`（L1725）、`/api/ai/generate-article`（L4344）、`/api/ai/extract-vocabulary`（L4552）、`/api/ai/generate-quiz`（L4745）及 AI Studio 的 5 個結構化指令。

---

## 4. 四立場深度辯論與互相質疑

本節由 **設計（Design）**、**產品 UX（Product UX）**、**工程（Engineering）**、**審查（Review）** 四個立場交叉質疑，刻意保留真正需要權衡的衝突點。

### 議題 A：範例文章刪除、防復活與保護檔邊界
- **產品 UX**：使用者既然在自己的書架看到 6 篇範例文章，刪不掉會感覺「被強迫塞垃圾」。刪除必須直接生效、提供清楚確認彈窗，且**絕不能連帶刪掉從該文章收錄進單字庫的單字**。另建議在設定或空書架放一個「還原範例文章」按鈕，降低誤刪焦慮。
- **工程**：先提醒大家一個重要事實——`storage.ts`、`firestore.rules`、`syncOrchestrator.ts`、`serverHelpers.ts` 是保護檔。若要不動保護檔：
  - 可以把 `ArticleReaderView.tsx` L4496 的 `art.isCustom` 移除（或改為所有文章皆可刪），刪文改為統一走單一 handler（不再雙重寫入雲端）。
  - 本機用獨立 `localStorage` 鍵 `vocabmin_deleted_default_articles_${uid}` 記錄已刪範例 ID（tombstone），並在 `App.tsx` 修好 `mergeArticleRecords`（補傳第 3 參數 `lastSyncedAt`、濾除本機 tombstone）。
- **審查（質疑工程）**：這方案有盲點！`firestore.rules` L465–510 用 `hasOnly` 鎖死 `meta`、`articles` 與其他所有文件欄位。如果只在「本機」存 tombstone，使用者在 A 電腦刪掉範例文章後，若 B 手機之前已拉過該文章且沒有這筆本機 tombstone，當 B 手機執行同步時，A 刪掉的文章**仍有可能透過 B 手機合併復活**！而且清瀏覽器快取後，本機 tombstone 也會消失。
- **工程（反駁與補充）**：精確地說：
  - **線上刪文 → 另一台裝置先 pull**：因 `saveCloudArticles` 已刪掉雲端該文件，且 `hasArticlesSynced === true`，`syncFromCloud` 會回傳雲端權威清單（不含該篇）。問題只在「另一台裝置**也帶著本機舊快取**且 `mergeArticles` 漏傳 `lastSyncedAt`」時才會發生。
  - 所以不動保護檔＋修 `App.tsx` `mergeArticleRecords`＋本機 tombstone，**足以解決約 90% 的復活場景**；剩下約 10%（跨裝置離線並發刪除或清快取）才真正需要申請動保護檔（例如在 `firestore.rules` 的 `meta` 允許 `deletedDefaultArticleIds`）。
- **設計**：刪除按鈕在卡片右上角要克制，建議用低存在感 `hover` 顯示（手機端常顯且保持 44px 觸控熱區）＋點擊跳 `ConfirmModal`（danger 樣式）；閱讀器頂部工具列的「更多／刪除」也要明確區分「刪除本篇文章」與「移除已標記單字」（L3841 目前也是用 `Trash2`，容易混淆）。

### 議題 B：AI Tutor 與閱讀器英文模式大清理
- **產品 UX**：英文模式切下去卻看到整頁中文，是最傷產品信任感的破綻。尤其 `src/i18n/reader.ts` 寫好了 22 個 key 卻沒接上，會讓人覺得功能做一半。
- **工程**：`ArticleReaderView.tsx` 4,914 行＋`AIAssistantView.tsx` 2,399 行，合計 **7,313 行**，若一次大重構容易引入回歸。建議切兩階段：
  - **Stage 1（純前端 i18n）**：接上 `useI18n` 替換全部 UI 字串（按鈕、Tab、Placeholder、Toast、Confirm）；把 `AIAssistantView` 的 6 個未帶 `uiLang` 請求全部補上；將 `welcome-v2` 改為依 `id` 動態渲染當前語系歡迎詞（保留既有對話歷史）。
  - **Stage 2（內容與後端 prompt）**：為 `defaultArticles.ts` 補上 `summaryEn` 與 `explanationEn`（保留中文欄位給 `zh` 模式與雙語對照）；擴充後端 4 個文章 API 與 AI Studio 5 個模組支援英文輸出。
- **審查（質疑產品 UX 與工程）**：在 Stage 1 剛上線、Stage 2 未完成前，英文模式下若 `quiz[].explanation` 或 AI 寫作門診輸出仍是中文，**絕對不能靜默隱藏欄位**，應顯示像 `ai.bilingual_note` / `reader.bilingual_badge` 一樣清楚誠實的雙語提示；另外必須把 `App.tsx` L2318/L2363 的 `'確定'` fallback 與 `HomeView.tsx` L723–724 的 `'Next quote'` 一起清掉，避免雙語雙向漏翻。
- **設計**：英文單字普遍比中文長 1.5–2 倍，切換英文時閱讀器工具列、AI Studio 6 個分頁 Tab、篩選膠囊條都必須驗證**不會爆版、換行不破圖**；`AIAssistantView` 的 6 個 Tab 在手機上應採橫向滑動或精簡短標籤。

### 議題 C：Progress 獨立畫面 vs Home 區塊去留
- **產品 UX**：Progress 目前只是 Home 裡一個連 0 單字都點不動的折疊區，完全違背側邊欄一級導覽的心理預期。獨立成專屬頁面後，使用者才會有「檢視長期成長」的儀式感。
- **工程（資料盤點）**：現有資料**完全足夠**，不需要動 Firestore schema 或保護檔：
  - `dailyStats`（`added`、`reviewed`、`quizzes`，規則上限 3,650 天）→ 每日活動長條／14 或 30 天熱力格、連續天數、最長紀錄。
  - `words`（`level` 0–3、`category`、`timestamp`、`lastReview`、`nextReview`、`easeFactor`、`interval`、`isStarred`）→ 總字數、精通率、熟練度分佈、各分類掌握度排行、今日待複習與即將到期預估。
  - `articles`（`isRead`、`readTimeMinutes`、`savedWordTerms`、`lastReadTimestamp`）→ 已讀篇數、估算閱讀分鐘數、從閱讀收錄的詞彙數。
  - 圖表一律用**純 inline SVG**，零外部套件體積與升級風險。
- **設計**：Progress 很適合做成「手帳統計頁」——4 張暖紙摘要卡（其中 1 張貼和紙膠帶）＋ 14/30 天墨水點狀／條狀打卡圖 ＋ 熟練度色帶 ＋ 分類進度清單（點擊直接跳去複習該弱項分類）＋ 每日目標 ±5 調整器。**0 單字時渲染專屬虛線 `vm-quote-card` 空狀態**，附手寫小註記與「新增第一個單字」CTA。
- **審查（質疑 Home 去留與手機入口）**：
  1. 如果 Progress 獨立成頁面，**`HomeView` 內嵌的 `showHomeProgress` 折疊區應刪除**，避免兩邊維護重複邏輯與狀態不同步。Home 保留輕量的 streak pill 與側邊欄 Daily Goal 小卡，點擊導向獨立 `'progress'` 分頁即可。
  2. **手機版怎麼辦？** 底部 `MobileNav` 已經滿 5 格，塞 6 格會壓縮觸控寬度（< 65px）。建議保持 5 格，改把手機版 **Home 右上角的 streak pill**（目前只是靜態 `<span>`）做成可點擊按鈕直達 Progress 頁面，既自然又不破壞底部導覽。

### 議題 D：全站暖紙手帳感延伸（不擠壓操作）與單字庫雙側欄整併
- **設計（提出「三層手帳一致性原則」）**：
  1. **排版層**：全站各頁面主標題統一 `font-serif`（取代 `font-black` / `text-xl font-bold`），副標或鼓勵語適度點綴 `font-hand`。
  2. **材質層**：主要內容卡統一改用 `vm-journal-card`（柔暖紙陰影＋16px 圓角）；空狀態與提示區塊統一改用虛線 `vm-quote-card`；頁面焦點卡頂多貼 **1 條** `WashiTape`。
  3. **克制原則**：閱讀器／單字庫／AI 工作台等高操作密度工具頁，**每頁裝飾 ≤ 2 處微飾**；手機端隱藏非必要邊飾，**互動熱區零遮擋**。
- **產品 UX（針對 A3 雙側欄整併提出選項）**：
  - **方案 1（推薦）**：移除 `WordListView` 內建的 224px 重複側欄，把 `DesktopSidebar` 的 `MY CATEGORIES` 升級為唯一分類導覽源（完整支援「未分類」、`/` 階層、展開超過 6 個分類、管理分類入口與當前選中高亮）。桌面單字庫瞬間多出 **224px** 有效空間，雙欄變單欄清爽很多。
  - **方案 2（保守備選）**：保持 `DesktopSidebar` 精簡 6 個常用分類，但進入 `list` 頁時將 `WordListView` 內建分類樹改為**預設收合**或頂部橫向分類膠囊條。
- **審查（質疑方案 1 的耦合風險）**：升級 `DesktopSidebar` 時要小心避免 Home 與其他頁面左側變得過長、擠掉底部的 Daily Goal 卡片與使用者資訊列！解法是讓 `MY CATEGORIES` 區塊本身可捲動（`overflow-y-auto`），或在非 `list` 頁面預設摺疊次階層／只顯示前 6 項，在 `list` 頁面自動展開完整分類管理。
- **工程（逐畫面改造成本排序，由低到高）**：
  1. `LoginView.tsx`（低）：卡片升級＋1 條細膠帶。
  2. `StudyHubView.tsx`（低–中）：3 張主卡改手帳風＋serif 標題＋0 單字全版空狀態。
  3. `WordListView.tsx` + `DesktopSidebar.tsx`（中）：視覺手帳化＋整併重複分類欄＋0 單字隱藏篩選器。
  4. `AddWordModal.tsx` & `SettingsModal.tsx`（低–中）：serif 標題、柔和內距、統一暖紙卡片分組＋修 disabled 按鈕辨識度。
  5. `AIAssistantView.tsx`（中–高）：需併同 U2 i18n 大改造處理，視覺改與右側 `AITutorPanel` 統一（和紙膠帶＋鼠尾草頭像＋暖紙氣泡）。
  6. `ArticleReaderView.tsx`（高）：4,914 行最大體積，需併同 U1/A2/A6 同步重整，列表頁升級為「書架卡片手帳風」，閱讀內文維持**純淨零雜訊紙面**（不可貼膠帶干擾長文閱讀！）。

### 議題 E：Home 每日不同小裝飾（Deterministic Daily Theme）
- **工程**：使用現有的本地日期 `getLocalDateString()`（`YYYY-MM-DD`），透過純函式 hash（如 djb2）產生當日種子。好處：**同一天內重整完全穩定、零 API 呼叫、零閃爍、隔天自動換新**（可監聽 `visibilitychange` 若跨午夜自動更新日期字串）。
- **設計（5 個正交輪替維度，避免很快看膩）**：
  1. **每日名言**：由 3 則擴充為 14–21 則中英雙語名言（整合 `homeConfig.ts` 既有的 `DAILY_QUOTES` 並補充英文/來源校對），每日自動決定預設索引；保留右上角愛心按鈕可手動切下一則。
  2. **角落小塗鴉（Daily Marginalia）**：製作 6–7 款輕量 inline SVG（咖啡杯、鋼筆、熱茶與書籤、小盆栽、暖檯燈、打開的筆記本、星星沙漏），**全部改用 `var(--vm-*)` token** 確保淺色與深色模式都協調。
  3. **和紙膠帶顏色與微傾角**：4 種暖紙膠帶（陶土、鼠尾草、麥穗奶油、霧灰藍）× 微微傾角（`-3deg` ~ `+3deg`）。
  4. **手寫短註記**：取代單純週一到週日 7 句輪迴，建立 14–21 句中英雙語 `font-hand` 小語。
  5. **Try Chips 精選詞（可選）**：依日期從精選詞池挑 2 個單字 + 1 個口語片語，並自動過濾掉使用者字庫已收錄的詞（避免推薦已經會的字）。
- **審查（效能、無障礙與克制底線）**：所有裝飾 SVG 必須 `aria-hidden="true"`、`pointer-events-none`、單檔 < 2KB、遵循 `prefers-reduced-motion`（不加無限飄浮動畫）。每日只換「內容／貼紙色／塗鴉款」，**不更動卡片位置與版面結構**，避免造成使用者空間記憶錯亂。

### 議題 F：空狀態與可用性細節（A4, A5, A6）
- **A4（0 單字控制項應整組收斂）**：
  - `StudyHubView.tsx`：當 `words.length === 0` 時，直接渲染單張 `vm-quote-card` 空狀態，附「新增第一個單字」與「去閱讀文章」引導，**隱藏或徹底停用** 4 種模式、範圍、熟練度、題數與兩個 `<Switch>`。
  - `WordListView.tsx`：同理，當 `words.length === 0` 時隱藏搜尋欄、篩選、排序、檢視切換與批次多選。
- **A5（Add Word 按鈕禁用態必須一眼分清）**：
  - 單字分頁 Footer 的 `儲存並關閉`／`儲存並繼續` 補上 `disabled={!canSave}`（`canSave = Boolean(term.trim() && senses.some((s) => s.checked && (s.def.trim() || s.defEn?.trim())))`），並在按鈕旁或下方提供單行灰色原因提示（避免用戶疑惑為何不能按）。
  - 修正全域 `src/index.css` L456–485：`.vm-btn-primary:disabled` 與 `.vm-btn-secondary:disabled` 改用明顯的「失能外觀」（例如降低 `opacity` 至 `0.45–0.5`＋淡邊框／低飽和底色＋`cursor-not-allowed`），徹底消除與啟用中次要按鈕／chips 撞色的問題，一併受惠於批次頁 `解析草稿` 與 `匯入已選 (0)`。
- **A6（閱讀器跳走再回來應回列表）**：
  - 建議在 `App.tsx` 的導覽切換邏輯中：**切換離開 `'reader'` 分頁時，或在側邊欄／底部列點擊 `Read` 時，一律將 `activeReaderArticleId` 重設為 `null`**；並於 `ArticleReaderView` 的書架頂端，可選擇顯示一條輕量的「上次讀到：《XXX》繼續閱讀 →」膠帶書籤條（讀取 `lastReadTimestamp` 最大者）。這樣既解決迷路問題，又保留 1 秒續讀的便利。

---

## 5. 逐項解決方案矩陣

| 問題 | 根因定位 | 方案選項 | 推薦選項 | 動保護檔？ | 預估改動量 | 風險與緩解 | 驗收方式 |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| **U1 / E1 / E2 / E3**<br>範例文章可刪、防復活、競態、空狀態 | `ArticleReaderView.tsx` L4496 限 `isCustom`、L4501–4504 雙重寫入、L4453 不分空書架；`App.tsx` L216 `mergeArticles` 漏傳 `lastSyncedAt` | **A**：僅前端移 `isCustom` + 修雙寫 + `mergeArticles` 補傳 `lastSyncedAt` + 本機 tombstone + 空狀態「還原範例」<br>**B**：解鎖 `firestore.rules`/`storage.ts` 新增雲端 `deletedDefaultArticleIds` | **A（預設）**<br>若實測跨裝置離線刪文仍常遇到才升級 B | **否**（方案 A）<br>是（方案 B） | 3 檔 / ~120–180 行 | 本機 tombstone 在清快取或 B 裝置離線同步時可能失守；透過先修 `lastSyncedAt` 並在空書架明確提供「還原範例」降低風險；保留已收錄進字庫之單字 | 1. 6 篇範例文章皆可刪除，確認彈窗後消失<br>2. 重整頁面不復活<br>3. 刪光 6 篇後顯示專屬空書架＋「還原範例文章」鈕<br>4. 曾從文章收錄的單字仍留存於單字庫 |
| **U2 / E4**<br>AI Tutor 全頁英文模式 | `AIAssistantView.tsx` 無 `useI18n`（161 行中文）、6/7 API 未傳 `uiLang`、`welcome-v2` cache 硬寫中文 | **A**：只翻 UI 字串<br>**B**：Stage 1 完整 `useI18n` + 動態 `welcome-v2` + 全 API 補傳 `uiLang` + 雙語提示；Stage 2 補後端英文 prompt | **B（分兩階段）** | **否**（Stage 1） | 3–4 檔 / ~350–500 行（另新增 `src/i18n/aiStudio.ts`） | 舊對話 cache 相容性：比對 `id === 'welcome-v2'` 動態呈現文字而不覆寫歷史；Stage 2 前若進階模組回傳中文需顯示誠實雙語 badge | 切為 `EN`：6 個分頁、歡迎卡、輸入框、空狀態、按鈕 0 殘留中文；切回 `繁中` 正常；已儲存對話不遺失 |
| **A2 / E5**<br>閱讀器全站英文模式 & 零星漏翻 | `ArticleReaderView.tsx` 354 行中文、`reader.ts` 0 引用、`defaultArticles.ts` 72 行中文、`changelog.ts` 206 行中文、`App.tsx` `'確定'`、`HomeView.tsx` `'Next quote'` | **A**：全部 UI 接入 `reader.ts` + `defaultArticles` 補 `summaryEn`/`explanationEn` + 清 `App.tsx`/`HomeView.tsx` + `changelog` 雙語摘要<br>**B**：`changelog` 維持中文但加註說明 | **A**（`changelog` 可僅雙語最新 3–5 版以控成本） | **否** | 5–6 檔 / ~550–750 行 | 閱讀器檔案 4,914 行龐大，修改易漏或影響 JSX 結構；建議按區塊（列表→工具列→彈窗→測驗→伴讀）分段抽 key 並跑 `tsc --noEmit` 與 `npm run build` | `EN` 模式逐一檢查文章列表、閱讀內文、設定彈窗、單字/測驗側欄、匯入/生成 Modal、確認框、Home 愛心按鈕 `aria-label` |
| **U3 / A1**<br>Progress 獨立頁面 | `DesktopSidebar.tsx` L155 只切 `Home` 的 `showHomeProgress`；`HomeView.tsx` L755 擋住 `totalUnique > 0` | **A**：保留 Home 摺疊只補 0 單字提示<br>**B**：新增獨立 `ViewTab = 'progress'` 與 `ProgressView.tsx`（純 SVG 圖表 + 0 單字空狀態），移除 Home 摺疊區，手機由 Home streak pill 直達 | **B** | **否** | 5–6 檔 / ~350–500 行（新增 `ProgressView.tsx`） | 需確認 `dailyStats` 跨時區日期邊界正確（統一用 `getLocalDateString`）；無資料時各圖表不得出現 `NaN` 或除以 0 | 1. 0 單字點 Progress 會切換至獨立頁並顯示暖心空狀態<br>2. 有單字顯示 4 摘要卡、14/30 天趨勢、熟練度分佈、分類排行（點擊可去複習）與每日目標<br>3. 手機版點 Home streak pill 可進入 |
| **A3**<br>單字庫與側邊欄重複分類欄 | `DesktopSidebar.tsx` L234 與 `WordListView.tsx` L502 並存 | **A**：移除 `WordListView` 內建側欄，升級 `DesktopSidebar` 成為單一完整分類樹<br>**B**：`WordListView` 側欄改預設收合或橫向膠囊 | **A**（搭配在非 `list` 頁維持精簡高度） | **否** | 2–3 檔 / ~180–260 行 | `DesktopSidebar` 若分類多可能撐高；對分類清單容器加 `max-h`/`overflow-y-auto` 保護底部 Daily Goal | 桌面 1440px 進入單字庫只看到 **1 個**分類欄；含全部/收藏/未分類/`/`階層/管理鈕/高亮；手機 Bottom Sheet 維持正常 |
| **U4**<br>全站暖紙手帳一致化 | `JournalDecor` 與 `vm-journal-card` 僅用於 Home 與 AITutorPanel | 按成本分批將 Login → Study → WordList → AddWord/Settings → AIAssistant → ArticleReader（僅書架）升級為 `vm-journal-card` / `vm-quote-card` / `font-serif` / 少量微飾 | **三層一致性 + 克制原則**（工具頁 ≤ 2 處微飾，長文內頁零雜訊） | **否** | 7–8 檔 / ~250–400 行 CSS+JSX | 過度裝飾會干擾操作或擠爆手機 390px；每個元件在 `< sm` 隱藏邊飾 | 逐頁對照截圖（淺色/深色/390px）皆像同一本暖紙手帳，無水平溢出、閱讀內文純淨 |
| **U5**<br>Home 每日小裝飾 | `HomeView.tsx` L106 固定 `quoteIdx=0`，塗鴉/膠帶/註記/Try chips 固定；`JournalDecor.tsx` 部分色碼寫死 | **A**：只換每日名言<br>**B**：建立 `dailyTheme.ts` 以 `YYYY-MM-DD` hash 決定「名言(14+) + 塗鴉(6+) + 膠帶色/角度(4色) + 手寫短註記(14+) + 可選 Try chips」；修正 SVG 寫死色碼改用 CSS token | **B** | **否** | 3–4 檔 / ~250–380 行（新增 `dailyTheme.ts`） | 深色模式下新塗鴉 SVG 對比失衡；統一走 `var(--vm-*)` token 並在淺/深色都檢查；所有裝飾加 `aria-hidden="true"` | 模擬不同日期種子（或單元測試）確認：同日穩定、隔日換新、愛心仍可手動切換名言、390px 不擠壓標題 |
| **A4**<br>0 單字控制項收斂 | `StudyHubView.tsx` L371–505 與 `WordListView.tsx` L615 在 0 單字仍渲染全部互動控件 | `words.length === 0` 時提前 return 乾淨的 `vm-quote-card` 空狀態，附主 CTA | **直接提前呈現空狀態** | **否** | 2 檔 / ~40–70 行 | 無；須確認從空狀態按「新增單字」後有即時更新回到正常畫面 | 0 單字進 Study 與 Word List 看不到無效開關/下拉/搜尋/多選鈕 |
| **A5**<br>Add Word 禁用態與視覺辨識 | `AddWordModal.tsx` L975–982 未設 `disabled`；`index.css` L456–485 disabled 樣式與啟用次要鈕撞色 | 補齊單字分頁儲存鈕 `disabled={!canSave}` + 原因提示；修正全域 `.vm-btn-primary:disabled` / `.vm-btn-secondary:disabled` 視覺區辨 | **兩層一起修** | **否** | 2 檔 / ~40–60 行 | 不可把 disabled 文字淡到完全看不清對比；建議保留文字可辨並明確呈現灰階失能＋`cursor-not-allowed` | 空白開啟 Add Word：單字頁儲存鈕明顯不可點並有提示；輸入單字＋釋義後立即轉為醒目陶土色；批次頁 `匯入已選 (0)` 同樣一眼分清 |
| **A6**<br>閱讀器返回列表 | `App.tsx` L2296 未傳 `onClearInitialArticleId`、離開 `'reader'` 未清 `activeReaderArticleId` | 切離 `'reader'` 或點側邊欄/底部列 `Read` 時重置 `activeReaderArticleId = null`；可選在書架頂端放輕量「繼續閱讀上次文章」書籤條 | **重置回列表 + 書架頂端續讀書籤** | **否** | 2 檔 / ~30–60 行 | 若是從 Home/AI 明確點擊「打開某篇文章」跳進 `'reader'`，須確保先設目標 `articleId` 再切 tab（不可被重置覆蓋） | 打開文章 → 切去 Home/List → 再點 Read → 回到文章列表；從 AI 點「前往閱讀」仍可正常直開指定文章 |

---

## 6. 優先序與分階段執行計畫

### Phase 1：P0 功能缺陷與明顯穿幫修復（建議先交付）
1. **A5** `AddWordModal.tsx` 單字頁儲存鈕補 `disabled` ＋ 修正 `src/index.css` 全域 disabled 按鈕辨識度。
2. **A4** `StudyHubView.tsx` 與 `WordListView.tsx` 在 0 單字時收斂無效控制項為乾淨空狀態。
3. **A6** 修復閱讀器切走再回的路由狀態，一律回文章列表（視拍板決定是否加續讀書籤條）。
4. **U1 + E1/E2/E3** 開放刪除範例文章、修 `mergeArticles` 漏傳 `lastSyncedAt`、統一單一雲端刪除流程、本機 tombstone、刪光空狀態＋還原範例按鈕。
5. **U3 + A1** 實作獨立 `ProgressView.tsx`（含 0 單字空狀態與純 SVG 統計圖），移除 Home 內嵌 `showHomeProgress`，並打通手機入口。

### Phase 2：P1 英文模式全站 i18n 清倉
1. **E5（小修）** 清掉 `App.tsx` `'確定'` fallback 與 `HomeView.tsx` `'Next quote'` 反向漏翻。
2. **U2 + E4** `AIAssistantView.tsx` 接入 `useI18n`、動態翻譯 `welcome-v2`、6 個 API 補傳 `uiLang`（視拍板決定是否同步升級後端英文 prompt）。
3. **A2** `ArticleReaderView.tsx` 啟用並擴充 `src/i18n/reader.ts`、`defaultArticles.ts` 補 `summaryEn`/`explanationEn`、`changelog.ts` 依拍板雙語化。

### Phase 3：P1–P2 全站暖紙手帳一致化與 Home 每日小裝飾
1. **A3** 整併 `DesktopSidebar` 與 `WordListView` 重複分類欄（並清理 Home 重複的暗色/設定按鈕 E6）。
2. **U4** 依成本順序完成暖紙手帳化：`LoginView` → `StudyHubView` → `WordListView` → `AddWordModal`/`SettingsModal` → `AIAssistantView` → `ArticleReaderView`（書架）。
3. **U5** 導入 `dailyTheme.ts` 每日種子輪替（名言/塗鴉/膠帶/手寫註記/可選 Try chips），同步修正 `JournalDecor.tsx` 寫死色碼，並完成桌面 1440px、手機 390px、淺/深色、中/英文全輪截圖驗收。

---

## 7. 待使用者拍板清單

以下 6 個產品與邊界決定確認後，即可直接啟動 Phase 1 實作：

1. **範例文章刪除與防復活邊界（U1 / E1）**
   - A（推薦）：**不動保護檔**（修 `mergeArticles` 補傳 `lastSyncedAt`＋本機 tombstone），並在空書架／設定提供「還原範例文章」按鈕。
   - B：申請解鎖保護檔（`firestore.rules`＋`storage.ts`），做 100% 跨裝置離線同步的雲端 tombstone。
2. **Progress 獨立頁內容與手機入口（U3 / A1）**
   - 模組是否同意：**4 張摘要卡 ＋ 14/30 天活動趨勢圖 ＋ 熟練度 4 階分佈 ＋ 分類掌握度排行（可點去複習）＋ 每日目標調整器 ＋ 0 單字空狀態**？
   - 手機版入口：A（推薦）把 **Home 右上角 streak pill 設為可點直達 Progress**（保持底部 5 分頁）；B 調整底部 `MobileNav` 為 6 格（可能較擠）。
3. **單字庫重複分類欄整併方式（A3）**
   - A（推薦）：**移除 `WordListView` 內建側欄，升級左側 `DesktopSidebar` 成為唯一完整分類樹**（`list` 頁多出 224px）。
   - B：保留 `WordListView` 內建側欄但改預設收合，左側 `DesktopSidebar` 維持簡化 6 項。
4. **閱讀器返回列表時的續讀提示（A6）**
   - A（推薦）：一律回到文章列表，但在書架最上方放一條輕量的**「上次讀到：《XXX》繼續閱讀 →」**膠帶書籤條。
   - B：純粹回到文章列表，不加書籤條。
5. **Home 每日裝飾輪替幅度（U5）**
   - A（推薦）：每日輪替 **名言（14–21 則）＋ 角落塗鴉（6–7 款）＋ 手寫短註記（14–21 句）＋ 和紙膠帶色／微傾角**，固定版面結構與 Try chips。
   - B：連 **Try chips 每日推薦詞** 也一起依日期自動輪替（並排除已收錄詞）。
6. **英文模式的更新日誌與 AI 進階模組後端輸出（U2 / E5）**
   - 更新日誌：A（推薦）僅**最新 3–5 版**補英文雙語摘要，其餘保留或標註；B 全 206 行皆補齊英文翻譯。
   - AI 進階模組（X 光室／寫作門診／主題工坊／弱點考官／智慧分類）：A（推薦）Stage 1 先做前端 100% 英文 UI + 補傳 `uiLang` + 誠實雙語提示，Stage 2 再改後端 prompt 支援全英文解析；B 一次連後端 `server.ts` 一起改完。
