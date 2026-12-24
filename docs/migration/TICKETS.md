# OneStage（壹舞台）舊專案無損移植斷點接力工單總表 (Migration Tickets)

> **跨 AI 接力執行指令（直接複製貼給任何 AI 即可無縫接棒）：**  
> `請先完整閱讀 d:\AI-made\projects\onestage\docs\migration\MIGRATION_PLAYBOOK.md 與 d:\AI-made\projects\onestage\docs\migration\TICKETS.md，找到第一張狀態為 [ ] 待執行 的工單，嚴格對照舊專案原碼行號與該類別真機驗收標準執行，完成後同步更新 FEATURES.md、TICKETS.md 並建立獨立 Git Commit。`

---

## 📊 工單總覽與進度追蹤表

| 工單 ID | 狀態 | 驗收類別 | 標題與核心目標 | 前置依賴 | 預估步數 |
| :--- | :---: | :---: | :--- | :---: | :---: |
| **`T-01`** | `[x] 已完成` | 架構地基 | **中樞 5 檔領域切片（Domain Slice）註冊制解壓（壓回 `< 250` 行）** | 無 | 已落鎖 |
| **`T-02`** | `[x] 已完成` | 類別 A | **卡匣 1A：大慈恩 12 系列常駐單例卡匣化（支援 `3.0` 字級）＋ 真機閉環驗收** | `T-01` | 12~16 步 |
| **`T-03`** | `[x] 已完成` | 類別 A | **卡匣 1B：廣論查播／智慧網址／YouTube 純淨卡匣收斂 ＋ 真機閉環驗收** | `T-01` | 10~14 步 |
| **`T-04`** | `[x] 已完成` | 類別 B | **卡匣 2：字卡進階排版與字幕分頁引擎（`text-deck-logic`）1:1 移植** | `T-01` | 10~15 步 |
| **`T-05`** | `[x] 已完成` | 類別 B | **卡匣 3：DSK 自訂背景圖／字型資產管理（`overlay-user-assets`）1:1 移植** | `T-01` | 10~15 步 |
| **`T-06`** | `[x] 已完成` | 類別 C | **卡匣 4：虛擬螢幕與顯示拓撲管理（`virtual-display`）零腳本原生移植** | `T-01` | 12~16 步 |
| **`T-07`** | `[x] 已完成` | 類別 D | **卡匣 5：自動更新與使用者資料白名單保護（`updater`）1:1 移植** | `T-01` | 10~14 步 |
| **`T-08`** | `[ ] 待執行` | 類別 C | **Zoom 音訊輸出：PGM 聲音進 Zoom 的路徑盤點、輸出裝置選擇與真機驗收（新功能，非移植）** | `T-06` | 12~16 步 |

---

> **後續修復（2026-12-18）**：`e2e-live-reality` 鐵律 A 與 `e2e-phase1b` #2 原等待舊 `#layer-web` iframe，但網頁槽現走「擷取視窗 ➔ `web-webA/B` `<video>`」路徑；兩測試已改為斷言舞台作用中的 web 視訊層 `videoWidth > 0` 且 `opacity === 1`（phase1b 另以 state 驗 `pgm.source` 含 `/merged-player`）。兩檔共 6/6 通過，舞台截圖已親眼檢視。上文各工單「既存 2 項失敗」之說明至此已失效。

---

## 📋 各工單詳細施工規格與舊版原碼行號索引

---

### 🎫 `T-01`：中樞 5 檔領域切片（Domain Slice）註冊制解壓
- **狀態**：`[x] 已完成（2026-12-18）`
- **解壓成果與新增模組清單**：
  1. `src/core/command-schema.mjs`：`396 行 ➔ 109 行`（拆出 `schema-enums.mjs`、`schema-stage-specs.mjs`、`schema-dsk-specs.mjs`、`schema-doc-specs.mjs`、`schema-library-specs.mjs`、`schema-system-specs.mjs`）。
  2. `src/core/stage-store.mjs`：`393 行 ➔ 151 行`（拆出 `stage-initial-state.mjs`、`stage-core-commands.mjs`）。
  3. `src/core/stage-store-handlers.mjs`：`389 行 ➔ 66 行`（拆出 `stage-handler-utils.mjs`、`stage-slot-loader.mjs`、`doc-command-handlers.mjs`、`library-command-handlers.mjs`）。
  4. `src/electron/main.mjs`：`394 行 ➔ 231 行`（拆出 `window-media-source.mjs`、`blackbox-exporter.mjs`、`effect-router.mjs`、`ipc-handlers.mjs`、`memory-telemetry.mjs`）。
  5. `src/ai/ai-control-server.mjs`：`382 行 ➔ 225 行`（拆出 `http-static.mjs` 並同步擴充 `CORE_WHITELIST` 遞迴白名單）。
- **驗收證據**：
  - `test/core-and-guard.test.mjs` 新增「5 個中樞檔必須 `< 250` 行」永久靜態硬鎖；`core-and-guard` + `ppt-macro-and-helper` + `voice-macro-logic` 共 **37/37 全綠通過（Exit Code 0）**。
  - 真機啟動 Electron 實測 `GET /api/ai/schema`（51 條指令）與重構前基準快照 **位元級 100% 一致（差集為 0）**，`POST /api/ai/dispatch`、`/core/*` 白名單與黑盒子打包全數正常。

---

### 🎫 `T-02`：卡匣 1A — 大慈恩 12 系列常駐單例卡匣化 ＋ 真機閉環驗收
- **狀態**：`[x] 已完成（2026-12-18）`
- **成果與新增模組**：
  1. 刪除 `src/electron/amrtf-scripts-builder.mjs`（大字串重複注入）；新增 `src/cartridges/amrtf/amrtf-clean-style.mjs`、`amrtf-scroll-lrc.mjs`、`amrtf-interval.mjs`、`amrtf-runtime-entry.mjs`（皆 `< 220` 行）。
  2. `web-deck-media-bridge.mjs` 新增 `ensureAmrtfSingleton` / `callAmrtfApply`：`window.__OS_AMRTF__` 每次頁面導航僅初始化一次，後續調字級 / 色票 / 區間皆為單行 JSON 呼叫；`study-scripts-builder.mjs` 改走單例方法。
  3. 新增 `test/amrtf-cartridge.test.mjs`（vm 假 DOM，6 項：色票、`3.0` 鉗制、10 次 apply 單例不重綁、循環跳回、急煞、`freezeScroll`／250ms 哨兵）。
- **驗收證據（類別 A 真機）**：
  - `test/e2e-amrtf-live.test.mjs`：真實 amrtf.org 《廣海明月》0570(PGM)/0573(PVW) 全閉環通過——三色票 `getComputedStyle` Δ≠0、字級 `3.0` ＋ 連續 10 次調整 `inits=1 / audioBinds=1`、零水平溢位、A-B 循環起播、暫停→續播秒數差分、跨訖點跳回／取消循環後精準急煞、`DECK_CUT` 後舊 PGM 槽暫停不偷跑秒。
  - 舞台截圖 `test/artifacts/e2e-t02-amrtf-3x-interval.png` 已 `read_file` 親眼檢視：暖色票、3.0 大字級、`.lrc-highlight` 高亮、無橫向溢位。
  - `core-and-guard` ＋ `amrtf-cartridge` 21/21 綠。全量 `npm test` 另有 2 項既存失敗（`e2e-live-reality` 鐵律 A、`e2e-phase1b` #2，皆等待舊 `#layer-web` iframe）；以 `git stash` 回到 T-02 前基準重跑，**同樣失敗，與本工單無關**，留待後續單獨處理。
- **前置依賴**：`T-01`
- **權威規格書**：**必讀 `docs/migration/specs/study-amrtf-lamrim-parity.md`（第一～三節）**
- **舊專案原碼對照行號**：
  - `d:\AI-made\projects\ppt-stage-deck\src\core\amrtf-native-controller.mjs`：`L81–L215`（初始狀態與純淨 YouTube CSS）、`L868–L1210`（Alert 攔截、Resizer 鎖死、`bindAudio`、原生控制同步）、`L1325–L1520`（25+ 容器滿寬 CSS 與色票）、`L2190–L2350`（音訊／區間控制）。
  - `d:\AI-made\projects\amrtf-desk\dist\AMRTF-Desk-Portable\src\injected\amrtf-runtime.js`：`L13–L120`、`L520–L580`；以及 `src\desk\desk.js` `L146–L215`（A-B 起訖雙向互鎖）。
- **施工重點**：
  1. 廢除 `src/electron/amrtf-scripts-builder.mjs` 的大字串重複注入模式，改建 `src/cartridges/amrtf/`（拆分為 `amrtf-clean-style.mjs`、`amrtf-scroll-lrc.mjs`、`amrtf-interval.mjs`、`amrtf-runtime-entry.mjs`，每檔 `< 220` 行）。
  2. `dom-ready` 僅初始化一次 `window.__OS_AMRTF__` 常駐單例；調字級（`0.7 ~ 3.0`，預設 `1.2`）、切原站色票（`#f4efe5` / `#2d2a25` / `#ffffff`，保留 `.scripture-*` 四色經文與 `.lrc-highlight`）、控區間與循環（`start / stop / set_loop`）皆透過單例方法呼叫。
  3. 徹底落實規格書第三節「6 大狀態轉移矩陣」（特別是：**區間播放 ➔ 暫停 ➔ 續播 字幕高亮與捲動必須持續前進不卡死**、**跨越 `endSec - 0.25s` 循環 `650ms` 防抖跳回起點不誤殺計時器**）。
- **驗收條件（類別 A 真機閉環）**：
  - 新增自動化卡匣測試，並由 AI 親自啟動 OneStage 真機透過 `127.0.0.1:8892` 載入真實講次（如《廣海明月》0570 / 0573），實測「載入 ➔ 三色票切換 ➔ 字級放大至 `3.0` ➔ 區間循環起播 ➔ 中途暫停再續播 ➔ 跨越終點自動跳回起點 ➔ CUT 切走停音」，以 `read_file` 檢視舞台截圖與狀態秒數差分全過，更新 `FEATURES.md` 後獨立 Commit。

---

### 🎫 `T-03`：卡匣 1B — 廣論查播／智慧網址／YouTube 純淨卡匣收斂 ＋ 真機驗收
- **狀態**：`[x] 已完成（2026-12-18）`
- **成果與新增模組**：
  1. 刪除 `src/electron/study-scripts-builder.mjs`；新增 `src/cartridges/lamrim/`：`lamrim-youtube-pure.mjs`、`lamrim-text-size.mjs`、`lamrim-media.mjs`（Warm Guard／播控／遙測）、`lamrim-runtime-entry.mjs`，常駐單例 `window.__OS_LAMRIM__`（每次導航僅初始化一次）。
  2. `web-deck-media-bridge.mjs` 改走 `ensureLamrimSingleton` / `callLamrim`。
  3. **L-03 修正**：`web-deck-driver.mjs` 同頁 `#hash` 換段，原本 `loadURL` 後立刻 `reload()` 會重載舊網址；改為等 `did-navigate-in-page` 後再重載（真機證實）。
  4. **YouTube 修正**：Electron 頂層載入 embed 無 Referer 會被 YouTube 拒絕（`embedder.identity.missing.referrer` / `denied`）；對 embed 網址帶 `httpReferrer: https://www.amrtf.org/` 後 `isPlayable=true`。純淨模式隱藏控制列後以 `#movie_player` 原生 API 播控。
  5. 新增 `test/lamrim-cartridge.test.mjs`（vm 8 項）與 `test/e2e-lamrim-live.test.mjs`（真機 4 項）。
- **驗收證據（類別 A 真機）**：`e2e-lamrim-live` 4/4 通過——`gl1` 頁行／原文／音檔三模式查播（`ggl` 頁查詢正確拒絕）、`WEB_TEXT_SIZE` 連發 10 次 `inits=1`、`warmBinds<=1`、零溢位、同頁 hash 重載、YouTube 純淨（`.ytp-chrome-*` 皆 `display:none`）、PVW 不偷播、CUT 自播後舊槽暫停。截圖 `e2e-t03-lamrim-text-size.png`、`e2e-t03-youtube-pure-cut.png` 已親眼檢視（影片播放中且無控制列）。
- **全量 `npm test` 說明**：既存 2 項失敗（`e2e-live-reality` 鐵律 A、`e2e-phase1b` #2，等待舊 `#layer-web`）仍在；`e2e-amrtf-live` 在全量並行負載下曾逾時，單獨執行 PASS（疑為網路／負載抖動）。
- **前置依賴**：`T-01`
- **權威規格書**：**必讀 `docs/migration/specs/study-amrtf-lamrim-parity.md`（第四節 `L-01 ~ L-06`）**
- **舊專案原碼對照行號**：
  - `d:\AI-made\projects\ppt-stage-deck\src\core\lamrim-query-bridge.mjs`：`L14–L488`（7 大課程查播 DOM 自動化、原文多候選頁碼配對、音檔跨檔起訖）。
  - `d:\AI-made\projects\ppt-stage-deck\src\core\web-stage-controller.mjs`：`L560–L760`（同頁 `#hash` 換段重載、PVW 預熱靜音防偷播 Warm Guard、`lamrimlink` / `edition-player` / `lamrim.xyz` 字級控制）。
  - `d:\AI-made\projects\ppt-stage-deck\src\core\web-cue-parser.mjs`：`L1–L348`。
- **施工重點**：
  1. 將通用網頁與廣論注入腳本收斂至 `src/cartridges/lamrim/` 常駐卡匣，與 `lamrim-query-service.mjs` 完整對齊舊版 `L-01 ~ L-06` 所有邊界。
  2. 確認 AI 透過 `8892` 可完整執行廣論三模式查播、`WEB_PARSE_ADD`、`WEB_TEXT_SIZE`、`WEB_SET_AUTOPLAY`、`MEDIA_CONTROL`。
- **驗收條件（類別 A 真機閉環）**：
  - 真機實測頁行查播、原文多候選查播、`lamrimlink` 字級切換、同頁 `#hash` 換段、PVW 防偷播與 YouTube 純淨去控制列截圖驗證通過，更新 `FEATURES.md` 後獨立 Commit。

---

### 🎫 `T-04`：卡匣 2 — 字卡進階排版與字幕分頁引擎（`text-deck-logic`）1:1 移植
- **狀態**：`[x] 已完成（2026-12-18）`
- **成果與新增模組**：
  1. 0-DOM 核心 1:1 移植並拆分：`src/core/text-deck-style.mjs`（主題色票／預設樣式）、`text-deck-paginator.mjs`（斷句／分頁／SRT·LRC）、`text-deck-logic.mjs`（門面 ＋ `normalizeTextDeckPayload`，新增 `pages` / `pageFirstSentence` 供渲染直接取用）。
  2. `text` 領域指令：`schema-text-specs.mjs` ＋ `text-command-handlers.mjs`（`TEXT_LOAD` / `TEXT_PAGE` / `TEXT_STYLE` / `TEXT_IMPORT` / `TEXT_SAVE_DEFAULT`），掛入 `command-schema` 與 `stage-store-handlers`；`stage-slot-loader` 新增 text 分支；預設樣式併入 `studyPrefs.textDefaultStyle`（沿用 `STUDY_PREFS_PERSIST` 持久化）。
  3. 前端：共用渲染器 `public/text-deck-renderer.js` ＋ `text-deck.css`（舞台與主控台監看同源）、`console-text-ui.js`（🔤 字卡頁籤）；主控台上／下頁鈕遇字卡改送 `TEXT_PAGE`。
  4. 新增 `test/text-deck-logic.test.mjs`（0-DOM 9 項）與 `test/e2e-text-deck-live.test.mjs`（真機 4 項）。
- **驗收證據（類別 B 真機）**：`e2e-text-deck-live` 4/4 通過——70 句長文分 18 頁，PVW 監看畫布與監看窗比值 1.00、CUT 後舞台零垂直／水平溢位、逐頁翻完 18 頁皆零溢位、首尾翻頁夾限、換 paper 主題後 `getComputedStyle` 背景／文字色 Δ≠0 且字級 72px、`.srt` 匯入、預設樣式跨 Electron 重啟保留。截圖 `e2e-t04-text-deck-page1.png`（深黑置中大字）與 `e2e-t04-text-deck-paper.png`（宣紙白底靠左 72px）已親眼檢視，無裁切。
- **全量 `npm test` 說明**：80 項中 78 通過；僅既存 2 項失敗（`e2e-live-reality` 鐵律 A、`e2e-phase1b` #2，等待舊 `#layer-web`），與 T-04 無關。
- **前置依賴**：`T-01`
- **舊專案原碼對照行號**：
  - `d:\AI-made\projects\ppt-stage-deck\src\core\text-deck-logic.mjs`（共 409 行）：
    - `L9–L62`：`TEXT_THEMES` 多款主題色票與 `DEFAULT_TEXT_DECK_CONFIG`（字級、行高、對齊、邊距、背景）。
    - `L74–L124`：`splitTextIntoSentences`（按標點／換行斷句）與 `chunkSubtitle`（短句切分）。
    - `L125–L236`：`charWidthFactor`、`estimateWrappedLineCount`、`paginateTextDeck`（1920×1080 智慧自動分頁演算法，防止長文字卡爆出畫面外）。
    - `L237–L399`：`parseSrtOrLrc`（匯入 `.srt / .lrc` 時間軸字幕檔）、`findSentenceIndexByTime`、`normalizeTextDeckPayload`。
- **施工重點**：
  1. 按職責拆分為 2 個 0-DOM 核心檔（如 `src/core/text-deck-style.mjs` 與 `src/core/text-deck-paginator.mjs`，每檔 `< 230` 行），1:1 保留舊版分頁與斷句演算法。
  2. 建立 `text` 領域 Slice 指令（支援新增／編輯多頁字卡、匯入 `.srt/.lrc`、切換主題／字級／對齊、上／下一頁切換與預設樣式保存），並於舞台層（`public/stage.js`）與 PVW/PGM 預覽同源等比渲染。
  3. 主控台提供直覺簡潔的字卡建立／翻頁與樣式調整介面，同時 100% 暴露於 AI `CommandBus`。
- **驗收條件（類別 B 真機閉環）**：
  - 0-DOM 單元測試覆蓋長文自動分頁、SRT/LRC 解析與上下頁邊界；
  - 真機載入多頁長文字卡並 `CUT` 上舞台，翻頁並擷取舞台截圖以 `read_file` 親眼確認主題配色、大字排版置中、無文字裁切溢位，同步更新 `FEATURES.md` 後獨立 Commit。

---

### 🎫 `T-05`：卡匣 3 — DSK 自訂背景圖／字型資產管理（`overlay-user-assets`）1:1 移植
- **狀態**：`[x] 已完成（2026-12-18）`
- **成果與新增模組**：
  1. 0-DOM 卡匣 `src/cartridges/dsk-assets/`：`font-name-parser.mjs`（`FALLBACK_CATALOG`、原生 `parseFontNames`、魔術位元組偵測）、`dsk-webfont.mjs`（Google WebFont 目錄／下載＋離線後援）、`dsk-assets-store.mjs`（隔離複製、hash 去重、`fonts.json`／`images.json` 原子持久化、純 Node 本機字型掃描取代舊 `powershell.exe`）。
  2. `dsk` 領域新增 8 指令：`schema-dsk-asset-specs.mjs` ＋ `dsk-asset-handlers.mjs`（`DSK_ASSET_IMPORT_IMAGE/IMPORT_FONT/WEBFONT/REMOVE/APPLY/LIST/CATALOG/LOCAL_FONTS`），經 `DSK_ASSET_OP` effect 交給 `effect-router`；套用支援 clock／countdown／card ＋ `favoriteSlot`（0–3），刪除自動脫鉤；狀態見 `dsk.assets`。
  3. 渲染：`overlay-design.mjs` 接受 `user:<slug>` 字型與 `img:<hash>` 背景；`shared-dsk.js` 新增 `ensureUserFonts`（FontFace）與 `applyBackdrop`；`ai-control-server` 新增 `GET /dsk-assets/*`。
  4. 主控台 🎨 DSK 頁籤「自訂素材」盒（`console-dsk-assets-ui.js`）：匯入按鈕、縮圖／字型列、套用時鐘／倒數／字卡／⭐／✕。
  5. 新增 `test/dsk-assets.test.mjs`（0-DOM 10 項）與 `test/e2e-dsk-assets-live.test.mjs`（真機 4 項）。
- **驗收證據（類別 B 真機）**：`e2e-dsk-assets-live` 4/4 通過——真實 320×180 彩色漸層 PNG 經 `DSK_ASSET_IMPORT_IMAGE` 匯入並由 `/dsk-assets/images/` 以 200／image/png 取回；套用至全螢幕倒數後舞台 `getComputedStyle(background-image)` 為該 URL、`new Image()` 載入 `naturalWidth = 320 > 0`；匯入 arial.ttf 後 `font-family` Δ≠0 且 `document.fonts` 狀態 `loaded`；主控台資產清單、真實點擊「倒數」按鈕生效、零水平溢位；Electron 重啟後資產仍在，刪除後檔案 404 且再套用回 `ASSET_NOT_FOUND`。截圖 `e2e-t05-dsk-backdrop-stage.png`（舞台漸層背景＋白字倒數）與 `e2e-t05-dsk-console.png`（DSK 頁籤自訂素材盒）已親眼檢視。
- **全量 `npm test` 說明**：94 項中 92 通過；僅既存 2 項失敗（`e2e-live-reality` 鐵律 A、`e2e-phase1b` #2，等待舊 `#layer-web`），與 T-05 無關。
- **前置依賴**：`T-01`
- **舊專案原碼對照行號**：
  - `d:\AI-made\projects\ppt-stage-deck\src\core\overlay-user-assets.mjs`（共 163 行）：
    - `L16–L62`：`FALLBACK_CATALOG`、`parseFontNames`（原生解析 `.ttf / .otf` binary name table，零外部重依賴）、`listInstalledFonts`。
    - `L64–L163`：`createOverlayUserAssets`（自訂圖片背景匯入隔離儲存、自訂本地字型與 Google WebFont 下載快取、資產目錄列舉與刪除）。
  - `d:\AI-made\projects\ppt-stage-deck\src\core\font-installer.mjs`（`L1–L62`，參考字型載入防呆，**注意禁引入 `.ps1/.bat`**，Web 舞台渲染直接透過 `@font-face` / `FontFace` API 動態掛載本地字型檔即可跨視窗即時生效！）。
  - `d:\AI-made\projects\ppt-stage-deck\src\core\overlay-logic.mjs`（參考自訂背景圖透明度、圓角與遮罩合成參數）。
- **施工重點**：
  1. 建立 `src/cartridges/dsk-assets/` 封裝自訂背景圖與自訂字型的隔離複製持久化（存於 `data/dsk-assets/`）。
  2. 擴充 `dsk` Slice 指令（匯入背景圖、匯入／啟用字型、刪除自訂資產、套用至時鐘／倒數／字卡並支援存入 4 格最愛收藏），確保 AI 可查詢已安裝自訂資產清單並直接套用。
- **驗收條件（類別 B 真機閉環）**：
  - 單元測試覆蓋 TTF 字型名稱解析、圖片隔離複製與重啟持久化還原；
  - 真機匯入一張測試背景圖套用至 DSK 匾額／倒數，擷取舞台截圖 `read_file` 確認背景圖真實渲染（`naturalWidth > 0`），同步更新 `FEATURES.md` 後獨立 Commit。

---

### 🎫 `T-06`：卡匣 4 — 虛擬螢幕與顯示拓撲管理（`virtual-display`）零腳本原生移植
- **狀態**：`[x] 已完成`（commit 見 git log：`feat(migration): complete T-06 ...`）
- **完成摘要**：1:1 移植 `src/core/virtual-display-logic.mjs`（380 行）；零腳本原生實作 `src/cartridges/display/virtual-display-manager.mjs`（Electron `screen` ＋ Koffi `EnumDisplayDevicesW`（`src/native/win32-display.mjs`）＋唯讀 `pnputil /enum-devices`，啟停僅 `execFile pnputil.exe`，保留 `_enqueue` 佇列鎖與 `shutdownRestoreIfNeeded`）；新增 4 條 CommandBus 指令 `DISPLAY_TOPOLOGY／DISPLAY_VIRTUAL_ENABLE／DISPLAY_VIRTUAL_DISABLE／DISPLAY_SET_TARGET`、`state.displayTopology`、主控台頂部狀態膠囊與兩顆控制鈕；`window-coordinator` 新增 `refreshStagePlacement` 與輸出目標模式（auto／secondary／primary）。錯誤碼：`DISPLAY_NEED_ADMIN／DISPLAY_DRIVER_MISSING／DISPLAY_PHYSICAL_PROTECTED／DISPLAY_TOGGLE_FAILED`。
- **驗收證據（類別 C 真機）**：`virtual-display.test.mjs` 13/13（含三種拓撲＋單螢幕推導、對角安全區、防 PowerShell 與 <400 行護欄）；`e2e-virtual-display-live` 3/3——真機 `displayTopology.mode = physical_active`，螢幕數 3 等於獨立 Win32 列舉數；有實體副螢幕時停用虛擬螢幕回 `DISPLAY_PHYSICAL_PROTECTED`、行程 0 崩潰且拓撲不變；`DISPLAY_SET_TARGET primary` 令舞台 HWND 矩形由 `-1920,0,0,1080` 變為 `124,37,2338,1282`（Δ≠0），切回 `auto` 精確恢復；主控台真實點擊切換鈕後標籤與狀態同步並還原，零水平溢位；截圖 `test/artifacts/t06-console-display.png` 已親眼檢視。
- **誠實聲明**：(1) 未實作以 `ChangeDisplaySettingsEx` 實際搬移虛擬螢幕位置（僅計算並回報 `suggestedVirtualPosition`），因無法在不擾動使用者真實顯示設定下驗證；(2) 本機為非管理員且虛擬螢幕已啟用，故「真實啟停成功」路徑僅以 fake 環境單元測試涵蓋，真機僅驗證保護拒絕與無權限降級；(3) 全量 `npm test` 另有 `e2e-amrtf-live`（真實 amrtf.org 音訊緩衝逾時）失敗，已在乾淨 HEAD 工作樹重現同樣失敗，與 T-06 無關。
- **全量 `npm test` 說明**：失敗項皆為既存——`e2e-live-reality` 鐵律 A、`e2e-phase1b` #2（等待舊 `#layer-web`）、`e2e-amrtf-live`（外部串流逾時，HEAD 同樣失敗）。
- **前置依賴**：`T-01`
- **⚠️ 最高防毒紅線**：舊版 `virtual-display-manager.mjs` L139 曾使用 `_runPowerShellBase64` 執行腳本；**OneStage 嚴格禁止任何 `.ps1 / .bat / .vbs / .cmd` 或動態呼叫 `powershell.exe`（防防毒軟體誤殺導播機）**！所有顯示器列舉必須走 Electron `screen.getAllDisplays()` ＋ `src/native/win32.mjs`（Koffi `EnumDisplayDevicesW` / `QueryDisplayConfig`），驅動啟停若需系統工具僅能以 `child_process.execFile` 直接呼叫 Windows 原生 `pnputil.exe`（並在無管理員權限／未裝驅動時安全優雅降級）。
- **舊專案原碼對照行號**：
  - `d:\AI-made\projects\ppt-stage-deck\src\core\virtual-display-logic.mjs`（共 380 行，**純 0-DOM 邏輯可 1:1 搬移**）：
    - `L34–L185`：`isVirtualMonitorIdentifier`（識別 IddSampleDriver / Virtual Display / Amyuni / Parsec 等虛擬螢幕硬體 ID）、`computeDiagonalSafePosition`、`computeSingleScreenPipBounds`、`resolveEffectiveStageScreen`。
    - `L186–L380`：`classifyDisplayTopology`（識別實體雙螢幕／虛擬雙螢幕／單螢幕 PiP）、`buildVirtualDisplayUiModel`。
  - `d:\AI-made\projects\ppt-stage-deck\src\core\virtual-display-manager.mjs`（`L19–L323`，僅取其佇列鎖 `_enqueue`、狀態查詢與關閉時自動還原 `shutdownRestoreIfNeeded` 生命週期設計，底層改寫為零 PowerShell 原生實作）。
- **施工重點**：
  1. 1:1 移植 `src/core/virtual-display-logic.mjs`，並於 `src/cartridges/display/` 實作零 PowerShell 原生探測與管理卡匣，與 `window-coordinator.mjs` 整合。
  2. 暴露顯示拓撲狀態於 `StageStore.displayTopology` 及 `CommandBus`（查詢拓撲、切換目標輸出螢幕、啟停虛擬副螢幕），主控台頂部或設定區提供清晰狀態燈號與切換控制。
- **驗收條件（類別 C 真機閉環）**：
  - `test/core-and-guard.test.mjs` 確認 0 `.ps1/.bat` 且不含 `powershell` 呼叫；
  - 單元測試 100% 覆蓋三種螢幕拓撲推導與對角安全區計算；
  - 真機啟動驗證 `displayTopology` 正確識別當前螢幕環境，且在無管理員權限／無驅動時點擊切換回傳友善提示、0 崩潰，更新 `FEATURES.md` 後獨立 Commit。

---

### 🎫 `T-07`：卡匣 5 — 自動更新與使用者資料白名單保護（`updater`）1:1 移植
- **狀態**：`[x] 已完成`（commit 見 git log：`feat(migration): complete T-07 ...`）
- **完成摘要**：純邏輯抽至 `src/core/updater-logic.mjs`（`compareSemver`、`shouldCopyInZip`、Release／package.json 解析、`emptyUpdaterState`，0-DOM／0-IO）；IO 卡匣 `src/cartridges/updater/updater.mjs`（`Updater`：`checkUpdate`／`performUpdate`／Git 與 ZIP 雙軌，端點與逾時可注入）與純 Node.js ZIP 解壓 `zip-reader.mjs`（Buffer＋zlib，驗 CRC32，拒 zip-slip／加密／ZIP64）；新增 `UPDATER_CHECK`（`force`、`offline`）、`UPDATER_APPLY` 兩條 CommandBus 指令、`state.updater`、effect `UPDATER_OP`；演出中 `pgm.type !== idle` 時 `UPDATER_APPLY` 回 `UPDATER_BUSY_ON_AIR`；主控台頂列低調按鈕 `#btn-updater`。環境變數 `ONESTAGE_UPDATE_ENDPOINT／REPO／ROOT／TIMEOUT_MS` 供測試與企業內網注入。
- **驗收證據（類別 D 真機）**：`updater.test.mjs` 14 項（semver、白名單、ZIP 往返與毀損／zip-slip、斷網／500／404 降級／逾時、真實檔案覆蓋時 `data/`、`.env`、`logs/` 完好、CommandBus 與演出中防誤觸、防毒字樣與行數護欄）；`e2e-updater-live` 4/4——真實 Electron 指向本地臨時 HTTP 更新伺服器 Fixture（安裝根目錄為臨時目錄，不碰真實專案）：啟動期間對更新伺服器 0 請求；主控台真實點擊 `#btn-updater` 檢查後出現「⬆ v9.9.9」（邊框色 Δ≠0）；再點擊下載 ZIP 並覆蓋，`package.json`＝9.9.9、新檔已寫入，`data/library.json`、`data/dsk-assets/images/user.png`、`.env`、`logs/run.log` 即使 ZIP 內含惡意同名檔仍 SHA-256 位元組級完好，`.tmp_update` 已清除，行程存活不自動重啟；500 於 8ms、逾時於 1528ms、斷網（連線被拒）皆回 `degraded`、行程 0 崩潰且仍可操作 `TEXT_LOAD`；PGM 載入字卡後 `UPDATER_APPLY` 回 `UPDATER_BUSY_ON_AIR`，Fixture 的 `/zip` 零請求、檔案雜湊不變。截圖 `test/artifacts/t07-console-update-available.png` 與 `t07-console-update-done.png` 已親眼檢視（頂列無溢位）。
- **誠實聲明**：(1) OneStage 目前沒有 git remote，預設儲存庫 `ytrt6545ytrt6545/onestage` 是沿用舊專案作者命名的佔位值，正式發布前須以 `ONESTAGE_UPDATE_REPO` 或修改 `DEFAULT_UPDATE_REPO` 指向真實儲存庫，未設定時請求 404 會靜默降級；(2) Git 軌以 `execFile(git)` 實作，僅以單元層與程式碼對照覆蓋，真機只跑 ZIP 軌（臨時目錄無 `.git`），且 `package.json` 變動時不自動執行 `npm install`（避免經 shell 呼叫 npm.cmd），改為回報 `needsDependencyInstall`；(3) 更新完成後只標記 `needsRestart`，不自動重啟，需操作員在節目空檔自行重啟。
- **全量 `npm test` 說明**：128 項中 126 通過；僅既存 2 項失敗（`e2e-live-reality` 鐵律 A、`e2e-phase1b` #2，等待舊 `#layer-web`），與 T-07 無關；此輪 `e2e-amrtf-live` 通過（先前的逾時為外部串流波動）。
- **前置依賴**：`T-01`
- **舊專案原碼對照行號**：
  - `d:\AI-made\projects\ppt-stage-deck\src\core\updater.mjs`（共 358 行）：
    - `L17–L30`：`compareSemver`（語意版本號比對）。
    - `L47–L165`：`getCurrentVersion`、`checkUpdate`（GitHub Release API / 更新端點查詢、超時防呆與快取）。
    - `L166–L358`：`performUpdate`、`shouldCopyInZip`（**關鍵護欄：更新覆蓋時絕對保護使用者 `data/`、`.env`、`logs/` 不被洗掉！**）、Git 與 ZIP 雙軌更新策略（注意：任何壓縮解壓必須使用純 Node.js Buffer/zlib 或原生模組，**嚴禁呼叫 `powershell Expand-Archive`**！）。
- **施工重點**：
  1. 將純邏輯（`compareSemver`、`shouldCopyInZip`、Release JSON 解析）抽至 `src/core/updater-logic.mjs`，IO 下載與純 Node.js ZIP 解壓覆蓋封裝於 `src/cartridges/updater/`（指向 OneStage 儲存庫設定並支援自訂 endpoint 注入供測試與企業內網使用）。
  2. 接入 `updater` Slice（`UPDATER_CHECK`、`UPDATER_APPLY`），將目前版本、是否有新版、更新進度與錯誤訊息同步至 `StageStore.updater`，主控台提供不干擾現場播出的低調版本檢查／更新入口（演出中 `pgm.type !== 'idle'` 時防誤觸重啟保護！）。
- **驗收條件（類別 D 真機閉環）**：
  - 本地啟動臨時 HTTP 更新伺服器 Fixture，完整實測：`checkUpdate` 發現新版 ➔ 下載測試更新 ZIP ➔ 驗證 `data/` 使用者素材庫檔案 100% 完好未被覆蓋 ➔ 斷網／500／超時靜默降級 0 報錯不卡啟動；
  - 更新 `FEATURES.md` 後獨立 Commit。

---

### 🎫 `T-08`：Zoom 音訊輸出 — PGM 聲音進 Zoom 的路徑盤點、輸出裝置選擇與真機驗收
- **狀態**：`[ ] 待執行`（2026-12-20 立案；新功能，無舊專案對照原碼）
- **立案背景**：PGM 畫面靠「共享舞台視窗／虛擬螢幕」進 Zoom，但程式目前**沒有任何音訊輸出設計**（`src/electron` 內僅有 `setAudioMuted` 與 `syncActiveAudioGuard`，只管 PVW 靜音／PGM 發聲，不管輸出到哪個裝置）。聲音是否進 Zoom 全靠操作員手動勾「共享電腦音訊」，未經驗證。
- **前置依賴**：`T-06`（虛擬螢幕拓撲；雙螢幕／虛擬螢幕為主要使用情境）
- **聲音來源盤點（階段 0 必須先實測，不得憑推測）**：
  1. 網頁槽（大慈恩／廣論／YouTube）：Electron `web-deck-driver` 視窗，PGM 才取消靜音。
  2. 影片／圖片／背景音樂（`BG_AUDIO_PLAY`）：舞台視窗內 `<video>`／`<audio>`。
  3. PPT 內嵌音訊／影片：由 **PowerPoint 行程**自行發聲，WGC 只擷取畫面不含聲音，因此**不受 Electron 輸出裝置控制**。
- **施工重點**：
  1. **階段 0（取證，不改程式）**：以 Windows 音量混音器或 Core Audio session 列舉，記錄上述 3 類來源各自的行程與輸出裝置，產出盤點表寫入本工單。
  2. **階段 1（輸出裝置選擇）**：新增 CommandBus 指令 `AUDIO_OUTPUT_LIST`、`AUDIO_OUTPUT_SET`（以 `setSinkId` 套用於舞台視窗與網頁槽），狀態同步 `state.audioOut`；主控台頂部提供低調裝置下拉。找不到裝置時回友善錯誤並退回預設，0 崩潰；演出中切換須不中斷播放。
  3. **階段 2（PPT 音訊缺口處置）**：若階段 0 證實 PPT 聲音無法由 OneStage 改導，則在 `FEATURES.md` 與主控台提示誠實標註限制，並提供「Zoom 勾選共享電腦音訊／使用虛擬音效卡」操作指引，不假裝已解決。
  4. 純邏輯（裝置清單篩選、預設退回規則）抽至 `src/core/audio-output-logic.mjs`（0-DOM、< 400 行）。
- **驗收條件（類別 C 真機閉環）**：
  - `test/audio-output.test.mjs` 單元：裝置清單篩選、找不到裝置退回預設、指令 Schema，併入 `npm test`；
  - `test/e2e-audio-output-live.test.mjs` 真機：真實 Electron 播放測試音檔，`AUDIO_OUTPUT_SET` 切換前後 `state.audioOut` 與實際 sinkId Δ≠0，切回恢復；指定不存在裝置時 0 崩潰；
  - **實聽閉環**：以虛擬音效卡（如 VB-Cable）作輸出、Zoom 麥克風選該卡，另一台裝置／錄音實際聽到 PGM 聲音；PVW 切換期間不漏音到 Zoom；
  - 三類來源盤點表完成，PPT 音訊限制已誠實記載；
  - 更新 `FEATURES.md`（新增指令必登記，`feature-registry.test.mjs` 雙向驗證）後獨立 Commit，`npm test` Exit Code 為 0。
- **誠實聲明（立案時）**：以上為依程式碼推論，尚未實機確認目前行為；階段 0 結果可能改變階段 1~2 範圍。
