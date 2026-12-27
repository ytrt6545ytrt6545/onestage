/**
 * OneStage (壹舞台) — 0-DOM DSK 2.0 草稿狀態機與預覽合成邏輯
 * 嚴格遵守 Physical UI/Logic Decoupling Law：零 DOM、零 Electron 依賴。
 */

import { computeTargetTimeEndsAtMs } from './overlay-design.mjs';

export const DEFAULT_DSK_SPLIT_RATIO = 0.48;
export const MIN_DSK_SPLIT_RATIO = 0.30;
export const MAX_DSK_SPLIT_RATIO = 0.72;

export const DSK_ANCHOR_PRESETS = Object.freeze({
  'top-left': Object.freeze({ id: 'top-left', label: '↖', title: '左上角', posX: 14, posY: 12 }),
  'top-right': Object.freeze({ id: 'top-right', label: '↗', title: '右上角', posX: 86, posY: 12 }),
  'bottom-left': Object.freeze({ id: 'bottom-left', label: '↙', title: '左下角', posX: 14, posY: 88 }),
  'bottom-right': Object.freeze({ id: 'bottom-right', label: '↘', title: '右下角', posX: 86, posY: 88 }),
  center: Object.freeze({ id: 'center', label: '置中', title: '畫面正中央', posX: 50, posY: 50 }),
  hero: Object.freeze({ id: 'hero', label: '全螢幕', title: '全螢幕顯示', layout: 'hero', posX: 50, posY: 50, scale: 1 })
});

const CHANNEL_STATE_MAP = Object.freeze({
  dsk1: 'card',
  dsk2: 'badge',
  clk: 'clock',
  tmr: 'countdown'
});

const NUM_TOL = 0.05;

export function channelStateKey(ch) {
  return CHANNEL_STATE_MAP[ch] || 'countdown';
}

export function clampSplitRatio(ratio) {
  const n = Number(ratio);
  if (!Number.isFinite(n)) return DEFAULT_DSK_SPLIT_RATIO;
  return Math.round(Math.max(MIN_DSK_SPLIT_RATIO, Math.min(MAX_DSK_SPLIT_RATIO, n)) * 1000) / 1000;
}

function defaultPosFor(ch, layout = 'box') {
  if (ch === 'dsk1') return { posX: 50, posY: 86 };
  if (ch === 'dsk2') return { posX: 14, posY: 10 };
  if (ch === 'clk') return layout === 'box' || layout === 'bare' ? { posX: 86, posY: 10 } : { posX: 50, posY: 50 };
  return layout === 'box' || layout === 'bare' ? { posX: 16, posY: 10 } : { posX: 50, posY: 50 };
}

function pickNum(val, fallback) {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

export function extractChannelDraft(dskState, ch) {
  const key = channelStateKey(ch);
  const src = dskState?.[key] || {};
  const layout = ch === 'dsk1' || ch === 'dsk2' ? 'box' : (src.layout || 'bare');
  const defPos = defaultPosFor(ch, layout);
  const posX = pickNum(src.posX, defPos.posX);
  const posY = pickNum(src.posY, defPos.posY);
  const scale = pickNum(src.scale, 1);

  if (ch === 'tmr') {
    return {
      timerMode: src.timerMode === 'targetTime' ? 'targetTime' : 'duration',
      durationSec: Math.max(1, Math.round(pickNum(src.durationSec, 300))),
      targetTime: String(src.targetTime || ''),
      label: String(src.label ?? '倒數計時'),
      expiredText: String(src.expiredText ?? '時間到'),
      autoHideOnExpire: Boolean(src.autoHideOnExpire),
      layout,
      fontId: src.fontId || 'sans',
      theme: src.theme || 'dark-glass',
      textColor: String(src.textColor || ''),
      shadowStyle: src.shadowStyle || 'custom',
      shadowColor: String(src.shadowColor || '#000000'),
      shadowBlur: typeof src.shadowBlur === 'number' ? src.shadowBlur : 30,
      shadowOffset: typeof src.shadowOffset === 'number' ? src.shadowOffset : 13,
      backdrop: String(src.backdrop || ''),
      heading: String(src.heading ?? src.label ?? '倒數計時'),
      posX,
      posY,
      scale
    };
  }

  if (ch === 'clk') {
    return {
      clockFormat: src.clockFormat === 'HH:mm:ss' ? 'HH:mm:ss' : 'HH:mm',
      showDate: Boolean(src.showDate),
      position: src.position || 'top-right',
      heading: String(src.heading ?? '現在時間'),
      layout,
      fontId: src.fontId || 'round',
      theme: src.theme || 'dark-glass',
      textColor: String(src.textColor || ''),
      shadowStyle: src.shadowStyle || 'custom',
      shadowColor: String(src.shadowColor || '#000000'),
      shadowBlur: typeof src.shadowBlur === 'number' ? src.shadowBlur : 32,
      shadowOffset: typeof src.shadowOffset === 'number' ? src.shadowOffset : 18,
      backdrop: String(src.backdrop || ''),
      posX,
      posY,
      scale
    };
  }

  return {
    title: String(src.title || ''),
    subtitle: String(src.subtitle || ''),
    align: src.align || (ch === 'dsk2' ? 'left' : 'center'),
    clearOnCut: Boolean(src.clearOnCut),
    sourceType: src.sourceType || 'text',
    sourcePath: String(src.sourcePath || ''),
    keyMode: src.keyMode || 'alpha',
    theme: src.theme || 'dark-glass',
    textColor: String(src.textColor || ''),
    shadowStyle: src.shadowStyle || 'soft',
    shadowColor: String(src.shadowColor || '#000000'),
    shadowBlur: typeof src.shadowBlur === 'number' ? src.shadowBlur : 50,
    shadowOffset: typeof src.shadowOffset === 'number' ? src.shadowOffset : 25,
    fontId: src.fontId || 'sans',
    posX,
    posY,
    scale
  };
}

function sameNum(a, b) {
  return Math.abs(pickNum(a, 0) - pickNum(b, 0)) <= NUM_TOL;
}

export function isDraftDirty(draft, liveLayer, ch) {
  if (!draft) return { dirty: false, timingChanged: false };
  const live = extractChannelDraft({ [channelStateKey(ch)]: liveLayer || {} }, ch);
  let timingChanged = false;
  let dirty = false;

  if (ch === 'tmr') {
    timingChanged = (
      draft.timerMode !== live.timerMode ||
      Number(draft.durationSec) !== Number(live.durationSec) ||
      String(draft.targetTime || '').trim() !== String(live.targetTime || '').trim()
    );
    dirty = timingChanged;
  }

  const keys = Object.keys(draft);
  for (const k of keys) {
    if (ch === 'tmr' && (k === 'timerMode' || k === 'durationSec' || k === 'targetTime')) continue;
    if (k === 'posX' || k === 'posY' || k === 'scale') {
      if (!sameNum(draft[k], live[k])) { dirty = true; break; }
    } else if (draft[k] !== live[k]) {
      dirty = true;
      break;
    }
  }
  return { dirty, timingChanged };
}

export function applyTemplateToDraft(draft, tpl, ch) {
  if (!draft || !tpl) return draft;
  const next = { ...draft };
  if (ch === 'dsk1' || ch === 'dsk2') {
    if (tpl.fontId) next.fontId = tpl.fontId;
    if (tpl.theme) next.theme = tpl.theme;
    next.textColor = tpl.textColor !== undefined ? String(tpl.textColor || '') : '';
    next.shadowStyle = tpl.shadowStyle || next.shadowStyle || 'soft';
    if (tpl.shadowColor !== undefined) next.shadowColor = String(tpl.shadowColor || '#000000');
    if (typeof tpl.shadowBlur === 'number') next.shadowBlur = tpl.shadowBlur;
    if (typeof tpl.shadowOffset === 'number') next.shadowOffset = tpl.shadowOffset;
    return next;
  }
  next.layout = tpl.layout || next.layout || 'box';
  next.fontId = tpl.fontId || next.fontId || 'sans';
  next.theme = tpl.theme || next.theme || 'dark-glass';
  next.textColor = tpl.textColor !== undefined ? String(tpl.textColor || '') : '';
  next.shadowStyle = tpl.shadowStyle || next.shadowStyle || 'soft';
  if (tpl.shadowColor !== undefined) next.shadowColor = String(tpl.shadowColor || '#000000');
  if (typeof tpl.shadowBlur === 'number') next.shadowBlur = tpl.shadowBlur;
  if (typeof tpl.shadowOffset === 'number') next.shadowOffset = tpl.shadowOffset;
  next.backdrop = tpl.backdrop !== undefined ? String(tpl.backdrop || '') : '';
  if (ch === 'tmr') {
    next.heading = next.label || tpl.heading || '';
  } else if (tpl.heading && !next.heading) {
    next.heading = String(tpl.heading);
  }
  if (next.layout === 'hero') {
    next.posX = 50;
    next.posY = 50;
    next.scale = 1;
  } else if (draft.layout === 'hero') {
    const def = defaultPosFor(ch, next.layout);
    next.posX = def.posX;
    next.posY = def.posY;
  }
  return next;
}

export function applyAnchorToDraft(draft, anchorId, ch) {
  const preset = DSK_ANCHOR_PRESETS[anchorId];
  if (!draft || !preset) return draft;
  const next = { ...draft };
  const isCard = ch === 'dsk1' || ch === 'dsk2';

  if (anchorId === 'hero') {
    if (isCard) {
      next.posX = 50;
      next.posY = 50;
      return next;
    }
    next.layout = 'hero';
    next.posX = 50;
    next.posY = 50;
    next.scale = 1;
    return next;
  }

  if (!isCard && next.layout === 'hero') {
    next.layout = anchorId === 'center' ? 'plaque' : 'box';
  }
  next.posX = preset.posX;
  next.posY = preset.posY;
  return next;
}

export function buildCommitCommands(ch, draft, liveLayer, { targetVisible = true, fadeMs = 450 } = {}) {
  const isCard = ch === 'dsk1' || ch === 'dsk2';
  if (!targetVisible) {
    if (isCard) return [{ cmd: 'DSK_SET_CARD', channel: ch, visible: false, fadeMs }];
    if (ch === 'clk') return [{ cmd: 'DSK_SET_CLOCK', visible: false, fadeMs }];
    return [{ cmd: 'DSK_SET_COUNTDOWN', visible: false, fadeMs }];
  }

  const cmds = [];
  if (draft.layout !== 'hero') {
    cmds.push({
      cmd: 'DSK_SET_TRANSFORM',
      channel: ch,
      posX: draft.posX,
      posY: draft.posY,
      scale: draft.scale
    });
  }

  if (isCard) {
    cmds.push({
      cmd: 'DSK_SET_CARD',
      channel: ch,
      visible: true,
      title: draft.title,
      subtitle: draft.subtitle,
      align: draft.align,
      clearOnCut: Boolean(draft.clearOnCut),
      sourceType: draft.sourceType,
      sourcePath: draft.sourcePath,
      keyMode: draft.keyMode,
      theme: draft.theme,
      textColor: draft.textColor || '',
      shadowStyle: draft.shadowStyle || 'soft',
      shadowColor: draft.shadowColor || '#000000',
      shadowBlur: typeof draft.shadowBlur === 'number' ? draft.shadowBlur : 50,
      shadowOffset: typeof draft.shadowOffset === 'number' ? draft.shadowOffset : 25,
      fontId: draft.fontId,
      fadeMs
    });
    return cmds;
  }

  if (ch === 'clk') {
    cmds.push({
      cmd: 'DSK_SET_CLOCK',
      visible: true,
      clockFormat: draft.clockFormat,
      showDate: Boolean(draft.showDate),
      position: draft.position,
      heading: draft.heading,
      layout: draft.layout,
      fontId: draft.fontId,
      theme: draft.theme,
      textColor: draft.textColor || '',
      shadowStyle: draft.shadowStyle || 'soft',
      shadowColor: draft.shadowColor || '#000000',
      shadowBlur: typeof draft.shadowBlur === 'number' ? draft.shadowBlur : 50,
      shadowOffset: typeof draft.shadowOffset === 'number' ? draft.shadowOffset : 25,
      backdrop: draft.backdrop,
      fadeMs
    });
    return cmds;
  }

  const { timingChanged } = isDraftDirty(draft, liveLayer, 'tmr');
  const cdCmd = {
    cmd: 'DSK_SET_COUNTDOWN',
    visible: true,
    timerMode: draft.timerMode,
    label: draft.label,
    expiredText: draft.expiredText,
    autoHideOnExpire: Boolean(draft.autoHideOnExpire),
    layout: draft.layout,
    fontId: draft.fontId,
    theme: draft.theme,
    textColor: draft.textColor || '',
    shadowStyle: draft.shadowStyle || 'soft',
    shadowColor: draft.shadowColor || '#000000',
    shadowBlur: typeof draft.shadowBlur === 'number' ? draft.shadowBlur : 50,
    shadowOffset: typeof draft.shadowOffset === 'number' ? draft.shadowOffset : 25,
    backdrop: draft.backdrop,
    heading: draft.label || draft.heading || '',
    fadeMs
  };

  if (!liveLayer?.visible || timingChanged) {
    if (draft.timerMode === 'targetTime' && String(draft.targetTime || '').trim()) {
      cdCmd.targetTime = String(draft.targetTime).trim();
    } else {
      cdCmd.seconds = Math.max(1, Math.round(Number(draft.durationSec) || 300));
    }
  }
  cmds.push(cdCmd);
  return cmds;
}

export function buildPreviewDskState(liveDsk, activeCh, draft, nowMs = Date.now()) {
  const base = liveDsk ? { ...liveDsk } : {};
  const key = channelStateKey(activeCh);
  const liveLayer = base[key] || {};
  const merged = { ...liveLayer, ...(draft || {}), visible: true, fadeMs: 0 };

  if (activeCh === 'tmr') {
    const { timingChanged } = isDraftDirty(draft, liveLayer, 'tmr');
    if (!liveLayer.visible || timingChanged) {
      let remMs = Math.max(1, Number(draft?.durationSec || 300)) * 1000;
      if (draft?.timerMode === 'targetTime' && String(draft?.targetTime || '').trim()) {
        remMs = Math.max(0, computeTargetTimeEndsAtMs(draft.targetTime, nowMs) - nowMs);
      }
      merged.paused = true;
      merged.pausedRemainMs = remMs;
      merged.startedAtMs = nowMs;
      merged.endAtMs = nowMs + remMs;
    }
  }

  base[key] = merged;
  return base;
}
