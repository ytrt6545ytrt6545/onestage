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
  DISPLAY_VIRTUAL_INSTALL: {
    description: '下載並安裝開源簽章版 Virtual-Display-Driver（MttVDD + nefcon，需彈出一次 UAC 管理員授權），完成後自動延伸出第二螢幕供 Zoom 分享；已安裝驅動時直接延伸，已有第二螢幕則略過',
    params: {}
  },
  DISPLAY_VIRTUAL_DISABLE: {
    description: '停用虛擬副螢幕恢復單螢幕；偵測到實體外接螢幕／投影機時一律拒絕（DISPLAY_PHYSICAL_PROTECTED），避免誤關現場投影',
    params: {}
  },
  DISPLAY_EXTEND: {
    description: '把虛擬螢幕延伸到桌面（等同 Win+P ➔ 延伸，原生 DisplaySwitch.exe，不需系統管理員）；已有第二螢幕則不動作。auto=true 為啟動自動模式：僅在驅動就緒且為單螢幕、且 PGM 空閒時才執行。延伸成功後舞台自動全螢幕到第二螢幕，Zoom 分享該螢幕即可',
    params: {
      auto: { type: 'boolean', required: false, desc: 'true＝自動模式（演出中或無需延伸時略過）；省略＝人工立即執行' }
    }
  },
  DISPLAY_RETRACT: {
    description: '收回延伸螢幕（等同 Win+P ➔ 僅電腦螢幕，原生 DisplaySwitch.exe /internal，不需系統管理員）；用於 Zoom 分享虛擬螢幕後看不到「停止共享」工具列時一鍵收場。已是單螢幕則不動作；偵測到實體外接螢幕／投影機時拒絕（DISPLAY_PHYSICAL_PROTECTED）。主程式另註冊全域快速鍵 Ctrl+Alt+F12 觸發同一指令',
    params: {}
  },
  DISPLAY_SET_TARGET: {
    description: '切換舞台輸出目標：auto＝有副螢幕則全螢幕副螢幕、否則右下角 PiP；secondary＝同 auto；primary＝強制於主螢幕右下角 PiP 小舞台',
    params: {
      mode: { type: 'string', required: true, enum: ['auto', 'secondary', 'primary'], desc: '舞台輸出目標模式' }
    }
  }
});
