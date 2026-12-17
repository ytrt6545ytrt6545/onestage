// ============================================================================
// 🧠 0-DOM：文字速投主題色票、預設排版參數與樣式正規化
// 1:1 移植自舊專案 ppt-stage-deck/src/core/text-deck-logic.mjs L6–L67、L392–L419
// ============================================================================

export const CANVAS_BASE_WIDTH = 1920;
export const CANVAS_BASE_HEIGHT = 1080;

export const TEXT_THEMES = Object.freeze({
  dark: Object.freeze({
    id: 'dark',
    label: '深黑高對比',
    bg: '#0b1120',
    cardBg: 'transparent',
    color: '#f8fafc',
    highlightBg: 'rgba(56, 189, 248, 0.26)',
    highlightColor: '#ffffff',
    dimOpacity: 0.42
  }),
  warm: Object.freeze({
    id: 'warm',
    label: '暖黃護眼',
    bg: '#1c1710',
    cardBg: 'transparent',
    color: '#fef3c7',
    highlightBg: 'rgba(245, 158, 11, 0.30)',
    highlightColor: '#fffbeb',
    dimOpacity: 0.42
  }),
  paper: Object.freeze({
    id: 'paper',
    label: '宣紙白底',
    bg: '#faf8f5',
    cardBg: 'transparent',
    color: '#1e293b',
    highlightBg: 'rgba(37, 99, 235, 0.16)',
    highlightColor: '#0f172a',
    dimOpacity: 0.42
  }),
  'kv-overlay': Object.freeze({
    id: 'kv-overlay',
    label: '疊加主視覺',
    bg: 'transparent',
    cardBg: 'rgba(15, 23, 42, 0.80)',
    color: '#ffffff',
    highlightBg: 'rgba(56, 189, 248, 0.34)',
    highlightColor: '#ffffff',
    dimOpacity: 0.48
  })
});

export const DEFAULT_TEXT_DECK_CONFIG = Object.freeze({
  fontSize: 56,
  contentWidthPct: 84,
  lineHeight: 1.55,
  align: 'left',
  theme: 'dark',
  splitMode: 'punctuation', // 'punctuation' | 'newline'
  displayMode: 'page', // 'page' | 'focus'
  focusBoxOffsetPct: 10
});

export function clampNumber(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * 正規化「文字速投」永久預設樣式（字級、版寬、行距、配色、對齊、斷句與音檔顯示模式）
 */
export function normalizeTextDeckDefaultStyle(raw = {}, fallback = DEFAULT_TEXT_DECK_CONFIG) {
  const base = fallback && typeof fallback === 'object' ? fallback : DEFAULT_TEXT_DECK_CONFIG;
  const safe = raw && typeof raw === 'object' ? raw : {};
  const fontSize = clampNumber(safe.fontSize, 24, 120, clampNumber(base.fontSize, 24, 120, DEFAULT_TEXT_DECK_CONFIG.fontSize));
  const contentWidthPct = clampNumber(safe.contentWidthPct, 45, 96, clampNumber(base.contentWidthPct, 45, 96, DEFAULT_TEXT_DECK_CONFIG.contentWidthPct));
  const lineHeight = Math.round(clampNumber(safe.lineHeight, 1.2, 2.2, clampNumber(base.lineHeight, 1.2, 2.2, DEFAULT_TEXT_DECK_CONFIG.lineHeight)) * 100) / 100;
  const align = safe.align === 'center' ? 'center' : (safe.align === 'left' ? 'left' : (base.align === 'center' ? 'center' : 'left'));
  const theme = TEXT_THEMES[safe.theme] ? safe.theme : (TEXT_THEMES[base.theme] ? base.theme : DEFAULT_TEXT_DECK_CONFIG.theme);
  const splitMode = safe.splitMode === 'newline'
    ? 'newline'
    : (safe.splitMode === 'punctuation' ? 'punctuation' : (base.splitMode === 'newline' ? 'newline' : 'punctuation'));
  const displayMode = safe.displayMode === 'focus'
    ? 'focus'
    : (safe.displayMode === 'page' ? 'page' : (base.displayMode === 'focus' ? 'focus' : 'page'));
  const focusBoxOffsetPct = clampNumber(safe.focusBoxOffsetPct, 0, 40, clampNumber(base.focusBoxOffsetPct, 0, 40, DEFAULT_TEXT_DECK_CONFIG.focusBoxOffsetPct));

  return {
    fontSize,
    contentWidthPct,
    lineHeight,
    align,
    theme,
    splitMode,
    displayMode,
    focusBoxOffsetPct
  };
}
