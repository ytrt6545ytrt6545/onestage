/**
 * OneStage (壹舞台) — DSK 頂層疊加（時鐘／倒數／字卡／版型／最愛）指令規格
 * 由 command-schema.mjs 聚合為單一 CommandBus 契約（人類 UI 與 AI 100% 同源）。
 */

export const DSK_COMMAND_SPECS = Object.freeze({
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
  }
});
