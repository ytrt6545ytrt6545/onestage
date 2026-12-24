/**
 * OneStage (壹舞台) — Live Reality E2E 真機閉環驗收：
 * 情境式工作台 (Workspace Profiles) × 備課/演出雙模 × 深淺雙主題 × 單軌 Next × 常駐 DSK 迷你條
 *
 * 100% 獨立臨時 ONESTAGE_DATA_DIR，絕不污染正式 data/ 目錄。
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isWindow } from '../src/native/win32.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ARTIFACTS_DIR = path.join(ROOT, 'test', 'artifacts');
const ELECTRON_BIN = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const DEBUG_PORT = 19412;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, { timeoutMs = 15000, intervalMs = 150, label = 'cond' } = {}) {
  const end = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {
      lastErr = e;
    }
    await sleep(intervalMs);
  }
  throw new Error(`Timeout waiting for ${label}${lastErr ? `: ${lastErr.message}` : ''}`);
}

async function cdpEval(expression) {
  const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const target = targets.find((t) => t.type === 'page' && (String(t.url || '').includes('console.html') || String(t.title || '').includes('導播控場艙')));
  if (!target?.webSocketDebuggerUrl) throw new Error(`Console CDP target not found in ${JSON.stringify(targets.map((x) => ({ title: x.title, url: x.url })))}`);
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    const timer = setTimeout(() => { try { ws.close(); } catch {} reject(new Error('CDP eval timeout')); }, 6000);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
    ws.onmessage = (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id !== 1) return;
      clearTimeout(timer);
      ws.close();
      if (m.result?.exceptionDetails) reject(new Error(m.result.exceptionDetails.text || 'CDP error'));
      else resolve(m.result?.result?.value);
    };
    ws.onerror = (err) => { clearTimeout(timer); reject(err); };
  });
}

describe('🗂️ Live Reality E2E：情境式工作台、雙模式、深淺主題與 DSK 迷你條', { timeout: 90000 }, () => {
  let proc = null;
  let baseUrl = '';
  let boot = null;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-ws-e2e-'));
  const dataDir = path.join(tmpDir, 'data');
  const logsDir = path.join(tmpDir, 'logs');
  const bootFile = path.join(tmpDir, 'boot.json');
  const imgA = path.join(tmpDir, 'slide-a.png');
  const imgB = path.join(tmpDir, 'slide-b.png');

  async function api(route, body) {
    const res = await fetch(`${baseUrl}${route}`, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    } : undefined);
    return res.json();
  }

  async function shot(fileName) {
    await cdpEval('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
    await sleep(180);
    const res = await fetch(`${baseUrl}/api/ai/screenshot?target=console`);
    assert.equal(res.status, 200, `screenshot ${fileName} failed`);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.ok(buf.length > 5000, `screenshot ${fileName} too small: ${buf.length}`);
    fs.writeFileSync(path.join(ARTIFACTS_DIR, fileName), buf);
  }

  async function launch() {
    if (fs.existsSync(bootFile)) fs.unlinkSync(bootFile);
    const userDataDir = path.join(tmpDir, 'user-data');
    fs.mkdirSync(userDataDir, { recursive: true });
    let stderrBuf = '';
    const env = {
      ...process.env,
      ONESTAGE_AI_PORT: '0',
      ONESTAGE_DATA_DIR: dataDir,
      ONESTAGE_LOGS_DIR: logsDir,
      ONESTAGE_BOOT_INFO_FILE: bootFile,
      ONESTAGE_SKIP_BG_REFRESH: '1'
    };
    delete env.ELECTRON_RUN_AS_NODE;
    proc = spawn(ELECTRON_BIN, ['.', `--user-data-dir=${userDataDir}`, `--remote-debugging-port=${DEBUG_PORT}`], { cwd: ROOT, env, stdio: 'pipe' });
    proc.stderr?.on('data', (chunk) => {
      stderrBuf = (stderrBuf + String(chunk)).slice(-2000);
    });
    try {
      boot = await waitFor(() => (fs.existsSync(bootFile) ? JSON.parse(fs.readFileSync(bootFile, 'utf8')) : null), { timeoutMs: 30000, label: 'boot.json' });
      baseUrl = `http://127.0.0.1:${boot.aiPort}`;
      await waitFor(async () => (await api('/api/health')).ok, { timeoutMs: 15000, label: 'health' });
      await waitFor(() => cdpEval('document.readyState === "complete"'), { timeoutMs: 30000, label: 'console ready' });
    } catch (err) {
      throw new Error(`${err.message}\n--- Electron stderr ---\n${stderrBuf}`);
    }
  }

  async function shutdown() {
    if (proc && proc.exitCode === null) {
      try { await api('/api/ai/shutdown', {}); } catch {}
      await waitFor(() => proc.exitCode !== null, { timeoutMs: 10000, label: 'exit' }).catch(() => proc.kill());
    }
    proc = null;
  }

  before(async () => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    // 建立兩張 1x1 合法 PNG 供流程測試與縮圖渲染
    const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    fs.writeFileSync(imgA, tinyPng);
    fs.writeFileSync(imgB, tinyPng);
    await launch();
  });

  after(async () => {
    await shutdown();
    try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  });

  test('1. 首次啟動顯示 4 張情境卡片（零水平溢位）＋ 截圖存證', async () => {
    assert.ok(boot.consoleHwnd > 0 && isWindow(boot.consoleHwnd));
    const ui = await waitFor(() => cdpEval(`(() => {
      const ov = document.getElementById('workspace-launcher-overlay');
      const cards = document.querySelectorAll('#ws-launcher-grid .ws-card');
      if (!ov || ov.hidden || cards.length !== 4) return null;
      return {
        count: cards.length,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        names: [...cards].map((c) => c.querySelector('.ws-card-title')?.textContent?.trim())
      };
    })()`), { label: 'launcher 4 cards' });
    assert.equal(ui.count, 4);
    assert.equal(ui.overflow, false, '啟動層不得水平溢位');
    assert.deepEqual(ui.names, ['簡報放映', '研討共學', '線上會議', '視聽導播']);
    await shot('e2e-ws-01-launcher.png');
  });

  test('2. 點選「簡報放映」進入單軌柔和淺色演出模式，單擊與 ▶ 下一個真實推進 PGM', async () => {
    await api('/api/ai/dispatch', { cmd: 'RUNDOWN_ADD', id: 'cue-ws-1', type: 'image', title: '01_開場歡迎圖卡', source: imgA });
    await api('/api/ai/dispatch', { cmd: 'RUNDOWN_ADD', id: 'cue-ws-2', type: 'image', title: '02_主題投影片圖卡', source: imgB });
    await api('/api/ai/dispatch', { cmd: 'LIBRARY_ADD', id: 'lib-ws-img', type: 'image', title: '素材縮圖範例.png', source: imgA });

    await cdpEval(`document.querySelector('#ws-launcher-grid .ws-card[data-profile-id="presentation"]').click()`);
    const pState = await waitFor(() => cdpEval(`(() => {
      const ov = document.getElementById('workspace-launcher-overlay');
      const nextBtn = document.getElementById('btn-rundown-next');
      const pvw = document.querySelector('.monitor-pvw');
      const pgm = document.querySelector('.monitor-pgm');
      if (!ov?.hidden || !nextBtn || nextBtn.offsetParent === null) return null;
      const addBtn = document.getElementById('btn-add-rundown');
      return {
        bg: getComputedStyle(document.body).backgroundColor,
        theme: document.documentElement.dataset.theme,
        workMode: document.body.dataset.workMode,
        deckMode: document.body.dataset.deckMode,
        pvwHidden: getComputedStyle(pvw).display === 'none',
        pgmW: pgm.getBoundingClientRect().width,
        nextW: nextBtn.getBoundingClientRect().width,
        addHidden: getComputedStyle(addBtn).display === 'none',
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
      };
    })()`), { label: 'presentation live mode' });

    assert.equal(pState.theme, 'light');
    assert.equal(pState.bg, 'rgb(244, 244, 240)', '柔和淺色背景必須精確為 Warm Bauhaus');
    assert.equal(pState.workMode, 'live');
    assert.equal(pState.deckMode, 'single');
    assert.equal(pState.pvwHidden, true, '單軌模式下必須隱藏 PVW');
    assert.ok(pState.pgmW > 400, '單軌 PGM 必須撐滿寬度');
    assert.ok(pState.nextW > 200, '超大 ▶ 下一個按鈕必須清晰可見');
    assert.equal(pState.addHidden, true, '演出模式必須隱藏 ＋ 加入按鈕');
    assert.equal(pState.overflow, false);

    // 單擊流程項直出 PGM
    await cdpEval(`document.querySelector('.cue-item[data-cue-id="cue-ws-1"]').click()`);
    await waitFor(async () => (await api('/api/ai/state')).state.pgm.cueId === 'cue-ws-1', { label: 'single click loads pgm' });

    // 點超大 ▶ 下一個推進至第 2 項
    await cdpEval(`document.getElementById('btn-rundown-next').click()`);
    await waitFor(async () => (await api('/api/ai/state')).state.pgm.cueId === 'cue-ws-2', { label: 'next button advances pgm' });
    await sleep(250);
    await shot('e2e-ws-02-presentation-live.png');
  });

  test('3. 切換「視聽導播」：深色暗房 Δ≠0、雙軌 PVW/CUT/PGM、常駐 DSK 迷你條與備課模式', async () => {
    const sel = await api('/api/ai/dispatch', { cmd: 'UI_PROFILE_SELECT', profileId: 'broadcast' });
    assert.equal(sel.ok, true);
    // 演出中切換情境零中斷
    assert.equal(sel.state.pgm.cueId, 'cue-ws-2', '切換情境不得中斷 PGM 播出');

    const bState = await waitFor(() => cdpEval(`(() => {
      const mini = document.getElementById('dsk-minibar');
      const pvw = document.querySelector('.monitor-pvw');
      const cut = document.getElementById('btn-cut');
      if (!mini || mini.hidden || document.documentElement.dataset.theme !== 'dark') return null;
      return {
        bg: getComputedStyle(document.body).backgroundColor,
        pvwW: pvw.getBoundingClientRect().width,
        cutW: cut.getBoundingClientRect().width,
        miniH: mini.getBoundingClientRect().height,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
      };
    })()`), { label: 'broadcast dark dual mode' });

    assert.notEqual(bState.bg, 'rgb(244, 244, 240)', '深色暗房背景色必須與淺色明確不同 (Δ≠0)');
    assert.ok(bState.pvwW > 200 && bState.cutW >= 40 && bState.miniH >= 16, `雙軌與 DSK 迷你條幾何必須 > 0: ${JSON.stringify(bState)}`);
    assert.equal(bState.overflow, false);

    // 透過 DSK 迷你條啟動倒數計時（免切頁）
    await cdpEval(`[...document.querySelectorAll('#dsk-minibar .dsk-mini-chip')].find((b) => b.textContent.includes('TMR')).click()`);
    await waitFor(async () => (await api('/api/ai/state')).state.dsk.countdown.visible === true, { label: 'minibar countdown on' });

    // 切至備課模式驗證新增按鈕恢復可見
    await cdpEval(`document.getElementById('btn-mode-prep').click()`);
    await waitFor(() => cdpEval(`getComputedStyle(document.getElementById('btn-add-rundown')).display !== 'none'`), { label: 'prep mode unlocks edit' });
    await sleep(250);
    await shot('e2e-ws-03-broadcast-dark.png');
  });

  test('4. 隱藏 DSK 積木時亮出紅色警戒徽章 ＋ 常用格直上紅框 ＋ 重啟持久化', async () => {
    // 切到簡報放映（無 dskOverlay），先確保倒數輸出中，頂部紅色警戒徽章必須出現
    await api('/api/ai/dispatch', { cmd: 'DSK_SET_COUNTDOWN', visible: true, durationSec: 300 });
    await api('/api/ai/dispatch', { cmd: 'UI_PROFILE_SELECT', profileId: 'presentation', remember: true });
    const alertVis = await waitFor(() => cdpEval(`(() => {
      const b = document.getElementById('btn-dsk-hidden-alert');
      return b && !b.hidden && b.getBoundingClientRect().width > 0;
    })()`), { label: 'dsk hidden alert visible' });
    assert.equal(alertVis, true);

    // 切到視聽導播＋常用直上 PGM 紅框警戒
    await api('/api/ai/dispatch', { cmd: 'UI_PROFILE_SELECT', profileId: 'broadcast' });
    await api('/api/ai/dispatch', { cmd: 'SHOTBOX_MODE', triggerMode: 'pgm' });
    await waitFor(() => cdpEval(`document.querySelector('.shotbox-panel')?.classList.contains('is-direct-pgm')`), { label: 'shotbox direct pgm warning' });
    await api('/api/ai/dispatch', { cmd: 'UI_PROFILE_UPDATE', profileId: 'broadcast', name: '法會旗艦導播' });
    await sleep(250);
    await shot('e2e-ws-04-custom-prep.png');

    // 重啟驗證持久化
    await shutdown();
    await launch();
    const st = (await api('/api/ai/state')).state;
    const b = st.workspace.profiles.find((p) => p.id === 'broadcast');
    assert.equal(b.name, '法會旗艦導播', '自訂卡片名稱必須跨重啟保留');
    assert.equal(st.workspace.showLauncherOnStartup, false, '記住我的選擇必須跨重啟保留');
  });
});
