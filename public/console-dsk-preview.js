/**
 * OneStage (壹舞台) — DSK 2.0 16:9 PGM 實景草稿預覽與互動模組
 * - PGM 實景墊底：優先零拷貝共享主控台 #pgm-video / #pgm-doc-canvas；彈出視窗或無法共享時節流拉取舞台快照。
 * - 草稿圖層自由拖曳、角落縮放、滾輪縮放與磁吸輔助線，全程只修改草稿，絕不觸碰線上大螢幕。
 * - 可拖曳垂直分隔線（記憶比例於 localStorage，雙擊還原）。
 */

import { mountDskElements, updateDskElements } from './shared-dsk.js';
import { renderTextDeck } from './text-deck-renderer.js';
import { snapPctValue } from './console-dsk-canvas.js';
import {
  DEFAULT_DSK_SPLIT_RATIO,
  buildPreviewDskState,
  channelStateKey,
  clampSplitRatio
} from '/core/dsk-draft-logic.mjs';

const SPLIT_STORAGE_KEY = 'onestage.dskSplitRatio';
const SNAPSHOT_INTERVAL_MS = 1500;

function readSavedRatio() {
  try {
    const raw = localStorage.getItem(SPLIT_STORAGE_KEY);
    if (!raw) return DEFAULT_DSK_SPLIT_RATIO;
    return clampSplitRatio(Number(raw));
  } catch {
    return DEFAULT_DSK_SPLIT_RATIO;
  }
}

function saveRatio(ratio) {
  try { localStorage.setItem(SPLIT_STORAGE_KEY, String(ratio)); } catch {}
}

export function createDskPreviewController({ getState, mediaUrlFor, onTransformChange }) {
  const studioRoot = document.getElementById('dsk-studio-root');
  const splitter = document.getElementById('dsk-studio-splitter');
  const stageWrap = document.getElementById('dsk-preview-stage');
  const draftLayer = document.getElementById('dsk-draft-layer');
  const bgSel = document.getElementById('sel-dsk-preview-bg');
  const bgGrid = document.getElementById('dsk-pgm-bg-grid');
  const bgVideo = document.getElementById('dsk-pgm-bg-video');
  const bgImg = document.getElementById('dsk-pgm-bg-img');
  const bgCanvas = document.getElementById('dsk-pgm-bg-canvas');
  const bgText = document.getElementById('dsk-pgm-bg-text');
  const bgBlackout = document.getElementById('dsk-pgm-bg-blackout');

  if (!stageWrap || !draftLayer) {
    return { renderDraft() {}, syncBackdrop() {}, setDirtyVisual() {}, getRatio: () => DEFAULT_DSK_SPLIT_RATIO };
  }

  const draftRefs = mountDskElements(draftLayer);
  const guideV = document.createElement('div');
  guideV.className = 'dsk-snap-guide is-v';
  guideV.hidden = true;
  const guideH = document.createElement('div');
  guideH.className = 'dsk-snap-guide is-h';
  guideH.hidden = true;
  draftLayer.append(guideV, guideH);

  draftLayer.querySelectorAll('[data-dsk-ch]').forEach((item) => {
    if (item.querySelector('.dsk-resize-handle')) return;
    const h = document.createElement('div');
    h.className = 'dsk-resize-handle';
    h.title = '拖曳調整大小（或滑鼠滾輪微調）';
    item.appendChild(h);
  });

  let currentCh = 'tmr';
  let currentDraft = null;
  let drag = null;
  let splitDrag = null;
  let ratio = readSavedRatio();
  let lastSnapshotAt = 0;
  let snapshotInFlight = false;
  let lastTextSig = '';
  let snapshotObjectUrl = '';

  function applySplitRatio(val) {
    ratio = clampSplitRatio(val);
    if (studioRoot) studioRoot.style.setProperty('--dsk-left-col', `${(ratio * 100).toFixed(1)}%`);
  }
  applySplitRatio(ratio);

  function showGuides(sx, sy) {
    guideV.hidden = sx === null;
    if (sx !== null) guideV.style.left = `${sx}%`;
    guideH.hidden = sy === null;
    if (sy !== null) guideH.style.top = `${sy}%`;
  }

  function isPaneVisible() {
    const pane = document.getElementById('tab-dsk');
    return Boolean(pane && !pane.hidden && stageWrap.getBoundingClientRect().width > 0);
  }

  function hideAllBackdropMedia() {
    if (bgVideo) bgVideo.hidden = true;
    if (bgImg) bgImg.hidden = true;
    if (bgCanvas) bgCanvas.hidden = true;
    if (bgText) bgText.hidden = true;
    if (bgBlackout) bgBlackout.hidden = true;
  }

  function maybeFetchStageSnapshot() {
    const now = Date.now();
    if (snapshotInFlight || now - lastSnapshotAt < SNAPSHOT_INTERVAL_MS || !isPaneVisible()) return;
    snapshotInFlight = true;
    lastSnapshotAt = now;
    fetch('/api/ai/screenshot?target=stage')
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!blob || !bgImg) return;
        if (snapshotObjectUrl) URL.revokeObjectURL(snapshotObjectUrl);
        snapshotObjectUrl = URL.createObjectURL(blob);
        if (bgSel?.value === 'grid' || getState()?.blackout) return;
        bgImg.src = snapshotObjectUrl;
        bgImg.hidden = false;
      })
      .catch(() => {})
      .finally(() => { snapshotInFlight = false; });
  }

  function syncBackdrop(state) {
    if (!state || !isPaneVisible()) return;
    const mode = bgSel?.value || 'pgm';
    if (bgGrid) bgGrid.hidden = false;
    hideAllBackdropMedia();

    if (mode === 'grid') return;
    if (state.blackout) {
      if (bgBlackout) { bgBlackout.textContent = '舞台黑屏中'; bgBlackout.hidden = false; }
      return;
    }

    const pgm = state.pgm || { type: 'idle' };
    const mainVid = document.getElementById('pgm-video');
    const mainDocCanvas = document.getElementById('pgm-doc-canvas');
    const hasKeyVisual = pgm.type === 'idle' && Boolean(state.stageMedia?.keyVisualSource);

    if (pgm.type === 'image' || hasKeyVisual) {
      const src = hasKeyVisual ? state.stageMedia.keyVisualSource : pgm.source;
      const url = mediaUrlFor ? mediaUrlFor(src) : src;
      if (bgImg && url) {
        if (bgImg.dataset.boundUrl !== url) { bgImg.dataset.boundUrl = url; bgImg.src = url; }
        bgImg.hidden = false;
      }
      return;
    }

    if (pgm.type === 'text' && pgm.textDeck && bgText) {
      const sig = JSON.stringify([pgm.textDeck.pageIndex, pgm.textDeck.theme, pgm.textDeck.fontSize, pgm.title]);
      if (sig !== lastTextSig) {
        lastTextSig = sig;
        renderTextDeck(bgText, pgm.textDeck, { mediaUrlFor });
      }
      bgText.hidden = false;
      return;
    }

    if ((pgm.type === 'pdf' || pgm.type === 'word') && mainDocCanvas && mainDocCanvas.width > 0 && bgCanvas) {
      if (bgCanvas.width !== mainDocCanvas.width || bgCanvas.height !== mainDocCanvas.height) {
        bgCanvas.width = mainDocCanvas.width;
        bgCanvas.height = mainDocCanvas.height;
      }
      const ctx = bgCanvas.getContext('2d');
      ctx?.drawImage(mainDocCanvas, 0, 0);
      bgCanvas.hidden = false;
      return;
    }

    if ((pgm.type === 'ppt' || pgm.type === 'web' || pgm.type === 'video') && bgVideo) {
      if (mainVid && mainVid.srcObject) {
        if (bgVideo.srcObject !== mainVid.srcObject) {
          bgVideo.removeAttribute('src');
          bgVideo.srcObject = mainVid.srcObject;
          bgVideo.play().catch(() => {});
        }
        bgVideo.hidden = false;
        return;
      }
      if (pgm.type === 'video' && pgm.source) {
        const url = mediaUrlFor ? mediaUrlFor(pgm.source) : pgm.source;
        if (bgVideo.srcObject) bgVideo.srcObject = null;
        if (bgVideo.dataset.boundUrl !== url) {
          bgVideo.dataset.boundUrl = url;
          bgVideo.src = url;
        }
        bgVideo.hidden = false;
        return;
      }
      maybeFetchStageSnapshot();
      return;
    }

    if (bgBlackout) {
      bgBlackout.textContent = 'PGM 待命（可切換純黑格線對位）';
      bgBlackout.hidden = false;
    }
  }

  function renderDraft(liveDsk, activeCh, draft, nowMs = Date.now()) {
    currentCh = activeCh;
    currentDraft = draft;
    if (!draft) return;
    const previewState = buildPreviewDskState(liveDsk, activeCh, draft, nowMs);
    updateDskElements(draftRefs, previewState, nowMs);
    draftLayer.querySelectorAll('[data-dsk-ch]').forEach((el) => {
      const ch = el.dataset.dskCh;
      const isTarget = ch === activeCh;
      el.classList.toggle('is-ref-layer', !isTarget);
      el.classList.toggle('is-draft-target', isTarget);
    });
  }

  function setDirtyVisual(dirty) {
    stageWrap.classList.toggle('is-dirty', Boolean(dirty));
  }

  draftLayer.addEventListener('pointerdown', (ev) => {
    const target = ev.target.closest('[data-dsk-ch]');
    if (!target || target.dataset.dskCh !== currentCh || !currentDraft) return;
    if (currentDraft.layout === 'hero') return;
    ev.preventDefault();
    ev.stopPropagation();
    const rect = draftLayer.getBoundingClientRect();
    const isResize = Boolean(ev.target.closest('.dsk-resize-handle'));
    const itemRect = target.getBoundingClientRect();
    drag = {
      mode: isResize ? 'resize' : 'move',
      rect,
      el: target,
      startX: ev.clientX,
      startY: ev.clientY,
      startScale: currentDraft.scale ?? 1,
      baseDiag: Math.max(40, Math.hypot(itemRect.width, itemRect.height)),
      lastX: currentDraft.posX ?? 50,
      lastY: currentDraft.posY ?? 50,
      scale: currentDraft.scale ?? 1
    };
    target.setPointerCapture?.(ev.pointerId);
  });

  draftLayer.addEventListener('wheel', (ev) => {
    const target = ev.target.closest('[data-dsk-ch]');
    if (!target || target.dataset.dskCh !== currentCh || !currentDraft) return;
    if (currentDraft.layout === 'hero') return;
    ev.preventDefault();
    ev.stopPropagation();
    const cur = typeof currentDraft.scale === 'number' ? currentDraft.scale : 1;
    const next = Math.round(Math.max(0.5, Math.min(2.5, cur + (ev.deltaY < 0 ? 0.05 : -0.05))) * 100) / 100;
    onTransformChange?.({ posX: currentDraft.posX ?? 50, posY: currentDraft.posY ?? 50, scale: next });
  }, { passive: false });

  splitter?.addEventListener('pointerdown', (ev) => {
    if (!studioRoot) return;
    ev.preventDefault();
    splitDrag = { rect: studioRoot.getBoundingClientRect() };
    splitter.classList.add('is-dragging');
    splitter.setPointerCapture?.(ev.pointerId);
  });

  splitter?.addEventListener('dblclick', () => {
    applySplitRatio(DEFAULT_DSK_SPLIT_RATIO);
    saveRatio(ratio);
  });

  window.addEventListener('pointermove', (ev) => {
    if (splitDrag) {
      const nextRatio = (ev.clientX - splitDrag.rect.left) / Math.max(1, splitDrag.rect.width);
      applySplitRatio(nextRatio);
      return;
    }
    if (!drag) return;
    if (drag.mode === 'resize') {
      const delta = ((ev.clientX - drag.startX) + (ev.clientY - drag.startY)) / Math.max(60, drag.baseDiag);
      const next = Math.round(Math.max(0.5, Math.min(2.5, drag.startScale * (1 + delta * 1.4))) * 100) / 100;
      drag.scale = next;
      drag.el.style.setProperty('--dsk-s', String(next));
      drag.el.style.transform = `translate(-50%, -50%) scale(${next})`;
      onTransformChange?.({ posX: drag.lastX, posY: drag.lastY, scale: next });
      return;
    }
    const rawX = ((ev.clientX - drag.rect.left) / Math.max(1, drag.rect.width)) * 100;
    const rawY = ((ev.clientY - drag.rect.top) / Math.max(1, drag.rect.height)) * 100;
    const sx = snapPctValue(rawX, ev.altKey);
    const sy = snapPctValue(rawY, ev.altKey);
    drag.lastX = sx.value;
    drag.lastY = sy.value;
    drag.el.style.left = `${sx.value}%`;
    drag.el.style.top = `${sy.value}%`;
    drag.el.style.right = 'auto';
    drag.el.style.bottom = 'auto';
    drag.el.style.transform = `translate(-50%, -50%) scale(${drag.scale})`;
    showGuides(sx.snapped, sy.snapped);
    onTransformChange?.({ posX: sx.value, posY: sy.value, scale: drag.scale });
  });

  window.addEventListener('pointerup', () => {
    if (splitDrag) {
      splitDrag = null;
      splitter?.classList.remove('is-dragging');
      saveRatio(ratio);
    }
    if (drag) {
      const d = drag;
      drag = null;
      showGuides(null, null);
      onTransformChange?.({ posX: d.lastX, posY: d.lastY, scale: d.scale, final: true });
    }
  });

  bgSel?.addEventListener('change', () => {
    const st = getState();
    if (st) syncBackdrop(st);
  });

  window.addEventListener('beforeunload', () => {
    if (snapshotObjectUrl) URL.revokeObjectURL(snapshotObjectUrl);
  });

  return {
    renderDraft,
    syncBackdrop,
    setDirtyVisual,
    getRatio: () => ratio,
    channelStateKey
  };
}
