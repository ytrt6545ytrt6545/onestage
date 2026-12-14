/**
 * OneStage (壹舞台) — 0-DOM 單一純 JSON 狀態樹與統一指令匯流排 (StageStore)
 * 嚴格遵守「介面與邏輯物理解耦」鐵律：零 DOM、零 Electron 依賴，100% 可於純 Node 單元測試驗證。
 */

import { validateCommand } from './command-schema.mjs';

function createEmptySlotState() {
  return {
    cueId: null,
    type: 'idle', // 'idle' | 'ppt' | 'video' | 'image' | 'web' | 'text'
    title: '空槽待命',
    source: '',
    pptDeckKey: null, // 'deckA' | 'deckB' — 綁定底層雙槽原生 PowerPoint 實例，CUT 時零視窗搬移！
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

export function createInitialState() {
  return {
    stateRev: 1,
    updatedAt: Date.now(),
    blackout: false,
    transitionMs: 180,
    rundown: [],
    pvw: createEmptySlotState(),
    pgm: createEmptySlotState(),
    dsk: {
      clock: {
        visible: false,
        position: 'top-right'
      },
      countdown: {
        visible: false,
        startedAtMs: 0,
        endAtMs: 0,
        durationSec: 300,
        label: '倒數計時',
        expiredText: '時間到'
      },
      card: {
        visible: false,
        title: '',
        subtitle: '',
        theme: 'bauhaus-dark',
        clearOnCut: false
      }
    },
    pptDecks: {
      deckA: { filePath: '', hwnd: 0, mediaSourceId: '', slideIndex: 1, slideCount: 0, clickIndex: 0, clickCount: 0 },
      deckB: { filePath: '', hwnd: 0, mediaSourceId: '', slideIndex: 1, slideCount: 0, clickIndex: 0, clickCount: 0 }
    },
    telemetry: {
      totalMemoryMB: 0,
      electronMemoryMB: 0,
      pptMemoryMB: 0,
      processCount: 1,
      blackboxBytes: 0,
      blackboxChunks: 0
    }
  };
}

export function createStageStore({ onEffect, onLog, now = () => Date.now() } = {}) {
  let state = createInitialState();
  let cueCounter = 1;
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
      } catch {
        // 隔離單一訂閱者錯誤，絕不拖垮核心狀態機
      }
    }
    return snap;
  }

  /**
   * 為新載入的 PPT 分配底層雙槽 ('deckA' 或 'deckB')，避免覆蓋另一槽正在使用中的 PPT
   */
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

      switch (cmd) {
        case 'RUNDOWN_ADD': {
          const id = payload.id || `cue-${cueCounter++}`;
          const existingIdx = state.rundown.findIndex((c) => c.id === id);
          const item = {
            id,
            type: payload.type,
            title: payload.title,
            source: payload.source,
            meta: payload.meta ? structuredClone(payload.meta) : {}
          };
          if (existingIdx >= 0) {
            state.rundown[existingIdx] = item;
          } else {
            state.rundown.push(item);
          }
          effectResult = { cue: structuredClone(item) };
          break;
        }

        case 'RUNDOWN_REMOVE': {
          const beforeLen = state.rundown.length;
          state.rundown = state.rundown.filter((c) => c.id !== payload.cueId);
          if (state.rundown.length === beforeLen) {
            return { ok: false, code: 'CUE_NOT_FOUND', error: `Cue "${payload.cueId}" not found`, stateRev: state.stateRev };
          }
          break;
        }

        case 'DECK_LOAD_SLOT': {
          const cue = state.rundown.find((c) => c.id === payload.cueId);
          if (!cue) {
            return { ok: false, code: 'CUE_NOT_FOUND', error: `Cue "${payload.cueId}" not found`, stateRev: state.stateRev };
          }
          const slotObj = {
            ...createEmptySlotState(),
            cueId: cue.id,
            type: cue.type,
            title: cue.title,
            source: cue.source,
            playing: cue.type === 'video' && payload.slot === 'pgm',
            zoomFactor: typeof cue.meta?.zoomFactor === 'number' ? cue.meta.zoomFactor : 1.25,
            meta: structuredClone(cue.meta || {})
          };

          if (cue.type === 'ppt') {
            const deckKey = allocatePptDeckKey(payload.slot, cue.source);
            slotObj.pptDeckKey = deckKey;
            if (onEffect) {
              const pptInfo = await onEffect({ type: 'PPT_OPEN', deckKey, filePath: cue.source, startSlide: cue.meta?.slide });
              if (pptInfo) {
                state.pptDecks[deckKey] = { ...state.pptDecks[deckKey], ...pptInfo, filePath: cue.source };
                slotObj.slideIndex = state.pptDecks[deckKey].slideIndex || 1;
                slotObj.slideCount = state.pptDecks[deckKey].slideCount || 0;
                slotObj.clickIndex = state.pptDecks[deckKey].clickIndex || 0;
                slotObj.clickCount = state.pptDecks[deckKey].clickCount || 0;
              }
            }
          } else if (cue.type === 'web' && onEffect) {
            await onEffect({ type: 'WEB_LOAD', slot: payload.slot, url: cue.source, zoomFactor: slotObj.zoomFactor });
          }

          state[payload.slot] = slotObj;
          break;
        }

        case 'DECK_CUT': {
          if (typeof payload.transitionMs === 'number') {
            state.transitionMs = Math.max(0, Math.min(2000, payload.transitionMs));
          }
          const prevPvw = state.pvw;
          const prevPgm = state.pgm;
          // 新上台的影片預設自動起播，退下預覽的影片自動靜音暫停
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
          // 同步綁定該 deckKey 的槽位頁碼與動畫計數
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
            await onEffect({ type: 'WEB_MEDIA_CONTROL', slot: payload.slot, action: payload.action, time: payload.time });
          }
          break;
        }

        case 'WEB_ZOOM': {
          const clamped = Math.max(0.5, Math.min(3.0, payload.zoomFactor));
          state[payload.slot].zoomFactor = clamped;
          if (state[payload.slot].type === 'web' && onEffect) {
            await onEffect({ type: 'WEB_ZOOM', slot: payload.slot, zoomFactor: clamped });
          }
          break;
        }

        case 'DSK_SET_CLOCK': {
          state.dsk.clock.visible = payload.visible;
          if (payload.position) state.dsk.clock.position = payload.position;
          break;
        }

        case 'DSK_SET_COUNTDOWN': {
          state.dsk.countdown.visible = payload.visible;
          if (payload.visible) {
            const sec = typeof payload.seconds === 'number' ? Math.max(1, payload.seconds) : state.dsk.countdown.durationSec;
            const cur = now();
            state.dsk.countdown.durationSec = sec;
            state.dsk.countdown.startedAtMs = cur;
            state.dsk.countdown.endAtMs = cur + sec * 1000;
          }
          if (typeof payload.label === 'string') state.dsk.countdown.label = payload.label;
          if (typeof payload.expiredText === 'string') state.dsk.countdown.expiredText = payload.expiredText;
          break;
        }

        case 'DSK_SET_CARD': {
          state.dsk.card.visible = payload.visible;
          if (typeof payload.title === 'string') state.dsk.card.title = payload.title;
          if (typeof payload.subtitle === 'string') state.dsk.card.subtitle = payload.subtitle;
          if (typeof payload.theme === 'string') state.dsk.card.theme = payload.theme;
          if (typeof payload.clearOnCut === 'boolean') state.dsk.card.clearOnCut = payload.clearOnCut;
          break;
        }

        case 'BLACKBOX_CAPTURE': {
          if (onEffect) {
            effectResult = await onEffect({ type: 'BLACKBOX_CAPTURE', reason: payload.reason || '' });
          }
          break;
        }
      }

      const nextSnap = bumpAndNotify(cmd);
      onLog?.({ level: 'info', event: cmd, payload, durationMs: now() - t0, stateRev: nextSnap.stateRev });
      return { ok: true, cmd, stateRev: nextSnap.stateRev, result: effectResult, state: nextSnap };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onLog?.({ level: 'error', event: `${cmd}_FAILED`, payload, error: msg });
      return { ok: false, code: 'EFFECT_ERROR', error: msg, stateRev: state.stateRev };
    }
  }

  function updateTelemetry(partial) {
    state.telemetry = { ...state.telemetry, ...partial };
    return bumpAndNotify('TELEMETRY_UPDATE');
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
    updatePptDeckMeta,
    subscribe
  };
}
