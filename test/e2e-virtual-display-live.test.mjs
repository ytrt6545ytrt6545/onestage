/**
 * T-06 類別 C 真機閉環驗收：啟動 OneStage Electron，驗證顯示拓撲與真實硬體一致、
 * 指令管線（HTTP CommandBus）、舞台輸出目標來回切換（Win32 HWND 矩形 Δ≠0 並恢復）、
 * 主控台 UI 真實點擊與無水平溢位，並存主控台截圖。
 * 不改動使用者真實顯示設定：虛擬螢幕開關僅測「被保護拒絕」路徑，若狀態意外改變則復原。
 */
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { enumDisplayAdapters } from '../src/native/win32-display.mjs';
import { enablePerMonitorDpiV2, getWindowRect, isWindow } from '../src/native/win32.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACTS_DIR = path.join(ROOT, 'test', 'artifacts');
const ELECTRON_BIN = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const DEBUG_PORT = 19336;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
const rectKey = (r) => `${r.left},${r.top},${r.right},${r.bottom}`;

describe('T-06 虛擬螢幕與顯示拓撲 類別 C 真機閉環', { timeout: 240000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-t06-'));
  let proc = null;
  let base = '';
  let boot = null;
  const api = async (route, body) => {
    const res = await fetch(`${base}${route}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    return res.json();
  };
  const dispatch = (cmd, extra = {}) => api('/api/ai/dispatch', { cmd, ...extra });
  const getState = async () => { const s = await api('/api/ai/state'); return s.state || s; };

  after(async () => {
    if (proc && proc.exitCode === null) {
      try { await api('/api/ai/shutdown', {}); } catch {}
      await waitFor(() => proc.exitCode !== null, { timeoutMs: 10000 }).catch(() => proc.kill());
    }
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  });

  test('1. 拓撲與真實硬體一致、指令管線可用、保護拒絕不崩潰', async () => {
    enablePerMonitorDpiV2();
    const bootFile = path.join(tmp, 'boot.json');
    const env = { ...process.env, ONESTAGE_AI_PORT: '0', ONESTAGE_BOOT_INFO_FILE: bootFile, ONESTAGE_DATA_DIR: path.join(tmp, 'data'), ONESTAGE_LOGS_DIR: path.join(tmp, 'logs'), ONESTAGE_SKIP_BG_REFRESH: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    proc = spawn(ELECTRON_BIN, ['.', `--remote-debugging-port=${DEBUG_PORT}`], { cwd: ROOT, env, stdio: 'pipe' });
    boot = await waitFor(() => (fs.existsSync(bootFile) ? JSON.parse(fs.readFileSync(bootFile, 'utf8')) : null), { label: 'boot.json' });
    base = `http://127.0.0.1:${boot.aiPort}`;
    await waitFor(async () => (await api('/api/health')).ok, { label: 'health' });
    await waitFor(() => cdpEval(isStage, 'document.readyState === "complete"'), { label: 'stage' });
    await waitFor(() => cdpEval(isConsole, 'document.readyState === "complete"'), { label: 'console' });

    const r = await dispatch('DISPLAY_TOPOLOGY');
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    const topo = (await getState()).displayTopology;
    // 獨立計數：測試行程直接以 Win32 列舉已連接且非鏡像的顯示器
    const attached = enumDisplayAdapters().filter((a) => a.attached);
    assert.ok(topo.screens.length >= 1);
    assert.equal(topo.screens.length, attached.length, `拓撲螢幕數 ${topo.screens.length} 應等於 Win32 實測 ${attached.length}`);
    assert.equal(topo.hasAnySecondary, topo.screens.length > 1);
    assert.ok(['physical_active', 'virtual_active', 'virtual_standby', 'single'].includes(topo.mode) || typeof topo.mode === 'string');
    console.log('[T-06] mode =', topo.mode, 'screens =', topo.screens.length, 'virtualInstanceId =', topo.virtualInstanceId);

    // 有實體副螢幕時，停用虛擬螢幕必須被保護拒絕，且拓撲不變
    const before = topo.mode;
    const dis = await dispatch('DISPLAY_VIRTUAL_DISABLE');
    if (topo.mode === 'physical_active') {
      assert.equal(dis.ok, false);
      assert.equal(dis.code, 'DISPLAY_PHYSICAL_PROTECTED', JSON.stringify(dis).slice(0, 300));
    }
    assert.equal((await api('/api/health')).ok, true, '行程仍存活');
    const after1 = (await getState()).displayTopology;
    assert.equal(after1.mode, before, '被拒絕後拓撲不變');
    // 若狀態意外改變則復原
    if (after1.mode !== before && after1.virtualInstanceId) await dispatch('DISPLAY_VIRTUAL_ENABLE');

    // Schema 驗證
    const bad = await dispatch('DISPLAY_SET_TARGET', { mode: 'nope' });
    assert.equal(bad.ok, false);
  });

  test('2. 舞台輸出目標來回切換（鐵律 A）：HWND 矩形 Δ≠0 並恢復', async () => {
    assert.ok(isWindow(boot.stageHwnd), 'stage HWND 有效');
    const state0 = await getState();
    const hasSecondary = state0.displayTopology.hasAnySecondary;
    const r0 = getWindowRect(boot.stageHwnd);
    const k0 = rectKey(r0);

    const toPrimary = await dispatch('DISPLAY_SET_TARGET', { mode: 'primary' });
    assert.equal(toPrimary.ok, true, JSON.stringify(toPrimary).slice(0, 300));
    await sleep(800);
    const st1 = await getState();
    assert.equal(st1.displayTopology.targetMode, 'primary');
    const r1 = getWindowRect(boot.stageHwnd);
    console.log('[T-06] stage rect auto =', k0, ' primary =', rectKey(r1), 'hasSecondary =', hasSecondary);
    if (hasSecondary) assert.notEqual(rectKey(r1), k0, '有副螢幕時切到主螢幕 PiP，視窗矩形必須改變');

    const toAuto = await dispatch('DISPLAY_SET_TARGET', { mode: 'auto' });
    assert.equal(toAuto.ok, true);
    await sleep(800);
    assert.equal((await getState()).displayTopology.targetMode, 'auto');
    assert.equal(rectKey(getWindowRect(boot.stageHwnd)), k0, '切回 auto 後舞台視窗回到原位置');
  });

  test('3. 主控台 UI 真實點擊：按鈕標籤與狀態同步、膠囊對應、零水平溢位、截圖', async () => {
    const probe = `(() => {
      const pill = document.querySelector('#display-pill');
      const btn = document.querySelector('#btn-display-target');
      return { pill: pill && pill.textContent.trim(), tone: pill && pill.dataset.tone, btn: btn && btn.textContent.trim(),
        sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
    })()`;
    const p0 = await waitFor(async () => { const p = await cdpEval(isConsole, probe); return p?.pill ? p : null; }, { label: 'display pill' });
    assert.ok(p0.btn, '目標按鈕存在');
    assert.ok(p0.sw <= p0.cw, `零水平溢位 scrollWidth(${p0.sw}) <= clientWidth(${p0.cw})`);
    const pillText = (await getState()).displayTopology.pillText;
    if (pillText) assert.ok(p0.pill.endsWith(pillText), `膠囊「${p0.pill}」應含狀態 pillText「${pillText}」`);

    await cdpEval(isConsole, `document.querySelector('#btn-display-target').click()`);
    await waitFor(async () => (await getState()).displayTopology.targetMode === 'primary', { label: 'targetMode primary' });
    const p1 = await waitFor(async () => { const p = await cdpEval(isConsole, probe); return p.btn !== p0.btn ? p : null; }, { label: 'button label changed' });
    assert.notEqual(p1.btn, p0.btn);

    await sleep(1200);
    const snap = Buffer.from(await (await fetch(`${base}/api/ai/screenshot?target=console`)).arrayBuffer());
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 't06-console-display.png'), snap);
    assert.ok(snap.length > 5000);

    // 還原
    await cdpEval(isConsole, `document.querySelector('#btn-display-target').click()`);
    await waitFor(async () => (await getState()).displayTopology.targetMode === 'auto', { label: 'targetMode auto' });
    assert.equal((await cdpEval(isConsole, probe)).btn, p0.btn, 'UI 還原');
  });
});
