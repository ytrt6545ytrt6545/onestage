/**
 * OneStage (壹舞台) — Phase 1A 真機閉環 E2E 驗收 (PDF / Word COM 向量縮放 ＋ 永久素材庫 & 6-Pad Shotbox)
 * 100% 真實 Electron + PDF.js + koffi Word.Application COM + CDP + 截圖驗證
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildZipBuffer } from '../src/core/blackbox-ring.mjs';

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
      if (msg.result?.exceptionDetails) reject(new Error(msg.result.exceptionDetails.text || 'CDP eval error'));
      else resolve(msg.result?.result?.value);
    };
    ws.onerror = (err) => {
      clearTimeout(timer);
      reject(err);
    };
  });
}

function buildPortraitPdfBuffer() {
  const stream1 =
    'q 0.12 0.25 0.68 rg 40 440 515 360 re f Q\n' +
    'q 0.92 0.35 0.05 rg 40 40 515 360 re f Q\n' +
    'BT /F1 34 Tf 1 1 1 rg 70 630 Td (ONESTAGE PDF PAGE 1 TOP) Tj ET\n' +
    'BT /F1 30 Tf 1 1 1 rg 70 210 Td (BOTTOM HALF SEGMENT 2) Tj ET\n';
  const stream2 =
    'q 0.03 0.38 0.28 rg 40 40 515 762 re f Q\n' +
    'BT /F1 32 Tf 1 1 1 rg 70 430 Td (PAGE 2 AUTO RESET 100PCT) Tj ET\n';

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 7 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream1)} >>\nstream\n${stream1}endstream\nendobj\n`,
    `6 0 obj\n<< /Length ${Buffer.byteLength(stream2)} >>\nstream\n${stream2}endstream\nendobj\n`,
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  ];

  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(out, 'utf8'));
    out += obj;
  }
  const xrefPos = Buffer.byteLength(out, 'utf8');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(out, 'utf8');
}

function buildSampleDocxBuffer() {
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';
  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';
  const docXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:p><w:r><w:rPr><w:sz w:val="56"/><w:b/><w:color w:val="1E3A8A"/></w:rPr>' +
    '<w:t>壹舞台 OneStage · Word COM 原生轉檔實證</w:t></w:r></w:p>' +
    '<w:p><w:r><w:rPr><w:sz w:val="36"/><w:color w:val="DC2626"/></w:rPr>' +
    '<w:t>Zero PowerShell · Koffi Word.Application ExportAsFixedFormat PDF</w:t></w:r></w:p>' +
    '</w:body></w:document>';

  return buildZipBuffer([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'word/document.xml', data: docXml }
  ]);
}

function buildWaveBuffer(seconds = 1) {
  const rate = 22050;
  const samples = rate * seconds;
  const dataSize = samples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples; i++) {
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000), 44 + i * 2);
  }
  return buf;
}

describe('📄 Phase 1A 真機閉環驗收：PDF / Word COM 向量縮放 ＋ 永久素材庫 ＆ 6-Pad Shotbox', { timeout: 100000 }, () => {
  let electronProc = null;
  let bootInfo = null;
  let baseUrl = '';
  const debugPort = 19323;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-p1a-'));
  const bootFile = path.join(tmpDir, 'boot.json');
  const dataDir = path.join(tmpDir, 'data');
  const logsDir = path.join(tmpDir, 'logs');
  const samplePdf = path.join(tmpDir, 'portrait-a4-sample.pdf');
  const sampleDocx = path.join(tmpDir, 'sermon-notes.docx');
  const sampleWav = path.join(tmpDir, 'chant-bgm.wav');

  before(async () => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    fs.writeFileSync(samplePdf, buildPortraitPdfBuffer());
    fs.writeFileSync(sampleDocx, buildSampleDocxBuffer());
    fs.writeFileSync(sampleWav, buildWaveBuffer(2));

    const childEnv = {
      ...process.env,
      ONESTAGE_AI_PORT: '0',
      ONESTAGE_BOOT_INFO_FILE: bootFile,
      ONESTAGE_DATA_DIR: dataDir,
      ONESTAGE_LOGS_DIR: logsDir
    };
    delete childEnv.ELECTRON_RUN_AS_NODE;

    electronProc = spawn(ELECTRON_BIN, ['.', `--remote-debugging-port=${debugPort}`], {
      cwd: ROOT,
      env: childEnv,
      stdio: 'pipe'
    });

    bootInfo = await waitFor(
      () => (fs.existsSync(bootFile) ? JSON.parse(fs.readFileSync(bootFile, 'utf8')) : null),
      { timeoutMs: 25000, label: 'Phase 1A Electron boot.json' }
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

  test('1. PDF.js 直式 A4 智慧滿寬上下分段、Zoom to Cursor 向量放大與換頁自動復位', async () => {
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'RUNDOWN_ADD', id: 'cue-pdf', type: 'pdf', title: '直式講義.pdf', source: samplePdf });
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DECK_LOAD_SLOT', slot: 'pvw', cueId: 'cue-pdf' });

    const synced = await waitFor(async () => {
      const { data } = await apiGet(baseUrl, '/api/ai/state');
      return data.state.pvw.slideCount === 2 && data.state.pvw.viewMode === 'fit-width' ? data.state : null;
    }, { label: 'PDF.js metadata auto sync (portrait fit-width)' });
    assert.equal(synced.pvw.clickCount, 1, '直式 A4 滿寬應自動分為上下 2 段');

    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DECK_CUT', transitionMs: 0 });
    await waitFor(() =>
      cdpEval(debugPort, '唯一合成舞台', `(() => { const c = document.getElementById('stage-doc-canvas'); return c && c.dataset.rendered === '1' && c.width > 400; })()`)
    , { label: 'Stage PDF canvas rendered' });
    await sleep(300);

    const snapTop = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=stage`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-stage-5-pdf-fit-width.png'), snapTop);

    // 下一動進下半頁 -> Zoom to Cursor 2.5x
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DOC_STEP', slot: 'pgm', dir: 'next' });
    assert.equal((await apiGet(baseUrl, '/api/ai/state')).data.state.pgm.clickIndex, 1);

    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DOC_ZOOM', slot: 'pgm', zoom: 2.5, cursorNormX: 0.35, cursorNormY: 0.65 });
    await sleep(350);
    const snapZoomed = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=stage`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-stage-6-pdf-zoomed.png'), snapZoomed);
    assert.equal(Buffer.compare(snapTop, snapZoomed) !== 0, true, 'PDF 切段並向量放大 2.5x 後舞台像素必須實質變化');

    // 跨至第 2 頁 -> 驗證自動歸回 100%
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DOC_STEP', slot: 'pgm', dir: 'next' });
    const page2 = (await apiGet(baseUrl, '/api/ai/state')).data.state.pgm;
    assert.equal(page2.slideIndex, 2);
    assert.equal(page2.zoom, 1);
  });

  test('2. koffi Word.Application COM 零腳本轉 PDF 並在單畫布清晰渲染', async () => {
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'RUNDOWN_ADD', id: 'cue-word', type: 'word', title: '講師講義.docx', source: sampleDocx });
    const loadWord = await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: 'cue-word' });
    assert.equal(loadWord.status, 200, `Word COM 轉檔不得失敗: ${JSON.stringify(loadWord.data)}`);
    assert.ok(loadWord.data.state.pgm.docPdfPath.endsWith('.pdf') && fs.existsSync(loadWord.data.state.pgm.docPdfPath));

    await waitFor(() =>
      cdpEval(debugPort, '唯一合成舞台', `(() => {
        const c = document.getElementById('stage-doc-canvas');
        if (!c || c.dataset.rendered !== '1' || !String(c.dataset.pdfUrl || '').includes('doc-cache')) return false;
        const ctx = c.getContext('2d');
        const px = ctx.getImageData(0, 0, Math.min(400, c.width), Math.min(400, c.height)).data;
        let nonWhite = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i] < 240 || px[i + 1] < 240 || px[i + 2] < 240) nonWhite++;
        return nonWhite > 20;
      })()`)
    , { timeoutMs: 20000, label: 'Word PDF canvas non-blank pixels rendered' });

    await sleep(300);
    const snapWord = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=stage`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-stage-7-word-com.png'), snapWord);
  });

  test('3. 永久素材庫、6-Pad Shotbox 純音檔背景放音不蓋畫面與主控台零水平溢位', async () => {
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'LIBRARY_ADD', id: 'lib-pdf-1', type: 'pdf', title: '常用直式講義', source: samplePdf });
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'LIBRARY_ADD', id: 'lib-aud-1', type: 'audio', title: '背景佛號音檔', source: sampleWav });
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'SHOTBOX_ASSIGN', padId: 1, libraryId: 'lib-pdf-1' });
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'SHOTBOX_ASSIGN', padId: 2, libraryId: 'lib-aud-1' });
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'SHOTBOX_MODE', triggerMode: 'pgm' });

    // 點擊 Pad 2 播放背景音，確認不蓋掉當前 PGM 的 Word 文件
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'SHOTBOX_TRIGGER', padId: 2 });
    const bgOn = await waitFor(async () => {
      const ok = await cdpEval(debugPort, '唯一合成舞台', `(() => {
        const a = document.getElementById('layer-bg-audio');
        const docLayer = document.getElementById('layer-doc');
        return a && !a.paused && docLayer.classList.contains('active');
      })()`);
      return ok ? (await apiGet(baseUrl, '/api/ai/state')).data.state : null;
    }, { label: 'Background audio playing while Stage keeps Word doc active' });
    assert.equal(bgOn.bgAudio.playing, true);
    assert.equal(bgOn.pgm.cueId, 'cue-word', '純音檔絕不能蓋掉大螢幕現有畫面');

    // 拍攝含 6-Pad Shotbox + 永久素材庫 + 文件雙監看之主控台完整畫面並檢驗零溢位
    await sleep(300);
    const consoleLayout = await cdpEval(debugPort, '導播控場艙', `(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
      padsCount: document.querySelectorAll('#shotbox-grid .shot-pad').length,
      libCards: document.querySelectorAll('#library-grid .lib-card').length,
      bgBarVisible: !document.getElementById('shotbox-bg-audio').hidden
    }))()`);
    assert.ok(consoleLayout.scrollW <= consoleLayout.clientW, `Console 水平溢位: ${consoleLayout.scrollW} > ${consoleLayout.clientW}`);
    assert.equal(consoleLayout.padsCount, 6);
    assert.equal(consoleLayout.libCards, 2);
    assert.equal(consoleLayout.bgBarVisible, true);

    const consolePng = Buffer.from(await (await fetch(`${baseUrl}/api/ai/screenshot?target=console`)).arrayBuffer());
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'e2e-console-phase1a.png'), consolePng);

    // 再按一次 Pad 2 停止背景放音
    await apiPost(baseUrl, '/api/ai/dispatch', { cmd: 'SHOTBOX_TRIGGER', padId: 2 });
    assert.equal((await apiGet(baseUrl, '/api/ai/state')).data.state.bgAudio.playing, false);
  });
});
