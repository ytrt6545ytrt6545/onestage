/**
 * OneStage (壹舞台) — 0-DOM 大慈恩講次頁面 404/410 預檢器
 * - 以輕量 HEAD 請求預檢 amrtf.org 網址，遇 404/410 明確擋下，逾時或離線回傳 unknown 放行不誤擋
 * - 內建 10 分鐘記憶體快取避免重複打官網
 */

const CACHE_TTL_MS = 10 * 60 * 1000;

export function createAmrtfPageChecker({ fetchImpl = globalThis.fetch, timeoutMs = 1500 } = {}) {
  const cache = new Map(); // url -> { status, httpStatus, checkedAt }

  async function checkUrl(rawUrl) {
    const url = String(rawUrl || '').trim();
    if (!/^https?:\/\/(?:www\.)?amrtf\.org\//i.test(url)) {
      return { status: 'unknown', httpStatus: 0, url };
    }
    const cached = cache.get(url);
    if (cached && Date.now() - cached.checkedAt < CACHE_TTL_MS) {
      return { ...cached, url, cached: true };
    }
    if (typeof fetchImpl !== 'function') {
      return { status: 'unknown', httpStatus: 0, url };
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { method: 'HEAD', redirect: 'follow', signal: ctrl.signal });
      const code = Number(res?.status) || 0;
      const status = code === 404 || code === 410 ? 'not_found' : code >= 200 && code < 400 ? 'ok' : 'unknown';
      const entry = { status, httpStatus: code, checkedAt: Date.now() };
      cache.set(url, entry);
      return { ...entry, url, cached: false };
    } catch {
      return { status: 'unknown', httpStatus: 0, url, cached: false };
    } finally {
      clearTimeout(timer);
    }
  }

  return { checkUrl };
}
