/**
 * T-07 自動更新 0-DOM 單元測試：semver、覆蓋白名單、Release 解析、純 Node ZIP 解壓（含 zip-slip／CRC 毀損）、
 * Updater 斷網／500／逾時靜默降級、真實檔案系統覆蓋時 data/.env/logs 100% 保護，以及 CommandBus 指令與演出中防誤觸。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareSemver, shouldCopyInZip, parseReleaseJson, parsePackageJsonFallback, normalizeEntryPath, sanitizeInstallerFilename, emptyUpdaterState } from '../src/core/updater-logic.mjs';
import { extractZip, listZipEntries } from '../src/cartridges/updater/zip-reader.mjs';
import { Updater } from '../src/cartridges/updater/updater.mjs';
import { createStageStore } from '../src/core/stage-store.mjs';
import { handleUpdaterCommand } from '../src/core/updater-handlers.mjs';
import { buildZip } from './helpers/zip-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mkTmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-t07-'));
const rd = (p) => fs.readFileSync(p, 'utf8');

function releaseFetch({ version = '9.9.9', zip, status = 200 } = {}) {
  return async (url) => {
    if (String(url).endsWith('.zip') || String(url).includes('zipball')) {
      return { ok: true, status: 200, arrayBuffer: async () => zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) };
    }
    if (status !== 200) return { ok: false, status, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ tag_name: `v${version}`, body: 'notes', zipball_url: 'http://fixture/zipball' }) };
  };
}

describe('T-07 updater-logic', () => {
  test('compareSemver：v 前綴、缺位補零、數值比較（非字串）', () => {
    assert.equal(compareSemver('v1.0.1', '1.0.0'), 1);
    assert.equal(compareSemver('1.0', '1.0.0'), 0);
    assert.equal(compareSemver('1.9.0', '1.10.0'), -1);
    assert.equal(compareSemver('2', '1.99.99'), 1);
    assert.equal(compareSemver('', ''), 0);
  });

  test('shouldCopyInZip：絕對保護 data/ .env logs/ 等；放行程式碼；拒絕不安全路徑', () => {
    for (const p of ['data/library.json', 'data/dsk-assets/images/a.png', '.env', '.ENV', 'logs/x.log', 'models/m.onnx', 'node_modules/a/b.js', '.git/config', '.tmp_update/x', 'data', 'logs']) {
      assert.equal(shouldCopyInZip(p), false, p);
    }
    for (const p of ['src/core/a.mjs', 'public/console.html', 'package.json', 'database/x.js', 'datasets/a.json']) {
      assert.equal(shouldCopyInZip(p), true, p);
    }
    for (const p of ['../evil.js', 'src/../../evil.js', 'C:/Windows/x.dll', '', '/']) assert.equal(shouldCopyInZip(p), false, p);
    assert.equal(normalizeEntryPath('\\src\\a.js'), 'src/a.js');
    assert.equal(Updater.shouldCopyInZip('data/x'), false);
  });

  test('Release JSON 與 package.json 降級解析', () => {
    const r = parseReleaseJson({ tag_name: 'v2.0.0', body: 'b', zipball_url: 'http://z' }, { repo: 'a/b', currentVersion: '1.0.0' });
    assert.deepEqual([r.hasUpdate, r.latestVersion, r.zipUrl], [true, '2.0.0', 'http://z']);
    const r2 = parseReleaseJson({}, { repo: 'a/b', currentVersion: '1.0.0' });
    assert.equal(r2.hasUpdate, false);
    const f = parsePackageJsonFallback({ version: '1.2.0', description: 'd' }, { repo: 'a/b', currentVersion: '1.0.0' });
    assert.deepEqual([f.source, f.hasUpdate, f.zipUrl], ['package.json', true, 'https://github.com/a/b/archive/refs/heads/master.zip']);
  });
});

describe('T-07 純 Node.js ZIP 解壓', () => {
  test('stored + deflate 往返、剝除頂層資料夾、filter 跳過、中文檔名', () => {
    const zip = buildZip([
      { name: 'repo-1/', data: '' },
      { name: 'repo-1/src/a.mjs', data: 'export const a = 1;\n'.repeat(50), method: 8 },
      { name: 'repo-1/README.md', data: '中文內容', method: 0 },
      { name: 'repo-1/data/user.json', data: '{"evil":true}' }
    ]);
    assert.equal(listZipEntries(zip).length, 4);
    const dest = mkTmp();
    const { written, skipped } = extractZip(zip, dest, { filter: shouldCopyInZip });
    assert.deepEqual(written.sort(), ['README.md', 'src/a.mjs']);
    assert.deepEqual(skipped, ['data/user.json']);
    assert.equal(rd(path.join(dest, 'README.md')), '中文內容');
    assert.ok(rd(path.join(dest, 'src/a.mjs')).startsWith('export const a'));
    fs.rmSync(dest, { recursive: true, force: true });
  });

  test('拒絕 zip-slip、CRC 毀損、非 ZIP', () => {
    const dest = mkTmp();
    assert.throws(() => extractZip(buildZip([{ name: '../escape.txt', data: 'x' }]), dest), /不安全路徑/);
    assert.equal(fs.existsSync(path.join(path.dirname(dest), 'escape.txt')), false);
    const good = buildZip([{ name: 'a.txt', data: 'hello world', method: 0 }]);
    const bad = Buffer.from(good);
    bad[30 + 5] ^= 0xff; // 竄改內容（stored）→ CRC 不符
    assert.throws(() => extractZip(bad, dest), /CRC32/);
    assert.throws(() => extractZip(Buffer.from('this is not a zip file at all!!'), dest), /ZIP/);
    fs.rmSync(dest, { recursive: true, force: true });
  });
});

describe('T-07 Updater（注入 fetch）', () => {
  function makeRoot(version = '1.0.0') {
    const root = mkTmp();
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'x', version }));
    return root;
  }

  test('checkUpdate：發現新版／已最新／快取與 force', async () => {
    const root = makeRoot('1.0.0');
    const u = new Updater({ projectRoot: root, repo: 'a/b' });
    let calls = 0;
    const f = async () => { calls++; return { ok: true, status: 200, json: async () => ({ tag_name: 'v1.5.0' }) }; };
    const r = await u.checkUpdate({ fetchFn: f });
    assert.deepEqual([r.ok, r.hasUpdate, r.latestVersion, r.currentVersion], [true, true, '1.5.0', '1.0.0']);
    await u.checkUpdate({ fetchFn: f });
    assert.equal(calls, 1, '60 秒內快取');
    await u.checkUpdate({ fetchFn: f, force: true });
    assert.equal(calls, 2);
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('斷網／500／404 降級／逾時：全部靜默回 ok:false，絕不拋例外', async () => {
    const root = makeRoot();
    const u = new Updater({ projectRoot: root, repo: 'a/b', timeoutMs: 80 });
    const net = await u.checkUpdate({ fetchFn: async () => { throw new TypeError('fetch failed'); } });
    assert.deepEqual([net.ok, net.hasUpdate], [false, false]);
    assert.match(net.error, /fetch failed/);
    const e500 = await u.checkUpdate({ force: true, fetchFn: async () => ({ ok: false, status: 500 }) });
    assert.deepEqual([e500.ok, e500.status], [false, 500]);
    const hang = await u.checkUpdate({ force: true, fetchFn: (url, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(signal.reason))) });
    assert.equal(hang.ok, false);
    assert.match(hang.error, /逾時/);
    const fb = await u.checkUpdate({ force: true, fetchFn: async (url) => (String(url).includes('raw') ? { ok: true, status: 200, json: async () => ({ version: '3.0.0' }) } : { ok: false, status: 404 }) });
    assert.deepEqual([fb.ok, fb.source, fb.hasUpdate], [true, 'package.json', true]);
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('performUpdate(ZIP)：新檔覆蓋、data/.env/logs 100% 完好、頂層資料夾剝除、暫存清除', async () => {
    const root = makeRoot('1.0.0');
    fs.mkdirSync(path.join(root, 'data', 'dsk-assets'), { recursive: true });
    fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    fs.writeFileSync(path.join(root, 'data', 'library.json'), 'USER-LIBRARY');
    fs.writeFileSync(path.join(root, 'data', 'dsk-assets', 'a.png'), 'USER-PNG');
    fs.writeFileSync(path.join(root, '.env'), 'SECRET=1');
    fs.writeFileSync(path.join(root, 'logs', 'run.log'), 'LOG');
    fs.writeFileSync(path.join(root, 'src', 'app.mjs'), 'OLD');
    const zip = buildZip([
      { name: 'onestage-9.9.9/package.json', data: JSON.stringify({ name: 'x', version: '9.9.9' }) },
      { name: 'onestage-9.9.9/src/app.mjs', data: 'NEW' },
      { name: 'onestage-9.9.9/src/new.mjs', data: 'ADDED' },
      { name: 'onestage-9.9.9/data/library.json', data: 'HOSTILE-OVERWRITE' },
      { name: 'onestage-9.9.9/.env', data: 'SECRET=HOSTILE' },
      { name: 'onestage-9.9.9/logs/run.log', data: 'HOSTILE' }
    ]);
    const u = new Updater({ projectRoot: root, repo: 'a/b' });
    const res = await u.performUpdate({ fetchFn: releaseFetch({ zip }) });
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.deepEqual([res.method, res.needsRestart, res.filesUpdated], ['zip', true, 3]);
    assert.equal(rd(path.join(root, 'src', 'app.mjs')), 'NEW');
    assert.equal(rd(path.join(root, 'src', 'new.mjs')), 'ADDED');
    assert.equal(JSON.parse(rd(path.join(root, 'package.json'))).version, '9.9.9');
    assert.equal(rd(path.join(root, 'data', 'library.json')), 'USER-LIBRARY');
    assert.equal(rd(path.join(root, 'data', 'dsk-assets', 'a.png')), 'USER-PNG');
    assert.equal(rd(path.join(root, '.env')), 'SECRET=1');
    assert.equal(rd(path.join(root, 'logs', 'run.log')), 'LOG');
    assert.equal(fs.existsSync(path.join(root, '.tmp_update')), false);
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('performUpdate：毀損 ZIP／下載 500 不動任何正式檔；已最新不更新', async () => {
    const root = makeRoot('1.0.0');
    fs.writeFileSync(path.join(root, 'keep.txt'), 'KEEP');
    const u = new Updater({ projectRoot: root, repo: 'a/b' });
    const corrupt = await u.performUpdate({ fetchFn: releaseFetch({ zip: Buffer.from('garbage-not-zip-garbage-not-zip') }) });
    assert.equal(corrupt.ok, false);
    assert.match(corrupt.error, /解壓縮或覆蓋更新發生錯誤/);
    const dl500 = await u.performUpdate({ fetchFn: async (url) => (String(url).includes('zipball') ? { ok: false, status: 500 } : { ok: true, status: 200, json: async () => ({ tag_name: 'v2.0.0', zipball_url: 'http://fixture/zipball' }) }) });
    assert.match(dl500.error, /HTTP 500/);
    const latest = await u.performUpdate({ fetchFn: releaseFetch({ version: '1.0.0', zip: buildZip([]) }) });
    assert.deepEqual([latest.ok, latest.alreadyLatest], [true, true]);
    assert.equal(rd(path.join(root, 'keep.txt')), 'KEEP');
    assert.equal(JSON.parse(rd(path.join(root, 'package.json'))).version, '1.0.0');
    assert.equal(fs.existsSync(path.join(root, '.tmp_update')), false);
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe('T-07 CommandBus 指令與演出中防誤觸', () => {
  function fakeStore(out) {
    const effects = [];
    const store = createStageStore({ onEffect: async (eff) => { if (eff.type === 'UPDATER_OP') { effects.push(eff); return typeof out === 'function' ? out(eff) : out; } return null; } });
    return { store, effects };
  }

  test('UPDATER_CHECK 寫入 state.updater；失敗靜默降級仍 ok；非法參數被 Schema 擋下', async () => {
    const { store } = fakeStore({ ok: true, currentVersion: '1.0.0', latestVersion: '2.0.0', hasUpdate: true, releaseNotes: 'n' });
    const r = await store.dispatch({ cmd: 'UPDATER_CHECK', force: true });
    assert.equal(r.ok, true);
    const u = store.getState().updater;
    assert.deepEqual([u.status, u.hasUpdate, u.latestVersion, u.releaseNotes], ['idle', true, '2.0.0', 'n']);
    assert.ok(u.lastCheckedAt > 0);
    assert.equal((await store.dispatch({ cmd: 'UPDATER_CHECK', force: 'yes' })).ok, false);
    const down = fakeStore({ ok: false, currentVersion: '1.0.0', error: 'fetch failed' });
    const r2 = await down.store.dispatch({ cmd: 'UPDATER_CHECK' });
    assert.equal(r2.ok, true);
    assert.deepEqual([down.store.getState().updater.status, down.store.getState().updater.hasUpdate], ['error', false]);
  });

  test('UPDATER_CHECK offline：只寫入目前版本，不連網、不改 hasUpdate／status', async () => {
    const { store, effects } = fakeStore({ ok: true, currentVersion: '0.1.0' });
    const r = await store.dispatch({ cmd: 'UPDATER_CHECK', offline: true });
    assert.equal(r.ok, true);
    assert.deepEqual(effects.map((e) => e.op), ['version']);
    const u = store.getState().updater;
    assert.deepEqual([u.currentVersion, u.status, u.hasUpdate, u.lastCheckedAt], ['0.1.0', 'idle', false, 0]);
  });

  test('UPDATER_APPLY：idle 時成功並標記 needsRestart（不自動重啟）', async () => {
    const { store, effects } = fakeStore({ ok: true, updated: true, method: 'zip', needsRestart: true, currentVersion: '1.0.0', latestVersion: '2.0.0', message: 'ok' });
    assert.equal(store.getState().pgm.type, 'idle');
    const r = await store.dispatch({ cmd: 'UPDATER_APPLY' });
    assert.equal(r.ok, true);
    const u = store.getState().updater;
    assert.deepEqual([u.status, u.needsRestart, u.method, u.hasUpdate], ['done', true, 'zip', false]);
    assert.equal(effects.length, 1);
  });

  test('UPDATER_APPLY：演出中（pgm.type=ppt）回 UPDATER_BUSY_ON_AIR 且完全不呼叫 effect；失敗回報不卡死', async () => {
    const effects = [];
    const state = { pgm: { type: 'ppt' }, updater: emptyUpdaterState(), stateRev: 1 };
    const res = await handleUpdaterCommand({ cmd: 'UPDATER_APPLY', payload: {}, state, onEffect: async (e) => { effects.push(e.type); return { ok: true }; } });
    assert.equal(res.error.code, 'UPDATER_BUSY_ON_AIR');
    assert.equal(effects.length, 0);
    assert.equal(state.updater.status, 'idle');
    const idle = { pgm: { type: 'idle' }, updater: emptyUpdaterState(), stateRev: 1 };
    const bad = await handleUpdaterCommand({ cmd: 'UPDATER_APPLY', payload: {}, state: idle, onEffect: async () => ({ ok: false, error: '下載更新包失敗: HTTP 500' }) });
    assert.equal(bad.error.code, 'UPDATER_FAILED');
    assert.deepEqual([idle.updater.status, idle.updater.error], ['error', '下載更新包失敗: HTTP 500']);
  });
});

describe('T-07 打包版直下 Setup.exe 與自動啟動安裝（方案 A）', () => {
  function makeRoot(version = '1.0.0') {
    const root = mkTmp();
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'x', version }));
    return root;
  }
  function makeStreamResponse(chunks, { status = 200, contentLength = null } = {}) {
    const total = contentLength !== null ? contentLength : chunks.reduce((s, c) => s + c.length, 0);
    let idx = 0;
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (k) => (String(k).toLowerCase() === 'content-length' ? String(total) : null) },
      body: {
        getReader() {
          return {
            async read() {
              if (idx >= chunks.length) return { done: true, value: undefined };
              return { done: false, value: chunks[idx++] };
            }
          };
        }
      }
    };
  }
  function peChunk(size, prefix = [0x4d, 0x5a]) {
    const buf = Buffer.alloc(size, 0x41);
    buf[0] = prefix[0];
    if (prefix.length > 1) buf[1] = prefix[1];
    return buf;
  }

  test('sanitizeInstallerFilename：保留安全檔名並強制 .exe 結尾', () => {
    assert.equal(sanitizeInstallerFilename('OneStage-Setup-1.2.0.exe', '1.2.0'), 'OneStage-Setup-1.2.0.exe');
    assert.equal(sanitizeInstallerFilename('../../evil/setup.exe', '1.2.0'), 'setup.exe');
    assert.equal(sanitizeInstallerFilename('bad name?.txt', '1.2.0'), 'OneStage-Setup-1.2.0.exe');
    assert.equal(sanitizeInstallerFilename('', '2.0.0'), 'OneStage-Setup-2.0.0.exe');
  });

  test('串流下載有效 PE 安裝檔：進度遞增、落地完整、啟動安裝並觸發關閉', async () => {
    const root = makeRoot('1.0.0');
    const dlDir = mkTmp();
    const progress = [];
    const launched = [];
    const quitEvents = [];
    const c1 = peChunk(512);
    const c2 = Buffer.alloc(512, 0x42);
    const u = new Updater({
      projectRoot: root,
      repo: 'a/b',
      isPackaged: true,
      downloadDir: dlDir,
      onProgress: (p) => progress.push(p),
      launchInstallerFn: async (p) => launched.push(p),
      onBeforeQuitForUpdate: (info) => quitEvents.push(info)
    });
    const fetchFn = async (url) => {
      if (String(url).endsWith('.exe')) return makeStreamResponse([c1, c2]);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          tag_name: 'v1.2.0',
          assets: [{ name: 'OneStage-Setup-1.2.0.exe', browser_download_url: 'http://fixture/OneStage-Setup-1.2.0.exe' }]
        })
      };
    };
    const res = await u.performUpdate({ fetchFn });
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.deepEqual([res.method, res.updated, res.launchingInstaller, res.needsRestart], ['installer', true, true, false]);
    const expectedPath = path.join(dlDir, 'OneStage-Setup-1.2.0.exe');
    assert.equal(res.installerPath, expectedPath);
    assert.deepEqual(launched, [expectedPath]);
    assert.equal(quitEvents.length, 1);
    assert.equal(quitEvents[0].version, '1.2.0');
    assert.equal(fs.readFileSync(expectedPath).length, 1024);
    assert.equal(fs.existsSync(`${expectedPath}.part`), false);
    assert.ok(progress.some((p) => p.downloadPercent === 50), `應回報 50% 進度: ${JSON.stringify(progress)}`);
    assert.equal(progress[progress.length - 1].downloadPercent, 100);
    assert.equal(progress[progress.length - 1].launchingInstaller, true);
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(dlDir, { recursive: true, force: true });
  });

  test('非 MZ 標頭、HTTP 500、Content-Length 截斷：失敗、清 .part、不啟動、不關閉', async () => {
    const root = makeRoot('1.0.0');
    const dlDir = mkTmp();
    const cases = [
      { label: 'non-mz', resp: () => makeStreamResponse([Buffer.from('<html>502 Bad Gateway</html>')]), match: /MZ/ },
      { label: 'http-500', resp: () => ({ ok: false, status: 500 }), match: /HTTP 500/ },
      { label: 'truncated', resp: () => makeStreamResponse([peChunk(100)], { contentLength: 500 }), match: /不完整/ }
    ];
    for (const tc of cases) {
      let launched = 0;
      let quit = 0;
      const u = new Updater({
        projectRoot: root, repo: 'a/b', isPackaged: true, downloadDir: dlDir,
        launchInstallerFn: async () => { launched++; },
        onBeforeQuitForUpdate: () => { quit++; }
      });
      const res = await u.performUpdate({
        fetchFn: async (url) => (String(url).endsWith('.exe')
          ? tc.resp()
          : { ok: true, status: 200, json: async () => ({ tag_name: 'v1.2.0', assets: [{ name: 'OneStage-Setup-1.2.0.exe', browser_download_url: 'http://fixture/s.exe' }] }) })
      });
      assert.equal(res.ok, false, tc.label);
      assert.match(res.error, tc.match, tc.label);
      assert.equal(launched, 0, tc.label);
      assert.equal(quit, 0, tc.label);
      assert.equal(fs.existsSync(path.join(dlDir, 'OneStage-Setup-1.2.0.exe.part')), false, tc.label);
    }
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(dlDir, { recursive: true, force: true });
  });

  test('下載完成時進入演出中（canInstallNowFn=false）：拒絕自動安裝與關閉', async () => {
    const root = makeRoot('1.0.0');
    const dlDir = mkTmp();
    let launched = 0;
    let quit = 0;
    const u = new Updater({
      projectRoot: root, repo: 'a/b', isPackaged: true, downloadDir: dlDir,
      canInstallNowFn: () => false,
      launchInstallerFn: async () => { launched++; },
      onBeforeQuitForUpdate: () => { quit++; }
    });
    const res = await u.performUpdate({
      fetchFn: async (url) => (String(url).endsWith('.exe')
        ? makeStreamResponse([peChunk(128)])
        : { ok: true, status: 200, json: async () => ({ tag_name: 'v1.3.0', assets: [{ name: 'OneStage-Setup-1.3.0.exe', browser_download_url: 'http://fixture/s.exe' }] }) })
    });
    assert.deepEqual([res.ok, res.code, launched, quit], [false, 'UPDATER_BUSY_ON_AIR', 0, 0]);
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(dlDir, { recursive: true, force: true });
  });

  test('無 .exe 資產時降級走 openExternalFn(releaseUrl)', async () => {
    const root = makeRoot('1.0.0');
    const opened = [];
    const u = new Updater({
      projectRoot: root, repo: 'a/b', isPackaged: true,
      openExternalFn: async (url) => opened.push(url)
    });
    const res = await u.performUpdate({
      fetchFn: async () => ({ ok: true, status: 200, json: async () => ({ tag_name: 'v1.4.0', html_url: 'https://github.com/a/b/releases/tag/v1.4.0', assets: [] }) })
    });
    assert.deepEqual([res.ok, res.method, res.openedExternal], [true, 'installer-browser', true]);
    assert.deepEqual(opened, ['https://github.com/a/b/releases/tag/v1.4.0']);
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('stage-store.updateUpdaterState 與 UPDATER_APPLY installing 狀態投影', async () => {
    const reasons = [];
    const store = createStageStore({
      onEffect: async (eff) => (eff.type === 'UPDATER_OP'
        ? { ok: true, method: 'installer', updated: true, launchingInstaller: true, installerPath: 'C:/tmp/s.exe', currentVersion: '1.0.0', latestVersion: '1.2.0', message: 'launching' }
        : null)
    });
    store.subscribe((_s, reason) => reasons.push(reason));
    store.updateUpdaterState({ status: 'updating', downloadPercent: 42, downloadedBytes: 420, totalBytes: 1000 });
    assert.equal(reasons.at(-1), 'UPDATER_STATE_SYNC');
    assert.deepEqual([store.getState().updater.status, store.getState().updater.downloadPercent], ['updating', 42]);
    // 先把 status 切回 idle 再測試 UPDATER_APPLY 完成狀態
    store.updateUpdaterState({ status: 'idle', hasUpdate: true });
    const r = await store.dispatch({ cmd: 'UPDATER_APPLY' });
    assert.equal(r.ok, true);
    const u = store.getState().updater;
    assert.deepEqual([u.status, u.launchingInstaller, u.downloadPercent, u.needsRestart, u.hasUpdate], ['done', true, 100, false, false]);
  });
});

describe('T-07 防毒與檔案護欄', () => {
  test('更新器檔案：<400 行、無外部腳本直譯器／Expand-Archive／cmd /c、core 檔無 node:fs', () => {
    const files = ['src/core/updater-logic.mjs', 'src/core/updater-handlers.mjs', 'src/core/schema-updater-specs.mjs', 'src/cartridges/updater/updater.mjs', 'src/cartridges/updater/installer-downloader.mjs', 'src/cartridges/updater/zip-reader.mjs', 'public/console-updater-ui.js'];
    for (const rel of files) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.ok(src.split(/\r?\n/).length < 400, rel);
      assert.equal(/powershell|Expand-Archive|['"]cmd\.exe['"]|\.ps1|\.vbs/i.test(src), false, `${rel} 含禁用字樣`);
      if (rel.startsWith('src/core/')) assert.equal(/from 'node:|document\.|window\./.test(src), false, `${rel} 違反 0-DOM／0-IO`);
    }
  });
});
