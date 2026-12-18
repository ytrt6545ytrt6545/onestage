# OneStage（壹舞台）功能總表 (FEATURES)

> 本文件以白話整理 OneStage 目前已完成的全部功能與操作方式。  
> 欲查看與程式碼 100% 即時同步的完整指令參數，請開啟主控台底部 **「🤖 AI / 功能表」** 頁籤，或存取 `http://127.0.0.1:8892/api/ai/schema`。
>
> **標註約定（由 `test/feature-registry.test.mjs` 雙向強制驗證）：**
> - `〔CMD: ...〕`：人類與 AI 共用同一條 CommandBus 指令（新增指令必登、移除指令必刪）。
> - `〔API: ...〕`：AI 可透過 `GET /api/ai/schema` 探索並呼叫的 HTTP 端點。
> - `〔UI-ONLY: 原因〕`：純本機介面／底層架構特性，無獨立指令。
> - `〔LOCAL-ONLY: 原因〕`：依安全憲法刻意僅限本機操作，不開放遠端 AI 控制。

---

## 1. 🎬 舞台輸出與雙軌播控（PVW / CUT / PGM）
- **單一純淨合成舞台**：所有 PPT、PDF、Word、影片、圖片、內嵌網頁與頂層 DSK 全部合成在唯一舞台視窗，零視窗互搶。 `〔UI-ONLY: 底層合成架構特性，狀態見 state.pvw / state.pgm〕`
- **單／雙螢幕智慧切換**：接上第二螢幕自動全螢幕輸出；單螢幕預設隱藏，點頂部 **「📺 舞台: 開／關」** 即可開關（方便 Zoom 視窗分享）。 `〔CMD: STAGE_WINDOW〕`
- **虛擬螢幕與顯示拓撲管理**：頂部狀態膠囊即時顯示當前螢幕環境（實體副螢幕就緒／虛擬螢幕運作中／待命／單螢幕），並可一鍵啟停虛擬螢幕、切換舞台輸出目標（自動／副螢幕／主螢幕 PiP）。有實體副螢幕時拒絕停用虛擬螢幕；無管理員權限或未安裝驅動時給友善提示、不崩潰。全程零腳本（僅 Win32 原生列舉與 `pnputil.exe`），狀態見 `state.displayTopology`。 `〔CMD: DISPLAY_TOPOLOGY, DISPLAY_VIRTUAL_ENABLE, DISPLAY_VIRTUAL_DISABLE, DISPLAY_SET_TARGET〕`
- **自動更新與使用者資料白名單保護（T-07）**：1:1 移植舊專案 `updater.mjs` 的 semver 比對、Release／package.json 雙來源檢查與 Git／ZIP 雙軌更新。純邏輯在 `src/core/updater-logic.mjs`（0-DOM；`shouldCopyInZip` 絕對保護 `data/`、`.env`、`logs/`、`models/`、`node_modules/`、`.git/`，並擋 `..`／磁碟機代號路徑），ZIP 以純 Node.js Buffer+zlib 解壓（`src/cartridges/updater/zip-reader.mjs`，驗 CRC32、拒 zip-slip／加密／ZIP64），先解到暫存再依白名單覆蓋，任一步失敗不動正式檔；斷網／500／逾時一律靜默降級（`ok:false`，不拋錯、不卡啟動）。端點可由 `ONESTAGE_UPDATE_ENDPOINT`／`ONESTAGE_UPDATE_REPO`／`ONESTAGE_UPDATE_ROOT`／`ONESTAGE_UPDATE_TIMEOUT_MS` 注入；結果同步 `state.updater`。演出中（`pgm.type !== idle`）更新回 `UPDATER_BUSY_ON_AIR` 且不下載；更新完成只標記 `needsRestart`，不自動重啟。主控台頂列低調按鈕 `#btn-updater`（🔄 版本／⬆ 新版／✅ 請重啟），啟動時不連網。 `〔CMD: UPDATER_CHECK, UPDATER_APPLY〕`
- **PVW 預監 ⇄ PGM 現場無縫切換**：中央大顆 **CUT** 按鈕 0ms 無縫交換預覽與現場畫面。 `〔CMD: DECK_LOAD_SLOT, DECK_CUT〕`
- **緊急全黑遮罩**：頂部 **「⬛ 黑屏」** 一鍵蓋黑／解除黑屏。 `〔CMD: DECK_BLACKOUT〕`
- **影片播放控制**：支援播放／暫停、拖曳時間軸進度條（CUT 切上舞台自動續播）。 `〔CMD: MEDIA_CONTROL〕`
- **虛擬紅點雷射筆**：開啟 PGM **「🔴 雷射筆」** 後，滑鼠在 PGM 預覽畫面移動，大舞台對應位置即時顯示紅點指點。 `〔CMD: LASER_SET〕`
- **檔案開啟中即時提示**：點擊開啟／載入檔案時，狀態列亮黃提示並於對應監視器顯示旋轉讀取遮罩，不怕誤以為沒按到。 `〔UI-ONLY: 純本機載入視覺回饋〕`

---

## 2. 📋 課程流程、永久素材庫與「常用」6 格
- **課程流程（Rundown）**：支援「＋ 加入」選檔或從檔案總管拖曳多檔，自動判別 PPT／PDF／Word／影片／圖片／音訊；支援上下拖曳排序、雙擊直接上 PGM、⭐ 存永久素材庫、✏️ 改名（不動硬碟原檔名）、🗑️ 移出流程、一鍵清空，並持久化至 `data/rundown.json`。 `〔CMD: RUNDOWN_ADD, RUNDOWN_REMOVE, RUNDOWN_REORDER, RUNDOWN_RENAME, RUNDOWN_CLEAR〕`
- **永久素材庫（跨場次保存）**：匯入本機檔案時自動隔離複製至 `data/library/files/`，原檔搬移或刪除也不遺失；支援分類篩選、即時搜尋、✏️ 改名（不動原檔名），以及拖曳至課程流程、常用 6 格或監視器。 `〔CMD: LIBRARY_ADD, LIBRARY_REMOVE, LIBRARY_LOAD, LIBRARY_RENAME〕`
- **常用 6 格（快捷盤）**：直接從課程流程、素材庫或本機檔案拖入任一格（已有項目直接覆蓋）；支援 **[送 PVW | 直上 PGM]** 模式切換、✎ 自訂短名（留空恢復原名，不動原檔名）、右鍵或 `×` 移除、鍵盤快捷鍵 `Ctrl+1~6`／`Alt+1~6`；純音檔點一下播背景音樂（不蓋舞台），再點一下停音。 `〔CMD: SHOTBOX_ASSIGN, SHOTBOX_MODE, SHOTBOX_TRIGGER, SHOTBOX_RENAME, BG_AUDIO_PLAY, BG_AUDIO_STOP〕`

---

## 3. 📑 原生 PowerPoint 60fps 播控與 PPT 助手
- **雙槽原生 PPT 引擎**：透過零 PowerShell 原生 COM 驅動雙槽 PowerPoint（`deckA` / `deckB`），以 WGC 60fps 吸納進舞台，**100% 保留頁內逐點擊動畫與 VBA 巨集**（含 `.pptm` 時間計算／倒數巨集）。 `〔CMD: PPT_STEP, PPT_GOTO〕`
- **監視器直控**：開啟 PVW／PGM **「👆 直控」** 後，直接點預覽畫面上的 PPT 按鈕或超連結即可觸發，不移動系統滑鼠。 `〔CMD: PPT_CLICK〕`
- **PPT 助手頁籤**：匯出並預覽各頁投影片縮圖（一點跳頁）；**現場改字寫回**（讀取文字框、即時修改研討時間／倒數分鐘數／題目並寫回刷新）；一鍵以原生 PowerPoint 開啟當前頁進階編輯。 `〔CMD: PPT_GET_THUMBS, PPT_GET_TEXTS, PPT_SET_TEXT, PPT_OPEN_NATIVE〕`

---

## 4. 📄 PDF 與 Word 向量閱讀放大
- **零腳本 Word 轉 PDF**：原生 COM 靜默轉檔並快取（不改系統預設印表機、自動攔截密碼保護檔）。 `〔UI-ONLY: 隨檔案載入自動執行之底層轉檔能力〕`
- **三模式閱讀**：整頁（`fit-page`）／直式 A4 智慧滿寬上下分段含 15% 重疊（`fit-width`）／全滿版（`fit-full`），並自動同步頁數與尺寸資訊。 `〔CMD: DOC_STEP, DOC_GOTO, DOC_VIEW_MODE, DOC_SYNC_META〕`
- **無損向量局部放大**：監視器內滾輪 **指哪放大哪（100%～400%）**、左鍵拖曳構圖、換頁自動歸 100%、`CUT` 完整保留構圖推送。 `〔CMD: DOC_ZOOM〕`

---

## 5. 📖 大慈恩 12 系列手抄稿、廣論範圍查播與字卡排版
- **上方【現場播控與閱讀列】**（對準 PVW / PGM 網頁自動連動，100% 零外部 Chrome）： `〔CMD: MEDIA_CONTROL, WEB_INTERACT, WEB_SET_AUTOPLAY, WEB_ZOOM, WEB_TEXT_SIZE, AMRTF_SET_PREFS, AMRTF_INTERVAL, AMRTF_SAVE_DEFAULT〕`
  - **雙引擎統一播控（HTML5 `<audio>` ＋ YouTube `window.player` ＋ 廣論播放器）**：`⏪ -5s`、`▶ 播放/暫停`、`+5s ⏩`、進度條拖曳、即時時間顯示、倍速 `0.75x~1.5x`；`CUT` 切離自動暫停不跑秒、切回支援原位續播與 **CUT 自播開關**。
  - **大慈恩常駐單例卡匣（`src/cartridges/amrtf/`）**：每次頁面導航僅初始化一次 `window.__OS_AMRTF__`；字級 `0.7~3.0`（預設 `1.2`）、三色票（護眼／白底／深色）、捲動（區段／持續／關）、語音高亮、全文字／全影像、黃金段落 A-B 區間（20ms 輪詢提早 0.25s 急煞，循環 `650ms` 防抖，暫停續播保留計時器）與 **📌 設為預設**。
  - **廣論／網頁常駐單例卡匣（`src/cartridges/lamrim/`）**：`window.__OS_LAMRIM__` 每次導航僅初始化一次；`lamrimlink` 放大／縮小與 `lamrim.xyz` 小中大字級、PVW 預熱靜音防偷播（Warm Guard）、同頁 `#hash` 換段自動重載、YouTube embed 帶 Referer 去控制列；內建 **reCAPTCHA 自動封鎖**。另提供 **`↗ 原站`** 開啟外部小窗（純本機 UI 捷徑）。
- **下方【查找區】大慈恩 12 系列與廣論查播**： `〔CMD: AMRTF_ADD, WEB_PARSE_ADD〕` `〔API: GET /api/amrtf/catalog, GET /api/amrtf/check, GET /api/lamrim/courses, POST /api/lamrim/query〕`
  - **大慈恩 12 系列**：完整 **4 合 1「📋 清單」**（前往講次跳卷黃底高光、關鍵字搜尋上限 60 筆、最新 10 講快選 Chips、全部卷冊摺疊手風琴）、《功德花海》自動切換作品下拉選單、過期快取背景刷新、送出前 **404 頁面預檢**（斷網放行不誤擋）。
  - **廣論範圍查播 / 貼網址**：7 大課程支援 **頁行／原文（多候選自動頁碼配對）／音檔（含起訖分秒與跨檔）／貼網址（整批多行課表）**。
- **字卡進階排版與字幕分頁引擎（`text-deck-logic`，🔤 字卡頁籤）**：貼上長文字即以 **1920×1080 基準畫布智慧自動分頁**（中英文字寬估算、標點／換行斷句、句距 0.42× 字級，單頁不爆出畫面）；**4 款主題**（深黑高對比／暖黃護眼／宣紙白底／疊加主視覺）、字級 24~120、版寬 45~96%、行高、靠左／置中；**上／下頁（首尾夾限不循環）與直接跳頁**，改樣式自動重新分頁並保持閱讀位置；**匯入 .srt / .lrc**（逐條字幕成句並記錄時間打點）；**📌 設為預設**（隨 studyPrefs 隔離持久化，重啟後新字卡沿用）。舞台與 PVW／PGM 監看共用 `public/text-deck-renderer.js`（1920×1080 等比縮放），狀態見 `pvw/pgm.textDeck`。 `〔CMD: TEXT_LOAD, TEXT_PAGE, TEXT_STYLE, TEXT_IMPORT, TEXT_SAVE_DEFAULT〕`

---

## 6. 🎨 頂層疊加 DSK（時鐘／倒數／標題字卡）
- **純 Web + SVG 同源渲染與進階控制**：舞台與 PGM 預覽 100% 等比同步，支援 **4 版式（膠囊／匾額／SVG 環形／全螢幕大倒數）**、**8 款一鍵版型**、**4 主題**、**5 美術背景**、**7 字型**；倒數支援固定秒數、目標時刻（自動跨午夜換算）、歸零自動撤下、字卡隨 CUT 自動撤下與 **4 格最愛收藏** 持久化。 `〔CMD: DSK_SET_CLOCK, DSK_SET_COUNTDOWN, DSK_SET_CARD, DSK_APPLY_TEMPLATE, DSK_SAVE_FAVORITE〕`
- **自訂背景圖／字型資產（🎨 DSK 頁籤「自訂素材」盒，`src/cartridges/dsk-assets`）**：匯入 PNG／JPG／WEBP 背景圖（魔術位元組驗證、≤20MB）與 TTF／OTF 字型（原生解析 name table，≤60MB），一律**隔離複製**至 `data/dsk-assets/`（hash 去重、原子寫入，重啟自動還原）；字型經 `FontFace` API 於舞台與主控台同源動態掛載（零 .ps1/.bat）。可一鍵套用到**時鐘／倒數／字卡**並存入 4 格最愛，刪除時自動脫鉤回預設；另提供繁中 WebFont 目錄下載與本機已安裝字型掃描（純 Node 解析 Fonts 目錄），狀態見 `dsk.assets`。 `〔CMD: DSK_ASSET_IMPORT_IMAGE, DSK_ASSET_IMPORT_FONT, DSK_ASSET_WEBFONT, DSK_ASSET_REMOVE, DSK_ASSET_APPLY, DSK_ASSET_LIST, DSK_ASSET_CATALOG, DSK_ASSET_LOCAL_FONTS〕`

---

## 7. 🎙️ 離線語音控場與 60 秒環形黑盒子
- **離線語音控場（Sherpa-ONNX）**：支援 **安全錄（邊按邊錄不切畫面）**、同動作覆蓋重錄、多組同義詞補錄、台灣口音同音字／拼音容錯；支援 **引導詞防護**（或按住 `Ctrl` 直通免引導詞）、收音靈敏度滑桿與即時音量門檻條、未命中詞句一鍵補綁定。 `〔CMD: VOICE_CONTROL〕` `〔API: GET /api/voice/macros, POST /api/voice/record, POST /api/voice/recognize, POST /api/voice/alias, POST /api/voice/learn-miss, POST /api/voice/wake/record, POST /api/voice/settings〕`
- **🩺 60 秒環形黑盒子（`< 5 MB` RAM）**：平時零磁碟寫入，現場有異狀按 **「🩺 抓問題」** 一鍵打包最近 60 秒舞台錄影與 5 分鐘完整操作日誌 `.zip`。 `〔CMD: BLACKBOX_CAPTURE〕` `〔API: POST /api/ai/blackbox〕`

---

## 8. 🧩 視窗自由縮放、4 大區磁吸排版與獨立彈出視窗
- **操作視窗自由調整大小**：支援最小縮至 `380 × 280`（約螢幕 1/4），小窗時自動精簡頂部監控並平滑等比縮放；頂部支援 **字−／100%／字＋** 即時微調。 `〔UI-ONLY: 純本機操作視窗縮放，不影響舞台輸出〕`
- **4 大區磁吸互換與分隔線**：按住各區標題列 `⠿` 拖曳可互換 4 大區位置，3 條分隔線可自由拉比例並自動記憶。 `〔CMD: UI_LAYOUT_SET〕`
- **4 大區獨立彈出視窗**：點各區標題列 **`↗`** 獨立彈出（主控台自動騰空填滿），彈出窗支援 **`📌` 置頂** 與 **`↙` 收回**；按視窗 `×` 或頂部 **「↺ 排版」** 立即歸位，重開軟體預設全部回到主控台。 `〔CMD: PANEL_POPOUT〕`

---

## 9. 🤖 AI 原生控制與安全遠端通道
- **人類 UI 與 AI 100% 同源**：所有狀態收斂於單一 JSON 狀態樹，全部操作經由統一強型別指令管線與自描述手冊，並支援即時舞台／主控台截圖。 `〔API: GET /api/ai/schema, GET /api/ai/state, POST /api/ai/dispatch, GET /api/ai/screenshot?target=stage|console〕`
- **對外通道安全隔離**：本機直連免 Token；開啟 Tailscale Funnel 對外 HTTPS 通道僅限本機操作，外部請求強制 Bearer Token 驗證。 `〔LOCAL-ONLY: 憲法安全硬鎖，高風險對外通道開關僅限本機操作〕`
