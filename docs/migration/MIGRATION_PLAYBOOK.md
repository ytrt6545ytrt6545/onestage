# OneStage（壹舞台）舊專案無損移植總憲章 (Migration Playbook v1.0)

> **給所有接手 AI（Gemini / Claude / GPT / OpenCode）的最高施工鐵律：**  
> 在動手修改任何一行程式碼前，**必須完整讀完本文件與 `docs/migration/TICKETS.md`**。  
> 本專案正在將兩代歷經數十輪實戰調校的成熟資產（`d:\AI-made\projects\ppt-stage-deck` 與 `d:\AI-made\projects\amrtf-desk`）無損移植至 **OneStage 單一合成畫布 ＋ AI-Native 單一狀態樹架構**。

---

## 一、 核心教訓與三大絕對禁令 (Three Iron Prohibitions)

過去移植失敗的唯一根源，是**把「架構升級」做成了「憑 AI 印象摘要重寫（Rewrite）」**，導致舊專案千錘百鍊的防坑細節（色票、時序鎖、提前煞車、雙向防呆、事件鏈）大量流失，陷入無止盡的「重踩舊坑 ➔ 補丁疊補丁」。

任何接手 AI 必須嚴格遵守以下三大禁令：

1. **🚫 禁令一：嚴禁憑直覺重寫舊版實戰內核（No-Rewrite Law）**
   - 凡涉及外部網站 DOM／CSS／音訊（大慈恩、廣論、YouTube）、排版演算法（字卡分頁）、資產解析（字型／圖片持久化）、顯示器拓撲或更新校驗，**必須對照規格書標註的舊專案原始碼行號 1:1 搬移封裝為「卡匣（Cartridge）」**。
   - 除非規格書（Parity Spec）明文標註「長官已核准變更」（例如：大慈恩 `fontScale` 上限擴展至 `3.0`），否則**舊版有的防呆、色票、延遲參數與互動約束一律 100% 保留，沒比對到就不准自己發明**。
2. **🚫 禁令二：嚴禁「壓縮單行麵條碼」規避 `< 400` 行硬鎖（No Code-Golfing Law）**
   - `src/` 與 `public/` 所有檔案嚴格 `< 400` 行，且 `test/core-and-guard.test.mjs` 已實裝**單行分號密度與單行長度防作弊硬鎖**。
   - 檔案逼近 320 行時，**唯一合法做法是「按職責拆分子模組」或「抽離 Domain Slice」**，嚴禁把多行 `if / for / try-catch` 硬擠成單行欺騙測試。
3. **🚫 禁令三：嚴禁只跑純邏輯單元測試就宣稱完工（No Blind Handover Law）**
   - `test/core-and-guard.test.mjs` 只驗證 0-DOM 邏輯與靜態護欄，**不等於真機功能正常**。
   - 每張工單完工交付前，AI **必須依下方第三節「四大類別專屬真機驗收標準」親自執行真機／整合閉環驗證**，親眼檢視狀態差分或 `read_file` 檢視舞台截圖無誤後，方可打勾工單。

---

## 二、 標準三層移植架構：Slice ＋ Thin Adapter ＋ 1:1 Cartridge

```text
[第一性原則 UI (public/)]  ⇄  [AI 原生控制 HTTP 127.0.0.1:8892]
                    \              /
          1. 領域切片層 (src/slices/<domain>/)
             - schema.mjs   (強型別指令定義，自動匯入 CommandBus & AI Schema)
             - handlers.mjs (0-DOM 純狀態轉移，掛入 StageStore)
             - effects.mjs  (Electron 主進程副作用分派，解壓 main.mjs)
                    |
          2. 薄轉接層 (Thin Adapter, 如 web-deck-media-bridge.mjs)
             - 零業務猜測！只負責將 Effect 轉為卡匣方法呼叫，並將快照寫回 StageStore
                    |
          3. 1:1 實戰卡匣層 (src/cartridges/<domain>/)
             - 原封保留舊專案調校成果，按職責拆為 120~240 行乾淨子檔
             - 網頁類卡匣於 dom-ready 僅初始化單例一次 (如 window.__OS_AMRTF__)，
               後續操作僅呼叫單例方法，嚴禁每次按鈕整包腳本字串重複注入！
```

### AI 原生同源對等鐵律（AI Dual-Sync Law）
每移植一項功能，必須同時滿足：
1. **AI 可感知**：相關狀態完整反映於 `StageStore`（可由 `GET http://127.0.0.1:8892/api/ai/state` 讀取）。
2. **AI 可控制**：所有 UI 操作皆走 `CommandBus` 指令（自動暴露於 `GET http://127.0.0.1:8892/api/ai/schema`，可由 `POST /api/ai/dispatch` 對等觸發）。
3. **功能表同步**：完工時同步更新根目錄 `FEATURES.md`。

---

## 三、 四大功能類別專屬真機驗收標準 (Category-Specific DoD)

不同類型的卡匣性質完全不同，接手 AI 必須按該工單所屬類別執行對應的驗收閉環：

### 類別 A｜外部網頁／串流互動類（工單 `T-02` 大慈恩、`T-03` 廣論／YouTube）
- **必驗項目**：
  1. **單例常駐驗證**：重複調整字級／主題 10 次，頁面內不重複綁定 `audio` 監聽器、不重跑初始化。
  2. **時間軸與狀態轉移矩陣真機實測**（透過 Electron 實例或 `8892` API）：
     - 載入頁面 ➔ 驗證 16:9 滿版無黑邊與原站色票；
     - 放大字級至 `3.0` ➔ 驗證當前句子仍在畫面中央安全區；
     - 啟動 A-B 區間播放（勾選循環）➔ **中途按暫停 ➔ 再按繼續播放** ➔ 驗證 `currentTime`、`.lrc-highlight` 高亮句索引與 `scrollY` 皆持續推進（**絕不卡死在起點句**）；
     - 播放跨越訖點 `endSec - 0.25s` ➔ 驗證自動跳回 `startSec` 循環續播（不誤殺計時器）；取消循環後跨越訖點 ➔ 驗證精準急煞停音；
     - `DECK_CUT` 切離 PGM ➔ 驗證舊槽立即靜音暫停不偷跑秒。
  3. **視覺存證**：擷取舞台截圖並以 `read_file` 親眼確認色票、字級、高亮底色與無水平捲軸溢位。

### 類別 B｜畫布視覺與資產持久化類（工單 `T-04` 字卡進階排版、`T-05` DSK 自訂背景／字型資產）
- **必驗項目**：
  1. **0-DOM 排版／解析單元測試**：驗證中英文寬度估算、標點斷句、SRT/LRC 時間軸對位、字型檔名解析與破損檔案防護。
  2. **隔離持久化驗證**：上傳之自訂背景圖／字型必須隔離複製至 `data/` 目錄，模擬重啟 Store 後資產清單與套用狀態 100% 還原不掉失。
  3. **同源等比視覺存證**：啟動真機渲染至 PVW 與 PGM `CUT` 上舞台，擷取舞台快照並 `read_file` 親眼確認排版置中／換行零裁切、自訂背景與字型真實生效（`naturalWidth > 0`、非空白像素）。

### 類別 C｜系統硬體與顯示器拓撲類（工單 `T-06` 虛擬螢幕管理 `virtual-display`）
- **⚠️ 跨架構防毒特別硬鎖**：OneStage 嚴禁任何 `.ps1` / `.bat` / `.cmd` / `.vbs` 檔案！移植舊版 `virtual-display-manager.mjs` 時，**嚴禁搬入 PowerShell 腳本**，所有顯示器查詢與驅動啟停必須改走 Electron `screen` API、`src/native/win32.mjs`（Koffi Win32 API）或 `child_process.execFile` 直接呼叫系統原生執行檔。
- **必驗項目**：
  1. **拓撲狀態機測試**：完整覆蓋「單螢幕 PiP 安全對角座標」、「實體雙螢幕」、「虛擬副螢幕啟用中」三種拓撲推導與 DPI 縮放邊界。
  2. **無驅動安全降級真機測試**：在未安裝虛擬顯示器驅動或無管理員權限環境下觸發查詢／啟用，必須回傳結構化友善狀態碼，**主進程 0 未捕獲例外、舞台不閃退**。

### 類別 D｜生命週期與網路發布類（工單 `T-07` 自動更新 `updater`）
- **必驗項目**：
  1. **語意版本與白名單覆蓋測試**：1:1 驗證 `compareSemver` 與 `shouldCopyInZip`（確保更新時**絕不覆蓋使用者 `data/` 素材庫、流程表與偏好設定**！）。
  2. **本地模擬更新伺服器閉環測試（Local HTTP Fixture）**：於測試中起一個本地臨時 HTTP Server 提供假 Release JSON 與測試 ZIP，實測「檢查新版本 ➔ 下載校驗 ➔ 解壓白名單保護」全流程，以及「斷網／404／超時 3 秒靜默容錯不阻塞導播台啟動」。

---

## 四、 跨 AI 斷點續傳接力 SOP (Handover Protocol)

每次新對話或新 AI 接手時，請嚴格依以下 6 步執行**單一工單**（做完一張穩穩落鎖，再接下一張）：

1. **讀檔定位**：讀取本憲章 `MIGRATION_PLAYBOOK.md` 與 `TICKETS.md`，找到第一張狀態為 `[ ] 待執行` 的工單。
2. **核對原碼**：打開工單指定的 `specs/*.md`（若該工單尚未有獨立 spec 檔，先依工單內標註的舊專案檔案與行號讀完舊版原碼，列出核對點）。
3. **乾淨實作**：依「Slice ＋ Thin Adapter ＋ Cartridge」架構實作，單檔控制在 `< 320` 行（硬上限 `< 400` 行，零單行壓縮）。
4. **雙軌測試**：
   - 執行 `node --test --test-isolation=none test/core-and-guard.test.mjs`（加上該工單新增的專屬 `test/*.test.mjs`）確保 Exit Code 0；
   - 執行本憲章第三節對應類別（A / B / C / D）的真機／整合閉環驗證。
5. **同步文件**：更新 `FEATURES.md`（若有使用者／AI 可見能力補強）及將 `TICKETS.md` 該工單改為 `[x] 已完成`（填上完成日期、驗證證據與新增檔案清單）。
6. **Git 獨立落鎖**：在 `d:\AI-made\projects\onestage` 執行 `git status` 確認無垃圾暫存檔後，提交獨立 Commit（格式：`feat(migration): complete <Ticket-ID> <簡述>`），確保隨時中斷皆可無損接續。
