# VocabMin「暖紙筆記本」視覺重做與體驗修復方案（WARM_PAPER_PLAN_2026-12-29）

- **日期**：2026-12-29
- **狀態**：**僅方案定稿，等待使用者核准（0 行程式碼修改、未 commit / push / 部署）**
- **目標方向**：A「暖紙筆記本」（米白紙感底色、英文襯線標題、陶土橘主色、鼠尾草綠輔色、深夜暖棕書房深色模式），徹底淘汰已作廢的 Notion 冷白/冷灰黑風格與殘留舊紫藍風格。
- **依據文件**：
  - [WARM_PAPER_BRIEF_2026-12-29.md](file:///c:/Users/user/Desktop/Apps/vocabmin/WARM_PAPER_BRIEF_2026-12-29.md)
  - [WARM_PAPER_REFERENCE_2026-12-29.webp](file:///c:/Users/user/Desktop/Apps/vocabmin/WARM_PAPER_REFERENCE_2026-12-29.webp)
  - [REDESIGN_FIX_REPORT_2026-12-25.md](file:///c:/Users/user/Desktop/Apps/vocabmin/REDESIGN_FIX_REPORT_2026-12-25.md)

---

## 0. 本輪實際使用的指令與多 Agent 分工紀錄

| 指令 / 工具 | 實際使用狀態 | 角色與具體產出 |
|---|---|---|
| `/swarm` | ✅ **已實際執行** | 建立 4 立場辯論（嚴守**零 Carbon**、全員 read-only 不改碼）：<br>• `designer`（`Gemini Helium (High)`）：雙模式暖紙 Tokens、WCAG AA 實算、紙紋與字體策略、`accent.ts` 白名單遷移、裝飾克制邊界。<br>• `ux-pm`（`Gemini Neon (High)`）：10 大畫面資訊架構、三欄 vs 混合單欄辯論、12 項手機實測瑕疵逐項定位、看劇收詞流強化。<br>• `engineer`（`Gemini Helium (High)`）：舊色票/冷色殘留量測、巨檔切批與架構評估、保護檔 0 行守衛與額度估價。<br>• `reviewer`（`Gemini Neon (High)`）：獨立魔鬼代言人，抓出黑底霓虹大腦 Logo、暗色 `.vm-btn-danger:hover` 對比失守（`2.69:1`）、`muted` hover/active 跌破 AA、P1 低估與 4 項使用者拍板點。 |
| `/browser` | ✅ **已實際執行** | 透過 `browser` 子代理（`flash`）於本機 `http://localhost:3000` **純訪客模式**盤點全站桌面 `1440×900` 與手機 `390×844`、淺/深色、中/英文畫面；**0 console errors**；結束時已乾淨登出並確認回到 0 字登入頁（本機開發伺服器亦已關閉）。<br>主機驗證來源：`http://localhost:3000`（`blocked_origins: none`）；主機紀錄最新截圖：`C:/Users/user/.gemini/antigravity/brain/35826e77-0604-46a7-884e-a304d36828d5/browser_evidence/2db2413c-6cd0-457d-85d4-97ed632bdf4b/final_step_89.png`。 |
| `/boost` | ➖ 未使用 | 屬使用者端對話快捷指令，agent 無法主動呼叫；本輪已透過多立場 `/swarm` 與 Round 2 交叉審查涵蓋深層推演與風險檢驗。 |
| `/teamwork` | ➖ 未使用 | 屬使用者端對話快捷指令，agent 無法主動呼叫；本輪以 `/swarm` 完成多角色協作討論。 |

### `/browser` 現場實測總診斷（摘要）
- **冷 SaaS 外殼**：`LoginView`、`HomeView`、`WordListView`、`StudyHubView`、`SettingsModal` 現行採純白 `#FFFFFF` / 冷炭 `#191919` + 1px 灰線 + 高飽和 Notion 藍 `#2383E2` 主鈕，右上角 `+ Add` / `+` 在安靜的單色版面上顯得突兀。
- **AI Tutor 嚴重割裂**：
  - 全頁 `AIAssistantView` 深色模式是一塊**深藏青 `slate-900` (`#0F172A`)** 卡片硬塞進暖炭 `#191919` 外殼，搭配**亮紫→靛藍漸層啟用卡**、亮紫機器人頭像與靛藍送出鈕；且 **390×844 手機版上方 Hero + 2×3 模式卡把對話串與輸入框擠出可視區 / 產生雙層捲軸**。
  - `FloatingAIAssistant` 外框雖已轉為白/炭，但內部仍留亮紫機器人頭像、紫藍 prompt chips（**桌/機最右側 chip 皆被容器橫向裁切**）與粉藍禁用送出鈕。
- **ArticleReaderView 割裂**：書架頁留有發光紫藍圖示、紫藍漸層「AI 專屬撰寫文章」按鈕與靛藍篩選膠囊；閱讀內頁深色模式工具列是一條**深藏青 `slate-900`** 長條，上面同時放紫藍「語音朗讀」、靛藍「AI 伴讀導師」、琥珀「生詞庫」、翠綠「隨堂測驗」大撞色。
- **頭號破功盲點（`reviewer` 檢視實檔發現，協調者已複驗）**：[public/vocabmin-icon.png](file:///c:/Users/user/Desktop/Apps/vocabmin/public/vocabmin-icon.png) 是**黑底霓虹紫青發光拼圖大腦**，直接出現在 `Header`、`LoginView`、`index.html` favicon 上，放在暖紙襯線標題旁會瞬間破功回「玩具 / 賽博感」。

---

## 1. 待使用者拍板的 4 個關鍵決策點

> 四方（設計 / UX / 工程 / 審查）已對核心技術與美感規範達成高度共識；僅以下 4 項涉及範圍取捨或視覺偏好，請核准後再開始實作：

| # | 決策點 | 建議預設（四方共識） | 備選方案 |
|---|---|---|---|
| **1** | **桌面版整體佈局** | **A. 混合暖紙書桌（推薦）**：保留頂欄主導覽 + 單欄畫布 + 右側滑出式暖紙 AI 抽屜（重用 `.vm-drawer-right`，`380–420px` 預設收合）。兼顧 1280px 筆電、`WordListView` 左分類欄與閱讀器，零 `App.tsx` 骨架重寫風險。 | **B.** 依參考圖重寫全站為「常駐左側邊欄 + 中欄 + 常駐右側 AI 欄」（需重構 `App.tsx` 導覽與 `useDialogA11y` 非阻斷側欄，工時與回歸風險倍增；且 1280px 筆電會壓縮單字表與閱讀器）。 |
| **2** | **品牌 Logo 汰換** | **A. P0 一併換新（推薦）**：將黑底霓虹紫青大腦 `vocabmin-icon.png` 替換為「暖陶土開卷書本」SVG 徽章（引用僅 4 處：`index.html:12-13`、`Header.tsx:77`、`LoginView.tsx:37/110`；同步更新 favicon，`apple-touch-icon` 備援暖紙 PNG）。 | **B.** 暫時保留舊 Logo，後續單獨處理。 |
| **3** | **桌面手帳裝飾尺度** | **A. 極簡枝葉、零膠帶（推薦）**：390px 手機已鎖死 **0 膠帶 / 0 插畫 / 0 獨立名言卡**；桌面首頁與登入頁僅留極細單色鼠尾草枝葉線條 SVG（≤1.5KB），**不貼和紙膠帶**，最穩避開可愛貼紙玩具感。 | **B.** 桌面主卡與登入卡各貼 1 條半透明和紙膠帶 + 獨立名言卡。<br>**C.** 全站純淨排版，零植物線條插畫。 |
| **4** | **`ArticleReaderView`（4,914 行 / 1,176 舊色票）排程** | **A. 同輪 P3 清零（推薦）**：納入本次正式釋出必做，但獨立排在 **P3 分 3 小批**（清單頁 → 閱讀內頁與深色工具列 → 伴讀/測驗彈窗），確保全站零紫藍割裂。 | **B.** 分兩回合：先實作並驗收 **P0–P2**（暖紙基礎 + 12 項瑕疵 + AI Tutor），確認手感後另開一回合專攻 P3 閱讀器，以分散 5 小時額度壓力。 |

---

## 2. 多立場辯論精華與關鍵轉折

1. **對比地雷被實算攔截**：`engineer` 用腳本驗證發現 `#ffffff` 配深色陶土橘 `#D97E56` 僅 `2.97:1`、配深色鼠尾草 `#8BB591` 僅 `2.30:1`（雙雙慘敗 WCAG AA）；`reviewer` 再抓出 `src/index.css` `.vm-btn-danger:hover` 硬寫 `color: #ffffff`（配暗色磚紅 `#E5827A` 僅 **`2.69:1`**），以及暗色 `muted` 在 `hover`/`active` 底上跌破 AA。**最終共識**：補齊 `--vm-danger-contrast`、拉高 `muted` 與暗色邊框亮度、全數以最嚴苛的 `elevated`/`active` 底層驗算 ≥ 4.5:1。
2. **隱藏的 Esc capture 衝突 bug**：`ux-pm` 與 `engineer` 驗證 [useDialogA11y.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/useDialogA11y.ts#L258) 使用 `window.addEventListener('keydown', ..., true)`（capture phase），搶先於 [CategoryCombobox.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/CategoryCombobox.tsx#L93) 的 `document` bubble phase，導致開著分類選單按 Esc 會**直接關掉整個 `AddWordModal`**。**最終共識**：在 `CategoryCombobox` / Bottom Sheet 展開時標記 `data-vm-popover-open="true"`，由 `useDialogA11y` 先放行。
3. **手機裝飾與襯線體克制邊界**：`ux-pm` 挑戰 `designer` 防止參考圖中的膠帶、咖啡杯、名言卡搶走 390px 手機第一屏高度，也禁止 12–14px 繁中小字套襯線造成糊字。**最終共識**：390px 手機 **0 佔高裝飾**，僅靠暖紙色票 + 2.8% 微紙紋 + 襯線大標題立住手帳感；襯線僅限 `≥20px` 英文/數字標題與閱讀器可選正文字體，其餘一律無襯線系統字。
4. **手機頂欄標籤去矛盾**：`reviewer` 抓出 `ux-pm` 第一版仍留兩顆 icon-only 鈕，與瑕疵 #1 自相矛盾。**最終共識**：390px 頂欄右側 3 顆全帶文字（`+ 新增` 暖陶土鈕 + `深色/淺色` 與 `設定` 圖示上 + 10px 短標下，總寬 ~280px < 366px），低頻易誤觸的「登出」移至 `SettingsModal` **第 1 分頁頂部單行帳號條**（不再藏在第 3 分頁 `Sync & Backup`）。
5. **拒絕「20 行最小手術」重演**：`engineer` 掃描出 `AIAssistantView.tsx` 665 處、`ArticleReaderView.tsx` 1,176 處、`FloatingAIAssistant.tsx` 61 處舊色票。**最終共識**：徹底清除 AI Tutor（P2，含手機 2×3 改單行活頁籤 + 固定底欄）與閱讀器（P3 分 3 小批），不留半成品雙視覺系統。
6. **#8 禁用按鈕治本**：`/browser` 證實 `opacity: 0.48` 讓禁用主鈕呈粉藍/淡橘像可點。**最終共識**：廢除主鈕半透明 `:disabled`，改用**中性紙質禁用色票**（`opacity: 1`）+ 即時筆數引導。

---

## 3. 全站視覺語言規範（Warm Paper Notebook Design System）

### 3.1 雙模式色票 Tokens（WCAG 2.1 ≥ 4.5:1 驗算）

#### 淺色：「米白手寫手帳」
| Token | Hex / Value | 用途與對比說明 |
|---|---|---|
| `--vm-canvas` | `#F5EFE6` | 燕麥米紙外層底（僅此層鋪微紙紋） |
| `--vm-surface-subtle` | `#EFE6D8` | 側欄 / 次層區塊底 |
| `--vm-surface` | `#FBF7F0` | 主卡片 / 輸入內底（**保持純淨無噪點**） |
| `--vm-surface-elevated` | `#FFFDF8` | 彈窗 / 抽屜 / Popover |
| `--vm-surface-hover` | `#EAE0D0` | Hover 底（互動文字升階 `ink-secondary`） |
| `--vm-surface-active` | `#E1D4C0` | Active / Pressed / 禁用按鈕底 |
| `--vm-border` / `strong` | `#E0D3C0` / `#C9B9A2` | 柔和暖米邊線 |
| `--vm-text-primary` | `#2D241E` | 主墨色（對 canvas/surface/subtle ≥ 12.28:1） |
| `--vm-text-secondary` | `#57483D` | 次墨色（≥ 7.08:1） |
| `--vm-text-muted` | `#655548` | 輔助墨色（on `canvas` **6.24:1**，on `active #E1D4C0` **4.88:1**） |
| `--vm-accent`（陶土橘） | `#B45630`（hover `#994624`） | 配 `--vm-accent-contrast: #FFFBF5`（**4.72:1** / hover 6.26:1；棄用 `#C2633A` 因僅 3.96:1） |
| `--vm-accent-soft` / `text` | `#F3E1D4` / `#984321` | on soft **5.23:1**、on canvas **5.81:1** |
| `--vm-success`（鼠尾草綠） | `#3E6647`（實心鈕 `#4E7857` 配 `#FFFBF5` 4.91:1） | soft `#E4EDE4`（**5.49:1**）、border `#C5D5C4` |
| `--vm-warn`（蜂蜜琥珀） | `#875214` | soft `#F6E8CC`（**5.34:1**）、border `#E5CEA1` |
| `--vm-danger`（磚紅陶） | `#A8352E`（hover `#8E2B25`） | `--vm-danger-contrast: #FFFBF5`、soft `#F8E2DF`（**5.27:1**）、border `#E7BEB9` |
| `--vm-info`（煙燻梅紫） | `#534880` | soft `#EBE6F4`（**6.58:1**）、border `#D1C8E3` |
| AI 使用者氣泡 `.vm-bubble-user` | `#EFE3D2` | 配 `#2D241E`（**12.00:1**），避免滿屏亮橘刺眼 |
| Warm Shadows | `rgba(62,42,24,0.05/0.08)`、`rgba(45,30,18,0.16)` | 取代冷灰黑陰影 |

#### 深色：「深夜暖棕書房」（淘汰冷灰黑 `#191919` 與藏青 `#0F172A`）
| Token | Hex / Value | 用途與對比說明 |
|---|---|---|
| `--vm-canvas` | `#1D1814` | 深焙胡桃紙底（僅此層鋪微紙紋） |
| `--vm-surface` | `#251F1A` | 主卡片（純淨無噪點） |
| `--vm-surface-subtle` | `#2E2620` | 次層區塊 |
| `--vm-surface-elevated` | `#332B24` | 彈窗 / 抽屜 / Popover |
| `--vm-surface-hover` | `#3B3128` | Hover 底 |
| `--vm-surface-active` | `#463B30` | Active / 禁用底 |
| `--vm-border` / `strong` | `rgba(239,230,216,0.13)` / `0.22` | 提亮防低亮度 OLED 糊成暗泥 |
| `--vm-text-primary` | `#EFE6D8` | 暖米白墨色（≥ 12.01:1） |
| `--vm-text-secondary` | `#C7B9A8` | 次墨色（≥ 7.73:1） |
| `--vm-text-muted` | `#B5A695` | on `hover` **5.35:1**、on `active #463B30` **4.59:1** |
| `--vm-accent`（暖陶土） | `#D97E56`（hover `#E2926D`） | 配 `--vm-accent-contrast: #1D140F`（**6.10:1** / hover 7.39:1；**嚴禁配白字**） |
| `--vm-accent-soft` / `text` | `rgba(217,126,86,0.17)` / `#EEA887` | on soft+`elevated` **5.41:1**、on surface 6.31:1 |
| `--vm-success`（鼠尾草） | `#8BB591`（配 `#141C16` **7.55:1**） | soft-text `#9EC6A4`（on soft+`elevated` **5.45:1**） |
| `--vm-warn`（暖琥珀） | `#DFAC63` | soft-text `#E8BA77`（on `elevated` **5.57:1**） |
| `--vm-danger`（暖磚紅） | `#E5827A`（hover `#EC9790`） | `--vm-danger-contrast: #1D140F`（**6.73:1** / hover 8.11:1；**修舊 `#fff` 2.69:1 慘敗**），soft-text `#EE968E`（**4.78:1**） |
| `--vm-info`（煙燻紫） | `#B6A7DF` | soft-text `#C6B9EB`（on `elevated` **5.59:1**） |
| AI 使用者氣泡 `.vm-bubble-user` | `#3B2F26` | 配 `#EFE6D8`（**10.48:1**） |

> **Z-index 階梯（統一鎖死，防彈窗/選單互撞）**：`MobileNav (z-40)` < `Modal / AddWordModal (z-[60])` < `ConfirmModal (z-[80])` < `Mobile Bottom Sheet (z-[100])` < `CategoryCombobox Portal (z-[120])`。
>
> **其他共用色票修正**：
> - `src/utils/categoryHelpers.ts` `NOTION_TAG_PALETTE`（現行含 `#2383e2`、`#5b4bb7`、`#eaf3f6`、`#f6edf2` 冷色）改為 **8 色低彩度礦物色點**。
> - `src/index.css` `select.vm-input` SVG chevron 由冷灰 `%238b8882` 改為暖褐 `%23655548`（淺）/ `%23B5A695`（深）。
> - **禁用按鈕統一規則**：`.vm-btn-primary:disabled` / `.vm-btn-secondary:disabled` 廢除 `opacity: 0.48` 半透明主色，改為 `background-color: var(--vm-surface-hover); color: var(--vm-text-muted); border: 1px solid var(--vm-border); opacity: 1; cursor: not-allowed;`（對比 ≥ 5.3:1 淺/深，視覺上徹底呈現「不可點擊」而非「淡橘/粉藍假可點」）。

### 3.2 `firestore.rules` 7 色白名單零改動遷移
不修改 `firestore.rules`、不做任何 DB 寫入遷移；將 [src/utils/accent.ts](file:///c:/Users/user/Desktop/Apps/vocabmin/src/utils/accent.ts) 重構為 `WARM_ACCENTS`（同步更新 `tests/regression.test.ts` import 或暫留 `NOTION_ACCENTS` re-export alias，確保 P0 Gate 直接綠燈；僅 3 組 × 淺/深 = 6 條 selector，僅覆寫 `--vm-accent*` 5 個變數），並加上清楚 JSDoc 註記 DB key 為歷史白名單相容層：
- `'indigo'`（**預設**，亦接手 `ocean`/`sunset`/`cyber`/`rose` fallback）→ **陶土橘 Terracotta**（`#B45630` / `#D97E56`）— 所有新舊帳號立即無痛切換為暖紙陶土感。
- `'emerald'` → **鼠尾草綠 Sage**（`#4E7857` / `#8BB591`）。
- `'mocha'` → **胡桃墨色 Walnut Ink**（`#4A3B31` / `#D8CBB8`，淺 10.39:1 / 深 11.03:1）。

### 3.3 紙感紋理策略（零閱讀干擾、護手機 GPU）
- **僅鋪外層 `--vm-canvas`**，主閱讀卡 `#FBF7F0` / `#251F1A` 維持純淨無噪點，避免小字與釋義起霧。
- 預設採用單張 `128×128` 無縫單色 SVG `feTurbulence`（`baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"`）靜態 Data URI（淺色不透明度 `0.028–0.03`、深色 `0.022–0.025`）。
- **效能退路**：嚴禁 `background-attachment: fixed`、全螢幕 `fixed` overlay + `mix-blend-mode`、動態 filter；若低階 Android 實測滾動掉幀，即替換為預渲染 `128×128` 單色微粒 **PNG（~2–4 KB）** Data URI，成本恆定零重繪。

### 3.4 字體配對與 `font-scale-*` 相容
- **不下載整包 `Noto Serif TC`**（CJK woff2 切片多、慢網 FOUT 猛、增加首次負載）。
- `--font-serif`：**Google Fonts 僅載 Latin `Newsreader`**（variable `wght 400..600` + `400 italic`，~30–45 KB，`preconnect` + `display=swap`），fallback `"Iowan Old Style", Georgia, "Songti TC", "PMingLiU", serif`。
- `--font-sans`：**零下載系統無襯線字** `"PingFang TC", "Microsoft JhengHei", "Noto Sans TC", ui-sans-serif, -apple-system, sans-serif`。
- **襯線白名單（嚴禁繁中小字襯線）**：僅限 `≥20px` 問候語 `h1`、登入大標、品牌字標、今日複習大數字、閃卡正面/詳情/X 光室英文單字頭，以及閱讀器內使用者主動選 `serif` 模式。英文 display 用 `tracking-[-0.015em] leading-[1.2]`；中文標題禁止負字距、維持 `leading-[1.4]`；手機輸入框 ≥ `1rem` 防 iOS 自動縮放。
- 維持 `html.font-scale-{normal,medium,large}`（16/17/18px），所有標題與元件尺寸以 `rem` 驅動。

### 3.5 圓角、邊框與裝飾克制邊界
- 圓角收斂至 `rounded-xl` (12px) / `rounded-2xl` (16px)，全站拔除 `rounded-3xl`、`backdrop-blur`、`bg-gradient-*` 與 `shadow-indigo-*`。
- 虛線框每頁最多 1–2 處語意邊界（如空狀態快速建分類槽、筆記框）。
- **手機 390px**：**0 膠帶、0 插畫、0 獨立名言卡**。
- **桌面（依拍板 #3 預設 A）**：僅首頁與登入頁保留極細單色鼠尾草枝葉線條 SVG（≤1.5KB，`aria-hidden`），**預設零和紙膠帶**，其餘功能頁保持安靜留白。

---

## 4. 全站 10 大畫面一致性方案

> **特別聚焦：`+ Add word` 與 `AI Tutor`**
> - **右上角 `+ Add word`**：徹底告别刺眼 `#2383E2` Notion 藍。改為「暖陶土壓紋紙籤鈕」（`bg-accent text-accent-contrast rounded-[10px]`、柔和暖邊 `1px solid rgba(120,52,22,0.16)`、暖微陰影）。手機 390px 顯示帶字 `+ 新增` / `+ Add`（~72px），與另外兩顆帶字系統鈕（`深色/淺色`、`設定`）並排。
> - **`AI Tutor`（全頁 + 浮動/右側滑出抽屜）**：共用 `.vm-bubble-ai`（暖白卡 + **鼠尾草綠柔底星徽頭像**）、`.vm-bubble-user`（柔燕麥淺褐氣泡）、`.vm-tab-index`（索引活頁籤）。**徹底拔除所有 `indigo`/`violet`/`slate-900`/亮紫機器人/漸層**。浮動 AI 升級為**右側滑出式暖紙書頁抽屜（`380–420px`，重用 `.vm-drawer-right`）**；全頁 `AIAssistantView` 6 分區全部收斂，手機 `<md` 將 Hero + 2×3 高卡片改為「單行精簡標題 + 單列橫滑活頁籤 + `100dvh` 固定底欄輸入」。

| # | 畫面 | 暖紙一致化設計與互動細節 |
|---|---|---|
| 1 | **首頁 (`HomeView`)** | 襯線大問候語（修 4 時段含凌晨 `23–04`）+ 日期 + 暖杏連續天數膠囊 → 搜尋/收詞紙槽（`query` 空時 `pr-3`）+ MRU 分類膠囊 → 今日待複習焦點紙卡（0 字空狀態於下方補**單張克制暖紙新手筆記卡**：起手追劇分類快建槽 + 1–2 個可點示範字直帶 `AddWordModal`）→ 編號式最近收錄清單。 |
| 2 | **單字列表 (`WordListView`)** | 桌面暖紙可收合 `w-56` 分類書籤欄 + 暖紙卡片/表格；手機採「48px 分類 Bottom Sheet（**補接 `useDialogA11y` 支援 Esc**）+ 固定 2 層工具列（第 1 行搜尋+多選，第 2 行單顆 `篩選` popover + 排序）」。保留 1/2 步換分類、5 秒 Undo 與多選。 |
| 3 | **新增單字 (`AddWordModal`)** | 層級拉高至 `z-[60]`（優於 `MobileNav` `z-40`），footer 改 100% 實色 `bg-surface-subtle` 杜絕 `MobileNav` 透出。單詞分頁改 `AutoResizeTextarea`（手機 checkbox+POS+delete 首列、`def`/`defEn`/`ex` 全寬獨立換行）；批次分頁顯示即時解析筆數並採中性禁用態；dirty 時 Esc/遮罩/X 彈輕量確認條。 |
| 4 | **分類選擇器 / 管理 (`CategoryCombobox` / `CategoryManagerModal`)** | 8 色低彩度礦物色點；手機 `<sm` `CategoryCombobox` 改開 Bottom Sheet 絕不遮彈窗標題；桌面優先下展並依剩餘高度縮 `max-h`；開啟時設 `data-vm-popover-open="true"` 防止 Esc 連帶關掉外層彈窗。保留搜尋、Enter 新建、50 配額與安全合併。 |
| 5 | **複習 (`StudyHubView`)** | 中央大留白暖紙閃卡（單字頭 `≥20px` 襯線）+ 鼠尾草/陶土進度條。保留 `autoAdvance`、碼錶與分類直達複習。 |
| 6 | **測驗 (`StudyHubView`)** | 紙質選項卡 + 鼠尾草正解 / 磚紅誤答 + `--vm-danger-contrast` 正確對比。保留 `projectStructuredOptions` 即時中英切換不重洗題目與錯題重練。 |
| 7 | **AI Tutor（`AIAssistantView` + `FloatingAIAssistant` + `MarkdownRenderer`）** | 見上方專區；另修正 `FloatingAIAssistant` 初始歡迎語 `id === 'copilot-init'` 於渲染層動態走 `t('ai.fab_welcome')`（解除 `localStorage` 舊中文殘留），prompt chips 改精簡 2–3 顆可換行不裁切，並補齊 26 行中文 i18n。 |
| 8 | **文章閱讀器 (`ArticleReaderView`)** | 暖紙最自然主場——書架頁拔除紫藍漸層 CTA 與靛藍篩選膠囊；閱讀內頁深色工具列告別深藏青 `slate-900`，改暖胡桃工具列 + 鼠尾草/暖黃溫和生詞標記。保留純淨閱讀、中英對照、手動/自動查詞與朗讀。 |
| 9 | **設定 (`SettingsModal`)** | 維持 4 分區零假開關。**第 1 分頁頂部新增 44px 單行帳號狀態與「登出 / 登入」入口**；手機 `<sm` 分頁改 `grid-cols-4`（透明底 + 底部 2px 陶土細線 + 52–56px 高度），中英短標（`外觀`/`學習`/`同步`/`金鑰`；`Look`/`Study`/`Sync`/`Keys`）皆零截斷。修 `L282` 硬寫前景色與 `L420` 硬寫全形冒號。 |
| 10 | **登入頁 (`LoginView`)** | 暖紙手帳封面（新陶土開卷書本 Logo + 襯線大標 + 3 張特色紙卡 + 暖紙登入卡），清除 `i18n/core.ts` 內過時的「Notion 風格/配色」文案；`App.tsx` 的 6 處 `setLoginError` 全數雙語化。 |

---

## 5. 12 項手機版實測瑕疵 + `/browser` 新發現逐項修法表

| # | 瑕疵項目 | `/browser` 現場判定 | 程式碼根因定位（精確檔名 / 行號） | 具體修法 | 階段 |
|---|---|---|---|---|---|
| 1 | 頂欄圖示無文字標籤 | CONFIRMED | [Header.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/Header.tsx#L118-L175)：`+` 文字 `hidden sm:inline`，登出 `hidden xl:inline`，深淺/設定無字。 | 390px 右側保留 3 顆**全帶文字**：陶土 `+ 新增` / `+ Add` + `深色/淺色` + `設定`（圖示上+10px 短標下）；登出移入 `SettingsModal` 第 1 分頁頂部。 | P1a |
| 2 | 空狀態下半頁過空 | CONFIRMED | [HomeView.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/HomeView.tsx#L333-L350) 與 `L417`：`totalUnique === 0` 時隱藏整個下半區。 | 下方補**單張克制暖紙新手筆記卡**（追劇分類快建槽 + 1–2 個可點示範字）。 | P1a |
| 3 | 搜尋 placeholder 截斷 | ZH CONFIRMED / EN OK | [HomeView.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/HomeView.tsx#L238-L242) 寫死 `pr-24` + `i18n/home.ts:11` 繁中 20 字。 | `query.trim()` 空時改 `pr-3`；繁中縮短為 `搜尋字庫，或輸入英文快速收詞…`。 | P1a |
| 4 | 設定分頁標籤截斷 | CONFIRMED（EN `Sync & Back` 且 ZH `進階金鑰` 截為 `進`） | [SettingsModal.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/SettingsModal.tsx#L196-L215) 橫向 `overflow-x-auto no-scrollbar` 搭配長標。 | `<sm` 改 `grid-cols-4` 圖示上 + 短標下 + 2px 陶土底線，中英雙語 4 頁全見零截斷。 | P1a |
| 5 | 英文模式 toast / 文字殘留中文 | CONFIRMED（儲存跳 `單字修改成功！`；Settings 含全形 `：`） | `App.tsx` **34** 處內聯中文 `showToast(...)` + L1794–1821 **6** 處 `setLoginError(...)` + L1915–1918 直接拼貼 `res.error`；`SettingsModal.tsx:420` 硬寫 `：`；`FloatingAIAssistant.tsx` 26 行中文與 `copilot-init` 快取。 | 全數收進 `i18n/`（同步錯誤僅在 UI 層映射 `res.conflict`/狀態碼，不動 `storage.ts`）；L420 冒號依 `lang` 切換；加靜態守衛禁 `showToast(`/`setLoginError(` 內聯 CJK。 | P1a / P2 |
| 6 | 分類選單遮住彈窗標題 | CONFIRMED | [CategoryCombobox.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/CategoryCombobox.tsx#L58-L68) `flipUp` 在手機鍵盤彈起時上翻蓋住 `AddWordModal` 標題列。 | 手機 `<sm` 改開 Bottom Sheet；桌面優先下展並限制 `max-h` 不越 dialog 頂緣。 | P1b |
| 7 | 釋義 / 例句單行框截斷 | CONFIRMED | `AddWordModal.tsx:559/616–660/874` 與 `EditWordModal.tsx:286/298` 皆為單行 `<input type="text">`。 | 抽出共用 `AutoResizeTextarea`（最高 ~120px）；手機義項改全寬獨立換行。 | P1b |
| 8 | 批次按鈕禁用態不明 | CONFIRMED（亮天藍/粉藍白字像可點） | [src/index.css](file:///c:/Users/user/Desktop/Apps/vocabmin/src/index.css#L289) `:disabled` 僅 `opacity: 0.48`；`AddWordModal.tsx:698–715` 缺筆數引導。 | 廢除半透明主色，改中性禁用色票（`opacity: 1`）；按鈕即時顯示解析筆數與禁用提示。 | P0 / P1b |
| 9 | Esc 無確認關窗 | CONFIRMED | `AddWordModal.tsx:100` 未傳 `onEscape`；且 `useDialogA11y.ts:258`（capture）搶攔 `CategoryCombobox.tsx:93`（bubble）。 | `data-vm-popover-open` 優先序守衛；`isDirty` 時 Esc/遮罩/X 彈輕量確認條（「繼續編輯 / 放棄關閉」）。 | P1b |
| 10 | 篩選列擠兩行 | CONFIRMED | `WordListView.tsx:558–637` 把搜尋/詞性/熟練度/排序/檢視/多選全塞同一個 `flex-wrap`。 | 手機固定 2 層：第 1 行搜尋+多選，第 2 行單顆 `篩選` popover（含計數 badge）+ 排序。 | P1b |
| 11 | 空狀態文案與介面不一致 | CONFIRMED | `i18n/list.ts:24/47/173`、`i18n/home.ts:18`、`i18n/core.ts:74/117/326/369`（殘留 Notion 語彙）。 | 4 處文案對齊實際按鈕與暖紙語彙；首頁空狀態實裝建分類入口。 | P1a |
| 12 | 凌晨問候語錯誤 | PARTIAL（22:32 顯示 `晚安`；00–04 程式碼確認） | [HomeView.tsx](file:///c:/Users/user/Desktop/Apps/vocabmin/src/components/HomeView.tsx#L79-L84) `if (h < 12) return morning`。 | 改 4 時段：`05–11` 早安、`12–17` 午安、`18–22` 晚安、`23–04` 夜深了 / Late night。 | P1a |
| **新A** | AI 手機版擠掉對話框 | `/browser` 發現 | `AIAssistantView.tsx:900`（`grid-cols-2` 3 行卡）與 `:951`（寫死 `min-h-[520px]`）。 | `<md` 改單行精簡標題 + 橫滑暖紙活頁籤 + `100dvh` 固定底欄輸入。 | P2 |
| **新B** | 浮動 AI 右側 chip 裁切 | `/browser` 發現 | `FloatingAIAssistant.tsx:600` 橫向容器寬度不足。 | 精簡為 2–3 顆短 chip 並允許換行，消除硬裁切。 | P2 |
| **新C** | `MobileNav` 透出彈窗底部 | `/browser` 發現 | `AddWordModal.tsx:454/911` `z-50` + 半透明 `bg-surface-subtle/50` footer。 | 拉高至 `z-[60]`（優於 `MobileNav` `z-40`），`ModalShell` 與 `AddWordModal` footer 改 100% 實色。 | P1b |
| **新D** | 手機分類 Bottom Sheet 忽略 Esc | `/browser` 發現 | `WordListView.tsx:967` 原生 overlay 未接 `useDialogA11y`。 | 補接 `useDialogA11y` 支援 Esc 與焦點管理。 | P1b |

---

## 6. 功能面不倒退保護清單與紅線守則

### 嚴格 0 行變更保護檔（本輪與實作輪皆保持 `git diff` 為空）
1. [firestore.rules](file:///c:/Users/user/Desktop/Apps/vocabmin/firestore.rules)（615 行）
2. `src/utils/syncOrchestrator.ts`（451 行）
3. `src/utils/serverHelpers.ts`（994 行）
4. `src/services/storage.ts`（2,488 行）

### 功能零倒退清單
- 中英文全站即時切換（`vocabmin_ui_prefs_v1` 裝置級偏好登出保留）。
- 設定 4 分區真開關（TTS 語速/聲音/試聽、`reviewLimit`、`autoAILookup`、`appNickname` debounce、無效 `themeStyle` 已移除）。
- 看劇草稿本（`parseTvDraftLines` 含 `24/7` 防誤截、記憶上次分類、儲存並繼續、`meanings[]` 行內切換）。
- 統一分類選擇器（`CategoryCombobox`、50 上限、8 色礦物圓點、安全合併 A→B）。
- 韋氏查詞與誠實雙語來源標籤（`<DictSourceBadge />`）。
- StudyHub `projectStructuredOptions` 即時切語言不重洗題目、不丟作答。
- 既有 **51 / 51** 回歸測試全數保留通過。

### 新增「暖紙衛生守衛」靜態測試（P4 加入 `tests/regression.test.ts`）
- 禁用舊冷色與殘留樣式：`indigo-`、`violet-`、`purple-`、`bg-slate-`、`dark:bg-slate-`、`rounded-3xl`、`backdrop-blur`、`#2383e2`、`#191919`、`#529cca`（allowlist 隨階段收斂至歸零）。
- 禁用暗色對比地雷：`bg-accent text-white`、`bg-danger text-white`、`bg-success text-white` 及實心語意鈕硬寫 `#ffffff`；檢查 `:disabled` 不走半透明主色。
- 驗證 `WARM_ACCENTS` 所有 DB key 均在 `ALLOWED_ACCENT_COLORS` 白名單內。
- 禁用 `showToast(` 與 `setLoginError(` 內聯中文字串。

---

## 7. 工程殘留實測基準與分階段實作計畫

### 現行舊樣式殘留實測（`src/` 掃描）
| 檔案 | 行數 | 舊樣式 hits（冷色/白底/漸層/模糊/3xl） | 備註 |
|---|---|---|---|
| `src/components/ArticleReaderView.tsx` | 4,914 | **1,176**（`indigo=300`, `violet=80`, `slate=600`, `grad=39`, `blur=9`, `dark:=485`） | 排 **P3 分 3 小批**清零；未接 `useI18n` |
| `src/components/AIAssistantView.tsx` | 2,370 | **665**（`indigo=153`, `slate=387`, `r3xl=17`, `dark:=300`） | 排 **P2** 徹底清零；未接 `useI18n` |
| `src/components/FloatingAIAssistant.tsx` | 634 | **61**（`indigo=18`, `slate=29`, `dark:=24`） | 排 **P2** 清零 + 補 26 行中文 i18n |
| `src/components/MarkdownRenderer.tsx` | 486 | **8** | 排 **P2** 清零 |
| `src/utils/homeConfig.ts` | 587 | **74**（`COLOR_THEMES` 遺留死碼） | **延後不改**，避免浪費額度 |
| 其他核心元件（`Header`、`HomeView`、`WordListView`、`StudyHubView`、`AddWordModal`、`SettingsModal`、`LoginView`、`App.tsx`） | — | 核心冷色 **0** | 僅 `categoryHelpers.ts`（色點）與 `SettingsModal.tsx:282`（硬寫 hex） |

### 分階段路線圖（額度參考：Gemini 週剩 92% / 5h 剩 80%，不用 Carbon）

| 階段 | 範圍與改動檔案 | 預估改動 | Gate 驗證 | 預估 5h 額度消耗 |
|---|---|---|---|---|
| **P0：暖紙基礎與對比修復** | `index.css`（雙模式 tokens、`--vm-danger-contrast`、中性 `:disabled`、暖褐 chevron、2.8% 微紙紋）、`index.html`（`Newsreader` Latin + 視拍板換 Logo）、`accent.ts`（`indigo`→陶土橘）、`categoryHelpers.ts`、`SettingsModal.tsx:282` | 5–6 檔 / ~250 行 | `lint` + `unused` + `test` + `build`、WCAG 實測 | ~5% |
| **P1a：外殼、設定、問候語與 i18n** | `Header.tsx`、`SettingsModal.tsx`（4 格雙語 + 頂部帳號登出條 + L420 冒號）、`HomeView.tsx`（4 時段問候 + 空狀態單卡 + placeholder）、`App.tsx`（34 `showToast` + 6 `setLoginError` + `res.conflict` UI 映射）、`i18n/*` | ~6 檔 / ~280 行 | `lint` + `unused` + `test` + `build`、390/1440 截圖 | ~7–9% |
| **P1b：追劇收詞流與 Bottom Sheet** | `useDialogA11y.ts`（`data-vm-popover-open`）、`CategoryCombobox.tsx`（手機 Bottom Sheet + 防遮標題）、`AddWordModal.tsx`（`AutoResizeTextarea` + dirty 條 + 實色 `z-[60]` + 批次筆數提示）、`EditWordModal.tsx`、`WordListView.tsx`（2 層篩選 + Bottom Sheet Esc）、`ModalShell.tsx` | ~6 檔 / ~320 行 | `lint` + `unused` + `test` + `build`、互動實測 | ~8–10% |
| **P2：AI Tutor 徹底統一**（分 2 小批） | `MarkdownRenderer.tsx`、`FloatingAIAssistant.tsx`（右側 `.vm-drawer-right` + `copilot-init` 動態 i18n + chips 不裁切 + 26 行中文）、`AIAssistantView.tsx`（6 分區 665 hits + 手機單行活頁籤與 `100dvh` 固定底欄） | 3 檔 / ~980 行（class 替換為主） | 每批 `tsc`；收尾 `lint`+`test`+`build` + AI 桌/機淺深截圖 | ~15–20% |
| **P3：`ArticleReaderView` 清零**（硬切 3 小批） | `ArticleReaderView.tsx`：① L4348–4914 書架清單頁 → ② 閱讀內頁與深色工具列 → ③ 伴讀/測驗/查詞彈窗（依拍板 #4 選同輪或下回合） | 1 檔 / ~1,100 行 class 替換 | 每批 `tsc`；收尾 `build` + 閱讀器雙模式截圖 | ~20–25% |
| **P4：守衛上鎖 & 終審驗收** | `tests/regression.test.ts` 新增暖紙衛生守衛、`git diff` 核對 4 保護檔 0 行變更、390/1440 淺/深/EN/ZH 訪客模式截圖驗收、清理暫存資料 | 1 檔 / ~80 行 | 全套 `lint`+`unused`+`test`+`build` + 獨立審查 | ~5% |

> **Gate 驗證統一指令**：`npm run lint; npx tsc --noEmit --noUnusedLocals; npm test; npm run build`

### 明確可延後項（Post-MVP，絕不偷塞或拖垮核心）
1. `src/utils/homeConfig.ts` 未接線的舊 `COLOR_THEMES`（74 hits）。
2. `Noto Serif TC` 繁中襯線字體（體積大、易 FOUT；目前英文襯線 + 系統無襯線最清晰）。
3. `AIAssistantView.tsx` 與 `ArticleReaderView.tsx` 全站內文英文 i18n（目前皆未接 `useI18n`，屬獨立大工程；英文模式維持既有雙語誠實提示）。
4. `≥1440px` 釘選常駐 `push-content` AI 側欄（P5，須額外自動收折 `WordListView` 左欄保主區 ≥840px）。

---

## 8. 使用者體感驗收尺（Acceptance Rubric）

1. **像暖紙手帳，不像玩具也不像 GitHub**：
   - 第一眼是溫潤米紙 + 襯線英文標題 + 陶土橘/鼠尾草點綴；深色是耐看「深夜暖棕書房」而非冷灰黑或深藏青。
   - 沒有黑底霓虹大腦 Logo、沒有過度貼紙/膠帶、沒有刺眼 Notion 藍。
2. **AI Tutor、閱讀器與 `+ Add` 零割裂**：
   - 右上角 `+ 新增` 融入暖紙頂欄（手機帶字可辨識）。
   - 全頁 `AIAssistantView`、右側抽屜 `FloatingAIAssistant`（及完成 P3 後的 `ArticleReaderView`）零紫藍漸層、零 `slate-900` 深藏青方塊；手機 AI 頁面開門就能看到對話與輸入框。
3. **看美劇大量加單字與分類順手**：
   - 單手在 390px 手機連續新增 3 詞、切草稿本批次預覽 3 詞：分類選單不遮標題、釋義/例句不截斷、禁用鈕明顯不可點、誤按 Esc 有防呆（開選單按 Esc 只關選單）、Bottom Sheet 可按 Esc 關閉、`MobileNav` 不透出。
4. **中英切換、設定與 12 項瑕疵全數過關**：
   - 英文模式走完「訪客登入 → 新增 → 編輯 → 收藏 → 分類 → 匯出」全程 **0 個中文 toast / 錯誤訊息 / 全形冒號**。
   - 設定 4 分區中英雙語皆無截斷，第 1 頁即可登出；12 項手機實測瑕疵逐項截圖消零；4 保護檔 0 行變更、51+ 項測試全數通過。
