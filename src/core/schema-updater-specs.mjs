/**
 * OneStage (壹舞台) — 自動更新指令合約（T-07）
 * 由 command-schema.mjs 聚合進 CommandBus，人類 UI 與 AI 100% 同源。
 */

export const UPDATER_COMMAND_SPECS = Object.freeze({
  UPDATER_CHECK: {
    description: '向更新端點檢查是否有新版（斷網／500／逾時靜默降級，不拋錯），結果寫入 state.updater（currentVersion、latestVersion、hasUpdate、releaseNotes）。不影響現場播出。',
    params: {
      force: { type: 'boolean', required: false, desc: '略過 60 秒快取強制重查' },
      offline: { type: 'boolean', required: false, desc: '僅讀取目前版本號寫入 state.updater（不連網；啟動時用）' }
    }
  },
  UPDATER_APPLY: {
    description: '下載並套用新版（打包安裝版自動在 App 內直下 Setup.exe、回報下載進度並自動關閉啟動安裝；Git 倉庫走 pull，隨身版走 ZIP 熱覆蓋；絕對保護 data/、.env、logs/）。PGM 非 idle（演出中）一律拒絕回 UPDATER_BUSY_ON_AIR；Git/ZIP 成功後 state.updater.needsRestart=true，安裝版則 state.updater.launchingInstaller=true。',
    params: {}
  }
});
