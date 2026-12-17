/**
 * OneStage (壹舞台) — 0-DOM 單一狀態樹初始工廠（空槽位與整機預設狀態）
 */

import { createDefaultShotboxConfig, normalizeShotboxConfig } from './shotbox-logic.mjs';
import { normalizeFavorites } from './overlay-design.mjs';
import { normalizeRundownList } from './rundown-logic.mjs';
import { createDefaultLaserState } from './interact-logic.mjs';
import { createDefaultPopoutsState, normalizeUiLayout } from './layout-dock-logic.mjs';
import { normalizeStudyPrefs } from './study-prefs-logic.mjs';
import { emptyDisplayTopology } from './display-handlers.mjs';
import { emptyUpdaterState } from './updater-logic.mjs';

export function createEmptySlotState() {
  return {
    cueId: null,
    libraryId: null,
    type: 'idle', // 'idle' | 'ppt' | 'pdf' | 'word' | 'video' | 'image' | 'web' | 'text'
    title: '空槽待命',
    source: '',
    docPdfPath: '',
    pageWidth: 1920,
    pageHeight: 1080,
    viewMode: 'fit-page',
    zoom: 1,
    panX: 0,
    panY: 0,
    pptDeckKey: null, // 'deckA' | 'deckB' — 綁定底層雙槽原生 PowerPoint 實例，CUT 時零視窗搬移！
    webDeckKey: null, // 'webA' | 'webB' — 綁定底層雙槽背景網頁引擎，PVW 靜音、CUT 零重載切換！
    slideIndex: 1,
    slideCount: 0,
    clickIndex: 0,
    clickCount: 0,
    playing: false,
    seekSeq: 0,
    seekTime: 0,
    zoomFactor: 1.25,
    meta: {}
  };
}

export function createInitialState({
  initialLibrary = [],
  initialShotbox = null,
  initialDskFavorites = null,
  initialDskAssets = null,
  initialRundown = [],
  initialLayout = null,
  initialStudyPrefs = null
} = {}) {
  return {
    stateRev: 1,
    updatedAt: Date.now(),
    blackout: false,
    transitionMs: 180,
    layout: normalizeUiLayout(initialLayout),
    popouts: createDefaultPopoutsState(),
    rundown: normalizeRundownList(initialRundown),
    library: Array.isArray(initialLibrary) ? structuredClone(initialLibrary) : [],
    shotbox: initialShotbox ? normalizeShotboxConfig(initialShotbox) : createDefaultShotboxConfig(),
    dskFavorites: normalizeFavorites(initialDskFavorites),
    studyPrefs: normalizeStudyPrefs(initialStudyPrefs),
    bgAudio: { playing: false, libraryId: null, title: '', source: '' },
    voice: { listening: false, requireWakeWord: true, sensitivity: 55, wakeWords: ['壹舞台', '一舞台', '導播'], macroCount: 0 },
    stageWindow: { visible: false, hasExternalDisplay: false },
    // T-06：顯示拓撲（由主進程 display 卡匣探測後寫入；AI 以 DISPLAY_TOPOLOGY 重新探測）
    displayTopology: emptyDisplayTopology(),
    updater: emptyUpdaterState(),
    laser: createDefaultLaserState(),
    pvw: createEmptySlotState(),
    pgm: createEmptySlotState(),
    dsk: {
      clock: {
        visible: false,
        position: 'top-right',
        layout: 'box',
        theme: 'dark-glass',
        fontId: 'round',
        backdrop: '',
        heading: ''
      },
      countdown: {
        visible: false,
        startedAtMs: 0,
        endAtMs: 0,
        durationSec: 300,
        targetTime: '',
        label: '倒數計時',
        expiredText: '時間到',
        autoHideOnExpire: false,
        layout: 'box',
        theme: 'dark-glass',
        fontId: 'sans',
        backdrop: '',
        heading: '距離開講'
      },
      card: {
        visible: false,
        title: '',
        subtitle: '',
        theme: 'dark-glass',
        fontId: 'sans',
        clearOnCut: false
      },
      // T-05：自訂背景圖／字型清單（由主進程 dsk-assets 卡匣提供，含 /dsk-assets/ 載入網址）
      assets: initialDskAssets?.fonts && initialDskAssets?.backdrops ? structuredClone(initialDskAssets) : { fonts: [], backdrops: [] }
    },
    pptDecks: {
      deckA: { filePath: '', hwnd: 0, mediaSourceId: '', slideIndex: 1, slideCount: 0, clickIndex: 0, clickCount: 0 },
      deckB: { filePath: '', hwnd: 0, mediaSourceId: '', slideIndex: 1, slideCount: 0, clickIndex: 0, clickCount: 0 }
    },
    webDecks: {
      webA: { url: '', hwnd: 0, mediaSourceId: '', zoomFactor: 1.25, engineType: 'web', isPlaying: false, currentTime: 0, duration: 0, playbackRate: 1 },
      webB: { url: '', hwnd: 0, mediaSourceId: '', zoomFactor: 1.25, engineType: 'web', isPlaying: false, currentTime: 0, duration: 0, playbackRate: 1 }
    },
    telemetry: { totalMemoryMB: 0, electronMemoryMB: 0, pptMemoryMB: 0, processCount: 1, blackboxBytes: 0, blackboxChunks: 0 }
  };
}
