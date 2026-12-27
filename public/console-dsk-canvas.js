/**
 * OneStage (壹舞台) — 監視器內 DSK 自由拖曳、滾輪縮放、智慧磁吸線 ＋ 頂欄救命快撤膠囊
 * - 所有座標與縮放走 DSK_SET_TRANSFORM（與 AI 同源 CommandBus）。
 * - 命中 DSK 元素時攔截指標與滾輪事件，避免誤觸底層 PPT / PDF / 網頁翻頁。
 */

import { setIconText } from './console-icons.js';

const SNAP_PCTS = [4, 50, 96];
const SNAP_TOL = 1.6;

export function snapPctValue(val, bypass = false) {
  const clamped = Math.max(2, Math.min(98, val));
  if (bypass) return { value: Math.round(clamped * 10) / 10, snapped: null };
  for (const s of SNAP_PCTS) {
    if (Math.abs(clamped - s) <= SNAP_TOL) return { value: s, snapped: s };
  }
  return { value: Math.round(clamped * 10) / 10, snapped: null };
}

function fmtShortRemain(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

export function createDskCanvasController({ getState, sendCmd }) {
  const pvwRoot = document.getElementById('pvw-dsk-preview');
  const pgmRoot = document.getElementById('pgm-dsk-preview');
  const roots = [
    { el: pvwRoot, isPvw: true },
    { el: pgmRoot, isPvw: false }
  ].filter((r) => r.el);
  const pillBox = document.getElementById('pgm-dsk-quick-pills');
  let drag = null;
  let lastSendAt = 0;
  let pruneInFlight = false;

  const guidesMap = new Map();
  for (const { el } of roots) {
    const guideV = document.createElement('div');
    guideV.className = 'dsk-snap-guide is-v';
    guideV.hidden = true;
    const guideH = document.createElement('div');
    guideH.className = 'dsk-snap-guide is-h';
    guideH.hidden = true;
    el.append(guideV, guideH);
    guidesMap.set(el, { guideV, guideH });
    // 為每個 DSK 圖層加上右下角縮放控制點（拖曳拉角即可改大小）
    el.querySelectorAll('[data-dsk-ch]').forEach((item) => {
      if (item.querySelector('.dsk-resize-handle')) return;
      const h = document.createElement('div');
      h.className = 'dsk-resize-handle';
      h.title = '拖曳調整大小（或滑鼠滾輪微調）';
      item.appendChild(h);
    });
  }

  function showGuides(rootEl, sx, sy) {
    const g = guidesMap.get(rootEl);
    if (!g) return;
    g.guideV.hidden = sx === null;
    if (sx !== null) g.guideV.style.left = `${sx}%`;
    g.guideH.hidden = sy === null;
    if (sy !== null) g.guideH.style.top = `${sy}%`;
  }

  function getChannelLayer(ch) {
    const dsk = getState()?.dsk;
    if (!dsk) return null;
    return ch === 'dsk1' ? dsk.card : ch === 'dsk2' ? dsk.badge : ch === 'clk' ? dsk.clock : dsk.countdown;
  }

  function canEditRoot(isPvw) {
    if (isPvw) return true;
    const dskPane = document.getElementById('tab-dsk');
    const isDskTab = Boolean(dskPane && !dskPane.hidden);
    const pgmBtn = document.getElementById('btn-pgm-interact');
    const pgmUnlocked = Boolean(pgmBtn?.classList.contains('btn-active-green'));
    return isDskTab || pgmUnlocked;
  }

  function syncPointerMode() {
    for (const { el, isPvw } of roots) {
      el.classList.toggle('is-dsk-editable', canEditRoot(isPvw));
    }
  }

  function emitTransform(ch, posX, posY, scale, force = false) {
    const now = performance.now();
    if (!force && now - lastSendAt < 32) return;
    lastSendAt = now;
    sendCmd({ cmd: 'DSK_SET_TRANSFORM', channel: ch, posX, posY, scale });
  }

  for (const { el: rootEl, isPvw } of roots) {
    rootEl.addEventListener('pointerdown', (ev) => {
      if (!canEditRoot(isPvw)) return;
      const target = ev.target.closest('[data-dsk-ch]');
      if (!target) return;
      const ch = target.dataset.dskCh;
      const layer = getChannelLayer(ch);
      if (!layer || layer.layout === 'hero') return;
      ev.preventDefault();
      ev.stopPropagation();
      const rect = rootEl.getBoundingClientRect();
      const isResize = Boolean(ev.target.closest('.dsk-resize-handle'));
      const itemRect = target.getBoundingClientRect();
      drag = {
        mode: isResize ? 'resize' : 'move',
        ch, rect, rootEl,
        startX: ev.clientX, startY: ev.clientY,
        startScale: layer.scale ?? 1,
        baseDiag: Math.max(40, Math.hypot(itemRect.width, itemRect.height)),
        scale: layer.scale ?? 1,
        lastX: layer.posX ?? 50,
        lastY: layer.posY ?? 50,
        el: target
      };
      target.setPointerCapture?.(ev.pointerId);
    });

    rootEl.addEventListener('wheel', (ev) => {
      if (!canEditRoot(isPvw)) return;
      const target = ev.target.closest('[data-dsk-ch]');
      if (!target) return;
      const ch = target.dataset.dskCh;
      const layer = getChannelLayer(ch);
      if (!layer || layer.layout === 'hero') return;
      ev.preventDefault();
      ev.stopPropagation();
      const cur = typeof layer.scale === 'number' ? layer.scale : 1;
      const next = Math.round(Math.max(0.5, Math.min(2.5, cur + (ev.deltaY < 0 ? 0.05 : -0.05))) * 100) / 100;
      target.style.scale = '';
      target.style.setProperty('--dsk-s', String(next));
      target.style.transform = `translate(-50%, -50%) scale(${next})`;
      emitTransform(ch, layer.posX ?? 50, layer.posY ?? 50, next, true);
    }, { passive: false });
  }

  window.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    if (drag.mode === 'resize') {
      const delta = ((ev.clientX - drag.startX) + (ev.clientY - drag.startY)) / Math.max(60, drag.baseDiag);
      const next = Math.round(Math.max(0.5, Math.min(2.5, drag.startScale * (1 + delta * 1.4))) * 100) / 100;
      drag.scale = next;
      drag.el.style.scale = '';
      drag.el.style.setProperty('--dsk-s', String(next));
      drag.el.style.transform = `translate(-50%, -50%) scale(${next})`;
      emitTransform(drag.ch, drag.lastX, drag.lastY, next, false);
      return;
    }
    const rawX = ((ev.clientX - drag.rect.left) / Math.max(1, drag.rect.width)) * 100;
    const rawY = ((ev.clientY - drag.rect.top) / Math.max(1, drag.rect.height)) * 100;
    const sx = snapPctValue(rawX, ev.altKey);
    const sy = snapPctValue(rawY, ev.altKey);
    drag.lastX = sx.value;
    drag.lastY = sy.value;
    drag.el.style.left = `${sx.value}%`;
    drag.el.style.top = `${sy.value}%`;
    drag.el.style.right = 'auto';
    drag.el.style.bottom = 'auto';
    drag.el.style.scale = '';
    drag.el.style.transform = `translate(-50%, -50%) scale(${drag.scale})`;
    showGuides(drag.rootEl, sx.snapped, sy.snapped);
    emitTransform(drag.ch, sx.value, sy.value, drag.scale, false);
  });

  window.addEventListener('pointerup', () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    showGuides(d.rootEl, null, null);
    emitTransform(d.ch, d.lastX, d.lastY, d.scale, true);
  });

  function renderQuickPills(state) {
    if (!pillBox || !state?.dsk) return;
    const dsk = state.dsk;
    const active = [];
    if (dsk.card?.visible) active.push({ label: 'DSK1', icon: '', off: () => sendCmd({ cmd: 'DSK_SET_CARD', channel: 'dsk1', visible: false }) });
    if (dsk.badge?.visible) active.push({ label: 'DSK2', icon: '', off: () => sendCmd({ cmd: 'DSK_SET_CARD', channel: 'dsk2', visible: false }) });
    if (dsk.clock?.visible) active.push({ label: '時間', icon: 'clock', off: () => sendCmd({ cmd: 'DSK_SET_CLOCK', visible: false }) });
    if (dsk.countdown?.visible) {
      const rem = dsk.countdown.paused ? (dsk.countdown.pausedRemainMs || 0) : Math.max(0, (dsk.countdown.endAtMs || 0) - Date.now());
      active.push({ label: fmtShortRemain(rem), icon: 'clock', off: () => sendCmd({ cmd: 'DSK_SET_COUNTDOWN', visible: false }) });
    }
    pillBox.replaceChildren();
    pillBox.hidden = active.length === 0;
    for (const item of active) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dsk-quick-pill';
      setIconText(b, item.icon, item.label, { suffixIcon: 'x', ariaLabel: `立即撤下 ${item.label}` });
      b.title = `立即撤下 ${item.label}`;
      b.onclick = item.off;
      pillBox.appendChild(b);
    }
    if (active.length >= 2) {
      const all = document.createElement('button');
      all.type = 'button';
      all.className = 'dsk-quick-pill is-all-off';
      all.textContent = '全撤';
      all.onclick = () => sendCmd({ cmd: 'DSK_ALL_OFF' });
      pillBox.appendChild(all);
    }
  }

  function tickPruneIfNeeded(state) {
    const cd = state?.dsk?.countdown;
    if (!cd || !cd.visible || cd.paused || !cd.autoHideOnExpire || !(cd.endAtMs > 0)) return;
    if (Date.now() - cd.endAtMs < 3000 || pruneInFlight) return;
    pruneInFlight = true;
    Promise.resolve(sendCmd({ cmd: 'DSK_TICK_PRUNE' })).finally(() => { pruneInFlight = false; });
  }

  return {
    render(state) {
      syncPointerMode();
      renderQuickPills(state);
    },
    tick(state) {
      syncPointerMode();
      renderQuickPills(state);
      tickPruneIfNeeded(state);
    }
  };
}
