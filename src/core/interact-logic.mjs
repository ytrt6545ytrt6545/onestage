/**
 * OneStage (壹舞台) — 0-DOM 預覽／播出畫面直控與虛擬雷射筆核心邏輯
 * - 比例座標夾持 (0~1)
 * - 影片時間格式化 (mm:ss / h:mm:ss)
 * - PPT_CLICK / LASER_SET 統一指令處理
 */

import { applyUiLayoutCommand } from './layout-dock-logic.mjs';

export function clampUnit(val, fallback = 0.5) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0, Math.min(1, n)) * 10000) / 10000;
}

/**
 * 依容器矩形與內容長寬比（object-fit: contain），將螢幕點擊座標精準換算為內容區 0~1 歸一化比例
 */
export function computeContainedCoords(clientX, clientY, rect, contentAspect = 0) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0.5, y: 0.5 };
  let renderW = rect.width;
  let renderH = rect.height;
  let offX = 0;
  let offY = 0;
  if (contentAspect > 0) {
    const boxAspect = rect.width / rect.height;
    if (contentAspect > boxAspect) {
      renderH = rect.width / contentAspect;
      offY = (rect.height - renderH) / 2;
    } else if (contentAspect < boxAspect) {
      renderW = rect.height * contentAspect;
      offX = (rect.width - renderW) / 2;
    }
  }
  return {
    x: clampUnit((clientX - rect.left - offX) / renderW, 0.5),
    y: clampUnit((clientY - rect.top - offY) / renderH, 0.5)
  };
}

export function formatMediaTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function createDefaultLaserState() {
  return {
    enabled: false,
    active: false,
    x: 0.5,
    y: 0.5
  };
}

export function allocateWebDeckKey(state, targetSlot, url) {
  const otherSlot = targetSlot === 'pgm' ? state.pvw : state.pgm;
  for (const key of ['webA', 'webB']) {
    if (state.webDecks?.[key]?.url === url && otherSlot?.webDeckKey !== key) {
      return key;
    }
  }
  return otherSlot?.webDeckKey === 'webA' ? 'webB' : 'webA';
}

export async function loadWebDeckIntoSlot({ state, slotName, slotObj, item, onEffect }) {
  const webDeckKey = allocateWebDeckKey(state, slotName, item.source);
  slotObj.webDeckKey = webDeckKey;
  if (!onEffect) return;
  const webInfo = await onEffect({
    type: 'WEB_OPEN',
    deckKey: webDeckKey,
    slot: slotName,
    url: item.source,
    zoomFactor: slotObj.zoomFactor,
    muted: slotName !== 'pgm',
    meta: slotObj.meta
  });
  if (webInfo && state.webDecks?.[webDeckKey]) {
    state.webDecks[webDeckKey] = { ...state.webDecks[webDeckKey], ...webInfo, url: item.source };
  }
}

export async function handleInteractCommand({ cmd, payload, state, onEffect }) {
  switch (cmd) {
    case 'PPT_CLICK': {
      const target = state[payload.slot];
      if (!target || target.type !== 'ppt' || !target.pptDeckKey) {
        return {
          handled: true,
          error: { ok: false, code: 'NOT_A_PPT_SLOT', error: `Slot "${payload.slot}" is not running a PPT deck`, stateRev: state.stateRev }
        };
      }
      const x = clampUnit(payload.x, 0.5);
      const y = clampUnit(payload.y, 0.5);
      let pptInfo = null;
      if (onEffect) {
        pptInfo = await onEffect({ type: 'PPT_CLICK', deckKey: target.pptDeckKey, x, y });
        if (pptInfo) {
          state.pptDecks[target.pptDeckKey] = { ...state.pptDecks[target.pptDeckKey], ...pptInfo };
        }
      }
      const d = state.pptDecks[target.pptDeckKey];
      for (const sName of ['pvw', 'pgm']) {
        if (state[sName].pptDeckKey === target.pptDeckKey) {
          state[sName].slideIndex = d.slideIndex;
          state[sName].slideCount = d.slideCount;
          state[sName].clickIndex = d.clickIndex;
          state[sName].clickCount = d.clickCount;
        }
      }
      return {
        handled: true,
        result: {
          deckKey: target.pptDeckKey,
          x,
          y,
          slideIndex: d.slideIndex,
          clickIndex: d.clickIndex,
          hit: Boolean(pptInfo?.hit),
          kind: pptInfo?.kind || 'blank',
          macroName: pptInfo?.macroName || '',
          macroActive: Boolean(pptInfo?.macroActive)
        }
      };
    }

    case 'PPT_GET_TEXTS': {
      const target = state[payload.slot];
      if (!target || target.type !== 'ppt' || !target.pptDeckKey) {
        return { handled: true, error: { ok: false, code: 'NOT_A_PPT_SLOT', error: `Slot "${payload.slot}" is not running a PPT deck`, stateRev: state.stateRev } };
      }
      const slide = payload.slide || target.slideIndex || 1;
      const out = onEffect ? await onEffect({ type: 'PPT_GET_TEXTS', deckKey: target.pptDeckKey, slide }) : { slide, items: [] };
      return { handled: true, result: { deckKey: target.pptDeckKey, slide: out?.slide || slide, items: out?.items || [] } };
    }

    case 'PPT_SET_TEXT': {
      const target = state[payload.slot];
      if (!target || target.type !== 'ppt' || !target.pptDeckKey) {
        return { handled: true, error: { ok: false, code: 'NOT_A_PPT_SLOT', error: `Slot "${payload.slot}" is not running a PPT deck`, stateRev: state.stateRev } };
      }
      const slide = payload.slide || target.slideIndex || 1;
      const out = onEffect
        ? await onEffect({ type: 'PPT_SET_TEXT', deckKey: target.pptDeckKey, slide, shapeIndex: payload.shapeIndex, text: payload.text })
        : { updated: true, slide, shapeIndex: payload.shapeIndex, text: payload.text };
      return { handled: true, result: { deckKey: target.pptDeckKey, ...out } };
    }

    case 'PPT_GET_THUMBS': {
      const target = state[payload.slot];
      if (!target || target.type !== 'ppt' || !target.pptDeckKey) {
        return { handled: true, error: { ok: false, code: 'NOT_A_PPT_SLOT', error: `Slot "${payload.slot}" is not running a PPT deck`, stateRev: state.stateRev } };
      }
      const out = onEffect
        ? await onEffect({ type: 'PPT_GET_THUMBS', deckKey: target.pptDeckKey, force: Boolean(payload.force) })
        : { slideCount: target.slideCount || 0, thumbs: [] };
      return { handled: true, result: { deckKey: target.pptDeckKey, slideCount: out?.slideCount || target.slideCount || 0, thumbs: out?.thumbs || [] } };
    }

    case 'PPT_OPEN_NATIVE': {
      const target = state[payload.slot];
      if (!target || target.type !== 'ppt' || !target.pptDeckKey) {
        return { handled: true, error: { ok: false, code: 'NOT_A_PPT_SLOT', error: `Slot "${payload.slot}" is not running a PPT deck`, stateRev: state.stateRev } };
      }
      const slide = payload.slide || target.slideIndex || 1;
      const out = onEffect ? await onEffect({ type: 'PPT_OPEN_NATIVE', deckKey: target.pptDeckKey, slide }) : { opened: true, slide };
      return { handled: true, result: { deckKey: target.pptDeckKey, ...out } };
    }

    case 'UI_LAYOUT_SET': {
      state.layout = applyUiLayoutCommand(state.layout, payload);
      if (onEffect) {
        await onEffect({ type: 'UI_LAYOUT_PERSIST', layout: structuredClone(state.layout) });
      }
      return { handled: true, result: { layout: structuredClone(state.layout) } };
    }

    case 'LASER_SET': {
      const prev = state.laser || createDefaultLaserState();
      const enabled = typeof payload.enabled === 'boolean' ? payload.enabled : prev.enabled;
      const active = enabled
        ? (typeof payload.active === 'boolean' ? payload.active : prev.active)
        : false;
      const x = payload.x !== undefined ? clampUnit(payload.x, prev.x) : prev.x;
      const y = payload.y !== undefined ? clampUnit(payload.y, prev.y) : prev.y;
      state.laser = { enabled, active, x, y };
      return { handled: true, result: { laser: { ...state.laser } } };
    }

    case 'WEB_INTERACT': {
      const target = state[payload.slot];
      if (!target || target.type !== 'web' || !target.webDeckKey) {
        return {
          handled: true,
          error: { ok: false, code: 'NOT_A_WEB_SLOT', error: `Slot "${payload.slot}" is not running a web deck`, stateRev: state.stateRev }
        };
      }
      const x = clampUnit(payload.x, 0.5);
      const y = clampUnit(payload.y, 0.5);
      const deltaY = Number.isFinite(Number(payload.deltaY)) ? Math.round(Number(payload.deltaY)) : 0;
      if (onEffect) {
        await onEffect({
          type: 'WEB_INTERACT',
          deckKey: target.webDeckKey,
          action: payload.action,
          x,
          y,
          deltaY
        });
      }
      return { handled: true, result: { deckKey: target.webDeckKey, action: payload.action, x, y, deltaY } };
    }

    default:
      return { handled: false };
  }
}
