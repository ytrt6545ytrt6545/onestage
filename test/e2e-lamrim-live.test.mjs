/**
 * T-03 類別 A 真機閉環驗收：啟動 OneStage Electron，透過 127.0.0.1 AI API 實測
 * 廣論三模式查播（頁行／原文／音檔）、lamrimlink 字級（單例不重綁）、同頁 #hash 換段重載、
 * PVW Warm Guard 防偷播、YouTube 純淨去控制列、CUT 自播開關，並存舞台截圖。
 * 需要網路；離線時自動跳過（不阻塞 npm test）。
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
const DEBUG_PORT = 19332;
const HELPER = 'https://lamrim-study-helper.pages.dev/';
const YT_ID = 'dQw4w9WgXcQ';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, { timeoutMs = 30000, intervalMs = 250, label = 'condition' } = {}) {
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
      if (msg.result?.exceptionDetails) reject(new Error(JSON.stringify(msg.result.exceptionDetails.exception?.description || msg.result.exceptionDetails.text)));
      else resolve(msg.result?.result?.value);
    };
    ws.onerror = (e) => { clearTimeout(timer); reject(e); };
  });
}

let online = true;
try { online = (await fetch(HELPER, { method: 'HEAD', signal: AbortSignal.timeout(8000) })).ok; } catch { online = false; }

describe('T-03 廣論／YouTube 卡匣類別 A 真機閉環', { skip: !online && '無法連線廣論查播站，跳過真機驗收', timeout: 300000 }, () => {
  let proc = null;
  let base = '';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-t03-'));
  const bootFile = path.join(tmp, 'boot.json');
  const api = async (route, body) => {
    const res = await fetch(`${base}${route}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    return res.json();
  };
  const dispatch = (cmd, extra = {}) => api('/api/ai/dispatch', { cmd, ...extra });
  const state = async () => (await api('/api/ai/state')).state || (await api('/api/ai/state'));
  const shot = async (name) => {
    const snap = Buffer.from(await (await fetch(`${base}/api/ai/screenshot?target=stage`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, name), snap);
    assert.ok(snap.length > 5000, `${name} 舞台截圖非空白`);
  };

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

  let pageUrl = '';

  test('1. L-01 三模式查播：頁行／原文／音檔皆回傳可播網址', async () => {
    const page = await api('/api/lamrim/query', { course: 'gl1', tab: 'page', p1: 10, l1: 1, p2: 10, l2: 5 });
    assert.equal(page.ok, true, JSON.stringify(page).slice(0, 300));
    assert.match(page.url, /lamrimlink\.com|lamrim\.xyz|edition-player|bwmonastery|amrtf\.org/);
    pageUrl = page.url;
    const audio = await api('/api/lamrim/query', { course: 'gl1', tab: 'audio', audioFrom: '12A' });
    assert.equal(audio.ok, true, JSON.stringify(audio).slice(0, 300));
    const text = await api('/api/lamrim/query', { course: 'gl1', tab: 'text', startText: '皈依', endText: '' });
    assert.equal(text.ok, true, JSON.stringify(text).slice(0, 300));
    assert.match(text.url, /^https?:\/\//);
    // 不支援課本頁行的課程須擋下
    const bad = await api('/api/lamrim/query', { course: 'ggl', tab: 'page', p1: 10, l1: 1 });
    assert.equal(bad.ok, false);
  });

  test('2. WEB_PARSE_ADD 上 PGM，單例常駐，字級連續切換 10 次不重綁、不重跑初始化', async () => {
    const r = await dispatch('WEB_PARSE_ADD', { rawText: pageUrl, slot: 'pgm' });
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400));
    const host = new URL(pageUrl).hostname;
    const onPage = (expr) => cdpEval((u) => u.includes(host), expr);
    await waitFor(() => onPage('Boolean(window.__OS_LAMRIM__)'), { timeoutMs: 40000, label: 'lamrim singleton' });
    const sizes = ['small', 'medium', 'large'];
    for (let i = 0; i < 10; i += 1) {
      const t = await dispatch('WEB_TEXT_SIZE', { slot: 'pgm', textSize: sizes[i % 3] });
      assert.equal(t.ok, true, JSON.stringify(t).slice(0, 300));
    }
    await dispatch('WEB_TEXT_SIZE', { slot: 'pgm', textSize: 'large', delta: 1 });
    await sleep(1500);
    const st = await onPage('window.__OS_LAMRIM__.state()');
    assert.equal(st.stats.inits, 1);
    assert.ok(st.stats.warmBinds <= 1, `play 護欄監聽不得重複綁定 (binds=${st.stats.warmBinds})`);
    assert.ok(st.stats.textApplies >= 10, `字級已逐次套用 (applies=${st.stats.textApplies})`);
    const ov = await onPage('({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })');
    assert.ok(ov.sw <= ov.cw + 1, `零水平溢位 sw=${ov.sw} cw=${ov.cw}`);
    await shot('e2e-t03-lamrim-text-size.png');
  });

  test('3. L-03 同頁 #hash 換段：強制重載，舊頁面標記消失且 hash 更新', async () => {
    const host = new URL(pageUrl).hostname;
    const onPage = (expr) => cdpEval((u) => u.includes(host), expr);
    const base0 = pageUrl.split('#')[0];
    const hash1 = pageUrl.includes('#') ? pageUrl.split('#')[1] : '';
    const alt = `${base0}#${hash1 && /,\d+$/.test(hash1) ? hash1.replace(/,(\d+)$/, (_m, n) => `,${Math.max(1, Number(n) - 100)}`) : 'gl1/12A,0,60'}`;
    await onPage('(window.__t03Mark = 1, true)');
    const r = await dispatch('WEB_PARSE_ADD', { rawText: alt, slot: 'pgm' });
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    await waitFor(async () => (await onPage('window.__t03Mark === undefined && location.hash.length > 1')), { timeoutMs: 20000, label: '#hash 重載(舊標記消失)' });
    const after = await onPage('location.href');
    assert.notEqual(await onPage('location.hash'), hash1 ? `#${hash1}` : '#', `hash 已換段 alt=${alt} after=${after}`);
  });

  test('4. L-04/YouTube：PVW 預熱靜音防偷播、純淨去控制列、CUT 自播開關解除護欄', async () => {
    const isYt = (u) => /youtube(-nocookie)?\.com\/embed/.test(u);
    const r = await dispatch('WEB_PARSE_ADD', { rawText: `https://www.youtube.com/watch?v=${YT_ID}`, slot: 'pvw' });
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    await waitFor(() => cdpEval(isYt, 'document.readyState === "complete"'), { timeoutMs: 40000, label: 'youtube embed' });
    await sleep(3500);
    // 純淨：控制列／標題／浮水印全隱藏
    const hidden = await waitFor(() => cdpEval(isYt, `(() => {
      const sel = ['.ytp-chrome-bottom', '.ytp-chrome-top', '.ytp-large-play-button', '.ytp-watermark'];
      const out = sel.map((s) => { const el = document.querySelector(s); return el ? getComputedStyle(el).display : 'absent'; });
      return out.every((d) => d === 'none' || d === 'absent') ? out : null;
    })()`), { timeoutMs: 20000, label: 'youtube pure hidden' });
    assert.ok(hidden.length === 4);
    // PVW 預熱防偷播：媒體不得在播放
    const pvwPlaying = await cdpEval(isYt, '(() => { const v = document.querySelector("video"); return v ? !v.paused : false; })()');
    assert.equal(pvwPlaying, false, 'PVW 預熱不得偷播出聲');
    await dispatch('WEB_SET_AUTOPLAY', { enabled: true });
    await dispatch('DECK_CUT', { transitionMs: 0 });
    const ytProbe = '(() => { const v = document.querySelector("video"); const mp = document.getElementById("movie_player"); return v ? { paused: v.paused, t: v.currentTime, rs: v.readyState, mp: Boolean(mp && mp.playVideo), st: mp && mp.getPlayerState ? mp.getPlayerState() : null, lam: window.__OS_LAMRIM__ ? window.__OS_LAMRIM__.state() : null } : null; })()';
    await waitFor(async () => { const p = await cdpEval(isYt, ytProbe); return p && !p.paused && p.t > 0.3; }, { timeoutMs: 25000, label: 'CUT 自播' })
      .catch(async (e) => { throw new Error(`${e.message} probe=${JSON.stringify(await cdpEval(isYt, ytProbe))}`); });
    await shot('e2e-t03-youtube-pure-cut.png');
    // 來回閉環：再 CUT 切走，舊槽須暫停不偷跑
    await dispatch('DECK_CUT', { transitionMs: 0 });
    await waitFor(() => cdpEval(isYt, '(() => { const v = document.querySelector("video"); return v ? v.paused : true; })()'), { timeoutMs: 10000, label: '切離 PGM 後暫停' });
  });
});
