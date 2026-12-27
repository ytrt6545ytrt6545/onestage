/**
 * OneStage (壹舞台) — 0-DOM DSK 2.0 草稿箱後端指令處理器（AI 副駕安全閥）
 * 讓 AI 與人類共用 state.dskDraft：只改草稿停在 16:9 預覽框，由人類或明確指令才推送上屏。
 * 嚴格遵守 Physical UI/Logic Decoupling Law：零 DOM、零 Electron 依賴。
 */

import {
  OVERLAY_TEMPLATES,
  normalizeFontId,
  normalizeThemeId,
  normalizeTextColor,
  normalizeShadowStyle,
  normalizeShadowColor,
  normalizeShadowPct,
  normalizeOverlayDesign
} from './overlay-design.mjs';
import { normalizeKeyMode } from './dsk-keying.mjs';
import {
  applyAnchorToDraft,
  applyTemplateToDraft,
  buildCommitCommands,
  channelStateKey,
  extractChannelDraft,
  isDraftDirty
} from './dsk-draft-logic.mjs';

export const DSK_DRAFT_CHANNELS = Object.freeze(['tmr', 'clk', 'dsk1', 'dsk2']);

const clampPct = (v, fb = 50) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(2, Math.min(98, v)) * 10) / 10 : fb);
const clampScale = (v, fb = 1) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(0.5, Math.min(2.5, v)) * 100) / 100 : fb);

function fail(code, error, state) {
  return { handled: true, error: { ok: false, code, error, stateRev: state.stateRev } };
}

export function createInitialDskDraftState(dskState) {
  const channels = {};
  const dirty = {};
  for (const ch of DSK_DRAFT_CHANNELS) {
    channels[ch] = extractChannelDraft(dskState, ch);
    dirty[ch] = false;
  }
  return { activeChannel: 'tmr', channels, dirty };
}

export function ensureDskDraftState(state) {
  if (!state.dskDraft || !state.dskDraft.channels || !state.dskDraft.dirty) {
    state.dskDraft = createInitialDskDraftState(state.dsk);
    return state.dskDraft;
  }
  if (!DSK_DRAFT_CHANNELS.includes(state.dskDraft.activeChannel)) {
    state.dskDraft.activeChannel = 'tmr';
  }
  for (const ch of DSK_DRAFT_CHANNELS) {
    if (!state.dskDraft.channels[ch]) {
      state.dskDraft.channels[ch] = extractChannelDraft(state.dsk, ch);
    }
    if (typeof state.dskDraft.dirty[ch] !== 'boolean') {
      state.dskDraft.dirty[ch] = isDraftDirty(state.dskDraft.channels[ch], state.dsk?.[channelStateKey(ch)], ch).dirty;
    }
  }
  return state.dskDraft;
}

export function syncDskDraftAfterLiveChange(state, { detachedAssetId = '' } = {}) {
  const draftState = ensureDskDraftState(state);
  for (const ch of DSK_DRAFT_CHANNELS) {
    const cur = draftState.channels[ch];
    if (detachedAssetId && cur) {
      if (cur.fontId === detachedAssetId) cur.fontId = 'system';
      if (cur.backdrop === detachedAssetId) cur.backdrop = '';
    }
    if (!draftState.dirty[ch]) {
      draftState.channels[ch] = extractChannelDraft(state.dsk, ch);
    }
    draftState.dirty[ch] = isDraftDirty(draftState.channels[ch], state.dsk?.[channelStateKey(ch)], ch).dirty;
  }
}

function hasAnyDesignField(payload) {
  return (
    typeof payload.layout === 'string' ||
    typeof payload.fontId === 'string' ||
    typeof payload.theme === 'string' ||
    typeof payload.textColor === 'string' ||
    typeof payload.shadowStyle === 'string' ||
    typeof payload.shadowColor === 'string' ||
    typeof payload.shadowBlur === 'number' ||
    typeof payload.shadowOffset === 'number' ||
    typeof payload.backdrop === 'string' ||
    typeof payload.heading === 'string'
  );
}

function applyCardFields(next, payload) {
  if (typeof payload.title === 'string') next.title = payload.title;
  if (typeof payload.subtitle === 'string') next.subtitle = payload.subtitle;
  if (payload.align === 'left' || payload.align === 'center' || payload.align === 'right') next.align = payload.align;
  if (typeof payload.clearOnCut === 'boolean') next.clearOnCut = payload.clearOnCut;
  if (payload.sourceType === 'text' || payload.sourceType === 'image' || payload.sourceType === 'ppt') next.sourceType = payload.sourceType;
  if (typeof payload.sourcePath === 'string') next.sourcePath = payload.sourcePath;
  if (typeof payload.keyMode === 'string') next.keyMode = normalizeKeyMode(payload.keyMode);
  if (typeof payload.theme === 'string') next.theme = normalizeThemeId(payload.theme);
  if (typeof payload.fontId === 'string') next.fontId = normalizeFontId(payload.fontId);
  if (typeof payload.textColor === 'string') next.textColor = normalizeTextColor(payload.textColor);
  if (typeof payload.shadowStyle === 'string') next.shadowStyle = normalizeShadowStyle(payload.shadowStyle, 'soft');
  if (typeof payload.shadowColor === 'string') next.shadowColor = normalizeShadowColor(payload.shadowColor);
  if (typeof payload.shadowBlur === 'number') next.shadowBlur = normalizeShadowPct(payload.shadowBlur, 50);
  if (typeof payload.shadowOffset === 'number') next.shadowOffset = normalizeShadowPct(payload.shadowOffset, 25);
}

function applyTimedFields(next, payload, ch) {
  const autoPlaque = (
    typeof payload.backdrop === 'string' &&
    payload.backdrop.trim().length > 0 &&
    typeof payload.layout !== 'string' &&
    (next.layout === 'box' || next.layout === 'bare')
  );
  if (autoPlaque) next.layout = 'plaque';

  if (hasAnyDesignField(payload)) {
    const merged = normalizeOverlayDesign(
      {
        layout: payload.layout ?? next.layout,
        fontId: payload.fontId ?? next.fontId,
        theme: payload.theme ?? next.theme,
        textColor: payload.textColor ?? next.textColor,
        shadowStyle: payload.shadowStyle ?? next.shadowStyle,
        shadowColor: payload.shadowColor ?? next.shadowColor,
        shadowBlur: payload.shadowBlur ?? next.shadowBlur,
        shadowOffset: payload.shadowOffset ?? next.shadowOffset,
        backdrop: payload.backdrop ?? next.backdrop,
        heading: payload.heading ?? next.heading
      },
      ch === 'clk' ? 'clock' : 'countdown'
    );
    Object.assign(next, merged);
    const hasExplicitPos = typeof payload.posX === 'number' || typeof payload.posY === 'number';
    if (next.layout === 'hero' && !hasExplicitPos) {
      next.posX = 50;
      next.posY = 50;
      next.scale = 1;
    }
  }

  if (ch === 'tmr') {
    if (payload.timerMode === 'duration' || payload.timerMode === 'targetTime') next.timerMode = payload.timerMode;
    if (typeof payload.durationSec === 'number' && Number.isFinite(payload.durationSec)) {
      next.durationSec = Math.max(1, Math.round(payload.durationSec));
    }
    if (typeof payload.targetTime === 'string') next.targetTime = payload.targetTime.trim();
    if (typeof payload.label === 'string') {
      next.label = payload.label;
      if (typeof payload.heading !== 'string') next.heading = payload.label;
    }
    if (typeof payload.expiredText === 'string') next.expiredText = payload.expiredText;
    if (typeof payload.autoHideOnExpire === 'boolean') next.autoHideOnExpire = payload.autoHideOnExpire;
  } else {
    if (payload.clockFormat === 'HH:mm' || payload.clockFormat === 'HH:mm:ss') next.clockFormat = payload.clockFormat;
    if (typeof payload.showDate === 'boolean') next.showDate = payload.showDate;
    if (typeof payload.position === 'string') next.position = payload.position;
  }
}

export async function handleDskDraftCommand({ cmd, payload, state, onEffect, now, handleDskCommand }) {
  const draftState = ensureDskDraftState(state);

  switch (cmd) {
    case 'DSK_DRAFT_SET': {
      const ch = payload.channel;
      if (!DSK_DRAFT_CHANNELS.includes(ch)) {
        return fail('INVALID_CHANNEL', `Unknown DSK channel "${ch}"`, state);
      }
      let next = { ...draftState.channels[ch] };
      if (typeof payload.templateId === 'string' && payload.templateId.trim().length > 0) {
        const allTpls = [...OVERLAY_TEMPLATES, ...(state.dskFavorites?.templates || [])];
        const tpl = allTpls.find((t) => t.id === payload.templateId.trim());
        if (!tpl) {
          return fail('TEMPLATE_NOT_FOUND', `DSK template "${payload.templateId}" not found`, state);
        }
        next = applyTemplateToDraft(next, tpl, ch);
      }
      if (typeof payload.anchor === 'string' && payload.anchor.trim().length > 0) {
        next = applyAnchorToDraft(next, payload.anchor.trim(), ch);
      }
      if (typeof payload.posX === 'number') next.posX = clampPct(payload.posX, next.posX);
      if (typeof payload.posY === 'number') next.posY = clampPct(payload.posY, next.posY);
      if (typeof payload.scale === 'number') next.scale = clampScale(payload.scale, next.scale);

      if (ch === 'dsk1' || ch === 'dsk2') applyCardFields(next, payload);
      else applyTimedFields(next, payload, ch);

      draftState.channels[ch] = next;
      if (payload.selectChannel !== false) draftState.activeChannel = ch;
      draftState.dirty[ch] = isDraftDirty(next, state.dsk?.[channelStateKey(ch)], ch).dirty;
      return {
        handled: true,
        result: {
          channel: ch,
          activeChannel: draftState.activeChannel,
          dirty: draftState.dirty[ch],
          draft: structuredClone(next)
        }
      };
    }

    case 'DSK_DRAFT_COMMIT': {
      const ch = payload.channel || draftState.activeChannel || 'tmr';
      if (!DSK_DRAFT_CHANNELS.includes(ch)) {
        return fail('INVALID_CHANNEL', `Unknown DSK channel "${ch}"`, state);
      }
      const rawFade = typeof payload.fadeMs === 'number' && Number.isFinite(payload.fadeMs) ? payload.fadeMs : 450;
      const fadeMs = Math.max(0, Math.min(2000, rawFade));
      const key = channelStateKey(ch);
      const cmds = buildCommitCommands(ch, draftState.channels[ch], state.dsk[key], { targetVisible: true, fadeMs });
      for (const c of cmds) {
        const out = await handleDskCommand({ cmd: c.cmd, payload: c, state, onEffect, now });
        if (out?.error) return out;
      }
      draftState.channels[ch] = extractChannelDraft(state.dsk, ch);
      draftState.dirty[ch] = false;
      draftState.activeChannel = ch;
      return {
        handled: true,
        result: {
          channel: ch,
          committed: true,
          live: structuredClone(state.dsk[key]),
          draft: structuredClone(draftState.channels[ch])
        }
      };
    }

    case 'DSK_DRAFT_REVERT': {
      const ch = payload.channel || draftState.activeChannel || 'tmr';
      if (!DSK_DRAFT_CHANNELS.includes(ch)) {
        return fail('INVALID_CHANNEL', `Unknown DSK channel "${ch}"`, state);
      }
      const key = channelStateKey(ch);
      if (payload.resetStyle === true) {
        draftState.channels[ch] = extractChannelDraft({}, ch);
        draftState.dirty[ch] = isDraftDirty(draftState.channels[ch], state.dsk?.[key], ch).dirty;
      } else {
        draftState.channels[ch] = extractChannelDraft(state.dsk, ch);
        draftState.dirty[ch] = false;
      }
      return {
        handled: true,
        result: {
          channel: ch,
          resetStyle: Boolean(payload.resetStyle),
          dirty: draftState.dirty[ch],
          draft: structuredClone(draftState.channels[ch])
        }
      };
    }

    default:
      return { handled: false };
  }
}
