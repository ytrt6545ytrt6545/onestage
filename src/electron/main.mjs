/**
 * OneStage (壹舞台) — 單一 Electron 主進程協調中樞
 * - 全系統僅此 1 個 Electron 應用程式家族（Operator Console + Single Composited Stage）
 * - 透過 koffi 原生 COM 控制背景雙槽 PowerPoint，並以 WGC sourceId 零拷貝送入前端 <video>
 * - 內建本機 AI 控制埠 (Port 8892) 與 < 5MB 環形黑盒子打包落地
 */

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, screen, desktopCapturer, dialog, session, globalShortcut, shell } from 'electron';
import { createStageStore } from '../core/stage-store.mjs';
import { createBlackboxRing } from '../core/blackbox-ring.mjs';
import { createLibraryStore } from '../core/library-store.mjs';
import { createDskFavoritesStore } from '../core/dsk-favorites-store.mjs';
import { createDskAssetsStore } from '../cartridges/dsk-assets/dsk-assets-store.mjs';
import { createVirtualDisplayManager } from '../cartridges/display/virtual-display-manager.mjs';
import { installVirtualDisplayDriver, runElevatedVddInstallTask } from '../cartridges/display/virtual-display-installer.mjs';
import { createZoomMeetingController } from '../cartridges/zoom/zoom-meeting-controller.mjs';
import { createZoomPillManager, registerZoomShortcuts } from './zoom-pill-window.mjs';
import { enumDisplayAdapters } from '../native/win32-display.mjs';
import { createUpdater } from '../cartridges/updater/updater.mjs';
import { AmrtfLessonRegistry } from '../core/amrtf-lesson-registry.mjs';
import { createPptDriver } from '../native/ppt-driver.mjs';
import { createWordDriver } from '../native/word-driver.mjs';
import { createLamrimQueryService } from './lamrim-query-service.mjs';
import { configureSessionPolicies, PICK_FILE_FILTERS, loadProjectEnv } from './session-policies.mjs';
import { createAiControlServer } from '../ai/ai-control-server.mjs';
import { createVoiceMacroStore } from '../core/voice-macro-store.mjs';
import { createVoiceSttService } from '../ai/voice-stt-service.mjs';
import { createVoiceModelDownloader } from '../ai/voice-model-downloader.mjs';
import { resolveRuntimePaths, schedulePackagedUpdateCheck, wireUpdaterOptions } from './runtime-paths.mjs';
import { createWindowCoordinator } from './window-coordinator.mjs';
import { createWebDeckDriver } from './web-deck-driver.mjs';
import { createWebDeckMediaBridge } from './web-deck-media-bridge.mjs';
import { createMediaSourceResolver } from './window-media-source.mjs';
import { createBlackboxExporter } from './blackbox-exporter.mjs';
import { createEffectRouter } from './effect-router.mjs';
import { registerIpcHandlers } from './ipc-handlers.mjs';
import { createMemoryTelemetry } from './memory-telemetry.mjs';

// 提權安裝虛擬螢幕驅動子進程入口：只執行 nefconw 安裝並寫回結果檔，不建立視窗與伺服器
const vddTaskIdx = process.argv.indexOf('--onestage-install-vdd');
if (vddTaskIdx !== -1 && process.argv[vddTaskIdx + 1]) {
  const result = runElevatedVddInstallTask(process.argv[vddTaskIdx + 1]);
  process.exit(result.ok ? 0 : 1);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
loadProjectEnv(PROJECT_ROOT);
const paths = resolveRuntimePaths({ app, projectRoot: PROJECT_ROOT, resourcesPath: process.resourcesPath, env: process.env });
const { isPackaged: IS_PACKAGED, publicDir: PUBLIC_DIR, coreDir: CORE_DIR, pdfjsDir: PDFJS_DIR, dataDir: DATA_DIR, modelsDir: MODELS_DIR, logsDir: LOGS_DIR, iconPath: ICON_PATH } = paths;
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
let zoomPill = null;
let aiServer = null;
let actualAiPort = AI_PORT;
let telemetryTimer = null;
let isShuttingDown = false;

const blackbox = createBlackboxRing();
const pptDriver = createPptDriver({ stageWidth: 1280, stageHeight: 720, cacheDir: path.join(DATA_DIR, 'ppt-thumbs') });
const webDeckDriver = createWebDeckDriver({ BrowserWindow, stageWidth: 1280, stageHeight: 720 });
const libraryStore = createLibraryStore({ dataDir: DATA_DIR });
const dskFavStore = createDskFavoritesStore({ dataDir: DATA_DIR });
const dskAssets = createDskAssetsStore({ dir: path.join(DATA_DIR, 'dsk-assets') });
const displayManager = createVirtualDisplayManager({
  screen,
  enumAdapters: enumDisplayAdapters,
  installDriver: () => installVirtualDisplayDriver({
    dataDir: DATA_DIR,
    execPath: process.execPath,
    isPackaged: IS_PACKAGED,
    projectRoot: PROJECT_ROOT
  })
});
const updater = createUpdater(wireUpdaterOptions({ projectRoot: PROJECT_ROOT, isPackaged: IS_PACKAGED, openExternalFn: (url) => shell.openExternal(url), getStore: () => store, onShutdown: gracefulShutdown })); // 端點與模式可由 ONESTAGE_UPDATE_* 覆寫
const wordDriver = createWordDriver({ cacheDir: path.join(DATA_DIR, 'doc-cache') });
const amrtfRegistry = new AmrtfLessonRegistry({
  storePath: path.join(DATA_DIR, 'series-latest.json'),
  catalogUrlResolver: process.env.ONESTAGE_AMRTF_CATALOG_BASE
    ? (s) => `${process.env.ONESTAGE_AMRTF_CATALOG_BASE.replace(/\/+$/, '')}/${s.id}.html`
    : null
});
const lamrimQueryService = createLamrimQueryService();
const initialPersisted = libraryStore.loadAll();

const resolveWindowMediaSourceId = createMediaSourceResolver({ desktopCapturer });
const { captureWindowPng, exportBlackboxToDisk } = createBlackboxExporter({
  blackbox,
  logsDir: LOGS_DIR,
  getStageWin: () => stageWin,
  getConsoleWin: () => consoleWin,
  getState: () => store.getState()
});

let voiceStore = null;
let webMediaBridge = null;
const zoomController = createZoomMeetingController({
  onStateSnapshot: (snap) => store.updateZoomState(snap),
  focusConsole: () => { if (consoleWin && !consoleWin.isDestroyed()) { if (consoleWin.isMinimized()) consoleWin.restore(); consoleWin.show(); consoleWin.focus(); } },
  onShareStop: () => { const st = store.getState(); if (st.pgm?.playing || st.pgm?.type === 'web') store.dispatch({ cmd: 'MEDIA_CONTROL', slot: 'pgm', action: 'pause' }).catch(() => {}); if (st.bgAudio?.playing) store.dispatch({ cmd: 'BG_AUDIO_STOP' }).catch(() => {}); }
});

const store = createStageStore({
  initialLibrary: initialPersisted.items,
  initialShotbox: initialPersisted.shotbox,
  initialDskFavorites: dskFavStore.load(),
  initialDskAssets: dskAssets.snapshot(),
  initialRundown: libraryStore.loadRundown(),
  initialLayout: libraryStore.loadUiLayout(),
  initialStudyPrefs: libraryStore.loadStudyPrefs(),
  initialWorkspace: libraryStore.loadWorkspaceProfiles(),
  initialStageMedia: libraryStore.loadStageMedia(),
  onLog: (entry) => blackbox.recordEvent(entry),
  onEffect: createEffectRouter({
    pptDriver, webDeckDriver, wordDriver, libraryStore, dataDir: DATA_DIR, dskFavStore, dskAssets, displayManager,
    zoomController, updater, resolveWindowMediaSourceId, exportBlackboxToDisk,
    getWebMediaBridge: () => webMediaBridge, getVoiceStore: () => voiceStore, getWindowCoordinator: () => windowCoordinator
  })
});
webMediaBridge = createWebDeckMediaBridge({ webDeckDriver, store, libraryStore });
webMediaBridge.startTelemetry();

store.subscribe((snap, reason) => {
  if (windowCoordinator) windowCoordinator.broadcastState(snap, reason);
  if (zoomPill) { zoomPill.syncFromState(snap.zoom); zoomPill.broadcast(snap, reason); }
});

const refreshMemoryTelemetry = createMemoryTelemetry({ app, blackbox, store });

function createWindows() {
  windowCoordinator = createWindowCoordinator({
    BrowserWindow,
    screen,
    preloadPath: path.join(__dirname, 'preload.cjs'),
    iconPath: ICON_PATH,
    aiPort: actualAiPort,
    pptDriver,
    webDeckDriver,
    store,
    getStageTargetMode: () => displayManager.getTargetMode(),
    onDisplayChanged: () => { store.dispatch({ cmd: 'DISPLAY_TOPOLOGY' }).catch(() => {}); },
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
  if (telemetryTimer) { clearInterval(telemetryTimer); telemetryTimer = null; }
  try { await displayManager.shutdownRestoreIfNeeded(); } catch {}
  try { zoomController.stop(); } catch {}
  try { zoomPill?.destroy(); } catch {}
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

registerIpcHandlers({ ipcMain, dialog, pickFileFilters: PICK_FILE_FILTERS, dataDir: DATA_DIR, store, blackbox, libraryStore, webDeckDriver, shell, getConsoleWin: () => consoleWin, getStageWin: () => stageWin, getAiPort: () => actualAiPort, resolveWindowMediaSourceId, refreshMemoryTelemetry });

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
  const voiceModelDownloader = createVoiceModelDownloader({ modelsDir: MODELS_DIR, onModelReady: () => voiceStt.resetCache?.() });
  aiServer = createAiControlServer({
    store, publicDir: PUBLIC_DIR, coreDir: CORE_DIR, pdfjsDir: PDFJS_DIR, dskAssetsDir: dskAssets.dir,
    amrtfRegistry, lamrimQueryService, voiceStore, voiceStt, voiceModelDownloader,
    captureScreenshot: captureWindowPng, exportBlackboxToDisk, onShutdown: gracefulShutdown,
    aiToken: process.env.ONESTAGE_AI_TOKEN || '', port: AI_PORT
  });
  const bound = await aiServer.listen();
  actualAiPort = bound.port;
  blackbox.recordEvent({ level: 'info', event: 'BOOT_READY', aiPort: actualAiPort });
  if (process.env.ONESTAGE_SKIP_BG_REFRESH !== '1') {
    amrtfRegistry.refreshAllStale().catch(() => {});
  }

  createWindows();
  zoomPill = createZoomPillManager({ BrowserWindow, screen, preloadPath: path.join(__dirname, 'preload.cjs'), iconPath: ICON_PATH, getAiPort: () => actualAiPort });
  store.dispatch({ cmd: 'DISPLAY_TOPOLOGY' })
    .then(() => store.dispatch({ cmd: 'DISPLAY_EXTEND', auto: true }).catch(() => {}))
    .then(() => store.dispatch({ cmd: 'LIBRARY_CLOUD_SYNC' }).catch(() => {}))
    .then(() => store.dispatch({ cmd: 'UPDATER_CHECK', offline: true }))
    .then(() => schedulePackagedUpdateCheck({ isPackaged: IS_PACKAGED, env: process.env, store }))
    .catch(() => {});
  // 全域急停鍵 Ctrl+Alt+F12（收回延伸螢幕）與 Zoom 專屬快捷鍵（Alt+S 停分享／秒切）
  try { globalShortcut.register('Control+Alt+F12', () => { store.dispatch({ cmd: 'DISPLAY_RETRACT' }).catch(() => {}); }); } catch {}
  registerZoomShortcuts({ globalShortcut, store });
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

app.on('window-all-closed', () => { gracefulShutdown(); });
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch {} });
app.on('before-quit', () => { try { pptDriver.shutdown(); } catch {} });
