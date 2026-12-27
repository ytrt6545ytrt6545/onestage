/**
 * DSK 2.0 真機 E2E 閉環驗收：
 * 1. 載入測試圖卡到 PGM → 切到 DSK 頁 → 驗證主軌「倒數/時間」、16:9 預覽框幾何與分隔線可拖曳。
 * 2. 未上屏改標題與位置 → 確認預覽更新且大螢幕舞台未上屏。
 * 3. 點「顯示到大螢幕」→ 確認舞台真實上屏。
 * 4. 播出中再改標題／貼角 → 確認出現未上屏警告、舞台仍為舊標題且倒數秒數持續走動；
 *    點「更新上屏」→ 確認舞台標題／位置更新且倒數未重置回滿格。
 * 5. 擷取 DSK 2.0 主畫面與「自訂外觀」彈窗截圖存證。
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
const DEBUG_PORT = 19345;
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
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function makeSlidePng(w = 640, h = 360) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (w * 3 + 1);
    raw[o] = 0;
    for (let x = 0; x < w; x++) {
      raw[o + 1 + x * 3] = Math.round(24 + (x / w) * 70);
      raw[o + 2 + x * 3] = Math.round(38 + (y / h) * 85);
      raw[o + 3 + x * 3] = Math.round(68 + (x / w) * 90);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

async function waitFor(fn, { timeoutMs = 30000, intervalMs = 200, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try { const v = await fn(); if (v) return v; } catch (e) { lastErr = e; }
    await sleep(intervalMs);
  }
  throw new Error(`Timeout waiting for ${label}${lastErr ? `: ${lastErr.message}` : ''}`);
}

async function cdpSend(match, method, params) {
  const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const t = targets.find((x) => x.type === 'page' && match(String(x.url || '')));
  if (!t?.webSocketDebuggerUrl) throw new Error('CDP target not found');
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    const timer = setTimeout(() => { try { ws.close(); } catch {} reject(new Error('CDP timeout')); }, 8000);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params }));
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id !== 1) return;
      clearTimeout(timer); ws.close();
      if (msg.result?.exceptionDetails) reject(new Error(JSON.stringify(msg.result.exceptionDetails.exception?.description || msg.result.exceptionDetails.text)));
      else resolve(msg.result);
    };
    ws.onerror = (e) => { clearTimeout(timer); reject(e); };
  });
}
const cdpEval = async (match, expression) => (await cdpSend(match, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))?.result?.value;
const isStage = (u) => /stage\.html/.test(u);
const isConsole = (u) => /console\.html/.test(u);

describe('DSK 2.0 真機 E2E 閉環驗收', { timeout: 180000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-dsk-v2-'));
  const slidePng = path.join(tmp, 'pgm-slide.png');
  fs.writeFileSync(slidePng, makeSlidePng());
  let proc = null;
  let base = '';

  const api = async (route, body) => {
    const res = await fetch(`${base}${route}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    return res.json();
  };
  const getState = async () => (await api('/api/ai/state')).state;
  const shot = async (name, target = 'console') => {
    await sleep(600);
    const snap = Buffer.from(await (await fetch(`${base}/api/ai/screenshot?target=${target}`)).arrayBuffer());
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, name), snap);
    assert.ok(snap.length > 5000, `${name} 截圖非空白`);
  };

  after(async () => {
    if (proc && proc.exitCode === null) {
      try { await api('/api/ai/shutdown', {}); } catch {}
      await waitFor(() => proc.exitCode !== null, { timeoutMs: 10000 }).catch(() => proc.kill());
    }
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  });

  test('啟動 Electron → 草稿隔離、分隔線可調、上屏與更新不重置倒數、外觀彈窗與截圖', async () => {
    const bootFile = path.join(tmp, 'boot.json');
    const env = { ...process.env, ONESTAGE_AI_PORT: '0', ONESTAGE_BOOT_INFO_FILE: bootFile, ONESTAGE_DATA_DIR: path.join(tmp, 'data'), ONESTAGE_LOGS_DIR: path.join(tmp, 'logs'), ONESTAGE_SKIP_BG_REFRESH: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    proc = spawn(ELECTRON_BIN, ['.', `--remote-debugging-port=${DEBUG_PORT}`], { cwd: ROOT, env, stdio: 'pipe' });
    const boot = await waitFor(() => (fs.existsSync(bootFile) ? JSON.parse(fs.readFileSync(bootFile, 'utf8')) : null), { label: 'boot.json' });
    base = `http://127.0.0.1:${boot.aiPort}`;
    await waitFor(async () => (await api('/api/health')).ok, { label: 'health' });
    await waitFor(() => cdpEval(isStage, 'document.readyState === "complete"'), { label: 'stage' });
    await waitFor(() => cdpEval(isConsole, 'document.readyState === "complete"'), { label: 'console' });

    // 切到視聽導播（深色暗房）並載入一張測試投影片到 PGM 當作實景墊底
    await api('/api/ai/dispatch', { cmd: 'UI_PROFILE_SELECT', profileId: 'broadcast', remember: true });
    await api('/api/ai/dispatch', { cmd: 'RUNDOWN_ADD', id: 'cue-bg', type: 'image', title: '法會背景投影片', source: slidePng });
    await api('/api/ai/dispatch', { cmd: 'DECK_LOAD_SLOT', cueId: 'cue-bg', slot: 'pgm' });

    await cdpEval(isConsole, `document.querySelector('.dock-tab-btn[data-tab="dsk"]').click()`);
    const initGeo = await waitFor(() => cdpEval(isConsole, `(() => {
      const stage = document.getElementById('dsk-preview-stage')?.getBoundingClientRect();
      const split = document.getElementById('dsk-studio-splitter')?.getBoundingClientRect();
      const bgImg = document.getElementById('dsk-pgm-bg-img');
      if (!stage || stage.width < 100 || !split || split.width < 4) return null;
      return {
        stageW: stage.width, stageH: stage.height, splitX: split.left + split.width / 2, splitY: split.top + split.height / 2,
        bgVisible: !bgImg.hidden, badge: document.getElementById('dsk-draft-badge')?.textContent || '',
        commitText: document.getElementById('btn-dsk-commit')?.textContent || '',
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
      };
    })()`), { label: 'DSK 2.0 初始幾何' });
    assert.equal(initGeo.bgVisible, true, 'PGM 實景底圖應同步顯示');
    assert.equal(initGeo.overflow, false, '主控台零水平溢位');
    assert.ok(initGeo.commitText.includes('顯示到大螢幕'));
    // 驗證出廠預設第 1 格套裝：倒數為「清新無框」，時間為「簡約無框」
    assert.equal(await cdpEval(isConsole, `document.querySelector('#dsk-template-row .dsk-visual-card .dsk-card-name')?.textContent`), '清新無框');
    await cdpEval(isConsole, `document.getElementById('btn-dsk-ch-clk').click()`);
    assert.equal(await cdpEval(isConsole, `document.querySelector('#dsk-template-row .dsk-visual-card .dsk-card-name')?.textContent`), '簡約無框');
    await cdpEval(isConsole, `document.getElementById('btn-dsk-ch-tmr').click()`);
    const visOk = await cdpEval(isConsole, `(() => {
      const pane = document.querySelector('.dsk-preview-pane').getBoundingClientRect();
      const btn = document.getElementById('btn-dsk-commit').getBoundingClientRect();
      return { paneBottom: pane.bottom, btnBottom: btn.bottom, ok: btn.height > 0 && btn.bottom <= pane.bottom + 2 };
    })()`);
    assert.equal(visOk.ok, true, `「顯示到大螢幕」按鈕必須完整露在預覽欄內無裁切: ${JSON.stringify(visOk)}`);

    // 測試拖曳分隔線調整預覽欄大小（Δ ≠ 0）
    const beforePaneW = await cdpEval(isConsole, `document.querySelector('.dsk-preview-pane').getBoundingClientRect().width`);
    await cdpEval(isConsole, `(() => {
      const s = document.getElementById('dsk-studio-splitter');
      const r = s.getBoundingClientRect();
      const x0 = r.left + r.width / 2, y0 = r.top + r.height / 2;
      s.dispatchEvent(new PointerEvent('pointerdown', { clientX: x0, clientY: y0, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: x0 - 90, clientY: y0, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: x0 - 90, clientY: y0, bubbles: true }));
    })()`);
    const afterPaneW = await waitFor(() => cdpEval(isConsole, `document.querySelector('.dsk-preview-pane').getBoundingClientRect().width`), { label: 'after split drag' });
    assert.ok(afterPaneW > beforePaneW + 20, `左拉分隔線後預覽欄應變寬 (${beforePaneW} -> ${afterPaneW})`);

    // 未上屏前改草稿標題與位置 → 大螢幕舞台必須維持隱藏！
    await cdpEval(isConsole, `(() => {
      const inp = document.getElementById('inp-cd-label');
      inp.value = '草稿測試標題';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-dsk-anchor="top-right"]').click();
    })()`);
    await sleep(300);
    assert.equal((await getState()).dsk.countdown.visible, false, '未按顯示到大螢幕前不得上屏');
    const draftLabel = await cdpEval(isConsole, `document.querySelector('#dsk-draft-layer .dsk-cd-label')?.textContent || ''`);
    assert.equal(draftLabel, '草稿測試標題', '草稿預覽應立即反映新標題');
    await shot('e2e-dsk-v2-draft.png', 'console');

    // 點「顯示到大螢幕」→ 舞台真實上屏
    await cdpEval(isConsole, `document.getElementById('btn-dsk-commit').click()`);
    await waitFor(async () => (await getState()).dsk.countdown.visible === true, { label: '舞台倒數上屏' });
    const endAt1 = (await getState()).dsk.countdown.endAtMs;
    await waitFor(() => cdpEval(isStage, `!document.querySelector('.dsk-countdown').hidden && document.querySelector('.dsk-cd-label').textContent === '草稿測試標題'`), { label: 'stage 顯示倒數' });

    // 等 2.2 秒後在播出中修改標題與貼角 → 舞台仍保留舊標題且倒數繼續走動
    await sleep(2200);
    await cdpEval(isConsole, `(() => {
      const inp = document.getElementById('inp-cd-label');
      inp.value = '更新後標題';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-dsk-anchor="bottom-right"]').click();
    })()`);
    const dirtyUi = await waitFor(() => cdpEval(isConsole, `(() => {
      const badge = document.getElementById('dsk-draft-badge')?.textContent || '';
      const commit = document.getElementById('btn-dsk-commit');
      return badge.includes('尚未更新') && !commit.hidden && commit.textContent.includes('更新上屏') ? { badge, commitText: commit.textContent } : null;
    })()`), { label: '播出中修改亮起未上屏提示' });
    assert.ok(dirtyUi.commitText.includes('更新上屏'));
    assert.equal(await cdpEval(isStage, `document.querySelector('.dsk-cd-label').textContent`), '草稿測試標題', '未按更新上屏前舞台不得跳變');
    await shot('e2e-dsk-v2-dirty.png', 'console');

    // 點「更新上屏」→ 舞台更新標題但 endAtMs 不重置
    await cdpEval(isConsole, `document.getElementById('btn-dsk-commit').click()`);
    await waitFor(async () => (await getState()).dsk.countdown.label === '更新後標題', { label: '更新上屏生效' });
    const endAt2 = (await getState()).dsk.countdown.endAtMs;
    assert.equal(endAt2, endAt1, '播出中更新標題／位置不得重置倒數 endAtMs');

    // 開啟「自訂外觀」彈窗，依序拍攝 樣式／字型／背景 3 個分頁截圖並驗證零水平溢位
    await cdpEval(isConsole, `document.getElementById('btn-dsk-customize').click()`);
    for (const tab of ['style', 'font', 'backdrop']) {
      await cdpEval(isConsole, `document.querySelector('#dsk-customize-dialog [data-dlg-tab="${tab}"]').click()`);
      if (tab === 'style') {
        // 驗證「小膠囊 + 純字」邊框必須透明（修復黃框 Bug）
        await cdpEval(isConsole, `(() => {
          [...document.querySelectorAll('#dsk-layout-pills button')].find((b) => b.textContent.includes('小膠囊'))?.click();
          [...document.querySelectorAll('#dsk-theme-pills button')].find((b) => b.textContent.includes('純字'))?.click();
        })()`);
        const boxShadowBorder = await cdpEval(isConsole, `getComputedStyle(document.querySelector('#dsk-dlg-preview-layer .dsk-countdown')).borderTopColor`);
        assert.equal(boxShadowBorder, 'rgba(0, 0, 0, 0)', `小膠囊+純字邊框應為透明，實得 ${boxShadowBorder}`);
        // 點擊「無 (bare)」形狀 → 驗證無框無底色
        await cdpEval(isConsole, `(() => {
          [...document.querySelectorAll('#dsk-layout-pills button')].find((b) => b.textContent.includes('無'))?.click();
        })()`);
        const bareCheck = await cdpEval(isConsole, `(() => {
          const el = document.querySelector('#dsk-dlg-preview-layer .dsk-countdown');
          const cs = getComputedStyle(el);
          return { layout: el.dataset.layout, bw: cs.borderTopWidth, bg: cs.backgroundColor };
        })()`);
        assert.equal(bareCheck.layout, 'bare');
        assert.equal(bareCheck.bw, '0px');
        assert.equal(bareCheck.bg, 'rgba(0, 0, 0, 0)');
        // 硬斷言 5 檔陰影（無／柔和／清晰／描邊／手動）實算值彼此全部不同，且前 4 檔隱藏手動條
        const shadowVals = [];
        for (const label of ['無', '柔和', '清晰', '描邊', '手動']) {
          await cdpEval(isConsole, `[...document.querySelectorAll('#dsk-shadow-pills button')].find((b) => b.textContent.includes('${label}'))?.click()`);
          const v = await cdpEval(isConsole, `(() => {
            const cs = getComputedStyle(document.querySelector('#dsk-dlg-preview-layer .dsk-countdown'));
            return { ts: cs.textShadow, stroke: cs.webkitTextStrokeWidth, bs: cs.boxShadow, barHidden: document.getElementById('dsk-shadow-custom-bar').hidden };
          })()`);
          if (label === '無') { assert.equal(v.ts, 'none'); assert.equal(v.bs, 'none'); }
          if (label !== '手動') assert.equal(v.barHidden, true, `${label} 狀態應隱藏手動條`);
          else assert.equal(v.barHidden, false, '點選「手動」應展開手動控制條');
          shadowVals.push(`${v.ts}|${v.stroke}`);
        }
        assert.equal(new Set(shadowVals).size, 5, `5 檔陰影應彼此不同，實得: ${JSON.stringify(shadowVals)}`);
        // 測試手動條：顏色 #f59e0b、擴散 75%、距離 0%（金光暈）
        await cdpEval(isConsole, `(() => {
          const c = document.getElementById('inp-dsk-shadow-color'); c.value = '#f59e0b'; c.dispatchEvent(new Event('input', { bubbles: true }));
          const b = document.getElementById('rng-dsk-shadow-blur'); b.value = '75'; b.dispatchEvent(new Event('input', { bubbles: true }));
          const o = document.getElementById('rng-dsk-shadow-offset'); o.value = '0'; o.dispatchEvent(new Event('input', { bubbles: true }));
        })()`);
        const customTs = await cdpEval(isConsole, `getComputedStyle(document.querySelector('#dsk-dlg-preview-layer .dsk-countdown')).textShadow`);
        assert.ok(customTs.includes('rgb(245, 158, 11)'), `手動金光陰影未生效: ${customTs}`);
      }
      if (tab === 'font') {
        await cdpEval(isConsole, `(() => {
          const inp = document.getElementById('inp-dsk-text-color');
          inp.value = '#38bdf8';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        })()`);
        const colorCheck = await waitFor(() => cdpEval(isConsole, `(() => {
          const el = document.querySelector('#dsk-dlg-preview-layer .dsk-countdown');
          const c = el ? getComputedStyle(el).color : '';
          return c === 'rgb(56, 189, 248)' ? c : null;
        })()`), { label: '色盤改色即時更新彈窗預覽' });
        assert.equal(colorCheck, 'rgb(56, 189, 248)');
      }
      const dlgOk = await cdpEval(isConsole, `(() => {
        const d = document.getElementById('dsk-customize-dialog');
        const pv = document.getElementById('dsk-dlg-preview-stage').getBoundingClientRect();
        return {
          open: Boolean(d?.open),
          noX: d.scrollWidth <= d.clientWidth + 1,
          noY: d.scrollHeight <= d.clientHeight + 2,
          sw: d.scrollWidth, cw: d.clientWidth, sh: d.scrollHeight, ch: d.clientHeight,
          pvOk: pv.width > 120 && pv.height > 60
        };
      })()`);
      assert.equal(dlgOk.open && dlgOk.noX && dlgOk.noY && dlgOk.pvOk, true, `自訂外觀彈窗 ${tab} 分頁應開啟、預覽正常且零溢位: ${JSON.stringify(dlgOk)}`);
      await shot(`e2e-dsk-v2-customize-${tab}.png`, 'console');
      if (tab === 'style') {
        // 驗證存入套裝時直接自訂名稱
        await cdpEval(isConsole, `(() => {
          document.getElementById('sel-dsk-save-slot').value = '0';
          document.getElementById('inp-dsk-save-name').value = '八戒倒數';
          document.getElementById('btn-dsk-save-fav').click();
        })()`);
        await waitFor(() => cdpEval(isConsole, `document.querySelector('#dsk-template-row .dsk-visual-card .dsk-card-name')?.textContent === '八戒倒數'`), { label: '存入自訂名稱套裝' });
      }
      if (tab === 'font') {
        await cdpEval(isConsole, `document.getElementById('btn-dsk-text-color-auto').click()`);
      }
    }
    await cdpEval(isConsole, `document.getElementById('btn-dsk-customize-close').click()`);

    // 驗證主面板套裝卡右上角 ✎ 隨時改名
    await cdpEval(isConsole, `document.querySelector('#dsk-template-row .dsk-tpl-rename-btn')?.click()`);
    await waitFor(() => cdpEval(isConsole, `Boolean(document.getElementById('rename-modal')?.open)`), { label: 'rename modal open' });
    await cdpEval(isConsole, `(() => {
      document.getElementById('rename-input').value = '早課倒數';
      document.getElementById('rename-form').requestSubmit();
    })()`);
    await waitFor(() => cdpEval(isConsole, `document.querySelector('#dsk-template-row .dsk-visual-card .dsk-card-name')?.textContent === '早課倒數'`), { label: '卡片改名同步' });
    const savedId = (await getState()).dskFavorites.channels.tmr.template[0];
    assert.equal((await getState()).dskFavorites.templates.find((t) => t.id === savedId)?.label, '早課倒數');

    // 驗證從貼角 box 切到「全螢幕 (hero)」時，預覽框必須 100% 滿版（不得殘留 inline left/top/transform）
    await cdpEval(isConsole, `document.querySelector('[data-dsk-anchor="hero"]').click()`);
    await sleep(400);
    const heroDiag = await cdpEval(isConsole, `(() => {
      const stage = document.getElementById('dsk-preview-stage').getBoundingClientRect();
      const layer = document.getElementById('dsk-draft-layer').getBoundingClientRect();
      const cdEl = document.querySelector('#dsk-draft-layer .dsk-countdown');
      const cd = cdEl.getBoundingClientRect();
      const cs = getComputedStyle(cdEl);
      return {
        stage: { w: stage.width, h: stage.height },
        layer: { w: layer.width, h: layer.height },
        cd: { w: cd.width, h: cd.height, left: cd.left, top: cd.top },
        dataset: { ...cdEl.dataset },
        inlineStyle: cdEl.getAttribute('style'),
        cs: { position: cs.position, inset: cs.inset, width: cs.width, height: cs.height, transform: cs.transform, display: cs.display, padding: cs.padding, boxSizing: cs.boxSizing }
      };
    })()`);
    console.log('HERO_DIAG:', JSON.stringify(heroDiag));
    await shot('e2e-dsk-v2-hero.png', 'console');
    assert.ok(heroDiag.cd.w >= heroDiag.layer.w * 0.99 && heroDiag.cd.h >= heroDiag.layer.h * 0.99, `全螢幕未滿版: ${JSON.stringify(heroDiag)}`);

    // AI 副駕安全閥真機閉環：先還原前面 hero 測試的髒草稿，並以 240s 重新上屏作為基準
    await api('/api/ai/dispatch', { cmd: 'DSK_SET_COUNTDOWN', visible: true, layout: 'bare', label: '更新後標題', textColor: '', seconds: 240 });
    await api('/api/ai/dispatch', { cmd: 'DSK_DRAFT_REVERT', channel: 'tmr' });
    await sleep(300);
    const aiEndBefore = (await getState()).dsk.countdown.endAtMs;

    const aiDraftRes = await api('/api/ai/dispatch', {
      cmd: 'DSK_DRAFT_SET',
      channel: 'tmr',
      label: 'AI 副駕建議標題',
      textColor: '#38bdf8',
      anchor: 'top-left'
    });
    assert.equal(aiDraftRes.ok, true);
    assert.equal((await getState()).dsk.countdown.label, '更新後標題', 'AI 改草稿絕不得更動大螢幕');
    assert.equal(await cdpEval(isStage, `document.querySelector('.dsk-cd-label').textContent`), '更新後標題');

    const aiPreviewOk = await waitFor(() => cdpEval(isConsole, `(() => {
      const lbl = document.querySelector('#dsk-draft-layer .dsk-cd-label')?.textContent || '';
      const el = document.querySelector('#dsk-draft-layer .dsk-countdown');
      const color = el ? getComputedStyle(el).color : '';
      const badge = document.getElementById('dsk-draft-badge')?.textContent || '';
      const btn = document.getElementById('btn-dsk-commit')?.textContent || '';
      return lbl === 'AI 副駕建議標題' && color === 'rgb(56, 189, 248)' && badge.includes('尚未更新') && btn.includes('更新上屏')
        ? { lbl, color, badge, btn }
        : null;
    })()`), { label: '控台預覽即時呈現 AI 副駕提案' });
    assert.equal(aiPreviewOk.lbl, 'AI 副駕建議標題');
    await shot('e2e-dsk-v2-ai-draft.png', 'console');

    // 人類按「更新上屏」→ 大螢幕更新且倒數不重置
    await cdpEval(isConsole, `document.getElementById('btn-dsk-commit').click()`);
    await waitFor(async () => (await getState()).dsk.countdown.label === 'AI 副駕建議標題', { label: '核准 AI 草稿上屏' });
    await waitFor(() => cdpEval(isStage, `document.querySelector('.dsk-cd-label').textContent === 'AI 副駕建議標題'`), { label: '舞台反映 AI 核准內容' });
    assert.equal((await getState()).dskDraft.dirty.tmr, false);
    assert.equal((await getState()).dsk.countdown.endAtMs, aiEndBefore, '核准 AI 草稿上屏不得重置倒數');

    // AI 對另一個通道 clk 下草稿 → 控台自動切至時間頁籤預覽，線上時鐘仍隱藏；REVERT 後歸乾淨
    const clkDraft = await api('/api/ai/dispatch', {
      cmd: 'DSK_DRAFT_SET',
      channel: 'clk',
      templateId: 'minimal-bare',
      heading: 'AI 排練時間'
    });
    assert.equal(clkDraft.ok, true);
    assert.equal((await getState()).dsk.clock.visible, false, 'AI 排練時間草稿不得讓時鐘上屏');
    await waitFor(() => cdpEval(isConsole, `(() => {
      const clkActive = document.getElementById('btn-dsk-ch-clk')?.classList.contains('is-active');
      const heading = document.getElementById('inp-clk-heading')?.value || '';
      return clkActive && heading === 'AI 排練時間';
    })()`), { label: '控台自動切至 AI 提案之時間通道' });
    const revClk = await api('/api/ai/dispatch', { cmd: 'DSK_DRAFT_REVERT', channel: 'clk' });
    assert.equal(revClk.ok, true);
    assert.equal((await getState()).dskDraft.dirty.clk, false);
  });
});
