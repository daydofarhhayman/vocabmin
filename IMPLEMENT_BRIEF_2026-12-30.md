# VocabMin Phase 1–3 實作簡報（2026-12-30）

使用者已核准照 `DISCUSSION_2026-12-30.md` 推薦方案一次跑完 Phase 1–3，6 個拍板點全部選推薦 A：
1. 範例文章刪除不動保護檔：修 mergeArticles 補傳 lastSyncedAt＋本機 tombstone＋空書架/設定「還原範例文章」。
2. Progress 獨立頁：4 摘要卡＋14/30 天趨勢＋熟練度分佈＋分類排行＋每日目標調整＋0 單字空狀態；手機版 Home 右上 streak pill 可點直達，底部維持 5 分頁；移除 Home 內嵌 showHomeProgress 摺疊區。
3. 移除 WordListView 內建側欄，升級 DesktopSidebar 為唯一完整分類樹（非 list 頁維持精簡高度、分類區可捲動不擠掉 Daily Goal）。
4. 閱讀器一律回列表，書架頂端加「上次讀到繼續閱讀」膠帶書籤條。
5. Home 每日裝飾輪替名言/塗鴉/手寫註記/膠帶色與傾角，不換 Try chips，版面結構固定。
6. 更新日誌只雙語最新 3–5 版；AI 進階模組 Stage 1 前端英文 UI＋補傳 uiLang＋誠實雙語提示，後端 prompt 留 Stage 2 不做。

## 執行要求
- 照 DISCUSSION_2026-12-30.md 第 6 節 Phase 1→2→3 順序實作，涵蓋 U1–U5、A1–A6、E1–E6 全部項目。
- 每個 Phase 完成後跑 gate：`npm run lint; npx tsc --noEmit --noUnusedLocals; npm test; npm run build`，全過才進下一 Phase。需要先 `npm install` 就裝。
- 進度寫入 `IMPLEMENT_PROGRESS_2026-12-30.md`，每 Phase 記錄改了什麼、gate 結果、誠實揭露延後項。
- 驗收標準照報告第 5 節矩陣逐項；英文模式逐畫面 0 殘留中文（雙語提示與中文譯文欄位除外）；手機 390px 無水平溢出、觸控目標 ≥44px；深色模式同步。
- 紅線：不用 Carbon 模型；不動真實資料（只用訪客模式/測試資料）；保護檔 `firestore.rules`、`src/services/storage.ts`、`src/utils/syncOrchestrator.ts`、`src/utils/serverHelpers.ts` 0 行變更；不 commit、不 push、不部署，等使用者確認。
- 額度：Gemini 5 小時剩約 93%、週剩 76%，保留週額度 15% 給使用者早上用，接近就停下回報進度。
