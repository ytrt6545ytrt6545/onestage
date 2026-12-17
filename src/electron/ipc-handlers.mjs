/**
 * OneStage (壹舞台) — Electron IPC 處理器（啟動情境、串流 ID、指令派發、選檔、雷射筆、黑盒子分段）
 */

export function registerIpcHandlers({
  ipcMain,
  dialog,
  pickFileFilters,
  store,
  blackbox,
  getConsoleWin,
  getStageWin,
  getAiPort,
  resolveWindowMediaSourceId,
  refreshMemoryTelemetry
}) {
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

  ipcMain.handle('onestage:pick-file', async (_event, kind) => {
    const consoleWin = getConsoleWin();
    if (!consoleWin) return null;
    const res = await dialog.showOpenDialog(consoleWin, {
      properties: ['openFile'],
      filters: pickFileFilters[kind] || pickFileFilters.media
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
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
