/**
 * OneStage (壹舞台) — 零 PowerShell 原生 Word-to-PDF COM 轉檔引擎 (koffi)
 * - 以純 C-ABI IDispatch 直調本機 Microsoft Word.Application，轉出 PDF 並進行 SHA-256 磁碟快取
 * - 內建加密保護攔截 (PASSWORD_PROTECTED)、FIFO 防併發排隊與防孤兒 Quit(0) 釋放
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createComObject, COM_MISSING } from './com-dispatch.mjs';

const WD_EXPORT_FORMAT_PDF = 17;
const WD_DO_NOT_SAVE_CHANGES = 0;

export function createWordDriver({ cacheDir }) {
  fs.mkdirSync(cacheDir, { recursive: true });
  let queue = Promise.resolve();

  function enqueue(task) {
    const next = queue.then(task, task);
    queue = next.catch(() => {});
    return next;
  }

  function computeCachePdfPath(absPath) {
    const stat = fs.statSync(absPath);
    const sig = `${absPath}|${stat.size}|${Math.trunc(stat.mtimeMs)}`;
    const hash = crypto.createHash('sha256').update(sig).digest('hex').slice(0, 24);
    return path.join(cacheDir, `${hash}.pdf`);
  }

  function convertSync(absPath) {
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
      throw new Error(`找不到 Word 文件: ${absPath}`);
    }
    const cachePdfPath = computeCachePdfPath(absPath);
    if (fs.existsSync(cachePdfPath) && fs.statSync(cachePdfPath).size > 100) {
      return { pdfPath: cachePdfPath, cached: true };
    }

    let wordApp = null;
    let docs = null;
    let wordDoc = null;
    const tmpPdf = path.join(cacheDir, `.tmp-${process.pid}-${Date.now()}.pdf`);

    try {
      try {
        wordApp = createComObject('Word.Application');
      } catch (err) {
        throw new Error(`本機未偵測到 Microsoft Word，請先另存為 PDF 後匯入 (${err.message})`);
      }

      try {
        wordApp.set('Visible', false);
        wordApp.set('DisplayAlerts', 0);
      } catch {}

      try {
        const wb = wordApp.get('WordBasic');
        if (wb) {
          wb.call('FilePrintSetup', 'Microsoft Print to PDF', COM_MISSING, COM_MISSING, 1);
          wb.release();
        }
      } catch {}

      try {
        const opts = wordApp.get('Options');
        if (opts) {
          opts.set('CheckSpellingAsYouType', false);
          opts.set('CheckGrammarAsYouType', false);
          opts.release();
        }
      } catch {}

      docs = wordApp.get('Documents');
      try {
        // 傳入探針假密碼，若為加密 Word 檔將立即拋出錯誤而不會卡死彈窗
        wordDoc = docs.call('Open', absPath, false, true, false, '__ONESTAGE_NOPASS__');
      } catch (openErr) {
        const msg = String(openErr?.message || openErr || '');
        if (/password|encrypt|5408|1520|0x800a1520/i.test(msg)) {
          throw new Error('PASSWORD_PROTECTED: 此 Word 文件已設定開啟密碼保護，無法自動轉檔');
        }
        throw openErr;
      }

      if (!wordDoc) {
        throw new Error('WORD_OPEN_FAILED: Word 未回傳有效的 Document 實例');
      }

      wordDoc.call('ExportAsFixedFormat', tmpPdf, WD_EXPORT_FORMAT_PDF);
      if (!fs.existsSync(tmpPdf) || fs.statSync(tmpPdf).size === 0) {
        throw new Error('WORD_EXPORT_EMPTY: Word 匯出 PDF 結果為空');
      }
      fs.renameSync(tmpPdf, cachePdfPath);
      return { pdfPath: cachePdfPath, cached: false };
    } finally {
      if (wordDoc) {
        try { wordDoc.call('Close', WD_DO_NOT_SAVE_CHANGES); } catch {}
        wordDoc.release();
      }
      if (docs) docs.release();
      if (wordApp) {
        try { wordApp.call('Quit', WD_DO_NOT_SAVE_CHANGES); } catch {}
        wordApp.release();
      }
      if (fs.existsSync(tmpPdf)) {
        try { fs.unlinkSync(tmpPdf); } catch {}
      }
    }
  }

  function prepareDoc(docType, filePath) {
    const absPath = path.resolve(String(filePath || ''));
    if (docType === 'pdf') {
      if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
        return Promise.reject(new Error(`找不到 PDF 檔案: ${absPath}`));
      }
      return Promise.resolve({ pdfPath: absPath, cached: true });
    }
    if (docType === 'word') {
      return enqueue(() => convertSync(absPath));
    }
    return Promise.reject(new Error(`不支援的文件類型: ${docType}`));
  }

  return { prepareDoc };
}
