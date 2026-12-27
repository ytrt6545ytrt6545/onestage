/**
 * OneStage (壹舞台) — DSK 頂層疊加（時鐘／倒數／字卡／版型／最愛）指令規格
 * 由 command-schema.mjs 聚合為單一 CommandBus 契約（人類 UI 與 AI 100% 同源）。
 */

export const DSK_COMMAND_SPECS = Object.freeze({
  DSK_SET_CLOCK: {
    description: '開關頂層疊加（DSK）「現在時間」（支援 5 版式 / 7 字型 / 5 主題 / 5 檔陰影＋手動 / 自訂文字色 / 5 背景）',
    params: {
      visible: { type: 'boolean', required: true, desc: '是否顯示' },
      position: { type: 'string', required: false, enum: ['top-right', 'top-left', 'bottom-right', 'bottom-left'], desc: '角落位置' },
      clockFormat: { type: 'string', required: false, enum: ['HH:mm', 'HH:mm:ss'], desc: '時間顯示格式' },
      showDate: { type: 'boolean', required: false, desc: '是否顯示日期星期' },
      tie: { type: 'boolean', required: false, desc: '是否鎖定 TIE 跟隨 CUT 切換' },
      fadeMs: { type: 'number', required: false, desc: 'AUTO 淡入淡出毫秒數 (0=硬切, 450=淡化)' },
      layout: { type: 'string', required: false, enum: ['bare', 'box', 'plaque', 'ring', 'hero'], desc: '視覺版式' },
      theme: { type: 'string', required: false, desc: '主題樣式 (dark-glass / warm-light / gold-classic / text-shadow / broadcast-red)' },
      textColor: { type: 'string', required: false, desc: '自訂文字顏色 (#rrggbb，留空則跟隨主題)' },
      shadowStyle: { type: 'string', required: false, enum: ['none', 'soft', 'strong', 'outline', 'custom', 'glow'], desc: '陰影樣式（無／柔和／清晰／描邊／手動）' },
      shadowColor: { type: 'string', required: false, desc: '手動陰影顏色 (#rrggbb)' },
      shadowBlur: { type: 'number', required: false, desc: '手動陰影擴散百分比 (0~100)' },
      shadowOffset: { type: 'number', required: false, desc: '手動陰影距離百分比 (0~100)' },
      fontId: { type: 'string', required: false, desc: '字型 ID (system / sans / serif / kai / round / bebas / digital)' },
      backdrop: { type: 'string', required: false, desc: '美術背景 ID (night / lotus / paper / frame-gold / frame-paper)' },
      heading: { type: 'string', required: false, desc: '選填上方標題文字' }
    }
  },
  DSK_SET_COUNTDOWN: {
    description: '開關頂層疊加（DSK）「倒數計時器」（支援固定秒數／目標時刻／歸零自動撤下／5 版式；播出中省略 seconds 與 targetTime 可僅更新外觀而不重置倒數秒數）',
    params: {
      visible: { type: 'boolean', required: true, desc: '是否顯示' },
      timerMode: { type: 'string', required: false, enum: ['duration', 'targetTime'], desc: '倒數模式：固定時長或目標時刻' },
      seconds: { type: 'number', required: false, desc: '倒數秒數（如 300 代表 5 分鐘）' },
      targetTime: { type: 'string', required: false, desc: '目標時刻 (HH:mm，例如 19:30)' },
      label: { type: 'string', required: false, desc: '前綴標題（如「距離開講」）' },
      expiredText: { type: 'string', required: false, desc: '歸零時顯示文字（如「法會開始」）' },
      autoHideOnExpire: { type: 'boolean', required: false, desc: '歸零 3 秒後是否自動撤下' },
      tie: { type: 'boolean', required: false, desc: '是否鎖定 TIE 跟隨 CUT 切換' },
      fadeMs: { type: 'number', required: false, desc: 'AUTO 淡入淡出毫秒數 (0=硬切, 450=淡化)' },
      layout: { type: 'string', required: false, enum: ['bare', 'box', 'plaque', 'ring', 'hero'], desc: '視覺版式' },
      theme: { type: 'string', required: false, desc: '主題樣式' },
      textColor: { type: 'string', required: false, desc: '自訂文字顏色 (#rrggbb，留空則跟隨主題)' },
      shadowStyle: { type: 'string', required: false, enum: ['none', 'soft', 'strong', 'outline', 'custom', 'glow'], desc: '陰影樣式（無／柔和／清晰／描邊／手動）' },
      shadowColor: { type: 'string', required: false, desc: '手動陰影顏色 (#rrggbb)' },
      shadowBlur: { type: 'number', required: false, desc: '手動陰影擴散百分比 (0~100)' },
      shadowOffset: { type: 'number', required: false, desc: '手動陰影距離百分比 (0~100)' },
      fontId: { type: 'string', required: false, desc: '字型 ID' },
      backdrop: { type: 'string', required: false, desc: '美術背景 ID' },
      heading: { type: 'string', required: false, desc: '大標題文字' }
    }
  },
  DSK_SET_CARD: {
    description: '開關頂層疊加（DSK 1 字幕 / DSK 2 角標，獨立雙層可同時顯示）',
    params: {
      channel: { type: 'string', required: false, enum: ['dsk1', 'dsk2'], desc: '目標層：dsk1 下三分之一字幕（預設）／dsk2 左上角標' },
      visible: { type: 'boolean', required: true, desc: '是否顯示' },
      title: { type: 'string', required: false, desc: '主標題文字' },
      subtitle: { type: 'string', required: false, desc: '副標題文字' },
      theme: { type: 'string', required: false, enum: ['bauhaus-dark', 'broadcast-red', 'warm-gold', 'dark-glass', 'warm-light', 'gold-classic', 'text-shadow'], desc: '視覺主題' },
      textColor: { type: 'string', required: false, desc: '自訂文字顏色 (#rrggbb，留空則跟隨主題)' },
      shadowStyle: { type: 'string', required: false, enum: ['none', 'soft', 'strong', 'outline', 'custom', 'glow'], desc: '陰影樣式（無／柔和／清晰／描邊／手動）' },
      shadowColor: { type: 'string', required: false, desc: '手動陰影顏色 (#rrggbb)' },
      shadowBlur: { type: 'number', required: false, desc: '手動陰影擴散百分比 (0~100)' },
      shadowOffset: { type: 'number', required: false, desc: '手動陰影距離百分比 (0~100)' },
      fontId: { type: 'string', required: false, desc: '字型 ID' },
      align: { type: 'string', required: false, enum: ['left', 'center', 'right'], desc: '文字對齊' },
      posX: { type: 'number', required: false, desc: '水平座標百分比 (0~100)' },
      posY: { type: 'number', required: false, desc: '垂直座標百分比 (0~100)' },
      tie: { type: 'boolean', required: false, desc: '是否鎖定 TIE 跟隨切換' },
      fadeMs: { type: 'number', required: false, desc: 'AUTO 淡入淡出毫秒數 (0=硬切, 450=淡化)' },
      sourceType: { type: 'string', required: false, enum: ['text', 'image', 'ppt'], desc: '內容來源：打字／圖片／PPT' },
      sourcePath: { type: 'string', required: false, desc: '圖片或 PPT 去背素材路徑／網址' },
      keyMode: { type: 'string', required: false, enum: ['alpha', 'luma-black', 'luma-white', 'chroma-green'], desc: '去背模式：透明原圖／去黑底／去白底／綠幕去背' },
      clearOnCut: { type: 'boolean', required: false, desc: '是否在下次 CUT 時自動撤下' }
    }
  },
  DSK_ALL_OFF: {
    description: '一鍵全滅：同時關閉 DSK 1 字幕、DSK 2 角標、CLK 時鐘與 TMR 倒數',
    params: {}
  },
  DSK_TIMER_ADJUST: {
    description: '倒數計時器即時微調（加減秒數、暫停／繼續、重置）',
    params: {
      deltaSec: { type: 'number', required: false, desc: '增減秒數（如 -60 或 60）' },
      togglePause: { type: 'boolean', required: false, desc: '切換暫停／繼續' },
      reset: { type: 'boolean', required: false, desc: '依目前 durationSec 重置倒數' }
    }
  },
  DSK_SET_TRANSFORM: {
    description: '調整任一 DSK 通道自由座標 (posX/posY 百分比) 與縮放倍率 (scale 0.5~2.5)',
    params: {
      channel: { type: 'string', required: true, enum: ['dsk1', 'dsk2', 'clk', 'tmr'], desc: '目標通道' },
      posX: { type: 'number', required: false, desc: '水平座標百分比 (2~98)' },
      posY: { type: 'number', required: false, desc: '垂直座標百分比 (2~98)' },
      scale: { type: 'number', required: false, desc: '縮放倍率 (0.5~2.5)' }
    }
  },
  DSK_TICK_PRUNE: {
    description: '後端倒數歸零自動撤下巡檢（滿 3 秒真實將 countdown.visible 設為 false）',
    params: {}
  },
  DSK_APPLY_TEMPLATE: {
    description: '一鍵將 10 款內建或自訂視覺版型（含出廠預設 fresh-bare 清新無框、minimal-bare 簡約無框）套用至時鐘或倒數計時器',
    params: {
      target: { type: 'string', required: true, enum: ['clock', 'countdown'], desc: '目標 DSK 通道' },
      templateId: { type: 'string', required: true, desc: '版型 ID (fresh-bare / minimal-bare / capsule / dharma / course / hero-night / hero-lotus / hero-paper / ring / digital / my-*)' },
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
      saveAsTemplateLabel: { type: 'string', required: false, desc: '選填：將當前樣式存為我的版型並放入指定最愛格' },
      layout: { type: 'string', required: false, desc: '選填：直接指定要儲存的版型 (bare/box/plaque/ring/hero)' },
      fontId: { type: 'string', required: false, desc: '選填：直接指定要儲存的字型 ID' },
      theme: { type: 'string', required: false, desc: '選填：直接指定要儲存的配色主題 ID' },
      backdrop: { type: 'string', required: false, desc: '選填：直接指定要儲存的背景 ID' },
      heading: { type: 'string', required: false, desc: '選填：直接指定要儲存的標題文字' },
      textColor: { type: 'string', required: false, desc: '自訂文字顏色 (#rrggbb，留空則跟隨主題)' },
      shadowStyle: { type: 'string', required: false, desc: '陰影樣式（none/soft/strong/outline/custom）' },
      shadowColor: { type: 'string', required: false, desc: '手動陰影顏色 (#rrggbb)' },
      shadowBlur: { type: 'number', required: false, desc: '手動陰影擴散百分比 (0~100)' },
      shadowOffset: { type: 'number', required: false, desc: '手動陰影距離百分比 (0~100)' }
    }
  },
  DSK_DRAFT_SET: {
    description: 'AI 副駕安全閥：僅更新 DSK 2.0 編輯草稿（state.dskDraft），同步顯示於主控台右方 16:9 預覽框，絕不更動正在播出的大螢幕',
    params: {
      channel: { type: 'string', required: true, enum: ['tmr', 'clk', 'dsk1', 'dsk2'], desc: '目標草稿通道 (tmr 倒數 / clk 時間 / dsk1 字幕 / dsk2 角標)' },
      selectChannel: { type: 'boolean', required: false, desc: '是否同步切換主控台 DSK 預覽頁籤至此通道（預設 true）' },
      templateId: { type: 'string', required: false, desc: '選填：先套用指定套裝版型 ID (fresh-bare / minimal-bare / capsule / dharma / course / hero-night / hero-lotus / hero-paper / ring / digital / my-*)' },
      anchor: { type: 'string', required: false, enum: ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center', 'hero'], desc: '選填：一鍵貼角／置中／全螢幕' },
      posX: { type: 'number', required: false, desc: '水平座標百分比 (2~98)' },
      posY: { type: 'number', required: false, desc: '垂直座標百分比 (2~98)' },
      scale: { type: 'number', required: false, desc: '縮放倍率 (0.5~2.5)' },
      layout: { type: 'string', required: false, enum: ['bare', 'box', 'plaque', 'ring', 'hero'], desc: '視覺版式' },
      fontId: { type: 'string', required: false, desc: '字型 ID' },
      theme: { type: 'string', required: false, desc: '主題樣式 (dark-glass / warm-light / gold-classic / text-shadow / broadcast-red)' },
      textColor: { type: 'string', required: false, desc: '自訂文字顏色 (#rrggbb，留空則跟隨主題)' },
      shadowStyle: { type: 'string', required: false, enum: ['none', 'soft', 'strong', 'outline', 'custom', 'glow'], desc: '陰影樣式（無／柔和／清晰／描邊／手動）' },
      shadowColor: { type: 'string', required: false, desc: '手動陰影顏色 (#rrggbb)' },
      shadowBlur: { type: 'number', required: false, desc: '手動陰影擴散百分比 (0~100)' },
      shadowOffset: { type: 'number', required: false, desc: '手動陰影距離百分比 (0~100)' },
      backdrop: { type: 'string', required: false, desc: '美術背景 ID（留空為無背景）' },
      heading: { type: 'string', required: false, desc: '上方標題文字' },
      timerMode: { type: 'string', required: false, enum: ['duration', 'targetTime'], desc: '倒數模式（tmr 專用）' },
      durationSec: { type: 'number', required: false, desc: '倒數秒數（tmr 專用）' },
      targetTime: { type: 'string', required: false, desc: '目標時刻 HH:mm（tmr 專用）' },
      label: { type: 'string', required: false, desc: '倒數前綴標題（tmr 專用，同步 heading）' },
      expiredText: { type: 'string', required: false, desc: '歸零顯示文字（tmr 專用）' },
      autoHideOnExpire: { type: 'boolean', required: false, desc: '歸零 3 秒後自動撤下（tmr 專用）' },
      clockFormat: { type: 'string', required: false, enum: ['HH:mm', 'HH:mm:ss'], desc: '時間顯示格式（clk 專用）' },
      showDate: { type: 'boolean', required: false, desc: '是否顯示日期星期（clk 專用）' },
      position: { type: 'string', required: false, enum: ['top-right', 'top-left', 'bottom-right', 'bottom-left'], desc: '角落位置（clk 專用）' },
      title: { type: 'string', required: false, desc: '主標題文字（dsk1/dsk2 專用）' },
      subtitle: { type: 'string', required: false, desc: '副標題文字（dsk1/dsk2 專用）' },
      align: { type: 'string', required: false, enum: ['left', 'center', 'right'], desc: '文字對齊（dsk1/dsk2 專用）' },
      clearOnCut: { type: 'boolean', required: false, desc: '下次 CUT 自動撤下（dsk1/dsk2 專用）' },
      sourceType: { type: 'string', required: false, enum: ['text', 'image', 'ppt'], desc: '內容來源（dsk1/dsk2 專用）' },
      sourcePath: { type: 'string', required: false, desc: '素材路徑或網址（dsk1/dsk2 專用）' },
      keyMode: { type: 'string', required: false, enum: ['alpha', 'luma-black', 'luma-white', 'chroma-green'], desc: '去背模式（dsk1/dsk2 專用）' }
    }
  },
  DSK_DRAFT_COMMIT: {
    description: '將指定通道（或當前預覽通道）的 DSK 草稿推送上屏至大螢幕並清除未上屏標記（播出中未改時間時保留倒數秒數）',
    params: {
      channel: { type: 'string', required: false, enum: ['tmr', 'clk', 'dsk1', 'dsk2'], desc: '要推送上屏的通道（省略則使用目前 activeChannel）' },
      fadeMs: { type: 'number', required: false, desc: '淡入淡出毫秒數 (0~2000，預設 450)' }
    }
  },
  DSK_DRAFT_REVERT: {
    description: '還原指定通道的 DSK 草稿：預設還原為目前線上狀態，或設 resetStyle=true 僅將草稿重設為出廠預設（不動大螢幕）',
    params: {
      channel: { type: 'string', required: false, enum: ['tmr', 'clk', 'dsk1', 'dsk2'], desc: '目標通道（省略則使用目前 activeChannel）' },
      resetStyle: { type: 'boolean', required: false, desc: 'true=還原草稿為出廠預設樣式（不影響線上大螢幕）' }
    }
  }
});
