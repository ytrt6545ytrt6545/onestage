/**
 * OneStage (壹舞台) — 永久素材庫／常用 6 格／背景音指令規格
 * 由 command-schema.mjs 聚合為單一 CommandBus 契約（人類 UI 與 AI 100% 同源）。
 */

import { CUE_TYPES, SLOTS } from './schema-enums.mjs';

export const LIBRARY_COMMAND_SPECS = Object.freeze({
  LIBRARY_ADD: {
    description: '將素材（含檔案／網址／字卡）永久匯入並隔離保存至跨場次素材庫',
    params: {
      id: { type: 'string', required: false, desc: '選填自訂 ID' },
      type: { type: 'string', required: true, enum: CUE_TYPES, desc: '素材類型' },
      title: { type: 'string', required: true, desc: '顯示名稱' },
      source: { type: 'string', required: true, desc: '檔案路徑、網址或文字內容' },
      meta: { type: 'object', required: false, desc: '附加設定' }
    }
  },
  LIBRARY_REMOVE: {
    description: '從永久素材庫刪除素材並自動清理失效的 Shotbox 綁定',
    params: {
      libraryId: { type: 'string', required: true, desc: '素材庫項目 ID' }
    }
  },
  LIBRARY_LOAD: {
    description: '從永久素材庫觸發載入（主畫面素材冪等加入今日流程；純音訊直切背景純放音不蓋畫面）',
    params: {
      libraryId: { type: 'string', required: true, desc: '素材庫項目 ID' },
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' }
    }
  },
  SHOTBOX_ASSIGN: {
    description: '將素材或流程項目放入「常用」6 格（皆空或傳空字串可清空該格）',
    params: {
      padId: { type: 'number', required: true, enum: [1, 2, 3, 4, 5, 6], desc: '格位編號 1~6' },
      libraryId: { type: 'string', required: false, desc: '素材庫項目 ID（空字串代表清除）' },
      cueId: { type: 'string', required: false, desc: '課程流程項目 ID（直接存入常用）' },
      item: { type: 'object', required: false, desc: '直接指定常用項目物件 { id, type, title, source, meta }' },
      customLabel: { type: 'string', required: false, desc: '自訂短名（最多 40 字）' }
    }
  },
  SHOTBOX_MODE: {
    description: '切換 6-Pad Shotbox 觸發目標模式（送 PVW 或 直上 PGM）',
    params: {
      triggerMode: { type: 'string', required: true, enum: SLOTS, desc: 'pvw 或 pgm' }
    }
  },
  SHOTBOX_TRIGGER: {
    description: '觸發 6-Pad Shotbox 指定按鍵（不塞流程隊列；純音檔直接切換背景純放音）',
    params: {
      padId: { type: 'number', required: true, enum: [1, 2, 3, 4, 5, 6], desc: '按鍵編號 1~6' }
    }
  },
  BG_AUDIO_PLAY: {
    description: '播放背景純音訊（不影響舞台目前畫面；可指定流程 cueId 或直接給 source）',
    params: {
      cueId: { type: 'string', required: false, desc: '課程流程音訊卡片 ID' },
      title: { type: 'string', required: false, desc: '顯示名稱' },
      source: { type: 'string', required: false, desc: '音訊檔案路徑' }
    }
  },
  BG_AUDIO_STOP: { description: '立即停止當前背景純音訊播放（不影響舞台畫面）', params: {} },
  STAGE_MEDIA_SET: {
    description: '設定舞台影片播完行為（hold 停在尾格／black 黑畫面／keyvisual 顯現主視覺／loop 循環）與主視覺圖片',
    params: {
      videoEndAction: { type: 'string', required: false, enum: ['hold', 'black', 'keyvisual', 'loop'], desc: '影片播完後的動作' },
      keyVisualSource: { type: 'string', required: false, desc: '主視覺圖片本機路徑或網址' },
      keyVisualTitle: { type: 'string', required: false, desc: '主視覺圖片顯示名稱' },
      clearKeyVisual: { type: 'boolean', required: false, desc: 'true 清除主視覺（待機回到純黑）' }
    }
  },
  LIBRARY_REPLACE_FILE: {
    description: '原地替換永久素材庫項目的本機檔案（保留 ID、顯示名稱、流程與常用 6 格綁定）',
    params: {
      libraryId: { type: 'string', required: true, desc: '素材庫項目 ID' },
      source: { type: 'string', required: true, desc: '新版檔案路徑' }
    }
  },
  LIBRARY_CLOUD_SYNC: {
    description: '向 GitHub 固定 Release (cloud-assets) 同步雲端常用素材目錄（離線自動降級快取）',
    params: {}
  },
  LIBRARY_CLOUD_DOWNLOAD: {
    description: '下載（或強制重新下載原版）雲端素材至永久素材庫',
    params: {
      cloudId: { type: 'string', required: true, desc: '雲端素材 ID' },
      force: { type: 'boolean', required: false, desc: 'true 強制重新下載並覆蓋本機版本' }
    }
  },
  LIBRARY_CLOUD_PUBLISH: {
    description: '（管理員限定）將勾選的本機永久素材智慧差量推送至 GitHub 固定 Release (cloud-assets) 並更新 catalog.json',
    params: {
      libraryIds: { type: 'array', required: false, desc: '要推送的本機素材 ID 清單（省略則使用本機已勾選清單）' }
    }
  }
});
