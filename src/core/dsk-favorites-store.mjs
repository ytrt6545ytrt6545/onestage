/**
 * OneStage (壹舞台) — 0-DOM DSK 4 格視覺收藏庫與自訂版型磁碟持久化倉庫
 */

import fs from 'node:fs';
import path from 'node:path';
import { normalizeFavorites, normalizeOverlayTemplate } from './overlay-design.mjs';

export function createDskFavoritesStore({ dataDir }) {
  const filePath = path.join(dataDir, 'dsk-favorites.json');

  function load() {
    try {
      if (!fs.existsSync(filePath)) return normalizeFavorites({});
      const raw = fs.readFileSync(filePath, 'utf8').trim();
      return normalizeFavorites(raw ? JSON.parse(raw) : {});
    } catch {
      return normalizeFavorites({});
    }
  }

  function save(favorites) {
    const clean = normalizeFavorites(favorites);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(clean, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
    return clean;
  }

  function saveCustomTemplate(templateObj) {
    const cur = load();
    const tpl = normalizeOverlayTemplate(templateObj);
    if (!tpl) return cur;
    const idx = cur.templates.findIndex((t) => t.id === tpl.id);
    if (idx >= 0) cur.templates[idx] = tpl;
    else cur.templates.unshift(tpl);
    return save(cur);
  }

  return {
    filePath,
    load,
    save,
    saveCustomTemplate
  };
}
