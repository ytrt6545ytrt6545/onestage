# OneStage (壹舞台) — 開發與踩坑日誌 (DEVLOG)

## [v1.3.0] - 2026-12-27 (DSK 2.0 實景草稿預覽 × 剪映式自訂外觀彈窗 × 無框出廠預設 × AI 副駕草稿安全閥)

### 一、 核心功能升級
- **DSK 2.0 極簡控場工作台與 16:9 PGM 實景草稿預覽**：主軌聚焦最常用之「倒數 / 時間」，「字幕 / 角標」收進更多；移除重複 ATEM 通道面板與艱澀術語。右側提供可調分隔線寬度（自動記憶）之 16:9 PGM 實景墊底草稿預覽框，所有編輯與拖曳／縮放／貼角皆**先動預覽不動大螢幕**，未上屏按「顯示到大螢幕」、播出中按「更新上屏」（未改時間時線上倒數 `endAtMs` 無縫續跑不重置）；頂部常駐迷你條同步精簡並修正舊指令欄位對應。
- **iPhone / 剪映式「自訂外觀」彈窗（`public/console-dsk-customize.js`）**：頂部 16:9 即時預覽 ＋「樣式｜字型｜背景」3 分頁；內建與匯入之字型／背景統一視覺縮圖格＋尾端 `＋` 新增＋角標 `×` 刪除，全面移除「更換 ×」與獨立資產文字盒。
- **形狀 `無`（`bare`）、文字色盤、5 檔陰影（含手動）與套裝改名**：
  - 新增 `bare` 無框純字版式；修復 `小膠囊 + 純字` 誤顯黃框與全螢幕（`hero`）預覽未滿版問題。
  - 字型分頁新增原生色盤＋6 顆快選色點與「跟隨主題」，小標題自動柔和同色系。
  - 樣式分頁新增 5 檔陰影（無／柔和／清晰／描邊／手動：色盤＋擴散 0–100%＋距離 0–100%），並修復 CSS 特異性與暗底不可見問題。
  - 常用套裝支援存入時自訂名稱，以及主面板套裝卡 hover `✎` 或右鍵隨時改名。
- **全新安裝出廠預設（`src/core/overlay-design.mjs`、`src/core/stage-initial-state.mjs`）**：倒數預設「清新無框」（`fresh-bare`：`bare / sans / dark-glass / custom #000000 blur:30 offset:13`）、時間預設「簡約無框」（`minimal-bare`：`bare / round / dark-glass / custom #000000 blur:32 offset:18`），並同步設為第 1 格套裝。
- **AI 副駕草稿安全閥（`state.dskDraft` + `src/core/dsk-draft-handlers.mjs`、`public/console-dsk-draft-sync.js`）**：新增 `DSK_DRAFT_SET`、`DSK_DRAFT_COMMIT`、`DSK_DRAFT_REVERT` 同源 CommandBus 指令；AI 可只改草稿並自動切換主控台預覽頁籤，經人類目視確認後才推送上屏。同步補齊 `schema-dsk-specs.mjs` 說明文字與 `FEATURES.md` 雙向登記。

### 二、 驗證物證
- 單元測試與護欄（54/54 PASS）與真機 Electron E2E（`e2e-dsk-v2-live`、`e2e-dsk-assets-live`、`e2e-phase1c` 全綠，含 `e2e-dsk-v2-ai-draft.png` 像素親驗）。
- 嚴守全檔 `< 400` 行、5 中樞 `< 250` 行、0-DOM `src/core/`、0 外部腳本與 `CORE_WHITELIST` 完整登記。

---

## [UI/UX 升級] - 2026-12-27 (深岩藍灰 `#0F172A` 暗房系統 × 單色 SVG 圖示庫 × Toast 防遮擋 × 無障礙焦點環)

- **浮動通知防遮擋與零脈衝疲勞（`c39b8c8`）**：`#console-toast` 由 `top: 52px` 中央改移至右下角安全區（不再遮擋 PGM/PVW/DSK 標題列），縮短自動淡出時間（info/success `2.2s`、error `4.5s`），並移除 `osPulseBorder`／`os-pulse` 無限閃爍呼吸動畫。
- **深岩藍灰 `#0F172A` 暗房主題與無障礙（`acea549`、`7b9eb01`）**：
  - 採 `ui-ux-pro-max` 深岩藍灰 Operations Dashboard 色階（保留柔和淺色 `#f4f4f0`），重寫 `.btn-dark` / `.brand-mark` / 頂欄 / PGM `05:00 ×` / `DSK` / `手抄/廣論` / `PPT 助手` / `AI/功能表` / `⠿`/`↗`/`移位` 把手等硬編碼淺色補丁，根治深色模式下白底白字隱形與反白轟炸問題，並修正失效的 `body[data-theme='dark']`。
  - 抽離 `public/voice-ui.css` 使 `console.css` 由 392 行降至 314 行（嚴守 `< 400` 行硬鎖）；強化 `CUT` 立體導角鍵帽、補齊 `:focus-visible`、`prefers-reduced-motion`、主題細捲軸、`tabular-nums` 與 `130%` 字級細節（常用格圖示間距、最愛膠囊寬度、`.dsk-atem-sub` 與 `.video-end-bar` 換行防裁切）。
- **零 CDN 本地單色 SVG 圖示庫（`8d5ff28`、`ae4081e`、`4ddc03b`）**：新增 `public/console-icons.js`，全面替換主控台、啟動 4 卡、素材庫、常用 6 格（簡化為 `+ 1~6`）、`手抄/廣論` 與 `DSK` 工作台殘餘繪圖型 Emoji，補齊純圖示 `aria-label`；並修正 `hydrateStaticIcons` 漏抓純 `data-icon-after` 元素（如 `+5s`、`下一動`）之問題。
- **安全回滾點**：保留 Git 標籤 `backup-before-ui-polish` 指向合併前 `7c9a166`。

---

## [v1.2.0] - 2026-12-26 (打包版方案 A 更新 ＋ 5 項實測體驗與 Bug 一次修復)

### 一、 5 項實測問題修復
1. **PGM 播完回主視覺同步顯示（`public/console.js`、`public/console-video-bar.js`）**：修正 `renderMonitor()` 在 `pgm.type === 'idle'` 且已設定 `keyVisualSource` 時誤顯「PGM 舞台待命」的問題，改為同步預覽主視覺圖片；切換「播完：主視覺」若尚未選圖會跳出醒目警告。
2. **雲端素材下載視覺回饋強化（`public/console-library-tools.js`）**：下載／重下期間整張卡片套用 `.is-downloading` 亮黃脈衝、鎖定所有按鈕防連點並顯示卡片內下載狀態條與失敗提示。
3. **高可視系統狀態浮動通知條（`public/console-status-toast.js`、`public/workspace-ui.css`、`public/console.js`、`public/console-updater-ui.js`）**：新增 `#console-toast` 頂部浮動高對比通知（載入亮黃脈衝常駐、錯誤紅底白字且演出模式強制可見、成功翠綠自動淡出），並與 `#status-banner` 及更新器共用 `window.__onestageNotify`。
4. **刪除雲端素材即刻復位＋手動同步（`src/core/library-command-handlers.mjs`、`public/console-library-tools.js`）**：`LIBRARY_REMOVE` 刪除時同步將 `state.cloudLibrary` 對應項復位為 `downloaded: false`、`localLibraryId: null`，免重開即刻重現為未下載卡片；工具列新增 `☁️ 同步` 按鈕（`#btn-lib-cloud-sync`）。
5. **反安裝乾淨清除更新暫存（`build/installer.nsh`）**：`customUnInstall` 非升級分支追加 `RMDir /r "$TEMP\onestage-update"`。

### 二、 方案 A 更新器核心改動
- **`src/core/updater-logic.mjs`**：新增 `sanitizeInstallerFilename()`（0-DOM），`emptyUpdaterState()` 增列 `downloadPercent`、`downloadedBytes`、`totalBytes`、`installerPath`、`launchingInstaller`。
- **`src/core/stage-store.mjs`**：新增 `updateUpdaterState(partial)`，以 `UPDATER_STATE_SYNC` 推播即時下載進度。
- **`src/cartridges/updater/installer-downloader.mjs` & `updater.mjs`**：打包版（`isPackaged`）有 `installerUrl` 時委派 `downloadAndLaunchInstaller()` 串流下載至 `%TEMP%\onestage-update\`（`.part` 暫存原子落地），驗證非空、`content-length` 完整與 Windows PE `MZ` 標頭，二次檢查 `canInstallNowFn()`（防下載期間進入演出），隨後以 `detached` `spawn` 啟動安裝檔並觸發 `onBeforeQuitForUpdate`（無 `.exe` 資產則保留降級 `openExternalFn(releaseUrl)`），兩檔皆維持 `<= 320` 行。
- **`src/core/updater-handlers.mjs` & `src/core/schema-updater-specs.mjs`**：同步 `launchingInstaller`／`installerPath` 狀態與 AI 指令合約說明。
- **`src/electron/runtime-paths.mjs` & `src/electron/main.mjs`**：以 `wireUpdaterOptions()` 注入 `onProgress`、`canInstallNowFn` 與 `onBeforeQuitForUpdate`（延遲 350ms 執行 `gracefulShutdown()`），維持 `main.mjs < 250` 行中樞硬鎖。
- **`public/console-updater-ui.js`**：於 `#btn-updater`、`#btn-updater-pill` 與 `#status-banner` 即時顯示下載百分比／MB 進度、安裝啟動狀態與失敗訊息。
- **`test/updater.test.mjs`**：新增 6 項方案 A 測試（檔名淨化、PE 串流進度與自動啟動／關閉、非 MZ／HTTP 500／截斷清理 `.part`、演出中攔截、無 `.exe` 降級、`updateUpdaterState` 狀態投影），維持零外部腳本與 `< 400` 行護欄。

---

## [v1.0.0] - 2026-12-24 (Windows NSIS 一鍵極速安裝版、官方 LOGO、方案 2 更新與語音模型按需下載正式發佈)

### 一、 核心成果與發佈資產
- **NSIS 安裝檔**：`OneStage-Setup-1.0.0.exe`（`124.07 MB` / `130,101,552 bytes`，SHA-256: `bf939c2a39ca1f5da76c36fdbb864eab575bf2a9c24b13ee598c782c308df307`），一鍵極速安裝、免管理員權限（`perMachine: false`）、桌面＋開始功能表捷徑、無簽章（內部場域放行）。
- **離線語音模型按需下載包**：`onestage-voice-model-paraformer-zh-small.zip`（`70.76 MB` / `74,197,165 bytes`，SHA-256: `f305bb6b7ed54654f8406453290794a2e036ab2d49bc4da34c6c7a927ba7e6a0`），不進安裝檔，由 `src/ai/voice-model-downloader.mjs` 按需下載、SHA-256 校驗與純 Node `extractZip` 解壓至 `%APPDATA%\OneStage\models\`，免重啟即時啟用。
- **路徑隔離與升級／反安裝分離**：`src/electron/runtime-paths.mjs` 統一在 `app.isPackaged === true` 時將 `data/`、`models/`、`logs/` 隔離至 `%APPDATA%\OneStage\`；`build/installer.nsh`（UTF-8 BOM）透過 `${isUpdated}` 與 `IfSilent` 確保覆蓋升級 100% 保留資料，控制台反安裝時跳繁體中文警告框，確認後全清。
- **方案 2 更新器**：非 ON AIR 啟動後延遲 4 秒靜默查 GitHub Releases API（`ytrt6545ytrt6545/onestage`），有新版於頂欄亮起 `⬆ 新版 vX.Y.Z` 膠囊，點擊開啟系統瀏覽器下載新版 `Setup.exe`。
- **官方 LOGO 與雙向登記**：導入 6 解析度 `build/icon.ico` 與 `public/assets/` SVG/PNG，並將 `GET /api/voice/model/status`、`POST /api/voice/model/download` 同步登記進 `command-schema.mjs` 與 `FEATURES.md`。

### 二、 打包真機踩坑與破案
1. **`koffi@3.5.0` 原生二進制不在 `node_modules/koffi/` 而在 `node_modules/@koromix/koffi-win32-x64/`**：`asarUnpack` 必須同步列入 `node_modules/@koromix/**`。
2. **`package.json` `build.files` 誤排除 `!node_modules/koffi/src/**`**：`koffi/index.js` 的 ESM 入口直接 `export * from "./src/koffi/index.js"`，打包後啟動觸發 `ERR_MODULE_NOT_FOUND`。移除排除規則（`koffi` 僅 1.76 MB）後立即秒開（冷啟動正常、暖啟動 `838ms`、5 進程獨佔 RAM `206 MB`）。

### 三、 驗證物證
- 護欄與單元測試：`45/45 PASS`（Exit Code 0，含 `test/e2e-updater-live.test.mjs`、`test/installer-and-voice-model.test.mjs`）。
- 打包成品 `dist/win-unpacked/OneStage.exe` 真機驗證：0 彈窗、`/api/health` ok、`version: 1.0.0`、`voice/model/status` `available: false`、5 個靜態／PDF.js 端點全 200、`test/artifacts/packaged-v1.0.0-console.png` 截圖親驗 LOGO 清晰且零水平溢位（`docSW === docCW === 1053`）。

---

## [v0.6.0] - 2026-12-24 (UI/UX 情境式工作台全面升級：啟動 4 卡 × 8 顆積木 × 備課/演出雙模 × 深淺雙主題 × 常駐 DSK 迷你條 · Ticket 01～04)

### 一、 核心成果與 AI 同源控制
- **規格書與工單**：[docs/specs/ui-ux-workspace-profiles.md](docs/specs/ui-ux-workspace-profiles.md)、[docs/tickets/ui-ux-workspace-profiles-tickets.md](docs/tickets/ui-ux-workspace-profiles-tickets.md)。
- **4 大出廠情境工作台 ＋ 啟動選擇卡 ＋ 8 顆白話積木全面可自訂**：
  - ① **簡報放映**（單軌直出、柔和淺色）、② **研討共學**（單軌直出、柔和淺色、廣海明月／字卡）、③ **線上會議**（單軌直出、柔和淺色、Zoom 與降音）、④ **視聽導播**（雙軌 `PVW ⇄ CUT ⇄ PGM`、深色暗房、DSK 迷你條／常用 6 格／廣海明月／字卡）。
  - 持久化至 `data/workspace-profiles.json`，演出中切換情境或增減積木**零中斷** `pgm` / `dsk` / `rundown`。
- **6 條新 CommandBus 指令 100% 公開於 `/api/ai/schema` 與 `FEATURES.md`**：
  - `UI_PROFILE_SELECT`、`UI_PROFILE_UPDATE`、`UI_PROFILE_RESET`、`UI_WORK_MODE_SET`、`UI_THEME_SET`、`RUNDOWN_NEXT`。
- **模組拆分（全檔 `< 400` 行、`5 中樞 < 250` 行、0-DOM 解耦、`CORE_WHITELIST` 同步）**：
  - 核心：`src/core/workspace-profile-logic.mjs`、`src/core/schema-workspace-specs.mjs`、`src/core/workspace-command-handlers.mjs`。
  - 前端：`public/theme-tokens.css`、`public/workspace-ui.css`、`public/console-funnel-ui.js`（自 `console.js` 抽離瘦身）、`public/console-workspace-dialogs.js`、`public/console-workspace-ui.js`、`public/console-dsk-minibar.js`、`public/console-context-bar.js`。
- **介面體驗升級**：
  - 頂部 `[✏️ 備課 | 🎬 演出]` 秒切開關（快捷鍵 `Ctrl+Shift+M`）；演出模式隱藏編輯／刪除／清空與拖曳手把，流程緊湊單行並高亮 `NEXT`。
  - 單軌直出模式隱藏 PVW 與 CUT（亦隱藏素材庫 `預監` 鈕），提供超大 **`▶ 下一個 (Next)`** 順播鍵。
  - 深／淺雙主題（同步覆蓋 `↗` 獨立彈出視窗）、頂部螢幕狀態精簡與紅色 `⬛ 黑屏救場` 區隔、放大雙軌 `CUT (Space)` 熱區。
  - `#dsk-minibar` 常駐 DSK 4 軌迷你控台（置於磁吸格線 `.workspace-grid` 之外），輸出中隱藏積木時頂部自動亮出紅色 `⏱️ DSK 輸出中` 警戒徽章。
  - 素材庫補上縮圖預覽、常用 6 格切 `直上 PGM` 整區紅框警戒與提示條、移除外露 `StateRev #1` 除錯文字。

### 二、 踩坑紀錄與修復
1. **`#dsk-minibar` 遭 `console-layout-dock.js` 清空**：原本放在 `.director-bay` 內，重組 `workspace.innerHTML = ''` 時被移除；移至 `<main class="workspace-grid">` 之上外層後位置穩定且零衝突。
2. **主題切換背景色 CSS transition 延遲**：`body` 的 `140ms` transition 導致瞬切後量測仍為舊色，移除 transition 後深淺切換瞬間俐落。
3. **E2E 與使用者桌面實例共用預設 Chromium Profile Lock**：新增 `test/e2e-workspace-profiles.test.mjs` 採獨立 `--user-data-dir` 隔離，不干擾桌面執行中 OneStage (PID 20012)。
4. **演出模式底部分頁靠右跑偏**：`.dock-tabs-bar` 改為 `justify-content: flex-start` 並讓 `.status-banner` 使用 `margin-left: auto`。

### 三、 驗證物證
- 新增測試：`test/workspace-profile.test.mjs`（5/5 PASS）、`test/e2e-workspace-profiles.test.mjs`（4/4 PASS，含 4 張實體 PNG 截圖 `e2e-ws-01~04*.png` 親驗）。
- 靜態護欄與全部 15 支單元測試：`150/150 PASS`（Exit Code 0）。
- 完整 `npm test` 回歸：`185/187 PASS`（Exit Code 1；僅 2 項既有非本次改動失敗：`e2e-amrtf-live.test.mjs` 外部站 `Render frame was disposed` 競態與 `e2e-phase1c.test.mjs` 舊版 DSK 8 版型按鈕選擇器）。

---

## [v0.5.0] - 2026-12-21 (Zoom 會議模式：雙 100% 滿版主從翻轉、虛擬螢幕淨空結界與會議音訊安全艙 · Ticket 01～06)

### 一、 核心成果與 AI 同源控制
- **拒絕 30% 窄條閹割版**：單螢幕筆電採「**雙 100% 滿版主從翻轉（Time-Division）**」，完整保留 OneStage 素材準備與播控戰力。
- **8 條新 CommandBus 指令 100% 公開於 `/api/ai/schema` 與 `FEATURES.md`（人類與 AI 同源可控）**：
  - `ZOOM_MODE_SET`、`ZOOM_PROBE`、`ZOOM_EVICT_VIRTUAL`、`ZOOM_SHARE_TRIGGER`、`ZOOM_SHARE_STOP`、`ZOOM_SWITCH_FOCUS`、`STAGE_AUDIO_DUCK`、`STAGE_AUDIO_MUTE`。
- **模組分層（全數 `< 400` 行、`main.mjs < 250` 行、0 PowerShell / 0 `.bat`、`src/core/` 0-DOM）**：
  - 0-DOM 核心：`zoom-meeting-logic.mjs`、`zoom-quarantine-logic.mjs`、`stage-audio-logic.mjs`、`schema-zoom-specs.mjs`、`zoom-command-handlers.mjs`
  - 原生與卡匣：`win32-zoom.mjs`、`zoom-meeting-controller.mjs`、`zoom-focus-actions.mjs`、`zoom-pill-window.mjs`
  - 前端：`console-zoom-ui.js`、`zoom-pill.html/js`、`stage-audio-mixer.js`（150ms 平滑淡入淡出防爆音）。
- **全域快捷鍵**：`Ctrl+Alt+Space` / `Ctrl+Alt+P`（Zoom ⇄ OneStage 秒切）、`Ctrl+Alt+S`（優雅停分享不拔螢幕）、`Ctrl+Alt+D`（插話降音 15%），並保留 `Ctrl+Alt+F12` 急停收回。

### 二、 現場真機黑塊破案與驅離物證（2026-12-21）
1. **虛擬螢幕黑塊現行犯**：實機探針於 `\\.\DISPLAY4` 捕獲 `ZPSettingWndClass`「設定」`816×705`、`ZPFloatToolbarClass`「畫面分享會議控制項」（分享中 100% 鐵證）、`zMeetingNotificationWndClass` 與附著陰影層 `ZoomShadowFrameClass`。
   - **根因**：Zoom 在自家分享擷取層直接遮黑同進程視窗（`displayAffinity = 0x0`）。
   - **實測結果**：執行淨空結界後，「設定」飛回 `DISPLAY1 (1088,40)`、通知窗飛回 `(1588,68)`、陰影層自動跟隨回 `(1568,48)`，**虛擬螢幕殘留 0 個 Zoom 視窗**。
2. **雙層無擾 `Alt+S` 提醒**：10 秒防呆清單提醒設定 `Alt+S` 全域，且 `ZOOM_SHARE_STOP` 送鍵 `900ms` 後自動補探，未生效才亮 💡 提示，停分享成功自動清空。

### 三、 驗證物證
- 單元、靜態護欄、`FEATURES.md` 雙向登記與真機 E2E（`test/zoom-meeting.test.mjs`、`test/e2e-zoom-live.test.mjs`、`test/core-and-guard.test.mjs`、`test/feature-registry.test.mjs`、`test/topbar-popover.test.mjs`）全數 PASS（Exit Code 0）。
- 真機主控台截圖存證：`test/artifacts/e2e-zoom-console-live.png`。

---

## [v0.4.0] - 2026-12-14 (Phase 1C：DSK 8 版型 / SVG 環形 / 全螢幕大倒數 / 4 格收藏 · `npm test` 24/24 全綠 Exit Code 0)

### 一、 核心成果與真機量化成績單
- **純 Web + SVG 徹底取代雙套 WPF 重工**：
  - 透過 CSS `container-type: inline-size` + `cqw` 單位，使單一舞台與主控台 PGM 預覽 100% 等比同源渲染 **4 版式 (`box` / `plaque` / `ring` / `hero`)、8 款一鍵版型、4 種主題、5 種純 CSS 美術背景與 7 種字型 fallback**。
  - 完整支援 **4 格最愛收藏 (`data/dsk-favorites.json`)**、目標時刻跨午夜倒數、歸零 3 秒自動撤下 (`autoHideOnExpire`) 與隨 CUT 自動撤下 (`clearOnCut`)，並全面開放 `DSK_APPLY_TEMPLATE` 與 `DSK_SAVE_FAVORITE` AI 指令。
- **全系統總覽**：階段 0～1C 共 10 大測試套件 **24/24 PASS（24.60s）**，雙槽 PPT WGC + PDF/Word + Web + 環形 DSK 全載下 Electron Private RAM 實測 **`473 MB`**（階段 1C 僅 **`280~283 MB`**，5 進程）。

### 二、 Phase 1C 關鍵踩坑與破案紀錄
1. **`SVGElement` 不支援 `.hidden` DOM Property 導致 SVG 圓環無法顯示**：
   - **根因**：`<svg>` 屬 `SVGElement` 而非 `HTMLElement`，對 `<svg hidden>` 執行 `svg.hidden = false` 只會建立無效 JS 屬性而不會移除 HTML `hidden` 屬性，觸發 `[hidden] { display: none !important }` 持續隱藏。
   - **解法**：於 [shared-dsk.js](file:///d:/AI-made/projects/onestage/public/shared-dsk.js) 與 [dsk-styles.css](file:///d:/AI-made/projects/onestage/public/dsk-styles.css) 改以 `.classList.toggle('is-hidden', ...)` 控制 SVG 顯隱，實測圓環弧度 100% 精準繪製。

---

## [v0.3.0] - 2026-12-14 (Phase 1B：大慈恩 12 系列講次目錄 ＋ 零外部 Chrome 廣論查播 · `npm test` 20/20 全綠 Exit Code 0)

### 一、 核心成果與真機量化成績單
- **消滅 4 顆外部 Chrome，全程 6 進程極致省記憶體**：
  - 大慈恩 12 大開示系列、目錄瀏覽與最新講次紅／黃／綠三態防呆完整移植，並新增 `AMRTF_ADD`、`WEB_PARSE_ADD` AI 指令及 `/api/amrtf/*`、`/api/lamrim/*` API。
  - 廣論範圍查播器改由 Electron 單一內建隱藏 `BrowserWindow` 驅動，**0 外部 `chrome.exe` 子進程**，舞台直跑單畫布 `<iframe>` 並保留各卡片獨立 `WEB_ZOOM` 字級記憶。
  - Console 底部新增「📖 手抄稿 / 廣論」頁籤（四列清爽雙欄，零水平/垂直溢位），真機 20 項全套單元＋三階段 E2E 閉環僅 **`19.75s`**、Electron 獨佔記憶體實測 **`487 MB`**（階段 1B 空載 **`292 MB`**）。

### 二、 Phase 1B 關鍵修正與 UI 打磨
1. **HTTP 子路由回應簽名一致性**：修復 [study-routes.mjs](file:///d:/AI-made/projects/onestage/src/ai/study-routes.mjs) 漏傳 `res` 至 `sendJson(res, code, data)` 導致 `/api/amrtf/*` 與 `/api/lamrim/*` 回傳 500 的問題。
2. **截圖視覺驗收即時修正排版裁切**：親眼檢視 `e2e-console-phase1b-study.png` 發現頁行模式 4 欄輸入＋按鈕擠在單列造成右側按鈕被遮擋、左側紅字提示過短；立即重整為四列對齊排版並重跑確認視覺無裁切。

---

## [v0.2.0] - 2026-12-14 (Phase 1A：PDF / Word 向量播放 ＋ 永久素材庫 ＆ 6-Pad Shotbox · `npm test` 16/16 全綠 Exit Code 0)

### 一、 核心成果與真機量化成績單
- **Phase 1A 功能完整移植（100% 零 PowerShell / 每檔 `< 400` 行 / 0-DOM 核心）**：
  - **PDF / Word 雙軌向量放大**：透過 `PDF.js` GPU `<canvas>`（`LRU = 4`）統一渲染 `.pdf` 與 `.docx/.doc`，完整支援智慧預設模式（直式 A4 自動 `73.5% fit-width` 切上下兩段含 15% 重疊）、`fit-full` 全滿版、雙監視器滾輪 Zoom to Cursor (`100% ~ 400%`) ＋ 左鍵拖曳構圖 ＋ 換頁自動歸 100% ＋ `CUT` 無損推台。
  - **永久素材庫 & 6-Pad Shotbox**：跨場次獨立隔離複製（`data/library/`）、三色文件徽章（🟧PPT / 🟥PDF / 🟦WORD）、分類篩選與搜尋、冪等入列；6 宮格（上列 `Ctrl+4~6` / 底列 `Ctrl+1~3`）不塞流程、支援 `[送 PVW | 直上 PGM]` 與「純音訊點擊純播背景音樂不蓋舞台、再按即停」鐵律。
- **真機實測水位**：雙槽 PPT + PDF/Word 向量畫布 + 內嵌網頁 + DSK + 黑盒子全套執行下，Electron 獨佔記憶體 (Private) **`475 MB`**（5 進程），全套 16 項單元＋雙真機 E2E 耗時僅 **`16.08s`**。

### 二、 Phase 1A 關鍵踩坑與破案紀錄
1. **Windows 預設印表機為離線網路印表機 (`Apeos 2560`) 導致 `koffi` `Word.Application` 轉 PDF 卡死逾時**：
   - **根因**：直接傳入空字串 `''` 呼叫 `WordBasic.FilePrintSetup` 時參數型別不符會被忽略，導致 Word 在 `ExportAsFixedFormat` 時嘗試聯繫離線預設印表機（報錯 `0x800706be` 或無限等待）。
   - **解法**：於 [com-dispatch.mjs](file:///d:/AI-made/projects/onestage/src/native/com-dispatch.mjs) 實作 `COM_MISSING`（`VT_ERROR = 10`, `DISP_E_PARAMNOTFOUND = 0x80020004`），在 [word-driver.mjs](file:///d:/AI-made/projects/onestage/src/native/word-driver.mjs) 呼叫 `WordBasic.FilePrintSetup('Microsoft Print to PDF', COM_MISSING, COM_MISSING, 1)`，實測轉檔從逾時降為 **`1.78 秒`** 且不改動系統預設印表機。
2. **文件切換非同步渲染期，舊畫面標記未清空導致 E2E 截圖抓錯幀**：
   - **根因**：從 PDF 換成 Word PDF 時，`<canvas>` 仍殘留前一份 PDF 的 `dataset.rendered = '1'` 與非白像素，使得快照檢查在 `PDF.js` 完成新檔渲染前就提前放行。
   - **解法**：於 [doc-renderer.js](file:///d:/AI-made/projects/onestage/public/doc-renderer.js) 偵測 `pdfUrl` 變更時立即清除 `dataset.rendered` 與 `dataset.pdfUrl`，完成真實 `drawImage` 後才重新標記。

---

## [v0.1.0] - 2026-12-14 (Phase 0：第一性原則核心底座交付 · `npm test` 10/10 全綠 Exit Code 0)

### 一、 核心成果與真機量化成績單
- **常駐進程與記憶體暴降 80%+**：
  - 舊架構：40+ 進程（Node + 5~6 顆外部 Chrome + 5 顆 PowerShell + PPT），耗用 `2.5 GB ~ 4.5 GB+` RAM。
  - **OneStage 實測**：雙槽原生 PowerPoint WGC 60fps 視訊流 ＋ 內嵌網頁層 ＋ 三軌 DSK 疊加 ＋ 60 秒環形黑盒子**全開狀態下**，Electron 實際獨佔記憶體（Private）僅 **`376 ~ 451 MB`**（含系統共用 DLL WorkingSet 僅 `698 ~ 783 MB`，共 **5 個子進程**）。
- **程式碼與維護複雜度縮減 93%**：
  - 全專案共 14 個核心程式檔（總計約 `2,800` 行，對比舊版 61 檔 `45,412` 行），每單一檔案嚴格 `< 400` 行，並由 `test/core-and-guard.test.mjs` 物理硬鎖把關。
- **防毒零木馬特徵**：
  - **0 `.ps1` PowerShell、0 `.bat`、0 `.vbs`、0 全域視窗 Hook、0 自編譯無名小 `.exe`**。
- **超輕量 60 秒環形黑盒子**：
  - 採 `MediaRecorder` (`2 fps`, `180 kbps`, `5s × 12 段 = 60 秒`) 記憶體環形佇列，單段實測僅 **`33 ~ 83 KB`**（60 秒滿載 `< 1 MB` RAM，平時 0 磁碟寫入），點擊「🩺 抓問題」瞬間即時 Flush 最後一秒並打包為標準 `.zip`。

### 二、 關鍵踩坑與第一性原則破案紀錄 (Postmortems)
1. **Office `.NET PIA InprocServer32` 劫持導致 `CoCreateInstance("PowerPoint.Application")` 報 `0x80004002 (E_NOINTERFACE)`**：
   - **根因**：Office 於 `HKCR\CLSID\{91493441-...}` 同時註冊了 `LocalServer32` (`POWERPNT.EXE`) 與 `InprocServer32` (`mscoree.dll` .NET Primary Interop Assembly)。若傳入 `CLSCTX_ALL (0x17)`，COM 優先載入 `mscoree.dll` 導致原生 `QueryInterface(IID_IDispatch)` 失敗。
   - **解法**：於 [com-dispatch.mjs](file:///d:/AI-made/projects/onestage/src/native/com-dispatch.mjs) 優先以 `CLSCTX_LOCAL_SERVER (0x4)` 直連 `POWERPNT.EXE`，僅於純 In-Proc 元件時降級 `CLSCTX_INPROC_SERVER (0x1)`。
2. **背景 PowerPoint 推進頁內動畫 (`View.Next()`) 畫面不重繪**：
   - **根因**：64-bit Office 之 `SlideShowWindow.HWND` 為隱藏舊屬性（回 `0x80020003`），須以 `FindWindowExW(0, cur, "screenClass", null)` 差集精準鎖定 HWND；且當主控台位於前景時，單純呼叫 `View.Next()` 雖使 `ClickIndex` 遞增至 `1`，但 PowerPoint 內部動畫繪圖迴圈不重繪。
   - **解法**：於 [ppt-driver.mjs](file:///d:/AI-made/projects/onestage/src/native/ppt-driver.mjs) 步進前呼叫 COM 自身之 `ssw.Activate()` 喚醒動畫繪製，隨即於同一個 Tick 將 `SlideShowWindow` 壓回 `HWND_BOTTOM` (`SWP_NOACTIVATE`) 並歸還原前景視窗焦點，實測 `PrintWindow` 與舞台 WGC 快照像素差分 $\Delta \neq 0$。
3. **多渲染器共用單一 Chromium WGC `chromeMediaSourceId` 權杖失效與併發競爭**：
   - **根因**：`desktopCapturer.getSources()` 簽發之權杖不可跨 `stageWin` 與 `consoleWin` 重複消費，且多視窗同時請求時易發生競爭。
   - **解法**：於 [main.mjs](file:///d:/AI-made/projects/onestage/src/electron/main.mjs) 建立 `capturerQueue` FIFO 排隊鎖，由各視窗透過 `acquireWindowStreamId(hwnd)` 獨立申請新鮮權杖並具自癒重試。
4. **單螢幕下舞台視窗位於主控台後方時，內嵌網頁遭 `CalculateNativeWinOcclusion` 遮擋休眠**：
   - **根因**：Chromium 在 Windows 預設開啟原生視窗遮擋偵測，當單螢幕筆電之主控台遮住後方舞台視窗時，跨源子框架會暫停繪製（影響 Zoom 單窗分享與快照）。
   - **解法**：啟動參數加入 `--disable-features=CalculateNativeWinOcclusion`，並由本機同源 HTTP 供應舞台與主進程 `onHeadersReceived` 解除 `X-Frame-Options`，僅用 **5 個進程**即達成內嵌網頁＋頂層 DSK 100% 滿幀合成。
5. **IDE 內建終端機繼承 `ELECTRON_RUN_AS_NODE=1` 導致子 Electron 退化為無頭 Node**：
   - **解法**：建立純 Node 啟動器 [launcher.mjs](file:///d:/AI-made/projects/onestage/src/launcher.mjs) 自動剔除 `ELECTRON_RUN_AS_NODE` 環境變數。
