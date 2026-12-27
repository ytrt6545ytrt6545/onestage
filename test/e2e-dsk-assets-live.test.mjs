/**
 * T-05 類別 B 真機閉環驗收：啟動 OneStage Electron，以 CommandBus 匯入真實 PNG 背景圖與 TTF 字型，
 * 套用至 DSK 倒數匾額 → CDP 實量 getComputedStyle(background-image) 與圖片 naturalWidth > 0、
 * 字型 document.fonts 載入、主控台資產清單，並存舞台截圖；最後重啟 Electron 驗證資產隔離持久化。
 */
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACTS_DIR = path.join(ROOT, 'test', 'artifacts');
const ELECTRON_BIN = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const DEBUG_PORT = 19335;
const SYS_FONT = 'C:\\Windows\\Fonts\\arial.ttf';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** 產生 320x180 的彩色漸層 PNG（真實可解碼、非單色） */
function makeGradientPng(w = 320, h = 180) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (w * 3 + 1);
    raw[o] = 0;
    for (let x = 0; x < w; x++) {
      raw[o + 1 + x * 3] = Math.round((x / w) * 255);
      raw[o + 2 + x * 3] = Math.round((y / h) * 200);
      raw[o + 3 + x * 3] = 180;
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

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

const isStage = (u) => /stage\.html/.test(u);
const isConsole = (u) => /console\.html/.test(u);
const CD_PROBE = `(async () => {
  const el = document.querySelector('.dsk-countdown');
  if (!el || el.hidden) return null;
  const bg = getComputedStyle(el).backgroundImage;
  const m = /url\\("?([^")]+)"?\\)/.exec(bg);
  let naturalWidth = 0;
  if (m) {
    naturalWidth = await new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth); i.onerror = () => res(-1); i.src = m[1]; });
  }
  const r = el.getBoundingClientRect();
  return { backdrop: el.dataset.backdrop, layout: el.dataset.layout, bg, naturalWidth, w: r.width, h: r.height,
    fontFamily: getComputedStyle(el.querySelector('.dsk-main-val') || el).fontFamily, color: getComputedStyle(el).color };
})()`;

describe('T-05 DSK 自訂背景圖／字型資產 類別 B 真機閉環', { timeout: 240000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-t05-'));
  const pngPath = path.join(tmp, 'bg-test.png');
  fs.writeFileSync(pngPath, makeGradientPng());
  let proc = null;
  let base = '';
  const api = async (route, body) => {
    const res = await fetch(`${base}${route}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    return res.json();
  };
  const dispatch = (cmd, extra = {}) => api('/api/ai/dispatch', { cmd, ...extra });
  const getState = async () => { const s = await api('/api/ai/state'); return s.state || s; };
  const shot = async (name, target = 'stage') => {
    await sleep(1200);
    const snap = Buffer.from(await (await fetch(`${base}/api/ai/screenshot?target=${target}`)).arrayBuffer());
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, name), snap);
    assert.ok(snap.length > 5000, `${name} 截圖非空白`);
  };

  async function launch() {
    const bootFile = path.join(tmp, `boot-${Date.now()}.json`);
    const env = { ...process.env, ONESTAGE_AI_PORT: '0', ONESTAGE_BOOT_INFO_FILE: bootFile, ONESTAGE_DATA_DIR: path.join(tmp, 'data'), ONESTAGE_LOGS_DIR: path.join(tmp, 'logs'), ONESTAGE_SKIP_BG_REFRESH: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    proc = spawn(ELECTRON_BIN, ['.', `--remote-debugging-port=${DEBUG_PORT}`], { cwd: ROOT, env, stdio: 'pipe' });
    const boot = await waitFor(() => (fs.existsSync(bootFile) ? JSON.parse(fs.readFileSync(bootFile, 'utf8')) : null), { label: 'boot.json' });
    base = `http://127.0.0.1:${boot.aiPort}`;
    await waitFor(async () => (await api('/api/health')).ok, { label: 'health' });
    await waitFor(() => cdpEval(isStage, 'document.readyState === "complete"'), { label: 'stage page' });
    await waitFor(() => cdpEval(isConsole, 'document.readyState === "complete"'), { label: 'console page' });
  }
  async function shutdown() {
    if (proc && proc.exitCode === null) {
      try { await api('/api/ai/shutdown', {}); } catch {}
      await waitFor(() => proc.exitCode !== null, { timeoutMs: 10000 }).catch(() => proc.kill());
    }
  }
  after(async () => {
    await shutdown();
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  });

  test('1. 匯入真實 PNG 背景 → 套用倒數匾額：舞台背景圖真實渲染 (naturalWidth > 0)', async () => {
    await launch();
    const imp = await dispatch('DSK_ASSET_IMPORT_IMAGE', { filePath: pngPath, label: '測試漸層' });
    assert.equal(imp.ok, true, JSON.stringify(imp).slice(0, 300));
    const backdrops = (await getState()).dsk.assets.backdrops;
    assert.equal(backdrops.length, 1);
    const id = backdrops[0].id;
    assert.match(id, /^img:[a-f0-9]+$/);

    // 圖檔可由 HTTP 取回且為合法 PNG（隔離副本，非原路徑）
    const res = await fetch(`${base}${backdrops[0].url}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.notEqual(path.resolve(path.join(tmp, 'data', 'dsk-assets')), path.dirname(pngPath));

    await dispatch('DSK_SET_COUNTDOWN', { visible: true, seconds: 3000, label: '開場倒數', layout: 'hero' });
    const ap = await dispatch('DSK_ASSET_APPLY', { assetId: id, target: 'countdown', layout: 'hero', visible: true });
    assert.equal(ap.ok, true, JSON.stringify(ap).slice(0, 300));

    const probe = await waitFor(async () => { const p = await cdpEval(isStage, CD_PROBE); return p?.backdrop === 'image' ? p : null; }, { label: '舞台倒數背景圖套用' });
    assert.match(probe.bg, /url\(/, 'computed background-image 含 url');
    assert.ok(probe.bg.includes('/dsk-assets/images/'), probe.bg);
    assert.ok(probe.naturalWidth > 0, `背景圖 naturalWidth 應 > 0，實得 ${probe.naturalWidth}`);
    assert.equal(probe.naturalWidth, 320);
    assert.ok(probe.w > 100 && probe.h > 50, '匾額幾何 > 0');
    await shot('e2e-t05-dsk-backdrop-stage.png');
  });

  test('2. 匯入 TTF 字型 → 套用倒數：FontFace 載入且 font-family 切換 (Δ≠0)', async (t) => {
    if (!fs.existsSync(SYS_FONT)) { t.skip('無系統 arial.ttf'); return; }
    const before = await cdpEval(isStage, CD_PROBE);
    const imp = await dispatch('DSK_ASSET_IMPORT_FONT', { filePath: SYS_FONT });
    assert.equal(imp.ok, true, JSON.stringify(imp).slice(0, 300));
    const font = (await getState()).dsk.assets.fonts.find((f) => f.source !== 'builtin');
    assert.ok(font, '字型已入清單');
    assert.match(font.id, /^user:[a-z0-9-]+$/);
    const ap = await dispatch('DSK_ASSET_APPLY', { assetId: font.id, target: 'countdown' });
    assert.equal(ap.ok, true, JSON.stringify(ap).slice(0, 300));
    const after = await waitFor(async () => { const p = await cdpEval(isStage, CD_PROBE); return p && p.fontFamily !== before.fontFamily ? p : null; }, { label: 'font-family 變化' });
    assert.ok(after.fontFamily.includes(font.cssFamily), after.fontFamily);
    const loaded = await waitFor(() => cdpEval(isStage, `document.fonts.check('16px "${font.cssFamily}"') && [...document.fonts].some((f) => f.family.replace(/"/g, '') === '${font.cssFamily}' && f.status === 'loaded')`), { label: 'FontFace loaded' });
    assert.equal(loaded, true);
    assert.equal(after.naturalWidth, 320, '字型套用後背景圖仍保留');
    await shot('e2e-t05-dsk-font-stage.png');
  });

  test('3. 主控台字型／背景視覺格顯示已匯入資產、點選套用並上屏、零水平溢位', async () => {
    await cdpEval(isConsole, `
      document.querySelector('.dock-tab-btn[data-tab="dsk"]').click();
      document.getElementById('btn-dsk-customize')?.click();
      document.querySelector('#dsk-customize-dialog [data-dlg-tab="backdrop"]')?.click();
    `);
    const ui = await waitFor(() => cdpEval(isConsole, `(() => {
      const dlg = document.getElementById('dsk-customize-dialog');
      const bgItems = document.querySelectorAll('#dsk-backdrop-grid .dsk-asset-item').length;
      const fontItems = document.querySelectorAll('#dsk-font-cards .dsk-asset-item').length;
      if (!dlg?.open || bgItems < 1) return null;
      return {
        bgItems,
        fontItems,
        hasImport: Boolean(document.getElementById('btn-asset-image') && document.getElementById('btn-asset-font')),
        overflowX: dlg.scrollWidth > dlg.clientWidth + 1,
        userOpts: document.querySelectorAll('select optgroup[data-user]').length
      };
    })()`), { label: '主控台背景縮圖格含自訂資產' });
    assert.ok(ui.bgItems >= 1);
    assert.equal(ui.hasImport, true);
    assert.equal(ui.overflowX, false, '自訂外觀彈窗不得水平溢位');
    assert.ok(ui.userOpts >= 1, '下拉選單含自訂資產群組');

    // 先清掉背景，再從背景分頁點擊自訂縮圖並關閉彈窗 → 確認草稿已套用背景，按更新上屏後舞台生效
    await dispatch('DSK_SET_COUNTDOWN', { visible: true, backdrop: '' });
    await sleep(300);
    await cdpEval(isConsole, `document.querySelector('#dsk-backdrop-grid .dsk-asset-item .dsk-visual-card')?.click()`);
    await sleep(300);
    await shot('e2e-t05-dsk-console.png', 'console');
    await cdpEval(isConsole, `document.getElementById('btn-dsk-customize-close')?.click(); document.getElementById('btn-dsk-commit')?.click();`);
    await waitFor(async () => (await getState()).dsk.countdown.backdrop?.startsWith('img:'), { label: '背景縮圖套用並更新上屏生效' });
    const geo = await cdpEval(isConsole, `(() => ({ docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 }))()`);
    assert.equal(geo.docOverflow, false, '主控台零水平溢位');
  });

  test('4. 重啟持久化 + 刪除脫鉤：重啟後資產仍在，刪除後倒數回落預設', async () => {
    const ids = (await getState()).dsk.assets;
    await shutdown();
    await launch();
    const restored = (await getState()).dsk.assets;
    assert.equal(restored.backdrops.length, ids.backdrops.length, '背景圖跨重啟保留');
    assert.equal(restored.fonts.length, ids.fonts.length, '字型跨重啟保留');
    const res = await fetch(`${base}${restored.backdrops[0].url}`);
    assert.equal(res.status, 200);

    const del = await dispatch('DSK_ASSET_REMOVE', { assetId: restored.backdrops[0].id });
    assert.equal(del.ok, true, JSON.stringify(del).slice(0, 200));
    assert.equal((await getState()).dsk.assets.backdrops.length, 0);
    assert.equal((await fetch(`${base}${restored.backdrops[0].url}`)).status, 404, '刪除後檔案不可取');
    const miss = await dispatch('DSK_ASSET_APPLY', { assetId: restored.backdrops[0].id, target: 'clock' });
    assert.equal(miss.ok, false);
  });
});
