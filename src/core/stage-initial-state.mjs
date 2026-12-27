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
import { createEmptyZoomState } from './zoom-quarantine-logic.mjs';
import { createEmptyStageAudioState } from './stage-audio-logic.mjs';
import { normalizeWorkspaceState } from './workspace-profile-logic.mjs';
import { normalizeStageMedia } from './stage-media-logic.mjs';
import { createInitialDskDraftState } from './dsk-draft-handlers.mjs';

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
  initialStudyPrefs = null,
  initialWorkspace = null,
  initialStageMedia = null
} = {}) {
  const dsk = {
    clock: {
      visible: false,
      tie: false,
      position: 'top-right',
      clockFormat: 'HH:mm',
      showDate: false,
      layout: 'bare',
      theme: 'dark-glass',
      textColor: '',
      shadowStyle: 'custom',
      shadowColor: '#000000',
      shadowBlur: 32,
      shadowOffset: 18,
      fontId: 'round',
      backdrop: '',
      heading: '現在時間',
      posX: 88,
      posY: 8,
      scale: 1
    },
    countdown: {
      visible: false,
      tie: false,
      startedAtMs: 0,
      endAtMs: 0,
      pausedRemainMs: 0,
      paused: false,
      timerMode: 'duration',
      durationSec: 300,
      targetTime: '',
      label: '倒數計時',
      expiredText: '時間到',
      autoHideOnExpire: false,
      layout: 'bare',
      theme: 'dark-glass',
      textColor: '',
      shadowStyle: 'custom',
      shadowColor: '#000000',
      shadowBlur: 30,
      shadowOffset: 13,
      fontId: 'sans',
      backdrop: '',
      heading: '倒數計時',
      posX: 50,
      posY: 10,
      scale: 1
    },
    card: {
      visible: false,
      tie: false,
      fadeMs: 0,
      sourceType: 'text',
      sourcePath: '',
      keyMode: 'alpha',
      title: '',
      subtitle: '',
      theme: 'dark-glass',
      fontId: 'sans',
      align: 'center',
      posX: 50,
      posY: 86,
      scale: 1,
      clearOnCut: false
    },
    badge: {
      visible: false,
      tie: false,
      fadeMs: 0,
      sourceType: 'text',
      sourcePath: '',
      keyMode: 'alpha',
      title: '',
      subtitle: '',
      theme: 'dark-glass',
      fontId: 'sans',
      align: 'left',
      posX: 12,
      posY: 8,
      scale: 1,
      clearOnCut: false
    },
    // T-05：自訂背景圖／字型清單（由主進程 dsk-assets 卡匣提供，含 /dsk-assets/ 載入網址）
    assets: initialDskAssets?.fonts && initialDskAssets?.backdrops ? structuredClone(initialDskAssets) : { fonts: [], backdrops: [] }
  };

  return {
    stateRev: 1,
    updatedAt: Date.now(),
    blackout: false,
    transitionMs: 180,
    layout: normalizeUiLayout(initialLayout),
    popouts: createDefaultPopoutsState(),
    workspace: normalizeWorkspaceState(initialWorkspace),
    rundown: normalizeRundownList(initialRundown),
    library: Array.isArray(initialLibrary) ? structuredClone(initialLibrary) : [],
    cloudLibrary: [],
    stageMedia: normalizeStageMedia(initialStageMedia),
    shotbox: initialShotbox ? normalizeShotboxConfig(initialShotbox) : createDefaultShotboxConfig(),
    dskFavorites: normalizeFavorites(initialDskFavorites),
    studyPrefs: normalizeStudyPrefs(initialStudyPrefs),
    bgAudio: { playing: false, libraryId: null, title: '', source: '' },
    voice: { listening: false, requireWakeWord: true, sensitivity: 55, wakeWords: ['壹舞台', '一舞台', '導播'], macroCount: 0 },
    stageWindow: { visible: false, hasExternalDisplay: false },
    // T-06：顯示拓撲（由主進程 display 卡匣探測後寫入；AI 以 DISPLAY_TOPOLOGY 重新探測）
    displayTopology: emptyDisplayTopology(),
    zoom: createEmptyZoomState(),
    stageAudio: createEmptyStageAudioState(),
    updater: emptyUpdaterState(),
    laser: createDefaultLaserState(),
    pvw: createEmptySlotState(),
    pgm: createEmptySlotState(),
    dsk,
    dskDraft: createInitialDskDraftState(dsk),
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
