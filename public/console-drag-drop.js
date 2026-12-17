/**
 * OneStage (壹舞台) — 滑鼠直接拖放中樞 (OS 檔案總管多檔拖入 ＋ 素材池⇄流程互拖 ＋ 拖入 PVW/PGM 載入)
 * 100% 透過既有 CommandBus (RUNDOWN_ADD / LIBRARY_ADD / DECK_LOAD_SLOT / LIBRARY_LOAD) 派發，與 AI 同源。
 */

import { inferCueTypeFromPath } from '/core/rundown-logic.mjs';

export const MIME_PANEL = 'application/x-onestage-panel';
export const MIME_CUE = 'application/x-onestage-cue';
export const MIME_LIB = 'application/x-onestage-lib';

function hasType(dt, mime) {
  if (!dt?.types) return false;
  return Array.from(dt.types).includes(mime);
}

function isOsFileDrag(dt) {
  if (!dt) return false;
  if (hasType(dt, MIME_PANEL) || hasType(dt, MIME_CUE) || hasType(dt, MIME_LIB)) return false;
  return hasType(dt, 'Files') || (dt.files && dt.files.length > 0);
}

function extractDroppedPaths(dt) {
  const files = Array.from(dt?.files || []);
  const out = [];
  for (const f of files) {
    const fp = String(window.onestage?.getPathForFile?.(f) || f?.path || '').trim();
    if (fp) out.push({ path: fp, name: f.name || fp.split(/[\\/]/).pop() || '未命名素材' });
  }
  return out;
}

export function createConsoleDragDrop({ getState, sendCmd, setStatusBanner }) {
  // 防止 Electron 視窗直接導向被拖入的檔案
  window.addEventListener('dragover', (ev) => {
    if (isOsFileDrag(ev.dataTransfer)) ev.preventDefault();
  });
  window.addEventListener('drop', (ev) => {
    if (isOsFileDrag(ev.dataTransfer)) ev.preventDefault();
  });

  function bindZone(el, { canAccept, onDrop }) {
    if (!el) return;
    el.addEventListener('dragover', (ev) => {
      if (hasType(ev.dataTransfer, MIME_PANEL)) return;
      if (!canAccept(ev.dataTransfer)) return;
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
      el.classList.add('is-file-drop-target');
    });
    el.addEventListener('dragleave', (ev) => {
      if (!el.contains(ev.relatedTarget)) el.classList.remove('is-file-drop-target');
    });
    el.addEventListener('drop', async (ev) => {
      el.classList.remove('is-file-drop-target');
      if (hasType(ev.dataTransfer, MIME_PANEL)) return;
      if (!canAccept(ev.dataTransfer)) return;
      ev.preventDefault();
      await onDrop(ev);
    });
  }

  // 1. 課程流程區：接受 OS 多檔拖入 ＋ 素材池卡片拖入
  const rundownPanel = document.querySelector('[data-layout-panel="rundown"]');
  bindZone(rundownPanel, {
    canAccept: (dt) => isOsFileDrag(dt) || hasType(dt, MIME_LIB),
    onDrop: async (ev) => {
      const dt = ev.dataTransfer;
      if (hasType(dt, MIME_LIB)) {
        const libId = dt.getData(MIME_LIB);
        const item = (getState?.()?.library || []).find((it) => it.id === libId);
        if (!item) return;
        const res = await sendCmd({
          cmd: 'RUNDOWN_ADD',
          type: item.type,
          title: item.title,
          source: item.source,
          meta: item.meta || {}
        });
        if (res?.ok) setStatusBanner?.(`➕ 已從素材庫拖入流程：「${item.title}」`);
        return;
      }
      const files = extractDroppedPaths(dt);
      let added = 0;
      for (const f of files) {
        const type = inferCueTypeFromPath(f.path);
        const res = await sendCmd({ cmd: 'RUNDOWN_ADD', type, title: f.name, source: f.path });
        if (res?.ok) added++;
      }
      if (added > 0) setStatusBanner?.(`📂 已拖入 ${added} 個檔案至課程流程`);
    }
  });

  // 2. 永久素材庫（素材池）：接受 OS 多檔拖入 ＋ 課程流程卡片拖入
  const libPane = document.getElementById('tab-library');
  bindZone(libPane, {
    canAccept: (dt) => isOsFileDrag(dt) || hasType(dt, MIME_CUE),
    onDrop: async (ev) => {
      const dt = ev.dataTransfer;
      if (hasType(dt, MIME_CUE)) {
        const cueId = dt.getData(MIME_CUE);
        const cue = (getState?.()?.rundown || []).find((c) => c.id === cueId);
        if (!cue) return;
        const res = await sendCmd({
          cmd: 'LIBRARY_ADD',
          type: cue.type,
          title: cue.title,
          source: cue.source,
          meta: cue.meta || {}
        });
        if (res?.ok) setStatusBanner?.(`⭐ 已從流程拖入永久素材庫：「${cue.title}」`);
        return;
      }
      const files = extractDroppedPaths(dt);
      let imported = 0;
      for (const f of files) {
        const type = inferCueTypeFromPath(f.path);
        const res = await sendCmd({ cmd: 'LIBRARY_ADD', type, title: f.name, source: f.path });
        if (res?.ok) imported++;
      }
      if (imported > 0) setStatusBanner?.(`📚 已匯入 ${imported} 個檔案至永久素材庫`);
    }
  });

  // 3. PVW / PGM 監視器：接受流程卡片、素材池卡片或單一電腦檔案直接載入
  for (const slot of ['pvw', 'pgm']) {
    const screenEl = document.getElementById(`${slot}-screen`);
    bindZone(screenEl, {
      canAccept: (dt) => hasType(dt, MIME_CUE) || hasType(dt, MIME_LIB) || isOsFileDrag(dt),
      onDrop: async (ev) => {
        const dt = ev.dataTransfer;
        if (hasType(dt, MIME_CUE)) {
          const cueId = dt.getData(MIME_CUE);
          if (cueId) await sendCmd({ cmd: 'DECK_LOAD_SLOT', slot, cueId });
          return;
        }
        if (hasType(dt, MIME_LIB)) {
          const libraryId = dt.getData(MIME_LIB);
          if (libraryId) await sendCmd({ cmd: 'LIBRARY_LOAD', slot, libraryId });
          return;
        }
        const files = extractDroppedPaths(dt);
        if (files.length > 0) {
          const f = files[0];
          const type = inferCueTypeFromPath(f.path);
          const addRes = await sendCmd({ cmd: 'RUNDOWN_ADD', type, title: f.name, source: f.path });
          const cueId = addRes?.result?.item?.id;
          if (cueId) await sendCmd({ cmd: 'DECK_LOAD_SLOT', slot, cueId });
        }
      }
    });
  }
}
