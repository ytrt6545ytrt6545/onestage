# OneStage（壹舞台）功能總表 (FEATURES)

> 本文件以白話整理 OneStage 目前已完成的全部功能與操作方式。  
> 欲查看與程式碼 100% 即時同步的自動功能清單，亦可開啟主控台底部 **「🤖 AI / 功能表」** 頁籤，或存取 `http://127.0.0.1:8892/api/ai/schema`。

---

## 1. 🎬 舞台輸出與雙軌播控（PVW / CUT / PGM）
- **單一純淨合成舞台**：所有 PPT、PDF、Word、影片、圖片、內嵌網頁與頂層 DSK 全部合成在唯一舞台視窗，零視窗互搶。
- **單／雙螢幕智慧切換**：接上第二螢幕自動全螢幕輸出；單螢幕預設隱藏，點頂部 **「📺 舞台: 開／關」** 即可開關（方便 Zoom 視窗分享）。
- **虛擬螢幕與顯示拓撲管理**：頂部狀態膠囊即時顯示當前螢幕環境（實體副螢幕就緒／虛擬螢幕運作中／待命／單螢幕），並可一鍵啟停虛擬螢幕、切換舞台輸出目標（自動／副螢幕／主螢幕 PiP）。有實體副螢幕時拒絕停用虛擬螢幕；無管理員權限或未安裝驅動時給友善提示、不崩潰。全程零腳本（僅 Win32 原生列舉與 `pnputil.exe`）。AI 可用 `DISPLAY_TOPOLOGY`／`DISPLAY_VIRTUAL_ENABLE`／`DISPLAY_VIRTUAL_DISABLE`／`DISPLAY_SET_TARGET` 對等操控，狀態見 `state.displayTopology`。
- **自動更新與使用者資料白名單保護（T-07）**：1:1 移植舊專案 `updater.mjs` 的 semver 比對、Release／package.json 雙來源檢查與 Git／ZIP 雙軌更新。純邏輯在 `src/core/updater-logic.mjs`（0-DOM；`shouldCopyInZip` 絕對保護 `data/`、`.env`、`logs/`、`models/`、`node_modules/`、`.git/`，並擋 `..`／磁碟機代號路徑），ZIP 以純 Node.js Buffer+zlib 解壓（`src/cartridges/updater/zip-reader.mjs`，驗 CRC32、拒 zip-slip／加密／ZIP64），先解到暫存再依白名單覆蓋，任一步失敗不動正式檔；斷網／500／逾時一律靜默降級（`ok:false`，不拋錯、不卡啟動）。端點可由 `ONESTAGE_UPDATE_ENDPOINT`／`ONESTAGE_UPDATE_REPO`／`ONESTAGE_UPDATE_ROOT`／`ONESTAGE_UPDATE_TIMEOUT_MS` 注入。CommandBus：`UPDATER_CHECK`（`force`、`offline`）、`UPDATER_APPLY`；結果同步 `state.updater`（status／currentVersion／latestVersion／hasUpdate／needsRestart／message／error）。演出中（`pgm.type !== idle`）`UPDATER_APPLY` 回 `UPDATER_BUSY_ON_AIR` 且不下載任何東西；更新完成只標記 `needsRestart`，不自動重啟。主控台頂列低調按鈕 `#btn-updater`（🔄 版本／⬆ 新版／✅ 請重啟），啟動時不連網。
- **PVW 預監 ⇄ PGM 現場無縫切換**：中央大顆 **CUT** 按鈕 0ms 無縫交換預覽與現場畫面。
- **緊急全黑遮罩**：頂部 **「⬛ 黑屏」** 一鍵蓋黑／解除黑屏。
- **影片播放控制**：支援播放／暫停、拖曳時間軸進度條（CUT 切上舞台自動續播）。
- **虛擬紅點雷射筆**：開啟 PGM **「🔴 雷射筆」** 後，滑鼠在 PGM 預覽畫面移動，大舞台對應位置即時顯示紅點指點。
- **檔案開啟中即時提示**：點擊開啟／載入檔案時，狀態列亮黃提示並於對應監視器顯示旋轉讀取遮罩，不怕誤以為沒按到。

---

## 2. 📋 課程流程、永久素材庫與「常用」6 格
- **課程流程（Rundown）**：
  - 支援一鍵 **「＋ 加入」** 選檔，或直接從 Windows 檔案總管 **拖曳多檔** 進來，自動判別 PPT／PDF／Word／影片／圖片／音訊。
  - 支援上下拖曳排序、雙擊直接上 PGM、一鍵 **⭐ 存永久素材庫**、**✏️ 改名（不動硬碟原檔名）**、**🗑️ 移出流程**、一鍵清空，並自動持久化至 `data/rundown.json`。
- **永久素材庫（跨場次保存）**：
  - 匯入本機檔案時自動隔離複製至 `data/library/files/`，原檔搬移或刪除也不遺失。
  - 支援分類篩選（全部／圖卡／影片／音訊／文件／文字網頁）、即時搜尋、**✏️ 改名（不動原檔名）**。
  - 支援滑鼠直接拖曳至 **課程流程**、**常用 6 格** 或 **PVW／PGM 監視器**。
- **常用 6 格（快捷盤）**：
  - 直接用滑鼠從 **課程流程** 或 **素材庫**（甚至電腦檔案）拖入任一格，已有項目時 **直接覆蓋**。
  - 支援 **[送 PVW | 直上 PGM]** 模式切換、**✎ 自訂短名（留空恢復原名，不動原檔名）**、**右鍵或按 `×` 移除**。
  - 支援鍵盤快捷鍵 `Ctrl+1~6`／`Alt+1~6`（畫面保持極簡不顯示快捷鍵文字）。
  - **純音檔背景放音**：點一下播背景音樂（不蓋掉舞台畫面），再點一下停音。

---

## 3. 📑 原生 PowerPoint 60fps 播控與 PPT 助手
- **雙槽原生 PPT 引擎**：透過零 PowerShell 原生 COM 驅動雙槽 PowerPoint（`deckA` / `deckB`），以 WGC 60fps 吸納進舞台，**100% 保留頁內逐點擊動畫與 VBA 巨集**（含 `.pptm` 時間計算／倒數巨集）。
- **監視器直控**：開啟 PVW／PGM **「👆 直控」** 後，直接點預覽畫面上的 PPT 按鈕或超連結即可觸發，不移動系統滑鼠。
- **PPT 助手頁籤**：
  - 匯出並預覽各頁投影片縮圖，一點直接跳頁。
  - **現場改字寫回**：直接讀取該頁所有文字框，現場修改研討時間、倒數分鐘數或題目並即時寫回刷新放映畫面。
  - 一鍵以原生 PowerPoint 開啟當前頁進階編輯。

---

## 4. 📄 PDF 與 Word 向量閱讀放大
- **零腳本 Word 轉 PDF**：原生 COM 靜默轉檔並快取（不改系統預設印表機、自動攔截密碼保護檔）。
- **三模式閱讀**：整頁（`fit-page`）／直式 A4 智慧滿寬上下分段含 15% 重疊（`fit-width`）／全滿版（`fit-full`）。
- **無損向量局部放大**：監視器內滾輪 **指哪放大哪（100%～400%）**、左鍵拖曳構圖、換頁自動歸 100%、`CUT` 完整保留構圖推送。

---

## 5. 📖 大慈恩 12 系列手抄稿與廣論範圍查播（第一性原則「上控下找」）
- **上方【現場播控與閱讀列】**（對準 PVW / PGM 網頁自動連動，100% 零外部 Chrome）：
  - **雙引擎統一播控（HTML5 `<audio>` ＋ YouTube `window.player` ＋ 廣論播放器）**：`⏪ -5s`、`▶ 播放/暫停`、`+5s ⏩`、進度條拖曳、即時時間顯示、倍速 `0.75x~1.5x`；`CUT` 切離自動暫停不跑秒、切回支援原位續播與 **CUT 自播開關**。
  - **大慈恩常駐單例卡匣（`src/cartridges/amrtf/`）**：每次頁面導航僅初始化一次 `window.__OS_AMRTF__`；字級 `0.7~3.0`（預設 `1.2`）、三色票、區間 `start/stop/set_loop` 皆為單例方法呼叫，反覆調整不重綁 audio 監聽；暫停續播保留區間計時器，循環 `650ms` 防抖跳回，播放中凍結捲動不清字幕計時器，`250ms` 哨兵補回遺失高亮。
  - **廣論／網頁常駐單例卡匣（`src/cartridges/lamrim/`）**：`window.__OS_LAMRIM__` 每次導航僅初始化一次；`lamrimlink` 放大／縮小文字與 `lamrim.xyz` 小中大字級、PVW 預熱靜音防偷播（Warm Guard，CUT／play 解除）、`position:fixed` 播放鈕點火、播控／遙測；同頁 `#hash` 換段等 in-page 導航後強制重載；YouTube embed 帶 Referer 並套用純淨去控制列 CSS，以 `#movie_player` 原生 API 播控。
  - **大慈恩純淨排版與閱讀微調**：自動隱藏官網導覽列、側邊欄、公告與捲軸；即時切換 **護眼／白底／深色**、`字−／字＋`（`vw` 等比同步）、**捲動（區段／持續／關）**、**語音高亮開關**、**📖 全文字（隱藏影片框）／🎬 全影像（YouTube iframe 無痕去控制列與浮水印）**、**黃金段落 A-B 區間播放（20ms 輪詢提早 0.25s 急煞）**、以及 **📌 設為預設**（純音檔不覆蓋 YouTube 全影像偏好）。
  - **廣論閱讀字級**：支援 `− / 小 / 中 / 大 / ＋`（適配 `lamrimlink` 與 `lamrim.xyz`）、同頁 `#hash` 換段自動重載防呆與 **`↗ 原站`** 獨立小窗；內建 **reCAPTCHA 自動封鎖** 防背景驗證干擾。
- **下方【查找區】子切換（2 倍寬操作空間）**：
  - **大慈恩 12 系列**：完整 **4 合 1「📋 清單」**（前往講次跳卷黃底高光、關鍵字搜尋上限 60 筆、最新 10 講快選 Chips、全部卷冊摺疊手風琴）、《功德花海》自動切換作品下拉選單、過期快取自動背景刷新、送出前 **404 頁面預檢**（斷網放行不誤擋）。
  - **廣論範圍查播 / 貼網址**：7 大課程支援 **頁行／原文（多候選自動頁碼配對）／音檔（含起訖分秒與跨檔）／貼網址（整批多行課表）**。

- **字卡進階排版與字幕分頁引擎（`text-deck-logic`，🔤 字卡頁籤）**：貼上長文字即以 **1920×1080 基準畫布智慧自動分頁**（中英文字寬估算、標點／換行斷句、句距 0.42× 字級，單頁不爆出畫面）；**4 款主題**（深黑高對比／暖黃護眼／宣紙白底／疊加主視覺）、字級 24~120、版寬 45~96%、行高、靠左／置中；**上／下頁（首尾夾限不循環）與直接跳頁**，改樣式自動重新分頁並保持閱讀位置；**匯入 .srt / .lrc**（逐條字幕成句並記錄時間打點）；**📌 設為預設**（隨 studyPrefs 隔離持久化，重啟後新字卡沿用）。舞台與 PVW／PGM 監看共用同一份渲染器（public/text-deck-renderer.js，1920×1080 等比縮放），主控台上／下頁鈕遇字卡自動改送 TEXT_PAGE。AI 指令：TEXT_LOAD / TEXT_PAGE / TEXT_STYLE / TEXT_IMPORT / TEXT_SAVE_DEFAULT，狀態見 pvw/pgm.textDeck。

---

## 6. 🎨 頂層疊加 DSK（時鐘／倒數／標題字卡）
- **純 Web + SVG 同源渲染**：舞台與 PGM 預覽 100% 等比同步，支援 **4 版式（膠囊／匾額／SVG 環形／全螢幕大倒數）**、**8 款一鍵版型**、**4 主題**、**5 美術背景**、**7 字型**。
- **倒數與字卡進階控制**：支援固定秒數、目標時刻（如 `19:30`，自動跨午夜換算）、歸零自動撤下、字卡隨 CUT 自動撤下，以及 **4 格最愛收藏** 持久化。
- **自訂背景圖／字型資產（🎨 DSK 頁籤「自訂素材」盒，cartridge `src/cartridges/dsk-assets`）**：匯入 PNG／JPG／WEBP 背景圖（魔術位元組驗證、≤20MB）與 TTF／OTF 字型（原生解析 name table 取字型名，≤60MB），一律**隔離複製**到 `data/dsk-assets/`（內容 hash 去重、原子寫入，重啟自動還原），不依賴原檔路徑；字型經 `FontFace` API 於舞台與主控台同源動態掛載（零 .ps1/.bat、零 powershell）。可一鍵套用到**時鐘／倒數／字卡**，背景圖套用時版式自動由 box 升為匾額，並可 ⭐ 存入倒數 4 格最愛；刪除資產時已套用處自動脫鉤回預設。另提供繁中 WebFont 目錄（線上 Google 後援離線清單）下載與本機已安裝字型掃描（純 Node 解析 Fonts 目錄，免 PowerShell）。圖檔／字型由 `/dsk-assets/*` 提供（防目錄穿越）。AI 指令：DSK_ASSET_IMPORT_IMAGE / IMPORT_FONT / WEBFONT / REMOVE / APPLY / LIST / CATALOG / LOCAL_FONTS，狀態見 `dsk.assets`（fonts／backdrops）。

---

## 7. 🎙️ 離線語音控場與 60 秒環形黑盒子
- **離線語音控場（Sherpa-ONNX）**：
  - 支援 **安全錄（邊按邊錄不切畫面）**、同動作覆蓋重錄、多組同義詞補錄、台灣口音同音字／拼音容錯。
  - 支援 **引導詞防護**（或按住 `Ctrl` 直通免引導詞）、收音靈敏度滑桿與即時音量門檻條、未命中詞句一鍵補綁定。
- **🩺 60 秒環形黑盒子（`< 5 MB` RAM）**：平時零磁碟寫入，現場有異狀按 **「🩺 抓問題」** 一鍵打包最近 60 秒舞台錄影與 5 分鐘完整操作日誌 `.zip`。

---

## 8. 🧩 視窗自由縮放、4 大區磁吸排版與獨立彈出視窗
- **操作視窗自由調整大小**：支援最小縮至 `380 × 280`（約螢幕 1/4），小窗時自動精簡頂部監控並平滑等比縮放；頂部支援 **字−／100%／字＋** 即時微調。
- **4 大區磁吸互換與分隔線**：按住各區標題列 `⠿` 拖曳可互換 4 大區位置，3 條分隔線可自由拉比例並自動記憶。
- **4 大區獨立彈出視窗**：點各區標題列 **`↗`** 獨立彈出（主控台自動騰空填滿），彈出窗支援 **`📌` 置頂** 與 **`↙` 收回**；按視窗 `×` 或頂部 **「↺ 排版」** 立即歸位，重開軟體預設全部回到主控台。

---

## 9. 🤖 AI 原生控制與安全遠端通道
- **人類 UI 與 AI 100% 同源**：所有狀態收斂於單一 JSON 狀態樹（`GET /api/ai/state`），全部操作經由統一強型別指令管線（`POST /api/ai/dispatch`）與自描述手冊（`GET /api/ai/schema`），並支援即時舞台／主控台截圖（`GET /api/ai/screenshot`）。
- **對外通道安全隔離**：本機直連免 Token；開啟 Tailscale Funnel 對外 HTTPS 通道僅限本機操作，外部請求強制 Bearer Token 驗證。

---

## 附錄. 🤖 AI 指令速查（補登）

> 以下為尚未在上述白話章節提及的 CommandBus 指令，由 `test/feature-registry.test.mjs` 護欄強制：新增指令必須登記、移除指令必須刪除。完整參數請見 `GET /api/ai/schema`。

**RUNDOWN**
- `RUNDOWN_ADD`：新增素材卡片至今日流程隊列（支援 ppt / video / image / web / text）
- `RUNDOWN_REMOVE`：從課程流程移除指定卡片
- `RUNDOWN_REORDER`：調整課程流程卡片順序（拖曳排序）
- `RUNDOWN_CLEAR`：清空所有課程流程項目
- `RUNDOWN_RENAME`：修改課程流程項目的顯示名稱（僅改顯示標題，不動硬碟原始檔名）

**DECK**
- `DECK_LOAD_SLOT`：將流程隊列中的指定素材載入預覽 (pvw) 或現場播出 (pgm) 槽位
- `DECK_CUT`：0 毫秒無縫交換 PVW（預覽）與 PGM（現場播出）槽位畫面
- `DECK_BLACKOUT`：切換或設定舞台緊急全黑遮罩（Blackout）

**PPT**
- `PPT_STEP`：推進或倒退指定槽位的原生 PowerPoint（100% 觸發頁內逐點擊動畫）
- `PPT_GOTO`：將指定槽位的原生 PowerPoint 直接跳至第 N 張投影片
- `PPT_CLICK`：依歸一化比例座標 (0~1, 0~1) 直接點擊指定槽位 PowerPoint 畫面上的按鈕、超連結或動畫區域（不移動系統滑鼠）
- `PPT_GET_TEXTS`：讀取指定槽位當前投影片之所有可編輯文字框（供現場改研討時間、倒數分鐘數或問題）
- `PPT_SET_TEXT`：即時修改指定槽位投影片文字框內容並寫回刷新放映畫面（如更改倒數分鐘數或研討題目）
- `PPT_GET_THUMBS`：匯出並取得指定槽位 PPT 各頁縮圖清單，供文件預覽助手快速跳頁
- `PPT_OPEN_NATIVE`：於系統原生 PowerPoint 視窗中開啟當前簡報指定頁碼進行進階編輯

**LASER**
- `LASER_SET`：控制舞台虛擬紅點雷射筆開關與位置（僅在 PGM 預覽指點時顯示於大舞台）

**MEDIA**
- `MEDIA_CONTROL`：控制影片或內嵌網頁之播放、暫停、時間軸跳轉、相對加減秒與倍速

**WEB**
- `WEB_ZOOM`：獨立調整指定槽位內嵌網頁（大慈恩／廣論）之縮放字級倍率
- `WEB_INTERACT`：依歸一化比例座標 (0~1, 0~1) 直接點擊或滾輪捲動指定槽位的真實背景網頁（支援廣論播放器、大慈恩手抄稿、YouTube）
- `WEB_PARSE_ADD`：智慧解析廣論範圍播放器 (lamrimlink / lamrim.xyz) 或 YouTube 連結（支援多行標題配對），加入今日流程
- `WEB_TEXT_SIZE`：調整指定槽位廣論網頁字級（小/中/大 或 ± 微調，適配 lamrimlink 與 lamrim.xyz）
- `WEB_SET_AUTOPLAY`：開關網頁（廣論／大慈恩）經 CUT 切上 PGM 時是否自動播放

**DSK**
- `DSK_SET_CLOCK`：開關頂層疊加（DSK）「現在時間」（支援 4 版式 / 7 字型 / 4 主題 / 5 背景）
- `DSK_SET_COUNTDOWN`：開關頂層疊加（DSK）「倒數計時器」（支援固定秒數／目標時刻／歸零自動撤下／4 版式）
- `DSK_SET_CARD`：開關頂層疊加（DSK）「下三分之一標題字卡 / 公告條」
- `DSK_APPLY_TEMPLATE`：一鍵將 8 款內建或自訂視覺版型套用至時鐘或倒數計時器
- `DSK_SAVE_FAVORITE`：保存或覆寫 DSK 4 格視覺最愛收藏（支援將當前設計存為自訂版型）
- `DSK_ASSET_IMPORT_FONT`：匯入一個本機字型檔（TTF/OTF，≤60MB）到 DSK 自訂素材庫；回傳素材 ID user:*，可直接作為 fontId 使用
- `DSK_ASSET_WEBFONT`：從 Google Fonts 下載指定字族並存入自訂素材庫（需連網；離線時回傳錯誤）
- `DSK_ASSET_REMOVE`：刪除一個自訂素材；已套用該素材的時鐘／倒數／字卡自動退回預設字型或無背景
- `DSK_ASSET_APPLY`：把自訂素材一鍵套用到時鐘／倒數／字卡（字型 user:* 三者皆可；背景圖 img:* 僅時鐘與倒數且需非小膠囊版式），可同時存入 4 格最愛
- `DSK_ASSET_LIST`：重新讀取並回傳 DSK 自訂素材清單（字型與背景圖，含可載入網址）；同時刷新 state.dsk.assets
- `DSK_ASSET_CATALOG`：查詢 Google Fonts 可下載字族清單（離線時回傳內建繁中字型名單）
- `DSK_ASSET_LOCAL_FONTS`：列出本機 Windows 已安裝的 TTF/OTF 字型（純檔案解析，不執行腳本），可再用 DSK_ASSET_IMPORT_FONT 匯入

**BLACKBOX**
- `BLACKBOX_CAPTURE`：一鍵觸發黑盒子打包（最近 60 秒舞台畫面錄影 ＋ 最近 5 分鐘完整操作與異常事件）

**DOC**
- `DOC_STEP`：推進或倒退指定槽位的 PDF / Word 文件（滿寬模式下先上下分段，超界自動換頁並復位 100%）
- `DOC_GOTO`：將指定槽位的 PDF / Word 文件直接跳至第 N 頁與分段（自動復位 100%）
- `DOC_VIEW_MODE`：切換指定槽位文件的顯示模式（整頁 fit-page / 滿寬分段 fit-width / 全滿版 fit-full）
- `DOC_ZOOM`：控制指定槽位 PDF / Word 之無損向量局部放大（1.0~4.0x，支援指哪放大哪與重置）
- `DOC_SYNC_META`：回報 PDF 載入後偵測到的總頁數與首頁尺寸（自動套用智慧預設模式）

**LIBRARY**
- `LIBRARY_ADD`：將素材（含檔案／網址／字卡）永久匯入並隔離保存至跨場次素材庫
- `LIBRARY_REMOVE`：從永久素材庫刪除素材並自動清理失效的 Shotbox 綁定
- `LIBRARY_LOAD`：從永久素材庫觸發載入（主畫面素材冪等加入今日流程；純音訊直切背景純放音不蓋畫面）
- `LIBRARY_RENAME`：修改永久素材庫項目的顯示名稱（僅改顯示標題，不動硬碟原始檔名）

**SHOTBOX**
- `SHOTBOX_ASSIGN`：將素材或流程項目放入「常用」6 格（皆空或傳空字串可清空該格）
- `SHOTBOX_MODE`：切換 6-Pad Shotbox 觸發目標模式（送 PVW 或 直上 PGM）
- `SHOTBOX_TRIGGER`：觸發 6-Pad Shotbox 指定按鍵（不塞流程隊列；純音檔直接切換背景純放音）
- `SHOTBOX_RENAME`：修改「常用」6 格的自訂顯示短名（不影響原素材或硬碟檔名；空字串恢復原名）

**BG**
- `BG_AUDIO_PLAY`：播放背景純音訊（不影響舞台目前畫面；可指定流程 cueId 或直接給 source）
- `BG_AUDIO_STOP`：立即停止當前背景純音訊播放（不影響舞台畫面）

**AMRTF**
- `AMRTF_ADD`：依大慈恩 12 大系列規則建構手抄稿/開示網頁卡片，加入今日流程並可選載入 PVW/PGM 或存永久素材庫
- `AMRTF_SET_PREFS`：即時調整指定槽位大慈恩手抄稿閱讀外觀（主題/字級/自動捲動/語音高亮/全文字或全影像/倍速）
- `AMRTF_SAVE_DEFAULT`：將指定槽位目前的大慈恩閱讀外觀設為未來新講次的預設值（純音檔不覆蓋 YouTube 全影像偏好）
- `AMRTF_INTERVAL`：控制大慈恩手抄稿黃金段落 A-B 區間播放（20ms 精準輪詢，提早 0.25 秒急煞不吃下段首音，支援循環）

**VOICE**
- `VOICE_CONTROL`：控制與同步離線語音控場開關、引導詞模式、收音靈敏度與引導詞清單

**STAGE**
- `STAGE_WINDOW`：開關單螢幕模式下的「唯一合成舞台」視窗顯示／隱藏（供 Zoom 分享或單螢幕檢視；外接第二螢幕時自動全螢幕）

**UI**
- `UI_LAYOUT_SET`：調整主控台 4 大區磁吸格線位置與分隔線比例（rundown/shotbox/monitors/dock 互換、調寬高、或一鍵重設）

**PANEL**
- `PANEL_POPOUT`：控制 4 大區塊（課程流程/常用/雙監視器/功能塢）獨立彈出視窗、收合歸位或切換置頂（人類與 AI 同源）
