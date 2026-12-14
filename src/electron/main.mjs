/**
 * OneStage (壹舞台) — 單一 Electron 主進程協調中樞
 * - 全系統僅此 1 個 Electron 應用程式家族（Operator Console + Single Composited Stage）
 * - 透過 koffi 原生 COM 控制背景雙槽 PowerPoint，並以 WGC sourceId 零拷貝送入前端 <video>
 * - 內建本機 AI 控制埠 (Port 8892) 與 < 5MB 環形黑盒子打包落地
 */

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, screen, desktopCapturer, dialog, session } from 'electron';
import { createStageStore } from '../core/stage-store.mjs';
import { createBlackboxRing } from '../core/blackbox-ring.mjs';
import { createLibraryStore } from '../core/library-store.mjs';
import { createDskFavoritesStore } from '../core/dsk-favorites-store.mjs';
import { AmrtfLessonRegistry } from '../core/amrtf-lesson-registry.mjs';
import { createPptDriver } from '../native/ppt-driver.mjs';
import { createWordDriver } from '../native/word-driver.mjs';
import { createLamrimQueryService } from './lamrim-query-service.mjs';
import { createAiControlServer } from '../ai/ai-control-server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
const CORE_DIR = path.join(PROJECT_ROOT, 'src', 'core');
const PDFJS_DIR = path.join(PROJECT_ROOT, 'node_modules', 'pdfjs-dist', 'build');
const DATA_DIR = process.env.ONESTAGE_DATA_DIR || path.join(PROJECT_ROOT, 'data');
const LOGS_DIR = process.env.ONESTAGE_LOGS_DIR || path.join(PROJECT_ROOT, 'logs');
const AI_PORT = process.env.ONESTAGE_AI_PORT !== undefined ? Number(process.env.ONESTAGE_AI_PORT) : 8892;

// 統一高 DPI 算繪比例，並徹底關閉 Windows 原生視窗遮擋休眠 (CalculateNativeWinOcclusion)，確保單螢幕下舞台在主控台後方仍 100% 滿幀繪製網頁與視訊供 Zoom 分享
app.commandLine.appendSwitch('high-dpi-support', '1');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

let consoleWin = null;
let stageWin = null;
let aiServer = null;
let actualAiPort = AI_PORT;
let telemetryTimer = null;
let isShuttingDown = false;

const blackbox = createBlackboxRing();
const pptDriver = createPptDriver({ stageWidth: 1280, stageHeight: 720 });
const libraryStore = createLibraryStore({ dataDir: DATA_DIR });
const dskFavStore = createDskFavoritesStore({ dataDir: DATA_DIR });
const wordDriver = createWordDriver({ cacheDir: path.join(DATA_DIR, 'doc-cache') });
const amrtfRegistry = new AmrtfLessonRegistry({
  storePath: path.join(DATA_DIR, 'series-latest.json'),
  catalogUrlResolver: process.env.ONESTAGE_AMRTF_CATALOG_BASE
    ? (s) => `${process.env.ONESTAGE_AMRTF_CATALOG_BASE.replace(/\/+$/, '')}/${s.id}.html`
    : null
});
const lamrimQueryService = createLamrimQueryService();
const initialPersisted = libraryStore.loadAll();

let capturerQueue = Promise.resolve();

function resolveWindowMediaSourceId(hwnd) {
  const run = async () => {
    if (!hwnd) return '';
    const prefix = `window:${hwnd}:`;
    for (let attempt = 0; attempt < 12; attempt++) {
      try {
        const sources = await desktopCapturer.getSources({
          types: ['window'],
          thumbnailSize: { width: 0, height: 0 }
        });
        const hit = sources.find((s) => s.id.startsWith(prefix));
        if (hit) return hit.id;
      } catch {}
      await new Promise((r) => setTimeout(r, 80));
    }
    return '';
  };
  const next = capturerQueue.then(run, run);
  capturerQueue = next.catch(() => {});
  return next;
}

async function captureWindowPng(target = 'stage') {
  const win = target === 'console' ? consoleWin : stageWin;
  if (!win || win.isDestroyed()) return null;
  const img = await win.webContents.capturePage();
  return img.toPNG();
}

async function flushStageBlackboxSegment() {
  if (!stageWin || stageWin.isDestroyed()) return;
  const beforeChunks = blackbox.getStats().videoSegmentCount;
  stageWin.webContents.send('onestage:flush-blackbox');
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 60));
    if (blackbox.getStats().videoSegmentCount > beforeChunks) break;
  }
}

async function exportBlackboxToDisk(reason = '') {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
  await flushStageBlackboxSegment().catch(() => {});
  const stagePngBuffer = await captureWindowPng('stage').catch(() => null);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `onestage-blackbox-${stamp}.zip`;
  const zipPath = path.join(LOGS_DIR, fileName);
  const { zipBuffer, stats, fileCount } = blackbox.exportBundleZip({
    stateSnapshot: store.getState(),
    stagePngBuffer,
    reason
  });
  fs.writeFileSync(zipPath, zipBuffer);
  return {
    zipPath,
    bytes: zipBuffer.length,
    fileCount,
    stats
  };
}

const store = createStageStore({
  initialLibrary: initialPersisted.items,
  initialShotbox: initialPersisted.shotbox,
  initialDskFavorites: dskFavStore.load(),
  onLog: (entry) => blackbox.recordEvent(entry),
  onEffect: async (eff) => {
    switch (eff.type) {
      case 'PPT_OPEN': {
        const info = pptDriver.openDeck(eff.deckKey, eff.filePath, { startSlide: eff.startSlide });
        const mediaSourceId = await resolveWindowMediaSourceId(info.hwnd);
        return { ...info, mediaSourceId };
      }
      case 'PPT_STEP':
        return pptDriver.step(eff.deckKey, eff.dir);
      case 'PPT_GOTO':
        return pptDriver.gotoSlide(eff.deckKey, eff.slide);
      case 'DOC_PREPARE':
        return wordDriver.prepareDoc(eff.docType, eff.filePath);
      case 'LIBRARY_PERSIST_ADD':
        return libraryStore.addItem(eff.item);
      case 'LIBRARY_PERSIST_REMOVE':
        return libraryStore.removeItem(eff.libraryId);
      case 'SHOTBOX_PERSIST':
        libraryStore.saveShotbox(eff.shotbox);
        return null;
      case 'DSK_FAVORITES_PERSIST':
        dskFavStore.save(eff.favorites);
        return null;
      case 'BLACKBOX_CAPTURE':
        return exportBlackboxToDisk(eff.reason);
      default:
        return null;
    }
  }
});

store.subscribe((snap, reason) => {
  for (const win of [stageWin, consoleWin]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send('onestage:state', snap, reason);
    }
  }
});

function refreshMemoryTelemetry() {
  try {
    const metrics = app.getAppMetrics();
    let workingSetKB = 0;
    let privateKB = 0;
    for (const m of metrics) {
      workingSetKB += m.memory?.workingSetSize || 0;
      privateKB += m.memory?.privateBytes || 0;
    }
    const workingSetMB = Math.round(workingSetKB / 1024);
    const privateMB = privateKB > 0 ? Math.round(privateKB / 1024) : workingSetMB;
    const bbStats = blackbox.getStats();
    store.updateTelemetry({
      electronMemoryMB: privateMB,
      workingSetMemoryMB: workingSetMB,
      totalMemoryMB: privateMB,
      processCount: metrics.length,
      blackboxBytes: bbStats.totalVideoBytes,
      blackboxChunks: bbStats.videoSegmentCount
    });
  } catch {}
}

function createWindows() {
  const primary = screen.getPrimaryDisplay();
  const external = screen.getAllDisplays().find((d) => d.id !== primary.id);
  const preloadPath = path.join(__dirname, 'preload.cjs');

  // 1. 建立唯一合成舞台視窗 (Stage Window)
  // 若有實體第二螢幕則全螢幕鎖定於第二螢幕；若為單螢幕則開為無邊框 1280x720 合成窗供預覽與 Zoom 視窗分享
  const stageBounds = external
    ? external.bounds
    : {
        x: primary.workArea.x + Math.max(20, primary.workArea.width - 980),
        y: primary.workArea.y + Math.max(20, primary.workArea.height - 580),
        width: 960,
        height: 540
      };

  stageWin = new BrowserWindow({
    title: 'OneStage — 唯一合成舞台',
    x: stageBounds.x,
    y: stageBounds.y,
    width: stageBounds.width,
    height: stageBounds.height,
    frame: false,
    fullscreen: Boolean(external),
    backgroundColor: '#09090b',
    show: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      backgroundThrottling: false
    }
  });
  stageWin.loadURL(`http://127.0.0.1:${actualAiPort}/ui/stage.html`);

  // 2. 建立導播主控台視窗 (Operator Console Window)
  const cw = Math.min(1440, primary.workArea.width - 40);
  const ch = Math.min(900, primary.workArea.height - 40);
  consoleWin = new BrowserWindow({
    title: 'OneStage — 壹舞台導播控場艙',
    x: primary.workArea.x + 20,
    y: primary.workArea.y + 20,
    width: cw,
    height: ch,
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: '#f4f4f0',
    autoHideMenuBar: true,
    show: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      backgroundThrottling: false
    }
  });
  consoleWin.loadURL(`http://127.0.0.1:${actualAiPort}/ui/console.html`);

  consoleWin.on('closed', () => {
    consoleWin = null;
    gracefulShutdown();
  });
}

async function gracefulShutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  if (telemetryTimer) {
    clearInterval(telemetryTimer);
    telemetryTimer = null;
  }
  for (const win of [stageWin, consoleWin]) {
    if (win && !win.isDestroyed()) {
      try {
        win.destroy();
      } catch {}
    }
  }
  stageWin = null;
  consoleWin = null;
  try { pptDriver.shutdown(); } catch {}
  try { lamrimQueryService.stop(); } catch {}
  if (aiServer) {
    await aiServer.close().catch(() => {});
    aiServer = null;
  }
  app.exit(0);
}

ipcMain.handle('onestage:boot-context', async () => {
  let stageHwnd = 0;
  if (stageWin && !stageWin.isDestroyed()) {
    try {
      stageHwnd = stageWin.getNativeWindowHandle().readUInt32LE(0);
    } catch {}
  }
  refreshMemoryTelemetry();
  return {
    aiPort: actualAiPort,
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
  if (!consoleWin) return null;
  const filterMap = {
    ppt: [{ name: 'PowerPoint 簡報', extensions: ['pptx', 'pptm', 'ppt', 'ppsx'] }],
    doc: [{ name: 'PDF / Word 文件', extensions: ['pdf', 'docx', 'doc'] }],
    audio: [{ name: '背景音訊', extensions: ['mp3', 'wav', 'm4a', 'ogg'] }],
    media: [{ name: '影音與圖片素材', extensions: ['mp4', 'webm', 'mov', 'png', 'jpg', 'jpeg', 'webp'] }],
    library: [{
      name: '支援的所有素材',
      extensions: ['pptx', 'pptm', 'ppt', 'ppsx', 'pdf', 'docx', 'doc', 'mp4', 'webm', 'mov', 'png', 'jpg', 'jpeg', 'webp', 'mp3', 'wav', 'm4a', 'ogg']
    }]
  };
  const res = await dialog.showOpenDialog(consoleWin, {
    properties: ['openFile'],
    filters: filterMap[kind] || filterMap.media
  });
  return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
});

ipcMain.on('onestage:blackbox-segment', (_event, buf, meta) => {
  const stats = blackbox.pushVideoSegment(buf, meta);
  store.updateTelemetry({
    blackboxBytes: stats.totalVideoBytes,
    blackboxChunks: stats.videoSegmentCount
  });
});

app.whenReady().then(async () => {
  // 解除子框架 X-Frame-Options 與 CSP frame-ancestors 封鎖，讓單一舞台 <iframe> 原生內嵌大慈恩／廣論等外部網站（省去獨立 <webview> 進程記憶體）
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...(details.responseHeaders || {}) };
    if (details.resourceType === 'subFrame') {
      for (const key of Object.keys(headers)) {
        const lower = key.toLowerCase();
        if (lower === 'x-frame-options') {
          delete headers[key];
        } else if (lower === 'content-security-policy' && Array.isArray(headers[key])) {
          headers[key] = headers[key].map((v) => String(v).replace(/frame-ancestors[^;]*;?/gi, ''));
        }
      }
    }
    callback({ cancel: false, responseHeaders: headers });
  });

  aiServer = createAiControlServer({
    store,
    publicDir: PUBLIC_DIR,
    coreDir: CORE_DIR,
    pdfjsDir: PDFJS_DIR,
    amrtfRegistry,
    lamrimQueryService,
    captureScreenshot: captureWindowPng,
    exportBlackboxToDisk,
    onShutdown: gracefulShutdown,
    port: AI_PORT
  });
  const bound = await aiServer.listen();
  actualAiPort = bound.port;
  blackbox.recordEvent({ level: 'info', event: 'BOOT_READY', aiPort: actualAiPort });
  if (process.env.ONESTAGE_SKIP_BG_REFRESH !== '1') {
    amrtfRegistry.refreshAllStale().catch(() => {});
  }

  createWindows();
  refreshMemoryTelemetry();
  telemetryTimer = setInterval(refreshMemoryTelemetry, 3000);

  if (process.env.ONESTAGE_BOOT_INFO_FILE) {
    fs.writeFileSync(
      process.env.ONESTAGE_BOOT_INFO_FILE,
      JSON.stringify({
        pid: process.pid,
        aiPort: actualAiPort,
        consoleHwnd: consoleWin ? consoleWin.getNativeWindowHandle().readUInt32LE(0) : 0,
        stageHwnd: stageWin ? stageWin.getNativeWindowHandle().readUInt32LE(0) : 0
      }),
      'utf8'
    );
  }
});

app.on('window-all-closed', () => {
  gracefulShutdown();
});

app.on('before-quit', () => {
  try {
    pptDriver.shutdown();
  } catch {}
});
