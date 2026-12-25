/**
 * OneStage (壹舞台) — Zoom 會議模式守護卡匣（Ticket 02 ~ 04）
 * 低頻輪詢 Zoom 分享狀態（ZPFloatToolbarClass）、淨空虛擬螢幕與主從自動翻轉。
 * 動作實作已拆至 zoom-focus-actions.mjs，確保 <= 320 行、零 PowerShell。
 */

import {
  buildZoomUiProjection,
  detectZoomSharing,
  isZoomShadowWin,
  pickBestZoomFocusTarget,
  planVirtualMonitorEvictions,
  resolveAutoFlipTarget
} from '../../core/zoom-meeting-logic.mjs';
import {
  focusZoomWindow,
  getForegroundWindowPid,
  moveZoomWindowTo,
  probeZoomWindows,
  sendZoomAltS
} from '../../native/win32-zoom.mjs';
import { createZoomFocusActions } from './zoom-focus-actions.mjs';

export function createZoomMeetingController({
  probe = probeZoomWindows,
  moveWin = moveZoomWindowTo,
  focusZoom = focusZoomWindow,
  sendAltS = sendZoomAltS,
  getForegroundPid = getForegroundWindowPid,
  focusConsole = null,
  onShareStop = null,
  onStateSnapshot = null,
  pollIntervalMs = 500,
  verifyDelayMs = 900,
  now = () => Date.now(),
  excludePid = process.pid
} = {}) {
  let enabled = false;
  let quarantineEnabled = true;
  let autoFlip = true;
  let autoPauseOnStopShare = true;
  let activeApp = 'onestage';
  let altSHint = '';
  let prevSharing = null;
  let seenZoomRunning = false;
  let missingZoomTicks = 0;
  let lastFlipTarget = null;
  let lastFlipAt = 0;
  let totalEvictedCount = 0;
  let timer = null;
  let lastSig = '';
  const cooldownMap = new Map();

  function buildSnapshot({ zoomRunning, sharing, detectedCount, onVirtualCount, lastEvictedCount, skippedCooldown }) {
    const base = {
      enabled,
      pillVisible: enabled,
      activeApp,
      altSHint,
      quarantineEnabled,
      autoFlip,
      autoPauseOnStopShare,
      zoomRunning,
      sharing,
      detectedCount,
      onVirtualCount,
      lastEvictedCount,
      totalEvictedCount,
      skippedCooldown,
      lastFlipTarget,
      lastFlipAt,
      updatedAt: now()
    };
    return { ...base, ...buildZoomUiProjection(base) };
  }

  function snapshotSig(snap) {
    return [
      snap.enabled ? 1 : 0,
      snap.quarantineEnabled ? 1 : 0,
      snap.autoFlip ? 1 : 0,
      snap.activeApp,
      snap.altSHint,
      snap.zoomRunning ? 1 : 0,
      snap.sharing ? 1 : 0,
      snap.detectedCount,
      snap.onVirtualCount,
      snap.lastEvictedCount,
      snap.totalEvictedCount,
      snap.skippedCooldown,
      snap.lastFlipTarget || ''
    ].join('|');
  }

  function notifyIfNeeded(snap, forceNotify = false) {
    const sig = snapshotSig(snap);
    if (forceNotify || sig !== lastSig) {
      lastSig = sig;
      if (typeof onStateSnapshot === 'function') {
        try { onStateSnapshot(snap); } catch {}
      }
    }
  }

  function performFlip(target, wins, nowMs) {
    if (target === 'onestage') {
      if (typeof focusConsole === 'function') {
        try { focusConsole(); } catch {}
      }
      activeApp = 'onestage';
      lastFlipTarget = 'onestage';
      lastFlipAt = nowMs;
      return;
    }
    if (target === 'zoom') {
      const dest = pickBestZoomFocusTarget(wins, { allowLobby: false });
      if (dest?.hwnd) {
        try { focusZoom(dest.hwnd); } catch {}
        activeApp = 'zoom';
        lastFlipTarget = 'zoom';
        lastFlipAt = nowMs;
      }
    }
  }

  function runProbe({ evict = false, forceNotify = false, checkFlip = false, forceSharing, fromPoll = false } = {}) {
    const nowMs = now();
    const res = probe({ excludePid }) || {};
    const wins = Array.isArray(res.windows) ? res.windows : [];
    const realWins = wins.filter((w) => !isZoomShadowWin(w));
    const zoomRunning = res.zoomRunning !== undefined
      ? (Boolean(res.zoomRunning) && (wins.length === 0 || realWins.length > 0))
      : realWins.length > 0;
    const onVirtual = Array.isArray(res.onVirtualMonitor)
      ? res.onVirtualMonitor
      : wins.filter((w) => w.inVirtualMonitor);
    const detectedSharing = detectZoomSharing(wins);
    let sharing = forceSharing !== undefined ? Boolean(forceSharing) : detectedSharing;
    if (!detectedSharing && altSHint) altSHint = '';

    let autoClosed = false;
    if (enabled) {
      if (zoomRunning) {
        seenZoomRunning = true;
        missingZoomTicks = 0;
      } else if (seenZoomRunning && fromPoll) {
        missingZoomTicks += 1;
        if (missingZoomTicks >= 2) {
          enabled = false;
          seenZoomRunning = false;
          missingZoomTicks = 0;
          activeApp = 'onestage';
          altSHint = '';
          prevSharing = null;
          sharing = false;
          autoClosed = true;
          stopPolling();
          focusActions.cancelVerifyTimer();
        }
      }
    }

    let lastEvictedCount = 0;
    let skippedCooldown = 0;
    const evictedDetails = [];

    if (!autoClosed && evict && onVirtual.length > 0) {
      const plan = planVirtualMonitorEvictions(wins, {
        primaryMonitor: res.primaryMonitor,
        virtualMonitors: res.virtualMonitors || [],
        excludePid,
        cooldownMap,
        nowMs
      });
      skippedCooldown = plan.skippedCooldown;
      for (const act of plan.actions) {
        if (moveWin(act.hwnd, { x: act.targetX, y: act.targetY })) {
          lastEvictedCount += 1;
          totalEvictedCount += 1;
          const prev = cooldownMap.get(act.hwnd);
          const recent = (prev?.attempts || []).filter((t) => nowMs - t < 10000);
          recent.push(nowMs);
          cooldownMap.set(act.hwnd, { lastMovedAt: nowMs, attempts: recent, pausedUntil: 0 });
          evictedDetails.push({ hwndHex: act.hwndHex, className: act.className, title: act.title, to: { x: act.targetX, y: act.targetY } });
        }
      }
    }

    if (!autoClosed && checkFlip && prevSharing !== null) {
      const flipTarget = resolveAutoFlipTarget({ prevSharing, nextSharing: sharing, enabled, autoFlip });
      if (flipTarget) performFlip(flipTarget, wins, nowMs);
    }
    if (!autoClosed) prevSharing = sharing;

    const snap = buildSnapshot({
      zoomRunning,
      sharing,
      detectedCount: realWins.length,
      onVirtualCount: Math.max(0, onVirtual.length - lastEvictedCount),
      lastEvictedCount,
      skippedCooldown
    });
    notifyIfNeeded(snap, forceNotify || autoClosed);
    return { ...snap, evictedDetails, wins };
  }

  function startPolling() {
    stopPolling();
    timer = setInterval(() => {
      if (!enabled) return;
      try { runProbe({ evict: quarantineEnabled, checkFlip: false, fromPoll: true }); } catch {}
    }, Math.max(250, Number(pollIntervalMs) || 500));
    if (typeof timer.unref === 'function') timer.unref();
  }

  function stopPolling() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  const focusActions = createZoomFocusActions({
    runProbe,
    focusZoom,
    sendAltS,
    focusConsole,
    onShareStop,
    getForegroundPid,
    excludePid,
    now,
    verifyDelayMs,
    getFlags: () => ({ autoFlip, autoPauseOnStopShare, activeApp }),
    setFlipState: (patch) => {
      if (patch.activeApp) activeApp = patch.activeApp;
      if (patch.lastFlipTarget !== undefined) lastFlipTarget = patch.lastFlipTarget;
      if (patch.lastFlipAt !== undefined) lastFlipAt = patch.lastFlipAt;
      if (patch.prevSharing !== undefined) prevSharing = patch.prevSharing;
    },
    onAltSHint: (msg) => {
      altSHint = msg;
      runProbe({ evict: false, forceNotify: true });
    }
  });

  async function run(eff) {
    if (!eff || typeof eff !== 'object') return { ok: false, code: 'ZOOM_INVALID_EFFECT', error: '無效的 ZOOM_OP' };
    switch (eff.op) {
      case 'setMode': {
        enabled = Boolean(eff.enabled);
        if (typeof eff.quarantineEnabled === 'boolean') quarantineEnabled = eff.quarantineEnabled;
        if (typeof eff.autoFlip === 'boolean') autoFlip = eff.autoFlip;
        if (typeof eff.autoPauseOnStopShare === 'boolean') autoPauseOnStopShare = eff.autoPauseOnStopShare;
        prevSharing = null;
        if (enabled) {
          seenZoomRunning = false;
          missingZoomTicks = 0;
          cooldownMap.clear();
          const { wins: _w, ...snap } = runProbe({ evict: quarantineEnabled, checkFlip: false });
          startPolling();
          return { ok: true, ...snap };
        }
        seenZoomRunning = false;
        missingZoomTicks = 0;
        stopPolling();
        focusActions.cancelVerifyTimer();
        altSHint = '';
        const { wins: _w, ...snap } = runProbe({ evict: false, checkFlip: false });
        return { ok: true, ...snap };
      }
      case 'probe': {
        const { wins: _w, ...snap } = runProbe({ evict: false, checkFlip: false });
        return { ok: true, ...snap };
      }
      case 'evict': {
        const { wins: _w, ...snap } = runProbe({ evict: true, checkFlip: false });
        return { ok: true, ...snap };
      }
      case 'shareTrigger':
        return focusActions.handleShareTrigger();
      case 'shareStop':
        return focusActions.handleShareStop();
      case 'switchFocus':
        return focusActions.handleSwitchFocus(eff.target || 'toggle');
      default:
        return { ok: false, code: 'ZOOM_UNKNOWN_OP', error: `未知的 ZOOM_OP: ${eff.op}` };
    }
  }

  function stop() {
    enabled = false;
    seenZoomRunning = false;
    missingZoomTicks = 0;
    stopPolling();
    focusActions.cancelVerifyTimer();
    cooldownMap.clear();
  }

  return { run, runProbe, stop, isEnabled: () => enabled, isPolling: () => timer !== null };
}
