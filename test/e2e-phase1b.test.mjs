/**
 * OneStage (壹舞台) — Phase 1B 真機閉環驗收：大慈恩 12 系列手抄稿 ＋ 零外部 Chrome 廣論查播 ＋ 單畫布 Iframe 合成
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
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

function startLocalStudyMockServer() {
  const catalogHtml =
    '<!DOCTYPE html><html><meta charset="utf-8"><body>' +
    '<button class="book-title">第 10 冊</button><div class="chapter-title">道前基礎</div>' +
    '<a class="a_volume" href="/zh-hant/clear-moonlight-great-ocean-0574/"><div class="volume-item-title">574 修學勝利</div></a>' +
    '<a class="a_volume" href="/zh-hant/clear-moonlight-great-ocean-0575/"><div class="volume-item-title">575 憶念師恩最新</div></a>' +
    '</body></html>';

  let mockHost = '';
  const helperHtml = () => `<!DOCTYPE html><html><meta charset="utf-8"><body>
    <button id="mode-single">單筆</button>
    <select id="course"><option value="gl1">gl1</option><option value="fengshan">fengshan</option></select>
    <button id="page-tab">頁行</button><button id="text-tab">原文</button><button id="audio-tab">音檔</button>
    <input id="p1"/><input id="l1"/><input id="p2"/><input id="l2"/>
    <button id="search">查詢</button>
    <div id="result"></div>
    <script>
      document.getElementById('search').onclick = () => {
        const p1 = document.getElementById('p1').value;
        const l1 = document.getElementById('l1').value;
        const p2 = document.getElementById('p2').value;
        const l2 = document.getElementById('l2').value;
        document.getElementById('result').innerHTML =
          '<a href="' + ${JSON.stringify(mockHost)} + '/merged-player#gl1/12A,747~12B,0,240">廣論 P' + p1 + 'L' + l1 + '-P' + p2 + 'L' + l2 + ' 範圍播放</a>' +
          '<span> 第 2 冊 P' + p1 + 'L' + l1 + '~P' + p2 + 'L' + l2 + '</span>';
      };
    </script>
  </body></html>`;

  const mergedPlayerHtml =
    '<!DOCTYPE html><html><meta charset="utf-8"><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#0f172a;color:#f8fafc;font-family:sans-serif">' +
    '<h1 style="font-size:44px;margin:0">廣論範圍合併播放器 · merged-player</h1>' +
    '<p style="font-size:24px;color:#34d399;margin-top:14px">gl1 / 12A 12:27 → 12B 04:00（零外部 Chrome 單畫布 Iframe）</p>' +
    '</body></html>';

  const srv = http.createServer((req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (u.pathname === '/catalog/ggl.html') res.end(catalogHtml);
    else if (u.pathname === '/merged-player') res.end(mergedPlayerHtml);
    else res.end(helperHtml());
  });

  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      mockHost = `http://127.0.0.1:${port}`;
      resolve({
        baseUrl: mockHost,
        close: () => new Promise((r) => srv.close(r))
      });
    });
  });
}

describe('📖 Phase 1B 真機閉環驗收：大慈恩 12 系列目錄 ＋ 零外部 Chrome 廣論範圍查播', { timeout: 90000 }, () => {
  let mockSrv = null;
  let electronProc = null;
  let bootInfo = null;
  let baseUrl = '';
  const debugPort = 19324;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-p1b-'));
  const bootFile = path.join(tmpDir, 'boot.json');
  const dataDir = path.join(tmpDir, 'data');
  const logsDir = path.join(tmpDir, 'logs');

  before(async () => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    mockSrv = await startLocalStudyMockServer();

    const childEnv = {
      ...process.env,
      ONESTAGE_AI_PORT: '0',
      ONESTAGE_BOOT_INFO_FILE: bootFile,
      ONESTAGE_DATA_DIR: dataDir,
      ONESTAGE_LOGS_DIR: logsDir,
      ONESTAGE_SKIP_BG_REFRESH: '1',
      ONESTAGE_AMRTF_CATALOG_BASE: `${mockSrv.baseUrl}/catalog`,
      ONESTAGE_LAMRIM_HELPER_URL: `${mockSrv.baseUrl}/helper`
    };
    delete childEnv.ELECTRON_RUN_AS_NODE;

    electronProc = spawn(ELECTRON_BIN, ['.', `--remote-debugging-port=${debugPort}`], {
      cwd: ROOT,
      env: childEnv,
      stdio: 'pipe'
    });

    bootInfo = await waitFor(
      () => (fs.existsSync(bootFile) ? JSON.parse(fs.readFileSync(bootFile, 'utf8')) : null),
      { timeoutMs: 25000, label: 'Phase 1B Electron boot.json' }
    );
    baseUrl = `http://127.0.0.1:${bootInfo.aiPort}`;
    await waitFor(async () => (await apiGet(baseUrl, '/api/health')).data?.ok, { label: 'health' });
  });

  after(async () => {
    if (electronProc && electronProc.exitCode === null) {
      try { await apiPost(baseUrl, '/api/ai/shutdown', {}); } catch {}
      await waitFor(() => electronProc.exitCode !== null, { timeoutMs: 10000 }).catch(() => electronProc.kill());
    }
    await mockSrv?.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  });

  test('1. 大慈恩官網目錄解析落地、12 系列規則 API 與 AI 指令建立手抄稿卡片', async () => {
    const catRes = await apiGet(baseUrl, '/api/amrtf/catalog');
    assert.equal(catRes.status, 200);
    assert.equal(catRes.data.series.length, 12);

    const refreshRes = await apiGet(baseUrl, '/api/amrtf/series/ggl?lessons=1&refresh=1');
    assert.equal(refreshRes.status, 200);
    assert.equal(refreshRes.data.fresh, true);
    assert.equal(refreshRes.data.latestN, 575);
    assert.equal(refreshRes.data.lessons.length, 2);
    assert.ok(fs.existsSync(path.join(dataDir, 'series-latest.json')), 'series-latest.json 必須持久化落地');

    const addRes = await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'AMRTF_ADD', seriesId: 'gl-nanputuo', lessonInput: '12A', slot: 'pvw' });
    assert.equal(addRes.status, 200);
    assert.equal(addRes.data.state.pvw.source, 'https://www.amrtf.org/zh-hant/lamrim-transcripts-nanputuo-023/');
  });

  test('2. 零外部 Chrome 隱藏 Electron 視窗查詢廣論頁行 ＋ Stage 單畫布實景渲染 ＋ Console 頁籤零溢位', async () => {
    const queryRes = await apiPost(baseUrl, '/api/lamrim/query', {
      course: 'gl1',
      tab: 'page',
      p1: '20',
      l1: '1',
      p2: '20',
      l2: '7'
    });
    assert.equal(queryRes.status, 200, `廣論查播應成功: ${JSON.stringify(queryRes.data)}`);
    assert.ok(queryRes.data.url.includes('/merged-player#gl1/12A,747~12B,0,240'));

    // 派發 WEB_PARSE_ADD 直接進 PGM 並調整獨立字級
    const addWeb = await apiPost(baseUrl, '/api/ai/dispatch', {
      cmd: 'WEB_PARSE_ADD',
      rawText: `${queryRes.data.title}\n${queryRes.data.url}`,
      slot: 'pgm'
    });
    assert.equal(addWeb.status, 200);
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'WEB_ZOOM', slot: 'pgm', zoomFactor: 1.4 });

    await waitFor(() =>
      cdpEval(debugPort, '唯一合成舞台', `(() => {
        const f = ['web-webA', 'web-webB'].map((id) => document.getElementById(id))
          .find((v) => v && v.classList.contains('active'));
        return Boolean(f && f.videoWidth > 0);
      })()`)
    , { timeoutMs: 15000, label: 'Stage web deck video (captured merged-player window) active' });
    const pgmWeb = (await apiGet(baseUrl, '/api/ai/state')).data.state.pgm;
    assert.ok(String(pgmWeb.source).includes('/merged-player'), 'PGM 來源必須為廣論 merged-player 網址');
    await sleep(300);

    const stageSnap = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=stage`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-stage-8-study-iframe.png'), stageSnap);

    // 切換 Console 底部「手抄稿 / 廣論」頁籤，輸入超界講次 600 驗證紅燈阻擋、切換課程與零水平溢位
    const uiCheck = await cdpEval(debugPort, '導播控場艙', `(() => {
      document.querySelector('.dock-tab-btn[data-tab="study"]').click();
      const inp = document.getElementById('inp-amrtf-lesson');
      inp.value = '600';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const hint = document.getElementById('amrtf-hint');
      return {
        studyPaneVisible: !document.getElementById('tab-study').hidden,
        seriesCount: document.getElementById('sel-amrtf-series').options.length,
        courseCount: document.getElementById('sel-lamrim-course').options.length,
        hintLevel: hint.dataset.level,
        hintText: hint.textContent,
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth
      };
    })()`);

    assert.equal(uiCheck.studyPaneVisible, true);
    assert.equal(uiCheck.seriesCount, 12);
    assert.equal(uiCheck.courseCount, 7);
    assert.equal(uiCheck.hintLevel, 'error', `輸入超界 600 應觸發紅燈攔截: ${uiCheck.hintText}`);
    assert.ok(uiCheck.scrollW <= uiCheck.clientW, `Console 水平溢位: ${uiCheck.scrollW} > ${uiCheck.clientW}`);

    await sleep(250);
    const consoleSnap = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=console`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-console-phase1b-study.png'), consoleSnap);
  });
});
