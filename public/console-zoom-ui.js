/**
 * OneStage (壹舞台) — Console 頂列 Zoom 會議模式狀態燈與淨空結界控制（Ticket 02）
 * 純狀態投影：顯示文字與燈號全來自 state.zoom，所有按鈕一律走 CommandBus。
 */

import { setIconText } from './console-icons.js';

function initZoomUi() {
  const trigger = document.getElementById('btn-topbar-zoom-menu');
  const pill = document.getElementById('zoom-pill');
  const meta = document.getElementById('zoom-meta');
  const altSHint = document.getElementById('zoom-alts-hint');
  const btnMode = document.getElementById('btn-zoom-mode');
  const btnSwitch = document.getElementById('btn-zoom-switch');
  const btnShareTrigger = document.getElementById('btn-zoom-share-trigger');
  const btnShareStop = document.getElementById('btn-zoom-share-stop');
  const btnEvict = document.getElementById('btn-zoom-evict');
  const btnProbe = document.getElementById('btn-zoom-probe');
  const checklist = document.getElementById('zoom-checklist');
  const btnDismiss = document.getElementById('btn-zoom-checklist-dismiss');
  if (!trigger || !pill || !btnMode || !window.onestage) return;

  const DISMISS_KEY = 'onestage.zoomChecklistDismissed';
  let zoomState = null;
  let busy = false;

  function isChecklistDismissed() {
    try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
  }

  function render(z) {
    if (!z) return;
    zoomState = z;
    const tone = z.pillTone || 'idle';
    const text = z.pillText || 'Zoom 模式';

    if (trigger) {
      const cleaned = text.replace(/^[🔴⚪🎥]\s*/, '');
      setIconText(trigger, tone === 'sharing' ? 'circle-dot' : 'video', cleaned, { suffixIcon: 'chevron-down' });
    }
    trigger.dataset.zoomTone = tone;
    trigger.classList.toggle('zoom-btn-sharing', tone === 'sharing');
    trigger.classList.toggle('zoom-btn-meeting', tone === 'meeting');

    pill.textContent = text.replace(/^[🔴⚪🎥]\s*/, '');
    pill.dataset.tone = tone === 'sharing' ? 'zoom-sharing' : tone === 'meeting' ? 'zoom-meeting' : tone === 'standby' ? 'standby' : 'single';
    pill.title = z.lastError ? `⚠ ${z.lastError.error}` : '';

    if (meta) {
      if (z.onVirtualCount > 0) {
        meta.textContent = `⚠ 虛擬螢幕尚有 ${z.onVirtualCount} 個 Zoom 視窗（累計驅離 ${z.totalEvictedCount || 0}）`;
      } else if (z.enabled) {
        meta.textContent = `結界巡檢中 · 偵測 ${z.detectedCount || 0} 窗 · 累計驅離 ${z.totalEvictedCount || 0}`;
      } else if (z.zoomRunning) {
        meta.textContent = `偵測到 ${z.detectedCount || 0} 個 Zoom 視窗`;
      } else {
        meta.textContent = '虛擬螢幕淨空結界待命';
      }
    }

    if (altSHint) {
      altSHint.hidden = !z.altSHint;
      altSHint.textContent = z.altSHint || '';
    }
    trigger.dataset.hint = z.altSHint ? '1' : '0';

    setIconText(btnMode, busy ? 'refresh' : (z.enabled ? 'square' : 'video'), busy ? '處理中…' : (z.enabled ? '關閉 Zoom 模式' : '開啟 Zoom 模式'));
    btnMode.disabled = busy;
    btnMode.classList.toggle('btn-active-green', Boolean(z.enabled));
    if (checklist) checklist.hidden = !(z.enabled && !isChecklistDismissed());
    if (btnSwitch) btnSwitch.disabled = busy;
    if (btnShareTrigger) btnShareTrigger.disabled = busy;
    if (btnShareStop) btnShareStop.disabled = busy;
    if (btnEvict) btnEvict.disabled = busy;
    if (btnProbe) btnProbe.disabled = busy;
  }

  async function run(cmd) {
    if (busy) return;
    busy = true;
    render(zoomState);
    try {
      const res = await window.onestage.dispatch(cmd);
      if (res?.ok === false && pill) pill.title = `⚠ ${res.error || res.code}`;
    } finally {
      busy = false;
      render(zoomState);
    }
  }

  btnMode.addEventListener('click', () => {
    run({ cmd: 'ZOOM_MODE_SET', enabled: !zoomState?.enabled });
  });
  btnSwitch?.addEventListener('click', () => run({ cmd: 'ZOOM_SWITCH_FOCUS', target: 'toggle' }));
  btnShareTrigger?.addEventListener('click', () => run({ cmd: 'ZOOM_SHARE_TRIGGER' }));
  btnShareStop?.addEventListener('click', () => run({ cmd: 'ZOOM_SHARE_STOP' }));
  btnEvict?.addEventListener('click', () => run({ cmd: 'ZOOM_EVICT_VIRTUAL' }));
  btnProbe?.addEventListener('click', () => run({ cmd: 'ZOOM_PROBE' }));
  btnDismiss?.addEventListener('click', () => {
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch {}
    if (checklist) checklist.hidden = true;
  });

  window.onestage.getBootContext().then((ctx) => render(ctx?.state?.zoom)).catch(() => {});
  window.onestage.onStateChange((snap) => render(snap?.zoom));
}

function initStageAudioSafetyUi() {
  const btnDuck = document.getElementById('btn-stage-duck');
  const btnMute = document.getElementById('btn-stage-mute');
  if ((!btnDuck && !btnMute) || !window.onestage) return;

  let audioState = { muted: false, ducked: false, duckLevel: 0.15 };
  let pressTimer = null;
  let holdActive = false;

  function renderAudio(sa) {
    if (!sa) return;
    audioState = sa;
    const pct = Math.round((Number(sa.duckLevel ?? 0.15)) * 100);
    if (btnDuck) {
      setIconText(btnDuck, 'mic', sa.ducked ? `降音${pct}%` : '插話');
      btnDuck.classList.toggle('audio-btn-ducked', Boolean(sa.ducked));
      btnDuck.setAttribute('aria-pressed', String(Boolean(sa.ducked)));
    }
    if (btnMute) {
      setIconText(btnMute, sa.muted ? 'volume-x' : 'volume-2', sa.muted ? '靜音' : '', {
        ariaLabel: sa.muted ? '解除舞台靜音' : '切換舞台總靜音'
      });
      btnMute.classList.toggle('audio-btn-muted', Boolean(sa.muted));
      btnMute.setAttribute('aria-pressed', String(Boolean(sa.muted)));
    }
  }

  if (btnDuck) {
    btnDuck.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      holdActive = false;
      pressTimer = setTimeout(() => {
        holdActive = true;
        window.onestage.dispatch({ cmd: 'STAGE_AUDIO_DUCK', active: true });
      }, 260);
    });
    const endPress = (isClick) => {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
      if (holdActive) {
        holdActive = false;
        window.onestage.dispatch({ cmd: 'STAGE_AUDIO_DUCK', active: false });
      } else if (isClick) {
        window.onestage.dispatch({ cmd: 'STAGE_AUDIO_DUCK', active: !audioState.ducked });
      }
    };
    btnDuck.addEventListener('pointerup', () => endPress(true));
    btnDuck.addEventListener('pointerleave', () => endPress(false));
    btnDuck.addEventListener('pointercancel', () => endPress(false));
  }

  btnMute?.addEventListener('click', () => {
    window.onestage.dispatch({ cmd: 'STAGE_AUDIO_MUTE', muted: !audioState.muted });
  });

  window.onestage.getBootContext().then((ctx) => renderAudio(ctx?.state?.stageAudio)).catch(() => {});
  window.onestage.onStateChange((snap) => renderAudio(snap?.stageAudio));
}

initZoomUi();
initStageAudioSafetyUi();
