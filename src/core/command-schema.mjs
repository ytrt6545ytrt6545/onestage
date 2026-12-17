/**
 * OneStage (壹舞台) — 0-DOM 強型別指令契約與 AI 自描述說明書
 * 遵循「人類按鈕與 AI 控制同源」原則：所有狀態變更必須經由本 Schema 驗證。
 */

import { PPT_HELPER_COMMAND_SPECS } from './ppt-commands-schema.mjs';
import { MEDIA_RENAME_COMMAND_SPECS } from './shotbox-logic.mjs';
import { POPOUT_COMMAND_SPECS } from './layout-dock-logic.mjs';
import { STUDY_COMMAND_SPECS } from './study-prefs-logic.mjs';

export const CUE_TYPES = Object.freeze(['ppt', 'pdf', 'word', 'video', 'image', 'web', 'text', 'audio']);
export const SLOTS = Object.freeze(['pvw', 'pgm']);
export const DOC_VIEW_MODES = Object.freeze(['fit-page', 'fit-width', 'fit-full']);

export const COMMAND_SPECS = Object.freeze({
  RUNDOWN_ADD: {
    description: '新增素材卡片至今日流程隊列（支援 ppt / video / image / web / text）',
    params: {
      id: { type: 'string', required: false, desc: '選填自訂 ID，未填自動產生' },
      type: { type: 'string', required: true, enum: CUE_TYPES, desc: '素材類型' },
      title: { type: 'string', required: true, desc: '顯示標題' },
      source: { type: 'string', required: true, desc: '本機檔案路徑、網址或文字卡內容' },
      meta: { type: 'object', required: false, desc: '附加設定（如字級、起始頁碼、副標）' }
    }
  },
  RUNDOWN_REMOVE: {
    description: '從課程流程移除指定卡片',
    params: {
      cueId: { type: 'string', required: true, desc: '流程卡片 ID' }
    }
  },
  RUNDOWN_REORDER: {
    description: '調整課程流程卡片順序（拖曳排序）',
    params: {
      cueId: { type: 'string', required: true, desc: '要移動的流程卡片 ID' },
      toIndex: { type: 'number', required: true, desc: '目標索引位置（0 起算）' }
    }
  },
  RUNDOWN_CLEAR: { description: '清空所有課程流程項目', params: {} },
  DECK_LOAD_SLOT: {
    description: '將流程隊列中的指定素材載入預覽 (pvw) 或現場播出 (pgm) 槽位',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      cueId: { type: 'string', required: true, desc: '流程卡片 ID' }
    }
  },
  DECK_CUT: {
    description: '0 毫秒無縫交換 PVW（預覽）與 PGM（現場播出）槽位畫面',
    params: {
      transitionMs: { type: 'number', required: false, desc: '淡入淡出毫秒數（預設 180ms，0 為硬切）' }
    }
  },
  DECK_BLACKOUT: {
    description: '切換或設定舞台緊急全黑遮罩（Blackout）',
    params: {
      active: { type: 'boolean', required: true, desc: 'true 進入黑屏，false 解除黑屏' }
    }
  },
  PPT_STEP: {
    description: '推進或倒退指定槽位的原生 PowerPoint（100% 觸發頁內逐點擊動畫）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      dir: { type: 'string', required: true, enum: ['next', 'prev'], desc: 'next 下一動 / prev 上一動' }
    }
  },
  PPT_GOTO: {
    description: '將指定槽位的原生 PowerPoint 直接跳至第 N 張投影片',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      slide: { type: 'number', required: true, desc: '1-based 投影片編號' }
    }
  },
  PPT_CLICK: {
    description: '依歸一化比例座標 (0~1, 0~1) 直接點擊指定槽位 PowerPoint 畫面上的按鈕、超連結或動畫區域（不移動系統滑鼠）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      x: { type: 'number', required: true, desc: '水平比例座標 (0.0 ~ 1.0)' },
      y: { type: 'number', required: true, desc: '垂直比例座標 (0.0 ~ 1.0)' }
    }
  },
  LASER_SET: {
    description: '控制舞台虛擬紅點雷射筆開關與位置（僅在 PGM 預覽指點時顯示於大舞台）',
    params: {
      enabled: { type: 'boolean', required: false, desc: '是否啟用雷射筆模式' },
      active: { type: 'boolean', required: false, desc: '紅點是否目前顯示中' },
      x: { type: 'number', required: false, desc: '水平比例座標 (0.0 ~ 1.0)' },
      y: { type: 'number', required: false, desc: '垂直比例座標 (0.0 ~ 1.0)' }
    }
  },
  MEDIA_CONTROL: {
    description: '控制影片或內嵌網頁之播放、暫停、時間軸跳轉、相對加減秒與倍速',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      action: { type: 'string', required: true, enum: ['play', 'pause', 'toggle', 'seek', 'seekRelative', 'setRate'], desc: '控制動作' },
      time: { type: 'number', required: false, desc: 'seek 目標秒數或 seekRelative 相對秒數' },
      rate: { type: 'number', required: false, desc: 'setRate 目標倍速 (0.5 ~ 2.0)' }
    }
  },
  WEB_ZOOM: {
    description: '獨立調整指定槽位內嵌網頁（大慈恩／廣論）之縮放字級倍率',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      zoomFactor: { type: 'number', required: true, desc: '縮放倍率（0.5 ~ 3.0）' }
    }
  },
  WEB_INTERACT: {
    description: '依歸一化比例座標 (0~1, 0~1) 直接點擊或滾輪捲動指定槽位的真實背景網頁（支援廣論播放器、大慈恩手抄稿、YouTube）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      action: { type: 'string', required: true, enum: ['click', 'wheel'], desc: '互動類型：click 點擊 / wheel 滾輪捲動' },
      x: { type: 'number', required: true, desc: '水平比例座標 (0.0 ~ 1.0)' },
      y: { type: 'number', required: true, desc: '垂直比例座標 (0.0 ~ 1.0)' },
      deltaY: { type: 'number', required: false, desc: '滾輪垂直捲動量（正值向下捲、負值向上捲）' }
    }
  },
  DSK_SET_CLOCK: {
    description: '開關頂層疊加（DSK）「現在時間」（支援 4 版式 / 7 字型 / 4 主題 / 5 背景）',
    params: {
      visible: { type: 'boolean', required: true, desc: '是否顯示' },
      position: { type: 'string', required: false, enum: ['top-right', 'top-left', 'bottom-right', 'bottom-left'], desc: '角落位置' },
      layout: { type: 'string', required: false, enum: ['box', 'plaque', 'ring', 'hero'], desc: '視覺版式' },
      theme: { type: 'string', required: false, desc: '主題樣式 (dark-glass / warm-light / gold-classic / text-shadow)' },
      fontId: { type: 'string', required: false, desc: '字型 ID (system / sans / serif / kai / round / bebas / digital)' },
      backdrop: { type: 'string', required: false, desc: '美術背景 ID (night / lotus / paper / frame-gold / frame-paper)' },
      heading: { type: 'string', required: false, desc: '選填上方標題文字' }
    }
  },
  DSK_SET_COUNTDOWN: {
    description: '開關頂層疊加（DSK）「倒數計時器」（支援固定秒數／目標時刻／歸零自動撤下／4 版式）',
    params: {
      visible: { type: 'boolean', required: true, desc: '是否顯示' },
      seconds: { type: 'number', required: false, desc: '倒數秒數（如 300 代表 5 分鐘）' },
      targetTime: { type: 'string', required: false, desc: '目標時刻 (HH:mm，例如 19:30)' },
      label: { type: 'string', required: false, desc: '前綴標題（如「距離開講」）' },
      expiredText: { type: 'string', required: false, desc: '歸零時顯示文字（如「法會開始」）' },
      autoHideOnExpire: { type: 'boolean', required: false, desc: '歸零 3 秒後是否自動撤下' },
      layout: { type: 'string', required: false, enum: ['box', 'plaque', 'ring', 'hero'], desc: '視覺版式' },
      theme: { type: 'string', required: false, desc: '主題樣式' },
      fontId: { type: 'string', required: false, desc: '字型 ID' },
      backdrop: { type: 'string', required: false, desc: '美術背景 ID' },
      heading: { type: 'string', required: false, desc: '大標題文字' }
    }
  },
  DSK_SET_CARD: {
    description: '開關頂層疊加（DSK）「下三分之一標題字卡 / 公告條」',
    params: {
      visible: { type: 'boolean', required: true, desc: '是否顯示' },
      title: { type: 'string', required: false, desc: '主標題文字' },
      subtitle: { type: 'string', required: false, desc: '副標題文字' },
      theme: { type: 'string', required: false, enum: ['bauhaus-dark', 'broadcast-red', 'warm-gold', 'dark-glass', 'warm-light', 'gold-classic', 'text-shadow'], desc: '視覺主題' },
      fontId: { type: 'string', required: false, desc: '字型 ID' },
      clearOnCut: { type: 'boolean', required: false, desc: '是否在下次 CUT 時自動撤下' }
    }
  },
  DSK_APPLY_TEMPLATE: {
    description: '一鍵將 8 款內建或自訂視覺版型套用至時鐘或倒數計時器',
    params: {
      target: { type: 'string', required: true, enum: ['clock', 'countdown'], desc: '目標 DSK 通道' },
      templateId: { type: 'string', required: true, desc: '版型 ID (capsule / dharma / course / hero-night / hero-lotus / hero-paper / ring / digital / my-*)' },
      visible: { type: 'boolean', required: false, desc: '是否同時顯示於舞台' }
    }
  },
  DSK_SAVE_FAVORITE: {
    description: '保存或覆寫 DSK 4 格視覺最愛收藏（支援將當前設計存為自訂版型）',
    params: {
      channel: { type: 'string', required: true, enum: ['clk', 'tmr', 'card'], desc: '通道 (clk / tmr / card)' },
      kind: { type: 'string', required: false, enum: ['template', 'font', 'backdrop'], desc: '收藏類別' },
      slotIndex: { type: 'number', required: false, enum: [0, 1, 2, 3], desc: '最愛格位 0~3' },
      value: { type: 'string', required: false, desc: '收藏值 (版型/字型/背景 ID)' },
      saveAsTemplateLabel: { type: 'string', required: false, desc: '選填：將當前樣式存為我的版型並放入指定最愛格' }
    }
  },
  BLACKBOX_CAPTURE: {
    description: '一鍵觸發黑盒子打包（最近 60 秒舞台畫面錄影 ＋ 最近 5 分鐘完整操作與異常事件）',
    params: {
      reason: { type: 'string', required: false, desc: '選填問題備註' }
    }
  },
  DOC_STEP: {
    description: '推進或倒退指定槽位的 PDF / Word 文件（滿寬模式下先上下分段，超界自動換頁並復位 100%）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      dir: { type: 'string', required: true, enum: ['next', 'prev'], desc: 'next 下一段/頁 / prev 上一段/頁' }
    }
  },
  DOC_GOTO: {
    description: '將指定槽位的 PDF / Word 文件直接跳至第 N 頁與分段（自動復位 100%）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      page: { type: 'number', required: true, desc: '1-based 頁碼' },
      segment: { type: 'number', required: false, desc: '0-based 分段編號（選填）' }
    }
  },
  DOC_VIEW_MODE: {
    description: '切換指定槽位文件的顯示模式（整頁 fit-page / 滿寬分段 fit-width / 全滿版 fit-full）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      viewMode: { type: 'string', required: true, enum: DOC_VIEW_MODES, desc: '閱讀模式' }
    }
  },
  DOC_ZOOM: {
    description: '控制指定槽位 PDF / Word 之無損向量局部放大（1.0~4.0x，支援指哪放大哪與重置）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      zoom: { type: 'number', required: false, desc: '目標倍率（1.0 ~ 4.0）' },
      cursorNormX: { type: 'number', required: false, desc: '游標 X 比例（0 ~ 1）' },
      cursorNormY: { type: 'number', required: false, desc: '游標 Y 比例（0 ~ 1）' },
      panX: { type: 'number', required: false, desc: '直接指定水平偏移像素' },
      panY: { type: 'number', required: false, desc: '直接指定垂直偏移像素' },
      reset: { type: 'boolean', required: false, desc: 'true 重置回 100%' }
    }
  },
  DOC_SYNC_META: {
    description: '回報 PDF 載入後偵測到的總頁數與首頁尺寸（自動套用智慧預設模式）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      pageCount: { type: 'number', required: true, desc: 'PDF 總頁數' },
      pageWidth: { type: 'number', required: true, desc: '當前頁原始寬度' },
      pageHeight: { type: 'number', required: true, desc: '當前頁原始高度' }
    }
  },
  LIBRARY_ADD: {
    description: '將素材（含檔案／網址／字卡）永久匯入並隔離保存至跨場次素材庫',
    params: {
      id: { type: 'string', required: false, desc: '選填自訂 ID' },
      type: { type: 'string', required: true, enum: CUE_TYPES, desc: '素材類型' },
      title: { type: 'string', required: true, desc: '顯示名稱' },
      source: { type: 'string', required: true, desc: '檔案路徑、網址或文字內容' },
      meta: { type: 'object', required: false, desc: '附加設定' }
    }
  },
  LIBRARY_REMOVE: {
    description: '從永久素材庫刪除素材並自動清理失效的 Shotbox 綁定',
    params: {
      libraryId: { type: 'string', required: true, desc: '素材庫項目 ID' }
    }
  },
  LIBRARY_LOAD: {
    description: '從永久素材庫觸發載入（主畫面素材冪等加入今日流程；純音訊直切背景純放音不蓋畫面）',
    params: {
      libraryId: { type: 'string', required: true, desc: '素材庫項目 ID' },
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' }
    }
  },
  SHOTBOX_ASSIGN: {
    description: '將素材或流程項目放入「常用」6 格（皆空或傳空字串可清空該格）',
    params: {
      padId: { type: 'number', required: true, enum: [1, 2, 3, 4, 5, 6], desc: '格位編號 1~6' },
      libraryId: { type: 'string', required: false, desc: '素材庫項目 ID（空字串代表清除）' },
      cueId: { type: 'string', required: false, desc: '課程流程項目 ID（直接存入常用）' },
      item: { type: 'object', required: false, desc: '直接指定常用項目物件 { id, type, title, source, meta }' },
      customLabel: { type: 'string', required: false, desc: '自訂短名（最多 40 字）' }
    }
  },
  SHOTBOX_MODE: {
    description: '切換 6-Pad Shotbox 觸發目標模式（送 PVW 或 直上 PGM）',
    params: {
      triggerMode: { type: 'string', required: true, enum: SLOTS, desc: 'pvw 或 pgm' }
    }
  },
  SHOTBOX_TRIGGER: {
    description: '觸發 6-Pad Shotbox 指定按鍵（不塞流程隊列；純音檔直接切換背景純放音）',
    params: {
      padId: { type: 'number', required: true, enum: [1, 2, 3, 4, 5, 6], desc: '按鍵編號 1~6' }
    }
  },
  BG_AUDIO_PLAY: {
    description: '播放背景純音訊（不影響舞台目前畫面；可指定流程 cueId 或直接給 source）',
    params: {
      cueId: { type: 'string', required: false, desc: '課程流程音訊卡片 ID' },
      title: { type: 'string', required: false, desc: '顯示名稱' },
      source: { type: 'string', required: false, desc: '音訊檔案路徑' }
    }
  },
  BG_AUDIO_STOP: { description: '立即停止當前背景純音訊播放（不影響舞台畫面）', params: {} },
  AMRTF_ADD: {
    description: '依大慈恩 12 大系列規則建構手抄稿/開示網頁卡片，加入今日流程並可選載入 PVW/PGM 或存永久素材庫',
    params: {
      seriesId: { type: 'string', required: false, desc: '系列 ID（ggl, sam, vip, gl-nanputuo 等，未填預設 ggl）' },
      lessonInput: { type: 'string', required: false, desc: '講次編號或代號（如 0566、12A、0）' },
      rawUrl: { type: 'string', required: false, desc: '選填直接貼入之 amrtf.org 網址' },
      slot: { type: 'string', required: false, enum: ['none', 'pvw', 'pgm'], desc: '是否順手載入 PVW 或 PGM' },
      saveToLibrary: { type: 'boolean', required: false, desc: 'true 同時保存至永久素材庫' }
    }
  },
  WEB_PARSE_ADD: {
    description: '智慧解析廣論範圍播放器 (lamrimlink / lamrim.xyz) 或 YouTube 連結（支援多行標題配對），加入今日流程',
    params: {
      rawText: { type: 'string', required: true, desc: '網址或含標題的多行文字' },
      slot: { type: 'string', required: false, enum: ['none', 'pvw', 'pgm'], desc: '是否將首筆載入 PVW 或 PGM' },
      saveToLibrary: { type: 'boolean', required: false, desc: 'true 同時保存至永久素材庫' }
    }
  },
  VOICE_CONTROL: {
    description: '控制與同步離線語音控場開關、引導詞模式、收音靈敏度與引導詞清單',
    params: {
      listening: { type: 'boolean', required: false, desc: 'true 開啟主控台麥克風監聽，false 關閉監聽' },
      requireWakeWord: { type: 'boolean', required: false, desc: 'true 需喊引導詞或按住 Ctrl 才觸發' },
      sensitivity: { type: 'number', required: false, desc: '收音靈敏度 (10~95，越低越抗噪)' },
      wakeWords: { type: 'object', required: false, desc: '選填引導詞設定物件 { list: string[] }' }
    }
  },
  STAGE_WINDOW: {
    description: '開關單螢幕模式下的「唯一合成舞台」視窗顯示／隱藏（供 Zoom 分享或單螢幕檢視；外接第二螢幕時自動全螢幕）',
    params: {
      visible: { type: 'boolean', required: false, desc: 'true 顯示舞台窗，false 隱藏（省略則自動切換開關）' }
    }
  },
  ...PPT_HELPER_COMMAND_SPECS,
  ...MEDIA_RENAME_COMMAND_SPECS,
  ...POPOUT_COMMAND_SPECS,
  ...STUDY_COMMAND_SPECS
});

/**
 * 驗證指令物件是否符合強型別規範（物理杜絕未知指令靜默 HTTP 200 失敗）
 * @param {unknown} command
 * @returns {{ ok: true, cmd: string, payload: Record<string, any> } | { ok: false, code: string, error: string }}
 */
export function validateCommand(command) {
  if (!command || typeof command !== 'object') {
    return { ok: false, code: 'INVALID_PACKET', error: 'Command must be a JSON object' };
  }
  const cmd = String(command.cmd || command.type || '').trim();
  if (!cmd || !Object.prototype.hasOwnProperty.call(COMMAND_SPECS, cmd)) {
    return {
      ok: false,
      code: 'UNKNOWN_COMMAND',
      error: `Unknown command "${cmd}". Allowed: ${Object.keys(COMMAND_SPECS).join(', ')}`
    };
  }

  const spec = COMMAND_SPECS[cmd];
  const payload = {};
  for (const [key, rule] of Object.entries(spec.params)) {
    const val = command[key];
    if (val === undefined || val === null) {
      if (rule.required) {
        return { ok: false, code: 'MISSING_PARAM', error: `Command ${cmd} requires parameter "${key}"` };
      }
      continue;
    }
    if (rule.type === 'number' && (typeof val !== 'number' || Number.isNaN(val))) {
      return { ok: false, code: 'TYPE_MISMATCH', error: `Parameter "${key}" in ${cmd} must be a number` };
    }
    if (rule.type === 'boolean' && typeof val !== 'boolean') {
      return { ok: false, code: 'TYPE_MISMATCH', error: `Parameter "${key}" in ${cmd} must be a boolean` };
    }
    if (rule.type === 'string' && typeof val !== 'string') {
      return { ok: false, code: 'TYPE_MISMATCH', error: `Parameter "${key}" in ${cmd} must be a string` };
    }
    if (rule.type === 'object' && (typeof val !== 'object' || Array.isArray(val))) {
      return { ok: false, code: 'TYPE_MISMATCH', error: `Parameter "${key}" in ${cmd} must be an object` };
    }
    if (rule.enum && !rule.enum.includes(val)) {
      return {
        ok: false,
        code: 'ENUM_MISMATCH',
        error: `Parameter "${key}" in ${cmd} must be one of [${rule.enum.join(', ')}]`
      };
    }
    payload[key] = val;
  }

  return { ok: true, cmd, payload };
}

/**
 * 匯出供 AI / MCP Agent 讀取之自描述系統規格說明書
 */
export function getAiCapabilitySchema() {
  return {
    product: 'OneStage (壹舞台)',
    architecture: 'Single-Canvas Electron Compositor + Koffi Native COM + WGC 60fps Stream',
    principles: [
      '單一純 JSON 狀態樹（Single State Tree）',
      '人類 UI 與 AI Agent 共用唯一 CommandBus',
      '單一舞台視窗合成（0 Z-Order 互搶、0 PowerShell、0 WPF 重工）'
    ],
    endpoints: {
      schema: 'GET /api/ai/schema',
      state: 'GET /api/ai/state',
      dispatch: 'POST /api/ai/dispatch',
      screenshot: 'GET /api/ai/screenshot?target=stage|console',
      blackbox: 'POST /api/ai/blackbox',
      voiceMacros: 'GET /api/voice/macros',
      voiceRecord: 'POST /api/voice/record',
      voiceRecognize: 'POST /api/voice/recognize',
      voiceAlias: 'POST /api/voice/alias',
      voiceLearnMiss: 'POST /api/voice/learn-miss',
      voiceWakeRecord: 'POST /api/voice/wake/record',
      voiceSettings: 'POST /api/voice/settings'
    },
    commands: COMMAND_SPECS
  };
}
