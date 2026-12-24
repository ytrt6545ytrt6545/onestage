/**
 * OneStage (壹舞台) — 跨場次永久素材庫與 Shotbox 磁碟持久化倉庫 (0-DOM)
 * - 本機檔案匯入時自動隔離複製至 dataDir/library/files/，退出重開絕不遺失
 * - 網址與文字卡直接保存 JSON 元資料
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  createDefaultShotboxConfig,
  normalizeShotboxConfig,
  pruneDeletedLibraryFromShotbox
} from './shotbox-logic.mjs';
import { normalizeRundownList } from './rundown-logic.mjs';
import { normalizeUiLayout } from './layout-dock-logic.mjs';
import { normalizeStudyPrefs } from './study-prefs-logic.mjs';
import { normalizeWorkspaceState, serializeWorkspaceForDisk } from './workspace-profile-logic.mjs';

const FILE_TYPES = new Set(['ppt', 'pdf', 'word', 'video', 'image', 'audio']);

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

export function createLibraryStore({ dataDir }) {
  const libDir = path.join(dataDir, 'library');
  const filesDir = path.join(libDir, 'files');
  const indexFile = path.join(libDir, 'index.json');
  const shotboxFile = path.join(dataDir, 'shotbox.json');
  const rundownFile = path.join(dataDir, 'rundown.json');
  const layoutFile = path.join(dataDir, 'ui-layout.json');
  const studyPrefsFile = path.join(dataDir, 'study-prefs.json');
  const workspaceFile = path.join(dataDir, 'workspace-profiles.json');

  fs.mkdirSync(filesDir, { recursive: true });

  function readLibraryList() {
    const raw = readJsonSafe(indexFile, []);
    if (!Array.isArray(raw)) return [];
    return raw.filter((item) => {
      if (!item || typeof item !== 'object' || !item.id || !item.type) return false;
      if (FILE_TYPES.has(item.type) && item.storedFile) {
        return fs.existsSync(item.storedFile);
      }
      return true;
    });
  }

  function loadAll() {
    const items = readLibraryList();
    const rawShotbox = readJsonSafe(shotboxFile, createDefaultShotboxConfig());
    const shotbox = pruneDeletedLibraryFromShotbox(
      normalizeShotboxConfig(rawShotbox),
      items.map((it) => it.id)
    );
    return { items, shotbox };
  }

  function saveShotbox(config) {
    const norm = normalizeShotboxConfig(config);
    writeJsonAtomic(shotboxFile, norm);
    return norm;
  }

  function loadRundown() {
    const raw = readJsonSafe(rundownFile, []);
    return normalizeRundownList(raw);
  }

  function saveRundown(list) {
    const norm = normalizeRundownList(list);
    writeJsonAtomic(rundownFile, norm);
    return norm;
  }

  function loadUiLayout() {
    return normalizeUiLayout(readJsonSafe(layoutFile, null));
  }

  function saveUiLayout(layout) {
    const norm = normalizeUiLayout(layout);
    writeJsonAtomic(layoutFile, norm);
    return norm;
  }

  function loadStudyPrefs() {
    return normalizeStudyPrefs(readJsonSafe(studyPrefsFile, null));
  }

  function saveStudyPrefs(prefs) {
    const norm = normalizeStudyPrefs(prefs);
    writeJsonAtomic(studyPrefsFile, norm);
    return norm;
  }

  function loadWorkspaceProfiles() {
    return normalizeWorkspaceState(readJsonSafe(workspaceFile, null));
  }

  function saveWorkspaceProfiles(ws) {
    const norm = serializeWorkspaceForDisk(ws);
    writeJsonAtomic(workspaceFile, norm);
    return norm;
  }

  function addItem({ id, type, title, source, meta = {} }) {
    const items = readLibraryList();
    const itemId = (typeof id === 'string' && id.trim()) || `lib-${type}-${crypto.randomBytes(4).toString('hex')}`;
    const existingIdx = items.findIndex((it) => it.id === itemId);

    let storedFile = '';
    let finalSource = String(source || '');
    let fileName = '';

    if (FILE_TYPES.has(type)) {
      const absSrc = path.resolve(finalSource);
      if (!fs.existsSync(absSrc) || !fs.statSync(absSrc).isFile()) {
        throw new Error(`找不到要匯入的素材檔案: ${absSrc}`);
      }
      const ext = path.extname(absSrc);
      fileName = path.basename(absSrc);
      const safeName = `${itemId}${ext}`;
      const destPath = path.join(filesDir, safeName);
      if (path.resolve(destPath) !== absSrc) {
        fs.copyFileSync(absSrc, destPath);
      }
      storedFile = destPath;
      finalSource = destPath;
    }

    const record = {
      id: itemId,
      type,
      title: String(title || fileName || '未命名素材'),
      source: finalSource,
      originalSource: String(source || ''),
      storedFile,
      fileName,
      meta: meta && typeof meta === 'object' ? structuredClone(meta) : {},
      addedAt: Date.now()
    };

    if (existingIdx >= 0) {
      items[existingIdx] = record;
    } else {
      items.push(record);
    }
    writeJsonAtomic(indexFile, items);
    return { item: record, items };
  }

  function removeItem(libraryId) {
    const items = readLibraryList();
    const target = items.find((it) => it.id === libraryId);
    if (!target) {
      return { removed: false, items, shotbox: loadAll().shotbox };
    }
    const nextItems = items.filter((it) => it.id !== libraryId);
    writeJsonAtomic(indexFile, nextItems);

    if (target.storedFile && target.storedFile.startsWith(filesDir) && fs.existsSync(target.storedFile)) {
      try {
        fs.unlinkSync(target.storedFile);
      } catch {}
    }

    const currentShotbox = readJsonSafe(shotboxFile, createDefaultShotboxConfig());
    const nextShotbox = pruneDeletedLibraryFromShotbox(
      currentShotbox,
      nextItems.map((it) => it.id)
    );
    writeJsonAtomic(shotboxFile, nextShotbox);
    return { removed: true, items: nextItems, shotbox: nextShotbox };
  }

  function renameItem(libraryId, title) {
    const cleanTitle = String(title || '').trim().slice(0, 80);
    const items = readLibraryList();
    const target = items.find((it) => it.id === libraryId);
    if (!target || !cleanTitle) return { renamed: false, items };
    target.title = cleanTitle;
    writeJsonAtomic(indexFile, items);
    return { renamed: true, item: target, items };
  }

  return {
    loadAll,
    addItem,
    renameItem,
    removeItem,
    saveShotbox,
    loadRundown,
    saveRundown,
    loadUiLayout,
    saveUiLayout,
    loadStudyPrefs,
    saveStudyPrefs,
    loadWorkspaceProfiles,
    saveWorkspaceProfiles
  };
}
