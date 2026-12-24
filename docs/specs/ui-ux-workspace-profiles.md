# 專案技術規格書：OneStage 情境式工作台與 UI/UX 全面升級 (Workspace Profiles & Live/Prep Dual Mode)

> **版本：** v1.0  
> **日期：** 2026-12-24  
> **所屬專案：** `projects/onestage`  
> **狀態：** 共識定稿（待 `/to-tickets` 拆解工單）

---

## 1. 問題陳述 (Problem Statement)

OneStage 底層已具備廣播級旗艦導播機的完整能力（雙槽原生 60fps PowerPoint 含 VBA 與改字、ATEM 4 軌 DSK、PDF 無損局部放大、大慈恩／廣論查播、Zoom 虛擬螢幕淨空結界、會議插話降音、離線語音控場、60 秒黑盒子與 AI 同源控制），但現行主控台 UI/UX 存在五個結構性痛點：

1. **單一畫面硬塞給所有角色，新手門檻過高：** 只想播 PPT 與影片的一般使用者，一打開軟體就被 PVW/PGM 雙軌術語、DSK 4 軌、手抄稿、Zoom 結界、語音控場與數十個小按鈕淹沒。
2. **「備課（CRUD）」與「演出（Live）」混居，現場極易誤觸：** 課程流程與素材庫的每張卡片皆並排顯示 `預覽`、`播出`、`⭐`、`✏️`、`🗑️` 五個迷你按鈕，全畫面同時裸露超過 60 個按鈕，且雙擊流程直接上 PGM 無防呆鎖。
3. **下方 6 合 1 互斥 Tab 造成操作咽喉：** 資源查找（素材庫、大慈恩）、當前媒體控制（PPT 助手、字卡）、跨媒體常駐疊層（DSK 4 軌）與系統後台（AI/功能表）全擠在同一互斥分頁，無法「邊播主畫面、邊控時間倒數」。
4. **頂部工具列過載且色彩語意衝突：** 緊急鍵（`⬛ 黑屏救場`、`🗣️ 插話降音`、`🔇 靜音`）辨識度不足，低頻資訊（超長螢幕名稱與教學文字）卻佔據大量寬度；`舞台: 開` 與 `提醒: 開啟` 共用同色綠燈，稀釋 On-Air 警覺。
5. **亮白高亮度介面與隱藏功能零發現性：** 全白介面在昏暗音控室刺眼且干擾暗部監看；素材庫缺乏縮圖；工程除錯字樣 `StateRev #1` 外露。

---

## 2. 解決方案 (Solution Overview)

在不破壞既有 9 大底層引擎與單一狀態樹（`stage-store.mjs`）的前提下，建立**「一套底層引擎 × 四大情境工作台（Workspace Profiles）× 八顆白話積木 × 備課/演出雙模式」**資料驅動 UI 層：

1. **啟動 4 大情境卡片 ＋ 全自訂持久化：** 啟動時呈現「今天要執行哪種任務？」4 張大卡片（支援「記住我，下次直接進」與左上角隨時切換），每張卡的名稱、主題與預選積木皆可由使用者自訂保存。
2. **單軌直出預設、雙軌預監選配：** 除了「④ 視聽導播」預設雙軌 `PVW ⇄ CUT ⇄ PGM`，其餘 3 個一般使用者情境預設**單軌直出**（單擊流程即切上舞台 ＋ 下方超大 `▶ 下一個 (Next)` 順播鈕），有需要時再一鍵勾選加入雙軌預監。
3. **備課 / 演出雙模式一鍵秒切：** 頂部常駐 `[ ✏️ 備課 | 🎬 演出 ]` 快速切換開關；演出時隱藏所有編輯/刪除/匯入與工程雜訊，零誤觸；備課時完整開放編排、匯入與設定。
4. **依情境預設深淺雙主題：** 「④ 視聽導播」預設**深色暗房主題**；①②③ 預設**柔和淺色主題**（皆可手動切換），全系統貫徹嚴格色彩語意（綠＝PVW 安全預備、紅＝PGM On-Air / 緊急黑屏 / 直上警戒、琥珀黃＝降音 / 暫停 / 載入）。
5. **常駐 DSK 迷你控台 ＋ 監視器情境播控條 ＋ 頂部瘦身：** 釋放下方互斥 Tab 瓶頸，讓高頻操作（倒數 ±1m / ON AIR、PPT 翻頁、影音進度條）免切頁直達。

---

## 3. 使用者故事與驗收情境 (User Stories & Scenarios)

1. **作為一般簡報使用者（① 簡報放映）**，我希望打開軟體就能選「簡報放映」，畫面只留乾淨的柔和淺色流程清單、單一大舞台預覽、PPT/影片播控與醒目黑屏鍵；在「演出模式」下單擊項目或按超大 `▶ 下一個` 就能直接切播，完全不被 PVW/DSK/Zoom 等專業按鈕干擾。
2. **作為研討共學使用者（② 研討共學）**，我希望選「研討共學」時自動帶出廣海明月／廣論查播與字卡功能，且預設單軌直出、柔和淺色；若當天臨時想先預覽再上台，我可以一鍵勾選「雙軌預監」而不中斷正在播的畫面。
3. **作為線上會議主講／助教（③ 線上會議）**，我希望選「線上會議」時頂部顯著呈現 Zoom 狀態（分享簡報／切回人臉）、虛擬螢幕引導與大顆 `🗣️ 插話降音` / `🔇 靜音` 按鈕，同時隱藏與會議無關的手抄稿與複雜 DSK 編輯。
4. **作為專業視聽人員（④ 視聽導播）**，我希望選「視聽導播」時自動進入深色暗房主題與完整 `PVW ⇄ CUT ⇄ PGM` 雙軌（放大版 `CUT`），並且主畫面常駐「DSK 4 軌迷你控台」，讓我一邊播課程或廣海明月，一邊直接看倒數秒數與操作 `-1m / +1m / 暫停 / ON AIR / 全滅`。
5. **作為經常主辦特定活動的使用者**，我希望可以自訂 4 張啟動卡片的名稱、預設主題與勾選的 8 顆功能積木（甚至隨時還原出廠預設），並可勾選「記住我，下次直接進入」。
6. **作為現場操作員**，我希望在演出前能快速切到「✏️ 備課模式」拖曳排序、匯入素材、改名與刪除，開講前一秒切回「🎬 演出模式」自動鎖住所有破壞性按鈕，且切換過程絕不中斷舞台畫面。
7. **作為 AI 代理（AI-Native 同源）**，我希望能透過統一 CommandBus 指令切換情境工作台、開關功能積木、切換備課/演出模式與執行單軌順播 `RUNDOWN_NEXT`。

---

## 4. 架構與實作決策 (Implementation Decisions)

### 4.1 深模組劃分與檔案規劃（嚴守單檔 `< 400` 行與 0-DOM 解耦）

| 模組路徑 | 層級 | 職責說明 |
| :--- | :---: | :--- |
| `src/core/workspace-profile-logic.mjs` | 0-DOM Logic | 定義 4 套出廠情境卡、8 顆白話積木 ID、純函式狀態正規化、卡片自訂更新/重設、以及 `resolveWorkspaceVisibility(workspace)` 投影表 |
| `src/core/schema-workspace-specs.mjs` | Command Schema | 定義 `UI_PROFILE_SELECT`、`UI_PROFILE_UPDATE`、`UI_PROFILE_RESET`、`UI_WORK_MODE_SET`、`UI_THEME_SET`、`RUNDOWN_NEXT` 之強型別參數規格 |
| `src/core/workspace-command-handlers.mjs` | Core Handler | 處理上述指令、更新 `state.workspace` 與持久化觸發，並執行單軌 `RUNDOWN_NEXT` 順播邏輯 |
| `src/core/layout-dock-logic.mjs` | 0-DOM Logic (擴充) | 既有 4 大區磁吸邏輯補上 `hiddenPanels` 支援（當某區因情境隱藏時，鄰區自動撐滿，保留原比例記憶） |
| `public/theme-tokens.css` | Stylesheet | 統一定義 `:root[data-theme="light"]`（柔和淺灰白，非刺眼純白）與 `:root[data-theme="dark"]`（深灰暗房）變數與嚴格色彩語意 Token |
| `public/console-workspace-ui.js` | View | 渲染「啟動 4 卡選擇器」、左上角情境切換膠囊、頂部 `[✏️ 備課 \| 🎬 演出]` 秒切開關、與「8 顆積木自訂彈窗」 |
| `public/console-dsk-minibar.js` | View | 渲染常駐「DSK 4 軌迷你控台」（DSK1 字幕 / DSK2 角標 / CLK 時間 / TMR 倒數狀態、即時倒數秒數、`-1m / +1m / 暫停 / ON AIR / 全滅`、點編輯展開完整工作台） |
| `public/console-context-bar.js` | View | 依目前 PGM（或雙軌時 PVW/PGM）媒體類型自動切換監視器下方「情境播控條」（PPT 翻頁改字、影片/手抄稿時間軸與倍速、PDF 閱讀模式與縮放歸零、字卡翻頁）＋ 單軌超大 `▶ 下一個 (Next)` 鍵 |

---

### 4.2 狀態樹擴充與持久化（`state.workspace`）

於 `src/core/stage-initial-state.mjs` 新增頂層節點 `workspace`，持久化於 `data/workspace-profiles.json`（受 `updater-logic.mjs` `data/` 白名單保護）：

```json
{
  "activeProfileId": "presentation",
  "showLauncherOnStartup": true,
  "launcherDismissed": false,
  "workMode": "live",
  "themeOverride": null,
  "profiles": [
    {
      "id": "presentation",
      "name": "簡報放映",
      "subtitle": "只播 PPT 與影片",
      "icon": "📽️",
      "defaultTheme": "light",
      "modules": {
        "dualDeck": false,
        "pptHelper": true,
        "studyDeck": false,
        "dskOverlay": false,
        "zoomMeeting": false,
        "shotbox": false,
        "textDeck": false,
        "advancedControl": false
      }
    }
  ]
}
```

#### 四大出廠預設情境 × 八顆白話積木矩陣

| 積木 Key | 白話名稱 | ① `presentation`<br>簡報放映 | ② `study`<br>研討共學 | ③ `zoom`<br>線上會議 | ④ `broadcast`<br>視聽導播 |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `dualDeck` | 雙軌預監（PVW ⇄ CUT） | `false` | `false` | `false` | `true` |
| `pptHelper` | PPT 助手（縮圖／現場改字） | `true` | `true` | `true` | `true` |
| `studyDeck` | 廣海明月 / 廣論查播 | `false` | `true` | `false` | `true` |
| `dskOverlay` | 時間、倒數與字幕（DSK） | `false` | `false` | `false` | `true` |
| `zoomMeeting` | Zoom 會議與插話降音 | `false` | `false` | `true` | `false` |
| `shotbox` | 常用 6 格快捷盤 | `false` | `false` | `false` | `true` |
| `textDeck` | 字卡排版（含 .srt/.lrc） | `false` | `true` | `false` | `true` |
| `advancedControl` | 進階控場（語音／排動作／AI） | `false` | `false` | `false` | `false` |
| **預設主題** | `defaultTheme` | `light`（柔和淺色） | `light`（柔和淺色） | `light`（柔和淺色） | `dark`（深色暗房） |

*(核心底盤永遠保留：課程流程、素材庫、舞台/螢幕拓撲、🔇 靜音、⬛ 黑屏救場、⚙️ 系統抽屜。)*

---

### 4.3 積木對 UI 元素的投影規則 (`resolveWorkspaceVisibility`)

| 積木 / 狀態 | 畫面對應控制範圍 |
| :--- | :--- |
| `dualDeck = false`（單軌直出） | 隱藏 PVW 監視器與中央 CUT 欄，PGM 監視器自動撐滿寬度並標示「舞台輸出」；下方顯示超大 **`▶ 下一個（Next）`** 按鈕；演出模式下單擊流程項直接 `DECK_LOAD_SLOT(target: 'pgm')` |
| `dualDeck = true`（雙軌預監） | 顯示左綠 PVW ⇄ 中央放大版 `CUT (Space)` ⇄ 右紅 PGM；演出模式下單擊流程/素材項安全載入 PVW |
| `pptHelper` | 控制 Dock「PPT 助手」分頁與監視器 PPT 情境條之「現場改字 / 縮圖」入口 |
| `studyDeck` | 控制 Dock「手抄 / 廣論」分頁與監視器網頁／A-B 區間情境播控條 |
| `dskOverlay` | 控制常駐「DSK 4 軌迷你控台」與 Dock「DSK 工作台」分頁 |
| `zoomMeeting` | 控制頂部「Zoom 狀態膠囊」與高優先顯示「🗣️ 插話降音」按鈕 |
| `shotbox` | 控制左側下方「常用 6 格」面板（隱藏時課程流程自動佔滿整個左欄 100% 高度）；切至 `直上 PGM` 時整區加上紅色警戒外框 |
| `textDeck` | 控制 Dock「字卡」分頁 |
| `advancedControl` | 控制頂部「🗣️ 語音控場」、「🎙️ 錄動作」與 Dock「🤖 AI / 功能表」分頁（未開啟時 AI 端點仍可於背景運作，並可從 `⚙️ 系統抽屜` 檢視） |
| `workMode = "live"`（演出） | 隱藏流程/素材卡上的 `✏️`、`🗑️`、`⭐`、`＋ 加入`、`清空`、常用格 `×`；鎖定流程拖曳重排與雙擊直出；隱藏 `StateRev #1` 除錯文字；流程改緊湊單行＋明顯高亮 Current / Next |
| `workMode = "prep"`（備課） | 完整顯示新增、匯入、排序手把、改名、刪除、常用格編輯、素材庫縮圖管理 |

---

### 4.4 頂部工具列瘦身與系統抽屜規範

頂部工具列重組為清晰的三段式結構：
1. **左側（品牌 ＋ 情境 ＋ 環境燈）：** `ONESTAGE` ｜ 情境切換膠囊（如 `📽️ 簡報放映 ▾`，內含快速切換 4 卡與「⚙️ 自訂積木」）｜ `📺 舞台` ｜ 精簡 `🖥️ 螢幕` 燈（移除教學贅字）｜ `🎥 Zoom` 燈（依積木顯示）。
2. **中央（模式秒切）：** 醒目雙態切換開關 **`[ ✏️ 備課 | 🎬 演出 ]`**（快捷鍵 `Ctrl+Shift+M`）。
3. **右側（現場救命組 ＋ 系統抽屜）：** 獨立視覺區隔放置 **`🗣️ 降音`**（依積木或開啟中顯示）、**`🔇 靜音`**、高對比紅色系 **`⬛ 黑屏救場`**；最右端保留單一 **`⚙️`** 抽屜（集中收納：深/淺主題切換、字體縮放、↺ 排版歸位、Tailscale 通道、AI 埠與 Schema、系統遙測、🩺 60 秒黑盒子、🔄 版本更新）。

---

### 4.5 新增 CommandBus 指令協定（AI-Native 同源）

1. **`UI_PROFILE_SELECT`**：`{ profileId, dismissLauncher?: boolean, remember?: boolean }` — 切換當前情境並套用其預設積木與主題（若有 `themeOverride` 則重置回該情境預設主題）。
2. **`UI_PROFILE_UPDATE`**：`{ profileId, name?, subtitle?, defaultTheme?, modules?: Partial<Modules> }` — 自訂任一張情境卡的名稱、主題或 8 顆積木開關，即時生效並持久化。
3. **`UI_PROFILE_RESET`**：`{ profileId?: string }` — 還原指定卡片或全部 4 張卡片至出廠預設。
4. **`UI_WORK_MODE_SET`**：`{ mode: 'live' | 'prep' }` — 秒切演出／備課模式。
5. **`UI_THEME_SET`**：`{ theme: 'light' | 'dark' | 'auto' }` — 覆寫或跟隨情境預設深淺主題。
6. **`RUNDOWN_NEXT`**：`{ target?: 'pgm' | 'pvw' }` — 依目前 `pgm.cueId` 在 `state.rundown` 的索引推進至下一項（若目前未播任何流程項則從第 0 項開始；已達末項則回傳 `{ ok: true, atEnd: true }` 不循環、不報錯）。

---

### 4.6 邊界條件與例外防護

1. **演出中切換零中斷鐵律：** 切換情境（`UI_PROFILE_SELECT`）、勾選積木（`UI_PROFILE_UPDATE`）或切換備課/演出模式（`UI_WORK_MODE_SET`），**嚴禁**修改 `state.pgm`、`state.pvw`、`state.dsk`、`state.rundown` 或 `state.stageAudio` 的執行狀態。
2. **正在運作的軌道不因隱藏而失控：** 若使用者在 DSK 倒數進行中關閉 `dskOverlay` 積木，頂部仍保留迷你紅色警告徽章（如 `⏱️ DSK 輸出中`），點擊可一鍵撤下或重新展開，避免「隱藏後忘記關」。
3. **Dock 分頁自動回退：** 若當前停留在「手抄 / 廣論」分頁，切換到未開啟 `studyDeck` 的情境時，Dock 自動平滑切回「素材庫」分頁，絕不顯示空白頁。
4. **舊版資料升級無痛相容：** 首次啟動若無 `data/workspace-profiles.json`，自動建立 4 張出廠預設卡並開啟啟動選擇器；既有 `rundown.json`、`library`、`shotbox.json`、`dsk-favorites.json` 100% 保留不動。
5. **小窗與彈出窗相容：** 縮放至 `380 × 280` 或有面板透過 `↗` 獨立彈出時，情境切換與深淺主題（`data-theme`）同步套用至所有子視窗。

---

## 5. 測試策略與驗證接縫 (Testing Strategy)

### 5.1 測試接縫 (Test Seams)
* **0-DOM 核心狀態機接縫：** 直接透過 `StageStore.dispatch(cmd, payload)`（公共 CommandBus）測試所有新增指令與 `resolveWorkspaceVisibility()` 純函式輸出。
* **AI HTTP API 接縫：** 透過 `GET /api/ai/schema`、`GET /api/ai/state`、`POST /api/ai/dispatch` 驗證人類與 AI 100% 同源。
* **Live Reality E2E 真機接縫：** 透過 Electron 真機啟動主控台與舞台視窗，經由 CDP 檢查實際 DOM 幾何寬高（`> 0`）、`getComputedStyle` 色彩差分（Δ ≠ 0）與實體截圖親驗。

### 5.2 驗收標準 (Acceptance Criteria)
1. **核心邏輯單測 (`test/workspace-profile.test.mjs` 併入 `npm test`)：**
   - 4 套出廠情境卡與 8 顆積木預設值 100% 符合規格矩陣。
   - 呼叫 `UI_PROFILE_UPDATE` 自訂積木與名稱後，重載持久化資料仍完整保留；`UI_PROFILE_RESET` 可還原出廠值。
   - PGM 正在播放影片/PPT 時切換情境或切換 `workMode`，`state.pgm` 與 `state.dsk` 零變動。
   - `RUNDOWN_NEXT` 依序推進 `0 -> 1 -> ... -> n-1`，到達末項回傳 `atEnd: true` 且不循環覆蓋。
   - `test/feature-registry.test.mjs` 與靜態護欄（單檔 `< 400` 行、0-DOM 檢查）全數綠燈。
2. **Live Reality E2E 驗收 (`test/e2e-workspace-profiles.test.mjs`)：**
   - 首次啟動正確顯示 4 張情境卡片，點選「① 簡報放映」後 PVW 隱藏、PGM 撐滿、`▶ 下一個` 可見且主題為柔和淺色。
   - 切換至「④ 視聽導播」後，`getComputedStyle(document.body).backgroundColor` 產生明確深色差分（Δ ≠ 0），PVW / CUT / PGM 雙軌與常駐 DSK 迷你條皆具非零幾何尺寸。
   - 切換 `workMode: 'live'` 時，流程與素材卡上的編輯/刪除按鈕不可見（`hidden` 或幾何為 0）；切回 `prep` 後恢復可見。
   - 單軌模式下單擊流程項目與點擊 `▶ 下一個`，舞台真實輸出對應內容。
   - 全流程輸出實體截圖並經人工／AI `read_file` 視覺親驗，零水平溢位、零元素遮擋。

---

## 6. 不在範圍內 (Out of Scope)

1. 不重寫底層原生 PowerPoint COM/WGC 驅動、PDF 轉檔、Zoom 淨空結界、Sherpa-ONNX 語音引擎與 DSK 渲染核心。
2. 不更動舞台輸出視窗（`public/stage.html` / `stage.js`）之媒體合成協議。
3. 不移除既有「4 大區 `⠿` 磁吸互換」與「`↗` 獨立彈出視窗」能力（僅強化其與隱藏面板及雙主題的相容性）。
4. 本次不包含雲端帳號同步或跨電腦自動同步情境設定檔。

---

## 7. 後續指引 (Next Steps)

本規格書已定稿，建議下一步執行 **`/to-tickets`** 將其拆解為 **4 個垂直切片階段（Vertical Slices）** 的獨立工單，逐一實作並通過 `npm test` 與 Live Reality E2E 驗收：

* **Phase 1（骨架）：** 0-DOM `workspace-profile-logic` ＋ CommandBus ＋ 持久化 ＋ 啟動 4 卡選擇器與 8 顆積木自訂彈窗。
* **Phase 2（雙模與單軌）：** 頂部 `[✏️ 備課 | 🎬 演出]` 秒切 ＋ 單軌直出與超大 `▶ 下一個 (Next)` ＋ 防誤觸按鈕隔離。
* **Phase 3（暗房主題與控台重整）：** 深/淺雙主題 Token ＋ 頂部三段瘦身與救命三巨頭 ＋ 常駐 DSK 4 軌迷你控台。
* **Phase 4（情境感知與細節）：** 監視器情境播控條 ＋ 素材庫縮圖 ＋ 常用格直上紅框警戒 ＋ 移除工程除錯字樣 ＋ 完整 E2E 截圖驗收。
