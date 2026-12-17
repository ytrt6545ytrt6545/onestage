/**
 * OneStage (壹舞台) — PPT 文件預覽助手與物件改字指令 Schema (0-DOM)
 * 與 command-schema.mjs 合併匯出，保持單檔 < 400 行且人類 UI 與 AI 100% 同源。
 */

const SLOTS = Object.freeze(['pvw', 'pgm']);

export const PPT_HELPER_COMMAND_SPECS = Object.freeze({
  PPT_GET_TEXTS: {
    description: '讀取指定槽位當前投影片之所有可編輯文字框（供現場改研討時間、倒數分鐘數或問題）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      slide: { type: 'number', required: false, desc: '1-based 投影片編號（省略則讀取當前頁）' }
    }
  },
  PPT_SET_TEXT: {
    description: '即時修改指定槽位投影片文字框內容並寫回刷新放映畫面（如更改倒數分鐘數或研討題目）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      slide: { type: 'number', required: false, desc: '1-based 投影片編號（省略則修改當前頁）' },
      shapeIndex: { type: 'number', required: true, desc: '1-based 文字框編號 (來自 PPT_GET_TEXTS)' },
      text: { type: 'string', required: true, desc: '要寫入的新文字內容' }
    }
  },
  PPT_GET_THUMBS: {
    description: '匯出並取得指定槽位 PPT 各頁縮圖清單，供文件預覽助手快速跳頁',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      force: { type: 'boolean', required: false, desc: 'true 強制重新匯出所有頁縮圖' }
    }
  },
  PPT_OPEN_NATIVE: {
    description: '於系統原生 PowerPoint 視窗中開啟當前簡報指定頁碼進行進階編輯',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      slide: { type: 'number', required: false, desc: '1-based 投影片編號（省略則開當前頁）' }
    }
  },
  UI_LAYOUT_SET: {
    description: '調整主控台 4 大區磁吸格線位置與分隔線比例（rundown/shotbox/monitors/dock 互換、調寬高、或一鍵重設）',
    params: {
      swapA: { type: 'string', required: false, enum: ['rundown', 'shotbox', 'monitors', 'dock'], desc: '要互換的第一個大區' },
      swapB: { type: 'string', required: false, enum: ['rundown', 'shotbox', 'monitors', 'dock'], desc: '要互換的第二個大區' },
      slots: { type: 'object', required: false, desc: '一次指定 4 格完整配置 { leftTop, leftBottom, rightTop, rightBottom }' },
      leftWidthPct: { type: 'number', required: false, desc: '左欄寬度百分比 (18~65)' },
      leftSplitPct: { type: 'number', required: false, desc: '左欄上方區塊高度百分比 (20~80)' },
      rightSplitPct: { type: 'number', required: false, desc: '右欄上方區塊高度百分比 (20~80)' },
      reset: { type: 'boolean', required: false, desc: 'true 還原預設導播台排版' }
    }
  }
});
