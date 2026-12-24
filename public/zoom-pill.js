/**
 * OneStage (壹舞台) — 螢幕頂邊極小懸浮藥丸前端投影（Ticket 04）
 * 純狀態投影，所有操作走 CommandBus；支援單擊秒切、長按偷瞄 Zoom、一鍵停分享。
 */

function initZoomPill() {
  const bar = document.getElementById('pill-bar');
  const btnToggle = document.getElementById('pill-toggle');
  const btnPeek = document.getElementById('pill-peek');
  const btnStop = document.getElementById('pill-stop');
  if (!bar || !btnToggle || !window.onestage) return;

  let peeking = false;

  function render(z) {
    if (!z) return;
    const tone = z.pillTone || 'idle';
    bar.dataset.tone = tone;
    const label = tone === 'sharing'
      ? '🔴 分享中 · ⇄'
      : tone === 'meeting'
        ? '⚪ 人臉中 · ⇄'
        : '🎥 待命 · ⇄';
    btnToggle.textContent = label;
    if (btnStop) btnStop.hidden = !z.sharing;
  }

  btnToggle.addEventListener('click', () => {
    window.onestage.dispatch({ cmd: 'ZOOM_SWITCH_FOCUS', target: 'toggle' });
  });

  if (btnPeek) {
    const startPeek = () => {
      peeking = true;
      window.onestage.dispatch({ cmd: 'ZOOM_SWITCH_FOCUS', target: 'zoom' });
    };
    const endPeek = () => {
      if (!peeking) return;
      peeking = false;
      window.onestage.dispatch({ cmd: 'ZOOM_SWITCH_FOCUS', target: 'onestage' });
    };
    btnPeek.addEventListener('mousedown', startPeek);
    btnPeek.addEventListener('mouseup', endPeek);
    btnPeek.addEventListener('mouseleave', endPeek);
  }

  btnStop?.addEventListener('click', () => {
    window.onestage.dispatch({ cmd: 'ZOOM_SHARE_STOP' });
  });

  window.onestage.getBootContext().then((ctx) => render(ctx?.state?.zoom)).catch(() => {});
  window.onestage.onStateChange((snap) => render(snap?.zoom));
}

initZoomPill();
