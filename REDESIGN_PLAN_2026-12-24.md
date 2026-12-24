# VocabMin 重設計與修復完整方案（REDESIGN PLAN）

- **日期**：2026-12-24
- **專案路徑**：`c:\Users\user\Desktop\Apps\vocabmin`（目前版本 `1.8.1`）
- **依據簡報**：`UI_REDESIGN_BRIEF_2026-12-24.md`
- **產出方式**：4 立場只讀多代理（設計 / 產品 UX / 工程 / 審查）兩輪獨立盤點、跨立場互相挑戰與衝突裁決後整合定稿
- **目前狀態**：**待使用者核准（本輪未修改任何程式碼、未碰真實資料、未推送或部署）**

---

## 0. 證據邊界與不可違反紅線

### 0.1 證據邊界
- 本計畫所有「盤點結果」均來自對本機 `vocabmin` 原始碼的**靜態唯讀盤點**（含精確檔名、行號、規則與次數統計）。
- 本輪尚未在瀏覽器逐畫面啟動操作，因此凡涉及視覺渲染、390px 實際折行／遮擋、FOUC、捲軸行為等項目，皆明確標註為**「待 Phase 0 / 驗收本機訪客實測確認」**，絕不把未實測項目寫成已確認修好。

### 0.2 不可違反紅線（全程貫徹）
1. **勿用 Carbon 模型**：規劃、實作與獨立審查全程不使用 Carbon（以 Neon High / Helium High 執行）。
2. **不動真實資料**：所有實測一律使用**訪客模式**或假資料，不登入使用者帳號、不刪改雲端單字、測試後清掉暫存資料、絕不印出或外洩任何 API Key / Secret。
3. **不改 `firestore.rules`、不動第 5 輪同步殘留**：
   - `firestore.rules` 嚴禁修改任何一行（`words`、`data/settings`、`data/homeConfig`、`data/readerSettings`、`articles` 均受 `hasOnly` 與 enum 白名單硬鎖）。
   - 不改動 `syncOrchestrator.ts` 與 `storage.ts` 中第 4/5 輪既有資料同步防護（M-A1 手動 Push 防護、M-A2 離線清空範圍、M-A3 精準刪除、M-A4/M-A5 dirty 時間戳清理、`cloudSyncQueue`、`toCloudSafeWord`、API Key 雲端剝除）。
   - 不改動 `serverHelpers.ts` / `server.ts` 中「弱點考官裸字母」後處理邏輯。
4. **不自行發布或部署**：不執行 `git push`、不發布、不重佈 Google AI Studio；部署流程須待實作與獨立審查通過並由使用者確認後才進行。
5. **分工與驗證流程**：本計畫經使用者核准後才分階段實作；實作完成後由獨立審查組進行「下面改、上面查」複核。

---

## 1. 四方立場互相挑戰與關鍵衝突裁決

第一輪由 4 個只讀代理獨立深讀程式碼提出立場報告，第二輪進行正面交鋒與審查壓力測試，成功在動工前攔截 **1 個必爆 `permission-denied` 的資料規則地雷** 與 **3 個範圍失控／額度黑洞**：

| 衝突議題 | 各立場原主張與互挑毛病 | 最終定案（四方共識） |
|---|---|---|
| **1. Notion 3 色主色 vs `firestore.rules` 7 色白名單** | **設計**原提議 `accentColor` 改存 `'blue' \| 'graphite' \| 'sage'`；**審查與工程**立刻攔截指出 `firestore.rules:207-217` 鎖死 `['indigo','ocean','emerald','sunset','cyber','mocha','rose']`，寫入新值將 100% 觸發 `permission-denied` 並毒化同步。 | **UI 收斂為 3 組 Notion 克制主色，底層複用既有合法白名單鍵**：<br>• `indigo`（沿用原預設值，零遷移）→ **Notion 經典藍**（`#2383E2` / Dark `#529CCA`）<br>• `mocha` → **極簡暖墨 Graphite**（`#37352F` / Dark `#D4D4D0`）<br>• `emerald` → **鼠尾草綠 Sage**（`#2B7A5B` / Dark `#52B788`）<br>舊雲端若存 `ocean`/`sunset`/`cyber`/`rose`，僅於渲染層透過 `resolveNotionAccent()` 平滑映射為低飽和 Notion 色（不主動改寫舊雲端資料），並統一掛載 `<html data-accent="...">` 驅動全站 `--vm-accent` 變數。 |
| **2. 美劇「極速背景補全佇列」vs 同步競態風險** | **UX**原提議按 `Cmd+Enter` 先存本機草稿佇列、背景打 AI 補全再自動寫入字庫；**工程與審查**反對：查詞可能回傳 `typo`/`invalid`/多義項，背景無人值守寫入會塞垃圾詞，且關頁／登出／切帳號極易引發跨帳號污染與 `wordsRef` 競態。 | **砍除背景自動入庫佇列，改採「零競態雙軌極速流」**：<br>① **劇中 2 秒草稿本**：批次輸入欄即時存於 `vocabmin_batch_draft_${uid}`（登出自動清空），看劇隨手打詞按 Enter 換行即關窗，零網路阻塞；看完一集一次批次補全，且前端**保留 `data.meanings[]` 支援行內點擊切換口語義項**。<br>② **當下即查即收**：單詞模式取消雙重預覽冗餘，預設 **「儲存並繼續」不關窗**、保留上次分類（`vocabmin_last_cat_${uid}`）並自動聚焦輸入框。 |
| **3. 美劇「台詞脈絡」與「字幕口語提煉」是否改後端 AI Prompt** | **UX**原提議擴充 `/api/ai/word-all-meanings` 帶台詞並新增字幕提煉模式；**工程與審查**指出 `wordAllMeaningsCache` 以 `term` 為鍵且韋氏 API 不吃例句，亂改會污染快取；改 4,821 行 `server.ts` 的 `extract-vocabulary` 屬 Scope Creep。 | **零改動查詞與提煉後端 Prompt**：<br>• 單詞新增提供選填「🎬 劇中台詞」欄，預設直接存入 `Word.ex`（雲端同步）；若需 AI 依該句台詞消歧，點明確按鈕呼叫**原本就支援 `{ word, sentence }` 的既有端點 `/api/ai/article-lookup`**。<br>• 批次輸入僅放寬**前端分詞規則**（支援片語、`what's up?`、`24/7`、`term - 備註`），保留安全批次上限，不碰後端提煉 prompt。 |
| **4. 分類色標與「置頂追劇區」無法同步雲端** | **UX**原提議手動 9 色色標與置頂追劇區；**設計、工程與審查**指出 `firestore.rules:235-242` 限制 `customCategories` 只能是純字串陣列（≤50 項），本機色標／置頂會造成筆電與手機不一致的「假設定感」。 | **零儲存、100% 跨裝置一致方案**：<br>• **分類色標**：以根分類名稱（`/` 前段）做**確定性 Hash** 映射 8 組 Notion 低飽和柔和色（例：`The Bear/S1` 與 `The Bear/S2` 同色系，筆電手機永遠一致）。<br>• **活躍追劇排序**：依 `words[].timestamp` 自動推算 **最近活躍分類（MRU）** 排最前（剛新建的 0 字分類暫排最前確保立即可選），天然跨裝置同步。 |
| **5. 首頁 `isEditMode` 與 `WidgetGalleryDrawer` 去留** | **設計與審查**強烈主張廢除 15 小工具拖曳編輯器（佔 `HomeView.tsx` 2,676 行大量噪音與 bug）；**UX**第二輪完全認同廢除，但要求首頁仍保留「最近活躍分類＋今日新詞趁熱背」閉環。 | **廢除 `isEditMode` 抖動編輯器與 `WidgetGalleryDrawer`**，改為固定清淨的 **Notion 單欄 3 核心區塊**（見 §3.1），次要統計進度收進底部極簡可折疊區；底層**保留 `homeConfig.dailyGoalTarget` 雲端同步通道**（不拆同步管線、透傳舊 `widgets` 防回歸）。 |
| **6. 13 支 `/api/ai/*` 端點全面改語系 vs 回歸風險** | **工程**原提議全部 13 支 `/api/ai/*` 端點跟隨 `uiLang`；**審查**警告多支端點綁死繁中 JSON 欄位名與正則清洗（含第 5 輪禁碰的弱點考官），全改會炸毀現有 42 個回歸測試並讓額度翻倍。 | **採三層 AI 語系策略**：<br>• **Tier 1（跟隨 `uiLang`＋服從使用者當則提問語系）**：僅 3 支對話／單句端點（`assistant` tutor 模式、`article-chat`、`analyze-sentence`）。<br>• **Tier 2（僅補結構化來源 metadata 修 I3）**：`word-all-meanings`、`article-lookup` 不改核心 prompt，補回傳 `dictionaryEdition` / `translationProvider` / `mwFallbackReason` 由前端雙語渲染。<br>• **Tier 3（嚴守邊界不動後端）**：`quiz_coach`（弱點考官）、`writing_clinic`、`word_xray`、`vocab_workshop`、`smart_categorize`、`import-article`、`generate-article`、`generate-quiz` 等結構化端點完全不動，前端 UI 標籤全面雙語化並誠實標示 `Bilingual / ZH notes`。 |
| **7. 巨無霸檔案改造粒度 & 假開關處置** | **設計**要求全站零硬編碼淺色殘留；**審查**警告 `ArticleReaderView.tsx`（4,855 行、60 state、8 overlay）與 `AIAssistantView.tsx`（2,370 行、38 state）若重構業務邏輯必爆風險。**UX**傾向移除 `autoAILookup`，**工程與審查**發現閱讀器其實早已寫好手動查詢 UI（`L2870-2895`）僅漏 10 行判斷。 | • **兩大巨無霸檔採「零邏輯重構的最小手術換膚＋獨立字典檔」**：不拆 state、不動 `useDialogA11y` 掛載結構，只做分區塊 token 替換與 `src/i18n/reader.ts` / `ai.ts` 抽離。<br>• **假開關清零**：`autoAILookup` 補上 10 行真接通（預設建議見 §6 確認點）；`themeStyle` & `cardStyle` 移除無效 UI（底層固定相容寫入 `'simple'`/`'modern'`）；`speechRate`/`voiceURI` 統一單一來源並補進設定頁；`basicMode` 等 4 死欄位從 UI 與字典清除。 |

---

## 2. 完整盤點結果（三大清單）

### 清單 A：全站畫面、元件、Modal／Drawer 與素材盤點

#### A.1 全站系統性設計債務（程式碼靜態確認）
- **Token 空殼化**：全站 20 個 TSX 檔僅使用 **65 次** `vm-*`，卻存在 **4,639 處**硬編碼色階（`slate-*` 1,062 行、`indigo-*` 473 行、`amber-*` 100 行、`emerald-*` 87 行、`purple-*` 72 行、`rose-*` 71 行、`teal-*` 40 行）。
- **Tailwind v4 CSS Cascade 陷阱**：`src/index.css:105-242` 的 `.vm-card`、`.vm-btn-*`、`.vm-input`、`.vm-chip` 均屬 **unlayered CSS**（未包於 `@layer components`），在 Tailwind v4 中權重高於 `@layer utilities`，會靜默吃掉元件上的 `p-*`、`bg-*`、`rounded-*`。
- **無效／未定義 class（靜態確認）**：
  - `slate-750` / `gray-750`：**0 處**（確認現行版已無此問題）。
  - `py-0.2`：**11 處**（`AddWordModal:1849,1854,1989`、`ArticleReaderView:2170,3509`、`HomeView:1607,1858,2017,2452`、`StudyHubView:908`、`WordListView:658`）。
  - `custom-scrollbar`：**13 處**（`index.css` 未定義）。
  - `scrollbar-none`：**1 處**（`ArticleReaderView:4350`，`index.css` 僅定義 `.no-scrollbar`）。
  - `drop-indicator-pulse`：**1 處**（`HomeView:852`，僅定義 `@keyframes drop-pulse` 未綁 class）。
  - 動態 class 拼接失效：**4 處**（`HomeView:2306,2641,2649,2656` 的 `hover:${currentTheme.textAccent}`）。
- **對比與深色漏洞**：**214 行**裸用 `text-slate-400`（白底對比僅 2.56:1，不符 WCAG AA 4.5:1）；多處無 `dark:` 淺色背景殘留；5 張白底 3D 黏土 JPEG 在深色模式呈刺眼白方塊。

#### A.2 逐畫面／元件／Modal／Drawer 盤點表

| 畫面／元件 | 檔案路徑（行數） | `vm-*` / 硬編碼色 | 程式碼靜態確認之問題 | 待本機訪客實測確認 |
|---|---|---:|---|---|
| **基礎樣式** | `index.html`、`src/index.css` | Token 源 | 外連 Google Fonts；三層彩色 radial mesh + `background-attachment: fixed`；`.vm-*` 未包 `@layer components`；`.theme-simple` 只改頂欄；缺 4 個被引用 class。 | 390px 下 3 種字級是否撐爆版面；重整深色是否 FOUC。 |
| **應用外殼** | `src/App.tsx` (2,256) | 0 / 30 | Splash 硬編碼漸層與 `animate-bounce`；`L1915-1918` 兩顆全站 `blur-[130px]` 彩色光暈；自寫 Toast 與閱讀器重複。 | 手機頂部 Toast 是否遮擋 Header 鈕。 |
| **頂部導覽** | `src/components/Header.tsx` | 0 / 68 | 缺「＋新增單字」常駐入口；5 頁籤各自異色／漸層；`L58` `alt="VocabMin 吉祥物"`；右側按鈕僅 `p-1`/`p-2`（22–32px < 48px）；登出鈕缺 `aria-label`。 | 390px 標題與右側工具是否擠壓或毛玻璃穿透（U6）。 |
| **手機底導覽** | `src/components/MobileNav.tsx` | 1 / 8 | 5 標籤全硬寫中文；紅橘漸層 badge；`backdrop-blur(22px)` 重陰影。 | 切英文後 5 格是否換行溢出；safe-area 高度。 |
| **登入／訪客頁** | `src/components/LoginView.tsx` | 7 / 64 | 三顆 `blur-[140px]` 光暈；三色彩虹大字；白底 `hero-study.jpg` 深色刺眼；品牌圖示與內頁不一致；關閉錯誤鈕缺 `aria-label`；無語言切換入口。 | 超長 `loginError` 在 390px 是否溢出彈窗（U6）。 |
| **首頁** | `src/components/HomeView.tsx` (2,676) | 7 / 567 | 15 小工具＋抖動編輯模式資訊過載（U1/U2）；吉祥物持續漂浮；60 行裸 `text-slate-400`；4 處 `py-0.2`；4 處動態 `hover:` 失效；3 張白底 JPG；頂部 `uniqueTermsCount` vs 底部 `words.length` 口徑矛盾（U7）；`L2437` `getLocalArticles()` 漏傳 `uid`；快速收錄輸入框 `outline-none` 無補償。 | 0 字與多字狀態 390px 捲動長度；速測卡是否被浮動 AI 遮擋。 |
| **小工具抽屜** | `src/components/WidgetGalleryDrawer.tsx` | 13 / 28 | 未定義 `custom-scrollbar`；直接用 `currentTheme.btnClass`；4 行裸 `text-slate-400`。（**本輪廢除**） | —（本輪移除） |
| **單字庫** | `src/components/WordListView.tsx` (1,049) | 2 / 285 | `L314` `h-[calc(100vh-140px)]` 易雙層捲軸；橫向分類 Pill 條不可擴展；空狀態同時放圖示又放白底 `empty-words.jpg`；分類標籤靜態不可點（改分類需 5 步）；無「複習此分類」直達鈕；批次列與浮動 AI 同高度重疊；卡片小鈕僅 `p-1`（~22px）；無效 `py-0.2` 與 `custom-scrollbar`。 | 390px 雙捲軸實況；長單字 2 欄截斷；批次列與浮動 AI 互疊。 |
| **新增單字彈窗** | `src/components/AddWordModal.tsx` (2,034) | 3 / 332 | 遮罩無點背景關閉；`L618` 存完無條件關窗；`L149` 模組全域 `sessionLastSelectedCategory` 刷新歸零且切帳號污染；`L1119` 改字即清空 `definitions`；查詞結果「預覽卡＋表單」雙重渲染；批次無新建分類且只留 `meanings[0]`；分詞丟棄口語標點/數字；精選詞包強寫死分類；`maxLength={20}` 過短；`L1372` 來源徽章仍簡標「韋氏官方辭典」；5 處 `custom-scrollbar`、3 處 `py-0.2`。 | 390px 彈窗內捲動；超長錯誤訊息換行。 |
| **編輯單字彈窗** | `src/components/EditWordModal.tsx` | 1 / 88 | 突兀改用 teal/emerald 漸層；原生分類 `<select>` 且 `maxLength={20}`；關閉鈕缺 `aria-label`；9 行裸 `text-slate-400`；`custom-scrollbar`。 | 多釋義（≥4 項）手機捲動與儲存鈕可達性。 |
| **單字詳情彈窗** | `src/components/WordDetailModal.tsx` | 3 / 265 | 分類標籤為靜態 `<span>` 不可修改；`L656` 忽略後端 `sourceLabel` 寫死韋氏探測標題；18 行裸 `text-slate-400`；上下頁/關閉鈕僅 `p-1.5` 缺 `aria-label`；底部按鈕未套 token。 | 390px 標題＋音標＋3 顆動作鈕是否擠壓折行。 |
| **分類管理彈窗** | `src/components/CategoryManagerModal.tsx` | 6 / 63 | 無「合併分類」；`L286/299` 刪除直接呼叫原生 `window.confirm()`；`maxLength={20}`；重命名/刪除鈕僅 `p-1.5` 缺 `aria-label`；5 行裸 `text-slate-400`；`custom-scrollbar`。 | 390px 下長分類名（至 50 字）截斷與排版。 |
| **複習測驗頁** | `src/components/StudyHubView.tsx` (1,578) | 1 / 440 | 幾乎未用 token；開局快照鎖死 `settings.lang`（I2）；`activeStudyQuestion.def` 固定中文；不支援 `⭐ 收藏` 與 `today_added`；Lv0-1 為 0 字時死胡同反灰；結算貼白底 `quiz-complete.jpg`；碼錶 `animate-spin-slow`；填空框 `outline-none`；選項卡略小於 48px；16 行裸 `text-slate-400`、`py-0.2`。 | 390px 選擇/填空題是否被底導覽或浮動 AI 遮擋；鍵盤呼出時送出鈕可見度。 |
| **文章閱讀器** | `src/components/ArticleReaderView.tsx` (4,855) | 12 / 1,094 | 全站最重硬編碼（1,094 處、60 state、8 個內嵌 Modal/Drawer 殼層半套 token 內部全硬寫）；工具列多色漸層且高度 30–34px；7 處關閉鈕純字元 `✕` 缺 `aria-label`；55 行裸 `text-slate-400`；2 處 `py-0.2`、1 處 `scrollbar-none`；`L4286,4849` 自建 Toast 與 `App` 重複；`L627` 漏讀 `autoAILookup`。 | 390px 工具列換行高度；反白提示列是否超出螢幕；收合底部膠囊與浮動 AI 互撞；8 個 overlay 的 Esc/focus trap。 |
| **AI 工作台** | `src/components/AIAssistantView.tsx` (2,370) | 1 / 636 | 636 處硬編碼；**確認深色淺色殘留**：`L2035` 錯誤盒、`L1731` 已收錄鈕、`L2353` 已套用鈕全無 `dark:`；`L950` 固定高度易雙捲軸；6 模式卡＋Hero 在手機佔過半屏。 | 390px 對話區雙捲軸；長單字／Markdown 表格溢出。 |
| **浮動 AI 助教** | `src/components/FloatingAIAssistant.tsx` | 1 / 73 | 高飽和紫粉漸層 FAB；僅手機未作答隱藏，答題後/平板/批次列仍遮擋；`L504`、`L545` 缺 `dark:`；頂部 3 圖示鈕 ~28px 缺 `aria-label`。 | 390px 與平板下對下一題／批次列／閱讀器底部的實際遮擋。 |
| **設定彈窗** | `src/components/SettingsModal.tsx` (1,022) | 1 / 437 | 437 處硬編碼；遮罩缺點背景關閉；原生 `<input type="checkbox">`；含假開關 `autoAILookup` 與無效 `themeStyle`；`window.confirm`；關閉鈕 `p-1` 缺 `aria-label`；`custom-scrollbar`。 | 淺／深色全區塊（含進階與更新日誌）對比與長金鑰溢出。 |
| **確認／劍橋／載入／MD** | `ConfirmModal`、`CambridgeModal`、`AILoadingStatus`、`MarkdownRenderer` | 6 / 147 | 按鈕顏色硬寫未統一；`CambridgeModal` 全硬寫中文＋裸露 URL＋缺 `aria-label`；`AILoadingStatus` 全硬寫 indigo＋取消鈕高度不足；`MarkdownRenderer` 標題/引用/code 寫死 indigo 且字級偏小。 | 390px 下確認鈕換行、長表格橫向捲動。 |

#### A.3 素材盤點與處置（`public/` 共 6 檔）
- **`public/vocabmin-icon.png` (133 KB)**：**保留並轉 WebP 壓縮（目標 <25KB）**，修正 `alt="VocabMin"`，僅用於 Favicon、Header `28×28` 標誌與 Login 頁；移除首頁與 AI 頁漂浮大圖。
- **`public/assets/ui/{hero-study,empty-words,badge-streak,article-cover,quiz-complete}.jpg`（5 張白底／米底 3D 黏土圖，合計 ~81 KB）**：**全面移除引用**，改以 Notion 極簡排版＋Lucide 細線圖示＋統一 `<EmptyState>` 取代，徹底消除深色模式刺眼白塊。

---

### 清單 B：全站中英文切換（i18n）與硬編碼字串盤點

#### B.1 字典現況（`src/utils/translations.ts`）
- `zh` **97 key**、`en` **97 key**（結構對稱、0 缺漏），但全專案僅 **8 個檔案**引用 **23 個 key**，高達 **74 個死 key／重複別名**（含 `opt_basic_mode`、`opt_merge_review`、`opt_auto_audio`、`opt_srs_decay` 等已廢設定）。

#### B.2 硬編碼中文 UI 字串分布（扣除 `changelog.ts`、`defaultArticles.ts`、字典與註解，共 **1,728 行**）

| 檔案 | 硬編碼中文行數 | 現行匯入字典 | 涵蓋類型 |
|---|---:|:---:|---|
| `src/components/ArticleReaderView.tsx` | 353 | 否 | 工具列、閱讀器設定抽屜、查詞卡來源標籤、匯入/生成彈窗、空狀態、placeholder、aria-label |
| `src/components/AddWordModal.tsx` | 198 | 是 (僅 4 處) | 分頁、韋氏/AI 來源橫幅與徽章、預設分類、placeholder、錯誤與提示 |
| `src/components/HomeView.tsx` | 181 | 是 (僅 4 處) | 歡迎詞、寫死 `'zh-TW'` 日期、小工具標題/空狀態/按鈕、搜尋提示 |
| `src/components/AIAssistantView.tsx` | 162 | 否 | 6 大 AI 模式名稱/歡迎詞、預設主題、各工具介面標籤與錯誤 |
| `src/components/StudyHubView.tsx` | 110 | 否 | 複習設定、作答速度回饋 `speedTag`、鍵盤提示、結算頁全部文案 |
| `src/components/SettingsModal.tsx` | 109 | 是 (僅 7 處) | `aria-label`、帳號區、閱讀/字典/外觀/進階/備份/關於與 `window.confirm` |
| `src/utils/homeConfig.ts` | 94 | 否 | 15 項小工具中繼資料、色票名、Preset、每日名言/詞根標籤 |
| `src/App.tsx` | 84 | 否 | Splash、Suspense、約 40+ 處 `showToast`、全站 `ConfirmModal` 文案、登入錯誤 |
| `src/components/WordListView.tsx` | 77 | 是 (僅 3 處) | 檢視切換 `title`、詞性/熟練度/排序下拉、分類區、批次條、空狀態 |
| `src/components/WordDetailModal.tsx` | 61 | 是 (僅 5 處) | 詳情標籤、多義探測寫死韋氏標題、操作按鈕與確認文案 |
| `src/components/EditWordModal.tsx` | 48 | 是 (僅 4 處) | 預設分類、AI 潤飾按鈕與錯誤、熟練度與欄位標題 |
| `src/components/FloatingAIAssistant.tsx` | 40 | 否 | 歡迎詞、快捷提問、placeholder、收錄提示、aria-label |
| `src/components/CategoryManagerModal.tsx` | 26 | 否 | `aria-label`、系統保留名錯誤、placeholder、原生 `confirm()` |
| `src/components/LoginView.tsx` | 21 | 否 | 全頁標語、特色卡、按鈕、頁尾 |
| `src/components/WidgetGalleryDrawer.tsx` | 15 | 否 | 全抽屜（本輪隨抽屜廢除一併清除） |
| `src/components/Header.tsx` | 10 | 是 (僅 4 處) | 「複習測驗」「文章閱讀」硬寫中文、工具鈕 `title` 與 `alt` |
| `src/components/CambridgeModal.tsx` | 9 | 否 | 全彈窗硬寫中文（`lang` prop 僅控網址未控介面） |
| `src/components/MobileNav.tsx` | 6 | 否 | 5 底部頁籤與 `aria-label` 全硬寫中文 |
| `src/services/tts.ts` | 6 | 否 | `'美音 (US)'` / `'英音 (UK)'` / `'⭐ 精品'` 語音標籤 |
| `src/components/AILoadingStatus.tsx` | 5 | 否 | 等待秒數、慢速提示與取消鈕 |
| `src/main.tsx` | 5 | 否 | `AppErrorBoundary` 錯誤畫面 |
| `src/components/ConfirmModal.tsx` | 3 | 否 | 預設確定/取消文案與關閉 `aria-label` |
| `storage.ts` / `serverHelpers.ts` / `server.ts` | 79+ | 否 | 同步錯誤代碼文案、後端快取硬寫中文 `sourceLabel`、`DEFAULT_CATEGORIES` |

#### B.3 邏輯型 i18n Bug 核實
- **I2（高）**：`StudyHubView.tsx:291-308, 613-630` 開局一次生成 `options` 無監聽 `settings.lang`；`L365` `activeStudyQuestion.def` 與 `L409` `speedTag` 固定中文。`HomeView.tsx:299-327` 切語言會重洗並抹除已作答狀態。
- **I3（中高）**：`WordDetailModal.tsx:656-665` 忽略後端 `sourceLabel` 寫死韋氏中文標題；`AddWordModal.tsx:489,1337,1393` 卡片徽章未分離英英原文與中文翻譯來源；後端快取直接寫死中文 `sourceLabel`。
- **I4（中）**：`HomeView.tsx:1290-1301` `onKeyDown` 按 Enter 時 `!/[\u4e00-\u9fa5]/.test(q)` 直接跳過中文輸入，毫無反應與提示。
- **I5（低中）**：`HomeView.tsx:608` 寫死 `'zh-TW'` 日期格式；`<html lang>` 與 `document.title` 未隨 `settings.lang` 更新；`AIAssistantView.tsx:1282-1283` `CEFR` 與等級兩 `<span>` 須確保間距與文字空格避免複製成 `CEFRC2`（「獨立子句」後端已有轉換）。
- **語言持久化漏洞**：無首次 `navigator.language` 偵測；`LoginView` 無切換入口；`App.tsx:429,1743` 登出重置 `DEFAULT_SETTINGS` 導致英文與深色瞬間彈回繁中淺色。

---

### 清單 C：全站個性化設定逐項盤點表

#### C.1 `SettingsModal.tsx` 內既有設定與資訊

| 設定項目 | 控制元件 | 預設值 | 儲存位置 | 刷新保留 | 實際影響範圍 | 現況驗證 | 本輪處置方案 |
|---|---|---|---|:---:|---|---|---|
| 文章閱讀 AI 查詢模式 (`autoAILookup`) | 雙按鈕 | `false` | `vocabmin_settings_${uid}` + Firestore | 是 | **無任何讀取** | ❌ **假開關**（`ArticleReaderView:627` 漏判斷） | **實作接通**（~10 行接通既有 L2870 手動查詢 UI，零風險） |
| 劍橋字典語言 (`cambridgeLang`) | 雙按鈕 | `'en'` | 同上 | 是 | `CambridgeModal` 外連網址 | ✅ 有效 | 保留，補齊 `CambridgeModal` 雙語介面 |
| 單次複習上限 (`reviewLimit`) | `<select>` | `30` | 同上 | 是 | `StudyHubView` 預設題數 | ⚠️ **部分不一致**（學習中心修改不回寫） | 保留並讓 `StudyHubView` 修改時雙向回寫 `settings.reviewLimit` |
| 顯示答題碼錶 (`showTimerInReview`) | Checkbox | `true` | 同上 | 是 | `StudyHubView:1048` | ✅ 有效 | 保留，改為統一 `role="switch"` |
| 顯示速度評級 (`showFeedbackInReview`) | Checkbox | `true` | 同上 | 是 | `StudyHubView:1299` | ✅ 有效 | 保留，改為統一 `role="switch"` |
| 主題色彩 (`accentColor`) | 7 色色票 | `'indigo'` | `settings` + 單向寫本機 `homeConfig` | 是 | 僅 Header/Home（`--vm-primary` 寫死） | ⚠️ **嚴重不一致** | **收斂為 3 色 Notion 主色**（映射 `indigo`/`mocha`/`emerald` 白名單），單一來源驅動 `<html data-accent>` 全站同步 |
| 空間名稱 (`appNickname`) | Text Input | `'VocabMin'` | `settings` + Firestore | 是 | 僅 Header（逐字打 Firestore） | ⚠️ 部分有效＋缺 debounce | 保留，加 **400ms debounce** 並同步更新 `document.title` |
| 字體大小 (`fontSize`) | 三按鈕 | `'normal'` | `settings` + Firestore | 是 | `html` 縮放（與閱讀器字體相乘） | ⚠️ **不一致** | 保留，改稱「介面字體大小」並避免與閱讀器文章內文乘法疊加；消除硬寫 `text-[10px]` |
| 卡片風格 (`themeStyle`) | 雙按鈕 | `'glass'` | `settings` + Firestore | 是 | 僅影響 Header 毛玻璃 | ❌ **幾乎無效** | **移除 UI 開關**，底層固定寫入合法值 `'simple'`，相容舊資料 |
| 深色模式 (`darkMode`) | Checkbox / Header 鈕 | `false` | `settings` + Firestore | 登入後是 / 登出失 | `html.dark`（多處元件未覆蓋） | ⚠️ 部分有效＋登出丟失 | 保留並覆蓋全站；**同步存於裝置級 `vocabmin_ui_prefs_v1`**，登出/未登入不閃白 |
| 介面語言 (`lang`) | 雙按鈕 | `'zh'` | `settings` + Firestore | 登入後是 / 登出失 | 僅 8 檔 23 key | ❌ **嚴重殘缺** | 全站字典化＋修 I2/I3/I4/I5＋**同步存於 `vocabmin_ui_prefs_v1`**＋登入頁可切 |
| Gemini / MW API Keys | 鎖定密碼欄 | `''` | 僅本機 `settings_${uid}`（不上雲） | 是（登出清） | 全 AI 與查詞端點 | ✅ 有效（錯誤提示路徑過時） | 保留安全隔離；修正 `server.ts:1058` 舊路徑提示並改從統一 store 讀取 |
| 版本號 (`APP_VERSION`) | 唯讀 | `'1.8.1'` | `changelog.ts:573` | N/A | Login / Settings | ⚠️ `storage.ts:1952` 匯出寫死 `'7.2-react'` | 全站統一讀 `APP_VERSION`＋自動測試斷言等於 `package.json`；匯出檔改分 `schemaVersion` 與 `appVersion` |

#### C.2 散落他處之設定與使用者偏好

| 項目 | 所在位置 | 儲存位置 | 現況驗證 | 本輪處置方案 |
|---|---|---|---|---|
| `basicMode`, `mergeReview`, `autoPlayAudio`, `srsDecayEnabled` | `types/index.ts`、`translations.ts` | `AppSettings` | ❌ **4 項死設定** | 從 UI 與字典清除；型別標 `@deprecated` 維持雲端相容 |
| `AppSettings.speechRate` & `voiceURI` | `AIAssistantView`、`FloatingAI` | `AppSettings`（合法白名單） | ❌ **有讀無寫** | **在設定頁「學習與語音」補齊控制項＋試聽鈕**；全站共用 `speakWithSettings()`；閱讀器語音改連動同步更新 |
| `homeConfig.cardStyle` & `widgets` 編輯 | `HomeView`、`WidgetGalleryDrawer` | `data/homeConfig` | ⚠️ 與 `themeStyle` 衝突 | 廢除編輯 UI，底層透傳保留相容 |
| `dailyGoalTarget` | `HomeView:155,2115` | **雙重儲存**（獨立 key + `homeConfig`） | ⚠️ 雙寫冗餘 | 收斂至 **`homeConfig.dailyGoalTarget` 單一來源**，移至首頁進度條與設定頁可調 |
| `autoAdvanceOnCorrect` | `StudyHubView:102` | `vocabmin_auto_advance_${uid}` | ⚠️ 僅本機、未響應切帳號 | 納入 `uid` 統一本機 UI 偏好物件，標註本機偏好 |
| `listViewMode` / `sortBy` | `WordListView:68,320` | `settings` / `vocabmin_list_sort_${uid}` | ✅ / ⚠️ 分散 | `listViewMode` 維持雲端同步；`sortBy` 納統一 `uid` 本機偏好 |
| `ReaderSettings` (12 項) | `ArticleReaderView:218` | `data/readerSettings` | ⚠️ 手動 Pull 後未即時更新 UI | 由 `App.tsx` / `SettingsContext` 統一下傳，解決 Pull 後不同步 |
| `sessionLastSelectedCategory` | `AddWordModal:149` | **模組全域變數** | ❌ **登出跨帳號污染 + 刷新歸零** | 改為 **`vocabmin_last_cat_${uid}`**（登出由 `clearUserDataForUid` 自動清空） |
| `pomo_*` / `speed_streak_*` | `HomeView:259,425` | 按日期散落 key | ✅ 但產生孤兒 key | 隨廢除番茄鐘小工具停寫，加輕量過期鍵清理 |

---

## 3. 整合重設計規格摘要

### 3.1 Notion 風格設計系統（`src/index.css` + `src/components/ui/`）
- **單一 Token 來源**：以 `:root` / `.dark` + `@theme inline` 定義暖中性畫布（Light `#FFFFFF`/`#F7F7F5` + 暖墨 `#37352F`；Dark `#191919`/`#202020`/`#262626` + `#ECECEB`），全階內文／次要／輔助文字皆驗證 **WCAG AA ≥ 4.5:1**（修正深色暖灰 `#9B9A97` 與淺色 `#787774` 對比度）。
- **Tailwind v4 正確分層**：所有 `.vm-*` 收進 `@layer components`；移除三層 mesh、光暈球、毛玻璃、`translateY` 漂浮、4 類無效 class 與動態字串拼接；全域尊重 `prefers-reduced-motion` 與高辨識 `:focus-visible`。
- **共用基礎元件（`src/components/ui/`）**：`Button`（嚴格 Primary / Secondary / Danger / Ghost 4 變體，手機 ≥48px 熱區）、`Input` / `Switch`（`role="switch"`）、`Badge`（Notion Property Tag 低飽和色）、`Card`（1px 細框零陰影）、`ModalShell` / `DrawerShell`（統一封裝 `useDialogA11y`、點背景關閉、48px 帶 `aria-label` 關閉鈕）、`EmptyState`、`Toast`（全站唯一，移除閱讀器重複 Toast）。
- **字體與英語學習排版**：系統無襯線中英混排（去外部 Google Fonts）；詞頭（16/28–32px Bold）、音標（13–14px Mono 與詞頭呼吸間距 ≥8px）、釋義（14–15px 行高 ≥1.6）、例句（左側 `2px` 引文線不斜體）、數字一律 `tabular-nums`。
- **首頁減法（Notion 單欄 3 核心區，`max-w-4xl`）**：
  1. **極簡頁首 ＋ 極速查詞收詞列**：右側純文字 inline 指標（`unique` 單字數 / 待複習 / 連續天數，與單字庫 100% 同口徑）；單行搜尋框（修 I4 中文 Enter 改為提示搜尋字庫或一鍵問 AI）＋下方一行**最近活躍分類快速膠囊**（點選即鎖定收詞分類或跳該分類）。
  2. **今日學習行動 Callout（動態無矛盾）**：`0 字` 誠實引導新增首個美劇分類與生字；`有待複習` 主按鈕「開始複習」，若今日有新收錄生詞則於同卡附次行動「複習今日新增 N 字」（不另起彩色大卡）。
  3. **最近收錄清單（Notion 緊湊列表，6–8 字）**：頂部附活躍分類篩選膠囊＋`▶ 複習此分類`；底部單一極簡可折疊區放「今日目標（可調 `dailyGoalTarget`）與熟練度細進度條」。
- **Floating AI 避讓規範**：測驗作答中、任何 Modal/Drawer 開啟中、或單字庫批次列啟用時 **100% 隱藏**；作答頁改於題卡右上角放靜態 Ghost「問 AI」鈕；常態改為克制 `48×48` 表面按鈕（去紫粉霓虹球）。
- **設定頁重構**：改為 Notion Settings 4 分區（桌面左側欄／手機頂部分段）：`一般與外觀`、`學習與語音`、`同步與備份`、`進階金鑰`。

### 3.2 看美劇學英文：新增單字與分類系統重做
- **1 秒全局喚起**：`Header` 常駐精簡「＋新增」（手機 48×48 圖示鈕）＋桌面快捷鍵 `Cmd/Ctrl+K`（查詞/新增）與無焦點按 `N`。
- **新增單字雙分頁（移出精選詞包干擾）**：
  - **單詞極速收錄**：頂部內聯 `CategoryCombobox` 自動鎖定 `vocabmin_last_cat_${uid}`（或當前所在分類）；消除預覽卡與表單雙重呈現；修復微調字詞就清空 `definitions` 的 bug；選填「🎬 劇中台詞」欄（直存 `Word.ex`，並提供一鍵呼叫既有 `/api/ai/article-lookup` 依台詞消歧）；底部預設主鈕 **「儲存並繼續」不關窗**、次鈕「儲存並關閉」；誠實雙來源標籤（英英辭典 vs 中文翻譯來源）。
  - **追劇批次收錄（零競態 2 秒草稿本）**：輸入框內容即時暫存 `vocabmin_batch_draft_${uid}`（登出即清）；放寬前端分詞（支援片語、`what's up?`、`24/7`、`term - 備註`）；批次預覽自動標示字庫既有重複詞、**保留 `data.meanings[]` 供點擊切換口語義項與行內編輯釋義**；底部改用 `CategoryCombobox` 支援當場建新分類歸入。
- **全站統一 `CategoryCombobox`（消滅所有原生分類 `<select>`）**：
  - 支援即時搜尋、鍵盤上下鍵、輸入不存在名稱原地按 Enter 新建、字數上限 `20 → 50`（符合 Firestore 100 字上限）、總數 ≥40 顯示 `N / 50` 配額提示、達 50 引導「合併分類」。
  - 顯示 **名稱確定性 Hash 柔和色點 ＋ 分類名 ＋ 單字數**，依最近收詞時間自動 MRU 排序（剛新建 0 字分類暫置頂）。
- **單字庫（`WordListView`）與分類管理重做**：
  - 移除固定高度雙捲軸；桌面版（`lg:`）採 `220px` 可收合純淨左側分類欄（系統視圖：`全部`、`⭐ 收藏`、`📥 待整理/未分類` ＋ 我的分類支援 `/` 斜線虛擬階層折疊 ＋ 折疊 0 字空分類）；390px 手機版改為單一 `48px` 分類按鈕展開 **Bottom Sheet**。
  - **新帳號不再預塞 6 個考試空分類**（明確存 `customCategories: []` 區分新舊帳號，空狀態改提供一鍵套用自選範本）。
  - **1–2 步換分類**：桌面列表／卡片點分類 Tag 原地彈出 `CategoryCombobox`（1 步同步該詞全釋義）；手機版進 `WordDetailModal` 頂部 48px 大按鈕換分類（2 步防誤觸）。
  - **安全「合併分類」**：側欄 `⋯` 選單與 `CategoryManagerModal` 支援將分類 A 併入分類 B（固定順序：`handleBatchUpdateTermsCategory` → `handleDeleteCategory(..., { silent: true })`，100% 複用既有同步函式，中斷絕不丟字）；刪除全面改用 `ConfirmModal`（消滅原生 `confirm()`）。
  - **批次多選升級**：支援全選當前篩選、桌面 `Shift+Click` 連選、底部列用 `CategoryCombobox` 移分類（支援 5 秒復原；**批次刪除則走 `ConfirmModal` 不做寫後 Undo 以保護 tombstone 同步一致性**）。
- **分類 → 複習閉環**：單字庫分類標頭直達 **`▶ 複習此分類`**；`StudyHubView` 支援 `initialStudyCategory`、`⭐ 收藏`、`today_added`；若該分類 `Lv0–1` 為 0 字自動放寬為全部熟練度並顯示提示；結算頁可一鍵回到該分類字庫。

### 3.3 中英文切換（i18n）與設定單一來源架構
- **分域型別安全字典（`src/i18n/`）**：拆為 `common`, `nav`, `home`, `list`, `study`, `reader`, `ai`, `settings`, `auth`, `toast`, `dict`；以 TS 編譯期保證 `en: Record<TranslationKey, string>` 零缺漏，支援 `{var}` 參數插值與開發期警告。同步更新 `<html lang>`、`document.title`、`Intl.DateTimeFormat`。
- **I2 結構化投影**：`StudyHubView` 與 `HomeView` 選項改存結構化參考，透過 `useMemo` 依 `settings.lang` 即時投影顯示文字，切語言**不重洗、不丟已答狀態**；`activeStudyQuestion.def` 與 `speedTag` 同步用 `getWordDisplayDef(..., settings.lang)`。
- **I3 結構化來源標籤**：後端 `word-all-meanings` / `article-lookup` 補回傳 `dictionaryEdition`、`translationProvider`、`mwFallbackReason`，前端共用 `<DictSourceBadge />` 在全站（新增/詳情/閱讀器）誠實雙語渲染。
- **裝置級 UI 偏好與三層 Settings Store**：
  - `vocabmin_ui_prefs_v1`（不隨登出清除）：存 `{ lang, darkMode }`，首次造訪依 `navigator.language`（`zh*`→`zh`，其餘→`en`）；登入拉雲端時若本機尚未顯式切換則套用雲端並寫回裝置鍵，登出保留當前語言與深色不閃跳。
  - `SettingsContext` 統一管理 `settings`、`homeConfig`、`readerSettings`，消除 `HomeView` 與 `ArticleReaderView` 的各別讀寫分裂；新增 `uid` 級本機偏好皆帶 `_${uid}` 尾綴確保登出自動清光。

---

## 4. 分階段實作順序與每階段驗收標準

每個階段結束都必須獨立通過 **`npm run lint`（`tsc --noEmit`）＋ `npx tsc --noEmit --noUnusedLocals` ＋ `npm test` ＋ `npm run build`**，再進入下一階段：

### Phase 0：本機基準盤點與護欄鎖定（不動樣式與業務邏輯）
- **工作項目**：
  1. 本機啟動開發伺服器（訪客模式、不動真實資料），補齊簡報 §2 所要求之「現況基準截圖」（主要畫面 × 桌面/390px × 淺/深色），驗證清單 A 中所有「待本機實測」項並記錄基準結果。
  2. 修正 `storage.ts:1952` JSON 匯出寫死 `'7.2-react'`，拆清 `schemaVersion` 與 `appVersion: APP_VERSION`，並在 `tests/regression.test.ts` 新增斷言 `APP_VERSION === package.json.version`。
- **驗收標準**：
  - 既有 42 項回歸測試 + 新增版本一致測試全綠；`lint` / `build` 全過；無修改任何 UI 樣式與同步邏輯。

### Phase 1：地基三件套（Notion Design Tokens + i18n 引擎 + Settings 單一來源）
- **觸及檔案**：`index.html`、`src/index.css`、新建 `src/components/ui/*`、新建 `src/i18n/*`（先遷 `common`/`nav`/`settings`/`auth`/`toast`/`dict`）、新建 `src/contexts/SettingsContext.tsx`、`src/components/SettingsModal.tsx`、`src/components/ConfirmModal.tsx`、`src/components/CambridgeModal.tsx`、`src/components/AILoadingStatus.tsx`、`src/main.tsx`、`src/App.tsx`（僅外殼 Toast/Confirm 文案與 SettingsContext 接線，不動同步函式）。
- **工作項目**：
  1. 重建 Notion 淺/深色 `@theme inline` token，將 `.vm-*` 全數包入 `@layer components`，清除 mesh/光暈/無效 class，壓縮 `vocabmin-icon.png` 為 WebP。
  2. 建立型別安全 `useI18n()`、`vocabmin_ui_prefs_v1` 裝置級持久化、`<html lang>` 與日期格式同步。
  3. 重做 `SettingsModal.tsx`（Notion 4 分區、深色全覆蓋、`role="switch"`、3 色 Notion 主色映射到 `indigo/mocha/emerald` 白名單、移除 `themeStyle` UI、補語音 `speechRate`/`voiceURI` 控制＋試聽、`appNickname` 400ms debounce、清理 4 個死設定、修正 `server.ts:1058` API Key 錯誤路徑提示）。
  4. 於 `tests/regression.test.ts` 加入 3 道自動化守門測試：① 字典 `zh`/`en` key 集合與 `{var}` 插值 100% 對稱且無空值；② `settings`/`homeConfig` 寫入 payload 符合 `firestore.rules` 白名單（含 `accentColor` 7 色與 `themeStyle`）；③ 硬編碼中文與無效 CSS class 靜態掃描（帶 `PENDING_I18N_FILES` allowlist 逐期清零）。
- **驗收標準**：
  - 設定頁每一個選項皆滿足「即時生效→重整保留→顯示與行為一致」，假開關數 = 0；登出後語言與深色不閃回預設；新舊測試與 `lint`/`build` 全過。

### Phase 2：看美劇核心重做（新增單字流程 ＋ 分類系統）
- **觸及檔案**：新建 `src/components/CategoryCombobox.tsx`、`src/components/AddWordModal.tsx`、`src/components/EditWordModal.tsx`、`src/components/WordListView.tsx`、`src/components/WordDetailModal.tsx`、`src/components/CategoryManagerModal.tsx`、`src/components/Header.tsx`、`src/services/storage.ts`（僅新帳號空預設分類判定與版本號，不動同步邏輯）、`src/utils/wordBatch.ts`。
- **工作項目**：
  1. `Header` 加常駐「＋新增」（手機 48px）＋全域 `Cmd/Ctrl+K` 與 `N` 快捷鍵。
  2. 建置全站共用 `CategoryCombobox`（搜尋、原地新建、50 字上限、50 分類配額提示、確定性 Hash 柔和色、MRU 活躍排序）。
  3. 重做 `AddWordModal`（`vocabmin_last_cat_${uid}` 記憶上次分類、消除雙重預覽、修改字清釋義 bug、「儲存並繼續」不關窗、選填台詞進 `ex`＋按鈕複用 `/api/ai/article-lookup`、移除精選詞包 Tab；批次分頁加 `vocabmin_batch_draft_${uid}` 暫存草稿本、放寬前端分詞、保留 `meanings[]` 行內切義項）。
  4. 重做 `WordListView`（移除固定高度雙捲軸、桌面 220px 可收合 `/` 虛擬階層側欄、手機 48px Bottom Sheet、桌面 1 步／手機詳情頁 2 步換分類、分類頁頭 `▶ 複習此分類`、多選 Shift 連選＋批次移分類 5 秒 Undo、批次刪除走 `ConfirmModal`）。
  5. 重做 `CategoryManagerModal`（新增「合併分類」安全複用既有批次改分類＋刪分類、移除原生 `confirm()`）。
  6. 全數套用 Notion token、深色模式與 `src/i18n/list.ts` 字典，將上述檔案移出 `PENDING_I18N_FILES`。
- **驗收標準**：
  - 新增純函式單元測試：合併分類順序安全、確定性色標一致性、`vocabmin_last_cat_${uid}` 與草稿本登出清除、新帳號空分類不誤傷舊帳號、`wordBatch` 口語片語分詞不回歸。
  - 訪客模式實測「3 秒草稿連記 → 批次切換口語義項 → 新建美劇分類 → 1 步改分類 → 合併分類 → 一鍵進複習」全流程順暢無誤。

### Phase 3：首頁減法 ＋ 複習測驗閉環 ＋ 全站外殼統一
- **觸及檔案**：`src/components/HomeView.tsx`、`src/utils/homeConfig.ts`、`src/components/StudyHubView.tsx`、`src/components/MobileNav.tsx`、`src/components/LoginView.tsx`、`src/components/FloatingAIAssistant.tsx`、`src/components/MarkdownRenderer.tsx`、`src/App.tsx`（移除 `WidgetGalleryDrawer` 引用、傳遞 `articles` 給 `HomeView` 修漏傳 `uid`、傳遞 `initialStudyCategory`）。
- **工作項目**：
  1. 重做 `HomeView` 為 Notion 單欄 3 核心區（廢除 `isEditMode` 與 `WidgetGalleryDrawer`、修 I4 搜尋框中文 Enter 提示、修 U7 空狀態與數字口徑矛盾、修 `L2437` 改吃 `articles` prop、移除 3 張白底 JPG、收斂 `dailyGoalTarget` 單一來源）。
  2. 改造 `StudyHubView`（結構化選項投影修 I2 即時切語不丟作答、補 `STARRED` 與 `today_added` 篩選、Lv0–1 為空智慧放寬防呆、結算頁移除白底 JPG 與補閉環動作、修 48px 選項觸控、語音走統一 `speakWithSettings`）。
  3. 統一 `Header`、`MobileNav`（英文不折行溢出）、`LoginView`（加語言切換＋去白底圖＋去光暈）、`FloatingAIAssistant`（作答/Modal/批次列 100% 隱藏，作答頁改題卡右上靜態鈕）、`MarkdownRenderer` 套用 Notion token 與字典；刪除 5 張未用白底 JPG 引用。
  4. **集中執行第一次中期訪客實測截圖**（首頁、單字庫、新增、複習、設定、登入 × 桌面/390px × 淺/深 × 中/英）。
- **驗收標準**：
  - 新增 I2 測驗選項語言即時重投影單元測試通過；`StudyHubView` 進行中切換語言，題目/選項/回饋標籤即時更新且不重置作答。
  - 390px 手機零雙捲軸、零浮動 AI 遮擋、零英文底欄截斷、0 字狀態文案完全誠實。

### Phase 4：巨無霸模組最小手術（閱讀器＋AI 工作台）＋ 後端 I3／對話語言對齊
- **觸及檔案**：`src/components/ArticleReaderView.tsx`（分區塊最小手術）、`src/components/AIAssistantView.tsx`（分區塊最小手術）、`src/i18n/reader.ts`、`src/i18n/ai.ts`、`src/services/tts.ts`、`server.ts`（嚴格限定 Tier 1/2 最小改動）。
- **工作項目**：
  1. `ArticleReaderView.tsx`（不動 60 state 與 8 overlay 掛載邏輯）：補 ~10 行接通 `autoAILookup` 真開關；閱讀器語速/聲音同步全域設定；移除重複 Toast 改用全域 Toast；按映射表分區塊置換 1,094 處硬編碼與 55 行裸 `text-slate-400`、清 `py-0.2`/`scrollbar-none`、7 處 `✕` 補 `aria-label` 與 44–48px 熱區；抽 353 行 UI 文案至 `src/i18n/reader.ts`。
  2. `AIAssistantView.tsx`（不動 AI 指令邏輯）：分區塊置換 636 處硬編碼與 3 處確認無 `dark:` 淺色殘留（`L1731,2035,2353`）、修 `CEFR` 空格、收斂 6 模式卡在手機高度；抽 162 行文案至 `src/i18n/ai.ts`。
  3. `server.ts` 最小改動：Tier 2（`word-all-meanings`、`article-lookup`）補結構化來源欄位修 I3；Tier 1（`assistant` tutor、`article-chat`、`analyze-sentence`）接 `uiLang` 參數（跟隨介面語言並服從當則提問語系）；**嚴禁觸碰 Tier 3（弱點考官等）**。
  4. 清空 `PENDING_I18N_FILES` allowlist，全站靜態守門測試 0 違規。
- **驗收標準**：
  - 新增 I3 雙語來源標籤測試；既有 42 項測試（含後端解析/同步）100% 全綠；`ArticleReaderView` 8 個 overlay 的 Esc / focus trap / `inert` 與 `autoAILookup` 開關雙向實測通過；`AIAssistantView` 深色模式零淺色殘留。

### Phase 5：全站總驗收與「下面改、上面查」獨立審查
- **工作項目**：
  1. 執行完整指令驗證：`npm run lint`、`npx tsc --noEmit --noUnusedLocals`、`npm test`、`npm run build`，保留實際輸出。
  2. 本機訪客模式執行完整驗收矩陣：**主要畫面 ×（桌面 / 390px 手機）×（淺色 / 深色）×（中文 / 英文）** 截圖對照，並逐項實測設定頁「切換→驗證效果→重整保留→登出隔離」。
  3. 清理測試資料，核對 `git diff` 確認：**未改 `firestore.rules`、未改第 5 輪同步殘留、無外洩 key、未 push/deploy**。
  4. 產出逐項對照 `UI_REDESIGN_BRIEF_2026-12-24.md` 的修復報告，交由**獨立審查代理組（「上面查」）**複核無誤後，回報使用者並等待部署指示。
- **驗收標準**：簡報 §4 全數 7 項驗收標準 100% 勾選通過。

---

## 5. 工作量、風險等級與 Antigravity 額度消耗預估

> **說明**：全程**禁用 Carbon**（高風險邏輯與獨立審查採 Neon High；機械批次編輯採 Helium High）。下表「預估輪數與額度級別」係依實測檔量（前端 >25,000 行）估算，實際消耗仍受瀏覽器驗收重試與大檔重讀次數影響，故不虛構精確百分比。

| 階段 | 涉及檔案數／約略淨改動量 | 技術風險 | 建議模型策略（勿用 Carbon） | 預估輪數 (turns) | 相對額度消耗 |
|---|---|---|---|:---:|:---:|
| **Phase 0：基準盤點與護欄** | 基準截圖＋`storage.ts` 1 處＋測試 | 低 | Neon High + Browser 訪客截圖 | 6–10 | **低** |
| **Phase 1：地基三件套** | ~12 檔（含新建 `ui/`、`i18n/`、`SettingsContext`）/ ~1,200–1,600 行 | **中**（Tailwind v4 layer + 規則相容） | Neon High 規劃/定介面；Helium High 實作 | 12–18 | **中** |
| **Phase 2：新增單字＋分類重做** | ~8 檔 / ~1,400–2,000 行 | **中高**（高頻互動＋合併分類同步順序） | Neon High 規劃；Helium High 實作 | 16–24 | **中高** |
| **Phase 3：首頁減法＋複習閉環** | ~9 檔 / ~1,300–1,800 行 | **中高**（I2 投影＋390px 版面＋中期截圖） | Neon High 規劃；Helium High 實作 | 14–22 | **中高** |
| **Phase 4：兩大巨無霸最小手術＋I3** | 3 大檔（7,225 行範圍內局部替換）＋2 字典檔 / ~1,000–1,500 行 | **高**（大檔上下文重、8 overlay a11y） | 分區塊精準 edit，嚴禁整檔重寫 | 18–28 | **高（最大佔比）** |
| **Phase 5：總驗收＋獨立審查** | 測試補齊＋全矩陣截圖＋獨立審查組複核 | 低中（取決返工） | 獨立 Neon High 審查組（「上面查」） | 12–18 | **中** |
| **總計** | **~30–35 檔 / ~5,000–7,000 行淨改動** | **整體可控（中高）** | **全程免 Carbon，每階段設檢查點** | **~78–120 turns** | **總量中等偏高（額度充裕下可完整落地並留審查餘裕）** |

### 防範無謂燒額度的 4 個執行紀律
1. **大檔嚴禁反覆全檔讀寫**：Phase 4 處理 `ArticleReaderView.tsx` 與 `AIAssistantView.tsx` 前，先寫好完整 token 映射表與 `reader.ts`/`ai.ts` 字典，採行段分塊批次替換。
2. **嚴守後端最小改動**：絕不順手改動 Tier 3 AI Prompt 或 `syncOrchestrator.ts`，避免連環 debug 翻倍消耗。
3. **白名單測試先行**：Phase 1 先上 `firestore.rules` 白名單與 i18n 對稱測試，杜絕 Phase 5 才發現 `permission-denied` 返工。
4. **集中兩次完整截圖矩陣**：僅於 Phase 3 末（核心流程完工）與 Phase 5（全站收尾）跑全站瀏覽器截圖矩陣，Phase 1/2/4 以 `lint + test + build` 快速驗證。

---

## 6. 核准前請確認的 3 個微調決策點（皆已附建議預設值）

若您無特別調整意見，核准本計畫後將直接按下列**建議預設值**依序執行 Phase 0 → Phase 5：

1. **閱讀器 `autoAILookup` 開關處置**：
   - **建議預設（工程＋審查共識）**：用 ~10 行真正接通既有手動查詢按鈕 UI（預設 `false` 手動點擊省額度，或開啟後點字自動查），零假開關且實用。
   - *備選（UX 意見）*：直接從設定頁移除該開關，閱讀器一律點字即查。
2. **首頁次要小工具（速測、7 天打卡、弱點單字）去留**：
   - **建議預設（四方共識）**：廢除抖動編輯模式與 `WidgetGalleryDrawer`，首頁只留清淨 3 區＋底部極簡可折疊進度條；速測與弱點集中於「複習測驗」頁。
   - *備選*：在首頁底部可折疊區額外保留「每日一句／7 天熱力圖」開關。
3. **首次造訪語言偵測規則**：
   - **建議預設**：無本機紀錄時依 `navigator.language` 判斷（`zh*` → 繁體中文，其餘 → English），並於登入頁與設定頁皆可隨時切換持久化。
   - *備選*：首次造訪一律預設繁體中文，僅在使用者手動切換後記住。

---

> **請使用者檢閱本方案**：確認或提出修改意見後，再指示開始實作（可指定一次跑完各階段，或每完成一階段回報確認）。**未獲核准前不會修改任何程式碼，也不會執行 push 或部署。**
