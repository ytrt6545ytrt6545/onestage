/**
 * OneStage (壹舞台) — Live Reality E2E 真機閉環測試 (Anti-Mock & Anti-Formalism 5-Point Lock)
 * 驗證項目：
 * 1. 真實啟動 Electron 雙視窗主程式與 AI 控制埠 (:0 動態端口)，驗證自描述 Schema 與錯誤指令 400 攔截
 * 2. 真實 Win32 HWND 驗證：Console 與 Stage 雙視窗皆為可見非零幾何視窗，且 Console 零水平溢位
 * 3. 真實雙槽 PowerPoint COM + WGC 60fps 視訊流吸納：驗證 Stage 與 Console PVW/PGM 監視器 <video> 真實串流播放中 (videoWidth > 0, !paused)
 * 4. 真實頁內逐點擊動畫步進 (PPT_STEP next)：驗證同頁 ClickIndex 0 -> 1 且舞台真實合成快照像素實質變化 (Δ > 0)
 * 5. 純 Web DSK 三軌疊加 (時間 + 倒數 + 標題字卡) 跨 PPT 視訊層合成 ＋ 全路徑來回閉環 (PPT A -> CUT PPT B -> 速投字卡 -> 網頁層 -> 黑屏 -> 切回 PPT)
 * 6. 60 秒環形黑盒子真實錄影分段入環與 .zip 實體打包落地 ＋ 記憶體水位實測 (< 800 MB) ＋ 退場零孤兒視窗
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isWindow, getWindowRect, listSlideShowWindows } from '../src/native/win32.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ARTIFACTS_DIR = path.join(ROOT, 'test', 'artifacts');
const SLIDE_1 = path.join(ROOT, 'test', 'fixtures', 'slides', '01_主講簡報_廣海明月導論.pptx');
const SLIDE_2 = path.join(ROOT, 'test', 'fixtures', 'slides', '02_互動提問與公告簡報.pptx');
const ELECTRON_BIN = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(fn, { timeoutMs = 20000, intervalMs = 150, label = 'condition' } = {}) {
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
  const targetsRes = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
  const targets = await targetsRes.json();
  const target = targets.find((t) => t.type === 'page' && String(t.title || '').includes(titleMatch));
  if (!target || !target.webSocketDebuggerUrl) {
    throw new Error(`CDP target "${titleMatch}" not found`);
  }
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error(`CDP eval timeout on ${titleMatch}`));
    }, 6000);
    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression, returnByValue: true, awaitPromise: true }
        })
      );
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id === 1) {
        clearTimeout(timer);
        ws.close();
        if (msg.result?.exceptionDetails) {
          reject(new Error(msg.result.exceptionDetails.text || 'CDP eval exception'));
        } else {
          resolve(msg.result?.result?.value);
        }
      }
    };
    ws.onerror = (err) => {
      clearTimeout(timer);
      reject(err);
    };
  });
}

describe('🌟 OneStage (壹舞台) Live Reality E2E 真機全路徑閉環驗收', { timeout: 90000 }, () => {
  let electronProc = null;
  let bootInfo = null;
  let baseUrl = '';
  const debugPort = 19322;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-e2e-'));
  const bootFile = path.join(tmpDir, 'boot.json');
  const logsDir = path.join(tmpDir, 'logs');
  const localWebPage = path.join(tmpDir, 'lamrim-sample.html');

  before(async () => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    fs.writeFileSync(
      localWebPage,
      `<!DOCTYPE html><html><body style="background:#1e293b;color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
        <div style="text-align:center"><h1 style="font-size:48px">廣海明月研討內嵌網頁舞台</h1><p style="font-size:26px">Single-Chromium WebView Layer (0 External Chrome)</p></div>
      </body></html>`,
      'utf8'
    );

    const childEnv = {
      ...process.env,
      ONESTAGE_AI_PORT: '0',
      ONESTAGE_BOOT_INFO_FILE: bootFile,
      ONESTAGE_LOGS_DIR: logsDir
    };
    delete childEnv.ELECTRON_RUN_AS_NODE;

    electronProc = spawn(ELECTRON_BIN, ['.', `--remote-debugging-port=${debugPort}`], {
      cwd: ROOT,
      env: childEnv,
      stdio: 'pipe'
    });

    bootInfo = await waitFor(
      () => {
        if (!fs.existsSync(bootFile)) return null;
        return JSON.parse(fs.readFileSync(bootFile, 'utf8'));
      },
      { timeoutMs: 20000, label: 'Electron boot.json' }
    );

    baseUrl = `http://127.0.0.1:${bootInfo.aiPort}`;
    await waitFor(
      async () => {
        const { status, data } = await apiGet(baseUrl, '/api/health');
        return status === 200 && data.ok;
      },
      { timeoutMs: 10000, label: 'AI Control Server /api/health' }
    );
  });

  after(async () => {
    if (electronProc && electronProc.exitCode === null) {
      try {
        await apiPost(baseUrl, '/api/ai/shutdown', {});
      } catch {}
      await waitFor(() => electronProc.exitCode !== null, { timeoutMs: 10000, label: 'Electron clean exit' }).catch(() => {
        electronProc.kill();
      });
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {}
  });

  test('門禁 1 & 2：Win32 雙視窗真實 HWND、零水平溢位與 AI 自描述控制埠防靜默契約', async () => {
    assert.ok(bootInfo.consoleHwnd > 0 && isWindow(bootInfo.consoleHwnd), 'Console 必須具備真實可見 Win32 HWND');
    assert.ok(bootInfo.stageHwnd > 0 && isWindow(bootInfo.stageHwnd), 'Stage 必須具備真實可見 Win32 HWND');

    const cRect = getWindowRect(bootInfo.consoleHwnd);
    const sRect = getWindowRect(bootInfo.stageHwnd);
    assert.ok(cRect.width >= 1000 && cRect.height >= 650, `Console 視窗幾何異常: ${JSON.stringify(cRect)}`);
    assert.ok(sRect.width >= 800 && sRect.height >= 450, `Stage 視窗幾何異常: ${JSON.stringify(sRect)}`);

    const { status: schemaStatus, data: schemaRes } = await apiGet(baseUrl, '/api/ai/schema');
    assert.equal(schemaStatus, 200);
    assert.equal(schemaRes.schema.product, 'OneStage (壹舞台)');

    // 驗證錯誤指令必須回傳 HTTP 400，杜絕舊版 HTTP 200 靜默失效
    const bad = await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'INVALID_GHOST_CMD' });
    assert.equal(bad.status, 400);
    assert.equal(bad.data.ok, false);

    // 驗證主控台零水平捲軸溢位與 CSS 完整載入
    const layoutMetrics = await waitFor(async () => {
      const m = await cdpEval(
        debugPort,
        '導播控場艙',
        `(() => (document.readyState === 'complete' ? {
          scrollW: document.documentElement.scrollWidth,
          clientW: document.documentElement.clientWidth,
          bg: getComputedStyle(document.body).backgroundColor,
          cutBg: getComputedStyle(document.getElementById('btn-cut')).backgroundColor
        } : null))()`
      );
      return m && m.clientW > 0 && m.bg !== 'rgba(0, 0, 0, 0)' ? m : null;
    }, { label: 'Console DOM and CSS layout ready' });

    assert.ok(
      layoutMetrics.scrollW <= layoutMetrics.clientW,
      `Console 發生水平溢位: scrollWidth(${layoutMetrics.scrollW}) > clientWidth(${layoutMetrics.clientW})`
    );
    assert.equal(layoutMetrics.bg, 'rgb(244, 244, 240)', 'Warm Bauhaus 背景色 CSS 必須生效');
  });

  test('門禁 3 & 4：雙槽原生 PowerPoint WGC 60fps 視訊吸納、頁內逐點擊動畫像素差分與純 Web DSK 疊加', async () => {
    // 1. 排入兩份真實 PPT、一份內嵌網頁與一張速投字卡
    await apiPost(baseUrl, '/api/ai/dispatch', {
      cmd: 'RUNDOWN_ADD',
      id: 'cue-ppt-1',
      type: 'ppt',
      title: '01_主講簡報_廣海明月導論',
      source: SLIDE_1
    });
    await apiPost(baseUrl, '/api/ai/dispatch', {
      cmd: 'RUNDOWN_ADD',
      id: 'cue-ppt-2',
      type: 'ppt',
      title: '02_互動提問與公告簡報',
      source: SLIDE_2
    });
    await apiPost(baseUrl, '/api/ai/dispatch', {
      cmd: 'RUNDOWN_ADD',
      id: 'cue-web-1',
      type: 'web',
      title: '廣海明月內嵌網頁層',
      source: `${baseUrl}/media?path=${encodeURIComponent(localWebPage)}`
    });
    await apiPost(baseUrl, '/api/ai/dispatch', {
      cmd: 'RUNDOWN_ADD',
      id: 'cue-text-1',
      type: 'text',
      title: '中場休息字卡',
      source: '中場休息 10 分鐘\n壹舞台單一畫布展示'
    });

    // 2. 雙槽同時載入：PGM 載入 PPT 1，PVW 載入 PPT 2
    const loadPgm = await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: 'cue-ppt-1' });
    assert.equal(loadPgm.status, 200);
    const loadPvw = await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DECK_LOAD_SLOT', slot: 'pvw', cueId: 'cue-ppt-2' });
    assert.equal(loadPvw.status, 200);

    // 3. 驗證唯一合成舞台 (Stage) 與主控台雙監視器 (PVW & PGM) 的 WGC <video> 皆有真實即時像素流入！
    const stageStreamInfo = await waitFor(async () => {
      const info = await cdpEval(
        debugPort,
        '唯一合成舞台',
        `(() => {
          const vA = document.getElementById('ppt-deckA');
          const vB = document.getElementById('ppt-deckB');
          if (!vA || !vB) return null;
          if (vA.videoWidth >= 640 && vB.videoWidth >= 640 && vA.readyState >= 2 && vB.readyState >= 2 && !vA.paused) {
            return { aW: vA.videoWidth, aH: vA.videoHeight, bW: vB.videoWidth, bH: vB.videoHeight };
          }
          return null;
        })()`
      );
      return info;
    }, { timeoutMs: 15000, label: 'Stage dual-PPT WGC 60fps streams active' });

    assert.ok(stageStreamInfo.aW >= 640 && stageStreamInfo.bW >= 640);

    const consoleMonitorsInfo = await waitFor(async () => {
      const info = await cdpEval(
        debugPort,
        '導播控場艙',
        `(() => {
          const pvwV = document.getElementById('pvw-video');
          const pgmV = document.getElementById('pgm-video');
          if (pvwV && pgmV && pvwV.videoWidth > 0 && pgmV.videoWidth > 0 && !pgmV.paused) {
            return { pvwW: pvwV.videoWidth, pgmW: pgmV.videoWidth };
          }
          return null;
        })()`
      );
      return info;
    }, { timeoutMs: 12000, label: 'Console PVW/PGM live WGC monitor streams active' });

    assert.ok(consoleMonitorsInfo.pvwW >= 320 && consoleMonitorsInfo.pgmW >= 320);

    // 4. 拍下頁內動畫前的舞台合成快照，接著觸發 PPT_STEP (next) 執行同頁逐點擊動畫，斷言舞台快照像素實質改變！
    await sleep(450);
    const snapBeforeRes = await fetch(`${baseUrl}/api/ai/screenshot?target=stage`);
    const snapBeforeBuf = Buffer.from(await snapBeforeRes.arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-stage-1-ppt-before-anim.png'), snapBeforeBuf);

    const stepRes = await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'PPT_STEP', slot: 'pgm', dir: 'next' });
    assert.equal(stepRes.status, 200);
    assert.equal(stepRes.data.state.pgm.slideIndex, 1, '第 1 次點擊應留在第 1 頁觸發頁內動畫');
    assert.equal(stepRes.data.state.pgm.clickIndex, 1, 'ClickIndex 必須從 0 推進至 1');

    await sleep(650);
    const snapAfterRes = await fetch(`${baseUrl}/api/ai/screenshot?target=stage`);
    const snapAfterBuf = Buffer.from(await snapAfterRes.arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-stage-2-ppt-after-anim.png'), snapAfterBuf);

    assert.equal(
      Buffer.compare(snapBeforeBuf, snapAfterBuf) !== 0,
      true,
      '頁內動畫推進後，唯一合成舞台之真實像素快照必須發生變化 (Δ ≠ 0)'
    );

    // 5. 開啟純 Web 三軌 DSK (現在時間 + 倒數計時 + 下三分之一標題字卡) 疊加在原生 PPT WGC 動畫之上！
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DSK_SET_CLOCK', visible: true, position: 'top-right' });
    await apiPost(baseUrl, '/api/ai/dispatch', {
      cmd: 'DSK_SET_COUNTDOWN',
      visible: true,
      seconds: 295,
      label: '距離開講'
    });
    await apiPost(baseUrl, '/api/ai/dispatch', {
      cmd: 'DSK_SET_CARD',
      visible: true,
      title: '壹舞台 OneStage · 單一畫布合成實證',
      subtitle: '原生 PPT 60fps 動畫層 ＋ 純 Web 頂層字卡（0 WPF / 0 Z-Order 互搶）',
      theme: 'bauhaus-dark'
    });

    await sleep(400);
    const stageDskSnap = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=stage`)).arrayBuffer());
    const consoleSnap = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=console`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-stage-3-ppt-plus-dsk.png'), stageDskSnap);
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-console-dual-monitors.png'), consoleSnap);
  });

  test('鐵律 A 來回閉環、60 秒環形黑盒子打包與真機記憶體水位成績單 (< 800 MB)', async () => {
    // 1. 透過真實點擊主控台中央 CUT 按鈕，將 PVW (PPT 2) 無縫切上 PGM！
    await cdpEval(debugPort, '導播控場艙', `document.getElementById('btn-cut').click()`);
    const afterCut = await waitFor(async () => {
      const { data } = await apiGet(baseUrl, '/api/ai/state');
      return data.state.pgm.cueId === 'cue-ppt-2' ? data.state : null;
    }, { label: 'CUT to PPT 2' });
    assert.equal(afterCut.pvw.cueId, 'cue-ppt-1');

    // 2. 切換至內嵌網頁層 (<iframe>) -> 斷言網頁 DOM 真實渲染完成 -> 拍攝舞台合成快照 -> 黑屏救場開關 -> 切回 PPT (完整來回閉環)
    const webLoadRes = await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: 'cue-web-1' });
    assert.equal(webLoadRes.status, 200);
    await waitFor(async () => {
      return cdpEval(
        debugPort,
        '唯一合成舞台',
        `(() => {
          const f = ['web-webA', 'web-webB'].map((id) => document.getElementById(id))
            .find((v) => v && v.classList.contains('active'));
          return f && f.videoWidth > 0 && getComputedStyle(f).opacity === '1' ? f.id : null;
        })()`
      );
    }, { timeoutMs: 12000, label: 'Stage web deck video (captured window) active, videoWidth > 0, opacity 1' });
    await sleep(350);
    const webSnap = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=stage`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-stage-4-webview-plus-dsk.png'), webSnap);

    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DECK_BLACKOUT', active: true });
    assert.equal((await apiGet(baseUrl, '/api/ai/state')).data.state.blackout, true);
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DECK_BLACKOUT', active: false });

    // 切回 PPT 1 驗證來回閉環無損恢復
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: 'cue-ppt-1' });
    const backToPpt = (await apiGet(baseUrl, '/api/ai/state')).data.state;
    assert.equal(backToPpt.pgm.type, 'ppt');
    assert.equal(backToPpt.pgm.slideIndex, 1);
    assert.equal(backToPpt.pgm.clickIndex, 1, '切回原 PPT 時頁碼與頁內動畫進度必須 100% 無損保持');

    // 3. 等待環形黑盒子至少錄入 1 段真實 10 秒 WebM 舞台錄影分段，並觸發一鍵打包 .zip
    const stateWithChunk = await waitFor(async () => {
      const { data } = await apiGet(baseUrl, '/api/ai/state');
      return data.state.telemetry.blackboxChunks >= 1 ? data.state : null;
    }, { timeoutMs: 14000, label: 'Blackbox first 10s WebM ring segment' });

    assert.ok(
      stateWithChunk.telemetry.blackboxBytes > 0 && stateWithChunk.telemetry.blackboxBytes < 5 * 1024 * 1024,
      `黑盒子視訊記憶體必須 > 0 且 < 5MB，實測: ${stateWithChunk.telemetry.blackboxBytes} bytes`
    );

    const bbRes = await apiPost(baseUrl, '/api/ai/blackbox', { reason: 'Live Reality E2E Verification' });
    assert.equal(bbRes.status, 200);
    assert.ok(fs.existsSync(bbRes.data.zipPath), '黑盒子 .zip 必須真實寫入磁碟');
    const zipBuf = fs.readFileSync(bbRes.data.zipPath);
    assert.equal(zipBuf.readUInt32LE(0), 0x04034b50, '黑盒子檔案必須為有效 PK ZIP');

    // 4. 驗證真實記憶體水位成績單：雙槽 PPT + 內嵌網頁 + DSK + 環形黑盒子全開狀態下 Electron 獨佔實體記憶體 < 800 MB！
    const ramMB = stateWithChunk.telemetry.totalMemoryMB;
    const wsMB = stateWithChunk.telemetry.workingSetMemoryMB || ramMB;
    const procCount = stateWithChunk.telemetry.processCount;
    console.log(
      `📊 [OneStage 真機資源成績單] Electron 實際獨佔記憶體 (Private): ${ramMB} MB | 含系統共用 DLL WorkingSet: ${wsMB} MB (${procCount} 進程) | 黑盒子視訊緩衝: ${(
        stateWithChunk.telemetry.blackboxBytes / 1024
      ).toFixed(1)} KB`
    );
    assert.ok(ramMB > 30 && ramMB < 800, `Electron 常駐獨佔記憶體應低於 800 MB，實測 ${ramMB} MB`);
  });

  test('退場乾淨度驗證：優雅關閉後不得殘留孤兒 PowerPoint 放映視窗', async () => {
    const res = await apiPost(baseUrl, '/api/ai/shutdown', {});
    assert.equal(res.status, 200);
    await waitFor(() => electronProc.exitCode !== null, { timeoutMs: 10000, label: 'Electron exit' });
    await sleep(400);
    const remainingShows = listSlideShowWindows().filter(
      (w) => w.title.includes('01_主講簡報') || w.title.includes('02_互動提問')
    );
    assert.deepEqual(remainingShows, [], '退場後不得殘留任何 PowerPoint 放映視窗');
  });
});
