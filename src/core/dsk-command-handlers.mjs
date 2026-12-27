/**
 * OneStage (壹舞台) — 0-DOM DSK 版型、字型、主題、目標時刻與 4 格收藏指令處理器
 * 嚴格遵守 Physical UI/Logic Decoupling Law：零 DOM、零 Electron 依賴。
 */

import {
  OVERLAY_TEMPLATES,
  OVERLAY_AUTO_HIDE_DELAY_MS,
  FAVORITE_SLOTS,
  FAVORITE_KINDS,
  normalizeFontId,
  normalizeThemeId,
  normalizeTextColor,
  normalizeShadowStyle,
  normalizeShadowColor,
  normalizeShadowPct,
  normalizeOverlayDesign,
  normalizeOverlayTemplate,
  normalizeFavorites,
  computeTargetTimeEndsAtMs
} from './overlay-design.mjs';

import { normalizeKeyMode } from './dsk-keying.mjs';
import { syncDskDraftAfterLiveChange } from './dsk-draft-handlers.mjs';
const clampPct = (v, fb = 50) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(2, Math.min(98, v)) * 10) / 10 : fb);
const clampScale = (v, fb = 1) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(0.5, Math.min(2.5, v)) * 100) / 100 : fb);
const chKeyFor = (ch) => (ch === 'dsk1' ? 'card' : ch === 'dsk2' ? 'badge' : ch === 'clk' ? 'clock' : 'countdown');

function fail(code, error, state) {
  return { handled: true, error: { ok: false, code, error, stateRev: state.stateRev } };
}

export async function handleDskCommand(ctx) {
  const out = await execDskCommand(ctx);
  if (out?.handled && !out.error) {
    syncDskDraftAfterLiveChange(ctx.state);
  }
  return out;
}

async function execDskCommand({ cmd, payload, state, onEffect, now }) {
  switch (cmd) {
    case 'DSK_SET_CLOCK': {
      const c = state.dsk.clock;
      c.visible = payload.visible;
      if (payload.position) c.position = payload.position;
      if (payload.clockFormat === 'HH:mm' || payload.clockFormat === 'HH:mm:ss') c.clockFormat = payload.clockFormat;
      if (typeof payload.showDate === 'boolean') c.showDate = payload.showDate;
      if (typeof payload.tie === 'boolean') c.tie = payload.tie;
      if (typeof payload.fadeMs === 'number' && Number.isFinite(payload.fadeMs)) c.fadeMs = Math.max(0, Math.min(2000, payload.fadeMs));
      if (typeof payload.layout === 'string' || typeof payload.fontId === 'string' || typeof payload.theme === 'string' || typeof payload.textColor === 'string' || typeof payload.shadowStyle === 'string' || typeof payload.shadowColor === 'string' || typeof payload.shadowBlur === 'number' || typeof payload.shadowOffset === 'number' || typeof payload.backdrop === 'string' || typeof payload.heading === 'string') {
        const merged = normalizeOverlayDesign(
          {
            layout: payload.layout ?? c.layout,
            fontId: payload.fontId ?? c.fontId,
            theme: payload.theme ?? c.theme,
            textColor: payload.textColor ?? c.textColor,
            shadowStyle: payload.shadowStyle ?? c.shadowStyle,
            shadowColor: payload.shadowColor ?? c.shadowColor,
            shadowBlur: payload.shadowBlur ?? c.shadowBlur,
            shadowOffset: payload.shadowOffset ?? c.shadowOffset,
            backdrop: payload.backdrop ?? c.backdrop,
            heading: payload.heading ?? c.heading
          },
          'clock'
        );
        Object.assign(c, merged);
      }
      return { handled: true, result: { clock: structuredClone(c) } };
    }

    case 'DSK_SET_COUNTDOWN': {
      const cd = state.dsk.countdown;
      cd.visible = payload.visible;
      if (payload.timerMode === 'duration' || payload.timerMode === 'targetTime') cd.timerMode = payload.timerMode;
      if (typeof payload.label === 'string') cd.label = payload.label;
      if (typeof payload.tie === 'boolean') cd.tie = payload.tie;
      if (typeof payload.fadeMs === 'number' && Number.isFinite(payload.fadeMs)) cd.fadeMs = Math.max(0, Math.min(2000, payload.fadeMs));
      if (typeof payload.expiredText === 'string') cd.expiredText = payload.expiredText;
      if (typeof payload.autoHideOnExpire === 'boolean') cd.autoHideOnExpire = payload.autoHideOnExpire;

      if (typeof payload.layout === 'string' || typeof payload.fontId === 'string' || typeof payload.theme === 'string' || typeof payload.textColor === 'string' || typeof payload.shadowStyle === 'string' || typeof payload.shadowColor === 'string' || typeof payload.shadowBlur === 'number' || typeof payload.shadowOffset === 'number' || typeof payload.backdrop === 'string' || typeof payload.heading === 'string') {
        const merged = normalizeOverlayDesign(
          {
            layout: payload.layout ?? cd.layout,
            fontId: payload.fontId ?? cd.fontId,
            theme: payload.theme ?? cd.theme,
            textColor: payload.textColor ?? cd.textColor,
            shadowStyle: payload.shadowStyle ?? cd.shadowStyle,
            shadowColor: payload.shadowColor ?? cd.shadowColor,
            shadowBlur: payload.shadowBlur ?? cd.shadowBlur,
            shadowOffset: payload.shadowOffset ?? cd.shadowOffset,
            backdrop: payload.backdrop ?? cd.backdrop,
            heading: payload.heading ?? cd.heading
          },
          'countdown'
        );
        Object.assign(cd, merged);
      }

      if (payload.visible) {
        const cur = now();
        const wasVisible = Boolean(cd.visible);
        const hasTarget = typeof payload.targetTime === 'string' && payload.targetTime.trim().length > 0;
        const hasSeconds = typeof payload.seconds === 'number';
        const shouldRestart = !wasVisible || hasTarget || hasSeconds || !(cd.endAtMs > cur || cd.paused);
        if (shouldRestart) {
          cd.paused = false;
          cd.pausedRemainMs = 0;
          if (hasTarget) {
            const endMs = computeTargetTimeEndsAtMs(payload.targetTime, cur);
            cd.targetTime = payload.targetTime.trim();
            cd.startedAtMs = cur;
            cd.endAtMs = endMs;
            cd.durationSec = Math.max(1, Math.round((endMs - cur) / 1000));
          } else {
            const sec = hasSeconds ? Math.max(1, payload.seconds) : cd.durationSec;
            cd.targetTime = '';
            cd.durationSec = sec;
            cd.startedAtMs = cur;
            cd.endAtMs = cur + sec * 1000;
          }
        }
      }
      return { handled: true, result: { countdown: structuredClone(cd) } };
    }

    case 'DSK_SET_TRANSFORM': {
      const target = state.dsk[chKeyFor(payload.channel)];
      if (!target) return fail('INVALID_CHANNEL', `Unknown DSK channel "${payload.channel}"`, state);
      if (payload.posX !== undefined) target.posX = clampPct(payload.posX, target.posX ?? 50);
      if (payload.posY !== undefined) target.posY = clampPct(payload.posY, target.posY ?? 50);
      if (payload.scale !== undefined) target.scale = clampScale(payload.scale, target.scale ?? 1);
      return { handled: true, result: { channel: payload.channel, posX: target.posX, posY: target.posY, scale: target.scale } };
    }

    case 'DSK_TICK_PRUNE': {
      const cd = state.dsk.countdown;
      const cur = now();
      const expired = Boolean(cd.visible && !cd.paused && cd.autoHideOnExpire && cd.endAtMs > 0 && cur - cd.endAtMs >= OVERLAY_AUTO_HIDE_DELAY_MS);
      if (expired) cd.visible = false;
      return { handled: true, result: { pruned: expired } };
    }

    case 'DSK_SET_CARD': {
      const isBadge = payload.channel === 'dsk2';
      const card = isBadge ? state.dsk.badge : state.dsk.card;
      card.visible = payload.visible;
      if (typeof payload.title === 'string') card.title = payload.title;
      if (typeof payload.subtitle === 'string') card.subtitle = payload.subtitle;
      if (typeof payload.theme === 'string') card.theme = normalizeThemeId(payload.theme);
      if (typeof payload.textColor === 'string') card.textColor = normalizeTextColor(payload.textColor);
      if (typeof payload.shadowStyle === 'string') card.shadowStyle = normalizeShadowStyle(payload.shadowStyle, 'soft');
      if (typeof payload.shadowColor === 'string') card.shadowColor = normalizeShadowColor(payload.shadowColor);
      if (typeof payload.shadowBlur === 'number') card.shadowBlur = normalizeShadowPct(payload.shadowBlur, 50);
      if (typeof payload.shadowOffset === 'number') card.shadowOffset = normalizeShadowPct(payload.shadowOffset, 25);
      if (typeof payload.fontId === 'string') card.fontId = normalizeFontId(payload.fontId);
      if (payload.align === 'left' || payload.align === 'center' || payload.align === 'right') card.align = payload.align;
      if (typeof payload.posX === 'number' && Number.isFinite(payload.posX)) card.posX = Math.max(0, Math.min(100, payload.posX));
      if (typeof payload.posY === 'number' && Number.isFinite(payload.posY)) card.posY = Math.max(0, Math.min(100, payload.posY));
      if (typeof payload.tie === 'boolean') card.tie = payload.tie;
      if (typeof payload.fadeMs === 'number' && Number.isFinite(payload.fadeMs)) card.fadeMs = Math.max(0, Math.min(2000, payload.fadeMs));
      if (payload.sourceType === 'text' || payload.sourceType === 'image' || payload.sourceType === 'ppt') card.sourceType = payload.sourceType;
      if (typeof payload.sourcePath === 'string') card.sourcePath = payload.sourcePath;
      if (typeof payload.keyMode === 'string') card.keyMode = normalizeKeyMode(payload.keyMode);
      if (typeof payload.clearOnCut === 'boolean') card.clearOnCut = payload.clearOnCut;
      return { handled: true, result: isBadge ? { channel: 'dsk2', badge: structuredClone(card) } : { channel: 'dsk1', card: structuredClone(card) } };
    }

    case 'DSK_ALL_OFF': {
      state.dsk.card.visible = false;
      state.dsk.badge.visible = false;
      state.dsk.clock.visible = false;
      state.dsk.countdown.visible = false;
      return { handled: true, result: { allOff: true } };
    }

    case 'DSK_TIMER_ADJUST': {
      const cd = state.dsk.countdown;
      const cur = now();
      if (payload.reset) {
        cd.paused = false;
        cd.pausedRemainMs = 0;
        cd.startedAtMs = cur;
        cd.endAtMs = cur + (cd.durationSec || 300) * 1000;
      } else if (payload.togglePause) {
        if (cd.paused) {
          const rem = Math.max(1000, cd.pausedRemainMs || 0);
          cd.paused = false;
          cd.pausedRemainMs = 0;
          cd.endAtMs = cur + rem;
        } else {
          cd.paused = true;
          cd.pausedRemainMs = Math.max(0, (cd.endAtMs || cur) - cur);
        }
      } else if (typeof payload.deltaSec === 'number' && Number.isFinite(payload.deltaSec)) {
        const deltaMs = Math.round(payload.deltaSec) * 1000;
        if (cd.paused) {
          cd.pausedRemainMs = Math.max(0, (cd.pausedRemainMs || 0) + deltaMs);
        } else {
          const nextEnd = Math.max(cur, (cd.endAtMs || cur) + deltaMs);
          cd.endAtMs = nextEnd;
        }
      }
      return { handled: true, result: { countdown: structuredClone(cd) } };
    }

    case 'DSK_APPLY_TEMPLATE': {
      const allTpls = [...OVERLAY_TEMPLATES, ...(state.dskFavorites?.templates || [])];
      const tpl = allTpls.find((t) => t.id === payload.templateId);
      if (!tpl) {
        return fail('TEMPLATE_NOT_FOUND', `DSK template "${payload.templateId}" not found`, state);
      }
      const targetKey = payload.target === 'clock' ? 'clock' : 'countdown';
      const target = state.dsk[targetKey];
      const design = normalizeOverlayDesign(tpl, targetKey);
      Object.assign(target, design);
      if (typeof payload.visible === 'boolean') {
        target.visible = payload.visible;
        if (targetKey === 'countdown' && target.visible && !(target.endAtMs > now())) {
          const cur = now();
          target.startedAtMs = cur;
          target.endAtMs = cur + (target.durationSec || 300) * 1000;
        }
      }
      if (targetKey === 'countdown' && design.heading) {
        target.label = design.heading;
      }
      return { handled: true, result: { target: targetKey, templateId: tpl.id, applied: structuredClone(target) } };
    }

    case 'DSK_SAVE_FAVORITE': {
      const favs = normalizeFavorites(state.dskFavorites);
      const ch = payload.channel;
      if (!favs.channels[ch]) {
        return fail('INVALID_CHANNEL', `Unknown DSK channel "${ch}"`, state);
      }

      if (payload.saveAsTemplateLabel) {
        const srcKey = ch === 'clk' ? 'clock' : ch === 'tmr' ? 'countdown' : 'card';
        const srcState = state.dsk[srcKey];
        const customId = `my-${Date.now().toString(36)}`;
        const tpl = normalizeOverlayTemplate({
          id: customId,
          label: payload.saveAsTemplateLabel,
          layout: payload.layout ?? srcState.layout ?? 'box',
          fontId: payload.fontId ?? srcState.fontId ?? 'sans',
          theme: payload.theme ?? srcState.theme ?? 'dark-glass',
          textColor: payload.textColor ?? srcState.textColor ?? '',
          shadowStyle: payload.shadowStyle ?? srcState.shadowStyle ?? 'soft',
          shadowColor: payload.shadowColor ?? srcState.shadowColor ?? '#000000',
          shadowBlur: payload.shadowBlur ?? srcState.shadowBlur ?? 50,
          shadowOffset: payload.shadowOffset ?? srcState.shadowOffset ?? 25,
          backdrop: payload.backdrop ?? srcState.backdrop ?? '',
          heading: payload.heading ?? srcState.heading ?? ''
        });
        if (tpl) {
          favs.templates.unshift(tpl);
          const idx = typeof payload.slotIndex === 'number' ? Math.max(0, Math.min(FAVORITE_SLOTS - 1, Math.trunc(payload.slotIndex))) : 0;
          favs.channels[ch].template[idx] = tpl.id;
        }
      } else {
        const kind = FAVORITE_KINDS.includes(payload.kind) ? payload.kind : 'template';
        const idx = Math.max(0, Math.min(FAVORITE_SLOTS - 1, Math.trunc(Number(payload.slotIndex) || 0)));
        favs.channels[ch][kind][idx] = payload.value ? String(payload.value).slice(0, 120) : null;
      }

      state.dskFavorites = favs;
      if (onEffect) {
        await onEffect({ type: 'DSK_FAVORITES_PERSIST', favorites: structuredClone(favs) });
      }
      return { handled: true, result: { favorites: structuredClone(favs) } };
    }

    default:
      return { handled: false };
  }
}
