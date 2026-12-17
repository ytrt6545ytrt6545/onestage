/**
 * OneStage (壹舞台) — 大慈恩／網址解析／語音控場／舞台視窗指令規格
 * 由 command-schema.mjs 聚合為單一 CommandBus 契約（人類 UI 與 AI 100% 同源）。
 */

import { SLOTS } from './schema-enums.mjs';

export const SYSTEM_COMMAND_SPECS = Object.freeze({
  AMRTF_ADD: {
    description: '依大慈恩 12 大系列規則建構手抄稿/開示網頁卡片，加入今日流程並可選載入 PVW/PGM 或存永久素材庫',
    params: {
      seriesId: { type: 'string', required: false, desc: '系列 ID（ggl, sam, vip, gl-nanputuo 等，未填預設 ggl）' },
      lessonInput: { type: 'string', required: false, desc: '講次編號或代號（如 0566、12A、0）' },
      rawUrl: { type: 'string', required: false, desc: '選填直接貼入之 amrtf.org 網址' },
      slot: { type: 'string', required: false, enum: ['none', 'pvw', 'pgm'], desc: '是否順手載入 PVW 或 PGM' },
      saveToLibrary: { type: 'boolean', required: false, desc: 'true 同時保存至永久素材庫' }
    }
  },
  WEB_PARSE_ADD: {
    description: '智慧解析廣論範圍播放器 (lamrimlink / lamrim.xyz) 或 YouTube 連結（支援多行標題配對），加入今日流程',
    params: {
      rawText: { type: 'string', required: true, desc: '網址或含標題的多行文字' },
      slot: { type: 'string', required: false, enum: ['none', 'pvw', 'pgm'], desc: '是否將首筆載入 PVW 或 PGM' },
      saveToLibrary: { type: 'boolean', required: false, desc: 'true 同時保存至永久素材庫' }
    }
  },
  VOICE_CONTROL: {
    description: '控制與同步離線語音控場開關、引導詞模式、收音靈敏度與引導詞清單',
    params: {
      listening: { type: 'boolean', required: false, desc: 'true 開啟主控台麥克風監聽，false 關閉監聽' },
      requireWakeWord: { type: 'boolean', required: false, desc: 'true 需喊引導詞或按住 Ctrl 才觸發' },
      sensitivity: { type: 'number', required: false, desc: '收音靈敏度 (10~95，越低越抗噪)' },
      wakeWords: { type: 'object', required: false, desc: '選填引導詞設定物件 { list: string[] }' }
    }
  },
  STAGE_WINDOW: {
    description: '開關單螢幕模式下的「唯一合成舞台」視窗顯示／隱藏（供 Zoom 分享或單螢幕檢視；外接第二螢幕時自動全螢幕）',
    params: {
      visible: { type: 'boolean', required: false, desc: 'true 顯示舞台窗，false 隱藏（省略則自動切換開關）' }
    }
  }
});
