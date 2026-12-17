/**
 * OneStage (壹舞台) — Electron Session 安全與權限原則設定
 * - 解除子框架 X-Frame-Options / frame-ancestors，支援單一舞台 <iframe> 內嵌網站
 * - 僅允許本機 127.0.0.1 主控台頁面存取麥克風進行語音動作錄製與控場
 */

import fs from 'node:fs';
import path from 'node:path';

export function loadProjectEnv(projectRoot) {
  const envPath = path.join(projectRoot, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

export const PICK_FILE_FILTERS = Object.freeze({
  ppt: [{ name: 'PowerPoint 簡報', extensions: ['pptx', 'pptm', 'ppt', 'ppsx'] }],
  doc: [{ name: 'PDF / Word 文件', extensions: ['pdf', 'docx', 'doc'] }],
  dskImage: [{ name: 'DSK 背景圖', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  dskFont: [{ name: 'DSK 字型', extensions: ['ttf', 'otf'] }],
  audio: [{ name: '背景音訊', extensions: ['mp3', 'wav', 'm4a', 'ogg'] }],
  media: [{ name: '影音與圖片素材', extensions: ['mp4', 'webm', 'mov', 'png', 'jpg', 'jpeg', 'webp'] }],
  library: [{
    name: '支援的所有素材',
    extensions: ['pptx', 'pptm', 'ppt', 'ppsx', 'pdf', 'docx', 'doc', 'mp4', 'webm', 'mov', 'png', 'jpg', 'jpeg', 'webp', 'mp3', 'wav', 'm4a', 'ogg']
  }]
});

export function configureSessionPolicies(defaultSession) {
  defaultSession.webRequest.onBeforeRequest(
    { urls: ['*://www.google.com/recaptcha/*', '*://www.gstatic.com/recaptcha/*', '*://recaptcha.net/*', '*://*.recaptcha.net/*'] },
    (_details, callback) => callback({ cancel: true })
  );

  defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...(details.responseHeaders || {}) };
    if (details.resourceType === 'subFrame') {
      for (const key of Object.keys(headers)) {
        const lower = key.toLowerCase();
        if (lower === 'x-frame-options') {
          delete headers[key];
        } else if (lower === 'content-security-policy' && Array.isArray(headers[key])) {
          headers[key] = headers[key].map((v) => String(v).replace(/frame-ancestors[^;]*;?/gi, ''));
        }
      }
    }
    callback({ cancel: false, responseHeaders: headers });
  });

  defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents?.getURL?.() || '';
    if (url.startsWith('http://127.0.0.1:')) {
      callback(true);
      return;
    }
    callback(false);
  });
}
