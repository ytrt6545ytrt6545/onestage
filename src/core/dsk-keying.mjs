/**
 * OneStage (壹舞台) — 0-DOM DSK 圖片／PPT 去背引擎（1:1 移植自 ppt-stage-deck overlay-logic.mjs）
 * 支援：alpha（保留透明）/ luma-black（去黑底）/ luma-white（去白底）/ chroma-green（綠幕去背）
 */

export const DSK_KEY_MODES = Object.freeze(['alpha', 'luma-black', 'luma-white', 'chroma-green']);

export const DSK_KEY_LABELS = Object.freeze({
  alpha: '透明原圖',
  'luma-black': '去黑底',
  'luma-white': '去白底',
  'chroma-green': '綠幕去背'
});

export function normalizeKeyMode(mode) {
  return DSK_KEY_MODES.includes(mode) ? mode : 'alpha';
}

export function computeKeyedPixelRgba(r, g, b, a, keyMode = 'alpha') {
  const mode = normalizeKeyMode(keyMode);
  if (mode === 'alpha') {
    return a <= 2 ? [r, g, b, 0] : [r, g, b, a];
  }
  if (mode === 'luma-black') {
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let factor = 1;
    if (lum <= 24) factor = 0;
    else if (lum < 68) factor = (lum - 24) / 44;
    return [r, g, b, Math.round(a * factor)];
  }
  if (mode === 'luma-white') {
    const distWhite = 255 - Math.min(r, g, b);
    let factor = 1;
    if (distWhite <= 18) factor = 0;
    else if (distWhite < 58) factor = (distWhite - 18) / 40;
    return [r, g, b, Math.round(a * factor)];
  }
  // chroma-green
  const maxRb = Math.max(r, b);
  const gDom = g - maxRb;
  let factor = 1;
  let outG = g;
  if (g > 80 && gDom >= 65) {
    factor = 0;
    outG = maxRb;
  } else if (g > 55 && gDom > 25) {
    factor = 1 - ((gDom - 25) / 40);
    outG = Math.min(g, maxRb + 12);
  }
  return [r, outG, b, Math.round(a * factor)];
}

export function applyKeyModeToRgbaBuffer(rgbaBytes, keyMode = 'alpha') {
  if (!rgbaBytes || typeof rgbaBytes.length !== 'number') return rgbaBytes;
  const mode = normalizeKeyMode(keyMode);
  for (let i = 0; i + 3 < rgbaBytes.length; i += 4) {
    const r = rgbaBytes[i];
    const g = rgbaBytes[i + 1];
    const b = rgbaBytes[i + 2];
    const a = rgbaBytes[i + 3];
    if (mode === 'alpha') {
      if (a <= 2) rgbaBytes[i + 3] = 0;
      continue;
    }
    const [nr, ng, nb, na] = computeKeyedPixelRgba(r, g, b, a, mode);
    rgbaBytes[i] = nr;
    rgbaBytes[i + 1] = ng;
    rgbaBytes[i + 2] = nb;
    rgbaBytes[i + 3] = na;
  }
  return rgbaBytes;
}
