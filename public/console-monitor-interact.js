/**
 * OneStage (壹舞台) — 主控台 PVW / PGM 畫面直接互動與虛擬雷射筆模組
 * 1. 直控開關 (👆 直控: 開/關)：PVW 預覽預設開啟方便即點即控，PGM 播出預設關閉防誤觸。
 * 2. 影片進度條 (Seek Bar)：支援 PVW 預拉起始秒數與 PGM 即時拖拉跳轉，與舞台秒級同步。
 * 3. 虛擬雷射筆 (🔴 雷射筆)：開啟後在 PGM 畫面移動滑鼠，大舞台對應位置同步顯示發光紅點。
 */

import { formatMediaTime, computeContainedCoords } from '/core/interact-logic.mjs';
import { setIconText } from './console-icons.js';

export function createConsoleMonitorInteract({ getState, sendCmd, setStatusBanner }) {
  const interactEnabled = { pvw: true, pgm: false };
  const lastSeekSeq = { pvw: 0, pgm: 0 };
  const seekingFlag = { pvw: false, pgm: false };
  let laserEnabled = false;
  let lastLaserSentAt = 0;

  const pgmLaserDot = document.getElementById('pgm-laser-preview');
  const btnLaser = document.getElementById('btn-pgm-laser');

  function getRelativeCoords(screenEl, ev) {
    const rect = screenEl.getBoundingClientRect();
    const vid = screenEl.querySelector('video.mon-media:not([hidden])');
    const aspect = vid && vid.videoWidth > 0 && vid.videoHeight > 0
      ? vid.videoWidth / vid.videoHeight
      : 0;
    return computeContainedCoords(ev.clientX, ev.clientY, rect, aspect);
  }

  function renderInteractBtn(slot) {
    const btn = document.getElementById(`btn-${slot}-interact`);
    const screen = document.getElementById(`${slot}-screen`);
    const on = Boolean(interactEnabled[slot]);
    if (btn) {
      setIconText(btn, 'mouse-pointer', on ? '直控: 開' : '直控: 關');
      btn.classList.toggle('btn-active-green', on);
    }
    screen?.classList.toggle('is-direct-interact', on);
  }

  function renderLaserBtn(laserState) {
    laserEnabled = Boolean(laserState?.enabled);
    if (btnLaser) {
      btnLaser.classList.toggle('btn-active-red', laserEnabled);
      setIconText(btnLaser, 'crosshair', laserEnabled ? '雷射: 開' : '雷射筆');
    }
    if (!laserEnabled && pgmLaserDot) {
      pgmLaserDot.hidden = true;
    }
  }

  btnLaser?.addEventListener('click', () => {
    const next = !laserEnabled;
    sendCmd({ cmd: 'LASER_SET', enabled: next, active: false });
    if (!next) {
      window.onestage?.sendLaserMove?.({ enabled: false, active: false, x: 0.5, y: 0.5 });
    }
  });

  function setupSlot(slot) {
    const btnInteract = document.getElementById(`btn-${slot}-interact`);
    const screen = document.getElementById(`${slot}-screen`);
    const vidEl = document.getElementById(`${slot}-video`);
    const seekBar = document.getElementById(`${slot}-video-seekbar`);
    const seekRange = document.getElementById(`${slot}-seek-range`);
    const seekTime = document.getElementById(`${slot}-seek-time`);

    btnInteract?.addEventListener('click', () => {
      interactEnabled[slot] = !interactEnabled[slot];
      renderInteractBtn(slot);
      setStatusBanner?.(
        interactEnabled[slot]
          ? `👆 已開啟 ${slot.toUpperCase()} 畫面直控（可直接點擊 PPT 按鈕或影片）`
          : `🔒 已鎖定 ${slot.toUpperCase()} 畫面直控（防誤觸）`
      );
    });
    renderInteractBtn(slot);

    screen?.addEventListener('click', async (ev) => {
      if (!interactEnabled[slot]) return;
      if (ev.target.closest('.mon-seekbar')) return;
      const slotState = getState?.()?.[slot];
      if (!slotState) return;

      if (slotState.type === 'ppt') {
        const { x, y } = getRelativeCoords(screen, ev);
        const res = await sendCmd({ cmd: 'PPT_CLICK', slot, x, y });
        if (res?.ok && res.result?.kind === 'run_macro' && res.result?.macroName) {
          setStatusBanner?.(`⚡ 已觸發 PPT 巨集：${res.result.macroName}`);
        }
      } else if (slotState.type === 'pdf' || slotState.type === 'word') {
        await sendCmd({ cmd: 'DOC_STEP', slot, dir: 'next' });
      } else if (slotState.type === 'text') {
        await sendCmd({ cmd: 'TEXT_PAGE', slot, dir: 'next' });
      } else if (slotState.type === 'web') {
        const { x, y } = getRelativeCoords(screen, ev);
        await sendCmd({ cmd: 'WEB_INTERACT', slot, action: 'click', x, y });
      } else if (slotState.type === 'video') {
        await sendCmd({ cmd: 'MEDIA_CONTROL', slot, action: 'toggle' });
      }
    });

    screen?.addEventListener('contextmenu', async (ev) => {
      if (!interactEnabled[slot]) return;
      if (ev.target.closest('.mon-seekbar')) return;
      const slotState = getState?.()?.[slot];
      if (!slotState) return;
      if (slotState.type === 'ppt') {
        ev.preventDefault();
        await sendCmd({ cmd: 'PPT_STEP', slot, dir: 'prev' });
      } else if (slotState.type === 'pdf' || slotState.type === 'word') {
        ev.preventDefault();
        await sendCmd({ cmd: 'DOC_STEP', slot, dir: 'prev' });
      } else if (slotState.type === 'text') {
        ev.preventDefault();
        await sendCmd({ cmd: 'TEXT_PAGE', slot, dir: 'prev' });
      }
    });

    let lastWheelAt = 0;
    screen?.addEventListener('wheel', (ev) => {
      if (!interactEnabled[slot]) return;
      const slotState = getState?.()?.[slot];
      if (!slotState || slotState.type !== 'web') return;
      ev.preventDefault();
      const now = performance.now();
      if (now - lastWheelAt < 40) return;
      lastWheelAt = now;
      const { x, y } = getRelativeCoords(screen, ev);
      sendCmd({ cmd: 'WEB_INTERACT', slot, action: 'wheel', x, y, deltaY: Math.round(ev.deltaY) });
    }, { passive: false });

    if (slot === 'pgm' && screen) {
      screen.addEventListener('mousemove', (ev) => {
        if (!laserEnabled) return;
        if (ev.target.closest('.mon-seekbar')) {
          if (pgmLaserDot) pgmLaserDot.hidden = true;
          window.onestage?.sendLaserMove?.({ enabled: true, active: false, x: 0.5, y: 0.5 });
          return;
        }
        const { x, y } = getRelativeCoords(screen, ev);
        if (pgmLaserDot) {
          pgmLaserDot.hidden = false;
          pgmLaserDot.style.left = `${(x * 100).toFixed(2)}%`;
          pgmLaserDot.style.top = `${(y * 100).toFixed(2)}%`;
        }
        const now = performance.now();
        if (now - lastLaserSentAt >= 16) {
          lastLaserSentAt = now;
          window.onestage?.sendLaserMove?.({ enabled: true, active: true, x, y });
        }
      });

      screen.addEventListener('mouseleave', () => {
        if (pgmLaserDot) pgmLaserDot.hidden = true;
        if (laserEnabled) {
          window.onestage?.sendLaserMove?.({ enabled: true, active: false, x: 0.5, y: 0.5 });
        }
      });
    }

    function updateSeekDisplay() {
      if (!vidEl || !seekRange || !seekTime) return;
      const slotState = getState?.()?.[slot];
      if (!slotState || slotState.type !== 'video') return;
      const dur = Number.isFinite(vidEl.duration) && vidEl.duration > 0 ? vidEl.duration : 0;
      const cur = Number.isFinite(vidEl.currentTime) ? vidEl.currentTime : 0;
      if (!seekingFlag[slot]) {
        seekRange.max = String(dur > 0 ? Math.floor(dur * 10) : 100);
        seekRange.value = String(dur > 0 ? Math.floor(cur * 10) : 0);
      }
      seekTime.textContent = `${formatMediaTime(cur)} / ${formatMediaTime(dur)}`;
    }

    vidEl?.addEventListener('timeupdate', updateSeekDisplay);
    vidEl?.addEventListener('loadedmetadata', updateSeekDisplay);

    seekRange?.addEventListener('pointerdown', () => {
      seekingFlag[slot] = true;
    });
    seekRange?.addEventListener('input', () => {
      const dur = Number.isFinite(vidEl?.duration) && vidEl.duration > 0 ? vidEl.duration : 0;
      const targetSec = Number(seekRange.value || 0) / 10;
      if (seekTime) seekTime.textContent = `${formatMediaTime(targetSec)} / ${formatMediaTime(dur)}`;
    });
    seekRange?.addEventListener('change', async () => {
      seekingFlag[slot] = false;
      const targetSec = Number(seekRange.value || 0) / 10;
      if (vidEl && Number.isFinite(targetSec)) {
        try { vidEl.currentTime = targetSec; } catch {}
      }
      await sendCmd({ cmd: 'MEDIA_CONTROL', slot, action: 'seek', time: targetSec });
    });

    return { seekBar, vidEl, updateSeekDisplay };
  }

  const slotRefs = {
    pvw: setupSlot('pvw'),
    pgm: setupSlot('pgm')
  };

  function render(state) {
    if (!state) return;
    renderLaserBtn(state.laser);
    for (const slot of ['pvw', 'pgm']) {
      const slotState = state[slot];
      const ref = slotRefs[slot];
      if (!ref) continue;
      const isVideo = slotState?.type === 'video';
      if (ref.seekBar) ref.seekBar.hidden = !isVideo;
      if (isVideo && slotState.seekSeq !== lastSeekSeq[slot]) {
        lastSeekSeq[slot] = slotState.seekSeq;
        if (typeof slotState.seekTime === 'number' && ref.vidEl) {
          try { ref.vidEl.currentTime = slotState.seekTime; } catch {}
        }
      }
      if (isVideo) ref.updateSeekDisplay();
    }
  }

  return { render };
}
