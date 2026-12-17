/**
 * T-04 類別 B 真機閉環驗收：啟動 OneStage Electron，載入多頁長文字卡 → CUT 上舞台 → 翻頁 → 換主題，
 * 以 CDP 實量舞台與主控台監看的幾何（零溢位、同源等比）與 getComputedStyle 色彩差分，並存舞台截圖；
 * 另驗證預設樣式隔離持久化（重啟 Electron 後仍保留）。
 */
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACTS_DIR = path.join(ROOT, 'test', 'artifacts');
const ELECTRON_BIN = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const DEBUG_PORT = 19334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LONG = Array.from({ length: 70 }, (_, i) => `第${i + 1}句：菩提心是成佛的根本，請於每日清晨憶念四無量心並發願利益一切眾生。`).join('');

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

const isStage = (u) => /stage\.html/.test(u);
const isConsole = (u) => /console\.html/.test(u);
const STAGE_PROBE = `(() => {
  const host = document.getElementById('layer-text');
  const canvas = host.querySelector('.td-canvas');
  const card = host.querySelector('.td-card');
  if (!canvas || !card) return null;
  const r = canvas.getBoundingClientRect();
  return {
    bg: getComputedStyle(canvas).backgroundColor, color: getComputedStyle(card).color, fontSize: getComputedStyle(card).fontSize,
    cardOverflowY: card.scrollHeight > card.clientHeight + 1, canvasOverflowX: canvas.scrollWidth > canvas.clientWidth + 1,
    canvasOverflowY: canvas.scrollHeight > canvas.clientHeight + 1, scale: r.width / 1920, rectW: r.width, hostW: host.clientWidth,
    badge: host.querySelector('.td-page-badge').textContent, first: card.firstElementChild.textContent, count: card.children.length,
    active: host.classList.contains('active') || getComputedStyle(host).opacity !== '0'
  };
})()`;

describe('T-04 字卡進階排版類別 B 真機閉環', { timeout: 240000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-t04-'));
  let proc = null;
  let base = '';
  const api = async (route, body) => {
    const res = await fetch(`${base}${route}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    return res.json();
  };
  const dispatch = (cmd, extra = {}) => api('/api/ai/dispatch', { cmd, ...extra });
  const getState = async () => { const s = await api('/api/ai/state'); return s.state || s; };
  const shot = async (name) => {
    await sleep(1200);
    const snap = Buffer.from(await (await fetch(`${base}/api/ai/screenshot?target=stage`)).arrayBuffer());
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, name), snap);
    assert.ok(snap.length > 5000, `${name} 舞台截圖非空白`);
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

  test('1. 載入多頁長文 → CUT 上舞台：舞台與 PVW/PGM 同源、零溢位、等比縮放', async () => {
    await launch();
    const load = await dispatch('TEXT_LOAD', { slot: 'pvw', text: LONG, title: '菩提心長文', theme: 'dark', fontSize: 56, align: 'center' });
    assert.equal(load.ok, true, JSON.stringify(load).slice(0, 300));
    assert.ok(load.result.totalPages >= 4, `長文應多頁，實得 ${load.result.totalPages}`);

    // PVW 主控台監看已同源渲染
    const pvwProbe = await waitFor(() => cdpEval(isConsole, `(() => { const h = document.getElementById('pvw-text'); const c = h.querySelector('.td-card'); return c ? { count: c.children.length, hidden: h.hidden, scale: h.querySelector('.td-canvas').getBoundingClientRect().width / h.getBoundingClientRect().width } : null; })()`), { label: 'PVW 字卡渲染' }).then(() => waitFor(async () => { const p = await cdpEval(isConsole, `(() => { const h = document.getElementById('pvw-text'); const c = h.querySelector('.td-card'); return { count: c.children.length, hidden: h.hidden, scale: h.querySelector('.td-canvas').getBoundingClientRect().width / h.getBoundingClientRect().width }; })()`); return Math.abs(p.scale - 1) < 0.02 ? p : null; }, { label: 'PVW 等比貼滿' }));
    assert.equal(pvwProbe.hidden, false);
    assert.ok(pvwProbe.count > 0);
    assert.ok(Math.abs(pvwProbe.scale - 1) < 0.02, `PVW 畫布應等比貼滿監看窗，scale 比 ${pvwProbe.scale}`);

    assert.equal((await dispatch('DECK_CUT', { transitionMs: 0 })).ok, true);
    const stage = await waitFor(async () => { const p = await cdpEval(isStage, STAGE_PROBE); return p?.active ? p : null; }, { label: '舞台字卡渲染' });
    assert.ok(stage.bg && stage.bg !== 'rgba(0, 0, 0, 0)', '舞台字卡背景色已套用');
    assert.equal(stage.cardOverflowY, false, '字卡內容不得垂直溢位 1080 畫布');
    assert.equal(stage.canvasOverflowX, false, '畫布不得水平溢位');
    assert.equal(stage.canvasOverflowY, false, '畫布不得垂直溢位');
    assert.ok(Math.abs(stage.rectW - stage.hostW) < 2, `舞台畫布等比貼滿舞台寬 (${stage.rectW} vs ${stage.hostW})`);
    assert.match(stage.badge, /^1 \/ \d+$/);
    await shot('e2e-t04-text-deck-page1.png');
  });

  test('2. 翻頁／邊界／主題切換：getComputedStyle 色彩差分 Δ≠0，各頁皆零溢位', async () => {
    const before = await cdpEval(isStage, STAGE_PROBE);
    const total = (await getState()).pgm.textDeck.totalPages;

    const prev = await dispatch('TEXT_PAGE', { slot: 'pgm', dir: 'prev' });
    assert.equal(prev.result.currentPage, 0, '首頁上一頁夾限');
    const seen = new Set();
    for (let p = 1; p <= total; p++) {
      await dispatch('TEXT_PAGE', { slot: 'pgm', page: p });
      const probe = await waitFor(async () => { const r = await cdpEval(isStage, STAGE_PROBE); return r?.badge === `${p} / ${total}` ? r : null; }, { label: `第 ${p} 頁` });
      assert.equal(probe.cardOverflowY, false, `第 ${p} 頁垂直溢位`);
      assert.equal(probe.canvasOverflowX, false, `第 ${p} 頁水平溢位`);
      seen.add(probe.first);
    }
    assert.ok(seen.size > 1, '各頁內容不同');
    const last = await dispatch('TEXT_PAGE', { slot: 'pgm', dir: 'next' });
    assert.equal(last.result.currentPage, total - 1, '末頁下一頁夾限');

    await dispatch('TEXT_PAGE', { slot: 'pgm', page: 2 });
    const themed = await dispatch('TEXT_STYLE', { slot: 'pgm', theme: 'paper', fontSize: 72, align: 'left' });
    assert.equal(themed.ok, true);
    const after = await waitFor(async () => { const r = await cdpEval(isStage, STAGE_PROBE); return r && r.bg !== before.bg ? r : null; }, { label: '主題色彩變化' });
    assert.notEqual(after.bg, before.bg, '背景色 Δ≠0');
    assert.notEqual(after.color, before.color, '文字色 Δ≠0');
    assert.equal(after.fontSize, '72px');
    assert.equal(after.cardOverflowY, false);
    await shot('e2e-t04-text-deck-paper.png');
  });

  test('3. 主控台 UI 同源：字卡頁籤可見、上下頁按鈕送 TEXT_PAGE', async () => {
    const ui = await cdpEval(isConsole, `(() => { const b = document.querySelector('.dock-tab-btn[data-tab="text"]'); b.click(); return { pane: !document.getElementById('tab-text').hidden, label: document.getElementById('lbl-tx-page').textContent, hasLoad: Boolean(document.getElementById('btn-tx-load')) }; })()`);
    assert.equal(ui.pane, true);
    assert.equal(ui.hasLoad, true);
    const beforePage = (await getState()).pgm.textDeck.currentPage;
    await cdpEval(isConsole, `document.getElementById('btn-pgm-next').click()`);
    const moved = await waitFor(async () => ((await getState()).pgm.textDeck.currentPage === beforePage + 1), { label: '主控台下一頁按鈕' });
    assert.ok(moved);
  });

  test('4. SRT 匯入與預設樣式隔離持久化：重啟後新字卡仍套用', async () => {
    const imp = await dispatch('TEXT_IMPORT', { slot: 'pvw', content: '1\n00:00:01,000 --> 00:00:03,000\n第一句字幕\n\n2\n00:00:04,000 --> 00:00:06,000\n第二句字幕' });
    assert.equal(imp.ok, true, JSON.stringify(imp).slice(0, 200));
    assert.equal(imp.result.sentences, 2);

    assert.equal((await dispatch('TEXT_SAVE_DEFAULT', { slot: 'pgm' })).ok, true);
    await shutdown();
    await launch();
    const fresh = await dispatch('TEXT_LOAD', { slot: 'pvw', text: '重啟後的新字卡' });
    assert.equal(fresh.ok, true);
    const deck = (await getState()).pvw.textDeck;
    assert.equal(deck.theme, 'paper', '預設主題跨重啟保留');
    assert.equal(deck.fontSize, 72, '預設字級跨重啟保留');
  });
});
