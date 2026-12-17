/**
 * OneStage (壹舞台) — 黑盒子與 PDF／Word 文件閱讀指令規格
 * 由 command-schema.mjs 聚合為單一 CommandBus 契約（人類 UI 與 AI 100% 同源）。
 */

import { SLOTS, DOC_VIEW_MODES } from './schema-enums.mjs';

export const DOC_COMMAND_SPECS = Object.freeze({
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
  }
});
