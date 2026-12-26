/**
 * OneStage (壹舞台) — 執行期路徑解析與打包模式背景更新排程
 * - 開發模式：沿用專案根目錄下的 data/、models/、logs/
 * - 打包模式 (app.isPackaged === true)：使用者資料隔離於 %APPDATA%\OneStage\，覆蓋升級不洗資料
 */

import path from 'node:path';

export function resolveRuntimePaths({
  app,
  projectRoot,
  resourcesPath = process.resourcesPath,
  env = process.env
}) {
  const isPackaged = Boolean(app?.isPackaged);
  const userDataRoot = isPackaged
    ? (typeof app?.getPath === 'function' ? app.getPath('userData') : projectRoot)
    : projectRoot;

  return {
    isPackaged,
    userDataRoot,
    publicDir: path.join(projectRoot, 'public'),
    coreDir: path.join(projectRoot, 'src', 'core'),
    pdfjsDir: path.join(projectRoot, 'node_modules', 'pdfjs-dist', 'build'),
    dataDir: env.ONESTAGE_DATA_DIR || path.join(userDataRoot, 'data'),
    modelsDir: env.ONESTAGE_MODELS_DIR || path.join(userDataRoot, 'models'),
    logsDir: env.ONESTAGE_LOGS_DIR || path.join(userDataRoot, 'logs'),
    iconPath: isPackaged
      ? path.join(resourcesPath || '', 'icon.ico')
      : path.join(projectRoot, 'build', 'icon.ico')
  };
}

/**
 * 僅在打包正式版且非 ON AIR 狀態下，啟動後延遲靜默檢查 GitHub Releases 是否有新版
 */
export function schedulePackagedUpdateCheck({ isPackaged, env = process.env, store, delayMs = 4000 }) {
  if (!isPackaged || env.ONESTAGE_SKIP_BG_REFRESH === '1' || !store) return null;
  const timer = setTimeout(() => {
    try {
      const pgmType = store.getState?.()?.pgm?.type;
      if (pgmType && pgmType !== 'idle') return;
      store.dispatch({ cmd: 'UPDATER_CHECK', force: false }).catch(() => {});
    } catch {}
  }, delayMs);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

/** 組合 Updater 進度回報、演出中二次保護鎖與關閉重啟安裝鉤子，保持主進程中樞檔精簡。 */
export function wireUpdaterOptions({ projectRoot, isPackaged, openExternalFn, getStore, onShutdown }) {
  return {
    projectRoot,
    isPackaged,
    openExternalFn,
    onProgress: (p) => { const s = getStore?.(); if (s) s.updateUpdaterState({ status: 'updating', ...p }); },
    canInstallNowFn: () => { const t = getStore?.()?.getState?.()?.pgm?.type; return !t || t === 'idle'; },
    onBeforeQuitForUpdate: () => { setTimeout(() => { onShutdown?.(); }, 350); }
  };
}
