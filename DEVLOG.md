# OneStage (壹舞台) — 開發與踩坑日誌 (DEVLOG)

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
