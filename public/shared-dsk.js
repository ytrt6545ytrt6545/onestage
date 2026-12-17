/**
 * OneStage (壹舞台) — 單一共享純 Web + SVG DSK 疊加渲染模組 (Stage 與 Console 監視器 100% 同源)
 * 增量更新 DOM 屬性與文字，絕不執行 innerHTML = '' 拆建節點，徹底根除 CUT 時疊加層閃爍！
 */

import {
  OVERLAY_AUTO_HIDE_DELAY_MS,
  normalizeThemeId,
  resolveFontCssFamily,
  ringFraction
} from '/core/overlay-design.mjs';

const RING_CIRCUMFERENCE = 2 * Math.PI * 52; // 326.7256

export function mountDskElements(container) {
  container.innerHTML = `
    <div class="dsk-clock dsk-timed" data-layout="box" data-theme="dark-glass" data-pos="top-right" hidden>
      <div class="dsk-heading" hidden></div>
      <div class="dsk-clock-row" style="display:flex;align-items:center;gap:0.55em;">
        <span class="dsk-clock-dot"></span>
        <span class="dsk-clock-time dsk-main-val">--:--:--</span>
      </div>
    </div>
    <div class="dsk-countdown dsk-timed" data-layout="box" data-theme="dark-glass" hidden>
      <svg class="dsk-ring-svg is-hidden" viewBox="0 0 120 120">
        <circle class="dsk-ring-bg" cx="60" cy="60" r="52"></circle>
        <circle class="dsk-ring-fg" cx="60" cy="60" r="52"></circle>
      </svg>
      <div class="dsk-heading dsk-cd-heading" hidden></div>
      <span class="dsk-cd-label">倒數計時</span>
      <span class="dsk-cd-value dsk-main-val">05:00</span>
    </div>
    <div class="dsk-card" data-theme="dark-glass" hidden>
      <div class="dsk-card-accent"></div>
      <div class="dsk-card-body">
        <div class="dsk-card-title"></div>
        <div class="dsk-card-subtitle"></div>
      </div>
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
    cardEl: container.querySelector('.dsk-card'),
    cardTitleEl: container.querySelector('.dsk-card-title'),
    cardSubEl: container.querySelector('.dsk-card-subtitle')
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
  const img = backdropId && layout !== 'box' ? (assets?.backdrops || []).find((b) => b.id === backdropId) : null;
  if (img) {
    el.dataset.backdrop = 'image';
    const css = `url("${img.url}")`;
    if (el.style.backgroundImage !== css) el.style.backgroundImage = css;
  } else {
    el.style.backgroundImage = '';
    if (backdropId && layout !== 'box' && !backdropId.startsWith('img:')) el.dataset.backdrop = backdropId;
    else el.removeAttribute('data-backdrop');
  }
}

function formatClock(nowMs) {
  const d = new Date(nowMs);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((v) => String(v).padStart(2, '0')).join(':');
}

function formatRemain(remainMs) {
  const totalSec = Math.ceil(remainMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
}

export function updateDskElements(refs, dskState, nowMs = Date.now()) {
  if (!refs || !dskState) return;
  ensureUserFonts(dskState.assets);

  // 1. 現在時間角標 / 版面
  const clock = dskState.clock || {};
  refs.clockEl.hidden = !clock.visible;
  if (clock.visible) {
    const layout = clock.layout || 'box';
    refs.clockEl.dataset.layout = layout;
    refs.clockEl.dataset.theme = normalizeThemeId(clock.theme);
    refs.clockEl.dataset.pos = clock.position || 'top-right';
    applyBackdrop(refs.clockEl, layout, clock.backdrop, dskState.assets);

    refs.clockDotEl.hidden = layout !== 'box';
    const showHeading = layout !== 'box' && Boolean(clock.heading);
    refs.clockHeadingEl.hidden = !showHeading;
    if (showHeading && refs.clockHeadingEl.textContent !== clock.heading) {
      refs.clockHeadingEl.textContent = clock.heading;
    }
    refs.clockTimeEl.style.fontFamily = resolveFontCssFamily(clock.fontId, false);
    refs.clockHeadingEl.style.fontFamily = resolveFontCssFamily(clock.fontId, true);

    const txt = formatClock(nowMs);
    if (refs.clockTimeEl.textContent !== txt) refs.clockTimeEl.textContent = txt;
  }

  // 2. 倒數計時器（支援 SVG 環形、全螢幕 Hero、歸零 3 秒自動撤下）
  const cd = dskState.countdown || {};
  const endAt = cd.endAtMs || 0;
  const expiredMs = endAt > 0 ? nowMs - endAt : 0;
  const autoHidden = Boolean(cd.visible && cd.autoHideOnExpire && expiredMs >= OVERLAY_AUTO_HIDE_DELAY_MS);
  refs.cdEl.hidden = !cd.visible || autoHidden;

  if (cd.visible && !autoHidden) {
    const layout = cd.layout || 'box';
    refs.cdEl.dataset.layout = layout;
    refs.cdEl.dataset.theme = normalizeThemeId(cd.theme);
    applyBackdrop(refs.cdEl, layout, cd.backdrop, dskState.assets);

    refs.cdRingSvg.classList.toggle('is-hidden', layout !== 'ring');
    const headingTxt = cd.heading || cd.label || '倒數計時';
    const showHeading = layout !== 'box' && Boolean(headingTxt);
    refs.cdHeadingEl.hidden = !showHeading;
    if (showHeading && refs.cdHeadingEl.textContent !== headingTxt) {
      refs.cdHeadingEl.textContent = headingTxt;
    }
    refs.cdLabelEl.hidden = layout !== 'box';
    const lbl = cd.label || '倒數計時';
    if (refs.cdLabelEl.textContent !== lbl) refs.cdLabelEl.textContent = lbl;

    refs.cdValueEl.style.fontFamily = resolveFontCssFamily(cd.fontId, false);
    refs.cdHeadingEl.style.fontFamily = resolveFontCssFamily(cd.fontId, true);
    refs.cdLabelEl.style.fontFamily = resolveFontCssFamily(cd.fontId, true);

    const remainMs = Math.max(0, endAt - nowMs);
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
  }

  // 3. 下三分之一標題字卡
  const card = dskState.card || {};
  refs.cardEl.hidden = !card.visible;
  if (card.visible) {
    const theme = normalizeThemeId(card.theme);
    if (refs.cardEl.dataset.theme !== theme) refs.cardEl.dataset.theme = theme;
    refs.cardEl.style.fontFamily = resolveFontCssFamily(card.fontId, true);
    if (refs.cardTitleEl.textContent !== (card.title || '')) {
      refs.cardTitleEl.textContent = card.title || '';
    }
    const sub = card.subtitle || '';
    refs.cardSubEl.hidden = !sub;
    if (refs.cardSubEl.textContent !== sub) {
      refs.cardSubEl.textContent = sub;
    }
  }
}
