/**
 * OneStage (壹舞台) — DSK 自訂字型／圖片格式判讀（0-DOM、0-fs，純 Buffer 運算）
 * 1:1 移植自 ppt-stage-deck overlay-user-assets.mjs L16–L62。
 * 字型名稱直接讀 .ttf / .otf 的 name 表，不依賴任何外部套件，也不執行任何腳本。
 */

// 線上清單抓不到時使用的繁體中文字型名單
export const FALLBACK_CATALOG = Object.freeze([
  ['Noto Sans TC', 'Sans Serif'], ['Noto Serif TC', 'Serif'], ['LXGW WenKai TC', 'Handwriting'],
  ['LXGW WenKai Mono TC', 'Monospace'], ['Iansui', 'Handwriting'], ['Huninn', 'Sans Serif'],
  ['Chiron Hei HK', 'Sans Serif'], ['Chiron GoRound TC', 'Sans Serif'], ['Chocolate Classical Sans', 'Sans Serif'],
  ['Cactus Classical Serif', 'Serif'], ['LXGW Marker Gothic', 'Sans Serif'], ['UoqMunThenKhung', 'Serif'],
  ['WDXL Lubrifont TC', 'Sans Serif'], ['Bpmf Huninn', 'Sans Serif'], ['Bpmf Iansui', 'Handwriting'],
  ['Bpmf Zihi Kai Std', 'Sans Serif']
].map(([family, category]) => Object.freeze({ family, category, tc: true })));

const SFNT_TAGS = [0x00010000, 0x4f54544f, 0x74727565]; // TrueType / 'OTTO' / 'true'

/** 讀字型檔的 name 表；不是 TTF／OTF 回傳 null。label 優先取繁體中文（0x404）名稱。 */
export function parseFontNames(buf) {
  try {
    if (!SFNT_TAGS.includes(buf.readUInt32BE(0))) return null;
    let table = 0;
    for (let i = 0; i < buf.readUInt16BE(4); i++) {
      const rec = 12 + i * 16;
      if (buf.toString('latin1', rec, rec + 4) === 'name') table = buf.readUInt32BE(rec + 8);
    }
    if (!table) return null;
    const strings = table + buf.readUInt16BE(table + 4);
    const found = [];
    for (let i = 0; i < buf.readUInt16BE(table + 2); i++) {
      const rec = table + 6 + i * 12;
      const nameId = buf.readUInt16BE(rec + 6);
      if (buf.readUInt16BE(rec) !== 3 || (nameId !== 1 && nameId !== 16)) continue;
      const start = strings + buf.readUInt16BE(rec + 10);
      const raw = Buffer.from(buf.subarray(start, start + buf.readUInt16BE(rec + 8)));
      found.push({ nameId, lang: buf.readUInt16BE(rec + 4), text: raw.swap16().toString('utf16le').trim() });
    }
    const pick = (lang) => found.find((n) => n.nameId === 16 && n.lang === lang) || found.find((n) => n.nameId === 1 && n.lang === lang);
    const family = (pick(0x409) || found[0])?.text;
    return family ? { family, label: pick(0x404)?.text || family } : null;
  } catch {
    return null;
  }
}

/** 以檔頭魔術數字判斷字型副檔名（otf / ttf）；非 sfnt 回傳 null */
export function detectFontExt(buf) {
  if (!buf || buf.length < 12) return null;
  const tag = buf.readUInt32BE(0);
  if (!SFNT_TAGS.includes(tag)) return null;
  return tag === 0x4f54544f ? 'otf' : 'ttf';
}

/** 以檔頭魔術數字判斷背景圖格式（不信任副檔名）；不支援回傳 null */
export function detectImageExt(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** 由字族名產生穩定 slug（僅 a-z0-9-），中文字族名無法轉換時退回雜湊由呼叫端處理 */
export function slugifyFamily(family) {
  return String(family || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
}
