/**
 * OneStage (壹舞台) — AI 控制伺服器 HTTP 輔助模組
 * - JSON 回應／請求體解析、HTTP 206 防 OOM 本地影音串流（2MB 步長硬鎖）
 * - /core/*.mjs 前端可讀白名單（含遞迴依賴）、靜態檔案服務與遠端 Bearer Token 驗證
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const MAX_CHUNK_BYTES = 2 * 1024 * 1024; // 2MB HTTP 206 防 OOM 硬鎖

export const MIME_MAP = {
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
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8'
};

export const CORE_WHITELIST = new Set([
  'doc-deck-logic.mjs',
  'stage-media-logic.mjs',
  'text-deck-style.mjs',
  'schema-text-specs.mjs',
  'shotbox-logic.mjs',
  'amrtf-series-catalog.mjs',
  'amrtf-lesson-logic.mjs',
  'web-cue-parser.mjs',
  'lamrim-courses.mjs',
  'overlay-design.mjs',
  'dsk-draft-logic.mjs',
  'dsk-keying.mjs',
  'voice-macro-logic.mjs',
  'rundown-logic.mjs',
  'interact-logic.mjs',
  'layout-dock-logic.mjs',
  'command-schema.mjs',
  'ppt-commands-schema.mjs',
  'study-prefs-logic.mjs',
  'schema-enums.mjs',
  'schema-stage-specs.mjs',
  'schema-dsk-specs.mjs',
  'schema-dsk-asset-specs.mjs',
  'schema-display-specs.mjs',
  'schema-updater-specs.mjs',
  'schema-zoom-specs.mjs',
  'schema-workspace-specs.mjs',
  'workspace-profile-logic.mjs',
  'schema-doc-specs.mjs',
  'schema-library-specs.mjs',
  'schema-system-specs.mjs'
]);

export function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

export function readJsonBody(req, maxBytes = 256 * 1024) {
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

export function serveMedia206(req, res, filePath) {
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

export function serveStaticFile(res, baseDir, relPath) {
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

export function isProxiedOrRemote(req) {
  const h = req.headers || {};
  if (h['x-forwarded-for'] || h['x-forwarded-host'] || h['tailscale-funnel-request'] || h['tailscale-user-login']) {
    return true;
  }
  const addr = req.socket?.remoteAddress || '';
  return addr !== '127.0.0.1' && addr !== '::1' && addr !== '::ffff:127.0.0.1';
}

export function checkRemoteAuth(req, url, aiToken) {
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
