/**
 * T-05 DSK 自訂背景圖／字型資產 — 0-DOM 單元測試
 * 涵蓋：TTF name 表解析、圖片魔術數字、隔離複製與「重啟」還原、CommandBus 全流程、刪除脫鉤、
 * Google 字型下載（fetch 注入）、本機字型掃描（純 Node），以及指令 Schema 契約。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseFontNames, detectImageExt, detectFontExt } from '../src/cartridges/dsk-assets/font-name-parser.mjs';
import { createDskAssetsStore } from '../src/cartridges/dsk-assets/dsk-assets-store.mjs';
import { createStageStore } from '../src/core/stage-store.mjs';
import { COMMAND_SPECS } from '../src/core/command-schema.mjs';
import { normalizeFontId, normalizeOverlayDesign, resolveFontCssFamily } from '../src/core/overlay-design.mjs';

/** 組一個只有 name 表的最小 sfnt：family(英) + 繁中顯示名 */
function makeFont({ family = 'Test Sans', zh = '測試黑體', magic = 0x00010000 } = {}) {
  const enc = (s) => Buffer.from(s, 'utf16le').swap16();
  const recs = [
    { lang: 0x409, id: 1, str: enc(family) },
    { lang: 0x404, id: 1, str: enc(zh) }
  ];
  const head = Buffer.alloc(6 + recs.length * 12);
  head.writeUInt16BE(0, 0);
  head.writeUInt16BE(recs.length, 2);
  head.writeUInt16BE(head.length, 4);
  let off = 0;
  recs.forEach((r, i) => {
    const p = 6 + i * 12;
    head.writeUInt16BE(3, p); head.writeUInt16BE(1, p + 2); head.writeUInt16BE(r.lang, p + 4);
    head.writeUInt16BE(r.id, p + 6); head.writeUInt16BE(r.str.length, p + 8); head.writeUInt16BE(off, p + 10);
    off += r.str.length;
  });
  const table = Buffer.concat([head, ...recs.map((r) => r.str)]);
  const dir = Buffer.alloc(12 + 16);
  dir.writeUInt32BE(magic, 0);
  dir.writeUInt16BE(1, 4);
  dir.write('name', 12, 'latin1');
  dir.writeUInt32BE(28, 20);
  dir.writeUInt32BE(table.length, 24);
  return Buffer.concat([dir, table]);
}

// 1x1 透明 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dsk-assets-'));

test('parseFontNames 讀出英文字族與繁中顯示名；非字型回 null', () => {
  const names = parseFontNames(makeFont());
  assert.deepEqual(names, { family: 'Test Sans', label: '測試黑體' });
  assert.equal(parseFontNames(Buffer.from('this is not a font at all')), null);
  assert.equal(parseFontNames(Buffer.alloc(3)), null);
  assert.equal(detectFontExt(makeFont({ magic: 0x4f54544f })), 'otf');
  assert.equal(detectFontExt(makeFont()), 'ttf');
});

test('detectImageExt 看魔術數字不看副檔名', () => {
  assert.equal(detectImageExt(PNG), 'png');
  assert.equal(detectImageExt(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)])), 'jpg');
  assert.equal(detectImageExt(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')])), 'webp');
  assert.equal(detectImageExt(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
});

test('倉庫：隔離複製、清單、重啟還原、刪除', () => {
  const dir = tmp();
  const a = createDskAssetsStore({ dir });
  const img = a.addImage(PNG, { label: '法會底圖' });
  const font = a.addFont(makeFont(), { source: 'local' });
  assert.match(img.id, /^img:[a-f0-9]{12}$/);
  assert.equal(font.id, 'user:test-sans');
  // 檔案真的被複製進隔離資料夾
  assert.ok(fs.existsSync(path.join(dir, 'images', img.file)));
  assert.ok(fs.existsSync(path.join(dir, 'fonts', 'test-sans', 'test-sans.ttf')));

  // 「重啟」：同資料夾新建倉庫，清單與網址完整還原
  const b = createDskAssetsStore({ dir });
  const snap = b.snapshot();
  assert.equal(snap.backdrops.length, 1);
  assert.equal(snap.backdrops[0].label, '法會底圖');
  assert.equal(snap.backdrops[0].url, `/dsk-assets/images/${img.file}`);
  assert.equal(snap.fonts[0].cssFamily, 'os-user-test-sans');
  assert.equal(snap.fonts[0].url, '/dsk-assets/fonts/test-sans/test-sans.ttf');

  // 相同內容重複匯入不會長出第二筆
  b.addImage(PNG, { label: '同一張' });
  assert.equal(b.snapshot().backdrops.length, 1);

  assert.equal(b.removeAsset(font.id), true);
  assert.equal(b.removeAsset('img:nope'), false);
  assert.ok(!fs.existsSync(path.join(dir, 'fonts', 'test-sans')));
  assert.equal(createDskAssetsStore({ dir }).snapshot().fonts.length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('倉庫拒絕：假圖片、非字型、空檔、超大檔', () => {
  const dir = tmp();
  const s = createDskAssetsStore({ dir });
  assert.throws(() => s.addImage(Buffer.from('not an image, just text....'), {}), /PNG／JPG／WEBP/);
  assert.throws(() => s.addFont(Buffer.from('not a font file at all'), {}), /TTF／OTF/);
  assert.throws(() => s.addImage(Buffer.alloc(0), {}), /空的/);
  assert.throws(() => s.addImage(Buffer.alloc(20 * 1024 * 1024 + 1), {}), /20 MB/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('ID 規格：user:* 字型與 img:* 背景可通過正規化；亂填退回預設', () => {
  assert.equal(normalizeFontId('user:test-sans'), 'user:test-sans');
  assert.equal(normalizeFontId('user:../../x'), 'system');
  assert.match(resolveFontCssFamily('user:test-sans'), /^"os-user-test-sans"/);
  const d = normalizeOverlayDesign({ layout: 'plaque', backdrop: 'img:abcdef123456', fontId: 'user:test-sans' }, 'clock');
  assert.equal(d.backdrop, 'img:abcdef123456');
  assert.equal(normalizeOverlayDesign({ layout: 'box', backdrop: 'img:abcdef123456' }, 'clock').backdrop, '');
  assert.equal(normalizeOverlayDesign({ layout: 'plaque', backdrop: 'img:<script>' }, 'clock').backdrop, '');
});

test('Schema 契約：8 個 DSK_ASSET_* 指令皆在 CommandBus，且每個都有說明', () => {
  const names = ['IMPORT_IMAGE', 'IMPORT_FONT', 'WEBFONT', 'REMOVE', 'APPLY', 'LIST', 'CATALOG', 'LOCAL_FONTS'].map((n) => `DSK_ASSET_${n}`);
  for (const n of names) {
    assert.ok(COMMAND_SPECS[n], `${n} 缺規格`);
    assert.ok(COMMAND_SPECS[n].description.length > 8);
  }
});

function makeBus(dir, extra = {}) {
  const assets = createDskAssetsStore({ dir, ...extra });
  const effects = [];
  const store = createStageStore({
    initialDskAssets: assets.snapshot(),
    onEffect: async (eff) => {
      effects.push(eff.type);
      return eff.type === 'DSK_ASSET_OP' ? assets.run(eff) : null;
    }
  });
  return { assets, store, effects };
}

test('CommandBus：匯入→套用→最愛格→刪除脫鉤，錯誤路徑回明確代碼', async () => {
  const dir = tmp();
  const src = tmp();
  const imgFile = path.join(src, 'bg.png');
  const fontFile = path.join(src, 'x.ttf');
  fs.writeFileSync(imgFile, PNG);
  fs.writeFileSync(fontFile, makeFont());
  const { store, effects } = makeBus(dir);

  const i = await store.dispatch({ cmd: 'DSK_ASSET_IMPORT_IMAGE', filePath: imgFile, label: '測試背景' });
  assert.equal(i.ok, true, JSON.stringify(i));
  const imgId = i.result.asset.id;
  const f = await store.dispatch({ cmd: 'DSK_ASSET_IMPORT_FONT', filePath: fontFile });
  assert.equal(f.ok, true, JSON.stringify(f));
  const fontId = f.result.asset.id;
  assert.equal(store.getState().dsk.assets.backdrops.length, 1);
  assert.equal(store.getState().dsk.assets.fonts.length, 1);

  // 套用背景圖到倒數：預設 box 版式會自動升為 plaque，否則看不到
  const ap = await store.dispatch({ cmd: 'DSK_ASSET_APPLY', assetId: imgId, target: 'countdown', visible: true, favoriteSlot: 2 });
  assert.equal(ap.ok, true, JSON.stringify(ap));
  let st = store.getState();
  assert.equal(st.dsk.countdown.backdrop, imgId);
  assert.equal(st.dsk.countdown.layout, 'plaque');
  assert.equal(st.dsk.countdown.visible, true);
  assert.equal(st.dskFavorites.channels.tmr.backdrop[2], imgId);
  assert.ok(effects.includes('DSK_FAVORITES_PERSIST'));

  // 套用字型到字卡與時鐘
  await store.dispatch({ cmd: 'DSK_ASSET_APPLY', assetId: fontId, target: 'card', favoriteSlot: 0 });
  await store.dispatch({ cmd: 'DSK_ASSET_APPLY', assetId: fontId, target: 'clock' });
  st = store.getState();
  assert.equal(st.dsk.card.fontId, fontId);
  assert.equal(st.dsk.clock.fontId, fontId);
  assert.equal(st.dskFavorites.channels.card.font[0], fontId);

  // 既有 DSK_SET_* 也能直接吃 user:* / img:*
  const direct = await store.dispatch({ cmd: 'DSK_SET_COUNTDOWN', visible: true, seconds: 60, layout: 'hero', backdrop: imgId, fontId });
  assert.equal(direct.ok, true);
  assert.equal(store.getState().dsk.countdown.backdrop, imgId);

  // 錯誤路徑
  const e1 = await store.dispatch({ cmd: 'DSK_ASSET_APPLY', assetId: imgId, target: 'card' });
  assert.equal(e1.code, 'ASSET_TARGET_MISMATCH');
  const e2 = await store.dispatch({ cmd: 'DSK_ASSET_APPLY', assetId: 'user:ghost', target: 'clock' });
  assert.equal(e2.code, 'ASSET_NOT_FOUND');
  const e3 = await store.dispatch({ cmd: 'DSK_ASSET_IMPORT_IMAGE', filePath: path.join(src, 'missing.png') });
  assert.equal(e3.ok, false);
  const bad = path.join(src, 'fake.png');
  fs.writeFileSync(bad, 'just text pretending to be a png');
  const e4 = await store.dispatch({ cmd: 'DSK_ASSET_IMPORT_IMAGE', filePath: bad });
  assert.equal(e4.code, 'ASSET_OP_FAILED');
  assert.equal(store.getState().dsk.assets.backdrops.length, 1, '失敗匯入不可污染清單');

  // 刪除：引用它的時鐘／倒數／字卡自動退回預設
  const rm = await store.dispatch({ cmd: 'DSK_ASSET_REMOVE', assetId: fontId });
  assert.equal(rm.ok, true);
  await store.dispatch({ cmd: 'DSK_ASSET_REMOVE', assetId: imgId });
  st = store.getState();
  assert.equal(st.dsk.card.fontId, 'system');
  assert.equal(st.dsk.clock.fontId, 'system');
  assert.equal(st.dsk.countdown.fontId, 'system');
  assert.equal(st.dsk.countdown.backdrop, '');
  assert.deepEqual(st.dsk.assets, { fonts: [], backdrops: [] });
  assert.equal((await store.dispatch({ cmd: 'DSK_ASSET_REMOVE', assetId: imgId })).code, 'ASSET_NOT_FOUND');

  // 沒有主進程效果層時要明確失敗而非靜默
  const bare = createStageStore({});
  assert.equal((await bare.dispatch({ cmd: 'DSK_ASSET_LIST' })).code, 'ASSET_EFFECT_UNAVAILABLE');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(src, { recursive: true, force: true });
});

test('重啟持久化：新 StageStore 以磁碟快照還原 state.dsk.assets', async () => {
  const dir = tmp();
  const src = tmp();
  const imgFile = path.join(src, 'bg.png');
  fs.writeFileSync(imgFile, PNG);
  const first = makeBus(dir);
  const r = await first.store.dispatch({ cmd: 'DSK_ASSET_IMPORT_IMAGE', filePath: imgFile, label: '重啟測試' });
  const second = makeBus(dir); // 模擬 Electron 重啟
  const a = second.store.getState().dsk.assets;
  assert.equal(a.backdrops.length, 1);
  assert.equal(a.backdrops[0].id, r.result.asset.id);
  assert.equal(a.backdrops[0].label, '重啟測試');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(src, { recursive: true, force: true });
});

test('Google 字型：注入 fetch 下載→存入；離線時目錄退回內建繁中名單', async () => {
  const dir = tmp();
  const fontBuf = makeFont({ family: 'Web Serif', zh: '網路宋體' });
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    const u = String(url);
    if (u.includes('metadata/fonts')) {
      return { ok: true, text: async () => `)]}'\n${JSON.stringify({ familyMetadataList: [{ family: 'Web Serif', category: 'Serif', subsets: ['chinese-traditional'] }] })}` };
    }
    if (u.includes('fonts.googleapis.com')) return { ok: true, status: 200, text: async () => 'src: url(https://fonts.gstatic.com/s/webserif/v1/x.ttf) format("truetype");' };
    if (u.includes('fonts.gstatic.com')) return { ok: true, status: 200, arrayBuffer: async () => fontBuf.buffer.slice(fontBuf.byteOffset, fontBuf.byteOffset + fontBuf.length) };
    return { ok: false, status: 404 };
  };
  const { store } = makeBus(dir, { fetchImpl });
  const cat = await store.dispatch({ cmd: 'DSK_ASSET_CATALOG', tcOnly: true });
  assert.equal(cat.result.online, true);
  assert.equal(cat.result.families[0].family, 'Web Serif');
  const w = await store.dispatch({ cmd: 'DSK_ASSET_WEBFONT', family: 'Web Serif' });
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.equal(w.result.asset.id, 'user:web-serif');
  assert.ok(calls.some((c) => c.includes('wght@700')), '先要粗體');
  const missing = await store.dispatch({ cmd: 'DSK_ASSET_WEBFONT', family: 'No Such Font' });
  assert.equal(missing.ok, false);

  const offline = makeBus(tmp(), { fetchImpl: async () => { throw new Error('offline'); } });
  const oc = await offline.store.dispatch({ cmd: 'DSK_ASSET_CATALOG' });
  assert.equal(oc.result.online, false);
  assert.ok(oc.result.families.some((f) => f.family === 'Noto Serif TC'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('本機字型掃描：純 Node 讀檔解析，不執行任何腳本', async () => {
  const dir = tmp();
  const fontsDir = tmp();
  fs.writeFileSync(path.join(fontsDir, 'a.ttf'), makeFont({ family: 'Local A', zh: '本機甲' }));
  fs.writeFileSync(path.join(fontsDir, 'broken.ttf'), 'garbage');
  fs.writeFileSync(path.join(fontsDir, 'readme.txt'), 'x');
  const { store } = makeBus(dir, { localFontDirs: [fontsDir, path.join(fontsDir, 'not-exist')] });
  const r = await store.dispatch({ cmd: 'DSK_ASSET_LOCAL_FONTS' });
  assert.equal(r.ok, true);
  assert.equal(r.result.localFonts.length, 1);
  assert.equal(r.result.localFonts[0].family, 'Local A');
  // 掃到的清單可直接餵給匯入指令
  const imp = await store.dispatch({ cmd: 'DSK_ASSET_IMPORT_FONT', filePath: r.result.localFonts[0].filePath });
  assert.equal(imp.result.asset.id, 'user:local-a');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(fontsDir, { recursive: true, force: true });
});
