/**
 * OneStage (壹舞台) — 原生 PowerPoint COM 雙槽位驅動引擎 (0 PowerShell / 0 .bat)
 * 支援 deckA / deckB 雙簡報同時熱待命、100% 保留頁內逐點擊動畫，並提供 HWND 供 WGC 60fps 擷取。
 */

import path from 'node:path';
import fs from 'node:fs';
import { createComObject } from './com-dispatch.mjs';
import {
  enablePerMonitorDpiV2,
  getForegroundWindow,
  isWindow,
  listSlideShowWindows,
  positionSlideShowWindow,
  pulseWindowForAnimation,
  setForegroundWindow,
  suppressPowerPointPresenterView
} from './win32.mjs';
import {
  handlePptClick,
  refreshActiveClockMacro,
  stopDeckMacros
} from './ppt-hit-macro.mjs';
import {
  getSlideTexts as readSlideTexts,
  setSlideText as writeSlideText,
  exportDeckThumbnails,
  openNativeEdit as openDeckNativeEdit
} from './ppt-slide-tools.mjs';

const MSO_TRUE = -1;
const MSO_FALSE = 0;

export function createPptDriver({ stageWidth = 1280, stageHeight = 720, parkBoundsProvider = null, cacheDir = null } = {}) {
  enablePerMonitorDpiV2();

  let app = null;
  let restoreRegistry = null;
  let getParkBounds = typeof parkBoundsProvider === 'function' ? parkBoundsProvider : null;
  const decks = new Map(); // deckKey -> { filePath, pres, ssw, view, hwnd, slideCount }

  function resolveDeckBounds(deckKey) {
    const offset = deckKey === 'deckB' ? 1 : 0;
    const provided = getParkBounds?.();
    if (provided && provided.width > 0 && provided.height > 0) {
      return {
        x: Math.round(provided.x + offset),
        y: Math.round(provided.y + offset),
        width: Math.round(provided.width),
        height: Math.round(provided.height)
      };
    }
    const baseOffset = deckKey === 'deckB' ? 60 : 30;
    return { x: baseOffset, y: baseOffset, width: stageWidth, height: stageHeight };
  }

  function parkDeckWindow(deckKey, hwnd) {
    if (!hwnd || !isWindow(hwnd)) return;
    const rect = resolveDeckBounds(deckKey);
    positionSlideShowWindow(hwnd, { ...rect, bottom: true });
  }

  function ensureApp() {
    if (app && !app.released) return app;
    restoreRegistry = suppressPowerPointPresenterView();
    app = createComObject('PowerPoint.Application');
    try {
      app.set('DisplayAlerts', 1); // ppAlertsNone = 1
    } catch {
      // Ignore if restricted
    }
    try {
      app.set('AutomationSecurity', 1); // msoAutomationSecurityLow = 1 (允許 .pptm 時間計算／倒數巨集)
    } catch {}
    return app;
  }

  function readDeckProgress(entry) {
    let slideIndex = 1;
    let clickIndex = 0;
    let clickCount = 0;
    try {
      const state = entry.view.get('State');
      // ppSlideShowDone = 3: 防止點過頭進入黑底結束畫面，自動釘在最後一頁
      if (state === 3 && entry.slideCount > 0) {
        entry.view.call('GotoSlide', entry.slideCount, MSO_FALSE);
      }
      slideIndex = Number(entry.view.get('CurrentShowPosition') || 1);
    } catch {
      slideIndex = 1;
    }
    try {
      clickCount = Number(entry.view.call('GetClickCount') || 0);
      const rawClick = Number(entry.view.call('GetClickIndex') || 0);
      // PowerPoint COM 中 -1 代表該頁尚未點擊或無動畫
      clickIndex = rawClick < 0 ? 0 : rawClick;
    } catch {
      clickIndex = 0;
      clickCount = 0;
    }

    return {
      hwnd: entry.hwnd,
      slideIndex: Math.max(1, Math.min(entry.slideCount || 1, slideIndex)),
      slideCount: entry.slideCount,
      clickIndex,
      clickCount
    };
  }

  function closeDeck(deckKey) {
    const prev = decks.get(deckKey);
    if (!prev) return;
    decks.delete(deckKey);
    try {
      stopDeckMacros(app, prev);
    } catch {}
    try {
      prev.view?.call('Exit');
    } catch {}
    try {
      prev.pres?.set('Saved', MSO_TRUE);
      prev.pres?.call('Close');
    } catch {}
    prev.view?.release();
    prev.ssw?.release();
    prev.pres?.release();
  }

  function openDeck(deckKey, rawFilePath, { startSlide } = {}) {
    const filePath = path.resolve(rawFilePath);
    if (!fs.existsSync(filePath)) {
      throw new Error(`PPT file not found: ${filePath}`);
    }

    const existing = decks.get(deckKey);
    if (existing && existing.filePath === filePath && isWindow(existing.hwnd)) {
      if (typeof startSlide === 'number' && startSlide >= 1 && startSlide <= existing.slideCount) {
        try {
          existing.view.call('GotoSlide', startSlide, MSO_TRUE);
        } catch {}
      }
      return readDeckProgress(existing);
    }

    closeDeck(deckKey);
    const pptApp = ensureApp();
    const presentations = pptApp.get('Presentations');

    let pres = null;
    try {
      // WithWindow = MSO_FALSE: 不開龐大的 PowerPoint 編輯器主視窗，省記憶體又乾淨
      pres = presentations.call('Open', filePath, MSO_TRUE, MSO_FALSE, MSO_FALSE);
    } finally {
      presentations.release();
    }

    const slides = pres.get('Slides');
    const slideCount = Number(slides.get('Count') || 0);
    slides.release();

    const sss = pres.get('SlideShowSettings');
    try {
      sss.set('ShowPresenterView', MSO_FALSE);
    } catch {}
    try {
      sss.set('ShowWithAnimation', MSO_TRUE);
      sss.set('ShowWithNarration', MSO_TRUE);
      sss.set('AdvanceMode', 1); // ppSlideShowManualAdvance
      sss.set('ShowType', 1); // ppShowTypeSpeaker (100% 純淨無邊框畫布)
    } catch {}

    const prevFg = getForegroundWindow();
    const beforeHwnds = new Set(listSlideShowWindows().map((w) => w.hwnd));

    const ssw = sss.call('Run');
    sss.release();

    if (!ssw) {
      pres.call('Close');
      pres.release();
      if (prevFg) setForegroundWindow(prevFg);
      throw new Error(`Failed to start SlideShowWindow for ${path.basename(filePath)}`);
    }

    const view = ssw.get('View');
    try {
      view.set('PointerType', 3); // ppSlideShowPointerAlwaysHidden = 3 (永久隱藏簡報內滑鼠游標)
    } catch {}
    const baseName = path.basename(filePath, path.extname(filePath));
    let hwnd = 0;
    const afterWindows = listSlideShowWindows();
    const newlySpawned = afterWindows.find((w) => !beforeHwnds.has(w.hwnd));
    const titleMatched = afterWindows.find((w) => w.title.includes(baseName));
    hwnd = (newlySpawned || titleMatched || afterWindows[0] || { hwnd: 0 }).hwnd;

    // 停泊於桌面底層 (HWND_BOTTOM, SWP_NOACTIVATE)：躲在主控台正後方且讓 Windows WGC 保持 60fps 滿幀合成
    parkDeckWindow(deckKey, hwnd);
    if (prevFg && prevFg !== hwnd) {
      setForegroundWindow(prevFg);
    }

    if (startSlide > 1 && startSlide <= slideCount) {
      try {
        view.call('GotoSlide', startSlide, MSO_TRUE);
      } catch {}
    }

    const entry = { deckKey, filePath, pres, ssw, view, hwnd, slideCount, macroActive: false };
    decks.set(deckKey, entry);
    return readDeckProgress(entry);
  }

  function step(deckKey, dir = 'next') {
    const entry = decks.get(deckKey);
    if (!entry || !isWindow(entry.hwnd)) {
      throw new Error(`Deck "${deckKey}" is not active`);
    }
    const prevFg = getForegroundWindow();
    // 關鍵物理鐵律：必須呼叫 PowerPoint COM 自身的 ssw.Activate() 才會喚醒頁內逐點擊動畫重繪迴圈！
    try {
      entry.ssw.call('Activate');
    } catch {
      pulseWindowForAnimation(entry.hwnd);
    }
    if (dir === 'prev') {
      entry.view.call('Previous');
    } else {
      // 若已在最後一頁且所有頁內動畫已播完，不再呼叫 Next() 避免跳入黑底結束頁
      const before = readDeckProgress(entry);
      const atEnd = before.slideIndex >= before.slideCount && before.clickIndex >= before.clickCount;
      if (!atEnd) {
        entry.view.call('Next');
      }
    }
    if (entry.macroActive) {
      refreshActiveClockMacro(app, entry);
    }
    parkDeckWindow(entry.deckKey, entry.hwnd);
    if (prevFg && prevFg !== entry.hwnd) {
      setForegroundWindow(prevFg);
    }
    return readDeckProgress(entry);
  }

  function gotoSlide(deckKey, slideNumber) {
    const entry = decks.get(deckKey);
    if (!entry || !isWindow(entry.hwnd)) {
      throw new Error(`Deck "${deckKey}" is not active`);
    }
    const prevFg = getForegroundWindow();
    const target = Math.max(1, Math.min(entry.slideCount || 1, Math.round(slideNumber)));
    try {
      entry.ssw.call('Activate');
    } catch {
      pulseWindowForAnimation(entry.hwnd);
    }
    entry.view.call('GotoSlide', target, MSO_TRUE);
    if (entry.macroActive) {
      refreshActiveClockMacro(app, entry);
    }
    parkDeckWindow(entry.deckKey, entry.hwnd);
    if (prevFg && prevFg !== entry.hwnd) {
      setForegroundWindow(prevFg);
    }
    return readDeckProgress(entry);
  }

  function clickAt(deckKey, normX, normY) {
    const entry = decks.get(deckKey);
    if (!entry || !isWindow(entry.hwnd)) {
      throw new Error(`Deck "${deckKey}" is not active`);
    }
    const prevFg = getForegroundWindow();
    const before = readDeckProgress(entry);
    const hitRes = handlePptClick({ app: ensureApp(), entry, normX, normY, curSlide: before.slideIndex });
    parkDeckWindow(deckKey, entry.hwnd);
    if (prevFg && prevFg !== entry.hwnd) {
      setForegroundWindow(prevFg);
    }
    return {
      ...readDeckProgress(entry),
      hit: Boolean(hitRes.hit),
      kind: hitRes.kind || 'blank',
      macroName: hitRes.macroName || '',
      macroActive: Boolean(entry.macroActive)
    };
  }

  function getSlideTexts(deckKey, slideNumber) {
    const entry = decks.get(deckKey);
    if (!entry || !isWindow(entry.hwnd)) {
      throw new Error(`Deck "${deckKey}" is not active`);
    }
    const cur = slideNumber || readDeckProgress(entry).slideIndex;
    return readSlideTexts(entry, cur);
  }

  function setSlideText(deckKey, slideNumber, shapeIndex, text) {
    const entry = decks.get(deckKey);
    if (!entry || !isWindow(entry.hwnd)) {
      throw new Error(`Deck "${deckKey}" is not active`);
    }
    const prevFg = getForegroundWindow();
    const cur = slideNumber || readDeckProgress(entry).slideIndex;
    const out = writeSlideText(entry, cur, shapeIndex, text, { cacheRoot: cacheDir });
    parkDeckWindow(deckKey, entry.hwnd);
    if (prevFg && prevFg !== entry.hwnd) {
      setForegroundWindow(prevFg);
    }
    return out;
  }

  function getThumbnails(deckKey, { force = false } = {}) {
    const entry = decks.get(deckKey);
    if (!entry || !isWindow(entry.hwnd)) {
      throw new Error(`Deck "${deckKey}" is not active`);
    }
    if (!cacheDir) return { slideCount: entry.slideCount, thumbs: [] };
    return exportDeckThumbnails(entry, cacheDir, { force });
  }

  function openNativeEdit(deckKey, slideNumber) {
    const entry = decks.get(deckKey);
    if (!entry || !isWindow(entry.hwnd)) {
      throw new Error(`Deck "${deckKey}" is not active`);
    }
    const cur = slideNumber || readDeckProgress(entry).slideIndex;
    return openDeckNativeEdit(ensureApp(), entry, cur);
  }

  function getDeckInfo(deckKey) {
    const entry = decks.get(deckKey);
    if (!entry || !isWindow(entry.hwnd)) return null;
    return readDeckProgress(entry);
  }

  function shutdown() {
    for (const key of Array.from(decks.keys())) {
      closeDeck(key);
    }
    if (app && !app.released) {
      try {
        const presCol = app.get('Presentations');
        const remaining = Number(presCol.get('Count') || 0);
        presCol.release();
        // 僅在沒有使用者自己打開的其他簡報時才關閉 PowerPoint 主程式
        if (remaining === 0) {
          app.call('Quit');
        }
      } catch {}
      app.release();
      app = null;
    }
    if (restoreRegistry) {
      try {
        restoreRegistry();
      } catch {}
      restoreRegistry = null;
    }
  }

  function setParkBoundsProvider(fn) {
    getParkBounds = typeof fn === 'function' ? fn : null;
    repositionAllDecks();
  }

  function repositionAllDecks() {
    for (const [deckKey, entry] of decks.entries()) {
      parkDeckWindow(deckKey, entry.hwnd);
    }
  }

  return {
    openDeck,
    closeDeck,
    step,
    gotoSlide,
    clickAt,
    getSlideTexts,
    setSlideText,
    getThumbnails,
    openNativeEdit,
    getDeckInfo,
    setParkBoundsProvider,
    repositionAllDecks,
    shutdown
  };
}
