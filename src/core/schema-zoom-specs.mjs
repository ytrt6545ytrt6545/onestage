/**
 * OneStage (壹舞台) — Zoom 會議模式指令規格（Ticket 02）
 * 由 command-schema.mjs 聚合進唯一 CommandBus 契約，人類 UI 與 AI 100% 同源。
 */

export const ZOOM_COMMAND_SPECS = Object.freeze({
  ZOOM_MODE_SET: {
    description: '開啟或關閉 Zoom 會議模式與虛擬螢幕淨空結界；開啟時背景每 800ms 巡檢 Zoom 分享狀態並自動將落入虛擬螢幕的 Zoom 黑塊／浮窗搬回主螢幕右上角',
    params: {
      enabled: { type: 'boolean', required: true, desc: 'true＝開啟 Zoom 會議模式，false＝關閉並停止輪詢' },
      quarantineEnabled: { type: 'boolean', required: false, desc: '是否啟用虛擬螢幕淨空結界自動驅離（預設 true）' },
      autoFlip: { type: 'boolean', required: false, desc: '預留主從自動翻轉旗標（Ticket 03）' },
      autoPauseOnStopShare: { type: 'boolean', required: false, desc: '預留停分享自動暫停音訊旗標（Ticket 03/05）' }
    }
  },
  ZOOM_PROBE: {
    description: '立即探測 Zoom.exe / CptHost.exe 可見視窗、分享狀態（ZPFloatToolbarClass）與落入虛擬螢幕數量，回寫 state.zoom',
    params: {}
  },
  ZOOM_EVICT_VIRTUAL: {
    description: '手動執行一次虛擬螢幕淨空結界，將落入虛擬螢幕的所有 Zoom 視窗（排除純陰影層）搬回主螢幕安全角落，回寫 state.zoom',
    params: {}
  },
  ZOOM_SHARE_TRIGGER: {
    description: '聚焦 Zoom 並送出 Alt+S 叫出畫面分享選單，由使用者親點「螢幕 2」開始分享；Zoom 未啟動回傳 ZOOM_NOT_RUNNING',
    params: {}
  },
  ZOOM_SHARE_STOP: {
    description: '優雅停止 Zoom 分享（送出 Alt+S，不拔虛擬螢幕），依 autoFlip 自動將 Zoom 帶回 100% 前景，並觸發預留之停分享音訊暫停回呼；Zoom 未啟動回傳 ZOOM_NOT_RUNNING',
    params: {}
  },
  ZOOM_SWITCH_FOCUS: {
    description: '在 100% Zoom 與 100% OneStage 之間專屬秒切或長按偷瞄（跳過其他無關視窗）',
    params: {
      target: { type: 'string', required: false, enum: ['toggle', 'zoom', 'onestage'], desc: '切換焦點目標（預設 toggle）' }
    }
  },
  STAGE_AUDIO_DUCK: {
    description: '切換舞台「插話降音（Ducking）」：啟動時平滑壓低舞台影片／背景音／網頁音訊至指定比例（預設 15%），關閉時回彈原音量',
    params: {
      active: { type: 'boolean', required: true, desc: 'true＝啟動降音，false＝恢復原音量' },
      level: { type: 'number', required: false, desc: '降音比例（0~1，預設 0.15）' }
    }
  },
  STAGE_AUDIO_MUTE: {
    description: '切換舞台總靜音（涵蓋影片、背景音與 PGM 網頁音源）；PVW 槽維持絕對靜音硬鎖',
    params: {
      muted: { type: 'boolean', required: true, desc: 'true＝靜音，false＝解除靜音' }
    }
  }
});
