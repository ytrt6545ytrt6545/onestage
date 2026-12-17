/**
 * OneStage (壹舞台) — Google Fonts 線上清單與下載（fetch 可注入，離線自動降級）
 * 1:1 移植自 ppt-stage-deck overlay-user-assets.mjs L108–L138。
 */
import { FALLBACK_CATALOG } from './font-name-parser.mjs';

export function createWebFontSource({ fetchImpl = globalThis.fetch } = {}) {
  let catalogCache = null;

  async function catalog() {
    if (catalogCache) return catalogCache;
    try {
      const res = await fetchImpl('https://fonts.google.com/metadata/fonts', { signal: AbortSignal.timeout(20000) });
      const text = await res.text();
      const families = JSON.parse(text.slice(text.indexOf('{'))).familyMetadataList.map((f) => ({
        family: f.family, category: f.category, tc: (f.subsets || []).includes('chinese-traditional')
      }));
      if (!families.length) throw new Error('empty');
      catalogCache = { online: true, families };
      return catalogCache;
    } catch {
      return { online: false, families: [...FALLBACK_CATALOG] };
    }
  }

  /** 下載指定字族的字型檔；回傳 { buf, category } */
  async function download(family) {
    const entry = (await catalog()).families.find((f) => f.family === family);
    if (!entry) throw new Error('清單中沒有這個字型');
    const base = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}`;
    const get = (url) => fetchImpl(url, { headers: { 'User-Agent': 'OneStage' }, signal: AbortSignal.timeout(300000) });
    // 倒數用粗體好讀；沒有粗體的字型退回一般體
    let css = await get(`${base}:wght@700`);
    if (!css.ok) css = await get(base);
    if (!css.ok) throw new Error(`HTTP ${css.status}`);
    const url = (await css.text()).match(/url\((https:\/\/fonts\.gstatic\.com\/[^)\s]+\.(?:ttf|otf))\)/)?.[1];
    if (!url) throw new Error('找不到字型檔下載位置');
    const res = await get(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { buf: Buffer.from(await res.arrayBuffer()), category: entry.category };
  }

  return { catalog, download };
}
