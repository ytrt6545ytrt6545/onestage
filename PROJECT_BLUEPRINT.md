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
  * `command-schema.mjs`：全系統強型別指令定義、參數驗證與 AI 自描述說明書（Self-Describing Schema）。
  * `stage-store.mjs`：單一不可變／可序列化 JSON 狀態樹（PVW / PGM 雙軌、CUT 互換、流程隊列、DSK 三軌疊加、記憶體遙測）與統一 `CommandBus`。
  * `blackbox-ring.mjs`：0-DOM 5 分鐘事件環形佇列與 60 秒視訊分段（Chunk）淘汰狀態機 + 純 JS ZIP 封裝器。
* `src/native/` — **Windows 原生 C-ABI 橋接層（零 PowerShell / 零子進程）**
  * `win32.mjs`：`koffi` 綁定 `user32.dll` / `advapi32.dll`（Per-Monitor DPI V2 `-4`、視窗無搶焦點停泊 `SetWindowPos`、登錄檔 `ShowPresenterView` 安全壓制與退場復原）。
  * `com-dispatch.mjs`：`koffi` 綁定 `ole32.dll` / `oleaut32.dll` 原生 64-bit `IDispatch` / `VARIANT` 自動化橋接器。
  * `ppt-driver.mjs`：原生 PowerPoint COM 雙槽位（Slot A / Slot B）熱待命、離屏／背景 `1920×1080` 放映視窗鎖定、頁內動畫步進（`Next` / `Previous` / `GotoSlide`）與乾淨回收引擎。
* `src/ai/` — **AI 原生控制與觀測埠**
  * `ai-control-server.mjs`：本機 HTTP JSON-RPC & MCP Tool 相容伺服器（Port `8892`：`/api/ai/schema`、`/api/ai/state`、`/api/ai/dispatch`、`/api/ai/screenshot`、`/api/ai/blackbox` + HTTP 206 本地影音串流）。
* `src/electron/` — **單一 Electron 雙視窗宿主**
  * `main.mjs`：主進程生命週期、雙視窗（Operator Console + Single Composited Stage）、WGC 視窗 `sourceId` 綁定、內嵌網頁視圖控制與乾淨退場。
  * `preload.mjs`：安全 `contextBridge` IPC 通道。
* `public/` — **純狀態投影 View 層（Warm Bauhaus 極簡廣播艙）**
  * `console.html` / `console.js` / `styles.css`：雙監視器（PVW 翡翠綠 ⇄ CUT ⇄ PGM 廣播紅）60fps 即時串流監看、流程與素材控制、DSK 疊加開關、即時記憶體儀表與一鍵黑盒子。
  * `stage.html` / `stage.js`：唯一合成舞台畫布（PPT WGC `<video>` 層 ＋ 本地影音圖文層 ＋ 內嵌網頁層 ＋ 頂層純 Web DSK 時間／倒數／字卡層 ＋ `MediaRecorder` 60 秒環形黑盒子取樣）。

---

## 三、 階段里程碑檢核表 (Milestones)

- [x] **Phase 0：第一性原則核心底座物理驗證台 (Core Engine & Live Reality PoC — 2026-12-14 已交付)**
  - [x] 零 PowerShell / 零 `.bat` 原生 `koffi` COM 驅動雙槽 PowerPoint 頁內動畫（`CLSCTX_LOCAL_SERVER` 直連 + `ssw.Activate()` 微脈衝重繪）。
  - [x] WGC 60fps 視訊流將背景 PowerPoint 吸納進單一舞台 `<video>` 圖層並同步投射至 PVW/PGM 監視器（FIFO 權杖排隊鎖）。
  - [x] 純 Web DSK 頂層疊加（現在時間／倒數計時／字卡）零閃爍疊加於 PPT 動畫與內嵌網頁之上（關閉 `CalculateNativeWinOcclusion` 保障單螢幕背景合成）。
  - [x] `< 1 MB` 實測記憶體級 60 秒視訊（`5s × 12 段`）＋ 5 分鐘事件環形黑盒子一鍵即時 Flush 打包 `.zip`。
  - [x] AI-Native 控制埠（Schema / State / Dispatch / Stage Screenshot）全雙工驗證。
  - [x] Live Reality E2E 全路徑來回閉環測試（`npm test` 10/10 全綠 Exit Code 0）＋ 真機記憶體水位成績單（實測獨佔 `376 ~ 451 MB`、5 進程）。
- [ ] **Phase 1（後續擴充）：移植永久素材池、6 宮格快捷盤（`Ctrl+1~6`）與 PDF/Word 向量無損放大**
- [ ] **Phase 2（後續擴充）：移植大慈恩講次清單驗證、廣論範圍查播器與 DSK 版型字型收藏庫**
