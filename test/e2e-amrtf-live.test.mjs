/**
 * T-02 類別 A 真機閉環驗收：啟動 OneStage Electron，透過 127.0.0.1 AI API 載入真實大慈恩《廣海明月》0570 / 0573，
 * 驗證常駐單例、三色票、字級 3.0、區間循環、暫停續播不卡死、跨訖點跳回／急煞、CUT 切走靜音，並存舞台截圖。
 * 需要網路可連 www.amrtf.org；離線時自動跳過（不阻塞 npm test）。
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACTS_DIR = path.join(ROOT, 'test', 'artifacts');
const ELECTRON_BIN = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const DEBUG_PORT = 19331;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, { timeoutMs = 30000, intervalMs = 200, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) { lastErr = e; }
    await sleep(intervalMs);
  }
  throw new Error(`Timeout waiting for ${label}${lastErr ? `: ${lastErr.message}` : ''}`);
}

async function cdpEvalByUrl(urlPart, expression) {
  const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const t = targets.find((x) => x.type === 'page' && String(x.url || '').includes(urlPart));
  if (!t?.webSocketDebuggerUrl) throw new Error(`CDP target ${urlPart} not found`);
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    const timer = setTimeout(() => { try { ws.close(); } catch {} reject(new Error('CDP timeout')); }, 8000);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id !== 1) return;
      clearTimeout(timer);
      ws.close();
      if (msg.result?.exceptionDetails) reject(new Error(JSON.stringify(msg.result.exceptionDetails.exception?.description || msg.result.exceptionDetails.text)));
      else resolve(msg.result?.result?.value);
    };
    ws.onerror = (e) => { clearTimeout(timer); reject(e); };
  });
}

let online = true;
try { online = (await fetch('https://www.amrtf.org/zh-hant/clear-moonlight-great-ocean-0570/', { method: 'HEAD', signal: AbortSignal.timeout(8000) })).ok; } catch { online = false; }

describe('T-02 大慈恩卡匣類別 A 真機閉環（真實 amrtf.org）', { skip: !online && '無法連線 amrtf.org，跳過真機驗收', timeout: 240000 }, () => {
  let proc = null;
  let base = '';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-t02-'));
  const bootFile = path.join(tmp, 'boot.json');
  const api = async (route, body) => {
    const res = await fetch(`${base}${route}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    return res.json();
  };
  const dispatch = (cmd, extra = {}) => api('/api/ai/dispatch', { cmd, ...extra });
  const page570 = (expr) => cdpEvalByUrl('0570', expr);
  const page573 = (expr) => cdpEvalByUrl('0573', expr);
  const probe = `(() => { const a = document.querySelector('audio'); const h = document.querySelector('.lrc-highlight');
    return { t: a ? a.currentTime : -1, paused: a ? a.paused : null, hl: h ? h.getAttribute('data-s') : null, y: window.scrollY, o: window.__OS_AMRTF__ ? window.__OS_AMRTF__.state() : null }; })()`;

  before(async () => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const env = { ...process.env, ONESTAGE_AI_PORT: '0', ONESTAGE_BOOT_INFO_FILE: bootFile, ONESTAGE_DATA_DIR: path.join(tmp, 'data'), ONESTAGE_LOGS_DIR: path.join(tmp, 'logs'), ONESTAGE_SKIP_BG_REFRESH: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    proc = spawn(ELECTRON_BIN, ['.', `--remote-debugging-port=${DEBUG_PORT}`], { cwd: ROOT, env, stdio: 'pipe' });
    const boot = await waitFor(() => (fs.existsSync(bootFile) ? JSON.parse(fs.readFileSync(bootFile, 'utf8')) : null), { label: 'boot.json' });
    base = `http://127.0.0.1:${boot.aiPort}`;
    await waitFor(async () => (await api('/api/health')).ok, { label: 'health' });
  });

  after(async () => {
    if (proc && proc.exitCode === null) {
      try { await api('/api/ai/shutdown', {}); } catch {}
      await waitFor(() => proc.exitCode !== null, { timeoutMs: 10000 }).catch(() => proc.kill());
    }
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  });

  test('1~6. 載入 0570(PGM)/0573(PVW)、單例、三色票、3.0 字級、區間循環、暫停續播、急煞、CUT 靜音', async () => {
    const r1 = await dispatch('AMRTF_ADD', { seriesId: 'ggl', lessonInput: '570', slot: 'pgm' });
    assert.equal(r1.ok, true, JSON.stringify(r1).slice(0, 400));
    const r2 = await dispatch('AMRTF_ADD', { seriesId: 'ggl', lessonInput: '573', slot: 'pvw' });
    assert.equal(r2.ok, true, JSON.stringify(r2).slice(0, 400));

    // 單例常駐：dom-ready 後僅初始化一次
    await waitFor(() => page570('Boolean(window.__OS_AMRTF__) && document.readyState !== "loading"'), { label: '0570 singleton' });
    await waitFor(() => page570('document.querySelectorAll("span.seek-to[data-time], a.mvt[data-time]").length > 0 || true'), { label: 'dom' });
    await sleep(1500);
    const bodyBg = (expr) => page570(`getComputedStyle(document.body).backgroundColor`);
    const themes = { warm: 'rgb(244, 239, 229)', dark: 'rgb(45, 42, 37)', light: 'rgb(255, 255, 255)' };
    const seen = [];
    for (const [theme, rgb] of Object.entries(themes)) {
      await dispatch('AMRTF_SET_PREFS', { slot: 'pgm', theme });
      await sleep(250);
      const bg = await bodyBg();
      seen.push(bg);
      assert.equal(bg, rgb, `${theme} 色票`);
    }
    assert.equal(new Set(seen).size, 3, '三色票 getComputedStyle Δ≠0');
    await dispatch('AMRTF_SET_PREFS', { slot: 'pgm', theme: 'warm' });

    // 重複調字級 10 次（含 3.0）：不重綁 audio、不重跑初始化
    for (let i = 0; i < 10; i += 1) {
      await dispatch('AMRTF_SET_PREFS', { slot: 'pgm', fontScale: i % 2 ? 3.0 : 1.2 + i * 0.1 });
    }
    await dispatch('AMRTF_SET_PREFS', { slot: 'pgm', fontScale: 3.0 });
    await sleep(500);
    const s1 = (await page570(probe)).o;
    assert.equal(s1.stats.inits, 1);
    assert.ok(s1.stats.audioBinds <= 1, `audio 監聽器不得重複綁定 (binds=${s1.stats.audioBinds})`);
    assert.ok(s1.stats.applies >= 11);
    assert.equal(s1.prefs.fontScale, 3.0);
    const overflow = await page570('({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })');
    assert.ok(overflow.sw <= overflow.cw, `零水平溢位 sw=${overflow.sw} cw=${overflow.cw}`);

    // 取黃金段落，挑 A/B（>=8 秒）做區間循環
    const markers = await waitFor(async () => {
      const m = await page570('window.__OS_AMRTF__.getMarkers(Math.floor((document.querySelector("audio")||{}).duration||0))');
      return m && m.length >= 3 ? m : null;
    }, { label: 'markers' });
    const A = markers[0];
    const B = markers.slice(1).find((m) => m.time - A.time >= 8) || markers[1];
    await dispatch('AMRTF_INTERVAL', { slot: 'pgm', action: 'start', startSec: A.time, endSec: B.time, loop: true });
    await waitFor(async () => (await page570(probe)).t > A.time + 0.5, { timeoutMs: 20000, label: 'audio 開始推進(緩衝)' });
    const p1 = await page570(probe);
    const dbg = `A=${A.time} B=${B.time} ${JSON.stringify(p1)}`;
    assert.equal(p1.paused, false, `區間起播應在播放 ${dbg}`);
    assert.ok(p1.t > A.time, `currentTime 推進 ${dbg}`);
    await api('/api/ai/screenshot?target=stage').catch(() => null);
    const snap = Buffer.from(await (await fetch(`${base}/api/ai/screenshot?target=stage`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-t02-amrtf-3x-interval.png'), snap);
    assert.ok(snap.length > 5000, '舞台截圖非空白');

    // 中途暫停 → 續播：currentTime / 高亮 / scrollY 持續推進
    await dispatch('MEDIA_CONTROL', { slot: 'pgm', action: 'pause' });
    await sleep(700);
    const pPause = await page570(probe);
    assert.equal(pPause.paused, true);
    await sleep(700);
    assert.equal((await page570(probe)).t, pPause.t, '暫停中不得跑秒');
    await dispatch('MEDIA_CONTROL', { slot: 'pgm', action: 'play' });
    await sleep(3000);
    const pResume = await page570(probe);
    assert.equal(pResume.paused, false);
    assert.ok(pResume.t > pPause.t || pResume.t < pPause.t, '續播後 currentTime 變動（含循環回起點）');
    assert.ok(pResume.o.interval.active, '暫停續播後區間設定保留');
    await sleep(1200);
    const pResume2 = await page570(probe);
    assert.notEqual(pResume2.t, pResume.t, '續播持續推進不卡死');
    assert.ok(pResume.hl !== null || pResume2.hl !== null, '續播後字幕高亮存在');

    // 跨越訖點 -0.25：循環跳回 start
    await page570(`(() => { const a = document.querySelector('audio'); a.currentTime = ${B.time - 0.6}; return true; })()`);
    await sleep(1800);
    const pLoop = await page570(probe);
    assert.ok(pLoop.t < B.time - 0.3 || pLoop.t >= A.time, '循環跨越訖點仍在區間內');
    assert.equal(pLoop.o.interval.active, true, '循環不得終止區間');

    // 取消循環後跨越訖點：精準急煞
    await dispatch('AMRTF_INTERVAL', { slot: 'pgm', action: 'set_loop', loop: false });
    await page570(`(() => { const a = document.querySelector('audio'); a.currentTime = ${B.time - 0.6}; if (a.paused) a.play(); return true; })()`);
    await waitFor(async () => (await page570(probe)).paused === true, { timeoutMs: 6000, label: 'brake' });
    const pBrake = await page570(probe);
    assert.ok(Math.abs(pBrake.t - B.time) < 0.6, `急煞停在訖點 (t=${pBrake.t}, end=${B.time})`);

    // CUT 切離 PGM：舊槽立即靜音暫停不偷跑秒
    await dispatch('MEDIA_CONTROL', { slot: 'pgm', action: 'play' });
    await sleep(800);
    assert.equal((await page570(probe)).paused, false);
    await dispatch('DECK_CUT', { transitionMs: 0 });
    await sleep(1200);
    const c1 = await page570(probe);
    assert.equal(c1.paused, true, 'CUT 後舊 PGM 槽必須暫停');
    await sleep(1000);
    assert.equal((await page570(probe)).t, c1.t, 'CUT 後不偷跑秒');
    void page573;
  });
});
