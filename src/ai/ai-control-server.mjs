/**
 * OneStage (壹舞台) — AI-Native 控制與觀測伺服器 ＋ 本地媒體 HTTP 206 防 OOM 串流閘道
 * - 提供 AI / MCP Agent 自描述說明書 (/api/ai/schema)、單一狀態樹 (/api/ai/state)、強型別指令派發 (/api/ai/dispatch)
 * - 提供 10ms 舞台真實合成快照 (/api/ai/screenshot) 與黑盒子一鍵打包 (/api/ai/blackbox)
 * - 本地大型影音嚴格執行 2MB 步長 HTTP 206 分段串流，杜絕瀏覽器 OOM
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getAiCapabilitySchema } from '../core/command-schema.mjs';
import { handleStudyRoute } from './study-routes.mjs';
import { handleVoiceRoute } from './voice-routes.mjs';
import { createFunnelController } from './funnel-controller.mjs';

const MAX_CHUNK_BYTES = 2 * 1024 * 1024; // 2MB HTTP 206 防 OOM 硬鎖

const MIME_MAP = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8'
};

const CORE_WHITELIST = new Set([
  'doc-deck-logic.mjs',
  'shotbox-logic.mjs',
  'amrtf-series-catalog.mjs',
  'amrtf-lesson-logic.mjs',
  'web-cue-parser.mjs',
  'lamrim-courses.mjs',
  'overlay-design.mjs',
  'voice-macro-logic.mjs',
  'rundown-logic.mjs',
  'interact-logic.mjs',
  'layout-dock-logic.mjs',
  'command-schema.mjs',
  'ppt-commands-schema.mjs',
  'study-prefs-logic.mjs'
]);

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function serveMedia206(req, res, filePath) {
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    sendJson(res, 404, { ok: false, error: 'Media file not found' });
    return;
  }
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_MAP[ext] || 'application/octet-stream';
  const range = req.headers.range;

  if (!range) {
    res.writeHead(200, {
      'Content-Length': total,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes'
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  const match = /^bytes=(\d+)-(\d*)$/.exec(range);
  if (!match) {
    res.writeHead(416, { 'Content-Range': `bytes */${total}` });
    res.end();
    return;
  }

  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : start + MAX_CHUNK_BYTES - 1;
  const end = Math.min(total - 1, start + MAX_CHUNK_BYTES - 1, requestedEnd);

  if (start >= total || start > end) {
    res.writeHead(416, { 'Content-Range': `bytes */${total}` });
    res.end();
    return;
  }

  res.writeHead(206, {
    'Content-Range': `bytes ${start}-${end}/${total}`,
    'Accept-Ranges': 'bytes',
    'Content-Length': end - start + 1,
    'Content-Type': contentType
  });
  fs.createReadStream(filePath, { start, end }).pipe(res);
}

function serveStaticFile(res, baseDir, relPath) {
  if (!baseDir) return false;
  const normalized = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const resolvedBase = path.resolve(baseDir);
  const full = path.resolve(resolvedBase, normalized);
  if (!full.startsWith(resolvedBase + path.sep) && full !== resolvedBase) return false;
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return false;
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_MAP[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(full).pipe(res);
  return true;
}

function isProxiedOrRemote(req) {
  const h = req.headers || {};
  if (h['x-forwarded-for'] || h['x-forwarded-host'] || h['tailscale-funnel-request'] || h['tailscale-user-login']) {
    return true;
  }
  const addr = req.socket?.remoteAddress || '';
  return addr !== '127.0.0.1' && addr !== '::1' && addr !== '::ffff:127.0.0.1';
}

function checkRemoteAuth(req, url, aiToken) {
  if (!isProxiedOrRemote(req)) return { ok: true };
  if (!aiToken) {
    return { ok: false, status: 403, error: 'Remote access disabled: ONESTAGE_AI_TOKEN is not configured' };
  }
  const auth = String(req.headers?.authorization || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const queryToken = url.searchParams.get('token') || '';
  const candidate = bearer || queryToken;
  const expectedBuf = Buffer.from(aiToken, 'utf8');
  const candidateBuf = Buffer.from(candidate, 'utf8');
  if (candidateBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(candidateBuf, expectedBuf)) {
    return { ok: false, status: 401, error: 'Unauthorized: invalid or missing Bearer token' };
  }
  return { ok: true };
}

export function createAiControlServer({
  store,
  publicDir,
  coreDir,
  pdfjsDir,
  amrtfRegistry,
  lamrimQueryService,
  voiceStore,
  voiceStt,
  captureScreenshot,
  exportBlackboxToDisk,
  onShutdown,
  aiToken = process.env.ONESTAGE_AI_TOKEN || '',
  host = '127.0.0.1',
  port = 8892
}) {
  const activeSockets = new Set();
  const funnelCtrl = createFunnelController({ getPort: () => port || 8892 });

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${host}`);

      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization'
        });
        res.end();
        return;
      }

      const authRes = checkRemoteAuth(req, url, aiToken);
      if (!authRes.ok) {
        sendJson(res, authRes.status, { ok: false, error: authRes.error });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/health') {
        const st = store.getState();
        sendJson(res, 200, {
          ok: true,
          product: 'OneStage',
          stateRev: st.stateRev,
          telemetry: st.telemetry
        });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/ai/schema') {
        sendJson(res, 200, { ok: true, schema: getAiCapabilitySchema() });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/ai/state') {
        sendJson(res, 200, { ok: true, state: store.getState() });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/ai/dispatch') {
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          sendJson(res, 400, { ok: false, code: 'BAD_JSON', error: 'Invalid JSON body' });
          return;
        }
        const out = await store.dispatch(body);
        sendJson(res, out.ok ? 200 : 400, out);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/ai/screenshot') {
        const target = url.searchParams.get('target') === 'console' ? 'console' : 'stage';
        if (!captureScreenshot) {
          sendJson(res, 503, { ok: false, error: 'Screenshot handler unavailable' });
          return;
        }
        const pngBuf = await captureScreenshot(target);
        if (!pngBuf || pngBuf.length === 0) {
          sendJson(res, 500, { ok: false, error: 'Failed to capture window image' });
          return;
        }
        if (url.searchParams.get('format') === 'json') {
          sendJson(res, 200, {
            ok: true,
            target,
            bytes: pngBuf.length,
            base64Png: pngBuf.toString('base64')
          });
        } else {
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Content-Length': pngBuf.length,
            'Cache-Control': 'no-store'
          });
          res.end(pngBuf);
        }
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/ai/blackbox') {
        const body = await readJsonBody(req).catch(() => ({}));
        if (!exportBlackboxToDisk) {
          sendJson(res, 503, { ok: false, error: 'Blackbox exporter unavailable' });
          return;
        }
        const bundle = await exportBlackboxToDisk(body.reason || 'AI API Trigger');
        sendJson(res, 200, { ok: true, ...bundle });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/ai/funnel') {
        if (isProxiedOrRemote(req)) {
          sendJson(res, 403, { ok: false, error: 'Funnel toggle is local-only' });
          return;
        }
        sendJson(res, 200, await funnelCtrl.getStatus());
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/ai/funnel') {
        if (isProxiedOrRemote(req)) {
          sendJson(res, 403, { ok: false, error: 'Funnel toggle is local-only' });
          return;
        }
        const body = await readJsonBody(req).catch(() => ({}));
        const out = await funnelCtrl.setEnabled(Boolean(body?.enabled));
        sendJson(res, 200, out);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/ai/shutdown') {
        sendJson(res, 200, { ok: true, shuttingDown: true });
        setTimeout(() => {
          onShutdown?.();
        }, 30);
        return;
      }

      if (await handleStudyRoute({ req, res, url, readJsonBody, sendJson, amrtfRegistry, lamrimQueryService })) {
        return;
      }

      if (voiceStore && voiceStt && await handleVoiceRoute({ req, res, url, store, voiceStore, voiceStt, readJsonBody, sendJson })) {
        return;
      }

      if (req.method === 'GET' && url.pathname === '/media') {
        const rawPath = url.searchParams.get('path') || '';
        serveMedia206(req, res, rawPath);
        return;
      }

      if (req.method === 'GET' && url.pathname.startsWith('/vendor/pdfjs/')) {
        if (serveStaticFile(res, pdfjsDir, url.pathname.slice('/vendor/pdfjs/'.length))) return;
      }

      if (req.method === 'GET' && url.pathname.startsWith('/core/')) {
        const name = url.pathname.slice('/core/'.length);
        if (CORE_WHITELIST.has(name) && serveStaticFile(res, coreDir, name)) return;
      }

      if (req.method === 'GET' && url.pathname.startsWith('/ui/')) {
        if (serveStaticFile(res, publicDir, url.pathname.slice(4))) return;
      }

      sendJson(res, 404, { ok: false, error: `Route not found: ${req.method} ${url.pathname}` });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  server.on('connection', (socket) => {
    activeSockets.add(socket);
    socket.on('close', () => activeSockets.delete(socket));
  });

  function listen() {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        const addr = server.address();
        resolve({ host, port: typeof addr === 'object' && addr ? addr.port : port });
      });
    });
  }

  function close() {
    return new Promise((resolve) => {
      for (const sock of activeSockets) {
        try {
          sock.destroy();
        } catch {}
      }
      activeSockets.clear();
      server.close(() => resolve());
    });
  }

  return { listen, close };
}
