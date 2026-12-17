/**
 * OneStage (壹舞台) — 0-DOM PDF / Word 文件閱讀指令處理（DOC_STEP / GOTO / VIEW_MODE / ZOOM / SYNC_META）
 */

import {
  isDocType,
  resolveDefaultDocViewMode,
  normalizeDocViewMode,
  computeDocPageLayout,
  clampDocZoomPan,
  computeZoomToCursor
} from './doc-deck-logic.mjs';
import { fail, clampInt, resetSlotDocZoom } from './stage-handler-utils.mjs';

export function handleDocCommand({ cmd, payload, state }) {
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

    default:
      return { handled: false };
  }
}
