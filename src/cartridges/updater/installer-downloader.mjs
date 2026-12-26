/**
 * OneStage (壹舞台) — 打包安裝版 Setup.exe 串流下載與自動啟動安裝（方案 A）
 * - 純 Node.js 串流下載至 .part 暫存檔，完成非空、Content-Length 完整性與 PE `MZ` 標頭驗證後原子落地；
 * - 二次確認非演出中（canInstallNowFn）才以 detached spawn 啟動安裝檔並觸發乾淨關閉；
 * - 零外部腳本直譯器，所有失敗一律清理 .part 並靜默回傳 { ok: false }。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { sanitizeInstallerFilename } from '../../core/updater-logic.mjs';

export async function downloadAndLaunchInstaller({
  check,
  fetchFn = globalThis.fetch,
  downloadDir = '',
  downloadTimeoutMs = 300000,
  userAgent = 'onestage-updater',
  onProgress = null,
  canInstallNowFn = null,
  launchInstallerFn = null,
  onBeforeQuitForUpdate = null
}) {
  const dir = downloadDir || path.join(os.tmpdir(), 'onestage-update');
  const fileName = sanitizeInstallerFilename(check.installerName, check.latestVersion);
  const destPath = path.join(dir, fileName);
  const partPath = `${destPath}.part`;
  const emit = (payload) => { try { onProgress?.(payload); } catch {} };
  const signal = AbortSignal.timeout ? AbortSignal.timeout(downloadTimeoutMs) : undefined;
  let stream = null;

  try {
    emit({
      downloadPercent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      launchingInstaller: false,
      message: `正在連線下載新版 v${check.latestVersion}…`
    });
    fs.mkdirSync(dir, { recursive: true });
    fs.rmSync(partPath, { force: true });

    const res = await fetchFn(check.installerUrl, {
      headers: { 'User-Agent': userAgent },
      redirect: 'follow',
      signal
    });
    if (!res.ok) {
      return { ok: false, method: 'installer', error: `下載新版安裝檔失敗: HTTP ${res.status}` };
    }

    const totalBytes = Number(res.headers?.get?.('content-length') || 0);
    let downloadedBytes = 0;
    let lastPercent = -1;
    let lastEmit = 0;

    const reportDownload = (forceEmit = false) => {
      const percent = totalBytes > 0 ? Math.min(99, Math.floor((downloadedBytes / totalBytes) * 100)) : 0;
      const now = Date.now();
      if (!forceEmit && percent === lastPercent && now - lastEmit < 150) return;
      if (!forceEmit && now - lastEmit < 150 && totalBytes === 0) return;
      lastPercent = percent;
      lastEmit = now;
      emit({
        downloadPercent: percent,
        downloadedBytes,
        totalBytes,
        launchingInstaller: false,
        message: totalBytes > 0
          ? `正在下載新版 v${check.latestVersion}（${percent}%）…`
          : `正在下載新版 v${check.latestVersion}…`
      });
    };

    if (res.body && typeof res.body.getReader === 'function') {
      stream = fs.createWriteStream(partPath);
      let streamError = null;
      stream.on('error', (err) => { streamError = err; });
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (streamError) throw streamError;
        const chunk = Buffer.from(value);
        downloadedBytes += chunk.length;
        if (!stream.write(chunk)) {
          await new Promise((resolve, reject) => {
            const onDrain = () => { stream.off('error', onErr); resolve(); };
            const onErr = (err) => { stream.off('drain', onDrain); reject(err); };
            stream.once('drain', onDrain);
            stream.once('error', onErr);
          });
        }
        reportDownload(false);
      }
      await new Promise((resolve, reject) => {
        stream.end(() => (streamError ? reject(streamError) : resolve()));
        stream.once('error', reject);
      });
      stream = null;
    } else {
      const buffer = Buffer.from(await res.arrayBuffer());
      downloadedBytes = buffer.length;
      fs.writeFileSync(partPath, buffer);
      reportDownload(true);
    }

    if (downloadedBytes <= 0) {
      throw new Error('下載檔案為空');
    }
    if (totalBytes > 0 && downloadedBytes !== totalBytes) {
      throw new Error(`下載不完整（${downloadedBytes} / ${totalBytes} bytes）`);
    }

    const magic = Buffer.alloc(2);
    const fd = fs.openSync(partPath, 'r');
    try { fs.readSync(fd, magic, 0, 2, 0); } finally { fs.closeSync(fd); }
    if (magic[0] !== 0x4d || magic[1] !== 0x5a) {
      throw new Error('下載檔案不是有效的 Windows 安裝程式（缺少 MZ 標頭）');
    }

    fs.rmSync(destPath, { force: true });
    fs.renameSync(partPath, destPath);

    if (canInstallNowFn && !canInstallNowFn()) {
      return {
        ok: false,
        method: 'installer',
        code: 'UPDATER_BUSY_ON_AIR',
        installerPath: destPath,
        currentVersion: check.currentVersion,
        latestVersion: check.latestVersion,
        error: '下載已完成，但目前已進入演出狀態，已取消自動關閉安裝。請待節目結束後重試。'
      };
    }

    emit({
      downloadPercent: 100,
      downloadedBytes,
      totalBytes: totalBytes || downloadedBytes,
      launchingInstaller: true,
      installerPath: destPath,
      message: `下載完成，正在自動關閉 OneStage 並啟動新版 v${check.latestVersion} 安裝程式…`
    });

    if (launchInstallerFn) {
      await launchInstallerFn(destPath);
    } else {
      const child = spawn(destPath, [], { detached: true, stdio: 'ignore' });
      child.unref();
    }
    onBeforeQuitForUpdate?.({ installerPath: destPath, version: check.latestVersion });

    return {
      ok: true,
      method: 'installer',
      updated: true,
      launchingInstaller: true,
      needsRestart: false,
      installerPath: destPath,
      currentVersion: check.currentVersion,
      latestVersion: check.latestVersion,
      message: `已下載新版 v${check.latestVersion}，正在自動關閉 OneStage 並啟動安裝程式…`
    };
  } catch (err) {
    if (stream) {
      try { stream.destroy(); } catch {}
      stream = null;
    }
    try { fs.rmSync(partPath, { force: true }); } catch {}
    const timedOut = err?.name === 'TimeoutError';
    return {
      ok: false,
      method: 'installer',
      error: timedOut
        ? `下載安裝檔逾時（${downloadTimeoutMs}ms）`
        : `下載或啟動安裝程式失敗: ${err?.message || err}`
    };
  }
}
