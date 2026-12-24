/**
 * OneStage (壹舞台) — 視窗協調器
 * 1. 單螢幕預設隱藏 Stage 視窗，開啟時為右下角可見 PiP；接上（含虛擬）第二螢幕則自動全螢幕顯示。
 * 2. 將 PowerPoint 放映視窗停泊於全域最下方螢幕之右下角 3x3 物理像素處 (HWND_BOTTOM)：
 *    - 保留 DWM 60fps 滿幀 1280x720 合成，不黑屏、不降畫質
 *    - 桌面上完全不可見（主控台任意縮小或搬移皆不探頭，且絕不穿幫至其他副螢幕）
 *    - 物理隔離主控台滑鼠座標，徹底杜絕 Chromium DesktopAndCursorComposer 將游標錄進舞台畫面
 */

import fs from 'node:fs';
import { computeSingleScreenPipBounds } from '../core/virtual-display-logic.mjs';
import { pickExternalDisplay } from '../core/stage-display-picker.mjs';

function toPhysicalRect(display) {
  const sf = Number(display?.scaleFactor) > 0 ? Number(display.scaleFactor) : 1;
  const b = display?.bounds || { x: 0, y: 0, width: 1920, height: 1080 };
  const left = Math.round(b.x * sf);
  const top = Math.round(b.y * sf);
  const right = Math.round((b.x + b.width) * sf);
  const bottom = Math.round((b.y + b.height) * sf);
  return { id: display?.id, left, top, right, bottom, width: right - left, height: bottom - top };
}

export function computeHiddenCornerParkBounds(displays = [], primaryDisplay = null, stageWidth = 1280, stageHeight = 720) {
  const list = Array.isArray(displays) && displays.length > 0
    ? displays
    : (primaryDisplay ? [primaryDisplay] : [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 }]);
  const physList = list.map(toPhysicalRect);
  const primaryId = primaryDisplay?.id;

  // 選出物理底邊 (bottom) 最靠下的螢幕；若同高優先選主螢幕，確保 y 往下延伸區絕對沒有任何其他螢幕
  let target = physList[0];
  for (const cand of physList.slice(1)) {
    if (cand.bottom > target.bottom || (cand.bottom === target.bottom && cand.id === primaryId)) {
      target = cand;
    }
  }

  return {
    x: target.right - 3,
    y: target.bottom - 3,
    width: stageWidth,
    height: stageHeight
  };
}

// 相容舊匯出名稱供既有引用平滑過渡
export const computeBehindConsoleBounds = computeHiddenCornerParkBounds;

const POPOUT_PRESETS = Object.freeze({
  rundown: { title: 'OneStage — 課程流程', width: 380, height: 580, minWidth: 280, minHeight: 240 },
  shotbox: { title: 'OneStage — 常用', width: 360, height: 280, minWidth: 260, minHeight: 200 },
  monitors: { title: 'OneStage — 雙監視器', width: 760, height: 380, minWidth: 380, minHeight: 220 },
  dock: { title: 'OneStage — 素材與功能塢', width: 720, height: 340, minWidth: 360, minHeight: 220 }
});

export function createWindowCoordinator({ BrowserWindow, screen, preloadPath, iconPath = '', aiPort, pptDriver, webDeckDriver, store, onConsoleClosed, getStageTargetMode = () => 'auto', onDisplayChanged = null }) {
  const validIcon = iconPath && fs.existsSync(iconPath) ? iconPath : undefined;
  let stageWin = null;
  let consoleWin = null;
  const popoutWins = new Map();

  function getDisplays() {
    const primary = screen.getPrimaryDisplay();
    const all = screen.getAllDisplays();
    // T-06：目標模式 primary＝強制舞台留在主螢幕 PiP，即使有副螢幕也不外送
    const external = getStageTargetMode() === 'primary' ? null : pickExternalDisplay(all, primary);
    return { primary, all, external };
  }

  function getCornerParkBounds() {
    try {
      const { primary, all } = getDisplays();
      return computeHiddenCornerParkBounds(all, primary, 1280, 720);
    } catch {
      return { x: 1917, y: 1077, width: 1280, height: 720 };
    }
  }

  /** 單螢幕備援：主螢幕右下角依比例縮放的可見 PiP（400–640px、16:9、不蓋工作列） */
  function getPipBounds() {
    try {
      const { primary } = getDisplays();
      const b = primary.bounds || {};
      const w = primary.workArea || {};
      const r = computeSingleScreenPipBounds({
        x: b.x, y: b.y, width: b.width, height: b.height,
        workX: w.x, workY: w.y, workWidth: w.width, workHeight: w.height
      });
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    } catch {
      return { x: 1200, y: 700, width: 640, height: 360 };
    }
  }

  function setStageVisible(visible) {
    if (!stageWin || stageWin.isDestroyed()) return false;
    const { primary, external } = getDisplays();
    const nextVisible = Boolean(visible);
    if (nextVisible) {
      if (external) {
        stageWin.setBounds(external.bounds);
        stageWin.setFullScreen(true);
        stageWin.showInactive();
      } else {
        stageWin.setFullScreen(false);
        // 單螢幕備援：右下角可見 PiP。實測停泊於螢幕外會讓 Zoom「分享已暫停」，故不採用；
        // 建議改用虛擬螢幕（DISPLAY_EXTEND）讓舞台全螢幕到第二螢幕後分享該螢幕。
        stageWin.setBounds(getPipBounds());
        stageWin.showInactive();
      }
    } else {
      if (stageWin.isFullScreen()) stageWin.setFullScreen(false);
      stageWin.hide();
    }
    return stageWin.isVisible();
  }

  function syncDisplayLayout() {
    const { external } = getDisplays();
    if (external) {
      setStageVisible(true);
      store.updateStageWindow({ visible: true, hasExternalDisplay: true });
    } else {
      store.updateStageWindow({
        visible: Boolean(stageWin && !stageWin.isDestroyed() && stageWin.isVisible()),
        hasExternalDisplay: false
      });
    }
    try { pptDriver.repositionAllDecks?.(); } catch {}
    try { webDeckDriver?.repositionAllDecks?.(); } catch {}
    try { onDisplayChanged?.(); } catch {}
  }

  /** T-06：顯示目標模式／虛擬螢幕切換後，依最新拓撲重新擺放舞台（副螢幕全螢幕或主螢幕 PiP） */
  function refreshStagePlacement() {
    if (!stageWin || stageWin.isDestroyed()) return false;
    const { external } = getDisplays();
    if (external || stageWin.isVisible()) setStageVisible(true);
    store.updateStageWindow({ visible: stageWin.isVisible(), hasExternalDisplay: Boolean(external) });
    return true;
  }

  function createWindows() {
    const { primary, external } = getDisplays();
    const stageBounds = external ? external.bounds : getPipBounds();

    stageWin = new BrowserWindow({
      title: 'OneStage — 唯一合成舞台',
      icon: validIcon,
      x: stageBounds.x,
      y: stageBounds.y,
      width: stageBounds.width,
      height: stageBounds.height,
      frame: false,
      fullscreen: Boolean(external),
      backgroundColor: '#09090b',
      show: Boolean(external),
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        backgroundThrottling: false
      }
    });
    stageWin.loadURL(`http://127.0.0.1:${aiPort}/ui/stage.html`);

    const wa = primary.workArea;
    const initW = Math.max(820, Math.round(wa.width * 0.88));
    const initH = Math.max(560, Math.round(wa.height * 0.88));
    const initX = wa.x + Math.round((wa.width - initW) / 2);
    const initY = wa.y + Math.round((wa.height - initH) / 2);

    consoleWin = new BrowserWindow({
      title: 'OneStage — 壹舞台導播控場艙',
      icon: validIcon,
      x: initX,
      y: initY,
      width: initW,
      height: initH,
      minWidth: 380,
      minHeight: 280,
      resizable: true,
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
    consoleWin.maximize();
    consoleWin.loadURL(`http://127.0.0.1:${aiPort}/ui/console.html`);

    pptDriver.setParkBoundsProvider?.(getCornerParkBounds);
    webDeckDriver?.setParkBoundsProvider?.(getCornerParkBounds);
    store.updateStageWindow({ visible: Boolean(external), hasExternalDisplay: Boolean(external) });

    screen.on('display-added', syncDisplayLayout);
    screen.on('display-removed', syncDisplayLayout);
    screen.on('display-metrics-changed', syncDisplayLayout);

    consoleWin.on('closed', () => {
      closeAllPopouts();
      consoleWin = null;
      onConsoleClosed?.();
    });

    return { stageWin, consoleWin };
  }

  function getPopoutIds() {
    return Array.from(popoutWins.keys());
  }

  function getPopoutsSnapshot() {
    const snap = {};
    for (const id of Object.keys(POPOUT_PRESETS)) {
      const win = popoutWins.get(id);
      const open = Boolean(win && !win.isDestroyed());
      snap[id] = { open, pinned: open && Boolean(win.isAlwaysOnTop()) };
    }
    return snap;
  }

  function notifyPopoutState(syncStore = true) {
    const ids = getPopoutIds();
    for (const win of [consoleWin, ...popoutWins.values()]) {
      if (win && !win.isDestroyed()) {
        try { win.webContents.send('onestage:popout-state', ids); } catch {}
      }
    }
    if (syncStore) {
      try { store?.updatePopouts?.(getPopoutsSnapshot()); } catch {}
    }
  }

  function openPopout(panelId) {
    const preset = POPOUT_PRESETS[panelId];
    if (!preset) return { ok: false, error: `Unknown panel "${panelId}"` };
    const existing = popoutWins.get(panelId);
    if (existing && !existing.isDestroyed()) {
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      return { ok: true, panelId, poppedIds: getPopoutIds() };
    }
    const { primary } = getDisplays();
    const wa = primary.workArea;
    const offset = popoutWins.size * 28;
    const win = new BrowserWindow({
      title: preset.title,
      icon: validIcon,
      x: wa.x + 40 + offset,
      y: wa.y + 40 + offset,
      width: preset.width,
      height: preset.height,
      minWidth: preset.minWidth,
      minHeight: preset.minHeight,
      resizable: true,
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
    popoutWins.set(panelId, win);
    win.loadURL(`http://127.0.0.1:${aiPort}/ui/console.html?panel=${encodeURIComponent(panelId)}`);
    win.on('closed', () => {
      if (popoutWins.get(panelId) === win) {
        popoutWins.delete(panelId);
        notifyPopoutState();
      }
    });
    notifyPopoutState();
    return { ok: true, panelId, poppedIds: getPopoutIds() };
  }

  function closePopout(panelId) {
    const win = popoutWins.get(panelId);
    if (win && !win.isDestroyed()) {
      try { win.close(); } catch {}
    } else {
      popoutWins.delete(panelId);
      notifyPopoutState();
    }
    return { ok: true, poppedIds: getPopoutIds() };
  }

  function closeAllPopouts() {
    for (const win of Array.from(popoutWins.values())) {
      if (win && !win.isDestroyed()) {
        try { win.destroy(); } catch {}
      }
    }
    popoutWins.clear();
    notifyPopoutState();
    return { ok: true, poppedIds: [] };
  }

  function setPopoutPin(panelId, pinned) {
    const win = popoutWins.get(panelId);
    if (!win || win.isDestroyed()) return { ok: false, pinned: false };
    const next = Boolean(pinned);
    win.setAlwaysOnTop(next, next ? 'floating' : 'normal');
    return { ok: true, panelId, pinned: win.isAlwaysOnTop() };
  }

  function broadcastState(snap, reason) {
    for (const win of [stageWin, consoleWin, ...popoutWins.values()]) {
      if (win && !win.isDestroyed()) {
        try { win.webContents.send('onestage:state', snap, reason); } catch {}
      }
    }
  }

  function applyPopoutEffect({ action, panelId, pinned } = {}) {
    if (action === 'open') openPopout(panelId);
    else if (action === 'close') closePopout(panelId);
    else if (action === 'closeAll') closeAllPopouts();
    else if (action === 'pin') setPopoutPin(panelId, pinned);
    return getPopoutsSnapshot();
  }

  function registerPopoutIpc(ipcMain) {
    ipcMain.handle('onestage:popout-open', (_ev, panelId) => openPopout(String(panelId || '')));
    ipcMain.handle('onestage:popout-close', (_ev, panelId) => closePopout(String(panelId || '')));
    ipcMain.handle('onestage:popout-close-all', () => closeAllPopouts());
    ipcMain.handle('onestage:popout-pin', (_ev, panelId, pinned) => setPopoutPin(String(panelId || ''), pinned));
    ipcMain.handle('onestage:popout-list', () => getPopoutIds());
  }

  function destroyWindows() {
    screen.removeListener('display-added', syncDisplayLayout);
    screen.removeListener('display-removed', syncDisplayLayout);
    screen.removeListener('display-metrics-changed', syncDisplayLayout);
    closeAllPopouts();
    for (const win of [stageWin, consoleWin]) {
      if (win && !win.isDestroyed()) {
        try { win.destroy(); } catch {}
      }
    }
    stageWin = null;
    consoleWin = null;
  }

  return {
    createWindows,
    destroyWindows,
    setStageVisible,
    refreshStagePlacement,
    openPopout,
    closePopout,
    closeAllPopouts,
    setPopoutPin,
    applyPopoutEffect,
    getPopoutsSnapshot,
    broadcastState,
    registerPopoutIpc,
    getWindows: () => ({ stageWin, consoleWin })
  };
}
