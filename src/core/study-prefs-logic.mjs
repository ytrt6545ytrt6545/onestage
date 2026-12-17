/**
 * OneStage (壹舞台) — 0-DOM 大慈恩手抄稿與廣論閱讀偏好狀態機 ＋ AI 同源指令 Schema
 * 嚴格遵守 Physical UI/Logic Decoupling Law：零 DOM、零 Electron 依賴。
 */

import { DEFAULT_TEXT_DECK_CONFIG, normalizeTextDeckDefaultStyle } from './text-deck-style.mjs';

const SLOTS = Object.freeze(['pvw', 'pgm']);
export const AMRTF_THEMES = Object.freeze(['warm', 'light', 'dark']);
export const WEB_TEXT_SIZES = Object.freeze(['small', 'medium', 'large']);
export const EDITION_TEXT_LEVELS = Object.freeze({ small: 4, medium: 6, large: 8 });

export function isAmrtfUrl(url) {
  return /^https?:\/\/(?:www\.)?amrtf\.org\b/i.test(String(url || ''));
}

export function isLamrimUrl(url) {
  return /lamrimlink\.com|lamrim\.xyz|lamrim-study-helper\.pages\.dev\/edition-player|\/edition-player\b/i.test(String(url || ''));
}

export const DEFAULT_AMRTF_STYLE = Object.freeze({
  theme: 'warm',
  fontScale: 1.2,
  scrollMode: 1, // 0: 關, 1: 持續, 2: 區段
  speechMode: true,
  showVideoFrame: false,
  playbackRate: 1.0
});

function clampNum(val, min, max, fallback, digits = 2) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  const p = 10 ** digits;
  return Math.round(Math.max(min, Math.min(max, n)) * p) / p;
}

export function normalizeAmrtfPrefs(raw, fallback = DEFAULT_AMRTF_STYLE) {
  const base = {
    theme: AMRTF_THEMES.includes(fallback?.theme) ? fallback.theme : DEFAULT_AMRTF_STYLE.theme,
    fontScale: clampNum(fallback?.fontScale, 0.7, 3.0, DEFAULT_AMRTF_STYLE.fontScale, 2),
    scrollMode: [0, 1, 2].includes(Number(fallback?.scrollMode)) ? Number(fallback.scrollMode) : DEFAULT_AMRTF_STYLE.scrollMode,
    speechMode: typeof fallback?.speechMode === 'boolean' ? fallback.speechMode : DEFAULT_AMRTF_STYLE.speechMode,
    showVideoFrame: typeof fallback?.showVideoFrame === 'boolean' ? fallback.showVideoFrame : DEFAULT_AMRTF_STYLE.showVideoFrame,
    playbackRate: clampNum(fallback?.playbackRate, 0.5, 2.0, DEFAULT_AMRTF_STYLE.playbackRate, 2)
  };
  if (!raw || typeof raw !== 'object') return base;
  return {
    theme: AMRTF_THEMES.includes(raw.theme) ? raw.theme : base.theme,
    fontScale: raw.fontScale !== undefined ? clampNum(raw.fontScale, 0.7, 3.0, base.fontScale, 2) : base.fontScale,
    scrollMode: raw.scrollMode !== undefined && [0, 1, 2].includes(Number(raw.scrollMode)) ? Number(raw.scrollMode) : base.scrollMode,
    speechMode: typeof raw.speechMode === 'boolean' ? raw.speechMode : base.speechMode,
    showVideoFrame: typeof raw.showVideoFrame === 'boolean' ? raw.showVideoFrame : base.showVideoFrame,
    playbackRate: raw.playbackRate !== undefined ? clampNum(raw.playbackRate, 0.5, 2.0, base.playbackRate, 2) : base.playbackRate
  };
}

export function mergeAmrtfDefaultStyle(prevDefault, candidate, { engineType = 'audio' } = {}) {
  const prev = normalizeAmrtfPrefs(prevDefault, DEFAULT_AMRTF_STYLE);
  const next = normalizeAmrtfPrefs(candidate, prev);
  if (engineType === 'audio') {
    next.showVideoFrame = prev.showVideoFrame;
  }
  return next;
}

export function normalizeWebTextPrefs(raw) {
  const textSize = WEB_TEXT_SIZES.includes(raw?.textSize) ? raw.textSize : 'large';
  const rawStep = Number(raw?.textStep);
  const textStep = Number.isFinite(rawStep) ? Math.max(-10, Math.min(10, Math.trunc(rawStep))) : 0;
  return { textSize, textStep };
}

export function clampWebTextPrefs(prefs) {
  const norm = normalizeWebTextPrefs(prefs);
  const baseLvl = EDITION_TEXT_LEVELS[norm.textSize] ?? 6;
  const total = Math.max(-1, Math.min(8, baseLvl + norm.textStep));
  return { textSize: norm.textSize, textStep: total - baseLvl, targetLevel: total };
}

export function nextWebTextPrefs(current, { textSize, delta } = {}) {
  const cur = normalizeWebTextPrefs(current);
  if (WEB_TEXT_SIZES.includes(textSize)) {
    return clampWebTextPrefs({ textSize, textStep: 0 });
  }
  const d = Number(delta);
  if (Number.isFinite(d) && d !== 0) {
    return clampWebTextPrefs({ textSize: cur.textSize, textStep: cur.textStep + Math.trunc(d) });
  }
  return clampWebTextPrefs(cur);
}

export function createDefaultStudyPrefs() {
  return {
    amrtfDefaultStyle: { ...DEFAULT_AMRTF_STYLE },
    webAutoPlayOnCut: false,
    textDefaultStyle: normalizeTextDeckDefaultStyle({}, DEFAULT_TEXT_DECK_CONFIG)
  };
}

export function normalizeStudyPrefs(raw) {
  const base = createDefaultStudyPrefs();
  if (!raw || typeof raw !== 'object') return base;
  return {
    amrtfDefaultStyle: normalizeAmrtfPrefs(raw.amrtfDefaultStyle, DEFAULT_AMRTF_STYLE),
    webAutoPlayOnCut: Boolean(raw.webAutoPlayOnCut),
    textDefaultStyle: normalizeTextDeckDefaultStyle(raw.textDefaultStyle, DEFAULT_TEXT_DECK_CONFIG)
  };
}

export const STUDY_COMMAND_SPECS = Object.freeze({
  AMRTF_SET_PREFS: {
    description: '即時調整指定槽位大慈恩手抄稿閱讀外觀（主題/字級/自動捲動/語音高亮/全文字或全影像/倍速）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      theme: { type: 'string', required: false, enum: AMRTF_THEMES, desc: '主題：warm 護眼 / light 白底 / dark 深色' },
      fontScale: { type: 'number', required: false, desc: '字級倍率 (0.7 ~ 3.0)' },
      fontDelta: { type: 'number', required: false, desc: '相對字級增減 (如 +0.1 / -0.1)' },
      scrollMode: { type: 'number', required: false, enum: [0, 1, 2], desc: '自動捲動：0 關 / 1 持續 / 2 區段' },
      speechMode: { type: 'boolean', required: false, desc: '語音逐句高亮開關' },
      showVideoFrame: { type: 'boolean', required: false, desc: 'false 全文字(藏影片) / true 全影像' },
      playbackRate: { type: 'number', required: false, desc: '播放倍速 (0.5 ~ 2.0)' }
    }
  },
  AMRTF_SAVE_DEFAULT: {
    description: '將指定槽位目前的大慈恩閱讀外觀設為未來新講次的預設值（純音檔不覆蓋 YouTube 全影像偏好）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '來源槽位 (pvw 或 pgm)' }
    }
  },
  AMRTF_INTERVAL: {
    description: '控制大慈恩手抄稿黃金段落 A-B 區間播放（20ms 精準輪詢，提早 0.25 秒急煞不吃下段首音，支援循環）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      action: { type: 'string', required: true, enum: ['start', 'stop', 'set_loop'], desc: 'start 開始區間播放 / stop 停止 / set_loop 播放中即時切換循環' },
      startSec: { type: 'number', required: false, desc: '起點秒數 (action=start 必填)' },
      endSec: { type: 'number', required: false, desc: '訖點秒數 (須大於 startSec)' },
      loop: { type: 'boolean', required: false, desc: 'true 循環播放選定區間，false 單次播放至訖點急煞' }
    }
  },
  WEB_TEXT_SIZE: {
    description: '調整指定槽位廣論網頁字級（小/中/大 或 ± 微調，適配 lamrimlink 與 lamrim.xyz）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      textSize: { type: 'string', required: false, enum: WEB_TEXT_SIZES, desc: 'small / medium / large' },
      delta: { type: 'number', required: false, desc: '相對級距微調 (+1 放大 / -1 縮小)' }
    }
  },
  WEB_SET_AUTOPLAY: {
    description: '開關網頁（廣論／大慈恩）經 CUT 切上 PGM 時是否自動播放',
    params: {
      enabled: { type: 'boolean', required: true, desc: 'true CUT 時自動播放，false 維持原狀' }
    }
  }
});
