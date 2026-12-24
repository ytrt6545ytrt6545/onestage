# OneStage (壹舞台) — 專案架構藍圖 (Project Blueprint)

---

## 一、 第一性原則願景 (First-Principles Vision)

**OneStage（壹舞台）** 是以第一性原則徹底重構的新世代講堂與活動導播控場系統，旨在根除舊版多視窗架構的「高記憶體、視窗互搶、防毒誤報、萬行巨石動 A 壞 B」四大痛點：

1. **單一合成舞台（Single Composited Stage Window）**：
   - 全場永遠只有 **1 個**無邊框合成舞台視窗。
   - **原生 PowerPoint 100% 動畫保留**：背景運行 `POWERPNT.EXE` 放映視窗，透過 Windows Graphics Capture (WGC / `desktopCapturer`) 以 **60fps 硬體視訊流（`<video>`）** 吸納進舞台畫布底層，連主控台 PVW / PGM 雙監視器亦零拷貝共用同一視訊流（**0 截圖輪詢、0 WPF 重工、0 Z-Order 哨兵**）。
2. **零腳本防毒免疫底座（Zero-Script Native COM）**：
   - **0 `.bat`、0 `.ps1` PowerShell、0 無名自編譯 `.exe`、0 全域視窗 Hook**。
   - 透過預編譯 N-API `koffi` 直接於主進程呼叫 Windows `ole32` / `oleaut32` `IDispatch` COM 與 `user32` Win32 API，徹底斷絕防毒軟體木馬啟發式誤判根源。
3. **單一 Chromium 內嵌網頁層（Shared Web Layer）**：
   - 大慈恩手抄稿與廣論時時聽（`lamrimlink.com`）收斂為同一套內建網頁視圖／畫布層，與主控台共用單一 Electron 核心，根除「5~6 顆外部 Chrome 吃爆 3~4GB 記憶體」與「有頭／無頭 DPR 換行不一致」問題。
4. **超輕量 60 秒環形黑盒子（`< 5 MB` GPU Ring Blackbox）**：
   - 文字事件軌（5 分鐘 JSON Ring Buffer）＋ 舞台畫面軌（60 秒 `MediaRecorder` 低碼率 10s 分段記憶體環形緩衝），平時 **0 磁碟寫入、佔用 `< 5 MB` RAM**，按下「🩺 抓問題」瞬間打包落地。
5. **AI-Native 原生可理解與可控制（Single State Tree + Command Bus + AI Port）**：
   - 嚴格遵守「介面與邏輯物理解耦（$UI = f(State)$）」與「深模組單檔 `< 400` 行」鐵律。
   - 整機真相收斂於唯一可序列化 JSON 狀態樹，人類點擊與 AI 控制共用同一條強型別 `CommandBus`，並內建本機 AI 控制埠（Port `8892`，支援自描述 Schema、狀態讀取、指令派發與 10ms 舞台真實快照）。

---

## 二、 深模組目錄拓撲 (Deep Module Topology)

* `src/core/` — **0-DOM 純邏輯核心層（100% 可於純 Node.js 無頭測試）**
  * `command-schema.mjs`：全系統強型別指令定義（含文件分段縮放、永久素材庫、Shotbox、大慈恩與廣論指令）、參數驗證與 AI 自描述說明書。
  * `stage-store.mjs` / `stage-store-handlers.mjs` / `study-command-handlers.mjs`：單一可序列化 JSON 狀態樹（PVW / PGM 雙軌、CUT 互換、流程隊列、DSK 三軌、文件幾何、永久素材庫、Shotbox、背景音、網頁獨立字級記憶）與統一 `CommandBus`。
  * `doc-deck-logic.mjs`：0-DOM PDF / Word 三模式閱讀幾何（整頁 / 73.5% 滿寬兩段 15% 重疊 / 100% 滿版）與 Zoom to Cursor 防露黑邊夾持運算。
  * `shotbox-logic.mjs` / `library-store.mjs`：0-DOM 6-Pad Shotbox 快捷盤（`Ctrl+1~6` / `Alt+1~6`）狀態機與跨場次隔離複製永久素材倉庫（`data/library/`）。
  * `amrtf-series-catalog.mjs` / `amrtf-lesson-logic.mjs` / `amrtf-lesson-registry.mjs`：大慈恩 12 大開示系列規則表、目錄 HTML 解析、最新講次紅黃綠三態防呆與 6 小時 TTL 快取持久化（`data/series-latest.json`）。
  * `web-cue-parser.mjs` / `lamrim-courses.mjs`：`lamrimlink.com/merged-player` / `lamrim.xyz` / `YouTube` 智慧解析與 7 大廣論／備覽課程頁數上限防呆。
  * `blackbox-ring.mjs`：0-DOM 5 分鐘事件環形佇列與 60 秒視訊分段淘汰狀態機 + 純 JS ZIP 封裝器。
* `src/native/` — **Windows 原生 C-ABI 橋接層（零 PowerShell / 零子進程）**
  * `win32.mjs`：`koffi` 綁定 `user32.dll` / `advapi32.dll`（Per-Monitor DPI V2 `-4`、視窗無搶焦點停泊 `SetWindowPos`、登錄檔 `ShowPresenterView` 安全壓制與退場復原）。
  * `com-dispatch.mjs`：`koffi` 綁定 `ole32.dll` / `oleaut32.dll` 原生 64-bit `IDispatch` / `VARIANT` / `COM_MISSING` (`VT_ERROR`) 自動化橋接器。
  * `ppt-driver.mjs`：原生 PowerPoint COM 雙槽位（Slot A / Slot B）熱待命、背景 `1280×720` 放映視窗鎖定、頁內動畫步進（`Next` / `Previous` / `GotoSlide`）與乾淨回收引擎。
  * `word-driver.mjs`：原生 `Word.Application` COM 靜默轉 PDF 引擎（鎖定工作階段印表機不改系統預設、SHA-256 磁碟快取、密碼檔攔截）。
* `src/ai/` — **AI 原生控制與觀測埠**
  * `ai-control-server.mjs` / `study-routes.mjs`：本機 HTTP JSON-RPC & MCP Tool 相容伺服器（Port `8892`：`/api/ai/*`、`/api/amrtf/*`、`/api/lamrim/*`、`/api/web/parse` + `/vendor/pdfjs/*` + `/core/*` + HTTP 206 本地影音串流）。
* `src/electron/` — **單一 Electron 雙視窗宿主**
  * `main.mjs` / `lamrim-query-service.mjs` / `preload.cjs`：主進程生命週期、雙視窗、WGC `sourceId` 綁定、Electron 內建隱藏查播視窗（**0 外部 Chrome**）與乾淨退場。
* `public/` — **純狀態投影 View 層（Warm Bauhaus 極簡廣播艙）**
  * `dsk-styles.css` / `shared-dsk.js` / `console-dsk-ui.js`：純 Web CSS + SVG 頂層 DSK 引擎（4 版式 `box` / `plaque` / `ring` / `hero`、8 一鍵版型、7 字型、4 主題、5 純 CSS 背景、4 格最愛持久化）。

---

## 三、 階段里程碑檢核表 (Milestones)

- [x] **Phase 0：第一性原則核心底座物理驗證台 (Core Engine & Live Reality PoC — 2026-12-14 已交付)**
  - [x] 零 PowerShell / 零 `.bat` 原生 `koffi` COM 驅動雙槽 PowerPoint 頁內動畫（`CLSCTX_LOCAL_SERVER` 直連 + `ssw.Activate()` 微脈衝重繪）。
  - [x] WGC 60fps 視訊流將背景 PowerPoint 吸納進單一舞台 `<video>` 圖層並同步投射至 PVW/PGM 監視器（FIFO 權杖排隊鎖）。
  - [x] 純 Web DSK 頂層疊加（現在時間／倒數計時／字卡）零閃爍疊加於 PPT 動畫與內嵌網頁之上（關閉 `CalculateNativeWinOcclusion` 保障單螢幕背景合成）。
  - [x] `< 1 MB` 實測記憶體級 60 秒視訊（`5s × 12 段`）＋ 5 分鐘事件環形黑盒子一鍵即時 Flush 打包 `.zip`。
  - [x] AI-Native 控制埠（Schema / State / Dispatch / Stage Screenshot）全雙工驗證。
  - [x] Live Reality E2E 全路徑來回閉環測試（`npm test` 10/10 全綠 Exit Code 0）＋ 真機記憶體水位成績單（實測獨佔 `376 ~ 451 MB`、5 進程）。
- [x] **Phase 1A：PDF / Word 雙軌向量播放 ＋ 永久素材庫 ＆ 6-Pad Shotbox（2026-12-14 已交付）**
  - [x] 移植 0-DOM [doc-deck-logic.mjs](file:///d:/AI-made/projects/onestage/src/core/doc-deck-logic.mjs)，實現 `PDF.js` GPU 向量渲染（LRU=4、三模式 `fit-page` / `fit-width` 上下半頁 15% 重疊 / `fit-full`）、PVW/PGM 滾輪 Zoom-to-Cursor (`100%~400%`)、左鍵拖曳構圖、換頁自動歸零與 `CUT` 無損構圖推送。
  - [x] 實作零 PowerShell `koffi` [word-driver.mjs](file:///d:/AI-made/projects/onestage/src/native/word-driver.mjs)（`COM_MISSING` 繞過離線印表機卡死 + SHA-256 PDF 快取 + 密碼檔攔截）。
  - [x] 實作跨場次隔離複製永久素材庫（`data/library/`）、三色文件標籤（🟧PPT / 🟥PDF / 🟦WORD）、冪等入列與 6 宮格救場盤（`Ctrl+1~6` / `Alt+1~6`、不塞流程、純音訊背景純放音不蓋畫面）。
  - [x] 真機閉環 `npm test` **16/16 全綠（Exit Code 0, 16.1s）**。
- [x] **Phase 1B：大慈恩 12 系列目錄驗證、廣論範圍查播與智慧網址解析（2026-12-14 已交付）**
  - [x] 完整移植大慈恩 12 大系列規則、A/B 面換算、官網目錄 HTML 解析與 6 小時 TTL 最新講次驗證（紅燈擋超界／黃燈警示離線）。
  - [x] 建立 Electron 內建單一隱藏視窗 [lamrim-query-service.mjs](file:///d:/AI-made/projects/onestage/src/electron/lamrim-query-service.mjs) 取代外部 Chrome，支援頁行／原文／音檔三模式範圍查播，並於單一舞台 `<iframe>` 直接合成顯示。
  - [x] 移植萬用網址解析器（`merged-player` / `lamrim.xyz` / `YouTube`）與每張網頁卡片獨立 `WEB_ZOOM` 字級記憶，擴充 `AMRTF_ADD` / `WEB_PARSE_ADD` AI 指令及 `/api/amrtf/*`、`/api/lamrim/*` 端點。
  - [x] 真機閉環 `npm test` **20/20 全綠（Exit Code 0, 19.7s）**。
- [x] **Phase 1C：DSK 8 版型、SVG 環形進度、全螢幕大倒數、7 字型與 4 格收藏庫（2026-12-14 已交付）**
  - [x] 新增 0-DOM [overlay-design.mjs](file:///d:/AI-made/projects/onestage/src/core/overlay-design.mjs)、[dsk-favorites-store.mjs](file:///d:/AI-made/projects/onestage/src/core/dsk-favorites-store.mjs)、[dsk-command-handlers.mjs](file:///d:/AI-made/projects/onestage/src/core/dsk-command-handlers.mjs)。
  - [x] 純 Web CSS (`cqw` 等比同源) + SVG 圓環引擎 [dsk-styles.css](file:///d:/AI-made/projects/onestage/public/dsk-styles.css) / [shared-dsk.js](file:///d:/AI-made/projects/onestage/public/shared-dsk.js)，支援 8 版型、4 版式、4 主題、7 字型 fallback、目標時刻跨午夜換算、歸零 3 秒自動撤下與 4 格收藏落地 (`data/dsk-favorites.json`)。
  - [x] 真機閉環 `npm test` **24/24 全綠（Exit Code 0, 24.6s）**。
- [x] **常用 6 格拖拉改造、三處不動原檔名改名與操作艙體驗優化（2026-12-17 已交付）**
  - [x] 原「6 宮格救場盤」改名為「常用」，移除「綁 Pad」下拉選單；流程卡片與素材卡片皆可直接滑鼠拖入覆蓋，保留右鍵與 `×` 移除，並隱藏格內 `Ctrl+1~6` 文字。
  - [x] 新增 `RUNDOWN_RENAME`、`LIBRARY_RENAME`、`SHOTBOX_RENAME` 三處 `✏️` 改名功能，僅改顯示名稱並持久化，100% 不動電腦硬碟原始檔名。
  - [x] 操作視窗明確 `resizable: true`（下限放寬至 `760×500`）、字級以原 `90%` 為新 `100%` 基準，並新增開檔中狀態列高亮與 PVW/PGM 監視器讀取遮罩。
- [x] **v1.0.0 Windows NSIS 安裝版正式發佈（2026-12-24 已交付）**
  - [x] 導入官方 LOGO 套件（`build/icon.ico` 六解析度 + `public/assets/` SVG/PNG）；打包版資料隔離至 `%APPDATA%\OneStage\`。
  - [x] NSIS 一鍵極速安裝版（`OneStage-Setup-1.0.0.exe`，124.07 MB，免 UAC、`perMachine: false`、桌面＋開始功能表捷徑、升級保留資料、反安裝白話警告後全清）。
  - [x] 方案 2 半自動更新（非 ON AIR 啟動延遲檢查 GitHub Releases，頂欄顯示新版膠囊，點擊開啟瀏覽器下載新版 `Setup.exe`）。
  - [x] 語音模型按需下載（`onestage-voice-model-paraformer-zh-small.zip`，70.76 MB，附 SHA-256 校驗與純 Node `extractZip`，免重啟即刻啟用）。
  - [x] 公開開源倉庫：`https://github.com/ytrt6545ytrt6545/onestage`（`v1.0.0` GitHub Release 雙資產上線）。

---

## 四、 專案專屬開發與測試規範 (Project-Specific Rules)

- **精準測試原則（豁免每次全跑 `npm test`）**：
  - 本專案日常小／中幅修改時，**不用每次執行全部 `npm test`**，僅需針對**本次改動所影響的對應測試檔**執行驗證（例如 `node --test --test-isolation=none test/core-and-guard.test.mjs ...`）。
  - **除非本次改動幅度大**（如跨核心架構重構、底層視窗／COM 引擎大改或發版前總檢），才執行完整 `npm test` 全套回歸。
- **新功能必備雙同步鐵律**：
  1. **AI 可感知、可控制同源**：凡新增任何功能，必須同步將狀態寫入單一狀態樹（`GET /api/ai/state`）、操作走 `CommandBus` 強型別指令並註冊進 `GET /api/ai/schema`，與人類按鈕 100% 同源。
  2. **同步更新功能表單**：完工時必須同步更新白話功能總表 [FEATURES.md](file:///d:/AI-made/projects/onestage/FEATURES.md)（主控台「🤖 AI/功能表」頁籤亦會隨 `COMMAND_SPECS` 自動長出）。

---

## 五、 舊專案無損移植接力鐵軌 (Active Cartridge Migration Track)

> 🚨 **跨 AI／跨會話接手必讀入口**：凡執行舊專案（`ppt-stage-deck` / `amrtf-desk`）功能移植或修整大慈恩／廣論／字卡／DSK 資產／虛擬螢幕／自動更新，**動手前強制先讀以下三份權威規格**：
> 1. **移植總憲章（Slice + Thin Adapter + 1:1 Cartridge 架構與四大類別真機驗收標準）**：[MIGRATION_PLAYBOOK.md](file:///d:/AI-made/projects/onestage/docs/migration/MIGRATION_PLAYBOOK.md)
> 2. **7 張斷點接力工單與舊版原碼行號索引（`T-01` 已完成中樞 `< 250` 行解壓，下一張待執行：`T-02`）**：[TICKETS.md](file:///d:/AI-made/projects/onestage/docs/migration/TICKETS.md)
> 3. **大慈恩（支援 `3.0` 字級）＋ 廣論 1:1 黃金行為核對表**：[study-amrtf-lamrim-parity.md](file:///d:/AI-made/projects/onestage/docs/migration/specs/study-amrtf-lamrim-parity.md)
