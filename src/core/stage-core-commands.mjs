/**
 * OneStage (壹舞台) — 0-DOM 核心舞台指令處理器
 * 涵蓋：DECK_LOAD_SLOT / DECK_CUT / DECK_BLACKOUT / VOICE_CONTROL / PPT_STEP / PPT_GOTO /
 *       MEDIA_CONTROL / WEB_ZOOM / BLACKBOX_CAPTURE / STAGE_WINDOW
 * 回傳 { handled, result?, error? }，由 stage-store.mjs 的 dispatch 統一收尾與通知。
 */

import { loadItemIntoSlot } from './stage-slot-loader.mjs';

export async function handleCoreStageCommand({ cmd, payload, state, onEffect, createEmptySlotState, allocatePptDeckKey }) {
  let result = null;
  switch (cmd) {
    case 'DECK_LOAD_SLOT': {
      const cue = state.rundown.find((c) => c.id === payload.cueId);
      if (!cue) {
        return { handled: true, error: { ok: false, code: 'CUE_NOT_FOUND', error: `Cue "${payload.cueId}" not found`, stateRev: state.stateRev } };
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

      for (const layer of [state.dsk.card, state.dsk.badge, state.dsk.clock, state.dsk.countdown]) {
        if (!layer) continue;
        if (layer.tie) {
          layer.visible = !layer.visible;
        } else if (layer.visible && layer.clearOnCut) {
          layer.visible = false;
        }
      }
      if (onEffect) {
        await onEffect({ type: 'DECK_CUT_EFFECT', pgm: structuredClone(state).pgm, pvw: structuredClone(state).pvw });
      }
      break;
    }

    case 'DECK_BLACKOUT': {
      state.blackout = payload.active;
      if (payload.active) {
        if (state.pgm?.type === 'video' && state.pgm.playing) state.pgm.playing = false;
        if (state.bgAudio?.playing) state.bgAudio.playing = false;
        if (state.pgm?.type === 'web' && state.pgm.webDeckKey && onEffect) {
          await onEffect({ type: 'WEB_MEDIA_CONTROL', slot: 'pgm', deckKey: state.pgm.webDeckKey, action: 'pause' });
        }
      }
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
          handled: true,
          error: { ok: false, code: 'SLOT_NOT_PPT', error: `Slot "${payload.slot}" does not hold a PowerPoint cue`, stateRev: state.stateRev }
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
      if (payload.action === 'ended_to_idle') {
        state[payload.slot] = createEmptySlotState();
        break;
      }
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
        result = await onEffect({ type: 'BLACKBOX_CAPTURE', reason: payload.reason || '' });
      }
      break;
    }

    case 'STAGE_WINDOW': {
      const nextVisible = typeof payload.visible === 'boolean' ? payload.visible : !state.stageWindow.visible;
      const applied = onEffect ? await onEffect({ type: 'STAGE_WINDOW_SET', visible: nextVisible }) : nextVisible;
      state.stageWindow = { ...state.stageWindow, visible: Boolean(applied) };
      break;
    }
    default:
      return { handled: false };
  }
  return { handled: true, result };
}
