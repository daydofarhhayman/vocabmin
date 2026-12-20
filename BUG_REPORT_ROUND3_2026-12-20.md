# VocabMin 第三輪修復清單（2026-12-20）

第二輪經 3 位獨立審查員交叉審查，主修復成立、死碼刪除無誤刪，但仍有嚴重/中度殘留。依優先序：

## 嚴重（資料正確性）

1. **批次 JSON/CSV 匯入 SRS 在 UI 層被重置**：`AddWordModal.ParsedWordItem` 無 level/interval/easeFactor/timestamp/lastReview/nextReview 欄位，映射丟棄、儲存寫死 level 0。補欄位全程透傳＋端到端測試（parseBulkText→ParsedWordItem→handleAddWords）。
2. **離線刪除/跨裝置刪除/清空全部會復活**：reconcile 無 tombstone；刪除雲端失敗無待刪標記；`syncFromCloud` 雲端空時種回本機舊資料、不看 lastClearedAt。syncMeta 加 deletedIds tombstone；lastClearedAt 較新時不種回、清空本機。
3. **分類操作沒接 dirty**：add/rename/delete/updateTerm/batch 分類與 settings 變更離線遺失；batch set 對雲端不存在 doc 會 create 無 term 文件被 rules 拒、整批失敗還顯示成功。mark dirty＋upsert 完整 Word；失敗要提示。

## 中度

4. dirty 判斷用全域 lastSyncedAt，跨裝置/時鐘偏移誤判：dirty 存在且內容不同就保留本機，或存版本 hash 比對。
5. saveCloudSettings/Stats 吞錯誤回 void，App 無條件清 dirty：改回 boolean，成功才清。
6. handleImportJSON：既有字不更新 SRS/音標/星號；匯入不 mark dirty；toast 先宣稱同步成功；raw.term 非字串 throw。逐項修。
7. handleAddWords id 碰撞與非法數值：id 已存在重新產生；level clamp 0-3 整數、easeFactor clamp。
8. meta 復活路徑：編輯取消星號/清空音標後 meta 舊值保留；clearWordMeta 不清 wordAnalyses phonetic。明確刪除語意。
9. 登入 decay 全庫覆寫雲端（saveCloudWordsOnly 刪多餘 doc）：decay 只 upsert 變動筆；全庫覆寫前確認非舊快照。
10. parseAiJson 漏網：word-all-meanings Gemini 路徑未知 status 預設 valid、inflected 空 meanings 永久快取；smart_categorize 解析失敗回 200 空分類。改 parseAiJson＋status 白名單＋短 TTL。
11. enrichWordsWithEnglishDefinitions 無 abort signal：端點建 controller 一路傳入。
12. stripOptionPrefix 吃英文選項首字（"A dog runs"→"dog runs"）：標點必備才剝。
13. import-article/generate-article keyVocabulary 未 grounding 過濾；import prompt 仍捏造作者。兩路徑過 filterWithMeta；無來源時 author 強制標 AI/使用者提供。
14. extract-vocabulary level 缺失預設 B2：改標未分級。
15. ArticleReader 8 個 overlay 無 dialog 語意/Esc，2 抽屜未套 vm 表面：補 role/aria/useDialogA11y＋token。
16. useDialogA11y 無 focus trap 與初始焦點：補 Tab 循環與開啟聚焦。
17. 浮動按鈕只在 quiz 未作答隱藏，home 速測/review 未作答仍擋：擴及三者；捲動監聽加 capture。

## 小問題批次

- parseBulkText：3 欄英文 CSV 誤殺、lastReview null 當重置、easeFactor 負值、表頭偵測第一行空白、detectPOS 預設 n. 與 other 不一致。
- 批次混合：invalidLines 與 CSV 重複 token 靜默丟棄；30 字上限只算 AI；數字誤導；取消解析 CSV 部分消失。
- postMessage payload 欄位型別/長度驗證比照 rules；超限單筆跳過非整批失敗。
- toCloudSafeWord trim 不一致、ex:'' 不 deleteField；刪除或防護 updateCloudWord/batchUpdateCloudWords 地雷函式。
- explanation 數字改寫啟發式（1-based/0-based）；弱點考官 explanation 後處理與 targetTerm leakCheck；換位 rng。
- 伴讀 selectedContext 雙重注入二擇一；速測遮蔽擴及所有 mode 未作答。
- 快取成功結果加 LONG TTL；寫作形容詞捏造後檢（可選）。
- 裸 text-slate-400 升 slate-500（排除 dark: 變體）；無補償 outline-none 清理。
- 部署前確認 package-lock.json 存在與同步，跑 npm install。

## 不阻斷、留待額度重置後

- 全站 slate 硬編碼→設計 token 分批收斂（ArticleReader/AIAssistant/Settings 優先，Tailwind theme 映射語意色）。
- 小字 9-10px 批次升級。

## 規則

- 多 agent 討論後實作；不用 Carbon。
- **額度保留：每週額度 2026-12-20 16:00 重置，保留 15% 給擁有者早上問問題，接近保留線停下來回報。先做嚴重與中度。**
- 不動真實資料、不外洩 key、不自行部署、不改 firestore.rules（除非報告說明必要性等擁有者決定）。
- 跑 build/lint/npm test，新增測試覆蓋本輪嚴重項（SRS 透傳、tombstone、分類 dirty），產出 FIX_REPORT_ROUND3_2026-12-20.md 附測試實際輸出。
