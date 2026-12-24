# 專案技術規格書：OneStage Zoom 會議模式（單螢幕滿版主從翻轉與虛擬螢幕淨空結界）

> **文件版本：** v1.0（共識定稿）  
> **建立日期：** 2026-12-21  
> **適用專案：** `projects/onestage`（壹舞台）  
> **核心理念：** 第一性原則——單螢幕筆電不做「空間切割（Split）」，改採 **「雙 100% 滿版主從翻轉（Time-Division）」＋「虛擬螢幕淨空結界」＋「會議音訊安全艙」**，完整保留 OneStage 素材準備與播控戰力。

---

## 1. 問題陳述 (Problem Statement)

目前 OneStage 已具備「單一純淨合成舞台 ＋ 虛擬螢幕（IDD）＋ `DisplaySwitch` 一鍵延伸／`Ctrl+Alt+F12` 急停收回」，但在**高頻日常 Zoom 開會**（尤其是「**單螢幕筆電 ＋ 人臉⇄簡報來回切 ＋ 播影片／音檔**」）場景下，存在以下 5 個真實操作摩擦：

1. **虛擬螢幕出現「黑黑的一塊」Zoom 視窗（最致命痛點）**：Zoom 分享虛擬螢幕（螢幕 2）時，常將自身浮動視窗（分享工具列、迷你視訊窗、聊天室／參與者窗）放到虛擬螢幕上；因 Zoom 對自身 UI 套用防擷取遮罩（`WDA_EXCLUDEFROMCAPTURE`），觀眾端會看到**黑色／灰色方塊直接遮擋簡報畫面**，且操作者看不到虛擬螢幕，滑鼠盲撈極困難。
2. **盲飛感（看不到分享狀態）**：分享虛擬螢幕時，Zoom 的綠框與「停止共享」條常落在看不見的虛擬螢幕，主控台無法一眼確認目前究竟處於「分享中」或「人臉中」。
3. **停止分享過於暴力，無法高頻來回切**：目前仰賴 `Ctrl+Alt+F12`（`DisplaySwitch /internal`）拔掉虛擬螢幕來停分享，會導致 Zoom 跳「外部顯示器中斷連接」錯誤彈窗、桌面視窗重排閃爍，不適合一場會議中頻繁在「人臉討論 ⇄ 簡報／影片」之間切換。
4. **單螢幕視窗切換摩擦**：若將 OneStage 壓縮成窄條（例如 30%），會嚴重閹割其「豐富素材準備與播控」的核心價值；但若用系統 `Alt+Tab` 切換，又容易在 LINE、Chrome、資料夾間迷路。
5. **播影片／音檔時的會議音訊風險**：Zoom 勾選「共享電腦音訊」後，主持人想口頭補充缺乏一鍵降音（Ducking）；切回人臉時若忘記暫停舞台影片／音檔容易漏音；在 PVW 預監槽找下一段影片時亦有誤發音風險。

---

## 2. 解決方案 (Solution Overview)

本功能以 **OneStage 0% 縮水** 為最高前提，建立五大協同機制（全走原生 Win32 + Electron + CommandBus，**0 PowerShell、0 `.bat`、單檔 `< 400` 行**）：

1. **🧹 虛擬螢幕淨空結界（Virtual Display Quarantine）**：把虛擬螢幕定義為 OneStage `stageWin` 專屬無塵室。凡 `Zoom.exe` 屬下任何可見視窗落入虛擬螢幕座標範圍，Win32 原生自動將其驅離搬回主螢幕安全角落——**一次根治「黑塊遮擋」並把 Zoom 迷你發言人浮窗拉回主螢幕角落**。
2. **🔄 主從自動翻轉（Auto Focus Flip）＋ 優雅來回切**：
   - 虛擬螢幕「進場延伸一次、整場常駐、散會才收回」（`Ctrl+Alt+F12` 退居急停保底）。
   - **分享中**：OneStage 自動維持 **100% 滿版前景**，頂列亮起 **🔴 ZOOM 分享中**，角落保留被拉回的 Zoom 迷你人臉浮窗。
   - **切回人臉**：一鍵透過 Zoom 全域 `Alt+S` 優雅停止分享（不拔螢幕、不跳錯）➔ 自動平滑淡出暫停舞台影片／音檔 ➔ **Zoom 自動浮回 100% 滿版前景**。
   - **再分享簡報**：按 OneStage「📺 分享簡報」觸發 `Alt+S` 叫出 Zoom 分享選單，由使用者親點「螢幕 2」（最穩、零 UI 脆弱性）。
3. **⚡ Zoom ⇄ OneStage 專屬秒切＆長按偷瞄（雙觸發：鍵盤熱鍵 ＋ 頂邊極小懸浮藥丸）**：只在 100% Zoom 與 100% OneStage 間對切，完全跳過其他無關視窗；支援長按偷瞄（Peek）看一眼全場表情／舉手，放開秒回 OneStage。
4. **🔊 會議音訊安全艙**：提供一鍵 **「🗣️ 插話降音（Ducking 至 15%，放開或再按回彈）」**、舞台獨立靜音、Zoom 模式下 PVW 絕對靜音硬鎖，以及停分享／黑屏 150ms 平滑淡出暫停。
5. **✅ 開會前 10 秒防呆提示**：進入 Zoom 模式時自動延伸虛擬螢幕就位，並呈現可收合的 3 項極簡提醒（選螢幕 2、勾共享電腦音訊、開 Windows 勿擾）。

---

## 3. 使用者故事與驗收情境 (User Stories & Scenarios)

1. **作為單螢幕筆電簡報者**，我希望在 Zoom 分享虛擬螢幕時，任何跑進虛擬螢幕的 Zoom 黑塊／浮動工具列／迷你視訊窗都會自動被搬回主螢幕角落，以便觀眾永遠只看到乾淨無遮擋的 OneStage 舞台，且我能直接看到正在發言者的臉。
2. **作為會議主持人**，我希望在 OneStage 頂列一眼看到「🔴 分享中 / ⚪ 人臉中」真實狀態，且按「👤 切回人臉」就能不拔螢幕地優雅停止分享、自動暫停舞台音訊並把 Zoom 100% 滿版帶回前景，以便流暢在人臉討論與簡報間來回切換。
3. **作為導播操作者**，我希望在 Zoom 全螢幕討論時，能透過**鍵盤熱鍵或螢幕頂邊極小懸浮藥丸**一秒切回 **100% 完整的 OneStage** 偷偷準備下一份素材（PVW 強制靜音不漏音），再按「📺 分享簡報」叫出選單點螢幕 2 上台。
4. **作為簡報講者**，我希望在 OneStage 100% 滿版操作簡報或播影片時，能長按偷瞄鍵瞬間看一眼全體與會者表情／聊天室、放開秒回 OneStage，不丟失操作節奏。
5. **作為影片／音檔播控者**，我希望播片時按住或點一下「🗣️ 插話降音」就能把舞台音量平滑壓低至 15% 讓我口頭補充，講完順滑回彈，不需中斷影片。

---

## 4. 架構與實作決策 (Implementation Decisions)

### 4.1 模組劃分與職責（Deep Modules，每檔嚴格 `< 400` 行）

| 模組路徑 | 層級 | 職責與公共接口 |
| :--- | :---: | :--- |
| `src/core/zoom-meeting-logic.mjs` | 0-DOM 核心 | 純邏輯狀態機：判斷 Zoom 視窗是否落入虛擬螢幕重疊區、計算主螢幕安全驅離落點（右上角／避開工作列與頂邊藥丸）、判斷分享狀態變化與主從翻轉動作指令。 |
| `src/core/schema-zoom-specs.mjs` | CommandBus Schema | 定義 Zoom 會議模式與舞台音訊控制指令規格，併入 `command-schema.mjs` 與 `/api/ai/schema`。 |
| `src/core/zoom-command-handlers.mjs` | 0-DOM Handler | 處理 Zoom 模式與音訊安全艙指令，更新 `state.zoom` 與 `state.stageAudio`，產出標準副作用（Effects）。 |
| `src/native/win32-zoom.mjs` | Win32 原生層 | 純 `koffi` 封裝（0 PowerShell / 0 `.bat`）：列舉 `Zoom.exe` 可見視窗（HWND、ClassName、Title、Rect、Style）、`SetWindowPos` 搬移驅離、`SetForegroundWindow` 焦點切換、合成全域快捷鍵 `Alt+S`。 |
| `src/cartridges/zoom/zoom-meeting-controller.mjs` | 卡匣守護層 | 僅在 Zoom 模式開啟時啟動低頻輪詢（預設 `800ms`）：執行視窗探測、觸發虛擬螢幕淨空結界驅離、偵測分享狀態邊緣變化並派發主從翻轉。 |
| `src/electron/zoom-pill-window.mjs` | Electron UI 殼 | 螢幕頂邊置中極小懸浮藥丸視窗（`alwaysOnTop`、`focusable: false` 不搶焦點，約 `180×28px`）：顯示 `🔴 分享中 / ⚪ 人臉`、點擊即秒切 `Zoom ⇄ OneStage`、提供一鍵 `👤 停分享`。 |
| `public/console-zoom-ui.js` & `public/stage-audio-mixer.js` | 前端視圖層 | 主控台頂列 Zoom 膠囊／10 秒防呆氣泡／「🗣️ 插話降音」與「🔇 靜音」鈕；舞台端統一控制 `<video>`、`<audio>`、Shotbox 背景音與內嵌網頁音訊增益斜坡（150ms 淡入／淡出／Ducking 15%）。 |

### 4.2 狀態管理與 CommandBus 契約

在 `stage-initial-state.mjs` 新增兩個純 JSON 狀態分支（100% 人類與 AI 同源）：

```json
{
  "zoom": {
    "enabled": false,
    "zoomRunning": false,
    "sharing": false,
    "activeApp": "onestage",
    "autoFlip": true,
    "autoPauseOnStopShare": true,
    "quarantineEnabled": true,
    "lastEvictedCount": 0,
    "pillVisible": false,
    "checklistDismissed": false,
    "detectedWindows": []
  },
  "stageAudio": {
    "muted": false,
    "ducked": false,
    "duckLevel": 0.15,
    "masterGain": 1.0,
    "pvwForceMute": true
  }
}
```

**新增 CommandBus 指令（須同步登記於 `FEATURES.md` 通過 `test/feature-registry.test.mjs`）：**
* `ZOOM_MODE_SET`（`{ enabled: boolean, autoFlip?: boolean, autoPauseOnStopShare?: boolean, quarantineEnabled?: boolean }`）：開啟／關閉 Zoom 會議模式；開啟時若虛擬螢幕驅動就緒且為單螢幕，自動觸發 `DISPLAY_EXTEND` 並鎖定 `pvwForceMute = true`。
* `ZOOM_PROBE`（`{}`）：立即探測 `Zoom.exe` 視窗與分享狀態，回寫 `state.zoom`。
* `ZOOM_EVICT_VIRTUAL`（`{}`）：手動或自動將落入虛擬螢幕的所有 `Zoom.exe` 可見視窗驅離搬回主螢幕安全角落。
* `ZOOM_SWITCH_FOCUS`（`{ target?: 'toggle' | 'zoom' | 'onestage' }`）：在 100% Zoom 與 100% OneStage 之間專屬秒切（或偷瞄切換）。
* `ZOOM_SHARE_TRIGGER`（`{}`）：送出 `Alt+S` 叫出 Zoom 分享選單（使用者親點螢幕 2）。
* `ZOOM_SHARE_STOP`（`{}`）：優雅停止分享（送出 `Alt+S`）➔ 若 `autoPauseOnStopShare` 為真則 150ms 淡出暫停舞台音訊 ➔ 若 `autoFlip` 為真則將 Zoom 100% 帶回前景。
* `STAGE_AUDIO_DUCK`（`{ active: boolean, level?: number }`）：切換「🗣️ 插話降音」（預設 0.15，150ms 平滑斜坡）。
* `STAGE_AUDIO_MUTE`（`{ muted: boolean }`）：舞台總靜音切換。

### 4.3 預設快捷鍵配置（可於常數統一管理）
* **專屬秒切（Zoom ⇄ OneStage）**：全域熱鍵 `Ctrl+Alt+Space`（或 `F9`，依實機不衝突為準）＋ 頂邊極小懸浮藥丸點擊。
* **長按偷瞄（Peek Zoom）**：按住頂邊藥丸「👁️」或快捷鍵 `Ctrl+Alt+Tab`（按下浮出 Zoom、放開回 OneStage）。
* **一鍵切回人臉（優雅停分享）**：`Ctrl+Alt+S`（不拔螢幕）；`Ctrl+Alt+F12` 保留作為緊急斷尾收回虛擬螢幕。
* **插話降音（Duck）**：主控台按鈕（支援點擊鎖定／按住說話放開回彈）＋ `Ctrl+Alt+D`。

### 4.4 邊界條件與例外防護
1. **實機先探針、零盲猜**：Zoom 不同版本視窗 `ClassName` 可能異動，Ticket 01 先以只讀探針實測本機 Zoom 分享虛擬螢幕時之真實視窗樹，以「進程名 `Zoom.exe` ＋ 可見性 ＋ 幾何與虛擬螢幕交集」為主判定條件，不單純寫死單一 ClassName。
2. **絕對不誤傷 OneStage 自身**：淨空結界僅針對 `Zoom.exe` PID 之視窗，且明文排除 OneStage 自身 PID（`stageWin`、`consoleWin`、WGC 隱藏來源視窗）。
3. **防無限搬移震盪（Anti-Ping-Pong）**：同一 HWND 若在 2 秒內被搬回後又立刻被 Zoom 搶回虛擬螢幕，記錄冷卻計數並改採降頻或提示（避免 CPU 飆升或畫面狂閃）。
4. **Zoom 未啟動容錯**：`zoomRunning === false` 時，秒切／停分享指令安全回傳 `ZOOM_NOT_RUNNING` 友善提示，不拋錯、不亂送 `Alt+S` 誤觸其他軟體快捷鍵。
5. **實體副螢幕保護**：偵測到實體外接螢幕／投影機時，淨空結界預設不誤搬使用者刻意拖到實體副螢幕的 Zoom 主視窗（僅作用於已識別為虛擬顯示器之 `rcMonitor`）。

---

## 5. 測試策略與驗證接縫 (Testing Strategy)

### 測試接縫 (Seams)
1. **0-DOM 純邏輯接縫**：直接對 `src/core/zoom-meeting-logic.mjs` 與 `StageStore.dispatch()` 餵入模擬螢幕拓撲與模擬 `Zoom.exe` 視窗清單，驗證重疊判定、驅離座標、狀態機與防震盪冷卻。
2. **Controller 依賴注入接縫**：`zoom-meeting-controller.mjs` 透過注入 `win32Adapter`（Mock / Real 切換）驗證輪詢、淨空結界觸發、主從翻轉順序與未啟動容錯。
3. **CommandBus & Feature Registry 雙向接縫**：沿用現有 `test/feature-registry.test.mjs` 與 `test/core-and-guard.test.mjs`，硬鎖新指令皆有 Schema、`FEATURES.md` 登記、且每檔 `< 400` 行、0 PowerShell。
4. **Live Reality E2E 接縫**：實機啟動 OneStage ＋ 虛擬螢幕 ＋ 懸浮藥丸視窗，驗證 Win32 HWND 非 0、頂邊藥丸位置與截圖親驗、舞台音訊增益真實變化，全數併入 `npm test`（Exit Code 0）。

### 驗收標準 (Acceptance Criteria)
- [ ] `npm test`（含新增 `test/zoom-meeting.test.mjs`）100% 全綠且 Exit Code 0。
- [ ] 實機 Zoom 分享虛擬螢幕測試：落入虛擬螢幕的 Zoom 黑塊／浮動工具列／迷你人臉窗在 `< 1.5s` 內自動搬回主螢幕角落，虛擬螢幕畫面 100% 無黑塊遮擋。
- [ ] 實機人臉 ⇄ 簡報來回切換 5 次：不拔插虛擬螢幕、Zoom 不跳「外部顯示器中斷」彈窗、切回人臉時舞台音訊自動暫停且 Zoom 滿版前景。
- [ ] 鍵盤熱鍵與頂邊懸浮藥丸皆可在 100% Zoom ⇄ 100% OneStage 間順暢對切，OneStage 保持 100% 完整版面不縮水。
- [ ] 播影片／音檔時按下「🗣️ 插話降音」，音量平滑降至 15%，放開／再按平滑恢復；Zoom 模式下 PVW 預覽影片 100% 靜音。

---

## 6. 不在範圍內 (Out of Scope)

* **不做「30% 窄條閹割版 OneStage」**：堅守 OneStage 100% 完整素材準備與操控體驗。
* **不做「自動點擊 Zoom 分享選單的螢幕 2」**：再分享時由 OneStage 叫出選單，使用者親點螢幕 2，換取長期零維護穩定度。
* **不做虛擬攝影機（Virtual Camera）驅動安裝**：簡報文字清晰度以虛擬螢幕分享畫面為最高標準。
* **不修改 Zoom 本機設定檔或注入 DLL**：100% 使用公開 Win32 視窗管理 API，維持防毒零木馬特徵。

---

## 7. 後續指引 (Next Steps)

本規格書已拆解為對應之垂直切片工單，詳見：[zoom-meeting-mode-tickets.md](file:///d:/AI-made/projects/onestage/docs/tickets/zoom-meeting-mode-tickets.md)。回家開機後可依工單順序從 **Ticket 01（實機 Zoom 探針）** 與 **Ticket 05（會議音訊安全艙）** 同步起跑。
