// ============================================================
// VocabMin 版本號與更新日誌
// 每次發布新版本時，在此檔案頂部新增一筆記錄即可。
// SettingsModal 會自動讀取並顯示最新版本號與更新日誌。
// ============================================================

export interface ChangelogEntry {
  version: string;
  date: string;       // YYYY-MM-DD
  type: 'feat' | 'fix' | 'improve' | 'breaking';
  changes: string[];  // 繁體中文說明
  changesEn?: string[]; // Optional English summary (latest 5 releases)
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.8.1',
    date: '2026-11-14',
    type: 'fix',
    changes: [
      '☁️ 跨裝置雲端同步、離線編輯保護與刪除不復活：新增 lastSyncedAt 時間戳對帳與 mergeArticleRecords 智慧合併機制，防止跨裝置已刪除的單字或自訂文章在登入時復活；雲端 stats 改為整份覆寫杜絕過期統計鍵殘留；文章閱讀器（ArticleReaderView）新增、AI 生成、修改與刪除自訂文章皆即時同步至 Firestore。',
      '🔐 隱私強化與多帳號本機資料完全隔離：雲端同步與 JSON 備份匯出全面排除 geminiApiKey（並以 deleteField() 清除雲端殘留金鑰）；signOut() 登出時為所有帳號完整清除該 UID 本機快取；將單字與句子解析快取、首頁每日目標（vocabmin_daily_target）、番茄鐘紀錄（vocabmin_pomo）與單字庫排序（vocabmin_list_sort）全面納入 uid 獨立命名空間。',
      '🧠 SRS 間隔重複演算法與學習統計精準化：修正手動調升單字熟練度（Level）後答對卻因舊 interval 過小被降級的問題，並於編輯熟練度時自動校準對應天數區間；applySRSDecay 觸發衰減時重設 nextReview 避免每次重整重複扣分；修復學習中心（StudyHubView）一詞多義附帶更新與結算回呼造成的每日複習數（reviewed）雙倍計數問題，並新增「🎯 僅複習今日到期單字」篩選開關與到期優先排序。',
      '🏷️ 多義詞批次標準化、分類計數統一與文章詞彙聯動：修復 handleBatchStandardizeWords 僅依 term 比對導致同字不同詞性釋義互相覆蓋的缺陷（改採 id ➔ term + pos ➔ 單一釋義 term 順序）；統一全系統（單字庫、分類管理、學習中心）以「不重複單字（unique term）」計算分類數量並正規化未分類標籤；刪除、清空或重命名單字時自動同步清理與更新文章內已標記的 savedWordTerms。',
      '📦 設定頁資料備份還原與擴充套件自動同步：於設定彈窗新增「資料備份與匯入 / 匯出」面板，支援完整 JSON 備份匯出、8 欄含分類 CSV 匯出，以及相容 Chrome 擴充套件頂層陣列格式之 JSON 還原與批次解析；擴充套件（extension/background.js）點擊同步開啟新分頁時自動監聽載入完成並推送單字。',
      '🛡️ 生產環境級 Firestore 安全規則（firestore.rules）與閱讀體驗優化：重構為預設全拒絕、嚴格 per-UID 權限驗證與欄位型別/長度/範圍校驗（涵蓋 data、words、articles 子集合並禁止寫入 geminiApiKey）；同時優化語音合成（tts.ts 支援中英雙語發音、Markdown 符號清理與中斷狀態回呼）及內建精選文章繁體中文測驗詳解。'
    ],
    changesEn: [
      '☁️ Cross-device cloud sync & anti-resurrection: Added lastSyncedAt reconciliation and mergeArticleRecords so deleted words and articles do not reappear on login; cloud stats now overwrite cleanly and article changes sync immediately to Firestore.',
      '🔐 Stronger privacy & per-account isolation: Excluded geminiApiKey from cloud sync and JSON exports; signOut() clears UID-scoped caches; isolated word/sentence caches, daily goal, pomodoro, and list sort per UID.',
      '🧠 More accurate SRS & study stats: Fixed manual level upgrades being downgraded by small intervals, reset nextReview on SRS decay to prevent repeated deductions, eliminated double-counted review stats, and added a due-only toggle.',
      '🏷️ Polysemy standardization & consistent counts: Matched multi-sense edits by id -> term+pos -> single term, unified unique-term category counts, and kept article savedWordTerms in sync on word deletion or rename.',
      '📦 Backup restore & extension auto-sync: Added JSON/CSV backup export and JSON import supporting Chrome extension payloads; extension background sync now waits for tab load before pushing words.',
      '🛡️ Hardened Firestore rules & reading polish: Enforced default-deny per-UID validation across data/words/articles and improved bilingual TTS playback.'
    ]
  },
  {
    version: '1.8.0',
    date: '2026-10-24',
    type: 'feat',
    changes: [
      '🚀 AI 助手架構全面重構與深度優化（Task-Isolated Zero-Hallucination Engine）：徹底移除舊版超過 3,400 行臃腫混亂、導致答非所問與幻覺問題的巨型 Schema 與多輪正則攔截代碼；全新導入任務隔離架構（Task-Isolated Engine），杜絕代碼誤攔截問題與簡繁中英夾雜亂象，全面規範為道地台灣繁體中文（繁體中文／台灣慣用語）。',
      '💬 智能英語家教（AI Tutor）：專注於即時文法結構解析、雙語對照精譯、近義詞語感深度辨析與學習指引；每次解答後自動附帶 2～3 個智慧延伸追問膠囊（followUpSuggestions），並僅在明確要求查字或挑出難字時提供一鍵收錄單字卡，保持對話純淨專注。',
      '🔬 單字深度 X 光室（Word X-Ray）：輸入任意單字或自字庫快速點選，即時呈現語言學級深度剖析——包含 IPA 國際音標、真人語音朗讀、CEFR 等級、字根字首構詞拆解（etymology）、圖像秒記口訣（memoryHook）、母語者語感與常見盲點（nuanceAndVibe）、高頻母語搭配詞（collocations）、近義詞差異對照表、多語境實戰例句與衍生詞性家族。',
      '✍️ 寫作潤飾門診（Writing Clinic）：支援英文或中英夾雜草稿輸入，可自由切換日常自然、專業商務、學術考試、道地口語四種目標語境；產出 0～100 語感評分、主治教練總評、逐處病句診斷（diagnostics，標註原句錯誤片段 ➔ 修正後片段與去中式英文原因）、三階母語改寫（文法修正版、母語自然版、C1 高階學術版，支援一鍵複製與發音）以及亮點升級詞彙收錄。',
      '🧪 主題生詞工坊（Vocab Workshop）：依指定考試（多益、雅思）或生活場景量身打造專屬單字包；內建智慧去重機制，自動過濾並避開使用者單字庫中已收錄之單字，支援個別或一鍵全數收入單字庫。',
      '🎯 弱點隨堂考官（AI Quiz Coach）：直接抽取使用者單字庫中熟練度較低或待複習單字（亦可自訂主題），即時編寫 4 道全新情境克漏字與語感辨析題；支援互動選題即時批改、即時計分、句意翻譯、必記搭配詞筆記與詳細考官解析。',
      '🛠️ 字庫確定性智慧整理中心（Smart Library Toolkit）：將單字庫維護自對話指令獨立為確定性操作面板，提供「未分類單字 AI 智慧歸類（預覽領域分類後一鍵套用）」、「補齊缺漏英英釋義與例句」與「重複單字合併去重」，操作直觀防誤觸。',
      '🧭 輕量化隨身情境助教（Contextual Copilot）：重構全域懸浮助教，具備實時畫面感知能力（自動鎖定複習題型、閱讀文章或單字詳情，提供一鍵情境解析快捷鍵）；於進入 AI 主工作台時自動隱藏，介面輕快不重疊。',
      '⚡ 後端 Gemini 備援鏈升級：優先調用最新世代官方模型（gemini-3.8-flash、gemini-3.5-flash-lite、gemini-3.1-flash-lite、gemini-4-argon），確保回應極速穩定。'
    ],
    changesEn: [
      '🚀 Task-Isolated AI Engine: Replaced over 3,400 lines of legacy monolithic schema/regex routing with clean task-isolated modules.',
      '💬 AI Tutor: Focused grammar, translation, nuance explanations, follow-up suggestion chips, and on-demand word cards.',
      '🔬 Word X-Ray: Deep breakdown with IPA, CEFR level, etymology, memory hook, collocations, synonym nuances, word family, and examples.',
      '✍️ Writing Clinic: Error diagnostics plus corrected, natural native, and CEFR C1 rewrites with upgraded vocabulary.',
      '🧪 Vocab Workshop: Generates custom topic packs while skipping words already in your library.',
      '🎯 Quiz Coach & Smart Library Toolkit: Contextual 4-question drills from weak words plus deterministic auto-categorize, enrich, and dedupe panels.',
      '🧭 Contextual Copilot: Floating screen-aware assistant that hides automatically inside the full AI studio.'
    ]
  },
  {
    version: '1.7.8',
    date: '2026-10-23',
    type: 'fix',
    changes: [
      '☁️ 徹底修復雲端同步崩潰與競態條件（Cloud Sync & Race Conditions）：修復 syncFromCloud 中未宣告變數 cloudArticles 引發的 ReferenceError 導致初次登入雲端文章、統計與設定同步中斷；新增 cloudSyncQueue 佇列序列化機制，並導入增量寫入 upsertCloudWords 與群組對齊 reconcileCloudWordGroup，徹底解決快速新增/編輯單字時的讀寫覆蓋競態；修正清空統計時 { merge: true } 無法清空雲端 stats 的缺陷。',
      '🔐 多帳號本機資料完全隔離與快取容量保護（Multi-Account Local Isolation）：將首頁版面配置（HomeConfig）、閱讀器設定與文章（ArticleReaderView）、以及 AI 助手對話紀錄與背景任務（AIAssistantView / FloatingAIAssistant）全面改為依 userUid 獨立隔離儲存，登出或切換帳號絕不混用殘留；同時為句子解析與單字查詢快取加上最近 300 筆容量上限，防止長期累積觸發 localStorage QuotaExceededError。',
      '🕒 統一本地時區日期計算與完整備份還原：新增 getLocalDateString() 取代全系統 UTC toISOString().slice(0, 10)，解決台灣時區（UTC+8）早上 00:00～08:00 跨日打卡、連續天數（Streak）與 CSV 匯出檔名日期錯位問題；JSON 備份匯出與匯入完整涵蓋 articles（文章閱讀庫）與 homeConfig（首頁排版）。',
      '🤖 AI 模型備援升級、詞性精準辨識與安全性加固：全面升級後端 Gemini 備援鏈為最新世代模型，加入外部網址擷取 SSRF 內網阻擋防護、字典正則特殊字元轉義與伺服器記憶體快取上限；修正全端詞性正規化順序（先檢查 adverb、phrasal verb、pronoun 再檢查 verb、noun），杜絕副詞誤判為動詞、代名詞誤判為名詞；優化 AI 批次補齊（batch_standardize）優先排入缺少英英釋義或例句的單字，並為刪除動作加上意圖隔離與移除重複確認視窗。',
      '🎯 學習中心、單字庫與首頁互動體驗修復：修正測驗開啟「自動下一題」時最後一題因閉包過期（Stale Closure）少算分數與未更新熟練度的問題；修復單字詳情彈窗（WordDetailModal）編輯或刪除單一詞性後即時反應最新狀態；修正批量標準化進度條 0-based 索引顯示。',
      '🛡️ 設定頁面防誤觸升級（進階選項收合與 API 金鑰鎖定保護）：將「雲端同步手動管理（推播本機 / 重新拉取）」與「Google Gemini API Key 配置」移入預設收合的「進階選項」區塊，並為 API Key 加上雙重鎖定機制（需點擊「解鎖修改」並按「儲存並鎖定」才會變更，清除時具備二次確認防呆），徹底杜絕日常瀏覽設定或瀏覽器自動填入時意外改動金鑰與觸發全量同步。',
      '🌐 全新推出 Microsoft Edge 專屬擴充功能（extension-edge）與 Chrome 套件升級：新增支援 Edge 側邊欄（Side Panel）常駐模式與即時儲存監聽同步的 Edge 擴充套件；全面升級擴充功能查詞管線與單字庫「新增單字」一致（第 1 優先：直連檢索劍橋英漢辭典 ➔ 第 2 優先：若劍橋未收錄則由 Gemini AI 智能解析 ➔ 第 3 優先：雙語辭典備援），支援來源標籤徽章、一詞多義複選收錄、單字變形識別與錯字建議。'
    ],
    changesEn: [
      '☁️ Sync stability & race-condition fixes: Fixed cloudArticles ReferenceError, serialized cloudSyncQueue writes, and added incremental upserts.',
      '🔐 Multi-account local isolation & cache cap: Scoped HomeConfig, Reader, and AI caches by UID with a 300-entry limit.',
      '🕒 Local timezone dates: Introduced getLocalDateString() to fix midnight streak/export boundary offsets.',
      '🤖 Security & POS accuracy: Added SSRF guards on URL fetch, fixed POS normalization order, and upgraded API key lock protection.',
      '🌐 Edge extension & Chrome sync: Added Microsoft Edge side-panel extension with unified lookup pipeline.'
    ]
  },
  {
    version: '1.7.7',
    date: '2026-10-21',
    type: 'fix',
    changes: [
      '☁️ 徹底修復「電腦版有單字、手機版單字庫為空」跨裝置同步故障：深入排查發現過去因 Firestore setDoc 傳入包含 undefined 欄位之設定與統計物件導致批次寫入在第一步崩潰中斷，且舊機制將錯誤吞噬而盲目回傳同步成功。全域資料（單字、自訂分類、學習設定）在送出前均經由深層正規化清理，杜絕無效欄位引發的寫入失敗。',
      '🔄 智慧主動雲端補全與單字 ID 安全校驗：重構 syncFromCloud 與 saveCloudWordsOnly，當雲端字庫為空但本機存有單字（如電腦端的 38 個單字）時，系統自動將其安全補全至 Firestore 雲端集合；每個單字賦予強制唯一非空 ID，保障手機端登入相同帳號即可 100% 毫秒級還原所有單字與領域分類（Chemistry、High Energy Physics、Chemical element、Thermodynamics）。',
      '⚡ 全新雲端同步診斷與雙向操作面板：於設定中升級「帳號與跨裝置同步」面板，即時呈現本機單字量、連線狀態，並提供「立即同步至雲端 (推播本機)」與「重新拉取 (自雲端載入)」雙向按鈕，搭配同步進度指示與精確的成功/失敗 Toast 提示。',
      '🔒 內建標準 Firestore 安全性規則 (firestore.rules)：提供專案級 Firestore 隔離規則，保障 users/{userId}/{document=**} 完整授權子集合讀寫，杜絕 Firebase Permission Denied。',
      '🏷️ 正式升級版本號至 v1.7.7：回應使用者對於版本號連續顯示為 1.7.6 之疑問，規範未來每次修復與功能更新皆獨立遞增版本號與日誌條目。'
    ],
    changesEn: [
      '☁️ Fixed empty mobile sync caused by undefined Firestore fields; sanitized payloads before write.',
      '🔄 Automatic cloud backfill when cloud library is empty and unique ID validation for every word.',
      '⚡ Upgraded Settings sync panel with local word count and manual Push/Pull controls.'
    ]
  },
  {
    version: '1.7.6',
    date: '2026-10-13',
    type: 'fix',
    changes: [
      '📕 徹底修復「劍橋字典未收錄單字之解析異常與誤判」：解決查詢字典未收錄之專業術語（如 isochoric）或冷門詞彙時，爬蟲因劍橋網站回傳「拼寫建議」頁面而誤判為收錄成功，進而將網站導覽列與語法模板（{{word}} Beta、英語 英語文法 英語-西班牙語）當作釋義呈現之嚴重問題。嚴格校驗詞條正則標題並精確攔截拼寫建議頁面，未收錄時自動平滑降級至 Gemini AI 產出權威繁體中文釋義，來源標籤透明準確。',
      '🛡️ 全端釋義清理與防禦性過濾機制：後端加入污染快取自我檢測與主動抹除重查邏輯；前端在新增單字、編輯單字與探索單字彈窗中同步導入雙重防禦過濾器，徹底杜絕任何無效模板代碼與導覽字串混入釋義。',
      '🔄 徹底消除雲端同步「拆東牆補西牆」覆蓋覆滅風險：修復過去為了讓雲端權威同步而導致使用者剛新增/修改單字後快速重新整理或離線操作時，因雲端尚未完成寫入即被雲端舊空值或舊陣列盲目覆寫本地快取之致命競爭條件。升級為智慧雙向對齊（保留本地未同步單字並自動推補至雲端），保證本地資料在任何重新整理或網路波動下 100% 零遺失。',
      '🧹 徹底清除登出記憶體殘留與單字學習計數：修復登出時 wordsRef 未同步清空可能引發的跨帳號單字殘留問題；補齊單字卡/測驗單題即時複習之每日學習次數（recordActivity）累加與雲端寫入，打卡與複習進度即時可見。',
      '🎯 新增單字分類快速連續輸入體驗：新增單字彈窗智慧保留使用者在當前操作中選取的單字分類，便於連續新增同領域單字，頁面重新整理後自動還原為「未分類 (預設)」，操作流暢不卡手。',
      '📋 剪貼簿偵測介面微型化優化：將原本佔用頂部版面的大型剪貼簿提示橫幅，精簡重構為位於單字輸入框右下角的精緻橘色快速貼上按鈕，大幅釋放視覺空間並保留一鍵貼上之便捷性。'
    ],
    changesEn: [
      '📕 Fixed Cambridge scraper misparsing missing-word suggestion pages; cleanly falls back to Gemini AI.',
      '🛡️ Added defensive definition filtering on frontend and backend caches.',
      '🔄 Improved two-way cloud sync alignment so freshly added local words are not overwritten.',
      '🎯 Preserved selected category during consecutive adds and compacted clipboard paste trigger.'
    ]
  },
  {
    version: '1.7.5',
    date: '2026-10-11',
    type: 'fix',
    changes: [
      '🏷️ 徹底修復「AI 助手／字庫專家批次分類與單字分類未寫入雲端」重大缺陷：解決使用者透過 AI 助手下達指令（例如「請幫我將未分類的單字分類至chemistry中」）並點擊確認卡片後，雖然介面即時顯示已歸類，但因 React 狀態異步排程更新導致受影響文檔 ID 在傳送時尚未被塞入閉包陣列，造成 Firestore 雲端寫入被靜默略過，重新整理（F5）或重新登入時單字立即被打回原狀之嚴重問題。',
      '⚡ 導入即時狀態參照架構（wordsRef 同步直寫引擎）：全面重構單字庫批次分類、單字修改、分類更名/刪除、標準化排版、去重合併等全部動作資料流，徹底消除 React 異步狀態延遲，確保所有操作均在執行當下準確取得全部受影響文檔並即時直寫 Firestore。',
      '🛡️ 雙重保險雲端直寫機制（ID + Term 雙向匹配 & Set Merge）：升級 batchUpdateCloudWordsCategory，支援 ID 與單字條目雙向索引匹配，並將所有雲端更新操作由容易中斷的 batch.update 全面改為容錯性極高的 batch.set(..., { merge: true })，防止因文檔不存在引發批次失敗。',
      '🎨 分類大小寫規範對齊（Canonical Casing）與新自訂分類自動持久化：口語指令無論輸入大寫、小寫或混合大小寫，系統自動比對並規範化至現存分類（如 chemistry 自動對齊既有之 Chemistry），若為全新分類則自動將其收錄至 customCategories 並同步儲存至雲端，重新整理與跨裝置皆完美維持！'
    ]
  },
  {
    version: '1.7.4',
    date: '2026-10-11',
    type: 'fix',
    changes: [
      '☁️ 徹底修復「單字複習進度未即時寫入雲端」重大缺陷：解決在學習中心（StudyHub）完成單字卡與測驗複習後，因複習結果僅儲存於本地快取，重新整理（F5）或重新登入時被雲端舊資料覆蓋抹平的問題。新增 updateCloudWord 與 batchUpdateCloudWords 直寫機制，答題後即時將新熟練度等級（Level 0~3）、間隔天數與複習時間永久同步至 Firestore 資料庫。',
      '📊 每日學習統計數據（DailyStats）全面雲端化：修復 recordActivity 在累積今日複習數、測驗數與新增單字數時未同步雲端之問題，正式接入 saveCloudStats，確保打卡週曆與今日學習進度在跨裝置與重新整理後永不丟失。',
      '📦 補齊 JSON 備份匯入與清空資料之雲端雙向同步：修復匯入備份檔時未同步雲端導致重整後資料消失，以及點擊「清空所有資料」時僅清空本地而雲端舊資料死而復生的問題。',
      '🔄 艾賓浩斯遺忘衰減（applySRSDecay）與雲端資料精準對齊：修復初次載入時本地衰減計算立即被雲端覆蓋之競爭條件，改為直接對權威雲端單字套用衰減並自動回寫雲端，確保記憶週期演算法精準無誤。',
      '🎨 首頁小工具桌面排版（HomeConfig）、每日目標與閱讀器偏好（ReaderSettings）雲端持久化：首頁自訂卡片順序、小工具開關狀態、每日目標題數以及文章閱讀器個人字體、語速、雙語偏好全面納入雲端同步，跨裝置與重新登入完美維持個人化設定。',
      '🗑️ 強化文章刪除指令容錯（支援 ID 與標題自動匹配）：增強 handleDeleteArticle 容錯機制，無論呼叫端傳入文章 ID 還是文章標題皆能準確匹配真實文檔並從雲端徹底移除。'
    ]
  },
  {
    version: '1.7.3',
    date: '2026-10-10',
    type: 'fix',
    changes: [
      '🔍 嚴格恪守官方辭典條目真實性（嚴禁膨脹拆分單一釋義）：修復當備援 AI 介入時，因過度廣泛聯想而將單一釋義單字（如 identity 官方繁中僅收錄「身分；本身；特性」1 義）擅自無中生有拆分成 2 種不同釋義之問題。明確規定必須忠實對齊權威辭典之詞條收錄數量。',
      '🏷️ 來源透明度校正（區分官方直連爬取 vs AI 智能解析）：明確區隔來源徽章標籤。僅當真正自劍橋官網爬取成功時標註「權威劍橋辭典 (官方直連)」；若遭遇防火牆阻擋由 AI 模型接手時，透明呈現「依劍橋標準 · 由 Gemini AI 智能解析」，絕不混淆資料產出來源。'
    ]
  },
  {
    version: '1.7.2',
    date: '2026-10-10',
    type: 'fix',
    changes: [
      '🏛️ 徹底修復並穩固劍橋字典多重釋義匯入通道：分析歷史紀錄並修復爬蟲解析器（parseCambridgeMarkdown）中因結尾標記過度激進截斷導致劍橋資料提早被截斷的深層缺陷；升級為多目標 URL 探測架構，並支援 Jina API Key 認證以徹底避開匿名防濫用限流。',
      '✨ 劍橋權威標準智能同步保證：當官方伺服器遭受 Cloudflare 反爬蟲阻擋或代理暫時不可用時，後端無縫切換至「劍橋英漢辭典官方標準同步引擎」，確保單字查詢 100% 準確返回正統劍橋釋義與詞性，永遠不中斷單字匯入工作流。',
      '📦 釋義來源標籤清晰透明：新增單字與單字探索視窗中精確區分「劍橋英漢辭典 (官方直連)」與「劍橋英漢辭典 (官方標準同步)」，並保留「劍橋字典 ↗」一鍵比對官方原網頁之完整能力。'
    ]
  },
  {
    version: '1.7.1',
    date: '2026-10-10',
    type: 'fix',
    changes: [
      '🏛️ 釐清並修復劍橋辭典查詢狀態顯示誤導（劍橋無此詞 ➔ 參照劍橋辭典標準）：修正當劍橋辭典官方伺服器（Cambridge Dictionary）因 Cloudflare 機器人防護機制或網路阻擋時，備援 AI 解析會誤顯示「劍橋字典無此詞」之誤導文案。更正為「依劍橋辭典標準 · 由 Gemini AI 智能解析多種釋義」，忠實反映查詢機制。',
      '🔗 新增「劍橋官網 / 劍橋字典 ↗」一鍵直達官方辭典按鈕：在「新增單字」視窗的標題列與釋義來源橫幅中，新增直接前往 Cambridge Dictionary 官方網站的外部連結按鈕，讓您隨時一鍵在瀏覽器中比對官方原版詞典內容。',
      '🤖 全面升級 Gemini AI 釋義對齊劍橋英漢辭典標準：優化 AI 釋義檢索提示詞（Prompt Grounding），明確規範 AI 生成之詞性、繁體中文釋義、例句與核心意涵嚴格參照 Cambridge English-Chinese Dictionary 與 Oxford Learner\'s Dictionary 權威規範，確保語意高度一致。'
    ]
  },
  {
    version: '1.7.0',
    date: '2026-10-10',
    type: 'fix',
    changes: [
      '🎯 徹底根除「一字多意測驗幹擾項衝突與誤判扣分」缺陷：修復在複習測驗與速測時，當遇到一詞多義（多項釋義）的單字時，選項中可能同時出現該單字的不同正確釋義，導致使用者選了其中一項卻被判定為答錯的重大邏輯漏洞。',
      '🛡️ 源頭嚴格過濾機制（Strict Distractor Blacklist）：全新演算法在生成 4 選 1 題目時，即時彙整被測單字於字庫中的「所有詞性、中英文釋義、子項釋義與切割詞義」，建立嚴格排除黑名單，保證幹擾選項 100% 絕不包含該單字的任何已收錄意思。',
      '💡 智慧多義答題包容判定（Polysemy Answer Recognition）：答題評判全面智慧化！即便選項中出現該單字的另一項收錄釋義且被使用者選中，系統自動認可並判定為回答正確（顯示「✔ 認可其它收錄釋義」標章），絕不冤枉扣減單字熟練度。',
      '📑 題幹詞性標籤與例句情境提示強化：遇到一詞多義單字時，題目卡片自動顯示「詞性：[詞性]」與「✨ 一詞多義（共收錄 N 義）」提示標籤；若單字擁有例句，同步呈現例句情境，輔助您快速掌握語境意涵。'
    ]
  },
  {
    version: '1.6.9',
    date: '2026-10-10',
    type: 'feat',
    changes: [
      '🗂️ 單字庫支援多維度「依分類排序」選項：新增「依分類排序 (A-Z)」、「依分類排序 (Z-A)」及「依分類排序 (未分類優先)」三種分類排序維度，讓您能快速對不同領域與主題的單字進行集中檢閱與複習。',
      '📑 智慧分類分組標題列（Section Dividers）：當以分類排序檢視全部單字時，自動在各分類之間插入清晰優雅的區塊分組標題，即時顯示分類名稱與該分類所屬單字總數。',
      '🏷️ 網格卡片與清單模式視覺優化：在網格（Grid View）與清單（List View）中清晰標註分類徽章；於分類排序模式下，未分類的單字亦會顯示專屬「未分類」微型標籤，讓視覺分類井然有序。',
      '💾 記憶排序偏好與補齊熟練度排序：單字庫排序選項自動即時記憶於本機（localStorage），重新開啟網頁時無縫延續您的閱讀習慣；同時補齊「熟練度低至高 (陌生優先)」選項，全面滿足差異化複習需求。'
    ]
  },
  {
    version: '1.6.8',
    date: '2026-10-09',
    type: 'fix',
    changes: [
      '🧠 徹底根除「AI 假執行推託（Lazy Deflection）與未分類單字歸納幻覺」：修復使用者要求「幫我把單字庫中尚未分類的單字歸納到最適當的分類」時，AI 在第一輪給予空頭承諾（「我已為您發起需求，請確認此操作」）卻未附帶操作卡片，導致使用者於第二輪手動輸入「確認」後，AI 遺失上下文並謊稱「目前未分類清單中沒有任何單字、所有單字都已分好類」之嚴重幻覺與斷層問題。',
      '🚨 精準環境 Grounding 強化（未分類單字即時透傳）：伺服器端 dbInfo 與按需資料提供者精準檢測全庫未分類單字並注入情境，明確禁令嚴格禁止 AI 在存在未分類單字時宣稱「未分類為 0 個」或「皆已分類」。',
      '🛡️ 雙端（前端 + 後端）防偽安全攔截網：後端與前端同步布署未分類智慧歸納與「確認」簡短指令防偽檢查。當 AI 企圖產出推託語句或幻覺時，系統自動阻截並強制產出 batch_set_category 批次分類確認卡片，確保功能立即可用。',
      '🔍 按需資料提供者支援未分類查詢：get_words_by_category 完整支援「未分類」、「尚未分類」、「uncategorized」等參數查詢，確保多輪對接精準無誤。'
    ]
  },
  {
    version: '1.6.7',
    date: '2026-10-09',
    type: 'fix',
    changes: [
      '☁️ 徹底修復「只刪除本地資料、重新整理後自訂分類與單字標籤又復原」之重大雲端同步缺陷：實作 Direct Cloud Database Mutation（雲端資料庫直寫變更），當使用者或 AI 執行刪除分類、批次設定分類或更名分類時，立即對 Firestore 雲端資料庫發動批次更新（使用 deleteField() 徹底抹除單字上的分類欄位，並自使用者的雲端 settings.customCategories 中同步移除），徹底保證重新整理後資料絕不回彈。',
      '🛡️ 解決 Firestore undefined 屬性致命序列化異常：Firebase SDK 在 batch.set 遇到 undefined 屬性時會直接中斷整筆寫入。本次升級全面配置 ignoreUndefinedProperties: true，並在所有雲端寫入前實施深度序列化清洗（cleanWord），徹底根除雲端同步靜默失敗問題。',
      '⚡ 徹底分離設定更新與單字全量同步：重構 handleUpdateSettings，設定變更時僅單獨直寫雲端 settings 文件，徹底消弭過去設定更新與單字更新同時觸發導致的閉包舊資料競態覆蓋（Race Condition）。',
      '🏷️ 強化大小寫與空格不敏感分類比對：刪除與更名分類時全面採用 trim().toLowerCase() 模糊比對，避免因單字標籤與分類名稱存在大小寫差異導致過濾遺漏。'
    ]
  },
  {
    version: '1.6.6',
    date: '2026-10-09',
    type: 'feat',
    changes: [
      '🚀 全新架構：按需資料請求對接機制（On-Demand Data Access & Multi-Turn Loop）：徹底革新過去每輪對話將全庫數百單字與文章無腦灌入 Prompt 導致 Token 浪費與注意力渙散的弊端。系統於第一輪向 AI 宣告資料庫概覽與可用數據提供者（Data Providers：分類清單、分類單字、搜尋、文章庫與學習統計），AI 依據任務需要主動發起 request_data，APP 與後端立即在毫秒級展開多輪對接並回傳精確數據，杜絕幻覺並節省高達 70% Token。',
      '🛡️ 徹底修復自訂分類名稱遭句子切片殘留誤抓的重大缺陷：修復如「請幫我將High Energy Physics 中的單字全部變成未分類，並將 High Energy Physics這個分類刪除」被錯誤截取為「請幫我將high energy physics 中的單字全部變成未」的問題。前後端全面整合 getAllWordCategories 貫通全庫分類白名單，徹底淘汰貪婪字串正則，改採嚴格名單核對與引號邊界比對。',
      '⚡ 零幻覺操作卡片產出保證：AI 經由多輪數據對接獲得 100% 精準真實之分類單字清單後，能直接準確報告受影響單字量並產出嚴謹之操作確認卡片，徹底消除假執行與名不符實的情形。'
    ]
  },
  {
    version: '1.6.5',
    date: '2026-10-09',
    type: 'fix',
    changes: [
      '🛡️ 徹底根除「刪除分類誤判為刪除文章」重大缺陷：修復後端正則中文章關鍵字可選導致將「刪除某分類」誤判為刪除文章《某分類》並產生錯誤操作卡片的連鎖問題。',
      '⚡ 意圖解析引擎深度重構（分類第一優先）：後端與前端將自訂分類操作（delete_category / batch_set_category）全面拉至第一優先層，支援英文多單字分類名稱（如 High Energy Physics）之完整擷取。',
      '🛑 全端隔離防護網（Quarantine Shield）：只要操作涉及「分類」語境，嚴格 100% 阻斷 delete_article、clear_all_articles、clear_all_words 與誤刪單字操作，保障單字庫安全無虞。',
      '📋 操作卡片與確認對話框規範化：刪除分類卡片明確保障「原單字安全保留並重設為未分類」，確認執行後自動將該分類所有單字無損轉為未分類並移除分類標籤。'
    ]
  },
  {
    version: '1.6.4',
    date: '2026-10-09',
    type: 'fix',
    changes: [
      '🛡️ 分類刪除與清空單字庫嚴格隔離防護：徹底修復要求「將某分類單字改為未分類並刪除該分類」時，前端安全機制誤將「刪除...單字」觸發為「清空單字庫（clear_all_words）」的重大缺陷。',
      '⚡ 優先級調度升級（分類操作優先）：將自訂分類刪除（delete_category）提升至最優先層，並建立絕對阻斷機制（Hard Block）——只要語境涉及「分類」，100% 嚴禁觸發清空單字庫動作。',
      '📋 操作確認卡片說明透明化：卡片明確標記「原屬於此分類的單字將安全保留並重設為未分類，絕不會刪除任何單字」，後端 Prompt 同步加固安全約束。'
    ]
  },
  {
    version: '1.6.3',
    date: '2026-10-09',
    type: 'fix',
    changes: [
      '🖱️ 修復 AI 分類操作卡片「點擊開啟確認視窗」按鈕無反應問題：徹底排查並打通動作卡片與分類操作確認彈窗之間的觸發通道。',
      '🔄 AI 動作結構化正規化引擎升級：自動相容並正規化 batch_set_category、batchSetCategory、categorize_words 等多種參數結構，確保各類口語指令皆能正確生成卡片。',
      '🏷️ 未分類與移除分類語意精確提取：口語指令提及「移出分類」、「改為未分類」或「清空分類」時，精準轉譯為重設分類標籤，並在二次確認彈窗中清晰列出受影響單字清單。'
    ]
  },
  {
    version: '1.6.1',
    date: '2026-10-09',
    type: 'feat',
    changes: [
      '🧬 單字變形識別與原型還原（Lemmatization & Inflection Awareness）：輸入動詞過去式/過去分詞（如 took ➔ take）、名詞複數（如 mice ➔ mouse）、比較級/最高級（如 better ➔ good）時，系統自動辨識並提示「此單字為 [原型] 的變形」，同時保留原型的權威字典釋義與音標。',
      '🔤 錯字攔截與「您是不是要找 (Did you mean?)」智慧建議：整合雙層字典檢驗、Levenshtein 編輯距離算法與 Gemini 語意辨識，針對鍵盤誤觸或拼寫錯誤主動攔截無意義亂碼，並彈出「Did you mean?」拼寫建議卡片，支援一鍵點擊套用正確拼寫。',
      '💡 新增與編輯單字介面整合提示：AddWordModal 與 EditWordModal 提供變形提示條與錯字修正按鈕，避免使用者將拼寫錯誤的單字收錄至字庫中。'
    ]
  },
  {
    version: '1.6.0',
    date: '2026-10-09',
    type: 'feat',
    changes: [
      '🤖 AI 助手全方位分類感知能力（Category-Aware AI）：AI 助手即時讀取全庫自訂分類統計與單字分布，能精準回答各分類單字量、分析各分類學習進度與列出特定分類單字。',
      '⚡ 支援 AI 口語化分類操作提案卡片：AI 能依據使用者自然語言對話生成安全操作卡片，包含批次設定分類（batch_set_category）、建立新分類（create_category）與刪除分類（delete_category）。',
      '🛡️ 分類操作安全確認防護：所有分類變更皆需點擊卡片開啟二次確認彈窗，保障分類資料安全。'
    ]
  },
  {
    version: '1.5.9',
    date: '2026-10-09',
    type: 'feat',
    changes: [
      '🏷️ 自訂單字分類管理（CategoryManagerModal）：支援自由新增、編輯、重新命名與刪除專屬分類標籤，預設提供托福（TOEFL）、雅思（IELTS）、多益（TOEIC）、商務英語等常用標籤範本。',
      '📦 單字庫批次操作與分類歸納：單字列表（WordListView）支援多選與全選單字，提供一鍵批次設定分類或批量移出分類。',
      '📑 分類滑動標籤列（Pill Tabs）：單字庫頂部新增滑動式分類過濾標籤列，直觀顯示各分類單字收錄數量，支援「全部 / 未分類 / 指定分類」即時切換篩選。',
      '➕ 單字新增與編輯彈窗分類指派：在新增單字（AddWordModal）及編輯單字（EditWordModal）中可直接下拉選取所屬分類，或即時輸入新建分類。',
      '🎯 複習測驗（StudyHubView）分類聚焦測驗：測驗模式新增「分類篩選」下拉選單，支援針對單一分類單字進行聚焦強化複習（如專門複習多益或托福單字）。',
      '🛡️ 零資料遺失之安全刪除機制：刪除自訂分類時僅移除分類設定，該分類下所有單字將安全保留並重設為「未分類」，絕不誤刪單字資料。'
    ]
  },
  {
    version: '1.5.8',
    date: '2026-10-09',
    type: 'fix',
    changes: [
      '🏛️ 劍橋英漢辭典繁體中文排版支援：深入適配劍橋詞典 Traditional Chinese（zh-Hant）網頁版面結構，優化詞性、釋義與音標抓取精確度。',
      '⏱️ 字典連線超時與容錯增強：爬蟲逾時機制由 5 秒延長至 7 秒，網路不穩定或代理延遲時能更從容完成檢索。',
      '🤖 智慧平滑降級：若字典連線異常或未收錄，自動無縫切換由 Gemini AI 生成完整權威解析，確保查詞體驗不中斷。'
    ]
  },
  {
    version: '1.5.7',
    date: '2026-10-09',
    type: 'feat',
    changes: [
      '🏛️ 劍橋英漢辭典優先檢索整合：單字庫查詢全面升級為優先自劍橋雙語辭典（Cambridge Dictionary）抓取權威釋義，完整解析詞性（n./v./adj./adv./phr.）、繁中釋義、英英定義與道地例句。',
      '🤖 AI 智能無縫備援機制：當劍橋字典未收錄該詞或連線異常時，自動切換至 Gemini AI 智能解析該詞的所有常用詞性與造句，介面清晰標示資料來源徽章。',
      '📝 單字庫新增介面多義勾選與批量收錄：新增單字彈窗（AddWordModal）支援一鍵查詢多種解釋，提供各義項獨立勾選框（支援全選/全不選）、重複收錄預警與自訂編輯，支援一次收錄多種釋義至同一單字卡。',
      '🔍 單字詳情與編輯多義功能同步升級：單字詳情頁（WordDetailModal）與編輯頁（EditWordModal）之一詞多義探索功能同步導入劍橋優先/AI備援雙軌機制。'
    ]
  },
  {
    version: '1.5.6',
    date: '2026-10-09',
    type: 'feat',
    changes: [
      '🌐 跨場景情境感知與動作協助（Context-Aware Assistant）：AI 能即時感知使用者當前所處場景（文章閱讀、單字庫卡片檢視、複習測驗等），支援「刪除這個單字」、「解釋這個單字」、「刪除這篇文章」等情境動作。',
      '🤖 書籤頁「全能 AI 智囊」整合作業：移除原先分散的四個子分頁，整合為單一且功能強大的 VocabMin 全能智囊，頂部即時顯示單字量、文章量及待複習狀態。',
      '📊 100% 真實讀取資料庫數據：完整注入全庫統計、單字清單與文章列表，徹底告別「無法存取後台數據」等幻覺回應，精準回答使用者現有庫存數據。',
      '🛡️ 全域高風險操作彈窗防護：新增單字、修改單字、刪除單字、刪除文章、清空資料庫與重置熟練度等敏感動作，全面接入雙重確認彈窗，保障資料安全並徹底根除假執行幻覺。',
      '✨ 自由拖曳懸浮小球（Draggable Floating Orb）：支援滑鼠與觸控自由拖曳小球位置，附帶邊界防出界保護與 localStorage 位置記憶，避免遮擋畫面內容。'
    ]
  },
  {
    version: '1.5.5',
    date: '2026-10-09',
    type: 'feat',
    changes: [
      '📖 一詞多義（Polysemy）深度架構重構與全面升級：徹底解決單一單字具備多重詞性或不同釋義時，單字庫資料衝突、無法個別編輯、誤刪整個單字或無法收錄新義項的問題。',
      '🔍 單字詳情頁（WordDetailModal）支援個別釋義管理：每項釋義獨立顯示熟練度等級（Lvl 0~3）與詞性標籤，支援獨立編輯該項釋義，並可單獨刪除特定義項而不影響該單字其他正確釋義。',
      '➕ 詳情頁內嵌「新增釋義」與「✨ AI 探索一詞多義」功能：可在單字詳情頁直接填表追加詞性釋義，或一鍵讓 AI 查詢該單字所有權威常用釋義，自動過濾已收錄項目並提供一鍵點擊追加。',
      '🛡️ 編輯單字（EditWordModal）全面修復 SRS 間隔與資料丟失問題：修復編輯多重釋義時 SM-2 複習間隔、難易係數（Ease Factor）與歷史紀錄被重置的重大缺陷，並支援個別調整每項釋義熟練度。',
      '📚 單字庫清單（WordListView）展示與篩選優化：列表視圖新增釋義與詞性即時預覽，熟練度篩選支援精準比對多重釋義中的任一熟練度，並在網格卡片上清晰呈現詞性標籤。',
      '📰 文章閱讀收錄邏輯修復：修復文章中遇到已在字庫中之單字但具有新詞性/新語境釋義時無法成功收錄的問題，支援收錄並自動歸納至同一個單字卡中。',
      '🧠 複習測驗（StudyHubView）一詞多義智慧提醒：在作答完成後，若該單字在字庫中具備其他詞性或不同釋義，即時呈現多義對照提示，大幅強化語義辨析與記憶成效。'
    ]
  },
  {
    version: '1.5.4',
    date: '2026-10-07',
    type: 'improve',
    changes: [
      '🧭 頂部導航欄順序最佳化：將分頁項目依據使用頻率調整為「首頁概覽 ➔ 複習測驗 ➔ 文章閱讀 ➔ 單字庫 ➔ AI 助手」，手機版底部選單同步對齊。',
      '✨ AI 浮動視窗介面極簡化：移除對話頂部狀態列的「即時零幻覺」標籤，介面更加清爽乾淨。'
    ]
  },
  {
    version: '1.5.3',
    date: '2026-10-06',
    type: 'fix',
    changes: [
      '☁️ 文章閱讀庫全面升級 Firestore 雲端雙向同步：正式將「文章閱讀庫」納入 Firebase 雲端資料庫權威儲存，徹底解決登出再登入後已被刪除的文章重新復活的問題。',
      '🗑️ 文章刪除與清空即時雲端持久化：執行清空文章閱讀庫（clearCloudArticles）或刪除指定文章（deleteCloudArticle）時，即刻同步清除 Firestore 雲端資料並寫入權威同步標記。',
      '🔒 登出機制與帳號本機快取隔離優化：登出時安全清空當前操作畫面並轉入登入介面，同時避免誤清已註冊用戶的獨立本機索引，實現跨裝置與重登入後的 100% 準確同步。'
    ]
  },
  {
    version: '1.5.2',
    date: '2026-10-06',
    type: 'fix',
    changes: [
      '🛡️ 徹底根除 AI「口頭假執行」幻覺：全面升級系統指令（Zero-Hallucination Protocol），嚴格禁止 AI 在文字中擅自宣稱「已為您清除/已刪除」，所有資料庫操作皆強制生成操作卡片。',
      '⚡ 雙層操作意圖攔截與模糊匹配引擎：全面支援「請幫我刪除所有文章」、「清空閱讀庫」、「刪除全部單字」等各種口語句型，後端與前端自動識別並掛載結構化操作提案。',
      '🚨 智慧後端幻覺修復與前端雙重防護網：若 AI 回覆中出現口頭宣稱清除行為，後端與前端將即刻攔截並自動修正文字，同時強制產生操作卡片與二次安全確認彈窗。',
      '🔒 全端危險操作安全確認對話框：無論在懸浮球或獨立 AI 頁面點擊清空或刪除，皆會跳出危險操作警告彈窗確認，杜絕誤觸並確保資料絕對安全。'
    ]
  },
  {
    version: '1.5.1',
    date: '2026-10-06',
    type: 'fix',
    changes: [
      '🚪 全新獨立登入介面（LoginView）與認證守衛：登出後不再滯留主畫面，必須登入後方可進入學習中心。',
      '✨ 支援 Firebase 匿名快速登入（訪客試用模式）：無需輸入信箱密碼，一秒即可進入體驗完整功能，並支援日後無縫綁定升級 Google 帳號。',
      '🧹 徹底解決本地與雲端資料污染問題：全面改採 UID 隔離儲存（User-Scoped LocalStorage），新帳號不再誤繼承前人舊資料。',
      '🔒 安全登出全面清空機制：點擊登出時，即刻清除本機所有單字暫存、複習統計與快取，並立即導向登入介面，實現 100% 乾淨隱私保護。'
    ]
  },
  {
    version: '1.5.0',
    date: '2026-10-06',
    type: 'feat',
    changes: [
      '🚀 重磅推出 VocabMin Companion 專屬 Chrome 擴充功能（Manifest V3）：專為英文閱讀與本機/線上 PDF 文件打造。',
      '📄 PDF 與網頁隨選即查：選取文字即浮現智慧查詞標籤，或透過滑鼠右鍵選單「🔍 用 VocabMin 查詢單字」、「🧠 AI 語法結構解析」快速深入查閱。',
      '🔊 原生真人語音發音與音標：支援單鍵 Web Speech API 朗讀美式發音與 IPA 音標標註。',
      '⭐ 隨選一鍵收錄單字庫：閱讀時隨手收藏生字與例句上下文，並可一鍵無縫同步匯入 VocabMin 主應用程式。',
      '🛡️ 現代化 Shadow DOM 隔離設計：彈出視窗與閱讀版面完全隔離，支援拖曳移動，閱讀體驗絲滑零干擾。'
    ]
  },
  {
    version: '1.4.7',
    date: '2026-10-06',
    type: 'feat',
    changes: [
      '✨ AI 回覆訊息框全場景原生 Markdown 格式渲染：徹底解決過往 AI 回覆直接以純文字顯示導致的格式紊亂問題。',
      '🎨 豐富排版與深色模式全適配：全面支援多級標題（H1-H3）、粗體重點、斜體、單字高亮行內代碼徽章（Code Spans）、語法高亮程式碼區塊（Code Blocks）、引用句（Blockquotes）、條列清單（有序/無序）以及 Markdown 表格。',
      '💬 全站三大 AI 對話介面統一升級：懸浮 AI 伴讀語伴（Floating Orb）、獨立 AI 學習語伴頁（AIAssistantView）與文章沉浸式閱讀伴讀抽屜（Article Reader Chat）全面同步套用現代化 Markdown 美化排版。'
    ]
  },
  {
    version: '1.4.6',
    date: '2026-10-06',
    type: 'fix',
    changes: [
      '🛡️ 徹底隔離系統環境資料與使用者 Prompt（告別 Prompt 污染與混亂）：後端重構為乾淨的 System Instruction Grounding 架構，絕不將龐大的字庫或書架 JSON 混入使用者的對話 Turn 中，徹底消弭 AI 將庫存資料誤當作提問內容的混亂情形。',
      '🎯 題目級與彈窗級深度畫面感知（卡片複習 / 隨堂測驗 / 單字編輯）：AI 助手現在能即時獲取使用者正在作答的「題目單字、題幹例句、選項清單與作答結果」，向 AI 詢問「這題怎麼解」、「選項有什麼差別」或「這個單字怎麼記」皆能 100% 精準剖析當前題目！',
      '🧹 動態情境建議詞與對話歷史隔離：在閱讀不同文章或切換不同分頁時，自動隔離前次對話上下文，杜絕跨分頁/跨文章上下文污染；全面替換閱讀器中容易引發新文章生成的靜態歧義提示詞。',
      '📖 閱讀輔助端點長文截斷限制全面解除：長文閱讀對話、核心單字提煉、全文翻譯與測驗題生成之字符截斷限制大幅提升至 20,000 ~ 40,000 字元，徹底解決長篇文章後半段丟失造成的 AI 幻覺問題。'
    ]
  },
  {
    version: '1.4.5',
    date: '2026-10-06',
    type: 'feat',
    changes: [
      '🧠 全局畫面即時感知與深度伴讀架構：AI 助手現在能 100% 精準知道使用者當前停留在哪一個畫面（首頁儀表板、複習測驗、單字庫、書架總覽或深度文章伴讀），主動提供情境專屬的精準協助與智慧建議詞。',
      '🛑 徹底根除文章閱讀 AI 幻覺問題：打通文章閱讀器與懸浮助教間的狀態同步管道，將閱讀中文章的完整內文、譯文、生詞及語法點即時注入 AI 上下文，解決過往 AI 誤判「未提供文章」或擅自編造無關短文的嚴重缺陷。',
      '🎯 智慧難字提煉與防誤觸機制：向 AI 詢問「請幫我挑出此文章的難字」時，AI 將嚴格審閱當前開啟之真實文章正文，精準提煉 4-8 個核心進階詞彙並附帶原句例句，徹底杜絕無效重寫與文章覆蓋。'
    ]
  },
  {
    version: '1.4.4',
    date: '2026-10-06',
    type: 'fix',
    changes: [
      '🚀 全面切換至 Google 官方當前最新 Gemini 3 系列模型（gemini-3.5-flash / gemini-3.5-flash-lite / gemini-3.8-flash）：已實測驗證使用者金鑰與即時對話 100% 成功通過！',
      '🛑 徹底告別舊款已下線模型：Google API 官方明確回傳「models/gemini-2.0-flash 與 gemini-2.5-flash 已不再提供新使用者使用，請更新至 gemini-3.8-flash」，本版本已徹底移除舊型號並直接對齊官方標準推薦端點。'
    ]
  },
  {
    version: '1.4.3',
    date: '2026-10-06',
    type: 'fix',
    changes: [
      '🛡️ AI 雙梯隊模型智慧容錯與真實錯誤透傳：全面相容 gemini-2.0-flash、gemini-2.5-flash 及輕量版雙梯隊調度；徹底修復因末端模型 404 掩蓋前端真實 429 頻率配額限制的誤報問題。',
      '🔍 技術錯誤診斷記錄透明化：展開技術錯誤細節即可一覽各模型端點具體嘗試日誌；移除 AI Studio 特殊 User-Agent 避免請求被 Google 網關異常阻擋。',
      '⚡ 結構化 Schema 智慧降級：當特定模型在嚴格 JSON Schema 下校驗失敗時，自動無縫切換純 JSON 容錯模式，確保生成穩定不中斷。'
    ]
  },
  {
    version: '1.4.2',
    date: '2026-10-06',
    type: 'fix',
    changes: [
      '🤖 升級 Google Gemini 官方新世代模型調度架構：全面棄用已於官方下線之舊款模型，後端自動調度鏈更新為 gemini-2.5-flash、gemini-2.5-flash-lite 與 gemini-2.5-pro 穩定版本，徹底解決「模型不存在或已停止維護 (HTTP 404)」之連線中斷問題。',
      '⚡ 模型錯誤快速熔斷降級機制：遇模型端點下線或未支援時立即跳轉備用模型，杜絕無效重試造成的請求延遲，大幅提升 AI 學習管家對話與即時輔助的穩定度。'
    ]
  },
  {
    version: '1.4.1',
    date: '2026-10-02',
    type: 'feat',
    changes: [
      '✨ 單字庫新增體驗全面升級（三大模式自由切換）：提供「單詞速記」、「智慧批次」與「精選主題詞包」三種情境，徹底解決過往手動輸入逐筆輸入耗時與格式繁瑣的困擾。',
      '⚡ 單詞秒級智慧補齊與即時聯想：輸入單字即刻聯想高頻字詞，支援點擊一鍵填入；搭載「秒查釋義」功能，自動調用雙語權威詞典或 AI 補齊詞性、繁中翻譯、英英解釋與實用例句。',
      '📋 智慧剪貼簿一鍵感應：單詞輸入框具備系統剪貼簿辨識，偵測到英文單字即可 1-Click 快速貼上；同時支援真人發音試聽（TTS）。',
      '⚠️ 重複單字即時偵測與多釋義追加：輸入單詞若已存在單字庫，系統即時提示現有釋義，並貼心支援「追加新詞義」模式，同一單字多種含義結構化管理。',
      '📝 智慧批次與文章生詞 AI 提煉：支援任意格式的文字、逗號或換行清單快速批次解析；更支援貼上整篇英文文章或長筆記，由 AI 自動萃取重點生詞並智慧補全，提供可視化勾選預覽清單後一鍵匯入。',
      '💼 內建精選主題高頻單字包：精選「商務職場精英」、「學術寫作必備」、「地道日常俚語」及「旅遊生活探索」四大主題詞包，動態標註在庫狀態，支援單字挑選或整包 1-Click 快速擴充。',
      '🔍 單字庫搜尋無結果即時收錄：在單字庫搜尋未收錄字彙時，底部直接提供「立即查詢並收錄」快捷鍵，直接帶入關鍵字並無縫開啟新增面板。'
    ]
  },
  {
    version: '1.4.0',
    date: '2026-10-02',
    type: 'improve',
    changes: [
      '🚀 全站架構深層體檢與效能躍升：重構程式包體積架構，導入動態非同步模組分流（React.lazy 與 Vite manualChunks 分塊），將首頁啟動下載體積大幅縮減逾 80%（核心啟動 JS 僅約 217KB），頁面初次渲染速度提升數倍。',
      '🧹 徹底剔除歷史冗餘與死代碼：全面排查並清理 4 款已棄置無引用的舊元件（QuizView、ReviewView、ImportArticleModal、CustomizeHomeModal）以及伺服器端 300+ 行陳舊假資料生成函式，專案瘦身逾 100KB。',
      '⚡ 閱讀器 UI 現代化無阻體驗：根除原生阻塞式 alert() 彈跳視窗，升級為高質感毛玻璃動態浮動通知（Toast），在 AI 關鍵詞提煉、即時雙語翻譯及隨堂測驗生成時提供流暢、具體的狀態反饋。',
      '🤖 AI 端點與金鑰安全全鏈路校準：驗證全站 AI 查詢、文章匯入、伴讀導師與單字標準化等端點均無縫繼承個人 Google Gemini API Key 與雙語詞典自動降級備援機制。',
      '🎯 元件生命週期優化：所有全域彈窗改採依需條件掛載與 Suspense 延遲載入，減少背景記憶體與 DOM 節點開銷，長時間背單字體驗更加輕盈順暢。'
    ]
  },
  {
    version: '1.3.10',
    date: '2026-10-02',
    type: 'fix',
    changes: [
      '🔍 AI 錯誤原因全面透明化診斷：徹底告別「⚠️ AI 助手在處理您的請求時發生錯誤」的模糊籠統提示！現在會精準顯示具體失敗原因（如 API Key 尚未設定/無效、429 配額用盡、模型端點異常、連線中斷等）。',
      '🛠️ 互動式錯誤診斷卡片與自助修復：浮動 AI 懸浮窗與全頁面 AI 助手均搭載結構化錯誤卡片，提供「前往設定 API Key」快捷按鈕、「重新發送」嘗試按鈕，以及可展開檢視的「技術詳細資訊與狀態碼」。',
      '🤖 後端 Gemini 官方模型調度全面校正：移除不存在的非官方型號，改採 Google 官方穩定之 gemini-2.0-flash、gemini-2.0-flash-lite 等模型依序無縫降級調度，並於金鑰驗證失敗時立即停止無效重試。',
      '📚 單字庫自動辨識補齊（批次意圖自癒）：當使用者提出「請幫我將所有單字沒有解釋或例句的補齊」時，系統智慧攔截並啟動權威多重詞典補全引擎，即使在無 AI Key 或額度不足的情況下也能精準修補字庫。'
    ]
  },
  {
    version: '1.3.9',
    date: '2026-10-02',
    type: 'feat',
    changes: [
      '🧩 主畫面小工具架構重構與解耦：落實「單一職責（Single Responsibility）」設計原則，徹底移除學習捷徑中雜揉的文章與 AI 橫幅，回歸極簡專注的測驗入口。',
      '⚡ 全新小工具「單字即時速測 (Speed Quiz)」：直接在主頁卡片上進行 4 選 1 快問快答，即時驗證、即時音訊朗讀並紀錄連對戰績，免去繁瑣頁面跳轉。',
      '📅 全新小工具「7天學習打卡週曆 (Streak Calendar)」：視覺化呈現一週 7 天單字學習熱力打卡狀態，火焰進度一目了然，激勵每日自律。',
      '⚠️ 全新小工具「生疏弱點攻堅 (Stumble Words)」：精準鎖定單字庫中熟悉度 Lvl 0/1 的生疏詞彙，一鍵直達專項弱點擊破。',
      '⏱️ 全新小工具「專注學習番茄鐘 (Pomodoro Timer)」：內建 15 / 25 / 45 分鐘專注節奏切換與音效計時，紀錄當日專注週期，打造沉浸心流。',
      '🧭 全新小工具「每日詞根詞綴解密 (Root of the Day)」：精選核心拉丁/希臘詞根與衍生詞形態剖析，每日探索一組詞源，以科學方法成倍擴充詞彙量。',
      '🎨 擴充桌面風格預設套裝：新增「🎯 衝刺記憶」、「⚡ 極簡高能」與「📖 語感博學」等多種情境佈局，並全面更新小工具庫展示抽屜。'
    ]
  },
  {
    version: '1.3.8',
    date: '2026-10-02',
    type: 'fix',
    changes: [
      '📖 徹底修復單字中文釋義與英英解釋遺失問題：修復 AI 查詞降級回退缺陷，杜絕釋義重複顯示英文單字（如 oilmen = oilmen）或空白英英解釋的現象。',
      '🌐 導入雙語權威詞典引擎（Google 翻譯 + Datamuse）：無論是否配置 AI Key 或 AI 額度耗盡，均能保證秒級返回精確權威的繁體中文釋義、英英定義與標準詞性。',
      '🧹 智慧快取驗證與自癒防護：自動過濾並清理既有本機歷史損壞快取紀錄，禁止無效單字資料寫入快取或字庫。',
      '🔑 支援個人化 Google Gemini API Key 設定：在「設定 > 雲端同步與帳號」中可自行填寫個人 Gemini API Key，全站所有 AI 端點皆無縫套用個人金鑰配額。',
      '✨ 文章生詞卡介面優化：單字卡片提供「補齊英英釋義」與「即時重查繁中釋義」快捷操作，單字例句去範本化，學習更精準。'
    ]
  },
  {
    version: '1.3.7',
    date: '2026-10-02',
    type: 'improve',
    changes: [
      '⚡ 解決 AI 呼叫延遲瓶頸：校正後端模型調度策略，直連 Gemini 2.5 官方模型，根除失效名稱造成的連續超時重試，全站 AI 端點回應提速 3~5 秒！',
      '⏹️ 新增生成即時中斷功能：浮動 AI 語伴與全螢幕 AI 助手皆支援「停止生成」按鈕，長文生成可隨時終止。',
      '💾 AI 對話歷史持久化：對話紀錄自動儲存至本機，重新整理或頁面跳轉不再丟失對話脈絡，亦可隨時一鍵清空。',
      '🎲 擴充場景提問靈感庫：新增 7 大情境與 4 大專業場景的豐富推薦提示詞，並提供「換一批 🎲」滾動靈感按鈕。',
      '🔄 閱讀伴讀導師智慧重試：文章閱讀伴讀抽屜遇連線異常或伺服器忙碌時，提供一鍵「點擊重試 🔄」快速重新分析。'
    ]
  },
  {
    version: '1.3.6',
    date: '2026-09-30',
    type: 'feat',
    changes: [
      '🎨 視覺外觀個性化大升級：新增 7 款全域主題色系（靛藍、海洋、翡翠、夕陽、魅紫、琥珀、薔薇）',
      '🏷️ 學習空間自訂名稱：可自由命名您的專屬單字庫，Logo 與頂部標題即時同步更新',
      '🔍 閱讀字體級距調節：提供「標準」、「舒適」與「放大」三檔調節，提升長文閱讀體驗',
      '✨ 卡片視覺質感切換：支援「現代微光毛玻璃」與「極簡純色俐落」風格',
      '🌌 動態氛圍光暈：背景環境流光隨主題色調自適應渲染，夜間護眼更具層次感',
    ]
  },
  {
    version: '1.3.5',
    date: '2026-09-30',
    type: 'improve',
    changes: [
      '🧹 精簡設定頁面：移除與設定無關的橫幅廣告卡片（AI 語伴宣傳、桌面小工具宣傳）',
      '📑 重構設定分類架構：依功能清晰劃分為「雲端同步與帳號」、「閱讀與字典設定」、「複習與測驗設定」、「介面與外觀」及「關於與更新日誌」',
      '🎨 優化字典與閱讀設定排版，設定更一目了然且容易操作',
    ]
  },
  {
    version: '1.3.4',
    date: '2026-09-30',
    type: 'feat',
    changes: [
      '✨ 文章閱讀：點擊單字不再自動耗用 AI 額度，改為顯示「點擊使用 AI 查詢」按鈕，由使用者手動觸發',
      '✨ 設定頁新增「文章閱讀 AI 查詢模式」：可切換手動/自動查詢',
      '✨ 設定頁新增「劍橋字典語言版本」：可選擇英文版或英漢雙語版',
    ]
  },
  {
    version: '1.3.3',
    date: '2026-09-30',
    type: 'fix',
    changes: [
      '🐛 修復外部網址文章匯入不完整問題（段落上限 16→60，內容截斷 4000→12000 字元）',
      '🐛 修復 AI 助手生成文章後未顯示「收錄文章」按鈕的問題，新增文章意圖補救機制',
    ]
  },
  {
    version: '1.3.2',
    date: '2026-09-30',
    type: 'fix',
    changes: [
      '🐛 修復 AI 確認視窗出現不穩定問題：將「確認」偵測從廣泛字串比對改為精確白名單',
      '✏️ 修正確認卡片按鈕文字，移除誤導性的「立即執行」字樣',
    ]
  },
  {
    version: '1.3.1',
    date: '2026-09-30',
    type: 'feat',
    changes: [
      '✨ 設定頁新增「關於 VocabMin」區塊，顯示版本號與 GitHub 連結',
      '✨ 新增集中管理的更新日誌系統（本頁）',
    ]
  },
  {
    version: '1.3.0',
    date: '2026-09-29',
    type: 'improve',
    changes: [
      '🚀 全面重構 AI 意圖理解系統，解決 AI 經常聽不懂指令的問題',
      '🚀 前端 userPrompt 改為只傳純文字，場景資訊獨立傳送，避免污染 AI 判斷',
      '🚀 後端新增統一 generateWithModelFallback()，模型順序：Flash → Flash Lite → 2.5 Flash',
      '🚀 移除危險的 setTimeout 自動觸發執行，所有危險操作皆需手動確認',
      '📦 新增雲端部署設定（Render / Vercel / Docker）',
    ]
  },
  {
    version: '1.0.0',
    date: '2026-09-28',
    type: 'feat',
    changes: [
      '🎉 VocabMin 初始版本發布',
      '📚 單字庫、SRS 智能複習、文章閱讀器',
      '🤖 AI 多場景語伴（單字庫 / 文章閱讀 / 複習測驗 / 寫作診斷）',
      '☁️ Firebase 雲端同步',
    ]
  }
];

// 當前版本號（永遠取第一筆）
export const APP_VERSION = CHANGELOG[0].version;
