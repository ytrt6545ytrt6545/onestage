/**
 * OneStage (壹舞台) — 舞台槽位／流程／PPT／媒體／網頁互動指令規格
 * 由 command-schema.mjs 聚合為單一 CommandBus 契約（人類 UI 與 AI 100% 同源）。
 */

import { CUE_TYPES, SLOTS } from './schema-enums.mjs';

export const STAGE_COMMAND_SPECS = Object.freeze({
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
      action: { type: 'string', required: true, enum: ['play', 'pause', 'toggle', 'seek', 'seekRelative', 'setRate', 'ended_to_idle'], desc: '控制動作' },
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
  }
});
