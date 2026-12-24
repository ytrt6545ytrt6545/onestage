# 任務工單總表：OneStage 情境式工作台與 UI/UX 全面升級

> **對應規格書：** [ui-ux-workspace-profiles.md](../specs/ui-ux-workspace-profiles.md)  
> **拆解原則：** 4 個示蹤彈垂直切片（Schema ➔ 0-DOM Logic ➔ CommandBus/持久化 ➔ UI View ➔ 測試與 `FEATURES.md` 同步）  
> **全域硬門禁：** 單檔 `< 400` 行、0-DOM 解耦、AI-Native 同源、`npm test` Exit Code = 0、Live Reality E2E 截圖親驗

---

## 依賴關係圖 (DAG)

```mermaid
flowchart LR
    T1["Ticket 01: 情境工作台引擎<br/>啟動 4 卡 ＋ 8 顆積木自訂"]
    T2["Ticket 02: 備課/演出雙模秒切<br/>單軌直出 ＋ 超大 Next"]
    T3["Ticket 03: 深淺雙主題暗房<br/>頂部瘦身 ＋ 常駐 DSK 迷你條"]
    T4["Ticket 04: 情境播控條 ＋ 素材縮圖<br/>紅框警戒 ＋ Live Reality E2E"]

    T1 --> T2 --> T3 --> T4
```

---

### 🎫 Ticket 01: 情境工作台引擎、啟動 4 卡與 8 顆積木自訂 (Phase 1)
* **交付價值（What to build）：**
  * 使用者啟動 OneStage 時看到「今天要執行哪種任務？」4 張大卡片（① 簡報放映、② 研討共學、③ 線上會議、④ 視聽導播），可勾選「記住我，下次直接進」；進入主控台後可由左上角情境膠囊一鍵切換情境，或隨時自訂任一張卡片的名稱、預設主題與 8 顆白話積木（並支援還原出廠預設）。
  * 依勾選積木即時顯示／隱藏對應區塊（如隱藏 `shotbox` 時課程流程自動撐滿左欄 100% 高度；隱藏當前 Dock 分頁時自動平滑回退至「素材庫」）。
  * 演出中切換情境或增減積木**零中斷**正在播放的舞台畫面。
* **前置依賴（Blocked by）：** 無（Frontier Ticket，可立即開始）
* **指派特遣（Assigned Agent）：** Antigravity (首席架構師)
* **核心影響檔案：**
  * 新增：`src/core/workspace-profile-logic.mjs`、`src/core/schema-workspace-specs.mjs`、`src/core/workspace-command-handlers.mjs`、`public/console-workspace-ui.js`、`test/workspace-profile.test.mjs`
  * 修改：`src/core/stage-initial-state.mjs`、`src/core/command-schema.mjs`、`src/core/stage-store-handlers.mjs`、`src/core/layout-dock-logic.mjs`、`src/electron/main.mjs`（`data/workspace-profiles.json` 讀寫持久化）、`public/console.html`、`public/console.js`、`FEATURES.md`
* **驗收標準（Acceptance Criteria）：**
  - [ ] `state.workspace` 納入單一狀態樹並持久化至 `data/workspace-profiles.json`（舊版無此檔時平滑建立 4 套出廠預設）。
  - [ ] `UI_PROFILE_SELECT`、`UI_PROFILE_UPDATE`、`UI_PROFILE_RESET` 納入 CommandBus 與 `GET /api/ai/schema`（AI 同源可控）。
  - [ ] 啟動 4 卡選擇器與「8 顆積木自訂彈窗」可正常切換、改名、勾選積木、勾選記住與還原出廠預設。
  - [ ] 單元測試驗證：PGM 播放中切換情境或積木，`state.pgm`、`state.dsk`、`state.rundown` 零變動。
  - [ ] `npm test`（含單檔 `< 400` 行、0-DOM 護欄與 `feature-registry.test.mjs`）Exit Code = 0。

---

### 🎫 Ticket 02: 備課／演出雙模式秒切、單軌直出與超大 `▶ 下一個 (Next)` (Phase 2)
* **交付價值（What to build）：**
  * 頂部中央提供醒目的 `[ ✏️ 備課 | 🎬 演出 ]` 雙態秒切開關（支援快捷鍵 `Ctrl+Shift+M`）。
  * **演出模式（Live）：** 徹底隱藏流程與素材卡上的 `✏️`、`🗑️`、`⭐`、`＋ 加入`、`清空`、常用格 `×`，並鎖定流程拖曳與雙擊誤觸；流程改為緊湊單行列表並清楚高亮 Current / Next。
  * **單軌直出模式（`dualDeck = false`，①②③ 預設）：** 隱藏 PVW 監視器與中央 CUT 欄，PGM 監視器自動撐滿寬度；演出模式下**單擊流程項目即直接切上舞台**，監視器下方提供一顆**超大 `▶ 下一個（Next）`** 順播鍵（走 `RUNDOWN_NEXT` 指令，到達末項夾限不循環）。
  * **備課模式（Prep）：** 完整恢復新增、匯入、排序、改名、刪除與常用格編輯；雙軌模式（`dualDeck = true`）維持單擊進 PVW、放大版 `CUT (Space)` 推上 PGM。
* **前置依賴（Blocked by）：** Ticket 01
* **指派特遣（Assigned Agent）：** Antigravity (首席架構師)
* **核心影響檔案：**
  * 修改：`src/core/workspace-profile-logic.mjs`、`src/core/schema-workspace-specs.mjs`、`src/core/workspace-command-handlers.mjs`、`public/console-workspace-ui.js`、`public/console-rundown-ui.js`、`public/console-shotbox.js`、`public/console.html`、`public/console.js`、`public/console.css`、`test/workspace-profile.test.mjs`、`FEATURES.md`
* **驗收標準（Acceptance Criteria）：**
  - [ ] `UI_WORK_MODE_SET` 與 `RUNDOWN_NEXT` 納入 CommandBus 與 AI Schema，且單測驗證 `RUNDOWN_NEXT` 依序推進 `0 -> n-1` 並於末項回傳 `atEnd: true`。
  - [ ] 切至 `workMode: 'live'` 後，畫面上所有編輯／刪除／清空按鈕完全隱藏，無法誤觸刪除或拖曳。
  - [ ] 單軌模式下單擊流程項目直接觸發 `DECK_LOAD_SLOT(target: 'pgm')`，點擊超大 `▶ 下一個` 準確推進下一項；勾選 `dualDeck` 後即時恢復 PVW ⇄ CUT ⇄ PGM 且不中斷 PGM。
  - [ ] `npm test` Exit Code = 0。

---

### 🎫 Ticket 03: 深／淺雙主題暗房系統、頂部三段瘦身與常駐 DSK 4 軌迷你控台 (Phase 3)
* **交付價值（What to build）：**
  * 建立完整深色暗房主題（`data-theme="dark"`，④ 視聽導播預設）與柔和淺色主題（`data-theme="light"`，①②③ 預設，非刺眼純白），支援手動覆寫並同步套用至獨立彈出視窗（`↗`）。
  * 貫徹嚴格色彩語意：綠＝PVW 安全預備、紅＝PGM On-Air / 緊急黑屏救場、琥珀黃＝降音 / 暫停 / 載入。
  * **頂部工具列三段瘦身：** 左側精簡環境狀態燈（移除超長教學贅字）、中央 `[✏️ 備課 | 🎬 演出]`、右側獨立高對比**現場救命組**（`🗣️ 降音`、`🔇 靜音`、高對比紅色 `⬛ 黑屏救場`）＋ 單一 `⚙️` 系統抽屜（整合主題切換、字體縮放、排版歸位、Tailscale、AI 埠、遙測、🩺 黑盒子、🔄 更新）；放大雙軌中央 `CUT (Space)` 熱區。
  * **常駐 DSK 4 軌迷你控台：** 當 `dskOverlay` 積木開啟時，主畫面常駐精簡 4 軌狀態條（DSK1 字幕 / DSK2 角標 / CLK 時間 / TMR 倒數），即時顯示倒數秒數與一鍵 `-1m / +1m / 暫停 / ON AIR / 全滅`，點「編輯」才展開完整 DSK 工作台；若 DSK 正在輸出時使用者關閉 `dskOverlay` 積木，頂部自動保留紅色 `⏱️ DSK 輸出中` 警告徽章防遺忘。
* **前置依賴（Blocked by）：** Ticket 02
* **指派特遣（Assigned Agent）：** Antigravity (首席架構師) ＋ 2 號 Aura (前端美學協助暗房配色與版面打磨)
* **核心影響檔案：**
  * 新增：`public/theme-tokens.css`、`public/console-dsk-minibar.js`
  * 修改：`src/core/schema-workspace-specs.mjs`、`src/core/workspace-command-handlers.mjs`、`public/console.html`、`public/console.css`、`public/console-display-ui.js`、`public/console-dsk-ui.js`、`public/console-layout-dock.js`、`src/electron/window-coordinator.mjs`（彈出窗主題同步）、`FEATURES.md`
* **驗收標準（Acceptance Criteria）：**
  - [ ] `UI_THEME_SET` 納入 CommandBus，切換情境自動套用預設深／淺主題，手動切換可覆寫並同步至所有 `↗` 彈出視窗。
  - [ ] 頂部列無長串教學贅字；`⬛ 黑屏救場` 與 `⚙️` 抽屜具明確視覺區隔與高對比色彩。
  - [ ] 常駐 DSK 迷你條可免切分頁即時檢視倒數秒數並操作 `-1m / +1m / 暫停 / ON AIR / 全滅`；隱藏 `dskOverlay` 時若任一軌 On-Air，頂部顯示紅色警告徽章。
  - [ ] 雙軌中央 `CUT (Space)` 按鈕明顯放大且移除緊貼的微小危險圖示。
  - [ ] `npm test` Exit Code = 0。

---

### 🎫 Ticket 04: 監視器情境播控條、素材縮圖、紅框警戒與 Live Reality E2E 終極驗收 (Phase 4)
* **交付價值（What to build）：**
  * **監視器情境播控條（Context Bar）：** 依當前播出媒體類型自動在監視器下方浮現高頻控制（PPT：上一頁/下一頁/頁碼/現場改字入口；影片/手抄稿：進度條/播放暫停/倍速/A-B 區間；PDF/Word：翻頁/整頁滿寬切換/縮放歸 100%；字卡：上/下頁與頁碼），80% 現場操作免切換下方分頁。
  * **素材庫視覺升級與介面衛生：** 素材庫圖片／投影片卡片補上縮圖預覽；常用 6 格切換至 `直上 PGM` 時整區加上紅色警戒外框與 `Ctrl+1~6` 提示；徹底移除外露工程除錯文字 `系統就緒，單一狀態板 (StateRev #1)`。
  * **Live Reality E2E 真機閉環 ＋ Guardian 紅隊對撞：** 完整覆蓋 4 大情境切換、深淺主題 `getComputedStyle` 差分、備課/演出按鈕可見性、單軌 Next 實機播控與全情境實體截圖親驗。
* **前置依賴（Blocked by）：** Ticket 03
* **指派特遣（Assigned Agent）：** Antigravity (首席架構師) ＋ 1 號 Guardian (紅隊考卷對撞)
* **核心影響檔案：**
  * 新增：`public/console-context-bar.js`、`test/e2e-workspace-profiles.test.mjs`
  * 修改：`public/console.html`、`public/console.js`、`public/console-shotbox.js`、`public/console.css`、`FEATURES.md`、`PROJECT_BLUEPRINT.md`、`DEVLOG.md`
* **驗收標準（Acceptance Criteria）：**
  - [ ] 切換播放 PPT、影片、PDF、字卡、大慈恩網頁時，監視器情境播控條自動切換對應控制項且操作真實生效。
  - [ ] 素材庫圖片素材正確顯示預覽縮圖（斷圖有友善 fallback）；常用 6 格切 `直上 PGM` 時整區轉紅框警戒；畫面無 `StateRev #` 工程字樣外露。
  - [ ] `test/e2e-workspace-profiles.test.mjs` 併入 `npm test` 並通過 Live Reality E2E 四重硬鎖：4 大情境切換無報錯、深/淺色 `getComputedStyle` 背景色 Δ ≠ 0、演出模式隱藏編輯/刪除鈕、單軌 Next 真實推動 PGM、零水平溢位、實體截圖經 `read_file` 視覺親驗無遮擋。
  - [ ] `npm test` 整套測試 100% 綠燈（Exit Code = 0），`FEATURES.md` 與 `DEVLOG.md` 同步完成。
