/**
 * OneStage (壹舞台) — 0-DOM 文件閱讀與永久素材庫 / 6-Pad Shotbox 指令處理模組
 * 嚴格遵守「介面與邏輯物理解耦」鐵律：零 DOM、零 Electron 依賴。
 */

import {
  isDocType,
  resolveDefaultDocViewMode,
  normalizeDocViewMode,
  computeDocPageLayout,
  clampDocZoomPan,
  computeZoomToCursor
} from './doc-deck-logic.mjs';
import {
  shouldAutoPushToRundown,
  setShotboxTriggerMode,
  applyShotboxAssign,
  handleMediaRenameCommand,
  pruneDeletedLibraryFromShotbox,
  resolveShotboxPadAction
} from './shotbox-logic.mjs';
import { handleStudyCommand } from './study-command-handlers.mjs';
import { handleDskCommand } from './dsk-command-handlers.mjs';
import { loadWebDeckIntoSlot } from './interact-logic.mjs';
import { handlePopoutCommand } from './layout-dock-logic.mjs';

function fail(code, error, state) {
  return { handled: true, error: { ok: false, code, error, stateRev: state.stateRev } };
}

function clampInt(val, min, max) {
  return Math.max(min, Math.min(max, Math.trunc(val)));
}

function resetSlotDocZoom(slot) {
  slot.zoom = 1;
  slot.panX = 0;
  slot.panY = 0;
}

function toggleBgAudio(state, item) {
  const isSamePlaying = Boolean(
    state.bgAudio.playing &&
      (state.bgAudio.libraryId === item.id || (state.bgAudio.source && state.bgAudio.source === item.source))
  );
  if (isSamePlaying) {
    state.bgAudio = { playing: false, libraryId: null, title: '', source: '' };
  } else {
    state.bgAudio = {
      playing: true,
      libraryId: item.id,
      title: item.title,
      source: item.source
    };
  }
  return { bgAudio: structuredClone(state.bgAudio) };
}

export async function loadItemIntoSlot({ state, slotName, item, createEmptySlotState, allocatePptDeckKey, onEffect }) {
  const slotObj = {
    ...createEmptySlotState(),
    cueId: item.cueId || item.id,
    libraryId: item.libraryId || null,
    type: item.type,
    title: item.title,
    source: item.source,
    playing: item.type === 'video' && slotName === 'pgm',
    zoomFactor: typeof item.meta?.zoomFactor === 'number' ? item.meta.zoomFactor : 1.25,
    meta: structuredClone(item.meta || {})
  };

  if (item.type === 'ppt') {
    const deckKey = allocatePptDeckKey(slotName, item.source);
    slotObj.pptDeckKey = deckKey;
    if (onEffect) {
      const pptInfo = await onEffect({ type: 'PPT_OPEN', deckKey, filePath: item.source, startSlide: item.meta?.slide });
      if (pptInfo) {
        state.pptDecks[deckKey] = { ...state.pptDecks[deckKey], ...pptInfo, filePath: item.source };
        slotObj.slideIndex = state.pptDecks[deckKey].slideIndex || 1;
        slotObj.slideCount = state.pptDecks[deckKey].slideCount || 0;
        slotObj.clickIndex = state.pptDecks[deckKey].clickIndex || 0;
        slotObj.clickCount = state.pptDecks[deckKey].clickCount || 0;
      }
    }
  } else if (isDocType(item.type)) {
    let pdfPath = item.type === 'pdf' ? item.source : '';
    if (onEffect) {
      const docInfo = await onEffect({ type: 'DOC_PREPARE', docType: item.type, filePath: item.source });
      if (docInfo?.pdfPath) pdfPath = docInfo.pdfPath;
      if (typeof docInfo?.pageCount === 'number') slotObj.slideCount = docInfo.pageCount;
      if (typeof docInfo?.pageWidth === 'number') slotObj.pageWidth = docInfo.pageWidth;
      if (typeof docInfo?.pageHeight === 'number') slotObj.pageHeight = docInfo.pageHeight;
    }
    slotObj.docPdfPath = pdfPath;
    slotObj.slideIndex = clampInt(Number(item.meta?.page) || 1, 1, Math.max(1, slotObj.slideCount || 9999));
    slotObj.viewMode = item.meta?.viewMode
      ? normalizeDocViewMode(item.meta.viewMode, slotObj.pageWidth, slotObj.pageHeight)
      : resolveDefaultDocViewMode(slotObj.pageWidth, slotObj.pageHeight);
    const layout = computeDocPageLayout({
      pageWidth: slotObj.pageWidth,
      pageHeight: slotObj.pageHeight,
      viewMode: slotObj.viewMode
    });
    slotObj.clickCount = layout.clickCount;
    slotObj.clickIndex = 0;
    resetSlotDocZoom(slotObj);
  } else if (item.type === 'web') {
    await loadWebDeckIntoSlot({ state, slotName, slotObj, item, onEffect });
  }

  state[slotName] = slotObj;
  return slotObj;
}

export async function handleExtendedCommand({
  cmd,
  payload,
  state,
  onEffect,
  createEmptySlotState,
  allocatePptDeckKey,
  now = () => Date.now()
}) {
  switch (cmd) {
    case 'DOC_STEP': {
      const target = state[payload.slot];
      if (!isDocType(target.type)) {
        return fail('SLOT_NOT_DOC', `Slot "${payload.slot}" does not hold a PDF or Word file`, state);
      }
      const layout = computeDocPageLayout({
        pageWidth: target.pageWidth,
        pageHeight: target.pageHeight,
        viewMode: target.viewMode
      });
      target.clickCount = layout.clickCount;
      const totalPages = Math.max(1, target.slideCount || 1);

      if (payload.dir === 'next') {
        if (target.clickIndex < layout.clickCount) {
          target.clickIndex += 1;
        } else if (target.slideIndex < totalPages) {
          target.slideIndex += 1;
          target.clickIndex = 0;
          resetSlotDocZoom(target);
        }
      } else {
        if (target.clickIndex > 0) {
          target.clickIndex -= 1;
        } else if (target.slideIndex > 1) {
          target.slideIndex -= 1;
          target.clickIndex = layout.clickCount;
          resetSlotDocZoom(target);
        }
      }
      return { handled: true, result: { slideIndex: target.slideIndex, clickIndex: target.clickIndex } };
    }

    case 'DOC_GOTO': {
      const target = state[payload.slot];
      if (!isDocType(target.type)) {
        return fail('SLOT_NOT_DOC', `Slot "${payload.slot}" does not hold a PDF or Word file`, state);
      }
      const totalPages = Math.max(1, target.slideCount || 9999);
      target.slideIndex = clampInt(payload.page, 1, totalPages);
      const layout = computeDocPageLayout({
        pageWidth: target.pageWidth,
        pageHeight: target.pageHeight,
        viewMode: target.viewMode
      });
      target.clickCount = layout.clickCount;
      target.clickIndex = typeof payload.segment === 'number' ? clampInt(payload.segment, 0, layout.clickCount) : 0;
      resetSlotDocZoom(target);
      return { handled: true, result: { slideIndex: target.slideIndex, clickIndex: target.clickIndex } };
    }

    case 'DOC_VIEW_MODE': {
      const target = state[payload.slot];
      if (!isDocType(target.type)) {
        return fail('SLOT_NOT_DOC', `Slot "${payload.slot}" does not hold a PDF or Word file`, state);
      }
      target.viewMode = normalizeDocViewMode(payload.viewMode, target.pageWidth, target.pageHeight);
      const clamped = clampDocZoomPan({
        pageWidth: target.pageWidth,
        pageHeight: target.pageHeight,
        viewMode: target.viewMode,
        segmentIndex: 0,
        zoom: target.zoom,
        panX: target.panX,
        panY: target.panY
      });
      target.clickCount = clamped.clickCount;
      target.clickIndex = clamped.segmentIndex;
      target.zoom = clamped.zoom;
      target.panX = clamped.panX;
      target.panY = clamped.panY;
      return { handled: true, result: { viewMode: target.viewMode, clickCount: target.clickCount } };
    }

    case 'DOC_ZOOM': {
      const target = state[payload.slot];
      if (!isDocType(target.type)) {
        return fail('SLOT_NOT_DOC', `Slot "${payload.slot}" does not hold a PDF or Word file`, state);
      }
      if (payload.reset) {
        resetSlotDocZoom(target);
        return { handled: true, result: { zoom: 1, panX: 0, panY: 0 } };
      }
      const hasCursor = typeof payload.cursorNormX === 'number' || typeof payload.cursorNormY === 'number';
      const nextGeo = hasCursor
        ? computeZoomToCursor({
            stateSlot: target,
            targetZoom: typeof payload.zoom === 'number' ? payload.zoom : target.zoom,
            cursorNormX: payload.cursorNormX ?? 0.5,
            cursorNormY: payload.cursorNormY ?? 0.5
          })
        : clampDocZoomPan({
            pageWidth: target.pageWidth,
            pageHeight: target.pageHeight,
            viewMode: target.viewMode,
            segmentIndex: target.clickIndex,
            zoom: typeof payload.zoom === 'number' ? payload.zoom : target.zoom,
            panX: typeof payload.panX === 'number' ? payload.panX : target.panX,
            panY: typeof payload.panY === 'number' ? payload.panY : target.panY
          });
      target.zoom = nextGeo.zoom;
      target.panX = nextGeo.panX;
      target.panY = nextGeo.panY;
      return { handled: true, result: { zoom: target.zoom, panX: target.panX, panY: target.panY } };
    }

    case 'DOC_SYNC_META': {
      const target = state[payload.slot];
      if (!isDocType(target.type)) {
        return fail('SLOT_NOT_DOC', `Slot "${payload.slot}" does not hold a PDF or Word file`, state);
      }
      const isInitial = target.slideCount === 0;
      target.slideCount = Math.max(1, Math.trunc(payload.pageCount));
      target.pageWidth = Math.max(1, payload.pageWidth);
      target.pageHeight = Math.max(1, payload.pageHeight);
      if (isInitial && !target.meta?.viewMode) {
        target.viewMode = resolveDefaultDocViewMode(target.pageWidth, target.pageHeight);
      }
      const clamped = clampDocZoomPan({
        pageWidth: target.pageWidth,
        pageHeight: target.pageHeight,
        viewMode: target.viewMode,
        segmentIndex: target.clickIndex,
        zoom: target.zoom,
        panX: target.panX,
        panY: target.panY
      });
      target.clickCount = clamped.clickCount;
      target.clickIndex = clamped.segmentIndex;
      return { handled: true, result: { viewMode: target.viewMode, clickCount: target.clickCount } };
    }

    case 'LIBRARY_ADD': {
      let added = null;
      if (onEffect) {
        const res = await onEffect({ type: 'LIBRARY_PERSIST_ADD', item: payload });
        if (res?.items) {
          state.library = res.items;
          added = res.item;
        }
      }
      if (!added) {
        const id = payload.id || `lib-${payload.type}-${Date.now().toString(36)}`;
        added = {
          id,
          type: payload.type,
          title: payload.title,
          source: payload.source,
          fileName: '',
          meta: payload.meta ? structuredClone(payload.meta) : {},
          addedAt: Date.now()
        };
        const idx = state.library.findIndex((it) => it.id === id);
        if (idx >= 0) state.library[idx] = added;
        else state.library.push(added);
      }
      return { handled: true, result: { item: structuredClone(added) } };
    }

    case 'LIBRARY_REMOVE': {
      const exists = state.library.some((it) => it.id === payload.libraryId);
      if (!exists) return fail('LIBRARY_NOT_FOUND', `Library item "${payload.libraryId}" not found`, state);
      if (onEffect) {
        const res = await onEffect({ type: 'LIBRARY_PERSIST_REMOVE', libraryId: payload.libraryId });
        if (res?.items) state.library = res.items;
        if (res?.shotbox) state.shotbox = res.shotbox;
      } else {
        state.library = state.library.filter((it) => it.id !== payload.libraryId);
        state.shotbox = pruneDeletedLibraryFromShotbox(state.shotbox, state.library.map((it) => it.id));
      }
      if (state.bgAudio.playing && state.bgAudio.libraryId === payload.libraryId) {
        state.bgAudio = { playing: false, libraryId: null, title: '', source: '' };
      }
      return { handled: true, result: { removedId: payload.libraryId } };
    }

    case 'LIBRARY_LOAD': {
      const item = state.library.find((it) => it.id === payload.libraryId);
      if (!item) return fail('LIBRARY_NOT_FOUND', `Library item "${payload.libraryId}" not found`, state);
      if (item.type === 'audio') {
        return { handled: true, result: toggleBgAudio(state, item) };
      }
      let cueId = `lib_${item.id}`;
      if (shouldAutoPushToRundown(item)) {
        const existingCue = state.rundown.find((c) => c.id === cueId || c.libraryId === item.id);
        if (!existingCue) {
          state.rundown.push({
            id: cueId,
            libraryId: item.id,
            type: item.type,
            title: item.title,
            source: item.source,
            meta: structuredClone(item.meta || {})
          });
        } else {
          cueId = existingCue.id;
        }
      }
      await loadItemIntoSlot({
        state,
        slotName: payload.slot,
        item: { ...item, cueId, libraryId: item.id },
        createEmptySlotState,
        allocatePptDeckKey,
        onEffect
      });
      return { handled: true, result: { slot: payload.slot, cueId } };
    }

    case 'SHOTBOX_ASSIGN': {
      const res = applyShotboxAssign({ shotbox: state.shotbox, payload, rundown: state.rundown, library: state.library });
      if (!res.ok) return fail(res.code, res.error, state);
      state.shotbox = res.shotbox;
      if (onEffect) await onEffect({ type: 'SHOTBOX_PERSIST', shotbox: structuredClone(state.shotbox) });
      return { handled: true, result: { shotbox: structuredClone(state.shotbox) } };
    }

    case 'SHOTBOX_MODE': {
      state.shotbox = setShotboxTriggerMode(state.shotbox, payload.triggerMode);
      if (onEffect) await onEffect({ type: 'SHOTBOX_PERSIST', shotbox: structuredClone(state.shotbox) });
      return { handled: true, result: { triggerMode: state.shotbox.triggerMode } };
    }

    case 'SHOTBOX_TRIGGER': {
      const decision = resolveShotboxPadAction({ padId: payload.padId, shotboxConfig: state.shotbox, libraryItems: state.library, bgAudio: state.bgAudio });
      if (decision.action === 'NOOP') return fail(decision.reason || 'PAD_EMPTY', `Shotbox pad ${payload.padId} is empty`, state);
      if (decision.action === 'PURE_AUDIO_TOGGLE') return { handled: true, result: toggleBgAudio(state, decision.item) };
      const targetSlot = decision.action === 'TRIGGER_PGM' ? 'pgm' : 'pvw';
      const libId = decision.fromLibrary ? decision.item.id : (decision.item.libraryId || null);
      await loadItemIntoSlot({ state, slotName: targetSlot, item: { ...decision.item, cueId: `pad_${payload.padId}_${decision.item.id}`, libraryId: libId }, createEmptySlotState, allocatePptDeckKey, onEffect });
      return { handled: true, result: { padId: payload.padId, slot: targetSlot, libraryId: libId } };
    }

    case 'BG_AUDIO_STOP': {
      state.bgAudio = { playing: false, libraryId: null, title: '', source: '' };
      return { handled: true, result: { playing: false } };
    }

    case 'LIBRARY_RENAME':
    case 'SHOTBOX_RENAME':
      return handleMediaRenameCommand({ cmd, payload, state, onEffect });

    case 'PANEL_POPOUT':
      return handlePopoutCommand({ cmd, payload, state, onEffect });

    case 'AMRTF_ADD':
    case 'AMRTF_SET_PREFS':
    case 'AMRTF_SAVE_DEFAULT':
    case 'AMRTF_INTERVAL':
    case 'WEB_PARSE_ADD':
    case 'WEB_TEXT_SIZE':
    case 'WEB_SET_AUTOPLAY':
      return handleStudyCommand({ cmd, payload, state, onEffect, createEmptySlotState, allocatePptDeckKey, loadItemIntoSlot });

    case 'DSK_SET_CLOCK':
    case 'DSK_SET_COUNTDOWN':
    case 'DSK_SET_CARD':
    case 'DSK_APPLY_TEMPLATE':
    case 'DSK_SAVE_FAVORITE':
      return handleDskCommand({ cmd, payload, state, onEffect, now });

    default:
      return { handled: false };
  }
}
