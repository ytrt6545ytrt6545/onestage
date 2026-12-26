/**
 * 五大現場實戰升級單元測試：
 * 1. stage-media-logic（預設停在尾格、4 種結尾模式、主視覺）
 * 2. StageStore + STAGE_MEDIA_SET + MEDIA_CONTROL(ended_to_idle) + LIBRARY_REPLACE_FILE（保留 ID/名稱/流程綁定）
 * 3. cloud-library（GitHub cloud-assets 同步、快取、離線降級、首次下載、強制重下）
 * 4. 靜態 UI 契約（200% 上限、字體縮放移出系統選單、影片進度條移出監視器視窗）
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIDEO_END_ACTIONS, normalizeStageMedia, resolveVideoEndedDispatch } from '../src/core/stage-media-logic.mjs';
import { createLibraryStore } from '../src/core/library-store.mjs';
import { createStageStore } from '../src/core/stage-store.mjs';
import { createCloudLibrary } from '../src/cartridges/library/cloud-library.mjs';
import { createCloudPublisher } from '../src/cartridges/library/cloud-publisher.mjs';
import { COMMAND_SPECS } from '../src/core/command-schema.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('stage-media-logic：預設 hold 停在尾格，四種結尾模式與主視覺派發正確', () => {
  assert.deepEqual(VIDEO_END_ACTIONS, ['hold', 'black', 'keyvisual', 'loop']);
  assert.deepEqual(normalizeStageMedia(null), { videoEndAction: 'hold', keyVisualSource: '', keyVisualTitle: '' });
  assert.equal(normalizeStageMedia({ videoEndAction: 'invalid' }).videoEndAction, 'hold');
  assert.deepEqual(resolveVideoEndedDispatch({ videoEndAction: 'hold' }), { cmd: 'MEDIA_CONTROL', slot: 'pgm', action: 'pause' });
  assert.deepEqual(resolveVideoEndedDispatch({ videoEndAction: 'black' }), { cmd: 'DECK_BLACKOUT', active: true });
  assert.deepEqual(resolveVideoEndedDispatch({ videoEndAction: 'keyvisual', keyVisualSource: 'kv.png' }), { cmd: 'MEDIA_CONTROL', slot: 'pgm', action: 'ended_to_idle' });
  assert.equal(resolveVideoEndedDispatch({ videoEndAction: 'loop' }), null);
});

test('StageStore：STAGE_MEDIA_SET、MEDIA_CONTROL(ended_to_idle) 與 LIBRARY_REPLACE_FILE 完整閉環', async () => {
  for (const cmd of ['STAGE_MEDIA_SET', 'LIBRARY_REPLACE_FILE', 'LIBRARY_CLOUD_SYNC', 'LIBRARY_CLOUD_DOWNLOAD']) {
    assert.ok(COMMAND_SPECS[cmd], `缺少指令規格 ${cmd}`);
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-media-test-'));
  try {
    const libStore = createLibraryStore({ dataDir: tmpDir });
    const srcV1 = path.join(tmpDir, 'deck-v1.txt');
    const srcV2 = path.join(tmpDir, 'deck-v2.md');
    fs.writeFileSync(srcV1, 'version-1', 'utf8');
    fs.writeFileSync(srcV2, 'version-2', 'utf8');

    const added = libStore.addItem({ id: 'lib-ppt-1', type: 'ppt', title: '公版課程簡報', source: srcV1 });
    assert.equal(added.items.length, 1);

    const store = createStageStore({
      initialLibrary: added.items,
      initialStageMedia: libStore.loadStageMedia(),
      onEffect: async (eff) => {
        if (eff.type === 'STAGE_MEDIA_PERSIST') return libStore.saveStageMedia(eff.stageMedia);
        if (eff.type === 'LIBRARY_PERSIST_REPLACE') return libStore.replaceItemFile(eff.libraryId, eff.source);
        return null;
      }
    });

    // 1. STAGE_MEDIA_SET 設定主視覺與結尾行為，確認落盤持久化
    const s1 = await store.dispatch({ cmd: 'STAGE_MEDIA_SET', videoEndAction: 'keyvisual', keyVisualSource: 'C:/img/kv.png', keyVisualTitle: '開場主視覺' });
    assert.equal(s1.ok, true);
    assert.equal(libStore.loadStageMedia().videoEndAction, 'keyvisual');
    assert.equal(libStore.loadStageMedia().keyVisualTitle, '開場主視覺');

    // 清除主視覺
    const s2 = await store.dispatch({ cmd: 'STAGE_MEDIA_SET', clearKeyVisual: true });
    assert.equal(s2.ok, true);
    assert.equal(store.getState().stageMedia.keyVisualSource, '');

    // 2. 先載入素材到流程並放入 PGM，再測 ended_to_idle
    await store.dispatch({ cmd: 'LIBRARY_LOAD', libraryId: 'lib-ppt-1', slot: 'pgm' });
    assert.equal(store.getState().pgm.libraryId, 'lib-ppt-1');

    // 3. LIBRARY_REPLACE_FILE 原地替換：保留 ID 與名稱、更新路徑、刪除舊副檔名檔、同步更新流程與 PGM
    const oldStored = added.item.storedFile;
    const rep = await store.dispatch({ cmd: 'LIBRARY_REPLACE_FILE', libraryId: 'lib-ppt-1', source: srcV2 });
    assert.equal(rep.ok, true, JSON.stringify(rep));
    assert.equal(rep.result.item.id, 'lib-ppt-1');
    assert.equal(rep.result.item.title, '公版課程簡報');
    assert.equal(path.extname(rep.result.item.storedFile), '.md');
    assert.equal(fs.readFileSync(rep.result.item.storedFile, 'utf8'), 'version-2');
    assert.equal(fs.existsSync(oldStored), false, '舊副檔名檔案應已清除');
    assert.equal(store.getState().rundown[0].source, rep.result.item.storedFile);
    assert.equal(store.getState().pgm.source, rep.result.item.storedFile);

    // 4. ended_to_idle 將 PGM 清回待機層
    const endRes = await store.dispatch({ cmd: 'MEDIA_CONTROL', slot: 'pgm', action: 'ended_to_idle' });
    assert.equal(endRes.ok, true);
    assert.equal(store.getState().pgm.type, 'idle');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('cloud-library：遠端同步、快取離線降級、首次下載與強制重下覆蓋', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-cloud-test-'));
  try {
    const libStore = createLibraryStore({ dataDir: tmpDir });
    const catalog = [
      { id: 'cloud-bgm-1', type: 'audio', title: '開場輕音樂', url: 'https://example.com/bgm.mp3', fileName: 'bgm.mp3', sizeBytes: 12 }
    ];
    let fileBody = 'audio-v1';
    const fakeFetch = async (url) => {
      if (url.endsWith('catalog.json')) {
        return { ok: true, status: 200, json: async () => catalog };
      }
      return { ok: true, status: 200, arrayBuffer: async () => Buffer.from(fileBody, 'utf8') };
    };

    const cloud = createCloudLibrary({
      dataDir: tmpDir,
      libraryStore: libStore,
      catalogUrl: 'https://example.com/catalog.json',
      fetchFn: fakeFetch
    });

    const synced = await cloud.syncCatalog();
    assert.equal(synced.ok, true);
    assert.equal(synced.offline, false);
    assert.equal(synced.items.length, 1);
    assert.equal(synced.items[0].downloaded, false);

    // 離線降級仍回傳本機快取目錄
    const offline = await cloud.syncCatalog({ fetchFn: async () => { throw new Error('offline'); } });
    assert.equal(offline.ok, true);
    assert.equal(offline.offline, true);
    assert.equal(offline.items.length, 1);

    // 首次下載寫入永久素材庫並標記 downloaded: true（檔名還原為原檔名）
    const dl1 = await cloud.downloadCloudItem('cloud-bgm-1');
    assert.equal(dl1.ok, true, JSON.stringify(dl1));
    assert.equal(path.basename(dl1.item.storedFile), 'bgm.mp3');
    assert.equal(fs.readFileSync(dl1.item.storedFile, 'utf8'), 'audio-v1');
    assert.equal(dl1.cloudLibrary[0].downloaded, true);

    // 不帶 force 重呼直接命中快取
    fileBody = 'audio-v2';
    const dlCached = await cloud.downloadCloudItem('cloud-bgm-1');
    assert.equal(dlCached.cached, true);
    assert.equal(fs.readFileSync(dlCached.item.storedFile, 'utf8'), 'audio-v1');

    // force: true 重新下載並覆蓋
    const dlForce = await cloud.downloadCloudItem('cloud-bgm-1', { force: true });
    assert.equal(dlForce.ok, true);
    assert.equal(fs.readFileSync(dlForce.item.storedFile, 'utf8'), 'audio-v2');

    // 刪除已下載的雲端素材後，state.cloudLibrary 必須即刻復位為未下載（免重開即可重新載入）
    const store = createStageStore({
      initialLibrary: libStore.loadAll().items,
      onEffect: async (eff) => {
        if (eff.type === 'CLOUD_LIBRARY_SYNC') return cloud.syncCatalog();
        if (eff.type === 'LIBRARY_PERSIST_REMOVE') return libStore.removeItem(eff.libraryId);
        return null;
      }
    });
    const syncRes = await store.dispatch({ cmd: 'LIBRARY_CLOUD_SYNC' });
    assert.equal(syncRes.ok, true);
    assert.equal(store.getState().cloudLibrary[0].downloaded, true);

    const rmRes = await store.dispatch({ cmd: 'LIBRARY_REMOVE', libraryId: dlForce.item.id });
    assert.equal(rmRes.ok, true);
    assert.equal(store.getState().library.length, 0);
    assert.equal(store.getState().cloudLibrary[0].downloaded, false);
    assert.equal(store.getState().cloudLibrary[0].localLibraryId, null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('UI 靜態契約：字體縮放上限 200% 且常駐外部；影片進度條移出監視器畫面', () => {
  const scaleSrc = fs.readFileSync(path.join(ROOT, 'public/console-ui-scale.js'), 'utf8');
  assert.match(scaleSrc, /const MAX_SCALE = 2\.0;/);

  const html = fs.readFileSync(path.join(ROOT, 'public/console.html'), 'utf8');
  const popoverStart = html.indexOf('id="popover-system"');
  const scaleIdx = html.indexOf('id="btn-ui-scale-up"');
  assert.ok(scaleIdx > 0 && scaleIdx < popoverStart, '字體縮放鈕必須移出系統下拉選單至頂欄常駐');

  const pvwVpClose = html.indexOf('</div>', html.indexOf('id="pvw-loading"')) + 6;
  const pvwSeekIdx = html.indexOf('id="pvw-video-seekbar"');
  assert.ok(pvwSeekIdx > pvwVpClose, 'PVW 進度條必須位於監視器視窗外部');

  const pgmVpClose = html.indexOf('</div>', html.indexOf('id="pgm-loading"')) + 6;
  const pgmSeekIdx = html.indexOf('id="pgm-video-seekbar"');
  assert.ok(pgmSeekIdx > pgmVpClose, 'PGM 進度條必須位於監視器視窗外部');
  assert.ok(html.indexOf('id="pgm-video-end-bar"') > pgmSeekIdx, 'PGM 影片結尾列必須位於進度條下方');

  const css = fs.readFileSync(path.join(ROOT, 'public/console.css'), 'utf8');
  const seekBlock = css.slice(css.indexOf('.mon-seekbar {'), css.indexOf('.mon-seekbar[hidden]'));
  assert.equal(/position\s*:\s*absolute/i.test(seekBlock), false, '.mon-seekbar 不得再使用 absolute 遮蓋畫面');
});

test('中文原檔名還原與撞名自動編號：addItem 與 cloud-library 下載皆保留中文檔名', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-human-name-'));
  try {
    const libStore = createLibraryStore({ dataDir: tmpDir });
    const src1 = path.join(tmpDir, '開場簡報.txt');
    const src2 = path.join(tmpDir, '開場簡報_copy.txt');
    fs.writeFileSync(src1, 'v1', 'utf8');
    fs.writeFileSync(src2, 'v2', 'utf8');

    const a1 = libStore.addItem({ id: 'lib-1', type: 'ppt', title: '開場簡報', source: src1 });
    assert.equal(path.basename(a1.item.storedFile), '開場簡報.txt');

    // 不同 ID 但相同中文檔名，自動編號 (2)
    const a2 = libStore.addItem({ id: 'lib-2', type: 'ppt', title: '開場簡報二', source: src2, fileName: '開場簡報.txt' });
    assert.equal(path.basename(a2.item.storedFile), '開場簡報 (2).txt');

    // 雲端遠端檔名是英數 safe-id.mp3，下載落地後還原為中文檔名
    const cloud = createCloudLibrary({
      dataDir: tmpDir,
      libraryStore: libStore,
      catalogUrl: 'https://example.com/catalog.json',
      fetchFn: async (url) => {
        if (url.endsWith('catalog.json')) {
          return {
            ok: true,
            status: 200,
            json: async () => [{
              id: 'cloud-zh-1',
              type: 'audio',
              title: '迎賓音樂',
              fileName: '迎賓暖場音樂.mp3',
              url: 'https://example.com/cloud-zh-1.mp3',
              sizeBytes: 5
            }]
          };
        }
        return { ok: true, status: 200, arrayBuffer: async () => Buffer.from('mp3v1', 'utf8') };
      }
    });
    const dl = await cloud.downloadCloudItem('cloud-zh-1');
    assert.equal(dl.ok, true);
    assert.equal(path.basename(dl.item.storedFile), '迎賓暖場音樂.mp3');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('cloud-publisher：隱藏管理員狀態不洩漏 Token、智慧差量上傳與 catalog 保留中文 fileName', async () => {
  assert.ok(COMMAND_SPECS.LIBRARY_CLOUD_PUBLISH, '缺少 LIBRARY_CLOUD_PUBLISH 指令規格');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-pub-test-'));
  try {
    const libStore = createLibraryStore({ dataDir: tmpDir });
    const src = path.join(tmpDir, '主視覺海報.png');
    fs.writeFileSync(src, 'png-bytes-123', 'utf8');
    const added = libStore.addItem({ id: 'lib-kv-01', type: 'image', title: '開場主視覺', source: src });

    const cloud = createCloudLibrary({ dataDir: tmpDir, libraryStore: libStore, catalogUrl: 'https://example.com/catalog.json' });
    const pub = createCloudPublisher({ dataDir: tmpDir, libraryStore: libStore, cloudLibrary: cloud, env: {} });

    // 1. 無 Token 時回 CLOUD_ADMIN_NO_TOKEN
    assert.equal(pub.getAdminStatus().enabled, false);
    const noTok = await pub.publishSelected({ libraryIds: [added.item.id] });
    assert.equal(noTok.ok, false);
    assert.equal(noTok.code, 'CLOUD_ADMIN_NO_TOKEN');

    // 2. 儲存 Token 後 getAdminStatus 絕不回傳明文 Token
    const st = pub.saveToken('ghp_SECRET_TOKEN_9876');
    assert.equal(st.enabled, true);
    assert.equal(st.tokenHint, '…9876');
    assert.equal(JSON.stringify(st).includes('SECRET_TOKEN'), false);

    // 3. Mock GitHub API：第一次 404 自動建 prerelease + make_latest:'false'，上傳檔案 + catalog.json
    let releaseExists = false;
    let createBody = null;
    const assets = new Map();
    let nextAssetId = 10;
    const uploadedNames = [];
    let lastCatalog = null;

    const fakeFetch = async (url, opts = {}) => {
      const method = opts.method || 'GET';
      if (url.includes('/releases/tags/cloud-assets') && method === 'GET') {
        if (!releaseExists) return { ok: false, status: 404 };
        return { ok: true, status: 200, json: async () => ({ id: 99, html_url: 'https://github.com/test/rel', assets: [...assets.values()] }) };
      }
      if (url.endsWith('/releases') && method === 'POST') {
        createBody = JSON.parse(opts.body);
        releaseExists = true;
        return { ok: true, status: 201, json: async () => ({ id: 99, html_url: 'https://github.com/test/rel', assets: [] }) };
      }
      if (url.includes('/releases/assets/') && method === 'DELETE') {
        const delId = Number(url.split('/').pop());
        for (const [k, v] of assets.entries()) {
          if (v.id === delId) assets.delete(k);
        }
        return { ok: true, status: 204 };
      }
      if (url.includes('uploads.github.com') && method === 'POST') {
        const name = decodeURIComponent(new URL(url).searchParams.get('name'));
        uploadedNames.push(name);
        const buf = Buffer.from(opts.body);
        if (name === 'catalog.json') lastCatalog = JSON.parse(buf.toString('utf8'));
        assets.set(name, { id: nextAssetId++, name, size: buf.length });
        return { ok: true, status: 201, json: async () => ({ name }) };
      }
      if (url.endsWith('catalog.json')) {
        return { ok: true, status: 200, json: async () => lastCatalog };
      }
      return { ok: false, status: 404 };
    };

    const r1 = await pub.publishSelected({ libraryIds: [added.item.id], fetchFn: fakeFetch });
    assert.equal(r1.ok, true, JSON.stringify(r1));
    assert.equal(createBody.prerelease, true);
    assert.equal(createBody.make_latest, 'false');
    assert.equal(r1.uploadedCount, 1);
    assert.equal(r1.skippedCount, 0);
    assert.deepEqual(uploadedNames, ['lib-kv-01.png', 'catalog.json']);
    assert.equal(lastCatalog.items[0].fileName, '主視覺海報.png');
    assert.ok(lastCatalog.items[0].url.endsWith('/lib-kv-01.png'));

    // 4. 第二次推送未變動檔案 -> 智慧跳過
    uploadedNames.length = 0;
    const r2 = await pub.publishSelected({ libraryIds: [added.item.id], fetchFn: fakeFetch });
    assert.equal(r2.ok, true);
    assert.equal(r2.uploadedCount, 0);
    assert.equal(r2.skippedCount, 1);
    assert.deepEqual(uploadedNames, ['catalog.json']);

    // 5. 透過 StageStore 派發 LIBRARY_CLOUD_PUBLISH 取消勾選 -> 清單歸零
    const store = createStageStore({
      initialLibrary: added.items,
      onEffect: async (eff) => {
        if (eff.type === 'CLOUD_LIBRARY_PUBLISH') return pub.publishSelected({ libraryIds: eff.libraryIds, fetchFn: fakeFetch });
        return null;
      }
    });
    const r3 = await store.dispatch({ cmd: 'LIBRARY_CLOUD_PUBLISH', libraryIds: [] });
    assert.equal(r3.ok, true);
    assert.equal(r3.result.publishedCount, 0);
    assert.equal(lastCatalog.items.length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
