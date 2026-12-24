// ============================================================================
// 🧠 0-DOM：文字速投資料結構正規化（整合樣式＋分頁引擎）
// 1:1 移植自舊專案 ppt-stage-deck/src/core/text-deck-logic.mjs L307–L387
// 新增 pages 欄位（每頁句子陣列），讓舞台與 PVW 預覽直接投影、不需重算分頁。
// ============================================================================

import { TEXT_THEMES, DEFAULT_TEXT_DECK_CONFIG, clampNumber } from './text-deck-style.mjs';
import { paginateTextDeck } from './text-deck-paginator.mjs';

export * from './text-deck-style.mjs';
export * from './text-deck-paginator.mjs';

/**
 * 自動推算文字卡預設標題
 */
export function deriveTextDeckTitle(title, text) {
  const cleanTitle = String(title ?? '').trim();
  if (cleanTitle) return cleanTitle.slice(0, 48);
  const firstLine = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) return '未命名文字卡';
  return firstLine.length > 18 ? `${firstLine.slice(0, 18)}…` : firstLine;
}

function optionalString(v) {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/**
 * 正規化文字卡完整資料結構（同時適用狀態機、持久化 JSON 與前端預覽）
 */
export function normalizeTextDeckPayload(raw = {}) {
  const safe = raw && typeof raw === 'object' ? raw : {};
  const text = String(safe.text ?? '');
  const fontSize = clampNumber(safe.fontSize, 24, 120, DEFAULT_TEXT_DECK_CONFIG.fontSize);
  const contentWidthPct = clampNumber(safe.contentWidthPct, 45, 96, DEFAULT_TEXT_DECK_CONFIG.contentWidthPct);
  const lineHeight = clampNumber(safe.lineHeight, 1.2, 2.2, DEFAULT_TEXT_DECK_CONFIG.lineHeight);
  const align = safe.align === 'center' ? 'center' : 'left';
  const theme = TEXT_THEMES[safe.theme] ? safe.theme : DEFAULT_TEXT_DECK_CONFIG.theme;
  const splitMode = safe.splitMode === 'newline' ? 'newline' : 'punctuation';
  const focusBoxOffsetPct = clampNumber(safe.focusBoxOffsetPct, 0, 40, DEFAULT_TEXT_DECK_CONFIG.focusBoxOffsetPct);
  const bgImageId = optionalString(safe.bgImageId);
  const bgImagePath = optionalString(safe.bgImagePath);
  const bgDim = safe.bgDim !== false;

  const audioId = optionalString(safe.audioId);
  const audioUrl = optionalString(safe.audioUrl);
  const audioFileName = optionalString(safe.audioFileName);
  const audioTitle = optionalString(safe.audioTitle);
  const hasAudio = Boolean(audioUrl || audioId);

  // 無音檔時強制為整頁自動分頁；有音檔時支援 'page'（整頁高亮）或 'focus'（單句聚焦）
  const displayMode = hasAudio && safe.displayMode === 'focus' ? 'focus' : 'page';

  const layout = paginateTextDeck({ text, fontSize, contentWidthPct, lineHeight, splitMode });
  const rawCues = Array.isArray(safe.cues) ? safe.cues : [];
  const cues = layout.sentences.map((_, idx) => {
    const v = rawCues[idx];
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
  });

  const maxPageIdx = Math.max(0, layout.totalPages - 1);
  const maxSentIdx = Math.max(0, layout.sentences.length - 1);
  const currentPage = clampNumber(safe.currentPage, 0, maxPageIdx, 0);
  const currentSentence = clampNumber(safe.currentSentence, 0, maxSentIdx, 0);

  return {
    id: typeof safe.id === 'string' && safe.id.trim() ? safe.id.trim() : 'text-draft',
    type: 'text',
    title: deriveTextDeckTitle(safe.title, text),
    text,
    fontSize,
    contentWidthPct,
    lineHeight,
    align,
    theme,
    splitMode,
    displayMode,
    focusBoxOffsetPct,
    bgImageId: bgImageId === 'none' ? null : bgImageId,
    bgImagePath: bgImageId === 'none' ? null : bgImagePath,
    bgDim,
    audioId,
    audioUrl,
    audioFileName,
    audioTitle,
    hasAudio,
    cues,
    autoFollow: safe.autoFollow !== false,
    pages: layout.pages.map((p) => p.sentences),
    pageFirstSentence: layout.pages.map((p) => p.sentenceIndices[0] ?? 0),
    currentPage: Math.trunc(currentPage),
    totalPages: layout.totalPages,
    currentSentence: Math.trunc(currentSentence),
    totalSentences: layout.sentences.length,
    isPlaying: Boolean(safe.isPlaying),
    audioCurrentTime: clampNumber(safe.audioCurrentTime, 0, 86400, 0),
    updatedAt: Number.isFinite(Number(safe.updatedAt)) ? Number(safe.updatedAt) : Date.now()
  };
}
