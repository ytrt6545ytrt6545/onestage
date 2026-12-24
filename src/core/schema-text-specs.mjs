/**
 * OneStage (壹舞台) — 文字速投字卡指令規格（TEXT_LOAD / TEXT_PAGE / TEXT_STYLE / TEXT_IMPORT / TEXT_SAVE_DEFAULT）
 * 由 command-schema.mjs 聚合為單一 CommandBus 契約（人類 UI 與 AI 100% 同源）。
 */

import { SLOTS } from './schema-enums.mjs';
import { TEXT_THEMES } from './text-deck-style.mjs';

const THEME_IDS = Object.freeze(Object.keys(TEXT_THEMES));

const STYLE_PARAMS = {
  fontSize: { type: 'number', required: false, desc: '字級 px（基準 1920×1080 畫布，24 ~ 120）' },
  contentWidthPct: { type: 'number', required: false, desc: '版寬百分比（45 ~ 96）' },
  lineHeight: { type: 'number', required: false, desc: '行高倍率（1.2 ~ 2.2）' },
  align: { type: 'string', required: false, enum: ['left', 'center'], desc: '對齊方式' },
  theme: { type: 'string', required: false, enum: THEME_IDS, desc: '主題色票：dark 深黑 / warm 暖黃 / paper 宣紙 / kv-overlay 疊加主視覺' },
  splitMode: { type: 'string', required: false, enum: ['punctuation', 'newline'], desc: '斷句方式：標點 / 換行' },
  displayMode: { type: 'string', required: false, enum: ['page', 'focus'], desc: '顯示模式（有音檔時才可 focus）' },
  bgImageId: { type: 'string', required: false, desc: '素材庫背景圖片 ID（空字串或 none 為純色）' },
  bgDim: { type: 'boolean', required: false, desc: '背景圖片是否啟用暗化遮罩' }
};

export const TEXT_COMMAND_SPECS = Object.freeze({
  TEXT_LOAD: {
    description: '直接把一份長文字建成多頁字卡載入指定槽位（1920×1080 智慧自動分頁，缺省樣式取永久預設）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      text: { type: 'string', required: true, desc: '字卡全文' },
      title: { type: 'string', required: false, desc: '顯示名稱（缺省取首行）' },
      ...STYLE_PARAMS
    }
  },
  TEXT_PAGE: {
    description: '字卡翻頁：上一頁 / 下一頁，或直接跳至第 N 頁（超界夾限，不循環）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      dir: { type: 'string', required: false, enum: ['next', 'prev'], desc: 'next 下一頁 / prev 上一頁' },
      page: { type: 'number', required: false, desc: '1-based 目標頁碼（與 dir 擇一）' }
    }
  },
  TEXT_STYLE: {
    description: '調整槽位字卡樣式（字級／版寬／行高／對齊／主題／斷句），自動重新分頁並保持閱讀位置',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      ...STYLE_PARAMS
    }
  },
  TEXT_IMPORT: {
    description: '匯入 .srt / .lrc 字幕內容：每條字幕成為一句（換行斷句），並記錄時間軸打點',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      content: { type: 'string', required: true, desc: 'SRT 或 LRC 檔案文字內容' },
      title: { type: 'string', required: false, desc: '顯示名稱（缺省取首行）' }
    }
  },
  TEXT_SAVE_DEFAULT: {
    description: '將槽位字卡目前樣式存為永久預設（之後新字卡與流程文字卡皆套用）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '來源槽位' }
    }
  }
});
