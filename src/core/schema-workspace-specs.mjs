/**
 * OneStage (壹舞台) — 0-DOM 情境式工作台與單軌順播指令契約 (AI-Native 同源)
 */

export const WORKSPACE_COMMAND_SPECS = Object.freeze({
  UI_PROFILE_SELECT: {
    description: '切換情境工作台（presentation / study / zoom / broadcast），演出中零中斷套用版面與預設主題',
    params: {
      profileId: { type: 'string', required: true, desc: '情境代號（presentation / study / zoom / broadcast）' },
      dismissLauncher: { type: 'boolean', required: false, desc: '是否關閉啟動 4 卡選擇器（預設 true）' },
      remember: { type: 'boolean', required: false, desc: 'true＝記住選擇下次啟動直接進入；false＝下次仍顯示 4 卡' }
    }
  },
  UI_PROFILE_UPDATE: {
    description: '自訂任一張情境卡的名稱、副標題、預設主題或 8 顆功能積木開關，即時生效並持久化',
    params: {
      profileId: { type: 'string', required: true, desc: '情境代號' },
      name: { type: 'string', required: false, desc: '自訂卡片名稱（上限 30 字）' },
      subtitle: { type: 'string', required: false, desc: '自訂卡片副標題（上限 60 字）' },
      defaultTheme: { type: 'string', required: false, enum: ['light', 'dark'], desc: '預設主題：light / dark' },
      modules: { type: 'object', required: false, desc: '8 顆積木布林開關（dualDeck / pptHelper / studyDeck / dskOverlay / zoomMeeting / shotbox / textDeck / advancedControl）' }
    }
  },
  UI_PROFILE_RESET: {
    description: '將指定情境卡或全部 4 張情境卡還原為出廠預設',
    params: {
      profileId: { type: 'string', required: false, desc: '要還原的情境代號；省略則全部還原' }
    }
  },
  UI_WORK_MODE_SET: {
    description: '一鍵切換備課模式 (prep) 與演出模式 (live)，演出模式隱藏編輯/刪除防誤觸',
    params: {
      mode: { type: 'string', required: true, enum: ['live', 'prep'], desc: 'live 演出鎖定 / prep 備課編輯' }
    }
  },
  UI_THEME_SET: {
    description: '手動覆寫或恢復跟隨情境預設之深／淺主題',
    params: {
      theme: { type: 'string', required: true, enum: ['light', 'dark', 'auto'], desc: 'light 柔和淺色 / dark 深色暗房 / auto 跟隨情境預設' }
    }
  },
  RUNDOWN_NEXT: {
    description: '單軌順播推進至課程流程下一項（到末項夾限不循環，不報錯）',
    params: {
      target: { type: 'string', required: false, enum: ['pgm', 'pvw'], desc: '目標槽位（省略則單軌送 pgm、雙軌送 pvw）' }
    }
  }
});
