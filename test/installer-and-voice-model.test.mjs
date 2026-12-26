/**
 * OneStage v1.0.0 — 打包路徑、方案 2 更新器、語音模型按需下載與 NSIS 設定靜態驗證
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolveRuntimePaths } from '../src/electron/runtime-paths.mjs';
import { parseReleaseJson } from '../src/core/updater-logic.mjs';
import { Updater } from '../src/cartridges/updater/updater.mjs';
import { createStageStore } from '../src/core/stage-store.mjs';
import { createVoiceModelDownloader } from '../src/ai/voice-model-downloader.mjs';
import { createVoiceSttService } from '../src/ai/voice-stt-service.mjs';
import { buildZip } from './helpers/zip-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mkTmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-pkg-'));

describe('打包路徑解析 (resolveRuntimePaths)', () => {
  test('開發模式使用專案根目錄；打包模式使用 userData 並支援環境變數覆寫', () => {
    const dev = resolveRuntimePaths({
      app: { isPackaged: false, getPath: () => 'C:\\Users\\demo\\AppData\\Roaming\\OneStage' },
      projectRoot: 'D:\\proj',
      resourcesPath: 'D:\\res',
      env: {}
    });
    assert.equal(dev.isPackaged, false);
    assert.equal(dev.dataDir, path.join('D:\\proj', 'data'));
    assert.equal(dev.modelsDir, path.join('D:\\proj', 'models'));
    assert.equal(dev.logsDir, path.join('D:\\proj', 'logs'));
    assert.equal(dev.iconPath, path.join('D:\\proj', 'build', 'icon.ico'));

    const prod = resolveRuntimePaths({
      app: { isPackaged: true, getPath: () => 'C:\\Users\\demo\\AppData\\Roaming\\OneStage' },
      projectRoot: 'C:\\app.asar',
      resourcesPath: 'C:\\Program\\resources',
      env: {}
    });
    assert.equal(prod.isPackaged, true);
    assert.equal(prod.dataDir, path.join('C:\\Users\\demo\\AppData\\Roaming\\OneStage', 'data'));
    assert.equal(prod.modelsDir, path.join('C:\\Users\\demo\\AppData\\Roaming\\OneStage', 'models'));
    assert.equal(prod.logsDir, path.join('C:\\Users\\demo\\AppData\\Roaming\\OneStage', 'logs'));
    assert.equal(prod.iconPath, path.join('C:\\Program\\resources', 'icon.ico'));

    const overridden = resolveRuntimePaths({
      app: { isPackaged: true, getPath: () => 'C:\\ignored' },
      projectRoot: 'C:\\app.asar',
      resourcesPath: 'C:\\res',
      env: { ONESTAGE_DATA_DIR: 'X:\\custom-data', ONESTAGE_MODELS_DIR: 'X:\\custom-models' }
    });
    assert.equal(overridden.dataDir, 'X:\\custom-data');
    assert.equal(overridden.modelsDir, 'X:\\custom-models');
  });
});

describe('方案 A 更新器（打包版直下 Setup.exe ＋ 自動啟動安裝）', () => {
  test('parseReleaseJson 優先偵測 Setup*.exe 資產', () => {
    const r = parseReleaseJson(
      {
        tag_name: 'v1.2.0',
        html_url: 'https://github.com/a/b/releases/tag/v1.2.0',
        assets: [
          { name: 'onestage-voice-model.zip', browser_download_url: 'https://dl/model.zip' },
          { name: 'OneStage-Setup-1.2.0.exe', browser_download_url: 'https://dl/OneStage-Setup-1.2.0.exe' }
        ]
      },
      { repo: 'a/b', currentVersion: '1.0.0' }
    );
    assert.equal(r.hasUpdate, true);
    assert.equal(r.installerUrl, 'https://dl/OneStage-Setup-1.2.0.exe');
    assert.equal(r.installerName, 'OneStage-Setup-1.2.0.exe');
  });

  test('打包版 performUpdate 直下 Setup.exe、驗證 MZ 標頭、啟動安裝並觸發關閉，不覆蓋本機檔案', async () => {
    const root = mkTmp();
    const dlDir = mkTmp();
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '1.0.0' }));
    const launched = [];
    let quitCalled = false;
    const pePayload = Buffer.alloc(256, 0x41);
    pePayload[0] = 0x4d;
    pePayload[1] = 0x5a;
    const updater = new Updater({
      projectRoot: root,
      repo: 'a/b',
      isPackaged: true,
      downloadDir: dlDir,
      launchInstallerFn: async (p) => { launched.push(p); },
      onBeforeQuitForUpdate: () => { quitCalled = true; }
    });
    const fetchFn = async (url) => {
      if (String(url).endsWith('.exe')) {
        return {
          ok: true,
          status: 200,
          headers: { get: (k) => (String(k).toLowerCase() === 'content-length' ? String(pePayload.length) : null) },
          arrayBuffer: async () => pePayload.buffer.slice(pePayload.byteOffset, pePayload.byteOffset + pePayload.byteLength)
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          tag_name: 'v1.5.0',
          html_url: 'https://github.com/a/b/releases/tag/v1.5.0',
          assets: [{ name: 'OneStage-Setup-1.5.0.exe', browser_download_url: 'https://dl/OneStage-Setup-1.5.0.exe' }]
        })
      };
    };
    const res = await updater.performUpdate({ fetchFn });
    assert.equal(res.ok, true);
    assert.equal(res.method, 'installer');
    assert.equal(res.launchingInstaller, true);
    assert.equal(res.needsRestart, false);
    assert.deepEqual(launched, [path.join(dlDir, 'OneStage-Setup-1.5.0.exe')]);
    assert.equal(quitCalled, true);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '1.0.0');

    const store = createStageStore({
      onEffect: async (eff) => {
        if (eff.type === 'UPDATER_OP') return res;
        return null;
      }
    });
    const dispatchRes = await store.dispatch({ cmd: 'UPDATER_APPLY' });
    assert.equal(dispatchRes.ok, true);
    assert.equal(dispatchRes.result.launchingInstaller, true);
    assert.equal(store.getState().updater.launchingInstaller, true);
    assert.equal(store.getState().updater.hasUpdate, false);
    assert.equal(store.getState().updater.needsRestart, false);
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(dlDir, { recursive: true, force: true });
  });
});

describe('語音模型按需下載與 SHA-256 校驗', () => {
  test('正常下載、驗證 SHA-256、解壓並刷新 STT 可用性；雜湊不符時拒收並清除暫存', async () => {
    const tmp = mkTmp();
    const modelsDir = path.join(tmp, 'models');
    const modelId = 'sherpa-onnx-paraformer-zh-small-2024-03-09';
    const zipBuf = buildZip([
      { name: `${modelId}/model.int8.onnx`, data: Buffer.from('FAKE-ONNX-MODEL-DATA') },
      { name: `${modelId}/tokens.txt`, data: '一 0\n二 1\n' }
    ]);
    const validSha = crypto.createHash('sha256').update(zipBuf).digest('hex');

    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': zipBuf.length });
      res.end(zipBuf);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/model.zip`;

    try {
      const badDownloader = createVoiceModelDownloader({
        modelsDir,
        modelSpec: { id: modelId, fileName: 'model.zip', url, sha256: '0'.repeat(64), approxSizeBytes: zipBuf.length },
        env: {}
      });
      const badRes = await badDownloader.startDownload({ wait: true });
      assert.equal(badRes.ok, false);
      assert.equal(badRes.phase, 'error');
      assert.match(badRes.error, /SHA-256/);
      assert.equal(fs.existsSync(path.join(modelsDir, '.tmp_voice_model')), false);

      const stt = createVoiceSttService({ modelsDir });
      assert.equal(stt.isAvailable(), false);
      let readyCalled = 0;
      const goodDownloader = createVoiceModelDownloader({
        modelsDir,
        modelSpec: { id: modelId, fileName: 'model.zip', url, sha256: validSha, approxSizeBytes: zipBuf.length },
        env: {},
        onModelReady: () => {
          readyCalled += 1;
          stt.resetCache();
        }
      });
      const okRes = await goodDownloader.startDownload({ wait: true });
      assert.equal(okRes.ok, true);
      assert.equal(okRes.available, true);
      assert.equal(okRes.phase, 'ready');
      assert.equal(readyCalled, 1);
      assert.equal(stt.isAvailable(), true);
    } finally {
      server.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('NSIS 打包靜態產物與設定檢查', () => {
  test('build/icon.ico 內含 256px 且 build/installer.nsh 具 UTF-8 BOM 與升級保護', () => {
    const ico = fs.readFileSync(path.join(ROOT, 'build', 'icon.ico'));
    const count = ico.readUInt16LE(4);
    assert.ok(count >= 6, `icon.ico 應至少 6 組尺寸，實際 ${count}`);
    const dims = [];
    for (let i = 0; i < count; i++) {
      const w = ico[6 + i * 16] || 256;
      dims.push(w);
    }
    assert.ok(dims.includes(256), `icon.ico 應包含 256x256，實際 ${dims.join(',')}`);

    const nshBuf = fs.readFileSync(path.join(ROOT, 'build', 'installer.nsh'));
    assert.equal(nshBuf[0], 0xef);
    assert.equal(nshBuf[1], 0xbb);
    assert.equal(nshBuf[2], 0xbf);
    const nshText = nshBuf.toString('utf8');
    assert.match(nshText, /customUnInit/);
    assert.match(nshText, /customUnInstall/);
    assert.match(nshText, /isUpdated/);
    assert.match(nshText, /IfSilent/);

    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
    assert.equal(pkg.build?.nsis?.oneClick, true);
    assert.equal(pkg.build?.nsis?.perMachine, false);
    assert.equal(pkg.build?.nsis?.deleteAppDataOnUninstall, false);
    const unpack = pkg.build?.asarUnpack || [];
    for (const pat of ['node_modules/koffi/**', 'node_modules/@koromix/**', 'node_modules/sherpa-onnx-node/**', 'node_modules/sherpa-onnx-win-x64/**']) {
      assert.ok(unpack.includes(pat), `asarUnpack 缺少 ${pat}`);
    }
  });
});
