/**
 * OneStage (壹舞台) — 螢幕頂邊極小懸浮藥丸前端投影（Ticket 04）
 * 純狀態投影，所有操作走 CommandBus；支援單擊秒切、長按偷瞄 Zoom、一鍵停分享。
 */

function initZoomPill() {
  const bar = document.getElementById('pill-bar');
  const dotEl = document.getElementById('pill-dot');
  const btnGoOneStage = document.getElementById('pill-go-onestage');
  const btnGoZoom = document.getElementById('pill-go-zoom');
  const btnPeek = document.getElementById('pill-peek');
  const btnShare = document.getElementById('pill-share');
  const btnStop = document.getElementById('pill-stop');
  const btnEvict = document.getElementById('pill-evict');
  const btnCloseMode = document.getElementById('pill-close-mode');
  if (!bar || !btnGoOneStage || !btnGoZoom || !window.onestage) return;

  let peeking = false;

  function render(z) {
    if (!z) return;
    const tone = z.pillTone || 'idle';
    bar.dataset.tone = tone;
    if (dotEl) {
      if (tone === 'sharing') {
        dotEl.textContent = '🔴';
        dotEl.title = 'Zoom 分享螢幕中';
      } else if (tone === 'meeting') {
        dotEl.textContent = '⚪';
        dotEl.title = 'Zoom 人臉畫面中';
      } else {
        dotEl.textContent = '🎥';
        dotEl.title = 'Zoom 待命中';
      }
    }
    const isZoomActive = z.activeApp === 'zoom';
    btnGoZoom.classList.toggle('is-active', isZoomActive);
    btnGoOneStage.classList.toggle('is-active', !isZoomActive);
    if (btnStop) {
      btnStop.classList.toggle('is-sharing', Boolean(z.sharing));
    }
  }

  btnGoOneStage.addEventListener('click', () => {
    window.onestage.dispatch({ cmd: 'ZOOM_SWITCH_FOCUS', target: 'onestage' });
  });

  btnGoZoom.addEventListener('click', () => {
    window.onestage.dispatch({ cmd: 'ZOOM_SWITCH_FOCUS', target: 'zoom' });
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

  btnShare?.addEventListener('click', () => {
    window.onestage.dispatch({ cmd: 'ZOOM_SHARE_TRIGGER' });
  });

  btnStop?.addEventListener('click', () => {
    window.onestage.dispatch({ cmd: 'ZOOM_SHARE_STOP' });
  });

  btnEvict?.addEventListener('click', () => {
    window.onestage.dispatch({ cmd: 'ZOOM_EVICT_VIRTUAL' });
  });

  btnCloseMode?.addEventListener('click', () => {
    window.onestage.dispatch({ cmd: 'ZOOM_MODE_SET', enabled: false });
  });

  window.onestage.getBootContext().then((ctx) => render(ctx?.state?.zoom)).catch(() => {});
  window.onestage.onStateChange((snap) => render(snap?.zoom));
}

initZoomPill();
