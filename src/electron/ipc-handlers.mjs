import fs from 'node:fs';
import path from 'node:path';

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
  getConsoleWin,
  getStageWin,
  getAiPort,
  resolveWindowMediaSourceId,
  refreshMemoryTelemetry
}) {
  const lastDirsPath = dataDir ? path.join(dataDir, 'last-dirs.json') : null;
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
}
