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
- **單／雙螢幕智慧切換**：接上第二螢幕自動全螢幕輸出；單螢幕預設隱藏；點頂部 **「📺 舞台: 開」** 後，舞台以右下角可見 PiP（依螢幕比例 400–640 px、16:9、不蓋工作列）顯示；「關」則完全隱藏。單螢幕時 Zoom 分享視窗會連同遮蓋它的主控台一起分享，建議改走虛擬螢幕（見下一項）。 `〔CMD: STAGE_WINDOW〕`
- **虛擬螢幕與顯示拓撲管理**：頂部狀態膠囊即時顯示當前螢幕環境（實體副螢幕就緒／虛擬螢幕運作中／待命／單螢幕），並可一鍵啟停虛擬螢幕、切換舞台輸出目標（自動／副螢幕／主螢幕 PiP）。有實體副螢幕時拒絕停用虛擬螢幕；無管理員權限或未安裝驅動時給友善提示、不崩潰。**一鍵下載安裝虛擬螢幕驅動**：首次於未安裝驅動的新電腦點擊「📥 安裝並啟用虛擬螢幕」時，自動下載簽章版開源 Virtual-Display-Driver（MttVDD）與 `nefcon`（純 Node.js 下載解壓），彈出一次 UAC 管理員授權完成安裝後自動延伸出第二螢幕供 Zoom 分享，並於選單提示區即時顯示安裝進度與任何失敗原因。全程零腳本（僅 Win32 原生列舉、ShellExecuteExW UAC、`pnputil.exe` 與 `DisplaySwitch.exe`），狀態見 `state.displayTopology`。**延伸螢幕**：偵測到虛擬螢幕驅動已就緒、但 Windows 仍是單螢幕時，面板顯示 💡 提醒與「🖥️ 延伸螢幕」按鈕（原生 `DisplaySwitch.exe /extend`，等同 Win+P ➔ 延伸，免系統管理員），成功後舞台自動全螢幕到虛擬螢幕，Zoom 直接分享該螢幕即可（觀眾看不到主控台）；程式啟動時若 PGM 空閒會自動延伸一次，演出中絕不自動執行。**多副螢幕挑選**：同時有實體螢幕／投影機與虛擬螢幕時，舞台一律優先全螢幕到實體螢幕（`stage-display-picker.mjs`），標籤不明則取面積大者。**收回延伸（急停）**：Zoom 分享虛擬螢幕後，「停止共享」工具列在看不見的螢幕上，可按面板「↩️ 收回延伸」或全域快速鍵 **Ctrl+Alt+F12**（原生 `DisplaySwitch.exe /internal`，等同 Win+P ➔ 僅電腦螢幕，免系統管理員）讓虛擬螢幕消失、回到主螢幕 PiP；偵測到實體外接螢幕／投影機時拒絕。**真機實測（2026-12-20）**：收回後 Zoom 會自動結束分享，並跳出「由於外部顯示器已經中斷連接，畫面分享已結束」通知，按「確定」即可，會議本身不受影響。Zoom 端建議（OneStage 無法代為設定）：「硬體加速」、「畫面分享幀率限制」保持關閉（該選項最高只能選 15）、勾選「共享電腦音訊」；畫面鈍時先看統計資料的傳送頻寬，實測瓶頸多在上傳網路（建議有線或 5GHz），並可於 Zoom 設定➔鍵盤快速鍵把「開始／停止分享」設為全域（Alt+S）。 `〔CMD: DISPLAY_TOPOLOGY, DISPLAY_VIRTUAL_ENABLE, DISPLAY_VIRTUAL_DISABLE, DISPLAY_VIRTUAL_INSTALL, DISPLAY_EXTEND, DISPLAY_RETRACT, DISPLAY_SET_TARGET〕`
- **Zoom 會議模式與虛擬螢幕淨空結界**：頂列即時顯示 Zoom 狀態燈（`🔴 分享中` 以 `ZPFloatToolbarClass` 為實機鐵證／`⚪ 人臉中`／`待命`），開啟後每 `800ms` 背景巡檢，自動將落入虛擬螢幕的 `Zoom.exe` / `CptHost.exe` 可見視窗（如「設定」黑塊、浮動工具列、通知窗）搬回主螢幕右上角安全角落，略過純陰影附著層 `ZoomShadowFrameClass`、保護實體副螢幕與 OneStage 自身視窗，並具防 Ping-Pong 冷卻機制；另提供 **雙 100% 滿版主從自動翻轉**、**📺 分享簡報（`Alt+S` 叫出選單由使用者點螢幕 2）**、**👤 切回人臉（`Ctrl+Alt+S` 優雅停分享不拔螢幕、智慧偵測失敗時自動提醒至 Zoom 勾選 `Alt+S` 全域）**、**螢幕頂邊置頂懸浮控制列（單擊 `Ctrl+Alt+Space` / `Ctrl+Alt+P` 專屬秒切、長按 `👁️` 偷瞄、`📺 分享`、`👤 停分享`、`🧹 清螢幕`、`✕ 關模式`）**、偵測到 Zoom 關閉後自動收起 Zoom 模式與懸浮列，並提供可收合之開會 10 秒防呆提示；狀態見 `state.zoom`。 `〔CMD: ZOOM_MODE_SET, ZOOM_PROBE, ZOOM_EVICT_VIRTUAL, ZOOM_SHARE_TRIGGER, ZOOM_SHARE_STOP, ZOOM_SWITCH_FOCUS〕`
- **會議音訊安全艙（插話降音／舞台靜音／PVW 絕對靜音鎖）**：統一控管舞台 `<video>`、背景 `<audio>` 與 PGM 網頁音源，支援 **150ms 平滑淡入／淡出** 防爆音、**🗣️ 插話降音（點擊鎖定／長按放開回彈，預設壓低至 15%，全域 `Ctrl+Alt+D`）**、**🔇 舞台總靜音**、**PVW 絕對靜音硬鎖**，並於停分享（`ZOOM_SHARE_STOP`）與開啟黑屏（`DECK_BLACKOUT`）時自動平滑淡出暫停；狀態見 `state.stageAudio`。 `〔CMD: STAGE_AUDIO_DUCK, STAGE_AUDIO_MUTE〕`
- **自動更新與使用者資料白名單保護（T-07）**：1:1 移植舊專案 `updater.mjs` 的 semver 比對、Release／package.json 雙來源檢查與 Git／ZIP 雙軌更新。純邏輯在 `src/core/updater-logic.mjs`（0-DOM；`shouldCopyInZip` 絕對保護 `data/`、`.env`、`logs/`、`models/`、`node_modules/`、`.git/`，並擋 `..`／磁碟機代號路徑），ZIP 以純 Node.js Buffer+zlib 解壓（`src/cartridges/updater/zip-reader.mjs`，驗 CRC32、拒 zip-slip／加密／ZIP64），先解到暫存再依白名單覆蓋，任一步失敗不動正式檔；斷網／500／逾時一律靜默降級（`ok:false`，不拋錯、不卡啟動）。端點可由 `ONESTAGE_UPDATE_ENDPOINT`／`ONESTAGE_UPDATE_REPO`／`ONESTAGE_UPDATE_ROOT`／`ONESTAGE_UPDATE_TIMEOUT_MS` 注入；結果同步 `state.updater`。演出中（`pgm.type !== idle`）更新回 `UPDATER_BUSY_ON_AIR` 且不下載；Git／ZIP 更新完成只標記 `needsRestart`，不自動重啟。**NSIS 安裝版（方案 A 全自動直下）**：非 ON AIR 啟動後延遲靜默向 GitHub Releases 查新版，發現新版時頂欄亮起 `⬆ 新版 vX.Y.Z` 膠囊；點擊後直接在 App 內串流下載 `Setup.exe`（即時顯示百分比／MB 進度於按鈕、膠囊與 `#status-banner`），完成 PE `MZ` 標頭與長度驗證並二次確認非演出中後，自動啟動 NSIS 安裝程式並呼叫 `gracefulShutdown()` 乾淨退出，覆蓋升級保留 `%APPDATA%\OneStage\` 資料並自動啟動新版（若無 `.exe` 資產則降級開啟 Release 頁面；反安裝時彈窗確認後全清，含 `%TEMP%\onestage-update` 暫存安裝包）。 `〔CMD: UPDATER_CHECK, UPDATER_APPLY〕`
- **PVW 預監 ⇄ PGM 現場無縫切換**：中央大顆 **CUT** 按鈕 0ms 無縫交換預覽與現場畫面。 `〔CMD: DECK_LOAD_SLOT, DECK_CUT〕`
- **緊急全黑遮罩**：頂部 **「⬛ 黑屏」** 一鍵蓋黑／解除黑屏。 `〔CMD: DECK_BLACKOUT〕`
- **影片播放控制與結尾行為／主視覺**：PVW 與 PGM 的影片進度條已移出監視器畫面下方（不遮蓋畫面），支援播放／暫停與拖曳時間軸（CUT 切上舞台自動續播）；PGM 下方提供「播完：」單選列（預設 **⏸ 停在尾格**，不再強制重播；可選 **⬛ 黑畫面**／**🖼️ 主視覺**／**🔁 循環**），切回主視覺時大舞台與主控台 PGM 監視器同步顯示設定的主視覺圖片（未設圖時主動提醒）；並可直接設定或清除舞台待機主視覺圖片（狀態見 `state.stageMedia`）。 `〔CMD: MEDIA_CONTROL, STAGE_MEDIA_SET〕`
- **高可視系統狀態浮動通知條（`#console-toast`）**：所有系統通知（下載中／同步中／成功／錯誤）同步顯示於頂部中央高對比浮動通知條與底部 `#status-banner`（載入中亮黃脈衝常駐、錯誤紅底白字且演出模式強制可見、成功翠綠自動淡出），避免操作回饋被忽略。 `〔UI-ONLY: 純本機操作視覺回饋〕`
- **虛擬紅點雷射筆**：開啟 PGM **「🔴 雷射筆」** 後，滑鼠在 PGM 預覽畫面移動，大舞台對應位置即時顯示紅點指點。 `〔CMD: LASER_SET〕`
- **檔案開啟中即時提示**：點擊開啟／載入檔案時，狀態列亮黃提示並於對應監視器顯示旋轉讀取遮罩，不怕誤以為沒按到。 `〔UI-ONLY: 純本機載入視覺回饋〕`

---

## 2. 📋 課程流程、永久素材庫與「常用」6 格
- **課程流程（Rundown）**：支援「＋ 加入」選檔或從檔案總管拖曳多檔，自動判別 PPT／PDF／Word／影片／圖片／音訊；支援上下拖曳排序、雙擊直接上 PGM、⭐ 存永久素材庫、✏️ 改名（不動硬碟原檔名）、🗑️ 移出流程、一鍵清空，並持久化至 `data/rundown.json`。 `〔CMD: RUNDOWN_ADD, RUNDOWN_REMOVE, RUNDOWN_REORDER, RUNDOWN_RENAME, RUNDOWN_CLEAR〕`
- **永久素材庫（跨場次保存、網址素材＋持久登入、雲端按需下載、原檔 4 項操作）**：匯入本機檔案時自動隔離複製至 `data/library/files/`，原檔搬移或刪除也不遺失；支援分類篩選、即時搜尋、✏️ 改名（不動原檔名），以及拖曳至課程流程、常用 6 格或監視器。**網址素材與持久登入**：頂部新增 **「🌐 ＋ 網址」**，加入需登入網站（如 Google Slides / Notion / Canva）後，點卡片 **「🔐 登入」** 開啟獨立視窗登入，Cookie 自動共享給舞台網頁軌道。**原檔 4 項操作**：頂部 **「📂 資料夾」** 一鍵開啟素材資料夾與 **「☁️ 同步」** 手動重拉雲端素材清單；單筆卡片支援 **「📝 編輯原檔」**（用預設程式開啟修改存檔，不掉連結）、**「🔄 替換檔案」**（原地覆蓋保留 ID／名稱／流程與常用 6 格綁定）、圖片 **「🖼️ 設主視覺」**、雲端項目 **「☁️↺ 重下原版」**。**剪映式雲端素材庫**：開機背景靜默同步 GitHub 固定 Release（`cloud-assets`）的 `catalog.json`（離線自動降級本機快取），未下載項目以 `☁️` 徽章顯示，首次點擊使用才下載進永久素材庫（下載期間卡片亮黃脈衝並鎖定按鈕＋顯示下載進度條；刪除後即刻復位為未下載卡片可隨時重下，並還原原本中文檔名、撞名自動編號）。**管理員隱藏推送**：連點版本號或 `ONESTAGE` 字樣 5 下解鎖（Token 僅存本機 `data/cloud-admin.json`，不隨安裝檔外洩，支援一鍵匯入本機 `gh` 登入權杖）；解鎖後可勾選素材卡片並按 **「☁️↑ 推送雲端」** 智慧差量同步至 GitHub Release 與更新 `catalog.json`。 `〔CMD: LIBRARY_ADD, LIBRARY_REMOVE, LIBRARY_LOAD, LIBRARY_RENAME, LIBRARY_REPLACE_FILE, LIBRARY_CLOUD_SYNC, LIBRARY_CLOUD_DOWNLOAD, LIBRARY_CLOUD_PUBLISH〕`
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

## 6. 🎨 頂層疊加 DSK 2.0（左控右看・PGM 實景草稿預覽・外觀抽屜化）
- **DSK 2.0 極簡控場工作台與 16:9 PGM 實景草稿預覽**：出廠預設即套用倒數 **「清新無框」**（`bare / sans / 手動陰影 30%・13%`）與時間 **「簡約無框」**（`bare / round / 手動陰影 32%・18%`），開箱即用；主分頁聚焦最常用的 **「⏱ 倒數」** 與 **「🕐 時間」**，低頻的 **「字幕 / 角標」** 退居「更多」（仍支援打字／圖片／PPT 透明・去黑・去白・綠幕去背與雙層獨立開關，舊素材完全相容）；移除重複的 ATEM 通道控台與 `TIE / AUTO / ON AIR` 術語（底層 AI 指令 100% 保留相容）。右側提供 **16:9 PGM 實景墊底草稿預覽框**（支援 **可拖曳垂直分隔線** 調整預覽框大小並記憶比例、草稿自由拖曳／角落拉柄／滾輪縮放／磁吸線、一鍵貼角與純黑格線切換）；所有編輯與定位皆**先動預覽不動大螢幕**，並已升格為 **AI 副駕草稿安全閥（`state.dskDraft`）**：AI 可透過草稿指令只改預覽（必要時自動切換預覽頁籤），經人類目視確認再按 **「▶ 顯示到大螢幕」** / **「🔄 更新上屏」**（未改時間時線上倒數秒數無縫續跑不重置）或 **「↩ 還原」** / **「⏹ 收回畫面」**；現場救火微調（`-1m / +1m / 暫停 / 重置`）直接即時生效；頂部常駐迷你條同步精簡並修正舊版指令對應，平時突出倒數＋時間，字幕／角標僅於上屏時亮出快撤；外觀細節收進 iPhone／剪映式 **「自訂外觀」** 彈窗（頂部 16:9 即時預覽 ＋ **「樣式｜字型｜背景」** 3 分頁：5 款形狀「無／小膠囊／牌匾／環形進度／全螢幕」、5 顆配色色票（修復小膠囊＋純字誤亮黃框）、**5 檔陰影（無／柔和／清晰／描邊／手動：色盤＋擴散＋距離）**、內建與自訂字型／背景縮圖格，字型分頁支援 **原生色盤＋6 顆快選色點自訂文字顏色**，小標題自動柔和同色系、可一鍵跟隨主題並隨套裝保存，尾端 `＋` 匯入／下載、自訂項右上角 `×` 刪除，底列一鍵自訂名稱存成常用套裝 1~4（主面板套裝卡 hover `✎` 或右鍵隨時改名）；徹底移除「更換 ×」與獨立資產文字盒）。 `〔CMD: DSK_SET_CLOCK, DSK_SET_COUNTDOWN, DSK_SET_CARD, DSK_ALL_OFF, DSK_TIMER_ADJUST, DSK_SET_TRANSFORM, DSK_TICK_PRUNE, DSK_APPLY_TEMPLATE, DSK_SAVE_FAVORITE, DSK_DRAFT_SET, DSK_DRAFT_COMMIT, DSK_DRAFT_REVERT〕`
- **自訂背景圖／字型資產（🎨 DSK 頁籤「自訂素材」盒，`src/cartridges/dsk-assets`）**：匯入 PNG／JPG／WEBP 背景圖（魔術位元組驗證、≤20MB）與 TTF／OTF 字型（原生解析 name table，≤60MB），一律**隔離複製**至 `data/dsk-assets/`（hash 去重、原子寫入，重啟自動還原）；字型經 `FontFace` API 於舞台與主控台同源動態掛載（零 .ps1/.bat）。可一鍵套用到**時鐘／倒數／字卡**並存入 4 格最愛，刪除時自動脫鉤回預設；另提供繁中 WebFont 目錄下載與本機已安裝字型掃描（純 Node 解析 Fonts 目錄），狀態見 `dsk.assets`。 `〔CMD: DSK_ASSET_IMPORT_IMAGE, DSK_ASSET_IMPORT_FONT, DSK_ASSET_WEBFONT, DSK_ASSET_REMOVE, DSK_ASSET_APPLY, DSK_ASSET_LIST, DSK_ASSET_CATALOG, DSK_ASSET_LOCAL_FONTS〕`

---

## 7. 🎙️ 離線語音控場與 60 秒環形黑盒子
- **離線語音控場（Sherpa-ONNX）**：支援 **安全錄（邊按邊錄不切畫面）**、同動作覆蓋重錄、多組同義詞補錄、台灣口音同音字／拼音容錯；支援 **引導詞防護**（或按住 `Ctrl` 直通免引導詞）、收音靈敏度滑桿與即時音量門檻條、未命中詞句一鍵補綁定。安裝版不包含語音模型，首次使用時於對話框內一鍵按需下載（含 SHA-256 校驗，免重啟即刻啟用）。 `〔CMD: VOICE_CONTROL〕` `〔API: GET /api/voice/macros, POST /api/voice/record, POST /api/voice/recognize, POST /api/voice/alias, POST /api/voice/learn-miss, POST /api/voice/wake/record, POST /api/voice/settings, GET /api/voice/model/status, POST /api/voice/model/download〕`
- **🩺 60 秒環形黑盒子（`< 5 MB` RAM）**：平時零磁碟寫入，現場有異狀按 **「🩺 抓問題」** 一鍵打包最近 60 秒舞台錄影與 5 分鐘完整操作日誌 `.zip`。 `〔CMD: BLACKBOX_CAPTURE〕` `〔API: POST /api/ai/blackbox〕`

---

## 8. 🧩 視窗自由縮放、4 大區磁吸排版與獨立彈出視窗
- **操作視窗自由調整大小與常駐 200% 字體縮放**：支援最小縮至 `380 × 280`（約螢幕 1/4），小窗時自動精簡頂部監控並平滑等比縮放；**字−／100%／字＋** 已移至頂欄常駐顯示，縮放上限提升至 **200%**（65%～200%）。 `〔UI-ONLY: 純本機操作視窗縮放，不影響舞台輸出〕`
- **4 大區磁吸互換與分隔線**：按住各區標題列 `⠿` 拖曳可互換 4 大區位置，3 條分隔線可自由拉比例並自動記憶。 `〔CMD: UI_LAYOUT_SET〕`
- **4 大區獨立彈出視窗**：點各區標題列 **`↗`** 獨立彈出（主控台自動騰空填滿），彈出窗標題列提供獨立 **`字− / 100% / 字＋`**（65%～200%，各窗各自記憶、不影響主控台）、**`📌` 置頂** 與 **`↙` 收回**；按視窗 `×` 或頂部 **「↺ 排版」** 立即歸位，重開軟體預設全部回到主控台。 `〔CMD: PANEL_POPOUT〕`

---

## 9. 🤖 AI 原生控制與安全遠端通道
- **人類 UI 與 AI 100% 同源**：所有狀態收斂於單一 JSON 狀態樹，全部操作經由統一強型別指令管線與自描述手冊，並支援即時舞台／主控台截圖。 `〔API: GET /api/ai/schema, GET /api/ai/state, POST /api/ai/dispatch, GET /api/ai/screenshot?target=stage|console〕`
- **對外通道安全隔離**：本機直連免 Token；開啟 Tailscale Funnel 對外 HTTPS 通道僅限本機操作，外部請求強制 Bearer Token 驗證。 `〔LOCAL-ONLY: 憲法安全硬鎖，高風險對外通道開關僅限本機操作〕`

---

## 10. 🗂️ 情境式工作台、備課／演出雙模與單軌順播
- **4 大情境工作台與 8 顆白話積木自訂**：啟動時呈現「今天要執行哪種任務？」4 張大卡片（簡報放映／研討共學／線上會議／視聽導播，支援勾選記住下次直接進入）；進入後左上角隨時切換情境或開啟自訂彈窗調整卡片名稱、副標題、預設深淺主題與 8 顆功能積木（雙軌預監、PPT 助手、廣海明月／廣論、時間倒數與字幕、Zoom 與插話降音、常用 6 格、字卡排版、進階控場），並可一鍵還原預設；持久化至 `data/workspace-profiles.json`，演出中切換**零中斷舞台輸出**。 `〔CMD: UI_PROFILE_SELECT, UI_PROFILE_UPDATE, UI_PROFILE_RESET〕`
- **備課／演出雙模式秒切與單軌超大 Next**：頂部中央提供 `[✏️ 備課 | 🎬 演出]` 雙態秒切開關（快捷鍵 `Ctrl+Shift+M`）。演出模式隱藏所有新增／匯入／編輯／刪除／清空與拖曳手把，流程改為緊湊單行並高亮 `NEXT`；單軌直出模式（①②③ 預設）隱藏 PVW 與 CUT，支援單擊直出與超大 **`▶ 下一個 (Next)`** 順播鍵（末項夾限不循環）。 `〔CMD: UI_WORK_MODE_SET, RUNDOWN_NEXT〕`
- **深／淺雙主題暗房與常駐 DSK 4 軌迷你控台**：視聽導播預設深色暗房，其餘情境預設柔和淺色（皆可手動切換並同步至獨立彈出窗）；開啟時間／倒數積木時主畫面常駐 4 軌迷你條（即時倒數 `-1m / +1m / 暫停 / ON AIR / 全滅`），若輸出中隱藏積木則於頂部亮起紅色警告徽章防遺忘。 `〔CMD: UI_THEME_SET〕`
