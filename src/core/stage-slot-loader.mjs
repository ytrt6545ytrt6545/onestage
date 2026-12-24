/**
 * OneStage (壹舞台) — 0-DOM 素材載入至 PVW / PGM 槽位（PPT 雙槽、PDF/Word 文件、網頁引擎）
 */

import {
  isDocType,
  resolveDefaultDocViewMode,
  normalizeDocViewMode,
  computeDocPageLayout
} from './doc-deck-logic.mjs';
import { loadWebDeckIntoSlot } from './interact-logic.mjs';
import { buildTextDeckForSlot } from './text-command-handlers.mjs';
import { clampInt, resetSlotDocZoom } from './stage-handler-utils.mjs';

export async function loadItemIntoSlot({ state, slotName, item, createEmptySlotState, allocatePptDeckKey, onEffect }) {
  if (item.type === 'dsk') {
    const meta = item.meta?.dsk || {};
    const ch = meta.channel || 'dsk1';
    const layer = ch === 'dsk2' ? state.dsk.badge : ch === 'clk' ? state.dsk.clock : ch === 'tmr' ? state.dsk.countdown : state.dsk.card;
    const nextVis = !layer.visible;
    if (meta.snapshot && nextVis) Object.assign(layer, structuredClone(meta.snapshot), { visible: true });
    else layer.visible = nextVis;
    return;
  }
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
  } else if (item.type === 'text') {
    const deck = buildTextDeckForSlot({ item, defaults: state.studyPrefs?.textDefaultStyle });
    slotObj.textDeck = deck;
    slotObj.slideIndex = deck.currentPage + 1;
    slotObj.slideCount = deck.totalPages;
  } else if (item.type === 'web') {
    await loadWebDeckIntoSlot({ state, slotName, slotObj, item, onEffect });
  }

  state[slotName] = slotObj;
  return slotObj;
}
