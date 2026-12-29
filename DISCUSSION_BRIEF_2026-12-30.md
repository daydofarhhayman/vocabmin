# VocabMin 問題盤點與討論簡報（2026-12-30）

## 背景
暖紙三欄版已部署（commit 0a1ffb1）。使用者實測後回報五個問題，要求助理與 agy 仔細討論、各自看網頁介面、互相質疑，找出更多潛在問題。本輪只討論與盤點，**不改任何程式碼**，結論寫入 `DISCUSSION_2026-12-30.md` 後停下等使用者核准。

## 使用者回報的問題
1. 文章閱讀有問題：不能刪除範例文章。
2. AI tutor 在設定切為英文時，還是保持中文。
3. Home 和 Progress 是同一個畫面。
4. 除了 Home 之外，其他畫面的風格都還是一樣（沒有暖紙手帳感）。
5. 希望 Home 的小裝飾每天可以不一樣。

## 助理已查到的初步定位（請驗證或推翻，不要照抄）
1. `ArticleReaderView.tsx` 約 4495 行：刪除按鈕只在 `art.isCustom` 時渲染，範例文章（`defaultArticles.ts`）不是 custom，所以根本沒有刪除鈕。另注意 `storage.ts` 的 `getLocalArticles` 在無資料時回傳 DEFAULT_ARTICLES、雲端 seed 邏輯可能讓刪掉的範例文章復活；`storage.ts`、`firestore.rules`、`syncOrchestrator.ts`、`serverHelpers.ts` 是保護檔，方案要說明是否必須動、或有不動保護檔的作法（例如 tombstone 已刪清單）。
2. `AIAssistantView.tsx`（AI tutor 全頁）沒有 useI18n，約 161 行含中文；右側 `AITutorPanel.tsx` 已 i18n。`ArticleReaderView.tsx` 約 355 行含中文，英文模式同樣殘留。請量化全站每個畫面英文模式殘留中文的程度。
3. Progress 不是獨立畫面：`DesktopSidebar` 的 Progress 只切換 Home 內的 `showHomeProgress` 區塊。請討論 Progress 應該獨立成什麼（學習曲線、熟練度分佈、連續天數、分類掌握度等，資料現有 dailyStats 是否夠用），以及 Home 區塊去留。
4. 全站色票已換暖紙 token（舊色票掃描 0 殘留），但手帳元素（JournalDecor：和紙膠帶、枝葉、咖啡塗鴉、手繪底線）只用在 HomeView 與 AITutorPanel，其他畫面是平面卡片。請逐畫面評估：Word List、Study、Read（列表＋閱讀器）、AI tutor 全頁、Settings、Add Word、Login、手機版，各自缺什麼才像同一本手帳，又不擠壓操作。
5. Home 裝飾目前固定：名言 3 則手動輪播（預設永遠第 0 則）、枝葉/咖啡/膠帶位置固定。請設計「每日不同」的機制：以日期為種子的 deterministic 輪替（名言、裝飾組合、膠帶顏色、手寫註記、Try chips 等），同一天內穩定、隔天換，中英雙語、深色同步、手機不擠壓。

## 你要做的事
1. **用 /browser 實測介面**：本機起 dev server（訪客模式，不登入、不動真實資料），逐畫面截圖檢查：Home、Word List、Study、Read 列表、文章閱讀器、Progress、AI tutor 全頁、Settings、Add Word。桌面 1440×900 與手機 390×844；英文與中文各一輪（至少桌面英文全畫面）；深色抽查。把截圖路徑與觀察寫進報告。
2. **多立場討論**：設計、產品 UX、工程、審查四個立場互相質疑。特別找使用者沒提到的潛在問題：例如範例文章刪除後雲端復活、空狀態、刪除後閱讀進度/收藏殘留、英文模式其他殘留、Progress 資料不足、裝飾每日輪替的效能與無障礙、其他畫面套手帳風格的成本排序。
3. **產出方案**：每個問題的根因、修法選項、推薦選項、預估改動量、風險、驗收方式；排出優先序與分階段計畫。需要使用者拍板的點列出來（例如 Progress 獨立頁內容、範例文章刪除是否可復原、裝飾輪替幅度）。

## 紅線
- 不用 Carbon 模型（Orchestrator 用 Neon 版）。
- 不動真實資料：只用訪客模式實測，不登入使用者帳號。
- 本輪不改程式碼、不 commit、不 push、不部署。只新增 `DISCUSSION_2026-12-30.md` 報告檔。
- 額度：Gemini 5 小時剩約 28%，優先完成實測與報告，討論深度次之。
