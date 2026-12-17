/**
 * OneStage (壹舞台) — 黑盒子匯出器（視窗截圖、舞台錄影分段 flush、一鍵打包 .zip 落地）
 */

import fs from 'node:fs';
import path from 'node:path';

export function createBlackboxExporter({ blackbox, logsDir, getStageWin, getConsoleWin, getState }) {
  async function captureWindowPng(target = 'stage') {
    const win = target === 'console' ? getConsoleWin() : getStageWin();
    if (!win || win.isDestroyed()) return null;
    const img = await win.webContents.capturePage();
    return img.toPNG();
  }

  async function flushStageBlackboxSegment() {
    const stageWin = getStageWin();
    if (!stageWin || stageWin.isDestroyed()) return;
    const beforeChunks = blackbox.getStats().videoSegmentCount;
    stageWin.webContents.send('onestage:flush-blackbox');
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 60));
      if (blackbox.getStats().videoSegmentCount > beforeChunks) break;
    }
  }

  async function exportBlackboxToDisk(reason = '') {
    fs.mkdirSync(logsDir, { recursive: true });
    await flushStageBlackboxSegment().catch(() => {});
    const stagePngBuffer = await captureWindowPng('stage').catch(() => null);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const zipPath = path.join(logsDir, `onestage-blackbox-${stamp}.zip`);
    const { zipBuffer, stats, fileCount } = blackbox.exportBundleZip({
      stateSnapshot: getState(),
      stagePngBuffer,
      reason
    });
    fs.writeFileSync(zipPath, zipBuffer);
    return { zipPath, bytes: zipBuffer.length, fileCount, stats };
  }

  return { captureWindowPng, exportBlackboxToDisk };
}
