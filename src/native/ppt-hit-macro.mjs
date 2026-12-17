/**
 * OneStage (壹舞台) — 原生 PowerPoint COM 互動物件命中檢測與 VBA 巨集執行器
 * - 涵蓋 Slide.Shapes（含 msoGroup 群組遞迴）、Inline Hyperlinks、CustomLayout、SlideMaster
 * - 命中 ppActionRunMacro (8) 時以 "${pres.Name}!${macroName}" 直接執行，絕不誤觸翻頁
 * - 支援 Clock 巨集翻頁自動同步 TimerCallback 與關檔前安全停止計時器
 */

import { clickWindowAtNormalized, invalidateWindow } from './win32.mjs';

const MSO_TRUE = -1;

function safeRelease(obj) {
  try { obj?.release?.(); } catch {}
}

export function getSlideDimensions(pres) {
  let width = 960;
  let height = 540;
  let ps = null;
  try {
    ps = pres.get('PageSetup');
    const w = Number(ps.get('SlideWidth') || 0);
    const h = Number(ps.get('SlideHeight') || 0);
    if (w > 0 && h > 0) {
      width = w;
      height = h;
    }
  } catch {} finally {
    safeRelease(ps);
  }
  return { width, height };
}

function resolveHyperlinkSlideIndex(pres, slideCount, subAddress) {
  const raw = String(subAddress || '').trim();
  if (!raw) return 0;
  const parts = raw.split(',');
  if (parts.length >= 2) {
    const sid = Number.parseInt(parts[0].trim(), 10);
    if (Number.isFinite(sid) && sid > 0) {
      let slides = null;
      let found = null;
      try {
        slides = pres.get('Slides');
        found = slides.call('FindBySlideID', sid);
        if (found) {
          const idx = Number(found.get('SlideIndex') || 0);
          if (idx >= 1 && idx <= slideCount) return idx;
        }
      } catch {} finally {
        safeRelease(found);
        safeRelease(slides);
      }
    }
    const sidx = Number.parseInt(parts[1].trim(), 10);
    if (Number.isFinite(sidx) && sidx >= 1 && sidx <= slideCount) return sidx;
  }
  const direct = Number.parseInt(raw, 10);
  if (Number.isFinite(direct) && direct >= 1 && direct <= slideCount) return direct;
  const m = /(\d+)/.exec(raw);
  if (m) {
    const n = Number.parseInt(m[1], 10);
    if (n >= 1 && n <= slideCount) return n;
  }
  return 0;
}

function collectTriggerShapeIds(slide) {
  const ids = new Set();
  let tl = null;
  let iseqs = null;
  try {
    tl = slide.get('TimeLine');
    iseqs = tl?.get('InteractiveSequences');
    const seqCount = Number(iseqs?.get('Count') || 0);
    for (let si = 1; si <= seqCount; si++) {
      let seq = null;
      try {
        seq = iseqs.call('Item', si);
        const effCount = Number(seq?.get('Count') || 0);
        for (let ei = 1; ei <= effCount; ei++) {
          let eff = null;
          let timing = null;
          let tSh = null;
          try {
            eff = seq.call('Item', ei);
            timing = eff?.get('Timing');
            tSh = timing?.get('TriggerShape');
            if (tSh) ids.add(Number(tSh.get('Id') || 0));
          } catch {} finally {
            safeRelease(tSh);
            safeRelease(timing);
            safeRelease(eff);
          }
        }
      } catch {} finally {
        safeRelease(seq);
      }
    }
  } catch {} finally {
    safeRelease(iseqs);
    safeRelease(tl);
  }
  return ids;
}

function testShapeInteractive(sh, ptX, ptY, triggerIds) {
  if (!sh) return null;
  try {
    if (Number(sh.get('Visible')) === 0) return null;
  } catch {}

  let shType = 0;
  try { shType = Number(sh.get('Type') || 0); } catch {}
  if (shType === 6) {
    let gItems = null;
    try {
      gItems = sh.get('GroupItems');
      const gCount = Number(gItems?.get('Count') || 0);
      for (let gi = gCount; gi >= 1; gi--) {
        let sub = null;
        try {
          sub = gItems.call('Item', gi);
          const subHit = testShapeInteractive(sub, ptX, ptY, triggerIds);
          if (subHit) return subHit;
        } finally {
          safeRelease(sub);
        }
      }
    } catch {} finally {
      safeRelease(gItems);
    }
  }

  let left = 0, top = 0, width = 0, height = 0;
  try {
    left = Number(sh.get('Left') || 0);
    top = Number(sh.get('Top') || 0);
    width = Number(sh.get('Width') || 0);
    height = Number(sh.get('Height') || 0);
  } catch {
    return null;
  }
  if (width <= 0 || height <= 0) return null;
  if (ptX < left || ptX > left + width || ptY < top || ptY > top + height) return null;

  let actSettings = null;
  let act = null;
  try {
    actSettings = sh.get('ActionSettings');
    act = actSettings?.call('Item', 1); // ppMouseClick = 1
    if (act) {
      const code = Number(act.get('Action') || 0);
      if (code === 1) return { hit: true, kind: 'action_next' };
      if (code === 2 || code === 5) return { hit: true, kind: 'action_prev' };
      if (code === 3) return { hit: true, kind: 'action_first' };
      if (code === 4) return { hit: true, kind: 'action_last' };
      if (code === 7) {
        let hl = null;
        try {
          hl = act.get('Hyperlink');
          const subAddress = String(hl?.get('SubAddress') || '');
          const address = String(hl?.get('Address') || '');
          if (subAddress.trim() || address.trim()) {
            return { hit: true, kind: 'hyperlink', subAddress, address };
          }
        } finally {
          safeRelease(hl);
        }
      }
      if (code === 8) {
        const macroName = String(act.get('Run') || '').trim();
        if (macroName) return { hit: true, kind: 'run_macro', macroName };
        return { hit: true, kind: 'window_click', reason: 'action_macro' };
      }
      if (code === 11 || code === 12) {
        return { hit: true, kind: 'window_click', reason: 'action_play' };
      }
    }
  } catch {} finally {
    safeRelease(act);
    safeRelease(actSettings);
  }

  try {
    if (triggerIds && triggerIds.has(Number(sh.get('Id') || -1))) {
      return { hit: true, kind: 'window_click', reason: 'trigger_shape' };
    }
  } catch {}

  if (shType === 16) return { hit: true, kind: 'window_click', reason: 'media_shape' };
  return null;
}

function scanShapesCollection(shapesCol, ptX, ptY, triggerIds) {
  if (!shapesCol) return null;
  const count = Number(shapesCol.get('Count') || 0);
  for (let i = count; i >= 1; i--) {
    let sh = null;
    try {
      sh = shapesCol.call('Item', i);
      const hit = testShapeInteractive(sh, ptX, ptY, triggerIds);
      if (hit) return hit;
    } catch {} finally {
      safeRelease(sh);
    }
  }
  return null;
}

export function findSlideInteractiveTarget(pres, slide, ptX, ptY) {
  if (!slide) return { hit: false, kind: 'blank' };
  const triggerIds = collectTriggerShapeIds(slide);

  let shapes = null;
  try {
    shapes = slide.get('Shapes');
    const hit = scanShapesCollection(shapes, ptX, ptY, triggerIds);
    if (hit) return hit;
  } catch {} finally {
    safeRelease(shapes);
  }

  let layout = null;
  let layoutShapes = null;
  try {
    layout = slide.get('CustomLayout');
    layoutShapes = layout?.get('Shapes');
    const hit = scanShapesCollection(layoutShapes, ptX, ptY, null);
    if (hit) return hit;
  } catch {} finally {
    safeRelease(layoutShapes);
    safeRelease(layout);
  }

  let master = null;
  let masterShapes = null;
  try {
    master = pres.get('SlideMaster');
    masterShapes = master?.get('Shapes');
    const hit = scanShapesCollection(masterShapes, ptX, ptY, null);
    if (hit) return hit;
  } catch {} finally {
    safeRelease(masterShapes);
    safeRelease(master);
  }

  return { hit: false, kind: 'blank' };
}

export function invokeDeckMacro(app, entry, macroName) {
  if (!app || !entry?.pres || !macroName) return false;
  let presName = '';
  try { presName = String(entry.pres.get('Name') || ''); } catch { return false; }
  if (!presName) return false;

  const macroRef = `${presName}!${macroName.trim()}`;
  let ok = false;
  try {
    app.call('Run', macroRef);
    entry.macroActive = true;
    ok = true;
  } catch {
    try {
      app.call('Run', macroName.trim());
      entry.macroActive = true;
      ok = true;
    } catch {
      ok = false;
    }
  }

  if (ok && /clock/i.test(macroName)) {
    try { app.call('Run', `${presName}!Module1.TimerCallback`); } catch {}
  }
  if (ok && entry.hwnd) {
    invalidateWindow(entry.hwnd);
  }
  return ok;
}

export function refreshActiveClockMacro(app, entry) {
  if (!app || !entry?.pres || !entry.macroActive) return;
  try {
    const presName = String(entry.pres.get('Name') || '');
    if (presName) app.call('Run', `${presName}!Module1.TimerCallback`);
  } catch {}
}

export function stopDeckMacros(app, entry) {
  if (!app || !entry?.pres) return;
  let presName = '';
  try { presName = String(entry.pres.get('Name') || ''); } catch { return; }
  if (!presName) return;
  for (const name of ['StopClockForCurrentPresentation', 'StopAllTimers']) {
    try { app.call('Run', `${presName}!${name}`); } catch {}
  }
  entry.macroActive = false;
}

export function handlePptClick({ app, entry, normX, normY, curSlide }) {
  const { width: slideW, height: slideH } = getSlideDimensions(entry.pres);
  const ptX = Math.max(0, Math.min(1, Number(normX) || 0)) * slideW;
  const ptY = Math.max(0, Math.min(1, Number(normY) || 0)) * slideH;

  let slides = null;
  let slideObj = null;
  let hit = { hit: false, kind: 'blank' };
  try {
    slides = entry.pres.get('Slides');
    if (curSlide >= 1 && curSlide <= entry.slideCount) {
      slideObj = slides.call('Item', curSlide);
      hit = findSlideInteractiveTarget(entry.pres, slideObj, ptX, ptY);
    }
  } catch {} finally {
    safeRelease(slideObj);
    safeRelease(slides);
  }

  if (!hit.hit) {
    return { hit: false, kind: 'blank', macroName: '' };
  }

  let jumpedSlide = 0;
  if (hit.kind === 'action_next' && curSlide < entry.slideCount) jumpedSlide = curSlide + 1;
  else if (hit.kind === 'action_prev' && curSlide > 1) jumpedSlide = curSlide - 1;
  else if (hit.kind === 'action_first') jumpedSlide = 1;
  else if (hit.kind === 'action_last') jumpedSlide = entry.slideCount;
  else if (hit.kind === 'hyperlink') {
    jumpedSlide = resolveHyperlinkSlideIndex(entry.pres, entry.slideCount, hit.subAddress);
  }

  if (jumpedSlide >= 1) {
    try { entry.ssw.call('Activate'); } catch {}
    try { entry.view.call('GotoSlide', jumpedSlide, MSO_TRUE); } catch {}
    refreshActiveClockMacro(app, entry);
    return { hit: true, kind: hit.kind, targetSlide: jumpedSlide, macroName: '' };
  }

  if (hit.kind === 'run_macro') {
    const ok = invokeDeckMacro(app, entry, hit.macroName);
    return { hit: ok, kind: 'run_macro', macroName: hit.macroName, targetSlide: curSlide };
  }

  if (hit.kind === 'window_click') {
    try { entry.ssw.call('Activate'); } catch {}
    clickWindowAtNormalized(entry.hwnd, normX, normY, slideW, slideH);
    invalidateWindow(entry.hwnd);
    return { hit: true, kind: 'window_click', reason: hit.reason || '', targetSlide: curSlide, macroName: '' };
  }

  return { hit: false, kind: hit.kind || 'blank', macroName: '' };
}
