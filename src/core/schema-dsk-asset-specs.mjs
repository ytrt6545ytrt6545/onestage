/**
 * OneStage (壹舞台) — DSK 自訂背景圖／字型資產指令規格（T-05）
 * 由 command-schema.mjs 聚合為單一 CommandBus 契約（人類 UI 與 AI 100% 同源）。
 */

export const DSK_ASSET_COMMAND_SPECS = Object.freeze({
  DSK_ASSET_IMPORT_IMAGE: {
    description: '匯入一張本機背景圖（PNG/JPG/WEBP，≤20MB）到 DSK 自訂素材庫（隔離複製、重啟保留）；回傳素材 ID img:*',
    params: {
      filePath: { type: 'string', required: true, desc: '本機圖片絕對路徑' },
      label: { type: 'string', required: false, desc: '素材顯示名稱（預設取檔名）' }
    }
  },
  DSK_ASSET_IMPORT_FONT: {
    description: '匯入一個本機字型檔（TTF/OTF，≤60MB）到 DSK 自訂素材庫；回傳素材 ID user:*，可直接作為 fontId 使用',
    params: {
      filePath: { type: 'string', required: true, desc: '本機 .ttf / .otf 絕對路徑' }
    }
  },
  DSK_ASSET_WEBFONT: {
    description: '從 Google Fonts 下載指定字族並存入自訂素材庫（需連網；離線時回傳錯誤）',
    params: {
      family: { type: 'string', required: true, desc: 'Google Fonts 字族名，例如 "Noto Serif TC"' }
    }
  },
  DSK_ASSET_REMOVE: {
    description: '刪除一個自訂素材；已套用該素材的時鐘／倒數／字卡自動退回預設字型或無背景',
    params: {
      assetId: { type: 'string', required: true, desc: '素材 ID（user:* 字型 或 img:* 背景圖）' }
    }
  },
  DSK_ASSET_APPLY: {
    description: '把自訂素材一鍵套用到時鐘／倒數／字卡（字型 user:* 三者皆可；背景圖 img:* 僅時鐘與倒數且需非小膠囊版式），可同時存入 4 格最愛',
    params: {
      assetId: { type: 'string', required: true, desc: '素材 ID（user:* 或 img:*）' },
      target: { type: 'string', required: true, enum: ['clock', 'countdown', 'card'], desc: '套用目標' },
      layout: { type: 'string', required: false, enum: ['box', 'plaque', 'ring', 'hero'], desc: '套用背景圖時順便指定版式（背景圖在 box 版式不顯示）' },
      visible: { type: 'boolean', required: false, desc: '是否同時顯示於舞台' },
      favoriteSlot: { type: 'number', required: false, enum: [0, 1, 2, 3], desc: '選填：同時存入對應通道的最愛格 0~3' }
    }
  },
  DSK_ASSET_LIST: {
    description: '重新讀取並回傳 DSK 自訂素材清單（字型與背景圖，含可載入網址）；同時刷新 state.dsk.assets',
    params: {}
  },
  DSK_ASSET_CATALOG: {
    description: '查詢 Google Fonts 可下載字族清單（離線時回傳內建繁中字型名單）',
    params: {
      tcOnly: { type: 'boolean', required: false, desc: '只列支援繁體中文的字族' }
    }
  },
  DSK_ASSET_LOCAL_FONTS: {
    description: '列出本機 Windows 已安裝的 TTF/OTF 字型（純檔案解析，不執行腳本），可再用 DSK_ASSET_IMPORT_FONT 匯入',
    params: {}
  }
});
