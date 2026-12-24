/**
 * OneStage (壹舞台) — 動態 PVW/PGM 傳輸控制列與 PGM 專用鍵盤／簡報筆翻頁模組
 * - 依載入類型只顯示真正有效的按鈕（空槽／圖片隱藏整列，零無效按鈕）。
 * - 方向鍵 (← ↑ / → ↓) 與簡報筆 (PageUp / PageDown) 僅控制 PGM 槽位，不自動退回 PVW。
 */

export function updateTransportBars(state) {
  for (const slot of ['pvw', 'pgm']) {
    const s = state?.[slot];
    const type = s?.type || 'idle';
    const btnPrev = document.getElementById(`btn-${slot}-prev`);
    const btnNext = document.getElementById(`btn-${slot}-next`);
    const btnPlay = document.getElementById(`btn-${slot}-play`);
    const btnZoomOut = document.getElementById(`btn-${slot}-zoom-out`);
    const btnZoomIn = document.getElementById(`btn-${slot}-zoom-in`);
    const bar = btnPrev?.closest('.transport-bar') || document.getElementById(`${slot}-transport-bar`);

    const isPpt = type === 'ppt';
    const isDoc = type === 'pdf' || type === 'word';
    const pageCount = Number(s?.textDeck?.totalPages || s?.slideCount || 1);
    const isMultiText = type === 'text' && pageCount > 1;
    const showStep = isPpt || isDoc || isMultiText;
    const showPlay = type === 'video';
    const showZoom = type === 'web';

    if (btnPrev) {
      btnPrev.hidden = !showStep;
      btnPrev.textContent = isPpt ? '◀ 上一動' : '◀ 上一頁';
    }
    if (btnNext) {
      btnNext.hidden = !showStep;
      btnNext.textContent = isPpt ? '下一動 ▶' : '下一頁 ▶';
    }
    if (btnPlay) btnPlay.hidden = !showPlay;
    if (btnZoomOut) btnZoomOut.hidden = !showZoom;
    if (btnZoomIn) btnZoomIn.hidden = !showZoom;
    if (bar) bar.hidden = !(showStep || showPlay || showZoom);
  }
}

export function resolvePgmStepCommand(pgm, dir) {
  if (!pgm || !dir) return null;
  if (pgm.type === 'ppt') return { cmd: 'PPT_STEP', slot: 'pgm', dir };
  if (pgm.type === 'pdf' || pgm.type === 'word') return { cmd: 'DOC_STEP', slot: 'pgm', dir };
  if (pgm.type === 'text') return { cmd: 'TEXT_PAGE', slot: 'pgm', dir };
  return null;
}

export function resolveStepDirFromKeyEvent(ev) {
  if (!ev || ev.ctrlKey || ev.altKey || ev.metaKey) return null;
  if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown' || ev.key === 'PageDown') return 'next';
  if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' || ev.key === 'PageUp') return 'prev';
  return null;
}

export function bindPgmStepKeys({ getState, sendCmd }) {
  window.addEventListener('keydown', (ev) => {
    const el = document.activeElement;
    const tag = el?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
    const dir = resolveStepDirFromKeyEvent(ev);
    if (!dir) return;
    const cmd = resolvePgmStepCommand(getState?.()?.pgm, dir);
    if (!cmd) return;
    ev.preventDefault();
    sendCmd(cmd);
  });
}
