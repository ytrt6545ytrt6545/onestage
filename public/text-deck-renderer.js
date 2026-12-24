/**
 * OneStage (壹舞台) — 字卡共用渲染器（舞台 PGM 與主控台 PVW/PGM 監看同源投影）
 * 以 1920×1080 基準畫布排版（與 0-DOM 分頁器同一把尺），再依容器寬度等比縮放。
 * UI = f(slot.textDeck)：僅讀取狀態，不含任何業務邏輯。
 */

import { TEXT_THEMES, CANVAS_BASE_WIDTH, CANVAS_BASE_HEIGHT } from '/core/text-deck-style.mjs';

function deckSignature(deck, bgUrl = '') {
  return [deck.id, deck.theme, deck.fontSize, deck.contentWidthPct, deck.lineHeight, deck.align, deck.displayMode,
    deck.currentPage, deck.currentSentence, deck.hasAudio, deck.text.length, deck.totalPages,
    deck.bgImageId || '', deck.bgDim !== false ? '1' : '0', bgUrl].join('|');
}

function fitScale(host) {
  const w = host.clientWidth || host.parentElement?.clientWidth || window.innerWidth;
  const canvas = host.firstElementChild;
  if (canvas) canvas.style.transform = `scale(${w / CANVAS_BASE_WIDTH})`;
}

function buildSentenceNode(text, deck, index, firstIndex, theme) {
  const el = document.createElement('div');
  el.className = 'td-sentence';
  el.textContent = text;
  el.style.marginTop = index === 0 ? '0px' : `${Math.round(deck.fontSize * 0.42)}px`;
  const globalIndex = firstIndex + index;
  const isCurrent = deck.hasAudio && globalIndex === deck.currentSentence;
  if (isCurrent) {
    el.classList.add('td-current');
    el.style.background = theme.highlightBg;
    el.style.color = theme.highlightColor;
  } else if (deck.hasAudio && deck.displayMode === 'focus') {
    el.style.opacity = String(theme.dimOpacity);
  }
  return el;
}

/** 將 deck 畫進 host（host 需為 position:relative/absolute 且 overflow:hidden）；回傳是否有重繪 */
export function renderTextDeck(host, deck, opts = {}) {
  if (!host || !deck) return false;
  const resolveUrl = typeof opts.mediaUrlFor === 'function' ? opts.mediaUrlFor : (p) => p;
  const bgUrl = deck.bgImagePath ? resolveUrl(deck.bgImagePath) : '';
  const sig = deckSignature(deck, bgUrl);
  if (host.dataset.tdSig === sig && host.firstElementChild) {
    fitScale(host);
    return false;
  }
  host.dataset.tdSig = sig;
  const theme = TEXT_THEMES[deck.theme] || TEXT_THEMES.dark;

  const canvas = document.createElement('div');
  canvas.className = 'td-canvas';
  canvas.style.cssText = `width:${CANVAS_BASE_WIDTH}px;height:${CANVAS_BASE_HEIGHT}px;background:${theme.bg};`;
  if (bgUrl) {
    canvas.style.backgroundImage = `url("${bgUrl.replace(/"/g, '%22')}")`;
    canvas.style.backgroundSize = 'cover';
    canvas.style.backgroundPosition = 'center';
    canvas.style.backgroundRepeat = 'no-repeat';
  }

  const card = document.createElement('div');
  card.className = 'td-card';
  card.style.width = `${deck.contentWidthPct}%`;
  card.style.background = theme.cardBg;
  card.style.color = theme.color;
  card.style.textAlign = deck.align;
  card.style.fontSize = `${deck.fontSize}px`;
  card.style.lineHeight = String(deck.lineHeight);

  const sentences = deck.pages[deck.currentPage] || [];
  const firstIndex = deck.pageFirstSentence[deck.currentPage] || 0;
  sentences.forEach((s, i) => card.appendChild(buildSentenceNode(s, deck, i, firstIndex, theme)));

  const badge = document.createElement('div');
  badge.className = 'td-page-badge';
  badge.textContent = `${deck.currentPage + 1} / ${deck.totalPages}`;
  badge.style.color = theme.color;

  if (bgUrl && deck.bgDim !== false) {
    const dim = document.createElement('div');
    dim.className = 'td-bg-dim';
    canvas.append(dim, card, badge);
  } else {
    canvas.append(card, badge);
  }
  host.replaceChildren(canvas);
  fitScale(host);
  if (!host._tdObserver && typeof ResizeObserver !== 'undefined') {
    host._tdObserver = new ResizeObserver(() => fitScale(host));
    host._tdObserver.observe(host);
  }
  return true;
}

export function clearTextDeck(host) {
  if (!host || !host.dataset.tdSig) return;
  delete host.dataset.tdSig;
  host.replaceChildren();
}
