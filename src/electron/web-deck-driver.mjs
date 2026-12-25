/**
 * OneStage (壹舞台) — 雙槽背景網頁引擎 (webA / webB)
 * 與雙槽 PPT 完全同架構：
 * - 按需建立無邊框 1280x720 網頁視窗，停泊於螢幕右下角 3x3 物理像素處 (HWND_BOTTOM)，不搶焦點、0 游標穿幫
 * - PVW 強制靜音、CUT 切上 PGM 0 毫秒無縫開音且不重載網頁
 * - 透過 Chromium 原生 webContents.sendInputEvent 支援跨網域點擊與滾輪捲動
 */

import { positionSlideShowWindow, isWindow } from '../native/win32.mjs';

export function createWebDeckDriver({ BrowserWindow, stageWidth = 1280, stageHeight = 720, parkBoundsProvider = null } = {}) {
  let getParkBounds = typeof parkBoundsProvider === 'function' ? parkBoundsProvider : null;
  const decks = new Map(); // deckKey -> { win, hwnd, url, zoomFactor }

  function resolveDeckBounds(deckKey) {
    const offset = deckKey === 'webB' ? 2 : 1;
    const provided = getParkBounds?.();
    if (provided && provided.width > 0 && provided.height > 0) {
      return {
        x: Math.round(provided.x + offset),
        y: Math.round(provided.y + offset),
        width: stageWidth,
        height: stageHeight
      };
    }
    return { x: 1917 + offset, y: 1077 + offset, width: stageWidth, height: stageHeight };
  }

  function parkWin(deckKey, hwnd) {
    if (!hwnd || !isWindow(hwnd)) return;
    const rect = resolveDeckBounds(deckKey);
    positionSlideShowWindow(hwnd, { ...rect, bottom: true });
  }

  function ensureDeck(deckKey) {
    const existing = decks.get(deckKey);
    if (existing && existing.win && !existing.win.isDestroyed()) {
      return existing;
    }
    const rect = resolveDeckBounds(deckKey);
    const win = new BrowserWindow({
      title: `OneStage-WebDeck-${deckKey}`,
      x: rect.x,
      y: rect.y,
      width: stageWidth,
      height: stageHeight,
      useContentSize: true,
      frame: false,
      skipTaskbar: true,
      focusable: false,
      resizable: true,
      backgroundColor: '#ffffff',
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    });
    win.webContents.setAudioMuted(true);
    win.showInactive();
    let hwnd = 0;
    try {
      hwnd = win.getNativeWindowHandle().readUInt32LE(0);
    } catch {}
    parkWin(deckKey, hwnd);

    const entry = { win, hwnd, url: '', zoomFactor: 1.25 };
    decks.set(deckKey, entry);
    return entry;
  }

  function waitDomReady(wc, timeoutMs = 2200) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        wc.removeListener('dom-ready', finish);
        wc.removeListener('did-fail-load', finish);
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      wc.once('dom-ready', finish);
      wc.once('did-fail-load', finish);
    });
  }

  async function openDeck(deckKey, url, { zoomFactor = 1.25, muted = true } = {}) {
    const entry = ensureDeck(deckKey);
    const targetUrl = String(url || '').trim();
    const isAmrtf = /^https?:\/\/(?:www\.)?amrtf\.org\b/i.test(targetUrl);
    const z = isAmrtf ? 1.0 : Math.max(0.5, Math.min(3.0, Number(zoomFactor) || 1.25));
    entry.win.webContents.setAudioMuted(Boolean(muted));
    if (targetUrl && entry.url !== targetUrl) {
      const prevBase = entry.url.split('#')[0];
      const nextBase = targetUrl.split('#')[0];
      const isHashOnlySwitch = Boolean(entry.url && prevBase === nextBase && targetUrl.includes('#'));
      entry.url = targetUrl;
      if (isHashOnlySwitch) {
        const wc = entry.win.webContents;
        const inPage = new Promise((r) => {
          const t = setTimeout(r, 500);
          wc.once('did-navigate-in-page', () => { clearTimeout(t); r(); });
        });
        entry.win.loadURL(targetUrl).catch(() => {});
        await inPage;
        const waitReload = waitDomReady(wc, 2200);
        try { wc.reload(); } catch {}
        await waitReload;
      } else {
        const waitReady = waitDomReady(entry.win.webContents, 2200);
        const opts = /youtube(-nocookie)?\.com\/embed\//.test(targetUrl) ? { httpReferrer: 'https://www.amrtf.org/' } : undefined;
        entry.win.loadURL(targetUrl, opts).catch(() => {});
        await waitReady;
      }
    }
    entry.zoomFactor = z;
    try {
      entry.win.webContents.setZoomFactor(z);
    } catch {}
    parkWin(deckKey, entry.hwnd);
    return { hwnd: entry.hwnd, url: entry.url, zoomFactor: entry.zoomFactor };
  }

  function getDeckEntry(deckKey) {
    const entry = decks.get(deckKey);
    if (!entry || !entry.win || entry.win.isDestroyed()) return null;
    return entry;
  }

  function setMuted(deckKey, muted) {
    const entry = decks.get(deckKey);
    if (!entry || !entry.win || entry.win.isDestroyed()) return false;
    entry.win.webContents.setAudioMuted(Boolean(muted));
    return true;
  }

  function setVolume(deckKey, gain) {
    const entry = decks.get(deckKey);
    if (!entry || !entry.win || entry.win.isDestroyed()) return false;
    const g = Math.max(0, Math.min(1, Number(gain) || 0));
    entry.win.webContents.setAudioMuted(g <= 0.001);
    if (g > 0.001) {
      const pct = Math.round(g * 100);
      entry.win.webContents.executeJavaScript(
        `(() => { document.querySelectorAll('audio,video').forEach((el) => { try { el.volume = ${g}; } catch {} }); try { window.player?.setVolume?.(${pct}); } catch {} })();`,
        true
      ).catch(() => {});
    }
    return true;
  }

  function setZoom(deckKey, zoomFactor) {
    const entry = decks.get(deckKey);
    if (!entry || !entry.win || entry.win.isDestroyed()) return false;
    const z = Math.max(0.5, Math.min(3.0, Number(zoomFactor) || 1.25));
    entry.zoomFactor = z;
    try {
      entry.win.webContents.setZoomFactor(z);
    } catch {}
    return true;
  }

  function sendInteract(deckKey, { action, x = 0.5, y = 0.5, deltaY = 0 } = {}) {
    const entry = decks.get(deckKey);
    if (!entry || !entry.win || entry.win.isDestroyed()) return false;
    const wc = entry.win.webContents;
    const [cw, ch] = entry.win.getContentSize();
    const px = Math.min(Math.max(0, Math.round(Number(x) * cw)), Math.max(0, cw - 1));
    const py = Math.min(Math.max(0, Math.round(Number(y) * ch)), Math.max(0, ch - 1));

    if (action === 'click') {
      wc.sendInputEvent({ type: 'mouseMove', x: px, y: py });
      wc.sendInputEvent({ type: 'mouseDown', x: px, y: py, button: 'left', clickCount: 1 });
      wc.sendInputEvent({ type: 'mouseUp', x: px, y: py, button: 'left', clickCount: 1 });
      return true;
    }
    if (action === 'wheel') {
      const dy = Math.round(Number(deltaY) || 0);
      wc.sendInputEvent({ type: 'mouseWheel', x: px, y: py, deltaX: 0, deltaY: -dy, canScroll: true });
      return true;
    }
    return false;
  }

  function setParkBoundsProvider(fn) {
    getParkBounds = typeof fn === 'function' ? fn : null;
    repositionAllDecks();
  }

  function repositionAllDecks() {
    for (const [deckKey, entry] of decks.entries()) {
      parkWin(deckKey, entry.hwnd);
    }
  }

  function openLoginWindow(url) {
    const targetUrl = String(url || '').trim();
    if (!/^https?:\/\//i.test(targetUrl)) throw new Error('網址必須以 http:// 或 https:// 開頭');
    const win = new BrowserWindow({
      title: 'OneStage — 網站帳號登入（登入後關閉視窗即可）',
      width: 1100,
      height: 760,
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    win.loadURL(targetUrl).catch(() => {});
    return win;
  }

  function shutdown() {
    for (const entry of decks.values()) {
      if (entry.win && !entry.win.isDestroyed()) {
        try { entry.win.destroy(); } catch {}
      }
    }
    decks.clear();
  }

  return {
    openDeck,
    openLoginWindow,
    getDeckEntry,
    setMuted,
    setVolume,
    setZoom,
    sendInteract,
    setParkBoundsProvider,
    repositionAllDecks,
    shutdown
  };
}
