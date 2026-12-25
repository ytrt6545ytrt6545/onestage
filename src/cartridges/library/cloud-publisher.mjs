/**
 * OneStage (壹舞台) — 雲端共用素材庫管理員推送卡匣 (GitHub Releases: cloud-assets)
 * - 權杖僅保存於本機 dataDir/cloud-admin.json，絕不隨安裝檔散布，也不回傳明文 Token 給前端
 * - 智慧差量上傳：依遠端檔名與 sizeBytes 比對，未變動檔案直接跳過
 * - 遠端檔名使用安全英數 (<id><ext>) 避免網址亂碼；catalog.json 保留中文 fileName 供下載端原名還原
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const DEFAULT_CLOUD_REPO = 'ytrt6545ytrt6545/onestage';
export const DEFAULT_CLOUD_TAG = 'cloud-assets';
const FILE_TYPES = new Set(['ppt', 'pdf', 'word', 'video', 'image', 'audio']);
const TOKEN_HELP_URL = 'https://github.com/settings/personal-access-tokens/new';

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

function normalizeSelectedIds(ids) {
  if (!Array.isArray(ids)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of ids) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function makeRemoteSafeName(itemId, rawName) {
  const stem = String(itemId || 'asset').replace(/[^A-Za-z0-9._-]/g, '_') || 'asset';
  const ext = path.extname(String(rawName || '')).replace(/[^A-Za-z0-9.]/g, '');
  return `${stem}${ext}`;
}

function ghHeaders(token, extra = {}) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'onestage-cloud-publisher',
    ...extra
  };
}

export function createCloudPublisher({
  dataDir,
  libraryStore,
  cloudLibrary = null,
  fetchFn = globalThis.fetch,
  env = process.env
} = {}) {
  const configFile = path.join(dataDir, 'cloud-admin.json');

  function readConfig() {
    const raw = readJsonSafe(configFile, {});
    return {
      token: typeof raw?.token === 'string' ? raw.token.trim() : '',
      repo: typeof raw?.repo === 'string' && raw.repo.trim() ? raw.repo.trim() : DEFAULT_CLOUD_REPO,
      tag: typeof raw?.tag === 'string' && raw.tag.trim() ? raw.tag.trim() : DEFAULT_CLOUD_TAG,
      selectedIds: normalizeSelectedIds(raw?.selectedIds)
    };
  }

  function writeConfig(next) {
    writeJsonAtomic(configFile, next);
  }

  function resolveEffectiveToken(cfg) {
    return cfg.token || String(env?.ONESTAGE_CLOUD_PUBLISH_TOKEN || '').trim();
  }

  function buildStatus(cfg) {
    const token = resolveEffectiveToken(cfg);
    return {
      enabled: Boolean(token),
      repo: cfg.repo,
      tag: cfg.tag,
      selectedIds: cfg.selectedIds,
      tokenHint: token ? `…${token.slice(-4)}` : ''
    };
  }

  function getAdminStatus() {
    return buildStatus(readConfig());
  }

  function saveToken(token, { repo, tag } = {}) {
    const cfg = readConfig();
    const cleanToken = String(token || '').trim();
    const next = {
      ...cfg,
      token: cleanToken,
      repo: typeof repo === 'string' && repo.trim() ? repo.trim() : cfg.repo,
      tag: typeof tag === 'string' && tag.trim() ? tag.trim() : cfg.tag
    };
    writeConfig(next);
    return buildStatus(next);
  }

  function clearToken() {
    const cfg = readConfig();
    const next = { ...cfg, token: '' };
    writeConfig(next);
    return buildStatus(next);
  }

  function importFromGhCli() {
    try {
      const raw = execFileSync('gh', ['auth', 'token'], {
        encoding: 'utf8',
        timeout: 5000,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore']
      });
      const token = String(raw || '').trim();
      if (!token) throw new Error('empty');
      return { ok: true, status: saveToken(token) };
    } catch {
      return {
        ok: false,
        error: '找不到本機 GitHub CLI 登入資訊，請手動貼上 Token',
        tokenHelpUrl: TOKEN_HELP_URL
      };
    }
  }

  function setSelectedIds(ids) {
    const cfg = readConfig();
    const next = { ...cfg, selectedIds: normalizeSelectedIds(ids) };
    writeConfig(next);
    return buildStatus(next);
  }

  async function ensureRelease(fn, repo, tag, token) {
    const tagUrl = `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`;
    const getRes = await fn(tagUrl, { headers: ghHeaders(token) });
    if (getRes && getRes.ok) {
      return await getRes.json();
    }
    if (getRes && getRes.status !== 404) {
      throw new Error(`讀取 Release 失敗（HTTP ${getRes.status}）`);
    }
    const createRes = await fn(`https://api.github.com/repos/${repo}/releases`, {
      method: 'POST',
      headers: ghHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        tag_name: tag,
        name: '雲端共用素材庫 (Cloud Assets)',
        body: 'OneStage 固定雲端共用素材庫（勿設為 Latest Release）',
        draft: false,
        prerelease: true,
        make_latest: 'false'
      })
    });
    if (!createRes || !createRes.ok) {
      throw new Error(`建立 Release 失敗（HTTP ${createRes?.status || 'ERR'}）`);
    }
    return await createRes.json();
  }

  async function deleteAsset(fn, repo, assetId, token) {
    const res = await fn(`https://api.github.com/repos/${repo}/releases/assets/${assetId}`, {
      method: 'DELETE',
      headers: ghHeaders(token)
    });
    if (!res || (!res.ok && res.status !== 404)) {
      throw new Error(`移除舊雲端附件失敗（HTTP ${res?.status || 'ERR'}）`);
    }
  }

  async function uploadAsset(fn, repo, releaseId, assetName, bodyBuf, contentType, token) {
    const url = `https://uploads.github.com/repos/${repo}/releases/${releaseId}/assets?name=${encodeURIComponent(assetName)}`;
    const res = await fn(url, {
      method: 'POST',
      headers: ghHeaders(token, {
        'Content-Type': contentType,
        'Content-Length': String(bodyBuf.length)
      }),
      body: bodyBuf
    });
    if (!res || !res.ok) {
      throw new Error(`上傳「${assetName}」失敗（HTTP ${res?.status || 'ERR'}）`);
    }
    return await res.json();
  }

  async function publishSelected({ libraryIds, fetchFn: customFetch = null } = {}) {
    const cfg = Array.isArray(libraryIds) ? (() => {
      const next = { ...readConfig(), selectedIds: normalizeSelectedIds(libraryIds) };
      writeConfig(next);
      return next;
    })() : readConfig();

    const token = resolveEffectiveToken(cfg);
    if (!token) {
      return { ok: false, code: 'CLOUD_ADMIN_NO_TOKEN', error: '尚未解鎖雲端素材管理員權杖' };
    }
    const fn = customFetch || fetchFn;
    if (typeof fn !== 'function') {
      return { ok: false, code: 'CLOUD_PUBLISH_UNAVAILABLE', error: '目前環境不支援 HTTP 上傳' };
    }

    try {
      const release = await ensureRelease(fn, cfg.repo, cfg.tag, token);
      const assetMap = new Map();
      for (const a of Array.isArray(release?.assets) ? release.assets : []) {
        if (a?.name) assetMap.set(a.name, a);
      }

      const localItems = libraryStore?.loadAll?.()?.items || [];
      const itemById = new Map(localItems.map((it) => [it.id, it]));
      const catalogEntries = [];
      let uploadedCount = 0;
      let skippedCount = 0;

      for (const id of cfg.selectedIds) {
        const item = itemById.get(id);
        if (!item) continue;

        if (FILE_TYPES.has(item.type)) {
          const srcPath = item.storedFile || item.source || '';
          if (!srcPath || !fs.existsSync(srcPath)) continue;
          const stat = fs.statSync(srcPath);
          const displayFileName = item.fileName || path.basename(srcPath);
          const remoteName = makeRemoteSafeName(item.id, displayFileName);
          const existing = assetMap.get(remoteName);

          if (existing && Number(existing.size) === stat.size) {
            skippedCount += 1;
          } else {
            if (existing?.id) await deleteAsset(fn, cfg.repo, existing.id, token);
            const buf = fs.readFileSync(srcPath);
            await uploadAsset(fn, cfg.repo, release.id, remoteName, buf, 'application/octet-stream', token);
            uploadedCount += 1;
          }

          catalogEntries.push({
            id: item.id,
            type: item.type,
            title: item.title,
            fileName: displayFileName,
            url: `https://github.com/${cfg.repo}/releases/download/${cfg.tag}/${encodeURIComponent(remoteName)}`,
            sizeBytes: stat.size,
            category: typeof item.meta?.category === 'string' ? item.meta.category : '',
            meta: {}
          });
        } else if (item.type === 'web' && /^https?:\/\//i.test(item.source || '')) {
          catalogEntries.push({
            id: item.id,
            type: item.type,
            title: item.title,
            fileName: item.title,
            url: item.source,
            sizeBytes: 0,
            category: typeof item.meta?.category === 'string' ? item.meta.category : '',
            meta: {}
          });
        }
      }

      const catalogJson = Buffer.from(JSON.stringify({ updatedAt: Date.now(), items: catalogEntries }, null, 2), 'utf8');
      const oldCatalog = assetMap.get('catalog.json');
      if (oldCatalog?.id) await deleteAsset(fn, cfg.repo, oldCatalog.id, token);
      await uploadAsset(fn, cfg.repo, release.id, 'catalog.json', catalogJson, 'application/json', token);

      if (cloudLibrary?.syncCatalog) {
        try { await cloudLibrary.syncCatalog({ fetchFn: fn }); } catch {}
      }

      return {
        ok: true,
        publishedCount: catalogEntries.length,
        uploadedCount,
        skippedCount,
        releaseUrl: release?.html_url || '',
        catalogUrl: `https://github.com/${cfg.repo}/releases/download/${cfg.tag}/catalog.json`,
        cloudLibrary: cloudLibrary?.getAnnotatedList ? cloudLibrary.getAnnotatedList(catalogEntries) : []
      };
    } catch (err) {
      return {
        ok: false,
        code: 'CLOUD_PUBLISH_FAILED',
        error: String(err?.message || err)
      };
    }
  }

  return {
    getAdminStatus,
    saveToken,
    clearToken,
    importFromGhCli,
    setSelectedIds,
    publishSelected
  };
}
