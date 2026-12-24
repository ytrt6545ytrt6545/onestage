/**
 * Zoom 會議模式 Ticket 06 — Live Reality E2E 真機閉環驗收
 * 驗證：
 * 1. 全部 8 條新指令公開於 GET /api/ai/schema 且可由 POST /api/ai/dispatch 同源 AI 控制
 * 2. 開啟 Zoom 模式時頂邊懸浮藥丸（zoom-pill.html）真實載入、零水平溢位，關閉即隱藏
 * 3. STAGE_AUDIO_DUCK / STAGE_AUDIO_MUTE 觸發主控台按鈕樣式真實差分（Δ ≠ 0）並可恢復
 * 4. 展開 #popover-zoom 擷取主控台真機 PNG 快照（test/artifacts/e2e-zoom-console-live.png）
 */

import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { enablePerMonitorDpiV2, isWindow } from '../src/native/win32.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACTS_DIR = path.join(ROOT, 'test', 'artifacts');
const ELECTRON_BIN = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const DEBUG_PORT = 19338;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const NEW_ZOOM_CMDS = [
  'ZOOM_MODE_SET',
  'ZOOM_PROBE',
  'ZOOM_EVICT_VIRTUAL',
  'ZOOM_SHARE_TRIGGER',
  'ZOOM_SHARE_STOP',
  'ZOOM_SWITCH_FOCUS',
  'STAGE_AUDIO_DUCK',
  'STAGE_AUDIO_MUTE'
];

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
      clearTimeout(timer);
      ws.close();
      if (msg.result?.exceptionDetails) {
        reject(new Error(JSON.stringify(msg.result.exceptionDetails.exception?.description || msg.result.exceptionDetails.text)));
      } else {
        resolve(msg.result?.result?.value);
      }
    };
    ws.onerror = (e) => { clearTimeout(timer); reject(e); };
  });
}

const isConsole = (u) => /console\.html/.test(u);
const isPill = (u) => /zoom-pill\.html/.test(u);

describe('Zoom 會議模式 Ticket 06 — Live Reality E2E 真機閉環', { timeout: 180000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-zoom-e2e-'));
  let proc = null;
  let base = '';
  let boot = null;

  const api = async (route, body) => {
    const res = await fetch(
      `${base}${route}`,
      body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined
    );
    return res.json();
  };
  const dispatch = (cmd, extra = {}) => api('/api/ai/dispatch', { cmd, ...extra });

  after(async () => {
    if (proc && proc.exitCode === null) {
      try { await api('/api/ai/shutdown', {}); } catch {}
      await waitFor(() => proc.exitCode !== null, { timeoutMs: 10000 }).catch(() => proc.kill());
    }
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  });

  test('1. AI Schema 公開全部 8 條新指令且 state.zoom / state.stageAudio 就緒', async () => {
    enablePerMonitorDpiV2();
    const bootFile = path.join(tmp, 'boot.json');
    const env = {
      ...process.env,
      ONESTAGE_AI_PORT: '0',
      ONESTAGE_BOOT_INFO_FILE: bootFile,
      ONESTAGE_DATA_DIR: path.join(tmp, 'data'),
      ONESTAGE_LOGS_DIR: path.join(tmp, 'logs'),
      ONESTAGE_SKIP_BG_REFRESH: '1'
    };
    delete env.ELECTRON_RUN_AS_NODE;
    proc = spawn(ELECTRON_BIN, ['.', `--remote-debugging-port=${DEBUG_PORT}`], { cwd: ROOT, env, stdio: 'pipe' });
    boot = await waitFor(() => (fs.existsSync(bootFile) ? JSON.parse(fs.readFileSync(bootFile, 'utf8')) : null), { label: 'boot.json' });
    base = `http://127.0.0.1:${boot.aiPort}`;
    await waitFor(async () => (await api('/api/health')).ok, { label: 'health' });
    await waitFor(() => cdpEval(isConsole, 'document.readyState === "complete"'), { label: 'console' });
    assert.ok(isWindow(boot.consoleHwnd), 'console HWND 有效');

    const schemaRes = await api('/api/ai/schema');
    const schema = schemaRes.schema || schemaRes;
    for (const cmd of NEW_ZOOM_CMDS) {
      assert.ok(schema.commands?.[cmd], `AI Schema 缺少指令 ${cmd}`);
      assert.ok(String(schema.commands[cmd].description || '').trim().length > 0, `${cmd} 缺少說明`);
    }
    const st = await api('/api/ai/state');
    const state = st.state || st;
    assert.equal(typeof state.zoom, 'object');
    assert.equal(typeof state.stageAudio, 'object');
    assert.equal(state.stageAudio.pvwForceMute, true);
  });

  test('2. Zoom 模式開啟頂邊懸浮藥丸零水平溢位、音訊安全艙樣式真實差分與截圖存證', async () => {
    // quarantineEnabled: false 避免測試過程搬動使用者本機真實視窗
    const onRes = await dispatch('ZOOM_MODE_SET', { enabled: true, quarantineEnabled: false });
    assert.equal(onRes.ok, true, JSON.stringify(onRes));
    assert.equal(onRes.state.zoom.enabled, true);
    assert.equal(onRes.state.zoom.pillVisible, true);

    await waitFor(() => cdpEval(isPill, 'document.readyState === "complete" && Boolean(document.getElementById("pill-toggle"))'), { label: 'zoom-pill.html' });
    const pillInfo = await cdpEval(isPill, `(() => ({
      url: location.href,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      text: document.getElementById('pill-toggle')?.textContent?.trim() || '',
      bodyPreview: (document.body?.innerHTML || '').slice(0, 200)
    }))()`);
    assert.equal(pillInfo.overflow, false, '頂邊懸浮藥丸不可水平溢位');
    assert.ok(pillInfo.text.length > 0, `藥丸主按鈕應有文字: ${JSON.stringify(pillInfo)}`);

    // 音訊插話降音 Δ ≠ 0
    const beforeDuck = await cdpEval(isConsole, `(() => {
      const el = document.getElementById('btn-stage-duck');
      const cs = getComputedStyle(el);
      return { text: el.textContent.trim(), border: cs.borderColor, cls: el.className };
    })()`);
    const duckOn = await dispatch('STAGE_AUDIO_DUCK', { active: true });
    assert.equal(duckOn.ok, true);
    assert.equal(duckOn.state.stageAudio.effectiveGain, 0.15);
    await waitFor(() => cdpEval(isConsole, 'document.getElementById("btn-stage-duck")?.classList.contains("audio-btn-ducked")'), { label: 'duck active class' });
    const afterDuck = await cdpEval(isConsole, `(() => {
      const el = document.getElementById('btn-stage-duck');
      const cs = getComputedStyle(el);
      return { text: el.textContent.trim(), border: cs.borderColor, cls: el.className };
    })()`);
    assert.notEqual(afterDuck.border, beforeDuck.border, '插話降音啟動後按鈕邊框色必須改變 (Δ≠0)');
    assert.notEqual(afterDuck.text, beforeDuck.text);

    // 舞台靜音 Δ ≠ 0 與還原
    const muteOn = await dispatch('STAGE_AUDIO_MUTE', { muted: true });
    assert.equal(muteOn.ok, true);
    assert.equal(muteOn.state.stageAudio.effectiveGain, 0);
    await waitFor(() => cdpEval(isConsole, 'document.getElementById("btn-stage-mute")?.classList.contains("audio-btn-muted")'), { label: 'mute active class' });
    await dispatch('STAGE_AUDIO_MUTE', { muted: false });
    await dispatch('STAGE_AUDIO_DUCK', { active: false });
    await waitFor(() => cdpEval(isConsole, '!document.getElementById("btn-stage-duck")?.classList.contains("audio-btn-ducked")'), { label: 'duck reset' });

    // 驗證主控台頂列零水平溢位、展開 Zoom Popover 並存截圖
    await cdpEval(isConsole, 'document.getElementById("btn-topbar-zoom-menu").click();');
    await waitFor(() => cdpEval(isConsole, '!document.getElementById("popover-zoom").hidden'), { label: 'popover-zoom visible' });
    await sleep(250);

    const overflowCheck = await cdpEval(isConsole, 'document.documentElement.scrollWidth - document.documentElement.clientWidth');
    assert.ok(overflowCheck <= 2, `主控台不應水平溢位，實測超出 ${overflowCheck}px`);

    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const shotRes = await fetch(`${base}/api/ai/screenshot?target=console`);
    assert.equal(shotRes.ok, true);
    const pngBuf = Buffer.from(await shotRes.arrayBuffer());
    assert.equal(pngBuf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', '截圖必須是合法 PNG');
    assert.ok(pngBuf.length > 10000, `截圖檔案過小 (${pngBuf.length} bytes)`);
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-zoom-console-live.png'), pngBuf);

    // 關閉 Zoom 模式
    const offRes = await dispatch('ZOOM_MODE_SET', { enabled: false });
    assert.equal(offRes.ok, true);
    assert.equal(offRes.state.zoom.enabled, false);
    assert.equal(offRes.state.zoom.pillVisible, false);
  });
});
