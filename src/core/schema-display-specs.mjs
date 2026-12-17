/**
 * OneStage (壹舞台) — 顯示拓撲／虛擬螢幕指令規格（T-06）
 * 由 command-schema.mjs 聚合進唯一 CommandBus 契約，人類 UI 與 AI 100% 同源。
 */

export const DISPLAY_COMMAND_SPECS = Object.freeze({
  DISPLAY_TOPOLOGY: {
    description: '重新探測並更新顯示拓撲（實體副螢幕／虛擬副螢幕／單螢幕 PiP），結果寫入 state.displayTopology（mode、isVirtualActive、canEnable、canDisable、effectiveStage、UI 投影）',
    params: {}
  },
  DISPLAY_VIRTUAL_ENABLE: {
    description: '啟用虛擬副螢幕（pnputil 原生呼叫）；已有實體副螢幕時視為成功不動作；無管理員權限或未安裝驅動時回傳 DISPLAY_NEED_ADMIN／DISPLAY_DRIVER_MISSING 友善提示，不崩潰',
    params: {}
  },
  DISPLAY_VIRTUAL_DISABLE: {
    description: '停用虛擬副螢幕恢復單螢幕；偵測到實體外接螢幕／投影機時一律拒絕（DISPLAY_PHYSICAL_PROTECTED），避免誤關現場投影',
    params: {}
  },
  DISPLAY_SET_TARGET: {
    description: '切換舞台輸出目標：auto＝有副螢幕則全螢幕副螢幕、否則右下角 PiP；secondary＝同 auto；primary＝強制於主螢幕右下角 PiP 小舞台',
    params: {
      mode: { type: 'string', required: true, enum: ['auto', 'secondary', 'primary'], desc: '舞台輸出目標模式' }
    }
  }
});
