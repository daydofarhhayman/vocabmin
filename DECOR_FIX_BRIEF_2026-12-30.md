# VocabMin 全站裝飾補齊簡報（2026-12-30）

背景：DECOR_AUDIT_2026-12-30.md 盤點證實除首頁（11 處）與學習進度（3 處）外，複習、閱讀書架、單字庫、設定、新增單字彈窗裝飾 0 處，AI tutor 僅 1 條膠帶。使用者要求補齊，截圖驗收後直接部署。

## 目標：每個畫面都要看得見手帳裝飾，密度向首頁看齊但不干擾操作
- 複習（StudyHubView）：標題手繪底線或枝葉、模式卡或空狀態卡貼和紙膠帶、空狀態加塗鴉＋手寫註記。
- 閱讀書架（ArticleReaderView 書架部分）：標題裝飾、文章卡或續讀書籤條膠帶、分類區手寫註記。閱讀內文維持零雜訊不加。
- 單字庫（WordListView）：標題裝飾、空狀態塗鴉＋手寫註記、篩選區或卡片膠帶點綴。
- AI tutor（AIAssistantView）：Hero 已有 1 條膠帶，再加枝葉/塗鴉/手寫註記，模組卡可貼小膠帶。
- 設定（SettingsModal）：標題區膠帶或枝葉、分區標題手寫註記點綴，不擋表單。
- 新增單字彈窗（AddWordModal）：標題膠帶、草稿本分頁手寫註記。
- 學習進度可再補 1–2 處；首頁不動。
- 裝飾用既有 JournalDecor 元件與 dailyTheme 輪替（膠帶色/塗鴉跟每日主題走），中英雙語手寫註記，深色模式同步，手機 390px 不溢出、不擋觸控目標。

## 驗收
- 跑 gate：npm run lint; npx tsc --noEmit --noUnusedLocals; npm test; npm run build，全過。
- 本機 dev 訪客模式逐畫面截圖存 decor-fix/（桌面 1440×900＋手機 390×844 至少各畫面一張），逐張確認每個畫面至少 3 處看得見的裝飾。
- 進度寫 DECOR_FIX_PROGRESS_2026-12-30.md。
- 紅線：不用 Carbon、不動真實資料、保護檔（firestore.rules、src/services/storage.ts、src/utils/syncOrchestrator.ts、src/utils/serverHelpers.ts）0 行變更、不 commit、不 push（部署由助理執行）。
