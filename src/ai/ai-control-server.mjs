/**
 * OneStage (壹舞台) — AI-Native 控制與觀測伺服器
 * - 提供 AI / MCP Agent 自描述說明書 (/api/ai/schema)、單一狀態樹 (/api/ai/state)、強型別指令派發 (/api/ai/dispatch)
 * - 提供 10ms 舞台真實合成快照 (/api/ai/screenshot) 與黑盒子一鍵打包 (/api/ai/blackbox)
 * - HTTP 輔助與 206 串流見 http-static.mjs
 */

import http from 'node:http';
import { getAiCapabilitySchema } from '../core/command-schema.mjs';
import { handleStudyRoute } from './study-routes.mjs';
import { handleVoiceRoute } from './voice-routes.mjs';
import { createFunnelController } from './funnel-controller.mjs';
import {
  CORE_WHITELIST,
  sendJson,
  readJsonBody,
  serveMedia206,
  serveStaticFile,
  isProxiedOrRemote,
  checkRemoteAuth
} from './http-static.mjs';

export function createAiControlServer({
  store,
  publicDir,
  coreDir,
  pdfjsDir,
  dskAssetsDir,
  amrtfRegistry,
  lamrimQueryService,
  voiceStore,
  voiceStt,
  voiceModelDownloader = null,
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

      if (voiceStore && voiceStt && await handleVoiceRoute({ req, res, url, store, voiceStore, voiceStt, voiceModelDownloader, readJsonBody, sendJson })) {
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

      if (req.method === 'GET' && url.pathname.startsWith('/dsk-assets/')) {
        // 只服務使用者匯入的 DSK 字型／背景圖；serveStaticFile 已擋 ../ 路徑穿越
        if (serveStaticFile(res, dskAssetsDir, decodeURIComponent(url.pathname.slice('/dsk-assets/'.length)))) return;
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
