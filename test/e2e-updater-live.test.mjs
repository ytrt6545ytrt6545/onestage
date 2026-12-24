/**
 * T-07 類別 D 真機閉環驗收：啟動真實 OneStage Electron，指向本地臨時 HTTP 更新伺服器 Fixture
 * （ONESTAGE_UPDATE_ENDPOINT／ONESTAGE_UPDATE_ROOT 指向臨時安裝目錄，絕不碰真實專案檔案）。
 * 驗證：發現新版 ➔ 主控台真實點擊檢查／更新 ➔ 下載 ZIP 並覆蓋 ➔ data/.env/logs 位元組級完好 ➔
 *       500／逾時／斷網靜默降級（行程不崩、不卡）➔ 演出中（PGM 非 idle）拒絕更新且檔案不變。
 */
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildZip } from './helpers/zip-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACTS_DIR = path.join(ROOT, 'test', 'artifacts');
const ELECTRON_BIN = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const DEBUG_PORT = 19337;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

async function waitFor(fn, { timeoutMs = 30000, intervalMs = 250, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try { const v = await fn(); if (v) return v; } catch (e) { lastErr = e; }
    await sleep(intervalMs);
  }
  throw new Error(`Timeout waiting for ${label}${lastErr ? `: ${lastErr.message}` : ''}`);
}

async function cdpEval(match, expression) {
  const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const t = targets.find((x) => x.type === 'page' && match(String(x.url || '')));
  if (!t?.webSocketDebuggerUrl) throw new Error('CDP target not found');
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    const timer = setTimeout(() => { try { ws.close(); } catch {} reject(new Error('CDP timeout')); }, 8000);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id !== 1) return;
      clearTimeout(timer); ws.close();
      if (msg.result?.exceptionDetails) reject(new Error(JSON.stringify(msg.result.exceptionDetails.exception?.description || msg.result.exceptionDetails.text)));
      else resolve(msg.result?.result?.value);
    };
    ws.onerror = (e) => { clearTimeout(timer); reject(e); };
  });
}
const isConsole = (u) => /console\.html/.test(u);
const isStage = (u) => /stage\.html/.test(u);

/** 臨時更新伺服器 Fixture：mode = ok | 500 | hang；version 可切換。 */
function createFixture() {
  const fx = { mode: 'ok', version: '9.9.9', hits: [], server: null, port: 0 };
  const zipFor = (v) => buildZip([
    { name: `onestage-${v}/package.json`, data: JSON.stringify({ name: 'onestage-fixture', version: v }) },
    { name: `onestage-${v}/src/app.mjs`, data: `// updated to ${v}\n` },
    { name: `onestage-${v}/src/brand-new.mjs`, data: 'export const added = true;\n' },
    { name: `onestage-${v}/data/library.json`, data: 'HOSTILE-OVERWRITE' },
    { name: `onestage-${v}/data/dsk-assets/images/user.png`, data: 'HOSTILE-PNG' },
    { name: `onestage-${v}/.env`, data: 'ONESTAGE_AI_TOKEN=HOSTILE' },
    { name: `onestage-${v}/logs/run.log`, data: 'HOSTILE-LOG' }
  ]);
  fx.handler = (req, res) => {
    fx.hits.push(req.url);
    if (fx.mode === 'hang') return; // 永不回應 → 觸發客戶端逾時
    if (fx.mode === '500') { res.writeHead(500); return res.end('boom'); }
    if (req.url === '/release') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ tag_name: `v${fx.version}`, name: `OneStage ${fx.version}`, body: '測試更新說明', zipball_url: `http://127.0.0.1:${fx.port}/zip` }));
    }
    if (req.url === '/zip') { res.writeHead(200, { 'Content-Type': 'application/zip' }); return res.end(zipFor(fx.version)); }
    res.writeHead(404); return res.end();
  };
  fx.listen = () => new Promise((resolve) => {
    fx.server = http.createServer(fx.handler);
    fx.server.listen(fx.port, '127.0.0.1', () => { fx.port = fx.server.address().port; resolve(); });
  });
  fx.close = () => new Promise((resolve) => { if (!fx.server) return resolve(); fx.server.closeAllConnections?.(); fx.server.close(() => resolve()); fx.server = null; });
  return fx;
}

describe('T-07 自動更新 類別 D 真機閉環', { timeout: 300000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-t07-'));
  const installRoot = path.join(tmp, 'install');
  const fx = createFixture();
  let proc = null;
  let base = '';
  let hashes0Saved = null;
  const origPkgVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  const api = async (route, body) => {
    const res = await fetch(`${base}${route}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    return res.json();
  };
  const dispatch = (cmd, extra = {}) => api('/api/ai/dispatch', { cmd, ...extra });
  const getState = async () => { const s = await api('/api/ai/state'); return s.state || s; };
  const probeBtn = `(() => { const b = document.querySelector('#btn-updater'); const cs = getComputedStyle(b);
    return { text: b.textContent.trim(), tone: b.dataset.tone, disabled: b.disabled, title: b.title, border: cs.borderTopColor,
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; })()`;
  const protectedFiles = () => ({
    lib: path.join(installRoot, 'data', 'library.json'),
    png: path.join(installRoot, 'data', 'dsk-assets', 'images', 'user.png'),
    env: path.join(installRoot, '.env'),
    log: path.join(installRoot, 'logs', 'run.log')
  });

  after(async () => {
    await fx.close();
    if (proc && proc.exitCode === null) {
      try { await api('/api/ai/shutdown', {}); } catch {}
      await waitFor(() => proc.exitCode !== null, { timeoutMs: 10000 }).catch(() => proc.kill());
    }
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  });

  test('1. 啟動不被更新拖慢；主控台真實點擊檢查 → 發現新版（按鈕外觀 Δ≠0、零溢位、截圖）', async () => {
    fs.mkdirSync(path.join(installRoot, 'data', 'dsk-assets', 'images'), { recursive: true });
    fs.mkdirSync(path.join(installRoot, 'logs'), { recursive: true });
    fs.mkdirSync(path.join(installRoot, 'src'), { recursive: true });
    fs.writeFileSync(path.join(installRoot, 'package.json'), JSON.stringify({ name: 'onestage-fixture', version: '0.1.0' }));
    fs.writeFileSync(path.join(installRoot, 'src', 'app.mjs'), '// old\n');
    fs.writeFileSync(protectedFiles().lib, crypto.randomBytes(2048));
    fs.writeFileSync(protectedFiles().png, crypto.randomBytes(4096));
    fs.writeFileSync(protectedFiles().env, 'ONESTAGE_AI_TOKEN=user-secret\n');
    fs.writeFileSync(protectedFiles().log, 'user log\n');
    const hashes0 = Object.fromEntries(Object.entries(protectedFiles()).map(([k, p]) => [k, sha(p)]));
    hashes0Saved = hashes0;
    await fx.listen();

    const bootFile = path.join(tmp, 'boot.json');
    const env = {
      ...process.env, ONESTAGE_AI_PORT: '0', ONESTAGE_BOOT_INFO_FILE: bootFile, ONESTAGE_DATA_DIR: path.join(tmp, 'data'), ONESTAGE_LOGS_DIR: path.join(tmp, 'logs'),
      ONESTAGE_SKIP_BG_REFRESH: '1', ONESTAGE_UPDATE_ROOT: installRoot, ONESTAGE_UPDATE_ENDPOINT: `http://127.0.0.1:${fx.port}/release`, ONESTAGE_UPDATE_TIMEOUT_MS: '1500'
    };
    delete env.ELECTRON_RUN_AS_NODE;
    const t0 = Date.now();
    proc = spawn(ELECTRON_BIN, ['.', `--remote-debugging-port=${DEBUG_PORT}`], { cwd: ROOT, env, stdio: 'pipe' });
    const boot = await waitFor(() => (fs.existsSync(bootFile) ? JSON.parse(fs.readFileSync(bootFile, 'utf8')) : null), { label: 'boot.json' });
    base = `http://127.0.0.1:${boot.aiPort}`;
    await waitFor(async () => (await api('/api/health')).ok, { label: 'health' });
    await waitFor(() => cdpEval(isStage, 'document.readyState === "complete"'), { label: 'stage' });
    await waitFor(() => cdpEval(isConsole, 'document.readyState === "complete"'), { label: 'console' });
    console.log(`[T-07] 啟動就緒 ${Date.now() - t0}ms；啟動期間更新伺服器請求數 = ${fx.hits.length}`);
    assert.equal(fx.hits.length, 0, '啟動不應自動連線更新伺服器（不拖慢、不外洩）');

    const p0 = await waitFor(async () => { const p = await cdpEval(isConsole, probeBtn); return p.text.startsWith('🔄 v0.1.0') ? p : null; }, { label: 'updater button shows current version' });
    assert.equal(p0.tone, 'idle');
    assert.ok(p0.sw <= p0.cw, `零水平溢位 ${p0.sw} <= ${p0.cw}`);
    assert.equal((await getState()).updater.currentVersion, '0.1.0');

    await cdpEval(isConsole, `document.querySelector('#btn-updater').click()`);
    const p1 = await waitFor(async () => { const p = await cdpEval(isConsole, probeBtn); return p.tone === 'available' ? p : null; }, { label: 'button available' });
    assert.equal(p1.text, '⬆ v9.9.9');
    assert.notEqual(p1.border, p0.border, '按鈕外觀（邊框色）Δ≠0');
    assert.ok(p1.sw <= p1.cw);
    const u = (await getState()).updater;
    assert.deepEqual([u.hasUpdate, u.latestVersion, u.releaseNotes, u.status], [true, '9.9.9', '測試更新說明', 'idle']);
    await sleep(600);
    const snap = Buffer.from(await (await fetch(`${base}/api/ai/screenshot?target=console`)).arrayBuffer());
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 't07-console-update-available.png'), snap);
    assert.ok(snap.length > 5000);
  });

  test('2. 真實點擊更新：下載 ZIP 覆蓋，data/.env/logs 位元組級完好，行程存活、不自動重啟', async () => {
    const hashes0 = hashes0Saved;
    await cdpEval(isConsole, `document.querySelector('#btn-updater').click()`);
    const p = await waitFor(async () => { const x = await cdpEval(isConsole, probeBtn); return x.tone === 'done' ? x : null; }, { label: 'update done', timeoutMs: 20000 });
    assert.equal(p.text, '✅ 請重啟');
    assert.equal(p.disabled, true);
    const u = (await getState()).updater;
    assert.deepEqual([u.status, u.needsRestart, u.method, u.hasUpdate], ['done', true, 'zip', false]);
    // 程式檔被更新
    assert.equal(JSON.parse(fs.readFileSync(path.join(installRoot, 'package.json'), 'utf8')).version, '9.9.9');
    assert.equal(fs.readFileSync(path.join(installRoot, 'src', 'app.mjs'), 'utf8'), '// updated to 9.9.9\n');
    assert.ok(fs.existsSync(path.join(installRoot, 'src', 'brand-new.mjs')));
    // 使用者資料 100% 完好
    for (const [k, f] of Object.entries(protectedFiles())) assert.equal(sha(f), hashes0[k], `${k} 位元組級完好`);
    assert.equal(fs.existsSync(path.join(installRoot, '.tmp_update')), false, '暫存目錄已清除');
    assert.equal((await api('/api/health')).ok, true, '行程存活、未自動重啟');
    // 真實專案檔案未被觸碰
    assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version, origPkgVersion);
    await sleep(400);
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 't07-console-update-done.png'), Buffer.from(await (await fetch(`${base}/api/ai/screenshot?target=console`)).arrayBuffer()));
  });

  test('3. 500／逾時／斷網：靜默降級、行程 0 崩潰、不卡住、UI 不報錯彈窗', async () => {
    const timings = {};
    for (const mode of ['500', 'hang']) {
      fx.mode = mode;
      const t0 = Date.now();
      const r = await dispatch('UPDATER_CHECK', { force: true });
      timings[mode] = Date.now() - t0;
      assert.equal(r.ok, true, `${mode}: ${JSON.stringify(r).slice(0, 200)}`);
      assert.equal(r.result.checked, false);
      assert.equal(r.result.degraded, true);
      assert.ok(timings[mode] < 5000, `${mode} 在逾時內返回 (${timings[mode]}ms)`);
      const st = (await getState()).updater;
      assert.equal(st.status, 'error');
      assert.equal(st.hasUpdate, false);
      assert.equal((await api('/api/health')).ok, true);
    }
    assert.ok(timings.hang >= 1400, `hang 確實等到逾時 (${timings.hang}ms)`);
    await fx.close(); // 斷網（連線被拒）
    const t1 = Date.now();
    const down = await dispatch('UPDATER_CHECK', { force: true });
    assert.equal(down.ok, true);
    assert.equal(down.result.degraded, true);
    assert.ok(Date.now() - t1 < 5000);
    const btn = await cdpEval(isConsole, probeBtn);
    assert.equal(btn.tone, 'done', '降級不會抹掉「已更新請重啟」提示');
    assert.ok((await getState()).updater.error.length > 0, '錯誤原因記錄於 state.updater.error（AI 可讀），不彈窗');
    console.log('[T-07] 降級耗時(ms):', JSON.stringify(timings), '斷網錯誤 =', down.result.error);
    assert.equal((await api('/api/health')).ok, true);
    // 舞台視窗仍可正常操作
    assert.equal((await dispatch('TEXT_LOAD', { slot: 'pvw', text: '降級後仍可操作' })).ok, true);
  });

  test('4. 演出中（PGM 非 idle）拒絕更新：UPDATER_BUSY_ON_AIR、檔案位元組不變、按鈕鎖定', async () => {
    fx.mode = 'ok';
    fx.version = '10.0.0';
    await fx.listen();
    assert.equal((await dispatch('TEXT_LOAD', { slot: 'pgm', text: '現場播出中' })).ok, true);
    assert.notEqual((await getState()).pgm.type, 'idle', 'PGM 已上線');
    const r = await dispatch('UPDATER_CHECK', { force: true });
    assert.equal(r.ok, true);
    assert.equal(r.result.hasUpdate, true);
    const filesBefore = { pkg: sha(path.join(installRoot, 'package.json')), app: sha(path.join(installRoot, 'src', 'app.mjs')) };
    const zipHitsBefore = fx.hits.filter((h) => h === '/zip').length;
    const apply = await dispatch('UPDATER_APPLY');
    assert.equal(apply.ok, false);
    assert.equal(apply.code, 'UPDATER_BUSY_ON_AIR', JSON.stringify(apply).slice(0, 300));
    assert.equal(fx.hits.filter((h) => h === '/zip').length, zipHitsBefore, '演出中連 ZIP 都不下載');
    assert.deepEqual({ pkg: sha(path.join(installRoot, 'package.json')), app: sha(path.join(installRoot, 'src', 'app.mjs')) }, filesBefore, '檔案位元組不變');
    // needsRestart 已為 true（上一輪），按鈕仍鎖定；確認 UI 不讓使用者在演出中誤觸
    const btn = await cdpEval(isConsole, probeBtn);
    assert.equal(btn.disabled, true);
    assert.equal((await api('/api/health')).ok, true);
    assert.ok(btn.sw <= btn.cw, '零水平溢位');
  });
});
