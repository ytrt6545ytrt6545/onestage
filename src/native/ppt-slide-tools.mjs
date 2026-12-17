/**
 * OneStage (壹舞台) — 原生 PowerPoint 投影片文字讀取/寫回、縮圖匯出與原生編輯輔助
 * 對應舊版 StageDeck「文件預覽助手」：縮圖跳頁 ＋ ✏️ 改 PPT 物件 💾 寫回 ＋ 開啟原生 PPT 編輯。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { invalidateWindow } from './win32.mjs';

const MSO_TRUE = -1;

function safeRelease(obj) {
  try { obj?.release?.(); } catch {}
}

function getDeckCacheDir(cacheRoot, filePath) {
  let mtime = 0;
  try { mtime = Math.floor(fs.statSync(filePath).mtimeMs); } catch {}
  const hash = crypto.createHash('sha1').update(`${path.resolve(filePath)}|${mtime}`).digest('hex').slice(0, 12);
  const dir = path.join(cacheRoot, `ppt-${hash}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getSlideTexts(entry, slideNum) {
  const sNum = Math.max(1, Math.min(entry.slideCount || 1, Math.round(Number(slideNum) || 1)));
  const items = [];
  let slides = null;
  let slide = null;
  let shapes = null;
  try {
    slides = entry.pres.get('Slides');
    slide = slides.call('Item', sNum);
    shapes = slide.get('Shapes');
    const count = Number(shapes.get('Count') || 0);
    for (let si = 1; si <= count; si++) {
      let sh = null;
      let tf = null;
      let tr = null;
      try {
        sh = shapes.call('Item', si);
        if (Number(sh.get('HasTextFrame') || 0) === MSO_TRUE) {
          tf = sh.get('TextFrame');
          if (tf && Number(tf.get('HasText') || 0) === MSO_TRUE) {
            tr = tf.get('TextRange');
            const text = String(tr?.get('Text') ?? '');
            const name = String(sh.get('Name') || `Shape ${si}`);
            items.push({ shapeIndex: si, name, text });
          }
        }
      } catch {} finally {
        safeRelease(tr);
        safeRelease(tf);
        safeRelease(sh);
      }
    }
  } catch {} finally {
    safeRelease(shapes);
    safeRelease(slide);
    safeRelease(slides);
  }
  return { slide: sNum, items };
}

export function setSlideText(entry, slideNum, shapeIndex, newText, { cacheRoot } = {}) {
  const sNum = Math.max(1, Math.min(entry.slideCount || 1, Math.round(Number(slideNum) || 1)));
  const shIdx = Math.max(1, Math.round(Number(shapeIndex) || 1));
  const textVal = String(newText ?? '');
  let updated = false;
  let slides = null;
  let slide = null;
  let shapes = null;
  let target = null;
  let tf = null;
  let tr = null;
  try {
    slides = entry.pres.get('Slides');
    slide = slides.call('Item', sNum);
    shapes = slide.get('Shapes');
    const count = Number(shapes.get('Count') || 0);
    if (shIdx >= 1 && shIdx <= count) {
      const cand = shapes.call('Item', shIdx);
      if (Number(cand.get('HasTextFrame') || 0) === MSO_TRUE) {
        target = cand;
      } else {
        safeRelease(cand);
      }
    }
    if (!target) {
      for (let si = 1; si <= count; si++) {
        const cand = shapes.call('Item', si);
        if (Number(cand.get('HasTextFrame') || 0) === MSO_TRUE) {
          target = cand;
          break;
        }
        safeRelease(cand);
      }
    }
    if (target) {
      tf = target.get('TextFrame');
      tr = tf?.get('TextRange');
      if (tr) {
        tr.set('Text', textVal);
        try { entry.pres.call('Save'); } catch {}
        if (cacheRoot) {
          try {
            const dir = getDeckCacheDir(cacheRoot, entry.filePath);
            const pngPath = path.join(dir, `slide-${sNum}.png`);
            slide.call('Export', pngPath, 'PNG', 320, 180);
          } catch {}
        }
        if (entry.view) {
          try {
            const curPos = Number(entry.view.get('CurrentShowPosition') || 0);
            if (curPos === sNum) {
              try { entry.ssw?.call('Activate'); } catch {}
              entry.view.call('GotoSlide', sNum, MSO_TRUE);
            }
          } catch {}
        }
        if (entry.hwnd) invalidateWindow(entry.hwnd);
        updated = true;
      }
    }
  } catch {} finally {
    safeRelease(tr);
    safeRelease(tf);
    safeRelease(target);
    safeRelease(shapes);
    safeRelease(slide);
    safeRelease(slides);
  }
  return { updated, slide: sNum, shapeIndex: shIdx, text: textVal };
}

export function exportDeckThumbnails(entry, cacheRoot, { force = false } = {}) {
  const dir = getDeckCacheDir(cacheRoot, entry.filePath);
  const thumbs = [];
  let slides = null;
  try {
    slides = entry.pres.get('Slides');
    for (let i = 1; i <= entry.slideCount; i++) {
      const pngPath = path.join(dir, `slide-${i}.png`);
      if (force || !fs.existsSync(pngPath)) {
        let sl = null;
        try {
          sl = slides.call('Item', i);
          sl.call('Export', pngPath, 'PNG', 320, 180);
        } catch {} finally {
          safeRelease(sl);
        }
      }
      thumbs.push({ slide: i, path: pngPath, exists: fs.existsSync(pngPath) });
    }
  } catch {} finally {
    safeRelease(slides);
  }
  return { slideCount: entry.slideCount, cacheDir: dir, thumbs };
}

export function openNativeEdit(app, entry, slideNum) {
  if (!app || !entry?.pres) return { opened: false };
  const sNum = Math.max(1, Math.min(entry.slideCount || 1, Math.round(Number(slideNum) || 1)));
  let windows = null;
  let win = null;
  let view = null;
  try {
    try { app.set('Visible', MSO_TRUE); } catch {}
    windows = entry.pres.get('Windows');
    if (Number(windows?.get('Count') || 0) === 0) {
      const nw = entry.pres.call('NewWindow');
      safeRelease(nw);
    }
    win = windows.call('Item', 1);
    win.call('Activate');
    view = win.get('View');
    if (view && sNum >= 1 && sNum <= entry.slideCount) {
      view.call('GotoSlide', sNum);
    }
    return { opened: true, slide: sNum };
  } catch {
    return { opened: false, slide: sNum };
  } finally {
    safeRelease(view);
    safeRelease(win);
    safeRelease(windows);
  }
}
