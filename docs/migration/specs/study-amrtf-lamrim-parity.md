# 卡匣 1（T-02 & T-03）：大慈恩 12 系列 ＋ 廣論查播／智慧網址 1:1 黃金行為核對表

> **所屬驗收類別**：類別 A（外部網頁／串流互動類）  
> **對應工單**：`T-02`（大慈恩常駐卡匣化）、`T-03`（廣論查播／智慧網址／YouTube 卡匣化）  
> **舊專案權威祖源（實作時必須打開對照，禁止憑印象改寫）**：
> 1. `d:\AI-made\projects\ppt-stage-deck\src\core\amrtf-native-controller.mjs`
> 2. `d:\AI-made\projects\amrtf-desk\dist\AMRTF-Desk-Portable\src\injected\amrtf-runtime.js`
> 3. `d:\AI-made\projects\ppt-stage-deck\src\core\web-stage-controller.mjs`
> 4. `d:\AI-made\projects\ppt-stage-deck\src\core\lamrim-query-bridge.mjs`

---

## 一、 已拍板之架構與規格邊界（長官裁定）

1. **常駐單例卡匣架構（取代字串拼接重複注入）**：
   - 建立 `src/cartridges/amrtf/`（拆分為 `amrtf-clean-style.mjs`、`amrtf-scroll-lrc.mjs`、`amrtf-interval.mjs`、`amrtf-runtime-entry.mjs`，每檔 `< 220` 行）。
   - 於網頁 `dom-ready` 時僅初始化一次 `window.__OS_AMRTF__` 常駐控制器；後續 `AMRTF_SET_PREFS`、`AMRTF_INTERVAL`、`MEDIA_CONTROL` 皆只呼叫 `window.__OS_AMRTF__.<method>(payload)`，**嚴禁每次調字級或切主題就重新綁定事件或重建計時器**。
2. **唯一核准擴展規格 —— 字級範圍 `0.7 ~ 3.0`（長官拍板保留 `3.0`）**：
   - `fontScale`：範圍 **`0.7 ~ 3.0`**，預設 **`1.2`**，步進 **`0.1`**，計算公式維持 `fontVw = ((Math.round(28 * fontScale) / 1920) * 100).toFixed(4)`，且大慈恩網頁之 Electron `webContents.setZoomFactor` 固定鎖死為 **`1.0`**（與主控台監視器 `字− / 字＋` 統一走 `AMRTF_SET_PREFS`，絕不混用 `WEB_ZOOM`）。
   - **高倍字級捲動同步規則**：因 `fontScale` 達 `3.0` 時單段高度膨脹 3 倍，官網 `startAutoScroll` 以 `a.mvt` 大段落頭尾做粗略線性內插會產生 50 秒以上畫面偏移；故採用**「以當前 `.lrc-highlight` 高亮句（無高亮時 fallback 至 `<= curTime + 0.25s` 之最近 `span.lrc / span.seek-to`）為錨點的安全區平滑跟隨」**，並嚴格遵守下方第三節之「不卡字幕狀態轉移矩陣」。

---

## 二、 大慈恩（AMRTF）1:1 舊版原碼映射與必守核對項（`T-02`）

| 編號 | 功能／防坑項目 | 舊版原碼精確出處 | 1:1 必守行為契約 |
| :--- | :--- | :--- | :--- |
| **A-01** | **16:9 零黑邊視窗與滿寬容器淨化** | `amrtf-native-controller.mjs` L1440–L1515 | `BrowserWindow` 必須 `useContentSize: true, resizable: true`；CSS 強制 25+ 個外層容器（`#page, .ast-container, .elementor-container, .oew-tabs, .reading-content` 等）`width: 100% !important; max-width: 100% !important`，子元素 `p, li, div, span` `font-size: inherit !important`；隱藏導覽列、Cookie、回頂端浮動鈕與捲軸。 |
| **A-02** | **100% 原站色票與四色經文保留** | 原站 `amrtf.org` CSS ＋ `amrtf-native-controller.mjs` L1491–L1505 | 主題色票鎖定：`warm` (`#f4efe5` / 字 `#0f0f0f`)、`dark` (`#2d2a25` / 字 `#dddddd`)、`light` (`#ffffff` / 字 `#0f0f0f`)，並同步切換 `document.body.classList.toggle('amec_theme', theme !== 'dark')`。**語音高亮開啟時，嚴禁以 `!important` 覆蓋 `.scripture-yu-green`、`miao-blue`、`ba-red`、`jha-brown`、`.lrc-highlight`、`.note-highlight` 與 `a` 原生配色**！僅在 `speechMode: false` 時將高亮背景設為 `transparent`。 |
| **A-03** | **暫態 Alert 靜默吸收與 Resizer 廢除** | `amrtf-runtime.js` L14–L23；`amrtf-native-controller.mjs` L925–L935 | 攔截含 `準備中 / 首播期間 / 無播稿` 之 `window.alert` 防模態彈窗卡死舞台；`Object.defineProperty` 鎖死 `refresh_main_player_resizer` 為空函式防縮放抖動。 |
| **A-04** | **全文字 vs 全影像（YouTube 純淨無浮水印）** | `amrtf-native-controller.mjs` L81–L170, L1328–L1435 | `showVideoFrame: false` 時將 `#main_player` 移至 `left: -200vw`（保留 100vw×100vh 供 YouTube IFrame API 正常放音不休眠）；`showVideoFrame: true` 時滿版 `100vw × 100vh` 置頂且對 YouTube iframe 內注入 `MutationObserver` 隱藏標題列、控制列、推薦影片與浮水印。**「設為預設」時，純音檔講次不得把使用者原本的 `showVideoFrame: true` 偏好洗成 `false`**。 |
| **A-05** | **黃金段落擷取（零重複秒數）** | `amrtf-runtime.js` L66–L105；`amrtf-native-controller.mjs` L988–L1015 | 僅掃描 `span.seek-to[data-time], a.mvt[data-time], a.mvt-seekto[data-time], a.mvt[data-t]`（嚴格排除逐句 `span.lrc` 防碎秒），包含 `00:00 (起點)` 與距尾段 `>= 3s` 之 `(終點)`，整數秒去重並排序；UI 下拉選單直接使用 `marker.label`，不重複拼接時間字串。 |
| **A-06** | **A-B 起訖下拉選單 1:1 雙向互鎖** | `amrtf-desk/src/desk/desk.js` L146–L215 | 1. 選起點 A 時：所有 `<= A` 的訖點 B 選項 `disabled = true`，若當前 `B <= A` 自動推至下一個合法選項；<br>2. 起點 A 的最後一個選項永遠 `disabled = true`（保留至少一段給 B），且所有 `>= B` 的起點 A 選項 `disabled = true`；<br>3. 450ms 遙測輪詢刷新時，若講次網址與標記集未變，**絕對保留使用者已選好的 A/B 值，不得重置歸零**。 |
| **A-07** | **A-B 區間精準急煞（-0.25s）與無縫循環** | `amrtf-native-controller.mjs` L1018–L1056, L2270–L2318 | 20ms 高頻輪詢，煞車門檻 `threshold = Math.max(startSec + 0.5, endSec - 0.25)`（防吃進下一段首字音）：<br>- `loop: false`：抵達門檻立即暫停、`currentTime = endSec`、啟動 `800ms` `isIntervalStoppedJustNow` 防回彈鎖；<br>- `loop: true`：設 `650ms` `lastLoopAt` 防抖鎖，抵達門檻直接精準 `seek(startSec) + play() + resyncScrollAndLrc(startSec)`，**且 `audio` 暫態 `pause` 事件絕不可清除區間輪詢計時器**；<br>- 支援播放中途即時勾選／取消「循環」（`action: 'set_loop'`）不中斷當前播放。 |
| **A-08** | **12 系列 4 合 1 清單與 1.5s 快速 404 預檢** | `amrtf-series-catalog.mjs`、`amrtf-lesson-logic.mjs`、`amrtf-page-check.mjs` | 完整保留「前往講次跳卷黃底高光、關鍵字搜尋（上限 60 筆）、最新 10 講 Chips、全卷手風琴」、《功德花海》子作品下拉切換、以及送出前 `1500ms` HEAD 404/410 預檢（網路超時／離線自動放行不誤擋）；`WEB_OPEN` 採 `waitDomReady(2200ms)` 與 `Promise.all` 平行取擷取源，確保開講反應迅速。 |

---

## 三、 大慈恩「音訊 ✕ 高亮字幕 ✕ 自動捲動」不卡死狀態轉移矩陣（`T-02` 必測核心）

實作 `amrtf-scroll-lrc.mjs` 與 `amrtf-interval.mjs` 時，必須逐條驗證以下 6 個狀態轉移零衝突：

1. **【起播 / 區間起播】**：觸發原生播放 ➔ 立即點亮對應秒數 `.lrc-highlight`（呼叫 `startLrcHighlight(sec)`）➔ 立即對齊捲動至安全區（模式 1 持續捲動錨點 `42%`、安全區 `28%~58%`；模式 2 區段捲動錨點 `20%`、安全區 `12%~82%`；模式 0 不自動捲動）。
2. **【播放中途按暫停（含區間播放中按暫停）】**：`audio.pause()` ➔ 停止 `jQuery('html,body')` 動畫與捲動計時器；**若區間處於 `active` 狀態，保留區間設定與 `loop` 旗標不丟失**。
3. **【暫停後再按播放（最易踩坑點！）】**：
   - **嚴禁在 `pause` / `seeked` 掛載無條件的 `setTimeout(freezeScroll, 60/180)` 去清除已恢復播放的 `lrcTimer / lrcNextTimer`！** `freezeScroll` 清除字幕計時器前必須檢查 `if (!audio.paused && !audio.ended && !isIntervalStoppedJustNow) return;`。
   - 恢復播放瞬間與每 `250ms` 巡檢哨兵皆檢查：若 `speechMode === true` 且當前無 `.lrc-highlight`、或現有 `.lrc-highlight` 之 `data-e < currentTime - 0.15`（官網接力鏈斷裂），**立即自動呼叫 `startLrcHighlight(currentTime)` 接續點亮**，確保字幕與捲動 100% 同步前進！
4. **【播放中或暫停中連按 `字+ / 字-` 至 `3.0`】**：僅更新 `<style>` 內 CSS 變數／字級規則，**不重綁事件、不重啟區間計時器**，並在樣式生效當幀以 `instant: true` 重新將當前句子置中對齊。
5. **【區間循環跨越訖點】**：`cur >= endSec - 0.25` 且 `loop === true` ➔ `650ms` 防抖鎖生效 ➔ `currentTime = startSec` ➔ 清除舊段殘留 `.lrc-highlight`、立即點亮 `startSec` 句並 `instant: true` 捲回起點句位置。
6. **【CUT 切離 PGM 或載入新講】**：非 PGM 槽位由 `syncActiveAudioGuard` 強制 `pause() + muted = true`，背景零漏音、零跑秒。

---

## 四、 廣論查播／智慧網址／通用網頁 1:1 核對項（`T-03`）

| 編號 | 功能／防坑項目 | 舊版原碼精確出處 | 1:1 必守行為契約 |
| :--- | :--- | :--- | :--- |
| **L-01** | **7 大課程頁行／原文／音檔三模式查播** | `lamrim-query-bridge.mjs` L14–L475；現有 `lamrim-query-service.mjs` | 隱藏輔助視窗自動化查播：原文多候選清單正確解析 `/第\s*(\d+)\s*頁/`、生成按鈕可見性檢查（排除隱藏 DOM）、正確擷取 `lamrim.xyz` / `lamrimlink` / `bwmonastery` 結果網址並支援跨音檔起訖分秒。 |
| **L-02** | **`lamrimlink`（含 `edition-player`）與 `lamrim.xyz` 字級控制** | `web-stage-controller.mjs` L680–L760；`study-prefs-logic.mjs` | `isLamrimUrl` 涵蓋 `lamrim.xyz`、`lamrimlink`、`edition-player`；預設字級為 `'large'`；`lamrimlink` 字級基準點 `cur = 0` 並具備 DOM 未就緒時 12 次重試機制，支援 `小 / 中 / 大` 與 `±1` 微調。 |
| **L-03** | **同頁 `#hash` 換段重載防呆** | `web-stage-controller.mjs` L560–L585；`web-deck-driver.mjs` | 當新舊 URL 僅 `#hash` 不同時，強制觸發頁面跳轉／重載同步並等待就緒，防止瀏覽器忽略同頁 hash 導致段落未切換。 |
| **L-04** | **PVW 預熱防偷播護欄（Warm Guard）与 CUT 自播開關** | `web-stage-controller.mjs` L593–L655 | 網頁載入至 PVW 時預設安裝靜音防自播護欄（攔截網頁自動播放偷出聲）；當使用者於 PVW 主動按播放，或勾選「CUT 自播」並執行 `DECK_CUT` 切上 PGM 時，自動解除護欄並播放。 |
| **L-05** | **MediaElementJS 固定定位播放鈕點火與 reCAPTCHA 封鎖** | `study-scripts-builder.mjs`、`session-policies.mjs` | 點擊原生播放鈕時不得因 `.mejs-container` 為 `position: fixed`（`offsetParent === null`）而誤判隱藏跳過；Session 層維持 reCAPTCHA 請求封鎖防背景驗證遮擋舞台。 |
| **L-06** | **整批多行網址課表解析（`WEB_PARSE_ADD`）** | `web-cue-parser.mjs` L1–L280 | 支援貼上單一網址或整段多行課表文字，自動識別大慈恩講次網址（反解系列與講號套用 `amrtfPrefs`）、廣論網址、YouTube 網址與一般網頁，批次入列或直上槽位。 |
