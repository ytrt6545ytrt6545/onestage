/**
 * OneStage (壹舞台) — 0-DOM 單一純 JSON 狀態樹與統一指令匯流排 (StageStore)
 * 嚴格遵守「介面與邏輯物理解耦」鐵律：零 DOM、零 Electron 依賴，100% 可於純 Node 單元測試驗證。
 */

import { validateCommand } from './command-schema.mjs';
import { createDefaultShotboxConfig, normalizeShotboxConfig } from './shotbox-logic.mjs';
import { normalizeFavorites } from './overlay-design.mjs';
import { loadItemIntoSlot, handleExtendedCommand } from './stage-store-handlers.mjs';
import { handleRundownCommand, normalizeRundownList } from './rundown-logic.mjs';
import { createDefaultLaserState, handleInteractCommand } from './interact-logic.mjs';
import { createDefaultPopoutsState, normalizePopoutsState, normalizeUiLayout } from './layout-dock-logic.mjs';
import { normalizeStudyPrefs } from './study-prefs-logic.mjs';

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
      }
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

export function createStageStore({
  onEffect,
  onLog,
  now = () => Date.now(),
  initialLibrary = [],
  initialShotbox = null,
  initialDskFavorites = null,
  initialRundown = [],
  initialLayout = null,
  initialStudyPrefs = null
} = {}) {
  let state = createInitialState({ initialLibrary, initialShotbox, initialDskFavorites, initialRundown, initialLayout, initialStudyPrefs });
  let cueCounter = state.rundown.reduce((max, c) => {
    const m = /^cue-(\d+)$/.exec(String(c.id || ''));
    return m ? Math.max(max, Number(m[1]) + 1) : max;
  }, 1);
  const listeners = new Set();

  function cloneState() {
    return structuredClone(state);
  }

  function bumpAndNotify(reason) {
    state.stateRev += 1;
    state.updatedAt = now();
    const snap = cloneState();
    for (const fn of listeners) {
      try {
        fn(snap, reason);
      } catch {}
    }
    return snap;
  }

  function allocatePptDeckKey(targetSlot, filePath) {
    const otherSlot = targetSlot === 'pgm' ? state.pvw : state.pgm;
    for (const key of ['deckA', 'deckB']) {
      if (state.pptDecks[key].filePath === filePath && otherSlot.pptDeckKey !== key) {
        return key;
      }
    }
    return otherSlot.pptDeckKey === 'deckA' ? 'deckB' : 'deckA';
  }

  async function dispatch(rawCommand) {
    const check = validateCommand(rawCommand);
    if (!check.ok) {
      onLog?.({ level: 'warn', event: 'COMMAND_REJECTED', rawCommand, error: check.error, code: check.code });
      return { ok: false, code: check.code, error: check.error, stateRev: state.stateRev };
    }

    const { cmd, payload } = check;
    const t0 = now();

    try {
      let effectResult = null;
      let handledOut = await handleRundownCommand({ cmd, payload, state, onEffect, nextCueId: () => `cue-${cueCounter++}` });
      if (!handledOut.handled) handledOut = await handleInteractCommand({ cmd, payload, state, onEffect });
      if (!handledOut.handled) {
        handledOut = await handleExtendedCommand({ cmd, payload, state, onEffect, createEmptySlotState, allocatePptDeckKey, now });
      }
      if (handledOut.handled) {
        if (handledOut.error) return handledOut.error;
        effectResult = handledOut.result;
      } else {
        switch (cmd) {
            case 'DECK_LOAD_SLOT': {
            const cue = state.rundown.find((c) => c.id === payload.cueId);
            if (!cue) {
              return { ok: false, code: 'CUE_NOT_FOUND', error: `Cue "${payload.cueId}" not found`, stateRev: state.stateRev };
            }
            await loadItemIntoSlot({
              state,
              slotName: payload.slot,
              item: cue,
              createEmptySlotState,
              allocatePptDeckKey,
              onEffect
            });
            break;
          }

          case 'DECK_CUT': {
            if (typeof payload.transitionMs === 'number') {
              state.transitionMs = Math.max(0, Math.min(2000, payload.transitionMs));
            }
            const prevPvw = state.pvw;
            const prevPgm = state.pgm;
            if (prevPvw.type === 'video') prevPvw.playing = true;
            if (prevPgm.type === 'video') prevPgm.playing = false;

            state.pgm = prevPvw;
            state.pvw = prevPgm;

            if (state.dsk.card.visible && state.dsk.card.clearOnCut) {
              state.dsk.card.visible = false;
            }
            if (onEffect) {
              await onEffect({ type: 'DECK_CUT_EFFECT', pgm: cloneState().pgm, pvw: cloneState().pvw });
            }
            break;
          }

          case 'DECK_BLACKOUT': {
            state.blackout = payload.active;
            break;
          }

          case 'VOICE_CONTROL': {
            if (typeof payload.listening === 'boolean') state.voice.listening = payload.listening;
            if (typeof payload.requireWakeWord === 'boolean') state.voice.requireWakeWord = payload.requireWakeWord;
            if (typeof payload.sensitivity === 'number') {
              state.voice.sensitivity = Math.max(10, Math.min(95, Math.round(payload.sensitivity)));
            }
            if (Array.isArray(payload.wakeWords?.list)) {
              state.voice.wakeWords = payload.wakeWords.list.map((w) => String(w).trim()).filter(Boolean);
            }
            if (onEffect) {
              await onEffect({ type: 'VOICE_SYNC_SETTINGS', voice: { ...state.voice } });
            }
            break;
          }

          case 'PPT_STEP':
          case 'PPT_GOTO': {
            const target = state[payload.slot];
            if (target.type !== 'ppt' || !target.pptDeckKey) {
              return {
                ok: false,
                code: 'SLOT_NOT_PPT',
                error: `Slot "${payload.slot}" does not hold a PowerPoint cue`,
                stateRev: state.stateRev
              };
            }
            if (onEffect) {
              const pptInfo = await onEffect({
                type: cmd,
                deckKey: target.pptDeckKey,
                dir: payload.dir,
                slide: payload.slide
              });
              if (pptInfo) {
                state.pptDecks[target.pptDeckKey] = { ...state.pptDecks[target.pptDeckKey], ...pptInfo };
              }
            }
            const d = state.pptDecks[target.pptDeckKey];
            for (const sName of ['pvw', 'pgm']) {
              if (state[sName].pptDeckKey === target.pptDeckKey) {
                state[sName].slideIndex = d.slideIndex;
                state[sName].slideCount = d.slideCount;
                state[sName].clickIndex = d.clickIndex;
                state[sName].clickCount = d.clickCount;
              }
            }
            break;
          }

          case 'MEDIA_CONTROL': {
            const target = state[payload.slot];
            if (payload.action === 'play') target.playing = true;
            else if (payload.action === 'pause') target.playing = false;
            else if (payload.action === 'toggle') target.playing = !target.playing;
            else if (payload.action === 'seek' && typeof payload.time === 'number') {
              target.seekSeq += 1;
              target.seekTime = payload.time;
            }
            if (target.type === 'web' && onEffect) {
              await onEffect({
                type: 'WEB_MEDIA_CONTROL',
                slot: payload.slot,
                deckKey: target.webDeckKey,
                action: payload.action,
                time: payload.time,
                rate: payload.rate
              });
            }
            break;
          }

          case 'WEB_ZOOM': {
            const clamped = Math.max(0.5, Math.min(3.0, payload.zoomFactor));
            const target = state[payload.slot];
            target.zoomFactor = clamped;
            if (target.cueId) {
              const cue = state.rundown.find((c) => c.id === target.cueId);
              if (cue) {
                cue.meta = { ...(cue.meta || {}), zoomFactor: clamped };
              }
            }
            if (target.type === 'web' && onEffect) {
              await onEffect({ type: 'WEB_ZOOM', slot: payload.slot, deckKey: target.webDeckKey, zoomFactor: clamped });
            }
            break;
          }

          case 'BLACKBOX_CAPTURE': {
            if (onEffect) {
              effectResult = await onEffect({ type: 'BLACKBOX_CAPTURE', reason: payload.reason || '' });
            }
            break;
          }

          case 'STAGE_WINDOW': {
            const nextVisible = typeof payload.visible === 'boolean' ? payload.visible : !state.stageWindow.visible;
            const applied = onEffect ? await onEffect({ type: 'STAGE_WINDOW_SET', visible: nextVisible }) : nextVisible;
            state.stageWindow = { ...state.stageWindow, visible: Boolean(applied) };
            break;
          }
        }
      }

      const nextSnap = bumpAndNotify(cmd);
      onLog?.({ level: 'info', event: cmd, payload, durationMs: now() - t0, stateRev: nextSnap.stateRev });
      return { ok: true, cmd, stateRev: nextSnap.stateRev, result: effectResult, state: nextSnap };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const code = msg.startsWith('PASSWORD_PROTECTED:') ? 'PASSWORD_PROTECTED' : 'EFFECT_ERROR';
      onLog?.({ level: 'error', event: `${cmd}_FAILED`, payload, code, error: msg });
      return { ok: false, code, error: msg, stateRev: state.stateRev };
    }
  }

  function updateTelemetry(partial) {
    state.telemetry = { ...state.telemetry, ...partial };
    return bumpAndNotify('TELEMETRY_UPDATE');
  }

  function updateVoiceState(partial) {
    state.voice = { ...state.voice, ...partial };
    return bumpAndNotify('VOICE_STATE_SYNC');
  }

  function updateStageWindow(partial) {
    state.stageWindow = { ...state.stageWindow, ...partial };
    return bumpAndNotify('STAGE_WINDOW_SYNC');
  }

  function updatePopouts(nextPopouts) {
    state.popouts = normalizePopoutsState(nextPopouts);
    return bumpAndNotify('PANEL_POPOUT_SYNC');
  }

  function updateWebDeckMeta(deckKey, partial) {
    if (!state.webDecks[deckKey] || !partial) return cloneState();
    state.webDecks[deckKey] = { ...state.webDecks[deckKey], ...partial };
    return bumpAndNotify('WEB_DECK_META');
  }

  function updatePptDeckMeta(deckKey, partial) {
    if (!state.pptDecks[deckKey]) return cloneState();
    state.pptDecks[deckKey] = { ...state.pptDecks[deckKey], ...partial };
    for (const sName of ['pvw', 'pgm']) {
      if (state[sName].pptDeckKey === deckKey) {
        if (typeof partial.slideIndex === 'number') state[sName].slideIndex = partial.slideIndex;
        if (typeof partial.slideCount === 'number') state[sName].slideCount = partial.slideCount;
        if (typeof partial.clickIndex === 'number') state[sName].clickIndex = partial.clickIndex;
        if (typeof partial.clickCount === 'number') state[sName].clickCount = partial.clickCount;
      }
    }
    return bumpAndNotify('PPT_DECK_META');
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    getState: cloneState,
    dispatch,
    updateTelemetry,
    updateVoiceState,
    updateStageWindow,
    updatePopouts,
    updateWebDeckMeta,
    updatePptDeckMeta,
    subscribe
  };
}
