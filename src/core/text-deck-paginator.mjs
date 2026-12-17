// ============================================================================
// 🧠 0-DOM：文字速投斷句、寬度估算、1920×1080 確定性自動分頁、SRT/LRC 解析
// 1:1 移植自舊專案 ppt-stage-deck/src/core/text-deck-logic.mjs L69–L305
// ============================================================================

import {
  CANVAS_BASE_WIDTH,
  CANVAS_BASE_HEIGHT,
  DEFAULT_TEXT_DECK_CONFIG,
  clampNumber
} from './text-deck-style.mjs';

/**
 * 依據 VoxReader 理念將純文字斷句：
 * - 'newline': 每一個換行即為一句
 * - 'punctuation': 保留句末標點（。！？．!? 與收尾引號）於句尾後斷開
 */
export function splitTextIntoSentences(rawText, splitMode = 'punctuation') {
  const normalized = String(rawText ?? '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  if (splitMode === 'newline') {
    return normalized
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }

  return normalized
    .replace(/([。！？．!?]+[」』）〕》”"』〕]*)/g, '$1\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/**
 * 沿用 VoxReader 逗號標點短句切分邏輯（單句過長時於逗號附近切段）
 */
export function chunkSubtitle(sentence, maxLen = 16) {
  const s = String(sentence ?? '').trim();
  if (!s) return [];
  const n = Math.max(8, Math.trunc(Number(maxLen) || 16));
  const out = [];
  let start = 0;
  while (start < s.length) {
    if (s.length - start <= n + 6) {
      out.push(s.slice(start));
      break;
    }
    let cut = -1;
    const hi = Math.min(s.length, start + n + 6);
    const lo = start + Math.max(4, n - 4);
    for (let j = hi; j > lo; j--) {
      if ('，、；：,;：'.includes(s[j - 1])) {
        cut = j;
        break;
      }
    }
    if (cut === -1) cut = start + n;
    out.push(s.slice(start, cut));
    start = cut;
  }
  return out;
}

/**
 * 估算單一字元在基準字級下的寬度倍數（保守估計以杜絕溢位）
 */
function charWidthFactor(ch) {
  const code = ch.charCodeAt(0);
  if (ch === ' ' || ch === '\t') return 0.36;
  // ASCII 可見字元（英數字與半形標點）
  if (code >= 0x21 && code <= 0x7e) return 0.58;
  // CJK 全形與中文標點
  return 1.02;
}

/**
 * 計算一句文字在給定容器寬度與字級下需要折幾行
 */
export function estimateWrappedLineCount(sentence, maxWidthPx, fontSizePx) {
  const s = String(sentence ?? '');
  if (!s) return 1;
  const safeMaxWidth = Math.max(fontSizePx * 2, maxWidthPx);
  let lines = 1;
  let curWidth = 0;

  for (let i = 0; i < s.length; i++) {
    const w = charWidthFactor(s[i]) * fontSizePx;
    if (curWidth + w > safeMaxWidth && curWidth > 0) {
      lines += 1;
      curWidth = w;
    } else {
      curWidth += w;
    }
  }
  return lines;
}

/**
 * 在 1920x1080 基準畫布上進行確定性自動分頁（0-DOM，保證 PVW 與第二螢幕 100% 一致）
 */
export function paginateTextDeck({
  text = '',
  fontSize = DEFAULT_TEXT_DECK_CONFIG.fontSize,
  contentWidthPct = DEFAULT_TEXT_DECK_CONFIG.contentWidthPct,
  lineHeight = DEFAULT_TEXT_DECK_CONFIG.lineHeight,
  splitMode = DEFAULT_TEXT_DECK_CONFIG.splitMode
} = {}) {
  const safeFontSize = clampNumber(fontSize, 24, 120, DEFAULT_TEXT_DECK_CONFIG.fontSize);
  const safeWidthPct = clampNumber(contentWidthPct, 45, 96, DEFAULT_TEXT_DECK_CONFIG.contentWidthPct);
  const safeLineHeight = clampNumber(lineHeight, 1.2, 2.2, DEFAULT_TEXT_DECK_CONFIG.lineHeight);
  const safeSplitMode = splitMode === 'newline' ? 'newline' : 'punctuation';

  const sentences = splitTextIntoSentences(text, safeSplitMode);
  if (sentences.length === 0) {
    return {
      sentences: [],
      pages: [{ pageIndex: 0, sentenceIndices: [], sentences: [] }],
      sentenceToPage: [],
      totalPages: 1
    };
  }

  // 保守保留內距與安全邊距（0.92 係數避免真實字體略寬造成垂直捲軸）
  const horizontalPadding = 120;
  const usableWidth = Math.max(360, (CANVAS_BASE_WIDTH * (safeWidthPct / 100) - horizontalPadding) * 0.92);
  const usableHeight = CANVAS_BASE_HEIGHT - 200; // 上下安全邊距各 100px
  const singleLinePx = safeFontSize * safeLineHeight;
  const sentenceGapPx = Math.round(safeFontSize * 0.42);

  const pages = [];
  const sentenceToPage = new Array(sentences.length).fill(0);
  let currentIndices = [];
  let currentSentences = [];
  let usedHeight = 0;

  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    const lineCount = estimateWrappedLineCount(s, usableWidth, safeFontSize);
    const blockHeight = lineCount * singleLinePx + (currentIndices.length > 0 ? sentenceGapPx : 0);

    if (currentIndices.length > 0 && usedHeight + blockHeight > usableHeight) {
      pages.push({
        pageIndex: pages.length,
        sentenceIndices: currentIndices,
        sentences: currentSentences
      });
      currentIndices = [i];
      currentSentences = [s];
      usedHeight = lineCount * singleLinePx;
      sentenceToPage[i] = pages.length;
    } else {
      currentIndices.push(i);
      currentSentences.push(s);
      usedHeight += blockHeight;
      sentenceToPage[i] = pages.length;
    }
  }

  if (currentIndices.length > 0) {
    pages.push({
      pageIndex: pages.length,
      sentenceIndices: currentIndices,
      sentences: currentSentences
    });
  }

  return {
    sentences,
    pages,
    sentenceToPage,
    totalPages: Math.max(1, pages.length)
  };
}

/**
 * 解析 SRT 或 LRC 字幕時間軸
 * 回傳: Array<{ time: number, text: string }>
 */
export function parseSrtOrLrc(rawContent) {
  const raw = String(rawContent ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!raw) return [];

  // 1. 偵測 LRC 格式: [mm:ss.xx] 句子
  if (/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/.test(raw)) {
    const entries = [];
    for (const line of raw.split('\n')) {
      const matches = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
      if (matches.length === 0) continue;
      const text = line.replace(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g, '').trim();
      if (!text) continue;
      for (const m of matches) {
        const min = parseInt(m[1], 10) || 0;
        const sec = parseInt(m[2], 10) || 0;
        const fracRaw = m[3] || '0';
        const frac = fracRaw.length === 3 ? parseInt(fracRaw, 10) / 1000 : parseInt(fracRaw, 10) / 100;
        entries.push({ time: Math.round((min * 60 + sec + frac) * 100) / 100, text });
      }
    }
    return entries.sort((a, b) => a.time - b.time);
  }

  // 2. 偵測 SRT 格式: 00:00:01,500 --> 00:00:04,200
  const blocks = raw.split(/\n{2,}/);
  const srtEntries = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;
    const m = lines[timeLineIdx].match(/(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/);
    if (!m) continue;
    const h = parseInt(m[1], 10) || 0;
    const min = parseInt(m[2], 10) || 0;
    const sec = parseInt(m[3], 10) || 0;
    const ms = parseInt(m[4].padEnd(3, '0'), 10) || 0;
    const text = lines.slice(timeLineIdx + 1).join(' ').trim();
    if (!text) continue;
    srtEntries.push({
      time: Math.round((h * 3600 + min * 60 + sec + ms / 1000) * 100) / 100,
      text
    });
  }
  return srtEntries.sort((a, b) => a.time - b.time);
}

/**
 * 根據音檔當前播放秒數與打點陣列 cues (number | null)[]，找出應高亮的句子索引
 * 若尚無任何合法打點 <= currentTime，回傳 0
 */
export function findSentenceIndexByTime(cues, currentTimeSec) {
  if (!Array.isArray(cues) || cues.length === 0) return -1;
  const t = Number(currentTimeSec);
  if (!Number.isFinite(t) || t < 0) return 0;

  let matched = -1;
  let bestTime = -1;
  for (let i = 0; i < cues.length; i++) {
    const cueVal = cues[i];
    if (cueVal === null || cueVal === undefined || cueVal === '') continue;
    const cueTime = Number(cueVal);
    if (!Number.isFinite(cueTime) || cueTime < 0) continue;
    if (cueTime <= t + 0.08 && cueTime >= bestTime) {
      bestTime = cueTime;
      matched = i;
    }
  }
  return matched;
}
