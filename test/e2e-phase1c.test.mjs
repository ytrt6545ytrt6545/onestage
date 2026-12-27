/**
 * OneStage (壹舞台) — Phase 1C 真機閉環驗收：DSK 8 版型、SVG 環形進度、全螢幕大倒數與 4 格收藏庫
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ARTIFACTS_DIR = path.join(ROOT, 'test', 'artifacts');
const ELECTRON_BIN = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(fn, { timeoutMs = 25000, intervalMs = 150, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const val = await fn();
      if (val) return val;
    } catch (err) {
      lastErr = err;
    }
    await sleep(intervalMs);
  }
  throw new Error(`Timeout waiting for ${label}${lastErr ? `: ${lastErr.message}` : ''}`);
}

async function apiGet(baseUrl, route) {
  const res = await fetch(`${baseUrl}${route}`);
  return { status: res.status, data: await res.json() };
}

async function apiPost(baseUrl, route, body) {
  const res = await fetch(`${baseUrl}${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return { status: res.status, data: await res.json() };
}

async function cdpEval(debugPort, titleMatch, expression) {
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const target = targets.find((t) => t.type === 'page' && String(t.title || '').includes(titleMatch));
  if (!target?.webSocketDebuggerUrl) throw new Error(`CDP target "${titleMatch}" not found`);
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error(`CDP timeout on ${titleMatch}`));
    }, 6000);
    ws.onopen = () =>
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id !== 1) return;
      clearTimeout(timer);
      ws.close();
      if (msg.result?.exceptionDetails) reject(new Error(msg.result.exceptionDetails.text || 'CDP error'));
      else resolve(msg.result?.result?.value);
    };
    ws.onerror = (err) => {
      clearTimeout(timer);
      reject(err);
    };
  });
}

describe('🎨 Phase 1C 真機閉環驗收：DSK 4 版式 / SVG 環形 / 全螢幕大倒數 / 4 格收藏', { timeout: 90000 }, () => {
  let electronProc = null;
  let bootInfo = null;
  let baseUrl = '';
  const debugPort = 19325;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-p1c-'));
  const bootFile = path.join(tmpDir, 'boot.json');
  const dataDir = path.join(tmpDir, 'data');
  const logsDir = path.join(tmpDir, 'logs');

  before(async () => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const childEnv = {
      ...process.env,
      ONESTAGE_AI_PORT: '0',
      ONESTAGE_BOOT_INFO_FILE: bootFile,
      ONESTAGE_DATA_DIR: dataDir,
      ONESTAGE_LOGS_DIR: logsDir,
      ONESTAGE_SKIP_BG_REFRESH: '1'
    };
    delete childEnv.ELECTRON_RUN_AS_NODE;

    electronProc = spawn(ELECTRON_BIN, ['.', `--remote-debugging-port=${debugPort}`], {
      cwd: ROOT,
      env: childEnv,
      stdio: 'pipe'
    });

    bootInfo = await waitFor(
      () => (fs.existsSync(bootFile) ? JSON.parse(fs.readFileSync(bootFile, 'utf8')) : null),
      { timeoutMs: 25000, label: 'Phase 1C Electron boot.json' }
    );
    baseUrl = `http://127.0.0.1:${bootInfo.aiPort}`;
    await waitFor(async () => (await apiGet(baseUrl, '/api/health')).data?.ok, { label: 'health' });
  });

  after(async () => {
    if (electronProc && electronProc.exitCode === null) {
      try { await apiPost(baseUrl, '/api/ai/shutdown', {}); } catch {}
      await waitFor(() => electronProc.exitCode !== null, { timeoutMs: 10000 }).catch(() => electronProc.kill());
    }
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  });

  test('1. 一鍵套用「蓮華大倒數 (hero-lotus)」與「SVG 環形進度 + 莊嚴黑金字卡」同源渲染', async () => {
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DSK_APPLY_TEMPLATE', target: 'countdown', templateId: 'hero-lotus', visible: true });
    const heroDom = await waitFor(() =>
      cdpEval(debugPort, '唯一合成舞台', `(() => {
        const el = document.querySelector('#dsk-root .dsk-countdown');
        return el && !el.hidden && el.dataset.layout === 'hero' && el.dataset.backdrop === 'lotus' ? el.getBoundingClientRect().width : 0;
      })()`)
    , { label: 'Hero lotus countdown rendered on Stage' });
    assert.ok(heroDom >= 800, '全螢幕大倒數寬度必須覆蓋全舞台');

    await sleep(300);
    const snapHero = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=stage`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-stage-9-dsk-hero-lotus.png'), snapHero);

    // 切換為環形進度 + 莊嚴黑金字卡
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DSK_APPLY_TEMPLATE', target: 'countdown', templateId: 'ring', visible: true });
    await apiPost(baseUrl, '/api/ai/dispatch', {
      cmd: 'DSK_SET_CARD',
      visible: true,
      title: '壹舞台 Phase 1C · 純 Web SVG 環形 ＋ 莊嚴黑金字卡',
      subtitle: '0 WPF 重工 · 與 PGM 監看視窗 100% cqw 等比同源縮放',
      theme: 'gold-classic',
      fontId: 'serif',
      clearOnCut: true
    });

    const ringReady = await waitFor(() =>
      cdpEval(debugPort, '唯一合成舞台', `(() => {
        const svg = document.querySelector('#dsk-root .dsk-ring-svg');
        const fg = document.querySelector('#dsk-root .dsk-ring-fg');
        const card = document.querySelector('#dsk-root .dsk-card');
        return svg && !svg.classList.contains('is-hidden') && fg.style.strokeDashoffset !== '' && card && !card.hidden && card.dataset.theme === 'gold-classic';
      })()`)
    , { label: 'SVG ring and gold-classic card rendered' });
    assert.equal(ringReady, true);

    await sleep(300);
    const snapRing = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=stage`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-stage-10-dsk-ring-card.png'), snapRing);
    assert.equal(Buffer.compare(snapHero, snapRing) !== 0, true);
  });

  test('2. DSK 4 格最愛收藏持久化落地 ＋ Console DSK 設計頁籤零水平溢位', async () => {
    const favRes = await apiPost(baseUrl, '/api/ai/dispatch', {
      cmd: 'DSK_SAVE_FAVORITE',
      channel: 'tmr',
      slotIndex: 0,
      saveAsTemplateLabel: '自訂環形'
    });
    assert.equal(favRes.status, 200);
    assert.ok(fs.existsSync(path.join(dataDir, 'dsk-favorites.json')), 'dsk-favorites.json 必須持久化至磁碟');

    const uiCheck = await cdpEval(debugPort, '導播控場艙', `(() => {
      document.querySelector('.dock-tab-btn[data-tab="dsk"]').click();
      document.getElementById('btn-dsk-customize')?.click();
      const pvRect = document.getElementById('dsk-dlg-preview-stage')?.getBoundingClientRect();
      const tabs = document.querySelectorAll('#dsk-customize-dialog [data-dlg-tab]').length;
      const res = {
        dskVisible: !document.getElementById('tab-dsk').hidden,
        dlgOpen: Boolean(document.getElementById('dsk-customize-dialog')?.open),
        pvW: pvRect?.width || 0,
        pvH: pvRect?.height || 0,
        tabs,
        tplButtons: document.querySelectorAll('#dsk-template-row .dsk-visual-card').length,
        firstTplText: document.querySelector('#dsk-template-row .dsk-visual-card')?.textContent || '',
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth
      };
      document.getElementById('btn-dsk-customize-close')?.click();
      return res;
    })()`);

    assert.equal(uiCheck.dskVisible, true);
    assert.equal(uiCheck.dlgOpen, true, '自訂外觀彈窗應可開啟');
    assert.ok(uiCheck.pvW > 120 && uiCheck.pvH > 60, `頂部即時預覽幾何應 > 0: ${uiCheck.pvW}x${uiCheck.pvH}`);
    assert.equal(uiCheck.tabs, 3, '應顯示 樣式/字型/背景 3 個分頁');
    assert.equal(uiCheck.tplButtons, 4, '主面板精簡顯示 4 款常用套裝卡');
    assert.ok(uiCheck.firstTplText.includes('自訂環形'));
    assert.ok(uiCheck.scrollW <= uiCheck.clientW, `Console 水平溢位: ${uiCheck.scrollW} > ${uiCheck.clientW}`);

    await sleep(300);
    const snapConsole = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=console`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-console-phase1c-dsk.png'), snapConsole);
  });
});
