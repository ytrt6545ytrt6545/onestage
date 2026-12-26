/**
 * OneStage (壹舞台) — 0-DOM 單一純 JSON 狀態樹與統一指令匯流排 (StageStore)
 * 嚴格遵守「介面與邏輯物理解耦」鐵律：零 DOM、零 Electron 依賴，100% 可於純 Node 單元測試驗證。
 * 初始狀態見 stage-initial-state.mjs；核心舞台指令見 stage-core-commands.mjs。
 */

import { validateCommand } from './command-schema.mjs';
import { createEmptySlotState, createInitialState } from './stage-initial-state.mjs';
import { handleExtendedCommand } from './stage-store-handlers.mjs';
import { handleCoreStageCommand } from './stage-core-commands.mjs';
import { handleRundownCommand } from './rundown-logic.mjs';
import { handleInteractCommand } from './interact-logic.mjs';
import { normalizePopoutsState } from './layout-dock-logic.mjs';

export { createEmptySlotState, createInitialState };

export function createStageStore({
  onEffect,
  onLog,
  now = () => Date.now(),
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
  let state = createInitialState({ initialLibrary, initialShotbox, initialDskFavorites, initialDskAssets, initialRundown, initialLayout, initialStudyPrefs, initialWorkspace, initialStageMedia });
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
      if (!handledOut.handled) {
        handledOut = await handleCoreStageCommand({ cmd, payload, state, onEffect, createEmptySlotState, allocatePptDeckKey });
      }
      if (handledOut.handled) {
        if (handledOut.error) return handledOut.error;
        effectResult = handledOut.result;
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

  function updateZoomState(partial) {
    state.zoom = { ...state.zoom, ...partial };
    return bumpAndNotify('ZOOM_STATE_SYNC');
  }

  function updateUpdaterState(partial) {
    state.updater = { ...state.updater, ...partial };
    return bumpAndNotify('UPDATER_STATE_SYNC');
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
    updateZoomState,
    updateUpdaterState,
    updatePopouts,
    updateWebDeckMeta,
    updatePptDeckMeta,
    subscribe
  };
}
