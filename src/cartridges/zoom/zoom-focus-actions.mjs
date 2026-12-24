/**
 * OneStage (壹舞台) — Zoom 分享觸發、停分享驗證與專屬秒切動作（Ticket 03 + Ticket 04）
 * 獨立自 zoom-meeting-controller.mjs 拆出，確保每個卡匣模組 <= 320 行。
 */

import {
  pickBestZoomFocusTarget,
  resolveFocusSwitchTarget,
  ZOOM_SHARE_TOOLBAR_CLASSES
} from '../../core/zoom-meeting-logic.mjs';

export const ALT_S_VERIFY_HINT =
  '切回失敗？請至 Zoom 設定 ➔ 鍵盤快速鍵將「開始／停止分享」設為 Alt+S 並勾「全域」（急停 Ctrl+Alt+F12）';

export function createZoomFocusActions({
  runProbe,
  focusZoom,
  sendAltS,
  focusConsole,
  onShareStop,
  getForegroundPid,
  excludePid,
  now,
  getFlags,
  setFlipState,
  onAltSHint,
  verifyDelayMs = 900
}) {
  let verifyTimer = null;

  function cancelVerifyTimer() {
    if (verifyTimer) {
      clearTimeout(verifyTimer);
      verifyTimer = null;
    }
  }

  function handleShareTrigger() {
    const res = runProbe({ evict: false, checkFlip: false });
    if (!res.zoomRunning || res.wins.length === 0) {
      return { ok: false, code: 'ZOOM_NOT_RUNNING', error: '目前未偵測到 Zoom 執行中，已略過送出 Alt+S' };
    }
    const target = pickBestZoomFocusTarget(res.wins);
    if (target?.hwnd) focusZoom(target.hwnd);
    sendAltS();
    setFlipState({ activeApp: 'zoom' });
    const { wins: _w, ...snap } = res;
    return { ok: true, triggered: true, ...snap };
  }

  function handleShareStop() {
    const nowMs = now();
    const { autoFlip, autoPauseOnStopShare } = getFlags();
    const res = runProbe({ evict: false, checkFlip: false });
    if (!res.zoomRunning || res.wins.length === 0) {
      return { ok: false, code: 'ZOOM_NOT_RUNNING', error: '目前未偵測到 Zoom 執行中，已略過送出 Alt+S' };
    }
    const wasSharing = Boolean(res.sharing);
    if (wasSharing) {
      const toolbar = res.wins.find((w) => ZOOM_SHARE_TOOLBAR_CLASSES.includes(String(w.className || '').toLowerCase()));
      const focusTarget = toolbar || pickBestZoomFocusTarget(res.wins);
      if (focusTarget?.hwnd) focusZoom(focusTarget.hwnd);
      sendAltS();
      if (autoPauseOnStopShare && typeof onShareStop === 'function') {
        try { onShareStop(); } catch {}
      }
      cancelVerifyTimer();
      verifyTimer = setTimeout(() => {
        verifyTimer = null;
        try {
          const check = runProbe({ evict: false, checkFlip: false });
          if (check.sharing) {
            onAltSHint(ALT_S_VERIFY_HINT);
          } else {
            onAltSHint('');
          }
        } catch {}
      }, Math.max(50, Number(verifyDelayMs) || 900));
      if (typeof verifyTimer.unref === 'function') verifyTimer.unref();
    }

    const dest = autoFlip ? pickBestZoomFocusTarget(res.wins) : null;
    if (dest?.hwnd) {
      focusZoom(dest.hwnd);
      setFlipState({ lastFlipTarget: 'zoom', lastFlipAt: nowMs, activeApp: 'zoom', prevSharing: false });
    } else {
      setFlipState({ prevSharing: false });
    }

    const { wins: _w, ...snap } = runProbe({ evict: false, checkFlip: false, forceSharing: wasSharing ? false : undefined });
    return { ok: true, wasSharing, sentAltS: wasSharing, flippedToZoom: Boolean(dest?.hwnd), ...snap };
  }

  function handleSwitchFocus(requestedTarget = 'toggle') {
    const { activeApp } = getFlags();
    const fgPid = typeof getForegroundPid === 'function' ? Number(getForegroundPid() || 0) : 0;
    const target = resolveFocusSwitchTarget({
      requestedTarget,
      foregroundPid: fgPid,
      selfPid: excludePid,
      activeApp
    });

    if (target === 'onestage') {
      if (typeof focusConsole === 'function') {
        try { focusConsole(); } catch {}
      }
      setFlipState({ activeApp: 'onestage', lastFlipTarget: 'onestage', lastFlipAt: now() });
      const { wins: _w, ...snap } = runProbe({ evict: false, checkFlip: false, forceNotify: true });
      return { ok: true, switchedTo: 'onestage', ...snap };
    }

    const res = runProbe({ evict: false, checkFlip: false });
    if (!res.zoomRunning || res.wins.length === 0) {
      return { ok: false, code: 'ZOOM_NOT_RUNNING', error: '目前未偵測到 Zoom 執行中，無法切往 Zoom' };
    }
    const dest = pickBestZoomFocusTarget(res.wins);
    if (dest?.hwnd) focusZoom(dest.hwnd);
    setFlipState({ activeApp: 'zoom', lastFlipTarget: 'zoom', lastFlipAt: now() });
    const { wins: _w, ...snap } = runProbe({ evict: false, checkFlip: false, forceNotify: true });
    return { ok: true, switchedTo: 'zoom', ...snap };
  }

  return {
    handleShareTrigger,
    handleShareStop,
    handleSwitchFocus,
    cancelVerifyTimer
  };
}
