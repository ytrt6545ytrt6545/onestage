/**
 * OneStage (壹舞台) — 0-DOM Zoom 會議模式指令處理器（Ticket 02）
 * 所有 Win32 探測與搬移皆經 ZOOM_OP effect 委派給主進程卡匣，此層純維護 state.zoom。
 */

import { buildZoomUiProjection, createEmptyZoomState } from './zoom-meeting-logic.mjs';
import { applyStageAudioPatch } from './stage-audio-logic.mjs';
import { fail } from './stage-handler-utils.mjs';

function applyZoomPatch(state, patch = {}) {
  const base = state.zoom || createEmptyZoomState();
  const next = { ...base, ...patch };
  const proj = buildZoomUiProjection(next);
  state.zoom = {
    ...next,
    pillText: proj.pillText,
    pillTone: proj.pillTone,
    updatedAt: patch.updatedAt || Date.now()
  };
  return state.zoom;
}

const OP_BY_CMD = {
  ZOOM_PROBE: 'probe',
  ZOOM_EVICT_VIRTUAL: 'evict',
  ZOOM_SHARE_TRIGGER: 'shareTrigger',
  ZOOM_SHARE_STOP: 'shareStop',
  ZOOM_SWITCH_FOCUS: 'switchFocus'
};

export async function handleZoomCommand({ cmd, payload, state, onEffect }) {
  if (cmd === 'STAGE_AUDIO_DUCK' || cmd === 'STAGE_AUDIO_MUTE') {
    const patch = cmd === 'STAGE_AUDIO_DUCK'
      ? { ducked: payload.active, ...(typeof payload.level === 'number' ? { duckLevel: payload.level } : {}) }
      : { muted: payload.muted };
    state.stageAudio = applyStageAudioPatch(state.stageAudio, patch);
    if (onEffect) {
      await onEffect({
        type: 'STAGE_AUDIO_SYNC',
        stageAudio: { ...state.stageAudio },
        pgmWebDeckKey: state.pgm?.type === 'web' ? state.pgm.webDeckKey : null,
        pvwWebDeckKey: state.pvw?.type === 'web' ? state.pvw.webDeckKey : null
      });
    }
    return {
      handled: true,
      result: {
        muted: state.stageAudio.muted,
        ducked: state.stageAudio.ducked,
        effectiveGain: state.stageAudio.effectiveGain
      }
    };
  }
  if (cmd !== 'ZOOM_MODE_SET' && !OP_BY_CMD[cmd]) {
    return { handled: false };
  }

  if (cmd === 'ZOOM_MODE_SET') {
    const patch = { enabled: payload.enabled };
    if (typeof payload.quarantineEnabled === 'boolean') patch.quarantineEnabled = payload.quarantineEnabled;
    if (typeof payload.autoFlip === 'boolean') patch.autoFlip = payload.autoFlip;
    if (typeof payload.autoPauseOnStopShare === 'boolean') patch.autoPauseOnStopShare = payload.autoPauseOnStopShare;

    if (!onEffect) {
      const z = applyZoomPatch(state, { ...patch, lastError: null });
      return { handled: true, result: { enabled: z.enabled, pillText: z.pillText } };
    }

    const out = await onEffect({ type: 'ZOOM_OP', op: 'setMode', ...patch });
    if (out && typeof out === 'object') {
      const { ok = true, code, error, ...snap } = out;
      const z = applyZoomPatch(state, { ...patch, ...snap, lastError: ok ? null : { code, error } });
      if (!ok) return fail(code || 'ZOOM_OP_FAILED', error || 'Zoom 模式切換失敗', state);
      return { handled: true, result: { enabled: z.enabled, sharing: z.sharing, onVirtualCount: z.onVirtualCount, lastEvictedCount: z.lastEvictedCount } };
    }
    const z = applyZoomPatch(state, { ...patch, lastError: null });
    return { handled: true, result: { enabled: z.enabled, pillText: z.pillText } };
  }

  if (!onEffect) {
    return fail('ZOOM_EFFECT_UNAVAILABLE', '目前環境沒有 Zoom 管理卡匣（非主進程）', state);
  }

  const op = OP_BY_CMD[cmd];
  const out = await onEffect({ type: 'ZOOM_OP', op, ...(payload.target ? { target: payload.target } : {}) });
  if (!out || typeof out !== 'object') {
    return fail('ZOOM_OP_FAILED', 'Zoom 偵測操作無回應', state);
  }
  const { ok = true, code, error, ...snap } = out;
  const z = applyZoomPatch(state, { ...snap, lastError: ok ? null : { code, error } });
  if (!ok) return fail(code || 'ZOOM_OP_FAILED', error || 'Zoom 操作失敗', state);
  return {
    handled: true,
    result: {
      zoomRunning: z.zoomRunning,
      sharing: z.sharing,
      activeApp: z.activeApp,
      onVirtualCount: z.onVirtualCount,
      lastEvictedCount: z.lastEvictedCount,
      totalEvictedCount: z.totalEvictedCount,
      skippedCooldown: z.skippedCooldown,
      triggered: Boolean(out.triggered),
      wasSharing: Boolean(out.wasSharing),
      sentAltS: Boolean(out.sentAltS),
      flippedToZoom: Boolean(out.flippedToZoom),
      switchedTo: out.switchedTo || null
    }
  };
}
