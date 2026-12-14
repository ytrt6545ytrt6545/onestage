/**
 * OneStage (壹舞台) — 0-DOM DSK 版型、字型、主題、目標時刻與 4 格收藏指令處理器
 * 嚴格遵守 Physical UI/Logic Decoupling Law：零 DOM、零 Electron 依賴。
 */

import {
  OVERLAY_TEMPLATES,
  FAVORITE_SLOTS,
  FAVORITE_KINDS,
  normalizeFontId,
  normalizeThemeId,
  normalizeOverlayDesign,
  normalizeOverlayTemplate,
  normalizeFavorites,
  computeTargetTimeEndsAtMs
} from './overlay-design.mjs';

function fail(code, error, state) {
  return { handled: true, error: { ok: false, code, error, stateRev: state.stateRev } };
}

export async function handleDskCommand({ cmd, payload, state, onEffect, now }) {
  switch (cmd) {
    case 'DSK_SET_CLOCK': {
      const c = state.dsk.clock;
      c.visible = payload.visible;
      if (payload.position) c.position = payload.position;
      if (typeof payload.layout === 'string' || typeof payload.fontId === 'string' || typeof payload.theme === 'string' || typeof payload.backdrop === 'string' || typeof payload.heading === 'string') {
        const merged = normalizeOverlayDesign(
          {
            layout: payload.layout ?? c.layout,
            fontId: payload.fontId ?? c.fontId,
            theme: payload.theme ?? c.theme,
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
      if (typeof payload.label === 'string') cd.label = payload.label;
      if (typeof payload.expiredText === 'string') cd.expiredText = payload.expiredText;
      if (typeof payload.autoHideOnExpire === 'boolean') cd.autoHideOnExpire = payload.autoHideOnExpire;

      if (typeof payload.layout === 'string' || typeof payload.fontId === 'string' || typeof payload.theme === 'string' || typeof payload.backdrop === 'string' || typeof payload.heading === 'string') {
        const merged = normalizeOverlayDesign(
          {
            layout: payload.layout ?? cd.layout,
            fontId: payload.fontId ?? cd.fontId,
            theme: payload.theme ?? cd.theme,
            backdrop: payload.backdrop ?? cd.backdrop,
            heading: payload.heading ?? cd.heading
          },
          'countdown'
        );
        Object.assign(cd, merged);
      }

      if (payload.visible) {
        const cur = now();
        if (typeof payload.targetTime === 'string' && payload.targetTime.trim()) {
          const endMs = computeTargetTimeEndsAtMs(payload.targetTime, cur);
          cd.targetTime = payload.targetTime.trim();
          cd.startedAtMs = cur;
          cd.endAtMs = endMs;
          cd.durationSec = Math.max(1, Math.round((endMs - cur) / 1000));
        } else {
          const sec = typeof payload.seconds === 'number' ? Math.max(1, payload.seconds) : cd.durationSec;
          cd.targetTime = '';
          cd.durationSec = sec;
          cd.startedAtMs = cur;
          cd.endAtMs = cur + sec * 1000;
        }
      }
      return { handled: true, result: { countdown: structuredClone(cd) } };
    }

    case 'DSK_SET_CARD': {
      const card = state.dsk.card;
      card.visible = payload.visible;
      if (typeof payload.title === 'string') card.title = payload.title;
      if (typeof payload.subtitle === 'string') card.subtitle = payload.subtitle;
      if (typeof payload.theme === 'string') card.theme = normalizeThemeId(payload.theme);
      if (typeof payload.fontId === 'string') card.fontId = normalizeFontId(payload.fontId);
      if (typeof payload.clearOnCut === 'boolean') card.clearOnCut = payload.clearOnCut;
      return { handled: true, result: { card: structuredClone(card) } };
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
          layout: srcState.layout || 'box',
          fontId: srcState.fontId || 'sans',
          theme: srcState.theme || 'dark-glass',
          backdrop: srcState.backdrop || '',
          heading: srcState.heading || ''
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
