/**
 * OneStage (壹舞台) — 剪映式雲端素材庫卡匣（GitHub 固定 Release: cloud-assets）
 * - 純 Node.js fetch + 本機快取，零外部腳本
 * - 遠端離線／404 時靜默降級回傳本機快取，絕不卡啟動
 * - 第一次使用才下載進永久素材庫（data/library/files/），支援強制重下覆蓋原版
 */

import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_CLOUD_CATALOG_URL =
  'https://github.com/ytrt6545ytrt6545/onestage/releases/download/cloud-assets/catalog.json';

const ALLOWED_TYPES = new Set(['ppt', 'pdf', 'word', 'video', 'image', 'audio', 'web', 'text']);

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function normalizeCatalogEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const type = typeof raw.type === 'string' ? raw.type.trim().toLowerCase() : '';
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  const url = typeof raw.url === 'string' ? raw.url.trim() : '';
  if (!id || !ALLOWED_TYPES.has(type) || !/^https?:\/\//i.test(url)) return null;
  const fileName = typeof raw.fileName === 'string' && raw.fileName.trim()
    ? raw.fileName.trim()
    : path.basename(url.split('?')[0]) || `${id}`;
  return {
    id,
    type,
    title: title || fileName,
    url,
    fileName,
    sizeBytes: Number(raw.sizeBytes) > 0 ? Math.round(Number(raw.sizeBytes)) : 0,
    category: typeof raw.category === 'string' ? raw.category.trim() : '',
    meta: raw.meta && typeof raw.meta === 'object' ? structuredClone(raw.meta) : {}
  };
}

function annotateWithLocalLibrary(entries, localItems) {
  const byId = new Map();
  const byCloudId = new Map();
  for (const it of localItems || []) {
    if (it?.id) byId.set(it.id, it);
    if (it?.meta?.cloudId) byCloudId.set(it.meta.cloudId, it);
  }
  return entries.map((e) => {
    const local = byCloudId.get(e.id) || byId.get(e.id) || null;
    return {
      ...e,
      downloaded: Boolean(local),
      localLibraryId: local?.id || null
    };
  });
}

async function fetchWithTimeout(fetchFn, url, timeoutMs = 8000) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    return await fetchFn(url, {
      headers: { 'User-Agent': 'onestage-cloud-library' },
      ...(ctrl ? { signal: ctrl.signal } : {})
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createCloudLibrary({
  dataDir,
  libraryStore,
  catalogUrl = process.env.ONESTAGE_CLOUD_ASSETS_URL || DEFAULT_CLOUD_CATALOG_URL,
  fetchFn = globalThis.fetch
} = {}) {
  const cacheFile = path.join(dataDir, 'library', 'cloud-catalog-cache.json');
  const tmpDir = path.join(dataDir, 'library', '.cloud-tmp');

  function readCachedEntries() {
    const raw = readJsonSafe(cacheFile, []);
    const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.items) ? raw.items : []);
    return list.map(normalizeCatalogEntry).filter(Boolean);
  }

  function getAnnotatedList(entries = readCachedEntries()) {
    const localItems = libraryStore?.loadAll?.()?.items || [];
    return annotateWithLocalLibrary(entries, localItems);
  }

  async function syncCatalog(opts = {}) {
    const fn = opts.fetchFn || fetchFn;
    if (typeof fn !== 'function' || !catalogUrl) {
      return { ok: true, offline: true, source: 'cache', items: getAnnotatedList() };
    }
    try {
      const res = await fetchWithTimeout(fn, catalogUrl, opts.timeoutMs || 8000);
      if (!res || !res.ok) {
        return { ok: true, offline: true, source: 'cache', status: res?.status || 0, items: getAnnotatedList() };
      }
      const data = await res.json();
      const rawList = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : null);
      if (!rawList) {
        return { ok: true, offline: true, source: 'cache', items: getAnnotatedList() };
      }
      const entries = rawList.map(normalizeCatalogEntry).filter(Boolean);
      writeJsonAtomic(cacheFile, { updatedAt: Date.now(), items: entries });
      return { ok: true, offline: false, source: 'remote', items: getAnnotatedList(entries) };
    } catch {
      return { ok: true, offline: true, source: 'cache', items: getAnnotatedList() };
    }
  }

  async function downloadCloudItem(cloudId, { force = false, fetchFn: customFetch = null } = {}) {
    const id = String(cloudId || '').trim();
    if (!id) {
      return { ok: false, code: 'CLOUD_ID_MISSING', error: '缺少雲端素材 ID' };
    }
    let entries = readCachedEntries();
    let entry = entries.find((e) => e.id === id);
    if (!entry) {
      const synced = await syncCatalog({ fetchFn: customFetch || fetchFn });
      entries = synced.items || [];
      entry = entries.find((e) => e.id === id);
    }
    if (!entry) {
      return { ok: false, code: 'CLOUD_ITEM_NOT_FOUND', error: `雲端素材清單找不到「${id}」` };
    }

    const existing = (libraryStore?.loadAll?.()?.items || []).find((it) => it.meta?.cloudId === id || it.id === id);
    if (existing && !force) {
      return {
        ok: true,
        cached: true,
        item: existing,
        items: libraryStore.loadAll().items,
        cloudLibrary: getAnnotatedList(entries)
      };
    }

    if (entry.type === 'web' || entry.type === 'text') {
      const added = libraryStore.addItem({
        id: entry.id,
        type: entry.type,
        title: entry.title,
        source: entry.url,
        meta: { ...entry.meta, cloudId: entry.id, cloudUrl: entry.url, cloudFileName: entry.fileName, downloadedAt: Date.now() }
      });
      return { ok: true, item: added.item, items: added.items, cloudLibrary: getAnnotatedList(entries) };
    }

    const fn = customFetch || fetchFn;
    if (typeof fn !== 'function') {
      return { ok: false, code: 'CLOUD_DOWNLOAD_FAILED', error: '目前環境不支援 HTTP 下載' };
    }

    fs.mkdirSync(tmpDir, { recursive: true });
    const safeFileName = path.basename(entry.fileName).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || `${entry.id}`;
    const tmpFile = path.join(tmpDir, `${entry.id}-${Date.now()}-${safeFileName}`);
    const partialFile = `${tmpFile}.part`;

    try {
      const res = await fetchWithTimeout(fn, entry.url, 60000);
      if (!res || !res.ok) {
        return { ok: false, code: 'CLOUD_DOWNLOAD_FAILED', error: `下載失敗（HTTP ${res?.status || 'ERR'}）：${entry.title}` };
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0) {
        return { ok: false, code: 'CLOUD_DOWNLOAD_FAILED', error: `下載檔案是空的：${entry.title}` };
      }
      fs.writeFileSync(partialFile, buf);
      fs.renameSync(partialFile, tmpFile);

      const added = libraryStore.addItem({
        id: entry.id,
        type: entry.type,
        title: entry.title,
        source: tmpFile,
        fileName: entry.fileName,
        meta: {
          ...entry.meta,
          cloudId: entry.id,
          cloudUrl: entry.url,
          cloudFileName: entry.fileName,
          sizeBytes: buf.length,
          downloadedAt: Date.now()
        }
      });
      return {
        ok: true,
        item: added.item,
        items: added.items,
        cloudLibrary: getAnnotatedList(entries)
      };
    } catch (err) {
      return { ok: false, code: 'CLOUD_DOWNLOAD_FAILED', error: `下載雲端素材失敗：${err?.message || err}` };
    } finally {
      try { fs.rmSync(partialFile, { force: true }); } catch {}
      try { fs.rmSync(tmpFile, { force: true }); } catch {}
    }
  }

  return {
    catalogUrl,
    syncCatalog,
    downloadCloudItem,
    getAnnotatedList
  };
}
