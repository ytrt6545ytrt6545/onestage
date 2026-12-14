/**
 * OneStage (壹舞台) — PDF.js GPU 向量畫布渲染引擎 (Stage & Console 共用)
 * - 複用 0-DOM doc-deck-logic.mjs 計算 1920x1080 基準幾何、分段重疊與防露黑邊夾持
 * - LRU = 4 記憶體保護 + >150% 向量無損重繪 + 物理禁用檔案內超連結
 */

import * as pdfjsLib from '/vendor/pdfjs/pdf.mjs';
import {
  DOC_CANVAS_WIDTH,
  DOC_CANVAS_HEIGHT,
  DOC_PDF_CACHE_LIMIT,
  clampDocZoomPan,
  computeDocVectorBackingCap
} from '/core/doc-deck-logic.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.mjs';

const pdfLruCache = new Map(); // url -> { loadingTask, doc, metaReportedKey }
const renderStates = new WeakMap(); // canvas -> { task, key, syncedKey, scratch }

async function getPdfDocument(pdfUrl) {
  if (pdfLruCache.has(pdfUrl)) {
    const entry = pdfLruCache.get(pdfUrl);
    pdfLruCache.delete(pdfUrl);
    pdfLruCache.set(pdfUrl, entry);
    return entry.doc;
  }

  const loadingTask = pdfjsLib.getDocument({
    url: pdfUrl,
    disableRange: false,
    disableStream: false
  });
  const doc = await loadingTask.promise;

  if (pdfLruCache.size >= DOC_PDF_CACHE_LIMIT) {
    const oldestKey = pdfLruCache.keys().next().value;
    const oldest = pdfLruCache.get(oldestKey);
    pdfLruCache.delete(oldestKey);
    try {
      await oldest?.doc?.destroy?.();
    } catch {}
  }

  pdfLruCache.set(pdfUrl, { loadingTask, doc });
  return doc;
}

export function clearDocCanvas(canvas) {
  if (!canvas) return;
  const st = renderStates.get(canvas);
  if (st?.task) {
    try { st.task.cancel(); } catch {}
    st.task = null;
  }
  if (st) {
    st.key = '';
    st.syncedKey = '';
  }
  canvas.dataset.rendered = '0';
}

export async function renderDocToCanvas({ canvas, container, slotState, pdfUrl, onMetaDiscovered }) {
  if (!canvas || !container || !pdfUrl) return { ok: false, reason: 'MISSING_ARGS' };

  let st = renderStates.get(canvas);
  if (!st) {
    st = { task: null, key: '', syncedKey: '', lastUrl: '', scratch: document.createElement('canvas') };
    renderStates.set(canvas, st);
  }
  if (st.lastUrl !== pdfUrl) {
    st.lastUrl = pdfUrl;
    canvas.dataset.rendered = '0';
    canvas.dataset.pdfUrl = '';
  }

  const doc = await getPdfDocument(pdfUrl);
  const pageCount = Math.max(1, doc.numPages || 1);
  const safePage = Math.max(1, Math.min(pageCount, Math.trunc(Number(slotState.slideIndex) || 1)));
  const page = await doc.getPage(safePage);
  const vp1 = page.getViewport({ scale: 1 });
  const pageW = vp1.width || 595;
  const pageH = vp1.height || 842;

  const syncSig = `${pdfUrl}|${safePage}|${pageCount}|${Math.round(pageW)}x${Math.round(pageH)}`;
  if (
    onMetaDiscovered &&
    st.syncedKey !== syncSig &&
    (slotState.slideCount !== pageCount ||
      Math.abs((slotState.pageWidth || 0) - pageW) > 1 ||
      Math.abs((slotState.pageHeight || 0) - pageH) > 1)
  ) {
    st.syncedKey = syncSig;
    onMetaDiscovered({ pageCount, pageWidth: pageW, pageHeight: pageH });
  }

  const geo = clampDocZoomPan({
    pageWidth: pageW,
    pageHeight: pageH,
    viewMode: slotState.viewMode,
    segmentIndex: slotState.clickIndex || 0,
    zoom: slotState.zoom || 1,
    panX: slotState.panX || 0,
    panY: slotState.panY || 0,
    canvasWidth: DOC_CANVAS_WIDTH,
    canvasHeight: DOC_CANVAS_HEIGHT
  });

  // 以百分比定位於 16:9 容器中，確保所有解析度與縮放完全同步對齊
  canvas.style.left = `${(geo.left / DOC_CANVAS_WIDTH) * 100}%`;
  canvas.style.top = `${(geo.top / DOC_CANVAS_HEIGHT) * 100}%`;
  canvas.style.width = `${(geo.width / DOC_CANVAS_WIDTH) * 100}%`;
  canvas.style.height = `${(geo.height / DOC_CANVAS_HEIGHT) * 100}%`;

  const cw = container.clientWidth || 1280;
  const ch = container.clientHeight || 720;
  const dpr = window.devicePixelRatio || 1;
  const backingCap = computeDocVectorBackingCap({
    containerWidth: cw,
    containerHeight: ch,
    devicePixelRatio: dpr
  });

  const displayPxW = Math.max(160, geo.width * (cw / DOC_CANVAS_WIDTH) * dpr);
  const displayPxH = Math.max(160, geo.height * (ch / DOC_CANVAS_HEIGHT) * dpr);
  // 量化為較平滑的向量階梯，避免細微拖曳頻繁重繪，超過 150% 自動補清
  const zoomTier = geo.zoom > 1.5 ? Math.ceil(geo.zoom * 2) / 2 : 1;
  const wantW = Math.min(backingCap, Math.max(Math.round(displayPxW), Math.round(640 * zoomTier)));
  const renderScale = Math.min(backingCap / Math.max(pageW, pageH), wantW / pageW);
  const vp = page.getViewport({ scale: Math.max(0.4, renderScale) });
  const targetW = Math.max(1, Math.round(vp.width));
  const targetH = Math.max(1, Math.round(vp.height));

  const renderKey = `${pdfUrl}|${safePage}|${targetW}x${targetH}`;
  if (st.key === renderKey && canvas.dataset.rendered === '1') {
    return { ok: true, cachedRender: true, pageCount, pageW, pageH, geo };
  }

  if (st.task) {
    try { st.task.cancel(); } catch {}
    st.task = null;
  }

  st.scratch.width = targetW;
  st.scratch.height = targetH;
  const scratchCtx = st.scratch.getContext('2d', { alpha: false });
  scratchCtx.fillStyle = '#ffffff';
  scratchCtx.fillRect(0, 0, targetW, targetH);

  const task = page.render({ canvasContext: scratchCtx, viewport: vp });
  st.task = task;

  try {
    await task.promise;
    if (st.task !== task) return { ok: false, cancelled: true };
    canvas.width = targetW;
    canvas.height = targetH;
    const outCtx = canvas.getContext('2d', { alpha: false });
    outCtx.drawImage(st.scratch, 0, 0);
    st.key = renderKey;
    st.task = null;
    canvas.dataset.rendered = '1';
    canvas.dataset.page = String(safePage);
    canvas.dataset.pdfUrl = pdfUrl;
    return { ok: true, pageCount, pageW, pageH, geo };
  } catch (err) {
    if (err?.name === 'RenderingCancelledException') {
      return { ok: false, cancelled: true };
    }
    throw err;
  }
}
