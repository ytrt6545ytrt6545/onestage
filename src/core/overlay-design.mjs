/**
 * OneStage (壹舞台) — 0-DOM 頂層疊加 (DSK) 版型、字型、主題與 4 格收藏規格
 * 嚴格遵守 Physical UI/Logic Decoupling Law：物理禁止引用任何瀏覽器 DOM API
 */

export const OVERLAY_AUTO_HIDE_DELAY_MS = 3000;

export const OVERLAY_FONTS = Object.freeze([
  Object.freeze({ id: 'system', category: '黑體', label: '系統預設', family: '"Microsoft JhengHei UI", "Noto Sans TC", sans-serif', emWidth: 0.58 }),
  Object.freeze({ id: 'sans', category: '黑體', label: '思源黑體', family: '"Noto Sans TC", "Microsoft JhengHei UI", sans-serif', emWidth: 0.6 }),
  Object.freeze({ id: 'serif', category: '明體', label: '思源宋體', family: '"Noto Serif TC", "PMingLiU", "DFKai-SB", serif', emWidth: 0.6 }),
  Object.freeze({ id: 'kai', category: '楷體', label: '霞鶩文楷', family: '"LXGW WenKai TC", "DFKai-SB", "BiauKai", serif', emWidth: 0.62 }),
  Object.freeze({ id: 'round', category: '圓體', label: 'jf 粉圓', family: '"Huninn", "Microsoft JhengHei UI", rounded, sans-serif', emWidth: 0.6 }),
  Object.freeze({ id: 'bebas', category: '數字', label: 'Bebas Neue', family: '"Bebas Neue", "Bahnschrift", Impact, sans-serif', emWidth: 0.44, digitsOnly: true }),
  Object.freeze({ id: 'digital', category: '數字', label: '電子七段', family: '"DSEG7 Classic", "Consolas", "Courier New", monospace', emWidth: 0.82, digitsOnly: true })
]);

export const OVERLAY_LAYOUTS = Object.freeze({
  bare: Object.freeze({ id: 'bare', label: '無' }),
  box: Object.freeze({ id: 'box', label: '小膠囊' }),
  plaque: Object.freeze({ id: 'plaque', label: '牌匾' }),
  ring: Object.freeze({ id: 'ring', label: '環形進度' }),
  hero: Object.freeze({ id: 'hero', label: '全螢幕' })
});

export const OVERLAY_THEMES = Object.freeze([
  Object.freeze({ id: 'dark-glass', label: '深色毛玻璃' }),
  Object.freeze({ id: 'warm-light', label: '溫潤暖白卡' }),
  Object.freeze({ id: 'gold-classic', label: '莊嚴黑金框' }),
  Object.freeze({ id: 'text-shadow', label: '純字無底框' }),
  Object.freeze({ id: 'broadcast-red', label: '廣播亮紅條' })
]);

export const OVERLAY_SHADOWS = Object.freeze([
  Object.freeze({ id: 'none', label: '無' }),
  Object.freeze({ id: 'soft', label: '柔和' }),
  Object.freeze({ id: 'strong', label: '清晰' }),
  Object.freeze({ id: 'outline', label: '描邊' }),
  Object.freeze({ id: 'custom', label: '手動' })
]);

export const OVERLAY_BACKDROPS = Object.freeze([
  Object.freeze({ id: '', layout: 'any', label: '無額外背景' }),
  Object.freeze({ id: 'night', layout: 'hero', label: '靜夜藍' }),
  Object.freeze({ id: 'lotus', layout: 'hero', label: '墨金蓮華' }),
  Object.freeze({ id: 'paper', layout: 'hero', label: '米紙祥雲' }),
  Object.freeze({ id: 'frame-gold', layout: 'plaque', label: '金框蓮華' }),
  Object.freeze({ id: 'frame-paper', layout: 'plaque', label: '素雅紙卡' })
]);

export const OVERLAY_TEMPLATES = Object.freeze([
  Object.freeze({ id: 'fresh-bare', label: '清新無框', fontId: 'sans', layout: 'bare', theme: 'dark-glass', textColor: '', shadowStyle: 'custom', shadowColor: '#000000', shadowBlur: 30, shadowOffset: 13, backdrop: '', heading: '倒數計時' }),
  Object.freeze({ id: 'minimal-bare', label: '簡約無框', fontId: 'round', layout: 'bare', theme: 'dark-glass', textColor: '', shadowStyle: 'custom', shadowColor: '#000000', shadowBlur: 32, shadowOffset: 18, backdrop: '', heading: '現在時間' }),
  Object.freeze({ id: 'capsule', label: '簡約膠囊', fontId: 'round', layout: 'box', theme: 'dark-glass', backdrop: '', heading: '' }),
  Object.freeze({ id: 'dharma', label: '莊嚴法會', fontId: 'serif', layout: 'plaque', theme: 'gold-classic', backdrop: 'frame-gold', heading: '法會即將開始' }),
  Object.freeze({ id: 'course', label: '課堂素雅', fontId: 'kai', layout: 'plaque', theme: 'warm-light', backdrop: 'frame-paper', heading: '休息時間' }),
  Object.freeze({ id: 'hero-night', label: '開場大倒數', fontId: 'sans', layout: 'hero', theme: 'dark-glass', backdrop: 'night', heading: '課程即將開始' }),
  Object.freeze({ id: 'hero-lotus', label: '蓮華大倒數', fontId: 'serif', layout: 'hero', theme: 'gold-classic', backdrop: 'lotus', heading: '法會即將開始' }),
  Object.freeze({ id: 'hero-paper', label: '活動迎賓', fontId: 'round', layout: 'hero', theme: 'warm-light', backdrop: 'paper', heading: '活動即將開始' }),
  Object.freeze({ id: 'ring', label: '環形進度', fontId: 'bebas', layout: 'ring', theme: 'dark-glass', backdrop: '', heading: '倒數' }),
  Object.freeze({ id: 'digital', label: '電子鐘', fontId: 'digital', layout: 'box', theme: 'gold-classic', backdrop: '', heading: '' })
]);

export const FAVORITE_SLOTS = 4;
export const FAVORITE_KINDS = Object.freeze(['template', 'font', 'backdrop']);

const DEFAULT_PICKS = {
  clk: { template: ['minimal-bare', 'capsule', 'digital', 'dharma'], font: ['digital', 'bebas', 'sans', 'serif'], backdrop: ['frame-gold', 'lotus', 'paper', 'night'] },
  tmr: { template: ['fresh-bare', 'dharma', 'course', 'ring'], font: ['serif', 'kai', 'bebas', 'digital'], backdrop: ['frame-gold', 'lotus', 'paper', 'night'] },
  card: { template: ['capsule', 'dharma', 'course', 'digital'], font: ['sans', 'serif', 'kai', 'round'], backdrop: ['', '', '', ''] }
};

// 自訂素材 ID（T-05）：字型 user:<slug>、背景圖 img:<hash>；實檔由 dsk-assets 卡匣管理
const USER_FONT_ID = /^user:[a-z0-9-]{1,48}$/;
const USER_BACKDROP_ID = /^img:[a-f0-9]{6,32}$/;
export const isUserFontId = (id) => USER_FONT_ID.test(String(id || ''));
export const isUserBackdropId = (id) => USER_BACKDROP_ID.test(String(id || ''));

export function normalizeFontId(fontId) {
  const id = String(fontId || '').trim();
  if (isUserFontId(id)) return id;
  return OVERLAY_FONTS.some((f) => f.id === id) ? id : 'system';
}

export function findOverlayFont(fontId) {
  const id = normalizeFontId(fontId);
  if (isUserFontId(id)) {
    // @font-face 名稱與 dsk-assets-store 的 cssFamily 同規則：os-user-<slug>
    return { id, category: '自訂', label: id.slice(5), family: `"os-user-${id.slice(5)}", "Noto Sans TC", "Microsoft JhengHei UI", sans-serif`, emWidth: 0.6 };
  }
  return OVERLAY_FONTS.find((f) => f.id === id) || OVERLAY_FONTS[0];
}

export function headingFontId(fontId) {
  const f = findOverlayFont(fontId);
  return f.digitsOnly ? 'sans' : f.id;
}

export function resolveFontCssFamily(fontId, isHeading = false) {
  const targetId = isHeading ? headingFontId(fontId) : normalizeFontId(fontId);
  return findOverlayFont(targetId).family;
}

export function normalizeThemeId(themeId) {
  const id = String(themeId || '').trim();
  if (id === 'bauhaus-dark') return 'dark-glass';
  if (id === 'warm-gold') return 'warm-light';
  if (OVERLAY_THEMES.some((t) => t.id === id)) return id;
  return 'dark-glass';
}

export function normalizeTextColor(color) {
  const s = String(color || '').trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : '';
}

export function normalizeShadowStyle(shadow, fallback = 'soft') {
  const id = String(shadow || '').trim();
  if (id === 'glow') return 'custom';
  return OVERLAY_SHADOWS.some((s) => s.id === id) ? id : fallback;
}

export function normalizeShadowColor(color) {
  const s = String(color || '').trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : '#000000';
}

export function normalizeShadowPct(val, fallback = 50) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0, Math.min(100, n)));
}

export function buildCustomShadowCss({ shadowColor = '#000000', shadowBlur = 50, shadowOffset = 25 } = {}) {
  const c = normalizeShadowColor(shadowColor);
  const blurPct = normalizeShadowPct(shadowBlur, 50);
  const offsetPct = normalizeShadowPct(shadowOffset, 25);
  const dist = (offsetPct / 100) * 0.22;
  const blur = (blurPct / 100) * 0.55;
  let textShadow;
  if (offsetPct === 0) {
    textShadow = blurPct === 0
      ? `0 0 0.06em ${c}`
      : `0 0 ${blur.toFixed(3)}em ${c}, 0 0 ${(blur * 1.8).toFixed(3)}em ${c}`;
  } else {
    textShadow = `${dist.toFixed(3)}em ${dist.toFixed(3)}em ${blur.toFixed(3)}em ${c}, ${(dist * 0.6).toFixed(3)}em ${(dist * 0.6).toFixed(3)}em ${(blur * 0.4).toFixed(3)}em ${c}`;
  }
  const boxShadow = `${((offsetPct / 100) * 16).toFixed(1)}px ${((offsetPct / 100) * 20).toFixed(1)}px ${((blurPct / 100) * 40 + 4).toFixed(1)}px ${c}aa`;
  return { textShadow, boxShadow };
}

export function normalizeOverlayDesign(raw, kind = 'clock') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const timed = kind === 'clock' || kind === 'countdown';
  const layout = timed && Object.hasOwn(OVERLAY_LAYOUTS, src.layout) ? src.layout : 'box';
  const backdropId = String(src.backdrop || '').trim();
  const knownBackdrop = OVERLAY_BACKDROPS.some((b) => b.id === backdropId) || isUserBackdropId(backdropId);
  return {
    fontId: normalizeFontId(src.fontId),
    theme: normalizeThemeId(src.theme),
    textColor: normalizeTextColor(src.textColor),
    shadowStyle: normalizeShadowStyle(src.shadowStyle, 'soft'),
    shadowColor: normalizeShadowColor(src.shadowColor),
    shadowBlur: normalizeShadowPct(src.shadowBlur, 50),
    shadowOffset: normalizeShadowPct(src.shadowOffset, 25),
    layout,
    backdrop: timed && layout !== 'box' && layout !== 'bare' && knownBackdrop ? backdropId : '',
    heading: timed ? String(src.heading || '').trim().slice(0, 60) : ''
  };
}

export function normalizeOverlayTemplate(raw) {
  if (!raw || typeof raw !== 'object' || !/^my-[a-z0-9-]{1,40}$/.test(String(raw.id || ''))) return null;
  const design = normalizeOverlayDesign(raw, 'countdown');
  return {
    id: String(raw.id),
    label: String(raw.label || '').trim().slice(0, 20) || '我的版型',
    ...design
  };
}

export function normalizeFavorites(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const templates = (Array.isArray(src.templates) ? src.templates : [])
    .map(normalizeOverlayTemplate)
    .filter(Boolean)
    .slice(0, 60);
  const channels = {};
  for (const [channel, defaults] of Object.entries(DEFAULT_PICKS)) {
    channels[channel] = {};
    for (const kind of FAVORITE_KINDS) {
      const picks = Array.isArray(src.channels?.[channel]?.[kind]) ? src.channels[channel][kind] : defaults[kind];
      channels[channel][kind] = Array.from({ length: FAVORITE_SLOTS }, (_, i) =>
        typeof picks[i] === 'string' && picks[i] ? picks[i].slice(0, 120) : null
      );
    }
  }
  return { templates, channels };
}

export function ringFraction(remainingMs, totalMs) {
  if (!(totalMs > 0)) return 1;
  return Math.max(0, Math.min(1, remainingMs / totalMs));
}

export function computeTargetTimeEndsAtMs(targetTimeHHmm = '19:30', nowMs = Date.now()) {
  const safeNow = Number.isFinite(Number(nowMs)) ? Math.trunc(Number(nowMs)) : Date.now();
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(targetTimeHHmm || '').trim());
  if (!match) return safeNow + 300_000;
  const d = new Date(safeNow);
  const hh = Math.min(23, Math.max(0, Number(match[1])));
  const mm = Math.min(59, Math.max(0, Number(match[2])));
  const ss = Math.min(59, Math.max(0, Number(match[3] || 0)));
  d.setHours(hh, mm, ss, 0);
  let targetMs = d.getTime();
  // 若跨越午夜（目標時刻比目前早超過 1 小時），自動順延至隔日
  if (targetMs <= safeNow - 3600 * 1000) {
    targetMs += 24 * 3600 * 1000;
  }
  return Math.max(safeNow + 1000, targetMs);
}
