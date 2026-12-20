# VocabMin Bug 修復報告（2026-12-19）

對應問題清單：`BUG_REPORT_2026-12-19.md`（Muse 實測）  
協作方式：3 位 Gemini Neon (High) 子 Agent 平行審查（A / B / C）→ 交叉檢視避免檔案與資料結構衝突 → 彙整計畫 → 逐項實作與本機驗證。  
目前狀態：**Bug 修復與本機驗證已完成，未對外發布／部署。**

---

## 一、多 Agent 審查與交叉檢視摘要

| Agent | 負責範圍 | 交叉檢視抓出的關鍵隱患 |
|---|---|---|
| **Agent A** | AI 家教、隨身助教／文章伴讀上下文、回應解析與 AI 品質（Bug #1、#4、#8、#10） | 發現 `server.ts` fallback 重試會同時刪掉 `responseSchema` 與 `thinkingConfig`（導致格式崩壞／空回覆），並擋下對「做得好的」3 個高推理模式（`word_xray`、`writing_clinic`、`vocab_workshop`）盲目改成 `MINIMAL` |
| **Agent B** | 批次辨識、例句挖空、白畫面崩潰、弱點考官、統計／測驗邏輯（Bug #2、#3、#5、#7、#9 邏輯面） | 確認 Bug #5 白畫面根因為 `HomeView.tsx:2381` 直接傳遞 `onClick={onOpenAdd}` 把 `SyntheticBaseEvent` 當作 `initialTerm` 呼叫 `.trim()`；確認 `firestore.rules` 對 `Word` 與 `AppSettings` 皆採嚴格 `hasOnly` |
| **Agent C** | 查詞管線（韋氏辭典）、音標、效能與逾時控制、UI/CSS/文案（Bug #6、#8 效能面、#9 UI 面、#10） | 發現 Tailwind v4 缺少 `@custom-variant dark` 導致深色模式設定彈窗失效；發現訪客模式透過 Firebase Anonymous Auth 仍會寫入 Firestore，若未剝離 `phonetic`/`isStarred` 將觸發 `PERMISSION_DENIED` |

---

## 二、逐項修復清單（對照 `BUG_REPORT_2026-12-19.md`）

### 嚴重問題 #1：AI 家教問不存在單字 `flibberdaxle` 回空正文＆推薦單字例句截斷
- **修改檔案**：
  - `server.ts`
  - `src/utils/serverHelpers.ts`（新增）
  - `src/components/AIAssistantView.tsx`
  - `src/components/FloatingAIAssistant.tsx`
  - `src/components/MarkdownRenderer.tsx`
- **根因**：
  1. `generateWithModelFallback` 只檢查 `if (response)` 未驗證 `response.text?.trim()`，且 schema fallback 重試未包 timeout；`tutor` 模式用 `JSON.parse(response.text || '{}')` 把空回覆解析成 `{}` 並回傳 HTTP 200 `{ reply: '' }`，前端再以 `'已為您整理分析結果。'` 靜默覆蓋錯誤。
  2. `tutorSystemInstruction` 缺乏針對不存在單字／亂碼的明確回應規則。
  3. 對話欄 flex 子元素缺 `min-w-0`，當比較表格寬於手機螢幕時撐寬整個欄位，導致兄弟「推薦收錄單字」卡片右側被外層 `overflow-hidden` 裁切（例句截斷如 `...not sure what he intend`）。
  4. `MarkdownRenderer.tsx` 遇特殊行（如無空白 `#`）有潛在無窮迴圈風險。
- **修法**：
  1. `generateWithModelFallback` 強制驗證 `response?.text?.trim()` 非空（主要與重試皆然），否則拋錯觸發模型備援；重試皆包入 `runWithTimeout` 與總 deadline 上限。
  2. 新增 `parseJsonSafe` 處理 markdown code fence 與前後雜訊。
  3. `tutorSystemInstruction` 新增第 5 條規則：遇不存在單字／亂碼必須明確說明並建議相近真實字（如有），`recommendedWords: []`，嚴禁回傳空 `reply`。
  4. 後端若 `replyText` 與 `recommendedWords` 皆空，回傳 **HTTP 502 `EMPTY_AI_RESPONSE`**；前端移除 `'已為您整理分析結果。'` 靜默字樣，遇空內容改拋錯誤顯示紅色錯誤泡泡。
  5. `AIAssistantView` / `FloatingAIAssistant` 對話欄補上 `min-w-0 flex-1`、`overflow-x-hidden`、`break-words`、`line-clamp-2`，徹底避免例句截斷；`MarkdownRenderer` 補上迴圈安全防線。

### 嚴重問題 #2：AI 智慧批次辨識把逗號清單誤判為「單字, 釋義」且未攔截無效字
- **修改檔案**：
  - `src/services/storage.ts`
  - `src/components/AddWordModal.tsx`
- **根因**：
  1. `storage.parseBulkText` 對無表頭、無引號、無 Tab 的 `"epiphany, resilient, flibberdaxle"` 誤當成 3 欄 CSV（`term=epiphany, def=resilient, ex=flibberdaxle`），回傳 1 筆假資料導致提早短路。
  2. 批次查詢原本打 `/api/ai/article-lookup`，沒有 `invalid` / `typo` 檢查。
- **修法**：
  1. `parseBulkText` 去除 UTF-8 BOM，新增純英文逗號清單辨識：無表頭、無 Tab、無引號、每欄皆為 1–2 字純英文且第 2 欄非明確詞性時，不建立假詞條，讓 `AddWordModal` 進入單字清單切分流程（完整保留 `exportCSV` 匯入匯出相容性）。
  2. 切分正則擴充支援中文標點 `/[\r\n,;，；、]+/`；改用 `/api/ai/word-all-meanings`（並行 `BATCH_SIZE = 3` + `AbortController` 取消 + 轉發 `x-mw-api-key` + 保存音標）。
  3. 無效字／拼寫錯誤標記 `isInvalid: true, selected: false`，顯示玫瑰紅警示標籤與建議字、禁止勾選入庫，狀態列準確回報有效筆數與自動排除筆數。

### 嚴重問題 #3：例句挖空測驗詞形變化未挖空、字數提示矛盾、作答判定過死
- **修改檔案**：
  - `src/utils/cloze.ts`（新增純函式模組）
  - `src/components/StudyHubView.tsx`
- **根因**：
  1. 原本正則 `new RegExp('\\b(' + escapedTerm + '[a-z]*)\\b', 'i')` 缺少全域 `'g'` 旗標，也不支援去 `e`、子音+`y→ies/ied`、`f/fe→ves`、雙寫子音、不規則動詞及「字庫存複數但例句是單數」等情況；失敗時 fallback 直接顯示原句加 `[Target: ...]` 洩漏答案。
  2. 提示固定顯示 `word.term.length`（10），與句中空格 `concessions`（11）矛盾。
  3. `handleClozeSubmit` 嚴格比對 `cleanInput === correctTerm`，導致照著句意填複數 `concessions` 被判錯。
- **修法**：
  1. 新增 `src/utils/cloze.ts`：全域 `'gi'` 詞形變化感知正則（含常見不規則動詞家族、複數／過去式／進行式反推與多字片語）、全部出現處皆挖空、無匹配時改用詞性安全範本句（絕不洩漏原句）。
  2. `ReviewQuestion` 記錄 `matchedForm` 與 `acceptableAnswers`（原形與句中變化形皆接受）。
  3. 提示改顯示 `({matchedForm.length} 字母)`，遇變化形時加註「（原形 X 字母，填變化形或原形皆可）」。

### 嚴重問題 #4：AI 隨身助教讀不到首頁速測題目＆文章伴讀讀不到作者／出處
- **修改檔案**：
  - `src/components/HomeView.tsx`
  - `src/components/StudyHubView.tsx`
  - `src/components/FloatingAIAssistant.tsx`
  - `src/components/ArticleReaderView.tsx`
  - `src/components/AIArticleCard.tsx`
  - `src/App.tsx`
  - `server.ts`
- **根因**：
  1. `HomeView` 沒有將「單字即時速測」的當前題目回傳給 `App.tsx`；且 `FloatingAIAssistant` 在 `currentTab === 'home'` 時強制傳送 `activeStudyQuestion: null`。
  2. `ArticleReaderView` 呼叫 `/api/ai/article-chat` 時遺漏 `subtitle`、`author`、`source`、`summary`；後端 `/api/ai/article-chat` 與 `buildCleanContextualGrounding` 也未將作者／出處注入 system prompt。
- **修法**：
  1. 擴充 `ActiveStudyQuestion['mode']` 支援 `'speedQuiz'`；`HomeView` 僅在速測小工具啟用時同步題目至 `App.tsx`（關閉或離開首頁時自動清空）。
  2. `FloatingAIAssistant` 在 `home` / `review` / `quiz` 皆帶入題目上下文，且未作答前不在橫幅劇透釋義。
  3. `ArticleReaderView` 補齊 `subtitle` / `author` / `source` / `summary`；後端兩個 prompt 皆完整注入文章 metadata；`AIArticleCard` 同時顯示作者與出處（`文 / Elena Vance · 來源：Future of Learning Quarterly`）。

### 嚴重問題 #5：從首頁點「新增單字」整頁白畫面
- **修改檔案**：
  - `src/components/HomeView.tsx`
  - `src/App.tsx`
  - `src/components/AddWordModal.tsx`
  - `src/main.tsx`
- **根因**：
  1. **主崩潰原因**：`HomeView.tsx:2381` 寫成 `onClick={onOpenAdd}`，React 點擊時將 `SyntheticBaseEvent` 作為 `term` 傳入 `App.tsx`，再進入 `AddWordModal.tsx:223` 執行 `initialTerm.trim()` → **`TypeError: initialTerm.trim is not a function`**，無 `ErrorBoundary` 導致整棵 React tree 卸載變白畫面。
  2. **次要隱患**：`AddWordModal.tsx:283` 將 `useState(false)` 放在 `if (!isOpen) return null;` 之後，違反 React Hooks 規則。
- **修法**（四層防護）：
  1. `HomeView.tsx` 改為 `onClick={() => onOpenAdd()}` 並對齊 prop 型別 `(initialTerm?: string) => void`。
  2. `App.tsx` 兩處 `onOpenAdd` 皆加上 `typeof term === 'string' ? term : ''`。
  3. `AddWordModal.tsx` 修正 `typeof initialTerm === 'string'` 防護與 `TRANSLATIONS[lang] || TRANSLATIONS.zh`，並將 `isAllMeaningsLoading` 移到條件 return 之前。
  4. `src/main.tsx` 加入 `AppErrorBoundary`，遇非預期錯誤顯示友善恢復畫面並說明資料已安全保存。

### AI 相關問題 #6：查詞永遠走 Gemini、查詢慢、缺音標、聯想詞未過濾、重複字、大小寫不一致
- **修改檔案**：
  - `server.ts`
  - `src/components/AddWordModal.tsx`
  - `src/types/index.ts`
  - `src/services/storage.ts`
  - `src/App.tsx`
  - `src/components/WordListView.tsx`
  - `src/components/WordDetailModal.tsx`
  - `src/components/EditWordModal.tsx`
  - `src/components/HomeView.tsx`
  - `src/components/StudyHubView.tsx`
  - `src/components/ArticleReaderView.tsx`
  - `src/components/CambridgeModal.tsx`
  - `src/components/AIArticleCard.tsx`
  - `render.yaml`、`DEPLOY.md`
- **根因與修法**：
  - **6a 韋氏辭典未接通**：檢查後確認後端已實作韋氏辭典 cascade，但在本機實測 `GET /api/dictionary/status` 回傳 `{"merriamWebster":true}`（因本機 `.env` 有設定），而 `render.yaml` / `DEPLOY.md` 原本只列 `GEMINI_API_KEY`，線上部署若未填入 `MERRIAM_WEBSTER_LEARNERS_KEY` / `MERRIAM_WEBSTER_COLLEGIATE_KEY` 就會直接跳過韋氏走 Gemini。已新增 `/api/dictionary/status`、`mwConfigured` 回傳欄位、MW 錯誤紀錄 log，前端僅在 MW 可用時顯示「韋氏」文案與「改查韋氏辭典」按鈕；已於 `render.yaml` 與 `DEPLOY.md` 補充選填環境變數說明。
  - **6b 查詢超過 15 秒**：`/api/ai/word-all-meanings` 原本未設 `thinkingConfig`（預設 `LOW` 思考），且 3 模型各 18 秒串行。已改為 `thinkingLevel: 'MINIMAL'`、`timeoutMs: 10000`、`totalDeadlineMs: 22000`、Cambridge 403 冷卻快取 10 分鐘、並對 `> 100` 字元輸入在 77ms 內直接攔截。
  - **6c 缺音標**：後端新增 `fetchFreeDictionaryPhonetic`（2s timeout + 有界快取）與 Gemini 並發取得 IPA，並在 Gemini schema 加入 `phonetic` 欄位；前端在 `Word` / `WordGroup` 與列表、詳情、首頁速測、隨機抽詞、複習卡顯示等寬字體 IPA。為避免觸發線上 `firestore.rules` `hasOnly` 的 `PERMISSION_DENIED`，採用 `storage.toCloudSafeWord` 剝離雲端欄位＋每帳號獨立 `vocabmin_word_meta_${uid}` 本機側邊保存與自動 hydrate。
  - **6d 聯想詞未過濾**：`AddWordModal` 對 Datamuse `/sug` 改抓 `max=15` 並加上 `AbortController`，僅保留單一英文字 `/^[a-zA-Z]{2,24}$/`、`score > 100`、安全／解剖不雅詞過濾清單，取前 4 筆。
  - **6e 「圓形的的水果」重複字**：新增 `sanitizeChineseDef` 自動合併重複助詞（`的的`→`的` 等），套用於 MW、Gemini 與備援結果，並要求 Gemini 輸出簡潔台灣字典釋義。
  - **6f 大小寫變 `Apple` 不一致**：移除全站 12 處單字標題誤加的 Tailwind `capitalize` class，一致呈現真實大小寫。

### AI 相關問題 #7：弱點隨堂考官等 60 秒、四題同組選項、答案 A B C D、詞性混雜
- **修改檔案**：`server.ts`、`src/utils/serverHelpers.ts`
- **根因**：未設 `thinkingLevel: 'MINIMAL'`；prompt 未禁止重複使用目標字當干擾項、未約束同詞性；後端未做洗牌與挖空驗證。
- **修法**：設為 `thinkingLevel: 'MINIMAL'`；強化出題規範（每題獨立詞彙、嚴格同詞性、全新干擾項、精簡解析）；後端 `postProcessQuizCoachQuestions` 進行 Fisher-Yates 洗牌、偵測並打破 `[0,1,2,3]` 或全同索引規律，並確保 `stemEn` 以 `______` 挖空不洩題。

### AI 相關問題 #8：效能／等待體驗＆多項 AI 品質問題
- **8.0 等待 20–60 秒無進度／取消／逾時**：
  - **修改檔案**：`server.ts`、`src/utils/aiFetch.ts`（新增）、`src/components/AILoadingStatus.tsx`（新增）、`AIAssistantView.tsx`、`FloatingAIAssistant.tsx`、`AddWordModal.tsx`、`WordDetailModal.tsx`、`ArticleReaderView.tsx`
  - **修法**：後端補齊 `parseGeminiApiError` 逾時 504 與 `AbortError` 識別，監聽 `res.on('close')` 中斷備援迴圈；前端統一導入 `fetchWithTimeout` + `AbortController` + `AILoadingStatus`（即時顯示已等待秒數、超過 10 秒友善提示、一鍵取消且不噴紅字錯誤）。
- **8.1 寫作潤飾語意漂移（擅自加 `crisp, sweet`、`this apple` 改 `these apples`）**：
  - **修改檔案**：`server.ts`（`writing_clinic` 保留 `LOW` 思考強度不降級）
  - **修法**：降溫至 `temperature: 0.25`，新增「嚴格語意忠實原則」，禁止捏造原稿沒有的形容詞或改變單複數指稱，`upgradedVocabulary` 允許 0–4 個避免硬湊。
- **8.2 探索更多釋義重複＆可再次收錄**：
  - **修改檔案**：`server.ts`、`src/components/WordDetailModal.tsx`、`src/App.tsx`
  - **修法**：後端統一正規化 AI 詞性；前端 `WordDetailModal` 比對前正規化詞性與中文標點／括號／`defEn`，每次查詢重置 `addedAiIndices`，渲染與點擊皆檢查 `isMeaningAlreadyCovered`；`App.tsx` 的 `handleAddWords` 同步正規化去重鍵。
- **8.3 AI 提煉生詞過度萃取（`team`、`meeting`）**：
  - **修改檔案**：`server.ts`、`src/utils/serverHelpers.ts`、`src/components/ArticleReaderView.tsx`
  - **修法**：改為依篇幅提煉 3–8 個 B2–C2（或 B1+）重點生詞，新增 `BASIC_EVERYDAY_WORDS` 與 `filterExtractedVocabulary` 後過濾並強化離線抽詞；toast 文案改為「重點精選生詞」。
- **8.4 閱讀測驗 AI 重出題解析寫「符合選項 1」＆原始題目干擾項荒謬**：
  - **修改檔案**：`server.ts`、`src/components/ArticleReaderView.tsx`、`src/utils/defaultArticles.ts`
  - **修法**：後端嚴禁在解析寫 0-based `選項 0/1/2/3`，強制用 `A/B/C/D` 或引述原文，並去除選項多餘前綴與 clamp 索引；前端選項加上 `A./B./C./D.` 標號與正解字母；重寫 `defaultArticles.ts` 全部 6 篇文章共 12 題的合理干擾項。
- **8.5 「AI 語伴對話」連到同頁**：
  - **修改檔案**：`src/components/HomeView.tsx`、`src/utils/translations.ts`
  - **修法**：按鈕文案改為「前往 AI 助手 →」，`title_ai` 改為「AI 語言學習工作台」。
- **8.6 字庫智慧整理（「五大」實為六個、無回饋、分類預覽與套用不一致）**：
  - **修改檔案**：`server.ts`、`src/components/AIAssistantView.tsx`、`src/App.tsx`
  - **修法**：「五大」統一改為「六大」並補第 6 項說明；`handleDeduplicateWords` 補 `showToast`；工具卡片 2、3 新增即時數量徽章與按鈕下方就地回饋訊息；後端 `smart_categorize` 強制單字不重複歸群並保留原字；前端 `uncategorizedWords` 對齊 `WordListView`、`handleApplyAllCategoryGroups` 改為循序 `async/await` 並同步更新 `settingsRef.current` 避免互相覆蓋；生詞工坊統一採用預覽的 `SuggestedCategory`。

### UI／狀態問題 #9
- **首頁資訊過載**：`src/utils/homeConfig.ts` 預設啟用精簡為 6 個核心小工具（`dueReview`、`quickSearch`、`speedQuiz`、`dailyGoal`、`recentWords`、`articleReading`），其餘 9 個仍可在「編輯桌面」一鍵開啟。
- **0 單字誤顯示「已複習完畢」「所有單字皆已熟悉」**：`HomeView.tsx` 的 `dueReview` 與 `stumbleWords` 補上 `words.length === 0` 新手空狀態。
- **統計數字對不上**：`HomeView` 速測與 `AIAssistantView` 隨堂考官皆接上 `onRecordQuizActivity`（測驗次數正確累計）；速測 `連對` 改為依日期+帳號存於 `localStorage` 並於答錯歸零；`dailyGoal` 補上「測驗 X 次」提示；`streakCalendar` 由 `${count}詞` 改為 `${count}次` 並加明細 tooltip；`handleAddWords` 以不重複新單字數記錄 `added`；首頁「單字總量」對齊不重複詞數。
- **版本號不一致**：`LoginView.tsx` 改為匯入 `APP_VERSION`（`v1.8.1`），與設定頁與 `package.json` 一致。
- **Header 半透明穿透與重疊**：`src/index.css` 提高 `.glass-panel` 不透明度至 `0.96`；`Header.tsx` 補 `min-w-0`/`truncate`/`shrink-0`；`HomeView.tsx` 編輯模式置頂列改為 `sticky top-16 z-30`。
- **浮動 AI 按鈕蓋住速測選項**：`FloatingAIAssistant.tsx` 手機版改為緊湊圓形圖示按鈕（保留情境綠點），斷點對齊 `MobileNav`（`bottom-20 lg:bottom-6`），`App.tsx` 主內容底部內距增至 `pb-32 lg:pb-6`。
- **答題流轉不一致**：`StudyHubView.tsx` 預設改為手動「下一題」（與首頁速測一致），並提供可選「答對後自動跳下一題」開關（存於使用者 `localStorage`）。
- **5.6 秒被判猶豫不升級**：`StudyHubView.tsx` 放寬門檻（選擇題 `<3.5s` / `≤10s` / `>10s`；填空 `<5s` / `≤15s` / `>15s`）並同步說明文案；`src/services/srs.ts` 修正 `interval=0` 答對（Good/Easy）可直接升至 Level 1。
- **即時速測 1 字時干擾項詩意化**：`src/utils/wordLang.ts` 改為依詞性對應的寫實字典釋義庫，並優先挑選同詞性單字。
- **深色模式設定彈窗仍淺色**：`src/index.css` 補上 Tailwind v4 必要的 `@custom-variant dark (&:where(.dark, .dark *));`；`SettingsModal.tsx` 下拉選單補明確深淺色文字色。
- **超長輸入（500 個 a）溢出彈窗**：`AddWordModal.tsx`、`EditWordModal.tsx`、`AIAssistantView.tsx` 補上 `maxLength={120}`、錯誤顯示截斷至 40 字、警示區塊補 `min-w-0 flex-1 [overflow-wrap:anywhere] break-all`；後端 `/api/ai/word-all-meanings` 直接攔截 `> 100` 字元輸入。
- **首頁搜尋框輸入中文無反應無提示**：`HomeView.tsx` 支援搜尋詞性，零結果時顯示下拉提示；中文引導「問 AI 英文怎麼說」，英文引導「立即查詢並新增至字庫」。
- **收藏／星號功能**：已完整實作（`WordListView` 卡片／列表星號切換與「收藏」篩選、`WordDetailModal` 星號按鈕、`App.tsx` 狀態管理與 `storage.ts` 本機側邊保存）。
- **批次選取只能改分類不能批次刪除**：`storage.ts` 新增 `batchDeleteCloudWordsByTerms`、`App.tsx` 新增走確認彈窗的 `handleBatchDeleteWordGroups`、`WordListView.tsx` 浮動工具列新增紅色「批次刪除」按鈕並調整手機位置至 `bottom-20 lg:bottom-6`。
- **單字 X 光室「CEFRC2」少空格**：`AIAssistantView.tsx` 與 `AIArticleCard.tsx` 改為 `inline-flex items-center gap-1` 分離標籤並清除重複 `CEFR` 前綴。
- **句型拆解術語「獨立分句」**：`/api/ai/analyze-sentence`、`/api/ai/article-chat`、`import-article`、`LoginView` 全面統一為台灣文法術語（「獨立子句」「關係子句」「同位語子句」等），並以 `normalizeGrammarTermsDeep` 後處理保證不漏網。

### 文案落差 #10
- 移除／弱化所有過度承諾文案：`Zero-Hallucination Engine` → `Gemini AI 驅動`；`零幻覺` / `零幻覺干擾` → 移除；`字庫確定性智慧整理中心` → `字庫智慧整理中心`；`即時感知畫面・繁體中文精準解析` → `結合當前題目與閱讀內容・繁體中文解析`；`優先劍橋/AI` → `詞典/AI`；`AI 語伴對話 →` → `前往 AI 助手 →`。

---

## 三、「做得好的（不要改壞）」保護確認

- **單字 X 光室 (`word_xray`)**：保留 `LOW` 思考強度與完整剖析結構，僅修 `CEFRC2` 空格與錯誤換行。
- **主題生詞工坊 (`vocab_workshop`)**：保留 `LOW` 思考強度與核心生成，僅修正預覽與儲存分類名一致。
- **句型拆解 (`/api/ai/analyze-sentence`)**：結構不變，僅統一台灣文法術語（`獨立子句`）。
- **寫作批改判定 (`writing_clinic`)**：保留 `LOW` 思考強度、評分與診斷結構，僅加入語意忠實約束。
- **測驗計分、訪客本機保存、匯出 CSV（維持原 8 欄）、查無此字明確提示**：全數保留並通過驗證。

---

## 四、本機驗證結果

| 驗證項目 | 指令／方式 | 結果 |
|---|---|---|
| TypeScript 型別檢查 | `npm run lint` (`tsc --noEmit`) | **通過**（exit code 0，無錯誤） |
| 正式版前端建置 | `npm run build` (`vite build`) | **通過**（1.32s，1710 modules） |
| Tailwind v4 深色模式編譯驗證 | 掃描 `dist/assets/index-DiRu7Pkm.css` | **通過**（`:where(.dark)` 出現 **531** 次，`prefers-color-scheme` 出現 **0** 次） |
| 核心邏輯自動化測試（18 項） | `npx tsx scratch/verify_fixes.ts` | **18 / 18 全數 PASS**：含 `parseBulkText` 逗號清單與 BOM CSV round-trip、`concessions`/`epiphanies`/`negotiating`/重複詞/無匹配挖空與作答判定、SRS `interval=0` 升級、`parseJsonSafe`、前後端空回覆 fallback 移除與 502 防護、`sanitizeChineseDef`（`圓形的的水果`→`圓形的水果`）、`normalizeTaiwanGrammarTerms`、`filterExtractedVocabulary`（排除 `team`/`meeting`）、`postProcessQuizCoachQuestions` 洗牌與挖空、`toCloudSafeWord` 剝離敏感欄位 |
| 本機 Express API 探測 | `PORT=3199 npx tsx server.ts` | `GET /api/dictionary/status` → **200** `{"merriamWebster":true}`；`POST /api/ai/word-all-meanings`（500 個 `a`）→ **200（77ms）** `status:"invalid"` 截斷顯示；`POST /api/ai/assistant`（`flibberdaxle` + 測試無效金鑰，本機沙盒無外網）→ **504**（未回傳 HTTP 200 空正文） |
| Git 工作區安全檢查 | `git status -s` | 無刪除檔案、無 API key 外洩、無殘留暫存檔 |

> **驗證限制說明**：本機沙盒環境無法連線至外部 Google Gemini / Merriam-Webster API，因此涉及即時 LLM 生成品質的項目（如 `flibberdaxle` 真實模型回覆、寫作潤飾不加 `crisp/sweet`、弱點考官實際生成速度與同詞性品質）已透過 prompt、後處理與單元測試驗證，需於部署後由 Muse 在線上環境實測確認。

---

## 五、未修／需擁有者操作項目與部署步驟

1. **線上版韋氏辭典金鑰設定**（對應 Bug #6a）：
   - 程式碼本身已接通且本機環境回報 `merriamWebster: true`，但線上 `vocabmin.ai.studio` 當時未生效，主因是部署環境變數未設定 `MERRIAM_WEBSTER_LEARNERS_KEY`／`MERRIAM_WEBSTER_COLLEGIATE_KEY`。
   - 若要啟用線上韋氏辭典優先查詢，請擁有者前往託管平台補設上述選填環境變數（詳細說明已同步更新於 `render.yaml` 與 `DEPLOY.md`），或由使用者在 App「設定 > 進階選項」自行填入。
2. **`phonetic`（音標）與 `isStarred`（收藏星號）的跨裝置雲端同步**（對應 Bug #6c、#9h）：
   - 由於線上現有 `firestore.rules` 對 `Word` 文件採嚴格 `hasOnly`（13 個欄位），本機**刻意未修改亦未部署 `firestore.rules`**，目前採 `toCloudSafeWord` 剝離＋每帳號本機 `vocabmin_word_meta_${uid}` 側邊保存，確保訪客與登入用戶 100% 不會出現 `PERMISSION_DENIED`。
   - 若未來希望音標與收藏也跨裝置雲端同步，需擁有者自行在 Firebase 規則中允許 `phonetic`（選填字串 ≤100）與 `isStarred`（選填布林）並執行 `firebase deploy --only firestore:rules`，之後再移除 `toCloudSafeWord` 中對這兩欄的過濾。
3. **本機未自行對外發布，擁有者部署步驟**：
   - **步驟 1**：在本機確認 `git status` 與 `git diff` 後提交並推送至 GitHub `main` 分支。
   - **步驟 2（Google AI Studio / Cloud Run — `vocabmin.ai.studio`）**：
     - 開啟 AI Studio 專案，同步最新程式碼後，於環境變數／Secrets 確認已設定 `GEMINI_API_KEY`，並視需要新增 `MERRIAM_WEBSTER_LEARNERS_KEY` 與 `MERRIAM_WEBSTER_COLLEGIATE_KEY`。
     - 點擊右上角 **Publish / Share** 重新發布。
   - **步驟 3（若部署在 Render）**：推上 GitHub 後 Render 會依 `render.yaml` 自動重新建置，請於 Render Dashboard → Environment 確認選填的韋氏金鑰。
   - **步驟 4（若部署在 Vercel）**：推上 GitHub 後自動部署，於 Project Settings → Environment Variables 確認金鑰設定。

---

## 六、給 Muse 的回歸測試檢查表

部署完成後，建議依序驗證以下重點：
1. AI 家教問 `flibberdaxle`：確認有明確「非標準英文單字」說明，無空白回覆；問 `ambiguous vs vague` 在手機寬度確認推薦單字例句不被截斷。
2. 智慧批次辨識輸入 `epiphany, resilient, flibberdaxle`：確認解析為 3 筆，前 2 筆有正確釋義並勾選，`flibberdaxle` 標記「查無此字」且不可勾選。
3. 例句挖空遇到 `concessions`：確認句中挖空 11 格、提示 `(11 字母)`，填 `concessions` 或 `concession` 皆判對。
4. 首頁速測題目打開 AI 隨身助教問「這題怎麼選？」：確認助教正確引用當前單字與四個選項；文章伴讀問作者與出處：確認回答 `Elena Vance` 與 `Future of Learning Quarterly`。
5. 首頁中段／底部點「新增單字」：確認不再白畫面。
6. 查單字：確認速度明顯改善、顯示音標、聯想詞不再出現 `ambiguous genitalia`／`serendipity berry`、無 `apple` 重複字、存入後大小寫一致；輸入 500 個 `a` 不再溢出彈窗。
7. 弱點隨堂考官：確認等待時間縮短、四題選項不重複、同詞性、答案順序隨機。
8. 寫作潤飾輸入 `"I like this apple very much."`：確認不會擅自加入 `crisp, sweet` 或改成 `these apples`。
9. 閱讀測驗重出題：確認選項有 `A/B/C/D` 且解析不再出現 0-based `選項 1`；預設文章干擾項合理。
10. UI／深色模式：切換深色模式確認設定彈窗變深色；確認版本號一致為 `v1.8.1`、Header 不穿透重疊、浮動 AI 按鈕不擋住速測選項、首頁預設精簡為 6 個核心模組、字庫支援星號收藏與批次刪除、`CEFR C2` 有空格、句型拆解顯示「獨立子句」。


---

## 七、介面美化（UI Overhaul — 依 `UI_BRIEF_2026-12-19.md`）

> 執行順序已依 Muse 指示完成：**Bug 修復 → 本機驗證 → 產出本報告前六章 → 再執行介面美化並重新驗證**。功能邏輯未改動，亦未對外發布。

### 7.1 設計方向與統一設計系統（Design System Tokens）
- **視覺風格**：**柔和 3D 黏土／Tactile Modern Pastel**（靛藍 `#5b5ce6` → 紫羅蘭 `#7c5ce6` 為主色，搭配薄荷綠 `#10b981` 與暖琥珀 `#f59e0b` 點綴，統一圓角、柔霧陰影與層次）。
- **字體層級**：於 `index.html` 引入 `Plus Jakarta Sans`（搭配 `Inter`、`Noto Sans TC` 作為備援），並更新 favicon / `apple-touch-icon` 為 `mascot-logo.png`。
- **語意化 CSS Token**（`src/index.css` 完整定義深淺色雙主題）：
  - 背景與表面：`--vm-bg`、`--vm-bg-mesh`（柔和徑向光暈）、`--vm-surface`、`--vm-surface-elevated`、`--vm-surface-muted`、`--vm-surface-tint`
  - 文字與邊框：`--vm-text`、`--vm-text-secondary`、`--vm-text-muted`、`--vm-border`、`--vm-border-strong`
  - 色彩與立體感：`--vm-primary`、`--vm-primary-hover`、`--vm-primary-2`、`--vm-accent-mint`、`--vm-accent-amber`、`--vm-shadow-sm/md/lg/primary`、`--vm-ring`
- **共用元件樣式**：
  - 導覽列／底部列：`.vm-nav-glass`、`.vm-bottom-nav`（毛玻璃＋深淺色陰影，支援 `.theme-simple` 簡約切換）
  - 卡片／彈窗：`.vm-card`、`.vm-card-interactive`、`.vm-card-elevated`、`.vm-modal-surface`
  - 現代質感按鈕：`.vm-btn-primary`（漸層主按鈕＋內光澤與柔和陰影）、`.vm-btn-secondary`（微立體框線按鈕）、`.vm-btn-ghost`
  - 輸入與篩選：`.vm-input`、`.vm-chip`、`.vm-chip-active`
- **克制微互動**（支援 `@media (prefers-reduced-motion: reduce)`）：
  - `animate-vm-fade-up`（頁面／卡片進場）
  - `animate-vm-correct`（測驗答對回饋）
  - `animate-vm-wrong`（測驗答錯回饋）
  - `animate-vm-float`（吉祥物／視覺元素輕柔浮動）
  - 按鈕 hover 上浮與 press `scale(0.97)` 觸感回饋

### 7.2 Nano Banana（Gemini 圖片生成）素材清單
使用 6 個平行 `image-generator`（Nano Banana）子 Agent 生成統一「Soft 3D Matte Clay」風格素材，逐張視覺檢視無文字雜訊／瑕疵後壓縮存於 `public/assets/ui/`（合計 **200,639 bytes ≈ 195.9 KB**）：

| 檔案 | 尺寸 | 檔案大小 | 用途與實際引用位置 |
|---|---|---|---|
| `mascot-logo.png` | 256×256 | 116.3 KB | App 吉祥物（靛紫小貓頭鷹抱空白閃卡）：`index.html`、`Header.tsx`、`LoginView.tsx`、`HomeView.tsx`、`AIAssistantView.tsx`、`FloatingAIAssistant.tsx` |
| `hero-study.jpg` | 768×432 | 17.2 KB | 登入／迎賓學習書桌情境插圖：`LoginView.tsx` |
| `empty-words.jpg` | 440×440 | 12.0 KB | 無單字空狀態（筆記本萌芽葉片＋卡片）：`HomeView.tsx`、`WordListView.tsx` |
| `quiz-complete.jpg` | 440×440 | 13.2 KB | 測驗完成獎盃插圖：`StudyHubView.tsx` |
| `badge-streak.jpg` | 256×256 | 9.0 KB | 連續學習火焰徽章：`HomeView.tsx` |
| `article-cover.jpg` | 860×484 | 28.1 KB | 文章閱讀預設封面插圖：`AIArticleCard.tsx`、`HomeView.tsx` |

### 7.3 修改檔案範圍（介面美化階段）
- `index.html`（字體與 favicon）
- `src/index.css`（設計系統 Token、共用樣式、微互動與 `prefers-reduced-motion`）
- `src/App.tsx`
- `src/components/Header.tsx`
- `src/components/MobileNav.tsx`（手機優先觸控目標加大＋作用中 pill＋safe-area 底部留白）
- `src/components/LoginView.tsx`
- `src/components/HomeView.tsx`（搭配 Bug 修復中已精簡的預設 6 核心模組，強化層級與插圖呈現）
- `src/components/StudyHubView.tsx`
- `src/components/WordListView.tsx`
- `src/components/AIArticleCard.tsx`
- `src/components/SettingsModal.tsx`（完整深淺色套用）
- `src/components/AddWordModal.tsx`
- `src/components/WordDetailModal.tsx`
- `src/components/EditWordModal.tsx`
- `src/components/FloatingAIAssistant.tsx`
- `src/components/AIAssistantView.tsx`

### 7.4 美化前後對照說明
> 本次環境未啟用瀏覽器截圖工具，故未附自動化前後截圖；6 張生成素材已逐張以圖片檢視確認畫質與風格一致性。

- **按鈕與元件質感**：由原本分散的平扁 CSS／預設 border 按鈕，統一升級為具漸層光澤、層次陰影與按壓回饋的 `.vm-btn-*`／`.vm-card*`／`.vm-modal-surface`／`.vm-input`。
- **品牌視覺與空狀態**：由純文字／Icon 佔位升級為統一 3D 黏土風吉祥物 Logo、迎賓 Hero 圖、空單字插圖、測驗完成獎盃、連續學習徽章與文章預設封面，且全部總計不到 200 KB。
- **首頁減法**：預設顯示精簡為 6 個核心模組（`dueReview`、`quickSearch`、`speedQuiz`、`dailyGoal`、`recentWords`、`articleReading`），其餘 9 個收納於「編輯桌面」按需開啟。
- **手機優先與深色模式**：`MobileNav` 加大觸控目標與底部 safe-area，深色模式完整透過 `@custom-variant dark (&:where(.dark, .dark *));` 生效於設定彈窗與全站元件。

### 7.5 美化後重新驗證結果
| 驗證項目 | 結果 |
|---|---|
| `npm run lint` (`tsc --noEmit`) | **通過**（exit code 0） |
| `npm run build` (`vite build`) | **通過**（1.10s，1710 modules，`dist/assets/index-J2voZeZi.css` 199.62 kB，`dist/assets/ui/*` 6 張素材完整複製） |
| 深色模式 CSS 編譯檢查 | **通過**（`:where(.dark)` 出現 **529** 次，`prefers-color-scheme` 出現 **0** 次） |
| 核心邏輯自動化測試（`verify_fixes.ts`） | **18 / 18 全數 PASS**（功能邏輯未被美化改壞） |
| Git 工作區檢查 | 無刪除檔案、無 API key 外洩、無殘留暫存檔；**未對外發布／部署** |
