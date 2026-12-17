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
import { configureSessionPolicies, PICK_FILE_FILTERS, loadProjectEnv } from './session-policies.mjs';
import { createAiControlServer } from '../ai/ai-control-server.mjs';
import { createVoiceMacroStore } from '../core/voice-macro-store.mjs';
import { createVoiceSttService } from '../ai/voice-stt-service.mjs';
import { createWindowCoordinator } from './window-coordinator.mjs';
import { createWebDeckDriver } from './web-deck-driver.mjs';
import { createWebDeckMediaBridge } from './web-deck-media-bridge.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
loadProjectEnv(PROJECT_ROOT);
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
const CORE_DIR = path.join(PROJECT_ROOT, 'src', 'core');
const PDFJS_DIR = path.join(PROJECT_ROOT, 'node_modules', 'pdfjs-dist', 'build');
const DATA_DIR = process.env.ONESTAGE_DATA_DIR || path.join(PROJECT_ROOT, 'data');
const MODELS_DIR = path.join(PROJECT_ROOT, 'models');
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
let windowCoordinator = null;
let aiServer = null;
let actualAiPort = AI_PORT;
let telemetryTimer = null;
let isShuttingDown = false;

const blackbox = createBlackboxRing();
const pptDriver = createPptDriver({ stageWidth: 1280, stageHeight: 720, cacheDir: path.join(DATA_DIR, 'ppt-thumbs') });
const webDeckDriver = createWebDeckDriver({ BrowserWindow, stageWidth: 1280, stageHeight: 720 });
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

let voiceStore = null;
let webMediaBridge = null;

const store = createStageStore({
  initialLibrary: initialPersisted.items,
  initialShotbox: initialPersisted.shotbox,
  initialDskFavorites: dskFavStore.load(),
  initialRundown: libraryStore.loadRundown(),
  initialLayout: libraryStore.loadUiLayout(),
  initialStudyPrefs: libraryStore.loadStudyPrefs(),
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
      case 'PPT_CLICK':
        return pptDriver.clickAt(eff.deckKey, eff.x, eff.y);
      case 'PPT_GET_TEXTS':
        return pptDriver.getSlideTexts(eff.deckKey, eff.slide);
      case 'PPT_SET_TEXT':
        return pptDriver.setSlideText(eff.deckKey, eff.slide, eff.shapeIndex, eff.text);
      case 'PPT_GET_THUMBS':
        return pptDriver.getThumbnails(eff.deckKey, { force: eff.force });
      case 'PPT_OPEN_NATIVE':
        return pptDriver.openNativeEdit(eff.deckKey, eff.slide);
      case 'WEB_OPEN': {
        const info = await webDeckDriver.openDeck(eff.deckKey, eff.url, { zoomFactor: eff.zoomFactor, muted: eff.muted });
        const [, mediaSourceId] = await Promise.all([
          webMediaBridge?.syncOnOpen(eff.deckKey, eff.meta || {}),
          resolveWindowMediaSourceId(info.hwnd)
        ]);
        return { ...info, mediaSourceId };
      }
      case 'WEB_ZOOM':
        if (eff.deckKey) webDeckDriver.setZoom(eff.deckKey, eff.zoomFactor);
        return null;
      case 'WEB_INTERACT':
        return webDeckDriver.sendInteract(eff.deckKey, eff);
      case 'DECK_CUT_EFFECT':
        await webMediaBridge?.handleCutEffect(eff);
        return null;
      case 'DOC_PREPARE':
        return wordDriver.prepareDoc(eff.docType, eff.filePath);
      case 'LIBRARY_PERSIST_ADD':
        return libraryStore.addItem(eff.item);
      case 'LIBRARY_PERSIST_RENAME':
        return libraryStore.renameItem(eff.libraryId, eff.title);
      case 'LIBRARY_PERSIST_REMOVE':
        return libraryStore.removeItem(eff.libraryId);
      case 'SHOTBOX_PERSIST':
        libraryStore.saveShotbox(eff.shotbox);
        return null;
      case 'RUNDOWN_PERSIST':
        libraryStore.saveRundown(eff.rundown);
        return null;
      case 'UI_LAYOUT_PERSIST':
        libraryStore.saveUiLayout(eff.layout);
        return null;
      case 'DSK_FAVORITES_PERSIST':
        dskFavStore.save(eff.favorites);
        return null;
      case 'BLACKBOX_CAPTURE':
        return exportBlackboxToDisk(eff.reason);
      case 'VOICE_SYNC_SETTINGS':
        if (voiceStore && eff.voice) voiceStore.updateSettings({ requireWakeWord: eff.voice.requireWakeWord, sensitivity: eff.voice.sensitivity, wakeWords: eff.voice.wakeWords });
        return null;
      case 'STAGE_WINDOW_SET':
        return windowCoordinator ? windowCoordinator.setStageVisible(eff.visible) : Boolean(eff.visible);
      case 'PANEL_POPOUT_APPLY':
        return windowCoordinator ? windowCoordinator.applyPopoutEffect(eff) : null;
      default: {
        const res = await webMediaBridge?.handleEffect(eff);
        return res !== undefined ? res : null;
      }
    }
  }
});
webMediaBridge = createWebDeckMediaBridge({ webDeckDriver, store, libraryStore });
webMediaBridge.startTelemetry();

store.subscribe((snap, reason) => {
  if (windowCoordinator) windowCoordinator.broadcastState(snap, reason);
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
  windowCoordinator = createWindowCoordinator({
    BrowserWindow,
    screen,
    preloadPath: path.join(__dirname, 'preload.cjs'),
    aiPort: actualAiPort,
    pptDriver,
    webDeckDriver,
    store,
    onConsoleClosed: () => {
      consoleWin = null;
      gracefulShutdown();
    }
  });
  const wins = windowCoordinator.createWindows();
  windowCoordinator.registerPopoutIpc(ipcMain);
  stageWin = wins.stageWin;
  consoleWin = wins.consoleWin;
}

async function gracefulShutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  if (telemetryTimer) {
    clearInterval(telemetryTimer);
    telemetryTimer = null;
  }
  windowCoordinator?.destroyWindows();
  stageWin = null;
  consoleWin = null;
  try { pptDriver.shutdown(); } catch {}
  try { webMediaBridge?.stop(); } catch {}
  try { webDeckDriver.shutdown(); } catch {}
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
  const res = await dialog.showOpenDialog(consoleWin, {
    properties: ['openFile'],
    filters: PICK_FILE_FILTERS[kind] || PICK_FILE_FILTERS.media
  });
  return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
});

ipcMain.on('onestage:laser-move', (_event, pos) => {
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

app.whenReady().then(async () => {
  configureSessionPolicies(session.defaultSession);

  voiceStore = createVoiceMacroStore(DATA_DIR);
  const vSnap = voiceStore.getSnapshot();
  store.updateVoiceState({
    requireWakeWord: vSnap.requireWakeWord,
    sensitivity: vSnap.sensitivity,
    wakeWords: vSnap.wakeWords,
    macroCount: vSnap.macros.length
  });
  const voiceStt = createVoiceSttService({ modelsDir: MODELS_DIR });

  aiServer = createAiControlServer({
    store,
    publicDir: PUBLIC_DIR,
    coreDir: CORE_DIR,
    pdfjsDir: PDFJS_DIR,
    amrtfRegistry,
    lamrimQueryService,
    voiceStore,
    voiceStt,
    captureScreenshot: captureWindowPng,
    exportBlackboxToDisk,
    onShutdown: gracefulShutdown,
    aiToken: process.env.ONESTAGE_AI_TOKEN || '',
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
