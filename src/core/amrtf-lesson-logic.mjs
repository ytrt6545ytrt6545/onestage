// ============================================================================
// 📋 AmrtfLessonLogic（大慈恩講次目錄解析 / 驗證 / 清單分組 · 0-DOM 純函式）
// 嚴格遵循 Physical UI/Logic Decoupling Law：零 DOM、零瀏覽器 API 引用
// ============================================================================
import { convertAbTrackToSerial } from './amrtf-series-catalog.mjs';

const pad = (n, d) => String(n).padStart(d, '0');

export function serialToAbLabel(serial) {
  const n = Number(serial);
  if (!Number.isFinite(n) || n < 0) return '';
  if (n === 0) return '前言';
  const num = Math.ceil(n / 2);
  return `${pad(num, num >= 100 ? 3 : 2)}${n % 2 === 1 ? 'A' : 'B'}`;
}

export function lessonLabel(series, n) {
  if (!series) return String(n);
  if (series.mode === 'ab-track') return serialToAbLabel(n);
  if (n === 0) return '前言';
  return pad(n, series.padDigits || 2);
}

function stripTags(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

export function parseCatalogHtml(html, series) {
  const text = String(html || '');
  const prefix = String(series?.slugPrefix || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!prefix) return { lessons: [], latestN: null, total: 0 };
  const re = new RegExp(
    '<button class="book-title[^"]*"[^>]*>([\\s\\S]*?)</button>'
    + '|<div class="chapter-title">([\\s\\S]*?)</div>'
    + '|<a class="a_volume"[^>]*?href="[^"]*?' + prefix + '(\\d+)/?(?:#[^"]*)?"[^>]*>[\\s\\S]*?volume-item-title[^>]*>([\\s\\S]*?)</div>',
    'g'
  );
  const seen = new Map();
  let chapter = '';
  let volume = '';
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[1] !== undefined) {
      volume = stripTags(m[1]);
      chapter = '';
      continue;
    }
    if (m[2] !== undefined) {
      chapter = stripTags(m[2]);
      continue;
    }
    const n = parseInt(m[3], 10);
    if (!Number.isFinite(n) || seen.has(n)) continue;
    let title = stripTags(m[4]).replace(/最新$/, '').trim();
    title = /^\d+[AB]$/i.test(title) ? '' : title.replace(/^\d+\s*/, '');
    seen.set(n, { n, title, chapter, volume });
  }
  const lessons = [...seen.values()].sort((a, b) => a.n - b.n);
  return {
    lessons,
    latestN: lessons.length ? lessons[lessons.length - 1].n : null,
    total: lessons.length
  };
}

export function parseSlugCatalogHtml(html, series) {
  const prefix = String(series?.slugPrefix || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!prefix) return [];
  const re = new RegExp('<a\\b[^>]*href="[^"]*?/' + prefix + '([A-Za-z0-9_-]+)/?"[^>]*>([\\s\\S]*?)</a>', 'g');
  const works = new Map();
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const code = m[1];
    const attr = m[0].slice(0, m[0].indexOf('>')).match(/\stitle="([^"]*)"/);
    const title = stripTags(attr ? attr[1] : m[2]);
    if (!title || title === '詳細內容') continue;
    if (!works.has(code)) works.set(code, { code, title });
  }
  return [...works.values()];
}

export function inputToLessonNumber(series, rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) return null;
  if (series.mode === 'ab-track') {
    const conv = convertAbTrackToSerial(s);
    return conv ? parseInt(conv.serial, 10) : NaN;
  }
  const m = s.match(/^0*(\d+)$/);
  if (!m) return NaN;
  return parseInt(m[1], 10);
}

export function formatLatest(series, latestN) {
  if (latestN === null || latestN === undefined) return '';
  const label = lessonLabel(series, latestN);
  return series.mode === 'ab-track' ? label : `第 ${label} 講`;
}

export function validateLessonInput(series, rawInput, info) {
  const s = String(rawInput || '').trim();
  if (!s) return { allowSend: false, level: 'none', message: '' };
  if (/^https?:\/\//i.test(s) || series.mode === 'slug') {
    return { allowSend: true, level: 'none', message: '' };
  }
  const n = inputToLessonNumber(series, s);
  if (Number.isNaN(n)) {
    return {
      allowSend: false,
      level: 'error',
      message: series.mode === 'ab-track' ? '格式錯誤，請輸入如 12A、12B 或 0（前言）' : '請輸入數字講次'
    };
  }
  const latestN = info && Number.isFinite(info.latestN) ? info.latestN : null;
  if (latestN === null) {
    return { allowSend: true, level: 'warn', message: '尚未取得官網最新講次，無法預先檢查，仍可送出' };
  }
  const latestText = formatLatest(series, latestN);
  if (n > latestN) {
    if (info.fresh) {
      return { allowSend: false, level: 'error', message: `官網目前最新到${latestText}，尚無更後面的講次` };
    }
    return { allowSend: true, level: 'warn', message: `官網資料可能已過時（上次記錄最新到${latestText}），仍可送出` };
  }
  if (Array.isArray(info.lessonNumbers) && info.lessonNumbers.length && !info.lessonNumbers.includes(n)) {
    return { allowSend: true, level: 'warn', message: `官網目錄中找不到 ${lessonLabel(series, n)}，仍可送出` };
  }
  if (!info.fresh) {
    return { allowSend: true, level: 'warn', message: `官網資料可能已過時（上次記錄最新到${latestText}）` };
  }
  return { allowSend: true, level: 'ok', message: `官網目前最新到${latestText}` };
}

export function pickRecentLessons(lessons, count = 10) {
  return [...(lessons || [])].sort((a, b) => b.n - a.n).slice(0, count);
}

export function groupLessonsByVolume(lessons) {
  const groups = [];
  for (const it of [...(lessons || [])].sort((a, b) => a.n - b.n)) {
    const name = it.volume || '全部講次';
    let g = groups[groups.length - 1];
    if (!g || g.name !== name) {
      g = { name, from: it.n, to: it.n, items: [] };
      groups.push(g);
    }
    g.items.push(it);
    g.to = it.n;
  }
  return groups;
}

export function searchLessons(series, lessons, keyword, limit = 50) {
  const k = String(keyword || '').trim().toLowerCase();
  if (!k) return [];
  const out = [];
  for (const it of lessons || []) {
    const hay = `${it.title} ${it.chapter || ''} ${it.volume || ''}`.toLowerCase();
    if (hay.includes(k) || lessonLabel(series, it.n).toLowerCase().includes(k)) {
      out.push(it);
      if (out.length >= limit) break;
    }
  }
  return out;
}
