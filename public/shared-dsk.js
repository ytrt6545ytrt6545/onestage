/**
 * OneStage (壹舞台) — 單一共享純 Web + SVG DSK 疊加渲染模組 (Stage 與 Console 監視器 100% 同源)
 * 增量更新 DOM 屬性與文字，絕不執行 innerHTML = '' 拆建節點，徹底根除 CUT 時疊加層閃爍！
 */

import {
  OVERLAY_AUTO_HIDE_DELAY_MS,
  buildCustomShadowCss,
  normalizeThemeId,
  resolveFontCssFamily,
  ringFraction
} from '/core/overlay-design.mjs';
import { applyKeyModeToRgbaBuffer } from '/core/dsk-keying.mjs';

const RING_CIRCUMFERENCE = 2 * Math.PI * 52; // 326.7256

export function mountDskElements(container) {
  container.innerHTML = `
    <div class="dsk-clock dsk-timed" data-dsk-ch="clk" data-layout="box" data-theme="dark-glass" data-pos="top-right" hidden>
      <div class="dsk-heading" hidden></div>
      <div class="dsk-clock-row" style="display:flex;align-items:center;gap:0.55em;">
        <span class="dsk-clock-dot"></span>
        <span class="dsk-clock-time dsk-main-val">--:--</span>
      </div>
    </div>
    <div class="dsk-countdown dsk-timed" data-dsk-ch="tmr" data-layout="box" data-theme="dark-glass" hidden>
      <svg class="dsk-ring-svg is-hidden" viewBox="0 0 120 120">
        <circle class="dsk-ring-bg" cx="60" cy="60" r="52"></circle>
        <circle class="dsk-ring-fg" cx="60" cy="60" r="52"></circle>
      </svg>
      <div class="dsk-heading dsk-cd-heading" hidden></div>
      <span class="dsk-cd-label">倒數計時</span>
      <span class="dsk-cd-value dsk-main-val">05:00</span>
    </div>
    <div class="dsk-card" data-dsk-ch="dsk1" data-theme="dark-glass" hidden>
      <div class="dsk-card-accent"></div>
      <div class="dsk-card-body">
        <div class="dsk-card-title"></div>
        <div class="dsk-card-subtitle"></div>
      </div>
      <canvas class="dsk-key-canvas" hidden></canvas>
    </div>
    <div class="dsk-card dsk-badge" data-dsk-ch="dsk2" data-theme="dark-glass" hidden>
      <div class="dsk-card-accent"></div>
      <div class="dsk-card-body">
        <div class="dsk-card-title"></div>
        <div class="dsk-card-subtitle"></div>
      </div>
      <canvas class="dsk-key-canvas" hidden></canvas>
    </div>
  `;

  return {
    clockEl: container.querySelector('.dsk-clock'),
    clockDotEl: container.querySelector('.dsk-clock-dot'),
    clockHeadingEl: container.querySelector('.dsk-clock .dsk-heading'),
    clockTimeEl: container.querySelector('.dsk-clock-time'),
    cdEl: container.querySelector('.dsk-countdown'),
    cdRingSvg: container.querySelector('.dsk-ring-svg'),
    cdRingFg: container.querySelector('.dsk-ring-fg'),
    cdHeadingEl: container.querySelector('.dsk-cd-heading'),
    cdLabelEl: container.querySelector('.dsk-cd-label'),
    cdValueEl: container.querySelector('.dsk-cd-value'),
    cardEl: container.querySelector('.dsk-card:not(.dsk-badge)'),
    cardTitleEl: container.querySelector('.dsk-card:not(.dsk-badge) .dsk-card-title'),
    cardSubEl: container.querySelector('.dsk-card:not(.dsk-badge) .dsk-card-subtitle'),
    badgeEl: container.querySelector('.dsk-badge'),
    badgeTitleEl: container.querySelector('.dsk-badge .dsk-card-title'),
    badgeSubEl: container.querySelector('.dsk-badge .dsk-card-subtitle')
  };
}

// ── T-05：自訂字型（@font-face 以 FontFace API 動態掛載，舞台與主控台各自載入，免重啟）──
const loadedUserFonts = new Set();
export function ensureUserFonts(assets) {
  for (const f of assets?.fonts || []) {
    const key = `${f.cssFamily}|${f.url}`;
    if (loadedUserFonts.has(key) || typeof FontFace === 'undefined') continue;
    loadedUserFonts.add(key);
    new FontFace(f.cssFamily, `url("${f.url}")`).load()
      .then((face) => document.fonts.add(face))
      .catch(() => loadedUserFonts.delete(key));
  }
}

// 內建背景走 CSS data-backdrop；自訂背景圖（img:*）統一標成 data-backdrop="image" 並以 inline background-image 帶入
function applyBackdrop(el, layout, backdropId, assets) {
  const showBd = layout !== 'box' && layout !== 'bare';
  const img = backdropId && showBd ? (assets?.backdrops || []).find((b) => b.id === backdropId) : null;
  if (img) {
    el.dataset.backdrop = 'image';
    const css = `url("${img.url}")`;
    if (el.style.backgroundImage !== css) el.style.backgroundImage = css;
  } else {
    el.style.backgroundImage = '';
    if (backdropId && showBd && !backdropId.startsWith('img:')) el.dataset.backdrop = backdropId;
    else el.removeAttribute('data-backdrop');
  }
}

const WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六'];

function formatClock(nowMs, fmt = 'HH:mm:ss', showDate = false) {
  const d = new Date(nowMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const timeStr = fmt === 'HH:mm' ? `${hh}:${mm}` : `${hh}:${mm}:${ss}`;
  if (!showDate) return timeStr;
  return `${d.getMonth() + 1}/${d.getDate()} (${WEEKDAYS_ZH[d.getDay()]}) ${timeStr}`;
}

function applyFreeTransform(el, layer, isHero = false) {
  if (!el || !layer || isHero) {
    if (el) {
      delete el.dataset.freePos;
      el.style.left = '';
      el.style.top = '';
      el.style.right = '';
      el.style.bottom = '';
      el.style.transform = '';
      el.style.scale = '';
      el.style.setProperty('--dsk-s', '1');
    }
    return;
  }
  const scale = typeof layer.scale === 'number' && Number.isFinite(layer.scale) ? layer.scale : 1;
  el.style.scale = '';
  el.style.setProperty('--dsk-s', String(scale));
  const hasPos = typeof layer.posX === 'number' && typeof layer.posY === 'number';
  if (hasPos) {
    el.dataset.freePos = '1';
    el.style.left = `${layer.posX}%`;
    el.style.top = `${layer.posY}%`;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.transform = scale === 1 ? 'translate(-50%, -50%)' : `translate(-50%, -50%) scale(${scale})`;
  } else {
    delete el.dataset.freePos;
    el.style.left = '';
    el.style.top = '';
    el.style.right = '';
    el.style.bottom = '';
    el.style.transform = scale === 1 ? '' : `scale(${scale})`;
  }
}

function formatRemain(remainMs) {
  const totalSec = Math.ceil(remainMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
}

function applyAutoFade(el, visible, fadeMs = 0) {
  if (!el) return;
  const ms = Number(fadeMs) > 0 ? Math.min(2000, Number(fadeMs)) : 0;
  clearTimeout(el._dskFadeTimer);
  if (visible) {
    const wasHidden = el.hidden;
    el.hidden = false;
    el.style.transition = ms ? `opacity ${ms}ms ease` : '';
    if (ms && wasHidden) {
      el.style.opacity = '0';
      requestAnimationFrame(() => { el.style.opacity = '1'; });
    } else {
      el.style.opacity = '1';
    }
  } else if (ms && !el.hidden) {
    el.style.transition = `opacity ${ms}ms ease`;
    el.style.opacity = '0';
    el._dskFadeTimer = setTimeout(() => { el.hidden = true; el.style.opacity = ''; }, ms);
  } else {
    el.hidden = true;
    el.style.transition = '';
    el.style.opacity = '';
  }
}

export function buildPvwDskPreviewState(dsk) {
  if (!dsk) return dsk;
  const flip = (layer) => (layer && layer.tie ? { ...layer, visible: !layer.visible } : layer);
  return {
    ...dsk,
    card: flip(dsk.card),
    badge: flip(dsk.badge),
    clock: flip(dsk.clock),
    countdown: flip(dsk.countdown)
  };
}

function applyTextColor(el, textColor) {
  if (!el) return;
  const c = String(textColor || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(c)) {
    el.style.setProperty('--dsk-fg', c);
    el.style.setProperty('--dsk-sub', `${c}cc`);
  } else {
    el.style.removeProperty('--dsk-fg');
    el.style.removeProperty('--dsk-sub');
  }
}

function applyShadowStyle(el, layer) {
  if (!el || !layer) return;
  const st = layer.shadowStyle === 'glow' ? 'custom' : (layer.shadowStyle || 'soft');
  el.dataset.shadow = st;
  if (st === 'custom') {
    const { textShadow, boxShadow } = buildCustomShadowCss(layer);
    el.style.setProperty('--dsk-custom-ts', textShadow);
    el.style.setProperty('--dsk-custom-bs', boxShadow);
  } else {
    el.style.removeProperty('--dsk-custom-ts');
    el.style.removeProperty('--dsk-custom-bs');
  }
}

export function updateDskElements(refs, dskState, nowMs = Date.now()) {
  if (!refs || !dskState) return;
  ensureUserFonts(dskState.assets);

  // 1. 現在時間角標 / 版面
  const clock = dskState.clock || {};
  applyAutoFade(refs.clockEl, Boolean(clock.visible), clock.fadeMs || 0);
  if (clock.visible) {
    const layout = clock.layout || 'box';
    refs.clockEl.dataset.layout = layout;
    refs.clockEl.dataset.theme = normalizeThemeId(clock.theme);
    applyShadowStyle(refs.clockEl, clock);
    applyTextColor(refs.clockEl, clock.textColor);
    refs.clockEl.dataset.pos = clock.position || 'top-right';
    applyBackdrop(refs.clockEl, layout, clock.backdrop, dskState.assets);

    const isCompact = layout === 'box' || layout === 'bare';
    refs.clockDotEl.hidden = layout !== 'box';
    const showHeading = !isCompact && Boolean(clock.heading);
    refs.clockHeadingEl.hidden = !showHeading;
    if (showHeading && refs.clockHeadingEl.textContent !== clock.heading) {
      refs.clockHeadingEl.textContent = clock.heading;
    }
    refs.clockTimeEl.style.fontFamily = resolveFontCssFamily(clock.fontId, false);
    refs.clockHeadingEl.style.fontFamily = resolveFontCssFamily(clock.fontId, true);

    const txt = formatClock(nowMs, clock.clockFormat || 'HH:mm', Boolean(clock.showDate));
    if (refs.clockTimeEl.textContent !== txt) refs.clockTimeEl.textContent = txt;
    applyFreeTransform(refs.clockEl, clock, layout === 'hero');
  }

  // 2. 倒數計時器（支援 SVG 環形、全螢幕 Hero、歸零 3 秒自動撤下）
  const cd = dskState.countdown || {};
  const endAt = cd.endAtMs || 0;
  const expiredMs = endAt > 0 ? nowMs - endAt : 0;
  const autoHidden = Boolean(cd.visible && cd.autoHideOnExpire && expiredMs >= OVERLAY_AUTO_HIDE_DELAY_MS);
  const cdShow = Boolean(cd.visible && !autoHidden);
  applyAutoFade(refs.cdEl, cdShow, cd.fadeMs || 0);

  if (cdShow) {
    const layout = cd.layout || 'box';
    refs.cdEl.dataset.layout = layout;
    refs.cdEl.dataset.theme = normalizeThemeId(cd.theme);
    applyShadowStyle(refs.cdEl, cd);
    applyTextColor(refs.cdEl, cd.textColor);
    applyBackdrop(refs.cdEl, layout, cd.backdrop, dskState.assets);

    refs.cdRingSvg.classList.toggle('is-hidden', layout !== 'ring');
    const isCompact = layout === 'box' || layout === 'bare';
    const headingTxt = cd.heading || cd.label || '倒數計時';
    const showHeading = !isCompact && Boolean(headingTxt);
    refs.cdHeadingEl.hidden = !showHeading;
    if (showHeading && refs.cdHeadingEl.textContent !== headingTxt) {
      refs.cdHeadingEl.textContent = headingTxt;
    }
    refs.cdLabelEl.hidden = !isCompact;
    const lbl = cd.label || '倒數計時';
    if (refs.cdLabelEl.textContent !== lbl) refs.cdLabelEl.textContent = lbl;

    refs.cdValueEl.style.fontFamily = resolveFontCssFamily(cd.fontId, false);
    refs.cdHeadingEl.style.fontFamily = resolveFontCssFamily(cd.fontId, true);
    refs.cdLabelEl.style.fontFamily = resolveFontCssFamily(cd.fontId, true);

    const remainMs = cd.paused ? Math.max(0, cd.pausedRemainMs || 0) : Math.max(0, endAt - nowMs);
    const totalMs = Math.max(1000, (cd.endAtMs || 0) - (cd.startedAtMs || 0) || (cd.durationSec || 300) * 1000);
    if (layout === 'ring') {
      const frac = ringFraction(remainMs, totalMs);
      // 保留明顯進度感，同時在滿載時呈現明顯圓環弧度
      const dashOffset = RING_CIRCUMFERENCE * (1 - frac);
      refs.cdRingFg.style.strokeDasharray = `${RING_CIRCUMFERENCE.toFixed(2)}`;
      refs.cdRingFg.style.strokeDashoffset = `${dashOffset.toFixed(2)}`;
    }

    let valTxt;
    if (remainMs <= 0) {
      valTxt = cd.expiredText || '時間到';
      refs.cdEl.dataset.expired = '1';
      refs.cdValueEl.style.fontFamily = resolveFontCssFamily(cd.fontId, true);
    } else {
      refs.cdEl.dataset.expired = '0';
      valTxt = formatRemain(remainMs);
    }
    if (refs.cdValueEl.textContent !== valTxt) refs.cdValueEl.textContent = valTxt;
    applyFreeTransform(refs.cdEl, cd, layout === 'hero');
  }

  const renderKeyedCanvas = (canvas, src, keyMode) => {
    if (!canvas || !src) return;
    const sig = `${src}|${keyMode || 'alpha'}`;
    if (canvas.dataset.keySig === sig) return;
    canvas.dataset.keySig = sig;
    const url = /^https?:\/\//i.test(src) || src.startsWith('/') ? src : `/media?path=${encodeURIComponent(src)}`;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      canvas.width = img.naturalWidth || 1;
      canvas.height = img.naturalHeight || 1;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      if (keyMode && keyMode !== 'alpha') {
        const id = ctx.getImageData(0, 0, canvas.width, canvas.height);
        applyKeyModeToRgbaBuffer(id.data, keyMode);
        ctx.putImageData(id, 0, 0);
      }
    };
    img.src = url;
  };

  // 3. DSK 1 下三分之一標題字卡 & DSK 2 左上角標（獨立雙層，支援打字／圖片／PPT 去背）
  const renderCardLayer = (layer, el, titleEl, subEl, isBadge) => {
    if (!el) return;
    applyAutoFade(el, Boolean(layer?.visible), layer?.fadeMs || 0);
    if (!layer?.visible) return;
    const accent = el.querySelector('.dsk-card-accent');
    const body = el.querySelector('.dsk-card-body');
    const canvas = el.querySelector('.dsk-key-canvas');
    const isMedia = (layer.sourceType === 'image' || layer.sourceType === 'ppt') && Boolean(layer.sourcePath);
    if (accent) accent.hidden = isMedia;
    if (body) body.hidden = isMedia;
    if (canvas) canvas.hidden = !isMedia;
    if (isMedia && canvas) {
      el.dataset.mediaMode = '1';
      el.style.background = 'transparent';
      el.style.border = 'none';
      el.style.boxShadow = 'none';
      renderKeyedCanvas(canvas, layer.sourcePath, layer.keyMode || 'alpha');
    } else {
      delete el.dataset.mediaMode;
      el.style.background = '';
      el.style.border = '';
      el.style.boxShadow = '';
    }
    const theme = normalizeThemeId(layer.theme);
    if (el.dataset.theme !== theme) el.dataset.theme = theme;
    applyShadowStyle(el, layer);
    applyTextColor(el, layer.textColor);
    el.style.fontFamily = resolveFontCssFamily(layer.fontId, true);
    if (layer.align) el.style.textAlign = layer.align;
    if (isBadge) {
      applyFreeTransform(el, layer, false);
    } else {
      const s = typeof layer.scale === 'number' && Number.isFinite(layer.scale) ? layer.scale : 1;
      el.style.scale = '';
      el.style.setProperty('--dsk-s', String(s));
      if (layer.posX !== undefined && layer.posY !== undefined && (layer.posX !== 50 || layer.posY !== 86)) {
        el.style.left = `${layer.posX}%`;
        el.style.top = `${layer.posY}%`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.width = '88%';
        el.style.transform = s === 1 ? 'translate(-50%, -50%)' : `translate(-50%, -50%) scale(${s})`;
      } else {
        el.style.transform = s === 1 ? '' : `scale(${s})`;
      }
    }
    if (titleEl.textContent !== (layer.title || '')) titleEl.textContent = layer.title || '';
    const sub = layer.subtitle || '';
    subEl.hidden = !sub;
    if (subEl.textContent !== sub) subEl.textContent = sub;
  };
  renderCardLayer(dskState.card, refs.cardEl, refs.cardTitleEl, refs.cardSubEl, false);
  renderCardLayer(dskState.badge, refs.badgeEl, refs.badgeTitleEl, refs.badgeSubEl, true);
}
