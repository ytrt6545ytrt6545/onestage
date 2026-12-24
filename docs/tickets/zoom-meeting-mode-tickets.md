# 任務工單拆解：OneStage Zoom 會議模式

> **對應規格書：** [zoom-meeting-mode.md](file:///d:/AI-made/projects/onestage/docs/specs/zoom-meeting-mode.md)  
> **建立日期：** 2026-12-21  
> **切分原則：** 垂直切片（Vertical Slice），每張工單皆貫穿核心邏輯 ➔ 驅動／UI ➔ 測試，並嚴守 OneStage 憲法（單檔 `< 400` 行、0-DOM 核心、0 PowerShell / `.bat`、`npm test` Exit Code 0）。

---

## 🗺️ 工單相依有向無環圖 (DAG)

```mermaid
flowchart LR
  T01["Ticket 01: 實機 Zoom 視窗與黑塊只讀探針"] --> T02["Ticket 02: 分享狀態燈與虛擬螢幕淨空結界"]
  T02 --> T03["Ticket 03: 主從自動翻轉與優雅人臉⇄簡報切"]
  T02 --> T04["Ticket 04: Zoom⇄OneStage 專屬秒切與頂邊懸浮藥丸"]
  T05["Ticket 05: 會議音訊安全艙 (插話降音/PVW靜音/自動淡出)"] --> T06["Ticket 06: 整合驗收、FEATURES 登記與 Live Reality E2E"]
  T03 --> T06
  T04 --> T06
```

* **Frontier 工單（無阻塞，可立即同步開工）：** `Ticket 01`、`Ticket 05`

---

### 🎫 Ticket 01: 實機 Zoom 視窗結構與「黑塊」只讀探針
* **交付價值（What to build）：** 建立純 Node + `koffi` 的只讀 Win32 視窗探測工具 `src/native/win32-zoom.mjs`（先實作唯讀列舉 `listZoomWindows()`）與一次性診斷腳本；在長官真機開啟 Zoom 分享虛擬螢幕時，抓取所有 `Zoom.exe` 可見視窗的 `HWND`、`ClassName`、`Title`、`Rect`、是否落入虛擬螢幕，**將「虛擬螢幕黑塊」與「分享工具列／迷你人臉窗」抓出現行犯並建檔**，作為後續工單 100% 精準命中的物證。
* **前置依賴（Blocked by）：** 無（可立即開始）
* **指派特遣（Assigned Agent）：** Antigravity (首席架構師)
* **驗收標準（Acceptance Criteria）：**
  - [ ] `src/native/win32-zoom.mjs` 全程純 `koffi` Win32（0 PowerShell / 0 `.bat` / `< 400` 行）。
  - [ ] 真機實測 Zoom 分享虛擬螢幕並留存實測輸出：明確辨識「分享中特徵視窗」、「迷你發言人浮窗」與「黑塊視窗」的真實屬性。
  - [ ] 單元測試可透過 Mock 驗證 `Zoom.exe` 視窗過濾邏輯，`npm test` 全綠。

---

### 🎫 Ticket 02: 🔴 ZOOM 分享狀態燈 ＋ 🧹 虛擬螢幕淨空結界（根治黑塊）
* **交付價值（What to build）：** 完成 0-DOM 核心 `src/core/zoom-meeting-logic.mjs`、Schema `src/core/schema-zoom-specs.mjs`、`src/core/zoom-command-handlers.mjs` 與守護卡匣 `src/cartridges/zoom/zoom-meeting-controller.mjs`；於主控台頂列顯示即時 **🔴 分享中 / ⚪ 人臉中** 膠囊，並啟用 **虛擬螢幕淨空結界**——凡落入虛擬螢幕的 `Zoom.exe` 可見視窗（含黑塊、工具列、迷你人臉窗）皆於 `< 1.5s` 內自動搬回主螢幕安全角落，且具防震盪冷卻與實體副螢幕保護。
* **前置依賴（Blocked by）：** Ticket 01
* **指派特遣（Assigned Agent）：** Antigravity (首席架構師)
* **驗收標準（Acceptance Criteria）：**
  - [ ] 註冊 `ZOOM_MODE_SET`、`ZOOM_PROBE`、`ZOOM_EVICT_VIRTUAL` 指令並同步更新 `state.zoom`。
  - [ ] 0-DOM 單元測試覆蓋：虛擬螢幕矩形重疊判定、主螢幕安全角落幾何計算、防 Ping-Pong 冷卻、實體副螢幕不誤搬、絕不觸碰 OneStage 自身視窗。
  - [ ] 真機實測 Zoom 分享虛擬螢幕：黑塊與迷你人臉窗自動移回主螢幕右上角，虛擬螢幕 100% 乾淨無黑塊。
  - [ ] `npm test` 100% 全綠。

---

### 🎫 Ticket 03: 主從自動翻轉（Auto Focus Flip）＋ 優雅人臉⇄簡報切 ＋ 開會 10 秒防呆
* **交付價值（What to build）：** 實作 `ZOOM_SHARE_TRIGGER`（送 `Alt+S` 叫出 Zoom 選單由使用者點螢幕 2）與 `ZOOM_SHARE_STOP`（送 `Alt+S` 優雅停分享、不拔虛擬螢幕、不跳錯誤彈窗）；串接分享狀態邊緣偵測實現 **雙 100% 滿版主從自動翻轉**（分享中 OneStage 100% 前景；停分享後 Zoom 自動浮回 100% 前景），並於開啟 Zoom 模式時提供可收合的 **開會 10 秒防呆氣泡**（選螢幕 2、勾電腦音訊、開 Windows 勿擾）。
* **前置依賴（Blocked by）：** Ticket 02
* **指派特遣（Assigned Agent）：** Antigravity (首席架構師)
* **驗收標準（Acceptance Criteria）：**
  - [ ] 註冊 `ZOOM_SHARE_TRIGGER`、`ZOOM_SHARE_STOP` 指令；Zoom 未執行時安全回傳 `ZOOM_NOT_RUNNING` 不亂送 `Alt+S`。
  - [ ] 真機連續「人臉 ⇄ 簡報」來回切換 5 次：虛擬螢幕不拔插、Zoom 無中斷彈窗、焦點自動正確翻轉至 100% 前景。
  - [ ] 主控台頂列「📺 分享簡報 / 👤 切回人臉」鈕與 `Ctrl+Alt+S` 快捷鍵同步運作；`Ctrl+Alt+F12` 急停收回保留不受影響。
  - [ ] `npm test` 100% 全綠。

---

### 🎫 Ticket 04: Zoom ⇄ OneStage 專屬秒切與長按偷瞄（全域快捷鍵 ＋ 頂邊極小懸浮藥丸）
* **交付價值（What to build）：** 實作 `ZOOM_SWITCH_FOCUS` 指令、全域快捷鍵（專屬秒切 `Ctrl+Alt+Space` ＋ 長按偷瞄 Peek），並建立螢幕頂邊極小置頂不搶焦點懸浮藥丸視窗 `src/electron/zoom-pill-window.mjs`（約 `180×28px`，僅在 Zoom 模式顯示），讓使用者在 Zoom 100% 全螢幕與 OneStage 100% 全螢幕之間單擊秒切、長按偷瞄，完全不被其他視窗干擾。
* **前置依賴（Blocked by）：** Ticket 02
* **指派特遣（Assigned Agent）：** Antigravity (首席架構師) ＋ 2 號 Aura (美學家)
* **驗收標準（Acceptance Criteria）：**
  - [ ] 頂邊懸浮藥丸具備 `focusable: false`、`alwaysOnTop: true`、清楚顯示 `🔴 分享中 / ⚪ 人臉`，點藥丸即在 100% Zoom ⇄ 100% OneStage 間對切，且提供一鍵 `👤 停分享` 小鈕。
  - [ ] 鍵盤全域熱鍵與懸浮藥丸雙軌皆可用；退出 Zoom 模式時自動銷毀／隱藏藥丸視窗不殘留。
  - [ ] 截圖親驗懸浮藥丸於主螢幕頂邊置中無遮擋關鍵按鈕、零水平溢位。
  - [ ] `npm test` 100% 全綠。

---

### 🎫 Ticket 05: 會議音訊安全艙（🗣️ 插話降音 15% / PVW 絕對靜音鎖 / 停分享淡出暫停）
* **交付價值（What to build）：** 建立舞台統一音訊增益控制（涵蓋 `<video>`、`<audio>`、Shotbox 背景音、內嵌網頁音訊），實作 `STAGE_AUDIO_DUCK`（一鍵／按住平滑壓低至 15%，放開回彈）與 `STAGE_AUDIO_MUTE`；Zoom 模式下強制鎖死 `pvwForceMute = true` 杜絕預監漏音，並於觸發 `ZOOM_SHARE_STOP` 或 `DECK_BLACKOUT` 時自動執行 150ms 平滑淡出暫停。
* **前置依賴（Blocked by）：** 無（可與 Ticket 01/02 平行開發；與 `ZOOM_SHARE_STOP` 聯動於整合時接線）
* **指派特遣（Assigned Agent）：** Antigravity (首席架構師)
* **驗收標準（Acceptance Criteria）：**
  - [ ] 註冊 `STAGE_AUDIO_DUCK`、`STAGE_AUDIO_MUTE` 指令並更新 `state.stageAudio`。
  - [ ] 0-DOM 單元測試覆蓋增益計算、Ducking 還原原音量、PVW 靜音硬鎖。
  - [ ] 主控台頂列提供「🗣️ 插話（按住/鎖定）」與「🔇 靜音」按鈕，視覺亮燈明確回饋降音／靜音狀態。
  - [ ] 真機實測播影片與背景音時，插話降音與淡出暫停皆平滑無爆音，`npm test` 100% 全綠。

---

### 🎫 Ticket 06: 全功能整合、`FEATURES.md` 雙向登記與 Live Reality E2E 閉環
* **交付價值（What to build）：** 串接 Ticket 02～05 所有聯動（停分享自動淡出暫停＋翻轉焦點＋藥丸狀態同步），完成 `FEATURES.md` 所有新增 CommandBus 指令登記，並由紅隊補齊邊界破壞測試與 Live Reality E2E 驗收（Win32 HWND 非 0、截圖親驗、記憶體與單檔 `< 400` 行護欄全過）。
* **前置依賴（Blocked by）：** Ticket 03, Ticket 04, Ticket 05
* **指派特遣（Assigned Agent）：** Antigravity (首席架構師) ＋ 1 號 Guardian (質檢官)
* **驗收標準（Acceptance Criteria）：**
  - [ ] `FEATURES.md` 完整登記所有新增指令，`test/feature-registry.test.mjs` 雙向驗證 100% 通過。
  - [ ] 所有新增與修改檔案嚴格 `< 400` 行、0 PowerShell / 0 `.bat`，`test/core-and-guard.test.mjs` 全綠。
  - [ ] 全專案唯一合法裁判 `npm test` 100% 全綠（Exit Code 0），並更新專案 `DEVLOG.md`。
