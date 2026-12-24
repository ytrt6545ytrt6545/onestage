/**
 * OneStage (壹舞台) — 螢幕頂邊極小懸浮藥丸視窗與 Zoom 全域快捷鍵註冊（Ticket 04）
 * 獨立自 main.mjs 拆出，確保主進程維持 < 250 行；藥丸視窗 focusable: false 不搶焦點。
 */

import fs from 'node:fs';
import { computeTopPillBounds } from '../core/zoom-meeting-logic.mjs';

export function registerZoomShortcuts({ globalShortcut, store }) {
  if (!globalShortcut || !store) return;
  const bindings = [
    ['Control+Alt+S', { cmd: 'ZOOM_SHARE_STOP' }],
    ['Control+Alt+Space', { cmd: 'ZOOM_SWITCH_FOCUS', target: 'toggle' }],
    ['Control+Alt+P', { cmd: 'ZOOM_SWITCH_FOCUS', target: 'toggle' }]
  ];
  for (const [accel, cmd] of bindings) {
    try {
      globalShortcut.register(accel, () => {
        store.dispatch(cmd).catch(() => {});
      });
    } catch {}
  }
  try {
    globalShortcut.register('Control+Alt+D', () => {
      const cur = Boolean(store.getState().stageAudio?.ducked);
      store.dispatch({ cmd: 'STAGE_AUDIO_DUCK', active: !cur }).catch(() => {});
    });
  } catch {}
}

export function createZoomPillManager({ BrowserWindow, screen, preloadPath, iconPath = '', getAiPort }) {
  const validIcon = iconPath && fs.existsSync(iconPath) ? iconPath : undefined;
  let pillWin = null;
  let lastVisible = false;

  function computeBounds() {
    try {
      const primary = screen.getPrimaryDisplay();
      const w = primary?.workArea || primary?.bounds || { x: 0, y: 0, width: 1920, height: 1032 };
      const b = computeTopPillBounds({ left: w.x, top: w.y, width: w.width, height: w.height }, 216, 32);
      return { ...b, y: Math.round(w.y + 2) };
    } catch {
      return { x: 852, y: 2, width: 216, height: 32 };
    }
  }

  function ensureWindow() {
    if (pillWin && !pillWin.isDestroyed()) return pillWin;
    const b = computeBounds();
    pillWin = new BrowserWindow({
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      icon: validIcon,
      useContentSize: true,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      focusable: false,
      alwaysOnTop: true,
      show: false,
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    try {
      pillWin.setAlwaysOnTop(true, 'screen-saver');
      pillWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      pillWin.webContents.once('did-finish-load', () => {
        try { pillWin.webContents.setZoomFactor(1.0); } catch {}
      });
    } catch {}
    const port = typeof getAiPort === 'function' ? getAiPort() : 8892;
    pillWin.loadURL(`http://127.0.0.1:${port}/ui/zoom-pill.html`).catch(() => {});
    pillWin.on('closed', () => {
      pillWin = null;
      lastVisible = false;
    });
    return pillWin;
  }

  function syncFromState(zoomState) {
    const shouldShow = Boolean(zoomState?.enabled);
    if (!shouldShow) {
      if (pillWin && !pillWin.isDestroyed() && lastVisible) {
        pillWin.hide();
      }
      lastVisible = false;
      return;
    }
    const win = ensureWindow();
    const b = computeBounds();
    try { win.setBounds(b, false); } catch {}
    if (!lastVisible) {
      try { win.showInactive(); } catch { try { win.show(); } catch {} }
      lastVisible = true;
    }
  }

  function broadcast(snap, reason) {
    if (pillWin && !pillWin.isDestroyed()) {
      try { pillWin.webContents.send('onestage:state', { state: snap, reason }); } catch {}
    }
  }

  function getHwnd() {
    if (!pillWin || pillWin.isDestroyed()) return 0;
    try { return pillWin.getNativeWindowHandle().readUInt32LE(0); } catch { return 0; }
  }

  function destroy() {
    if (pillWin && !pillWin.isDestroyed()) {
      try { pillWin.destroy(); } catch {}
    }
    pillWin = null;
    lastVisible = false;
  }

  return { syncFromState, broadcast, getHwnd, destroy };
}
