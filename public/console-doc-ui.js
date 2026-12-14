/**
 * OneStage (壹舞台) — 主控台雙監視器 PDF / Word 向量渲染與 Zoom to Cursor 交互模組
 */

import { DOC_CANVAS_WIDTH, DOC_CANVAS_HEIGHT, buildDocModeSegmentModel, formatDocSegmentBadge } from '/core/doc-deck-logic.mjs';
import { renderDocToCanvas, clearDocCanvas } from './doc-renderer.js';

export function createConsoleDocUi({ getState, sendCmd, mediaUrlFor }) {
  const dragState = { active: false, slot: null, startX: 0, startY: 0, basePanX: 0, basePanY: 0, rafId: 0, lastPanX: 0, lastPanY: 0 };
  const wheelState = { timer: 0, pending: null };

  function syncToolbar(slotName, slotState) {
    const bar = document.getElementById(`${slotName}-doc-bar`);
    if (!bar) return;
    const isDoc = slotState.type === 'pdf' || slotState.type === 'word';
    bar.hidden = !isDoc;
    if (!isDoc) return;

    const model = buildDocModeSegmentModel(slotState);
    bar.querySelector('[data-mode="fit-page"]')?.classList.toggle('btn-dark', model.fitPageActive);
    bar.querySelector('[data-mode="fit-width"]')?.classList.toggle('btn-dark', model.fitWidthActive);
    bar.querySelector('[data-mode="fit-full"]')?.classList.toggle('btn-dark', model.fitFullActive);

    const segEl = document.getElementById(`${slotName}-doc-seg`);
    if (segEl) {
      segEl.textContent = formatDocSegmentBadge(slotState);
    }
    const zoomBtn = document.getElementById(`${slotName}-doc-zoom-reset`);
    if (zoomBtn) {
      const pct = Math.round((slotState.zoom || 1) * 100);
      zoomBtn.textContent = `🔍 ${pct}% ↺`;
      zoomBtn.classList.toggle('btn-active-green', pct > 100);
    }
  }

  async function renderSlotDoc(slotName, slotState) {
    const canvas = document.getElementById(`${slotName}-doc-canvas`);
    const wrap = document.getElementById(`${slotName}-doc-wrap`);
    syncToolbar(slotName, slotState);
    if (!canvas || !wrap) return;

    const isDoc = slotState.type === 'pdf' || slotState.type === 'word';
    wrap.hidden = !isDoc;
    if (!isDoc) {
      clearDocCanvas(canvas);
      return;
    }

    const pdfPath = slotState.docPdfPath || (slotState.type === 'pdf' ? slotState.source : '');
    if (!pdfPath) return;

    try {
      await renderDocToCanvas({
        canvas,
        container: wrap,
        slotState,
        pdfUrl: mediaUrlFor(pdfPath),
        onMetaDiscovered: (meta) => {
          sendCmd({ cmd: 'DOC_SYNC_META', slot: slotName, ...meta });
        }
      });
    } catch (err) {
      console.warn(`[Console Doc ${slotName}]`, err);
    }
  }

  function bindViewportInteractions(slotName) {
    const viewport = document.getElementById(`${slotName}-screen`);
    const bar = document.getElementById(`${slotName}-doc-bar`);
    if (!viewport) return;

    bar?.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.onclick = () => sendCmd({ cmd: 'DOC_VIEW_MODE', slot: slotName, viewMode: btn.dataset.mode });
    });

    const resetBtn = document.getElementById(`${slotName}-doc-zoom-reset`);
    if (resetBtn) {
      resetBtn.onclick = () => sendCmd({ cmd: 'DOC_ZOOM', slot: slotName, reset: true });
    }

    viewport.addEventListener(
      'wheel',
      (ev) => {
        const slot = getState()?.[slotName];
        if (!slot || (slot.type !== 'pdf' && slot.type !== 'word')) return;
        ev.preventDefault();
        const rect = viewport.getBoundingClientRect();
        const nx = rect.width > 0 ? Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width)) : 0.5;
        const ny = rect.height > 0 ? Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height)) : 0.5;
        const factor = ev.deltaY < 0 ? 1.2 : 0.83;
        const baseZoom = wheelState.pending?.slot === slotName ? wheelState.pending.zoom : slot.zoom || 1;
        const nextZoom = Math.max(1, Math.min(4, Number((baseZoom * factor).toFixed(3))));
        wheelState.pending = { slot: slotName, zoom: nextZoom, cursorNormX: nx, cursorNormY: ny };
        if (!wheelState.timer) {
          wheelState.timer = setTimeout(() => {
            const p = wheelState.pending;
            wheelState.timer = 0;
            wheelState.pending = null;
            if (p) sendCmd({ cmd: 'DOC_ZOOM', ...p });
          }, 45);
        }
      },
      { passive: false }
    );

    viewport.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      const slot = getState()?.[slotName];
      if (!slot || (slot.type !== 'pdf' && slot.type !== 'word') || (slot.zoom || 1) <= 1.01) return;
      dragState.active = true;
      dragState.slot = slotName;
      dragState.startX = ev.clientX;
      dragState.startY = ev.clientY;
      dragState.basePanX = slot.panX || 0;
      dragState.basePanY = slot.panY || 0;
      viewport.setPointerCapture?.(ev.pointerId);
    });

    viewport.addEventListener('pointermove', (ev) => {
      if (!dragState.active || dragState.slot !== slotName) return;
      const rect = viewport.getBoundingClientRect();
      const scaleX = rect.width > 0 ? DOC_CANVAS_WIDTH / rect.width : 1;
      const scaleY = rect.height > 0 ? DOC_CANVAS_HEIGHT / rect.height : 1;
      dragState.lastPanX = dragState.basePanX + (ev.clientX - dragState.startX) * scaleX;
      dragState.lastPanY = dragState.basePanY + (ev.clientY - dragState.startY) * scaleY;
      if (!dragState.rafId) {
        dragState.rafId = requestAnimationFrame(() => {
          dragState.rafId = 0;
          if (!dragState.active) return;
          sendCmd({ cmd: 'DOC_ZOOM', slot: slotName, panX: dragState.lastPanX, panY: dragState.lastPanY });
        });
      }
    });

    const endDrag = () => {
      dragState.active = false;
      dragState.slot = null;
    };
    viewport.addEventListener('pointerup', endDrag);
    viewport.addEventListener('pointercancel', endDrag);

    viewport.addEventListener('dblclick', () => {
      const slot = getState()?.[slotName];
      if (slot && (slot.type === 'pdf' || slot.type === 'word')) {
        sendCmd({ cmd: 'DOC_ZOOM', slot: slotName, reset: true });
      }
    });
  }

  bindViewportInteractions('pvw');
  bindViewportInteractions('pgm');

  return { renderSlotDoc };
}
