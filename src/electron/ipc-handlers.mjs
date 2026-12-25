import fs from 'node:fs';
import path from 'node:path';
import { createCloudPublisher } from '../cartridges/library/cloud-publisher.mjs';

/**
 * OneStage (壹舞台) — Electron IPC 處理器（啟動情境、串流 ID、指令派發、選檔、雷射筆、黑盒子分段）
 */

function readLastDirs(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeLastDirs(filePath, dirs) {
  if (!filePath) return;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(dirs, null, 2), 'utf8');
  } catch {}
}

export function registerIpcHandlers({
  ipcMain,
  dialog,
  pickFileFilters,
  dataDir,
  store,
  blackbox,
  libraryStore,
  webDeckDriver,
  shell,
  getConsoleWin,
  getStageWin,
  getAiPort,
  resolveWindowMediaSourceId,
  refreshMemoryTelemetry
}) {
  const lastDirsPath = dataDir ? path.join(dataDir, 'last-dirs.json') : null;
  const cloudAdmin = dataDir && libraryStore ? createCloudPublisher({ dataDir, libraryStore }) : null;
  ipcMain.handle('onestage:boot-context', async () => {
    let stageHwnd = 0;
    const stageWin = getStageWin();
    if (stageWin && !stageWin.isDestroyed()) {
      try {
        stageHwnd = stageWin.getNativeWindowHandle().readUInt32LE(0);
      } catch {}
    }
    refreshMemoryTelemetry();
    return {
      aiPort: getAiPort(),
      stageHwnd,
      state: store.getState()
    };
  });

  ipcMain.handle('onestage:acquire-stream-id', async (_event, hwnd) => {
    return resolveWindowMediaSourceId(Number(hwnd));
  });

  ipcMain.handle('onestage:dispatch', async (_event, command) => {
    return store.dispatch(command);
  });

  ipcMain.handle('onestage:pick-file', async (_event, kind, bucket) => {
    const consoleWin = getConsoleWin();
    if (!consoleWin) return null;
    const key = typeof bucket === 'string' && bucket.trim() ? bucket.trim() : (kind || 'media');
    const dirs = readLastDirs(lastDirsPath);
    const savedDir = dirs[key];
    const opts = {
      properties: ['openFile'],
      filters: pickFileFilters[kind] || pickFileFilters.media
    };
    if (typeof savedDir === 'string' && savedDir && fs.existsSync(savedDir)) {
      opts.defaultPath = savedDir;
    }
    const res = await dialog.showOpenDialog(consoleWin, opts);
    if (res.canceled || res.filePaths.length === 0) return null;
    const picked = res.filePaths[0];
    dirs[key] = path.dirname(picked);
    writeLastDirs(lastDirsPath, dirs);
    return picked;
  });

  ipcMain.on('onestage:laser-move', (_event, pos) => {
    const stageWin = getStageWin();
    if (stageWin && !stageWin.isDestroyed()) {
      stageWin.webContents.send('onestage:laser-move', pos);
    }
  });

  ipcMain.on('onestage:blackbox-segment', (_event, buf, meta) => {
    const stats = blackbox.pushVideoSegment(buf, meta);
    store.updateTelemetry({
      blackboxBytes: stats.totalVideoBytes,
      blackboxChunks: stats.videoSegmentCount
    });
  });

  ipcMain.handle('onestage:open-web-login', async (_event, url) => {
    const safeUrl = String(url || '').trim();
    if (!/^https?:\/\//i.test(safeUrl)) {
      return { ok: false, error: '網址必須以 http:// 或 https:// 開頭' };
    }
    if (!webDeckDriver?.openLoginWindow) {
      return { ok: false, error: '目前環境不支援獨立登入視窗' };
    }
    try {
      webDeckDriver.openLoginWindow(safeUrl);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  });

  ipcMain.handle('onestage:open-library-file', async (_event, libraryId) => {
    const item = store.getState().library?.find((it) => it.id === libraryId);
    const target = item?.storedFile || item?.source || '';
    if (!target || !fs.existsSync(target)) {
      return { ok: false, error: '找不到本機素材原檔' };
    }
    if (!shell?.openPath) return { ok: false, error: '目前環境不支援開啟本機檔案' };
    const errMsg = await shell.openPath(target);
    return errMsg ? { ok: false, error: errMsg } : { ok: true, path: target };
  });

  ipcMain.handle('onestage:open-library-folder', async () => {
    const dir = libraryStore?.filesDir || (dataDir ? path.join(dataDir, 'library', 'files') : '');
    if (!dir) return { ok: false, error: '找不到素材資料夾路徑' };
    fs.mkdirSync(dir, { recursive: true });
    if (!shell?.openPath) return { ok: false, error: '目前環境不支援開啟資料夾' };
    const errMsg = await shell.openPath(dir);
    return errMsg ? { ok: false, error: errMsg } : { ok: true, path: dir };
  });

  ipcMain.handle('onestage:cloud-admin-status', async () => {
    return cloudAdmin ? cloudAdmin.getAdminStatus() : { enabled: false, selectedIds: [], tokenHint: '', repo: '', tag: '' };
  });

  ipcMain.handle('onestage:cloud-admin-save-token', async (_event, payload) => {
    if (!cloudAdmin) return { ok: false, error: '管理員模組未啟用' };
    if (payload?.importFromGh) {
      return cloudAdmin.importFromGhCli();
    }
    if (payload?.clear) {
      return { ok: true, status: cloudAdmin.clearToken() };
    }
    const token = String(payload?.token || '').trim();
    if (!token) return { ok: false, error: '請輸入有效的 GitHub Token' };
    return { ok: true, status: cloudAdmin.saveToken(token) };
  });

  ipcMain.handle('onestage:cloud-admin-set-selected', async (_event, ids) => {
    if (!cloudAdmin) return { enabled: false, selectedIds: [], tokenHint: '', repo: '', tag: '' };
    return cloudAdmin.setSelectedIds(Array.isArray(ids) ? ids : []);
  });
}
