# VocabMin 第二輪修復清單（2026-12-20）

第一輪修復（FIX_REPORT_2026-12-19.md）經 3 位獨立審查員（A 功能 / B AI 上下文解析 / C UI-UX 效能）唯讀讀碼交叉審查後彙整。主修復大方向成立（白畫面、挖空、速測上下文、伴讀 metadata、深色模式、素材），以下為第二輪要修的問題。依優先序排列。

## P0 資料遺失與教錯答案（先修）

1. **批次辨識混合輸入靜默丟字還宣稱成功**（A-M1）：`AddWordModal.handleParseBatchList` 只要 `parseBulkText` 有 added>0 就結束、忽略 invalid；混合「CSV 有效行＋純英文清單行」時清單行被丟。修法：顯示被丟棄的行數與內容，或讓純英文行在混合模式也走 AI 辨識。
2. **JSON 備份還原遺失音標與星號**（A-M2）：`storage.parseBulkText` JSON 分支不讀 `phonetic`/`isStarred`，但 exportJSON 有匯出。補讀並同步寫入 meta。
3. **離線編輯既有單字登入同步被雲端覆蓋**（A-M4）：`App.tsx` 對帳只保護雲端沒有的新字；既有字的離線修改/SRS 進度被 `authoritativeWords = cloudData.words` 覆蓋，stats/settings 同理。修法：既有 id 比對修改時間（加 `updatedAt`）或至少保留較新的本機 `lastReview` SRS 狀態。
4. **匯入單字 SRS 時間被重置**（A-M8）：`handleAddWords` 一律 now / now+1天，忽略 item 原始 timestamp/lastReview/nextReview，但保留 level/interval。item 有帶時間就保留原值。
5. **閱讀測驗正規化弄錯正解索引**（B-M5）：`server.ts` 空選項 filter 後 correctAnswerIndex 不重映射；clamp 靜默改索引；generate-article 的 quiz 完全未正規化。修法：記錄正解文字、過濾去重後回找索引；索引超界或選項≠4 丟題；explanation 裡「選項 N」後處理改字母；sanitize 抽共用給三條出題路徑。
6. **弱點考官可能把錯選項標正解＋題幹洩題**（A-M5/M6、B 小4）：`postProcessQuizCoachQuestions` 去重後不足 4 個不補、correctIndex 超界歸 0、只挖正解原形（變化形洩題）。修法：不足 4 或索引異常丟題；重用 cloze.ts 詞形匹配挖空並驗證題幹不含答案任何詞形；防規律不只擋全序/全同。

## P1 AI 防護一致性與正確性

7. **只有 tutor 有空回覆/解析防護**（B-M1）：word_xray、writing_clinic、vocab_workshop、import-article、generate-article、translate-article、article-lookup 等仍裸 `JSON.parse(response.text || '{}')`、未傳 abort。抽共用 `parseAiJson(response, requiredFields)` 統一 parseJsonSafe＋空值 502＋abort signal。
8. **文章伴讀 prompt 重複送兩次＋無取消＋切文章競態**（B-M2/M3）：當前訊息同時在 messages 與 userPrompt；handleSendArticleChat 無 AbortController/AILoadingStatus；切文章後 in-flight 回來覆寫新文章對話。修法：messages 只送歷史；加 abort＋AILoadingStatus；請求記 articleId 不符丟棄；錯誤訊息不要一律「網路連線異常」。
9. **探索更多釋義去重誤殺一詞多義**（B-M4）：跨詞性同字面判重複、子字串無長度下限、任一 token 相同判重複、括號內容刪除、other 詞性互擋。修法：跨詞性 exact 放行；子字串加最小長度/比例；token 改全部涵蓋或 Jaccard；括號保留；App/Modal 共用正規化函式；後端空詞性 other vs 前端 n. 統一。
10. **Tutor/article-chat 空 reply 邊界**（B-M6）：reply 空但有推薦字回 200 空 reply；parse 失敗時 raw JSON fence 原文顯示給使用者；article-chat 歷史不截斷、無 abort/deadline。修法：reply 空補制式文字或 502；含 fence/JSON 結構的 raw 不直出；截斷歷史、傳 abort。
11. **生詞提煉與承諾不一致**（B-M7）：strict 過濾為空 fallback 放行 A1/A2；不驗 term 出現在原文；離線抽詞一律標 B2；generate-article 虛構 author/publication 會被伴讀當真出處。修法：fallback 守排除或明說放寬；驗證原文出現；離線標「未分級」；生成文章 metadata 標明虛構或不生成出處。
12. **查詞來源誤標與快取污染**（B-M8）：MW notation 包成 IPA 冒充；中文 def 是機器翻譯卻標「韋氏辭典」；未知 source default 成 merriam-webster；typo/invalid 快取使誤判固定；cache key 不分 custom key。修法：notation/IPA 分開標；來源標示區分；未知 source 不 default 韋氏；typo/invalid 短 TTL；cache key 納入金鑰指紋。
13. **寫作潤飾無後處理驗證**（B-M9）：加輕量後檢（單複數 token、upgradedVocabulary 是否出現在改寫句），不通過標警告或重試一次。

## P1 資料一致性

14. **雲端 merge 讓已清空欄位復活**（A-M3）：`toCloudSafeWord` 省略 undefined＋merge:true，清空的 category/defEn 換裝置復活。清空時用 `deleteField()`。
15. **刪除單字不清 meta、編輯改名 meta 未同步**（A-M9/M10）：刪字/清空後重加同字舊星號音標復活；改名後 meta 掛舊 term。刪除/清空同步清 meta；編輯完成同步 meta、改名搬鍵。
16. **擴充功能 postMessage 不驗 origin**（A-M7，資安）：`handleExtensionMessage` 只查 source 字串，任何網頁可注入單字上雲。檢查 event.origin 或加不可猜 token。
17. **updateCloudWord 對不存在文件靜默失敗**（A-M12）：partial merge create 缺 term 被 rules 拒、只 console.error。失敗提示或改 upsert 完整文件。
18. **測試檔不存在無法重現**（A-M11）：FIX_REPORT 宣稱 `scratch/verify_fixes.ts` 18 項 PASS 但 scratch 不存在。把測試留在專案 `tests/`，報告附實際輸出，之後每輪都跑。

## P2 UI/UX

19. **設計 token 建好但元件沒採用**（C1）：vm- 類別使用極少，slate 硬編碼上千處、bg-white 128 處。分批把 surface/text/border 換 token 或 Tailwind theme 語意色；至少新改元件強制用 vm 類別。
20. **四個畫面不在美化範圍**（C2）：ArticleReaderView（主分頁之一）、CategoryManagerModal、ConfirmModal、WidgetGalleryDrawer vm 使用 0。至少表面/按鈕/彈窗換 vm-card/vm-modal-surface/vm-btn。
21. **浮動 AI 按鈕手機仍擋內容**（C3）：44px 圓鈕捲動中途覆蓋右下內容。捲動時半透明/縮小、可拖曳吸附、或作答區隱藏；觸控目標 48px。
22. **無障礙基礎**（C4）：移除 `maximum-scale=1.0, user-scalable=no`；彈窗加 role=dialog/aria-modal/Esc/focus trap；全域 :focus-visible ring；text-[9-11px] 與 slate-400 對比不足升一階；MobileNav aria-current。
23. **未定義動畫類別與無效色階**（C5）：animate-fadeIn/slideLeft/slideUp/spin-slow 用了但沒定義；`dark:bg-slate-750` 不存在。補定義或改名。
24. **效能瘦身**（C6/C7）：mascot-logo.png 119KB 轉 WebP/降尺寸；舊 favicon.ico 357KB 處理；圖片加 loading=lazy 與寬高；字體砍 Inter 或減字重、補 display=swap。

## P2 小問題批次

- parseBulkText 純英文守衛誤殺 `apple, fruit` 合法兩欄（A-S1）：守衛只在整份都是清單時套用。
- CSV 多行引號欄位被拆壞（A-S2）。
- 挖空保留首字母與報告「挖空 11 格」不一致，提示文字對齊（A-S3）；同句兩種詞形 acceptableAnswers 收集全部 matchedForm（A-S4）；片語完整句顯示 replace 失敗（A-S6）。
- SRS 衰減邏輯與註解不一致、Hard 仍拉長間隔（A-S8/S9）。
- 取消勾選全部釋義被迫全存（A-S10/B 小6）：擋下提示至少選一項。
- 批次 >30 字靜默截斷、含數字 token 靜默丟棄（A-S11）：要提示。
- 編輯同義條目被靜默合併丟棄無提示（A-S13）；去重工具遺失分類等欄位（A-S14）。
- 探索釋義查詢失敗/取消顯示「已收錄所有主要釋義」誤導（B 小7）；切單字不 abort；data.meanings 含 null 會 throw。
- 速測上下文：編輯當前題/切語言舊快照、def 固定中文、未作答 payload 含正解（問 AI 答案會被告知——若定位提示應遮蔽或只給提示）、選項未標 A/B/C/D（B 小1）。
- parseJsonSafe fence/陣列抽取邊界（B 小2）；sanitizeChineseDef 疊字誤改（B 小3）。
- generateWithModelFallback 逾時不真取消底層請求（B 小5）。
- 聯想詞 blocklist 只擋 exact token（B 小6）。
- 伴讀 503 說明前端讀不到、重試鈕誤觸（B 小9）。

## 死 code 清理（擁有者追加）

- 移除沒在用的 code：未引用的元件/函式/檔案、註解掉的舊程式碼、未用 import、package.json 未用相依。移除前確認真的無引用（搜尋全專案＋擴充功能目錄），build/lint 要過，報告列出刪了什麼。不要刪使用者資料檔與部署設定。

## 規則

- 多 agent 討論後實作；不用 Carbon 模型。
- **額度保留：每週額度 2026-12-20 16:00 重置，必須保留 15% 給擁有者明天早上問問題；接近保留線就停下來回報，不要用完。** 先做 P0/P1，P2 做不完就留待重置後。
- 不動真實資料、不把 API key 寫進程式碼或報告、不自行對外發布/部署。
- 完成後跑 build/lint 與 tests/ 迴歸測試，產出 FIX_REPORT_ROUND2_2026-12-20.md（逐項對照本清單、含死 code 刪除清單與測試實際輸出）。
