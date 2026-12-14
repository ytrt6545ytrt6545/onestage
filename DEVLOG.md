# OneStage (壹舞台) — 開發與踩坑日誌 (DEVLOG)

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
