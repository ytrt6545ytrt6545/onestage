/**
 * OneStage (壹舞台) — DSK 自訂背景圖／字型資產倉庫（隔離複製 + 清單持久化）
 * 移植自 ppt-stage-deck overlay-user-assets.mjs L64–L163。
 * 全部放在 <dataDir>/dsk-assets/（fonts/、images/、*.json），重啟後由 snapshot() 還原。
 * 本機已安裝字型清單改為純 Node 讀檔解析 name 表（舊版靠 powershell.exe，OneStage 嚴禁）。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseFontNames, detectFontExt, detectImageExt, slugifyFamily } from './font-name-parser.mjs';
import { createWebFontSource } from './dsk-webfont.mjs';

export const MAX_FONT_BYTES = 60 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const LOCAL_FONT_EXT = new Set(['.ttf', '.otf']);
const LOCAL_FONT_MAX_FILE = 40 * 1024 * 1024;

function defaultLocalFontDirs() {
  const dirs = [];
  if (process.env.WINDIR) dirs.push(path.join(process.env.WINDIR, 'Fonts'));
  if (process.env.LOCALAPPDATA) dirs.push(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts'));
  return dirs;
}

export function createDskAssetsStore({ dir, fetchImpl, localFontDirs = defaultLocalFontDirs() }) {
  const fontsDir = path.join(dir, 'fonts');
  const imagesDir = path.join(dir, 'images');
  const fontsManifest = path.join(dir, 'fonts.json');
  const imagesManifest = path.join(dir, 'images.json');
  const web = createWebFontSource({ fetchImpl });
  let localCache = null;

  const readJson = (file) => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  };
  const writeJson = (file, data) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.part`, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(`${file}.part`, file);
  };

  const fonts = () => (readJson(fontsManifest) || []).filter((f) => fs.existsSync(path.join(fontsDir, f.file)));
  const images = () => (readJson(imagesManifest) || []).filter((f) => fs.existsSync(path.join(imagesDir, f.file)));

  /** 提供給 StageStore.dsk.assets 的可序列化快照（含瀏覽器可直接載入的 /dsk-assets/ 網址） */
  function snapshot() {
    return {
      fonts: fonts().map((f) => ({
        id: f.id, family: f.family, label: f.label, category: f.category, source: f.source,
        cssFamily: `os-${f.id.replace(':', '-')}`, url: `/dsk-assets/fonts/${f.file}`
      })),
      backdrops: images().map((f) => ({ id: f.id, label: f.label, url: `/dsk-assets/images/${f.file}` }))
    };
  }

  function addFont(buf, { source = 'local', category = '自訂' } = {}) {
    if (!buf?.length || buf.length > MAX_FONT_BYTES) throw new Error('字型檔是空的或超過 60 MB');
    const names = parseFontNames(buf);
    const ext = detectFontExt(buf);
    if (!names || !ext) throw new Error('不是可用的 TTF／OTF 字型檔');
    const slug = slugifyFamily(names.family)
      || `f${crypto.createHash('sha256').update(names.family).digest('hex').slice(0, 10)}`;
    // 一個字型一個資料夾：與舊版相同，方便日後整包刪除
    const file = `${slug}/${slug}.${ext}`;
    fs.mkdirSync(path.join(fontsDir, slug), { recursive: true });
    fs.writeFileSync(path.join(fontsDir, file), buf);
    const font = { id: `user:${slug}`, family: names.family, label: names.label, file, category, source };
    writeJson(fontsManifest, [...fonts().filter((f) => f.id !== font.id), font]);
    return font;
  }

  function addImage(buf, { label = '' } = {}) {
    if (!buf?.length || buf.length > MAX_IMAGE_BYTES) throw new Error('圖片是空的或超過 20 MB');
    const ext = detectImageExt(buf);
    if (!ext) throw new Error('只支援 PNG／JPG／WEBP 背景圖');
    const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
    const file = `${hash}.${ext}`;
    fs.mkdirSync(imagesDir, { recursive: true });
    fs.writeFileSync(path.join(imagesDir, file), buf);
    const item = { id: `img:${hash}`, label: String(label || '').trim().slice(0, 30) || `背景圖 ${hash.slice(0, 4)}`, file };
    writeJson(imagesManifest, [...images().filter((f) => f.id !== item.id), item]);
    return item;
  }

  function removeAsset(id) {
    const font = fonts().find((f) => f.id === id);
    if (font) {
      writeJson(fontsManifest, fonts().filter((f) => f.id !== id));
      try { fs.rmSync(path.join(fontsDir, path.dirname(font.file)), { recursive: true, force: true }); } catch { /* 舞台可能還握著檔案，清單已移除即可 */ }
      return true;
    }
    const img = images().find((f) => f.id === id);
    if (img) {
      writeJson(imagesManifest, images().filter((f) => f.id !== id));
      try { fs.rmSync(path.join(imagesDir, img.file), { force: true }); } catch { /* 同上 */ }
      return true;
    }
    return false;
  }

  /** 掃描本機已安裝的 TTF／OTF（純 Node，快取結果；TTC 集合檔略過） */
  async function localFonts() {
    if (localCache) return localCache;
    const out = [];
    for (const d of localFontDirs) {
      let names = [];
      try { names = await fs.promises.readdir(d); } catch { continue; }
      for (const n of names) {
        if (!LOCAL_FONT_EXT.has(path.extname(n).toLowerCase())) continue;
        const full = path.join(d, n);
        try {
          if ((await fs.promises.stat(full)).size > LOCAL_FONT_MAX_FILE) continue;
          const parsed = parseFontNames(await fs.promises.readFile(full));
          if (parsed) out.push({ family: parsed.family, label: parsed.label, filePath: full });
        } catch { /* 單檔讀不了就跳過 */ }
      }
    }
    localCache = out.sort((a, b) => a.label.localeCompare(b.label, 'zh-Hant'));
    return localCache;
  }

  /** 單一入口：effect-router 把 DSK_ASSET_OP 交給這裡；一律回 { assets, ... } 或 { error } */
  async function run(eff) {
    try {
      switch (eff.op) {
        case 'importImage': {
          const buf = await fs.promises.readFile(eff.filePath);
          const item = addImage(buf, { label: eff.label || path.basename(eff.filePath, path.extname(eff.filePath)) });
          return { asset: { id: item.id, kind: 'backdrop', label: item.label }, assets: snapshot() };
        }
        case 'importFont': {
          const buf = await fs.promises.readFile(eff.filePath);
          const font = addFont(buf, { source: 'local', category: '自訂' });
          return { asset: { id: font.id, kind: 'font', label: font.label }, assets: snapshot() };
        }
        case 'webFont': {
          const { buf, category } = await web.download(eff.family);
          const font = addFont(buf, { source: 'web', category });
          return { asset: { id: font.id, kind: 'font', label: font.label }, assets: snapshot() };
        }
        case 'remove':
          if (!removeAsset(eff.assetId)) return { error: `找不到自訂素材 ${eff.assetId}`, code: 'ASSET_NOT_FOUND' };
          return { removed: eff.assetId, assets: snapshot() };
        case 'catalog': {
          const cat = await web.catalog();
          const families = eff.tcOnly ? cat.families.filter((f) => f.tc) : cat.families;
          return { online: cat.online, families: families.slice(0, 200), assets: snapshot() };
        }
        case 'localFonts':
          return { localFonts: await localFonts(), assets: snapshot() };
        case 'list':
          return { assets: snapshot() };
        default:
          return { error: `未知的素材操作 ${eff.op}`, code: 'ASSET_BAD_OP' };
      }
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err), code: 'ASSET_OP_FAILED' };
    }
  }

  return { dir, fontsDir, imagesDir, fonts, images, snapshot, addFont, addImage, removeAsset, localFonts, run };
}
