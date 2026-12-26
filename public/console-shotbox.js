/**
 * OneStage (壹舞台) — 主控台「常用」6 格快捷盤（滑鼠拖入流程/素材、右鍵/×移除）＋ 永久素材庫控制器
 */

import {
  SHOTBOX_VISUAL_PAD_ORDER,
  LIBRARY_CATEGORIES,
  resolvePadShortcutFromKeyEvent,
  resolveShotboxSlotItem,
  filterLibraryItems,
  getLibraryTypeBadge,
  computeShotboxPadStatus
} from '/core/shotbox-logic.mjs';
import { initLibraryToolbarExtras, appendLibraryExtraOps, renderCloudLibraryCards } from './console-library-tools.js';
import { svgIcon, setIconText, stripLeadingEmoji, MEDIA_ICON_NAME } from './console-icons.js';

const MIME_PANEL = 'application/x-onestage-panel';
const MIME_CUE = 'application/x-onestage-cue';
const MIME_LIB = 'application/x-onestage-lib';

function hasDragType(dt, mime) {
  return Boolean(dt?.types && Array.from(dt.types).includes(mime));
}

function isOsFileDrag(dt) {
  if (!dt) return false;
  if (hasDragType(dt, MIME_PANEL) || hasDragType(dt, MIME_CUE) || hasDragType(dt, MIME_LIB)) return false;
  return hasDragType(dt, 'Files') || (dt.files && dt.files.length > 0);
}

function inferTypeByPath(filePath) {
  const lower = String(filePath || '').toLowerCase();
  if (/\.(pptx?|pptm|ppsx)$/i.test(lower)) return 'ppt';
  if (/\.pdf$/i.test(lower)) return 'pdf';
  if (/\.(docx?)$/i.test(lower)) return 'word';
  if (/\.(mp3|wav|m4a|ogg)$/i.test(lower)) return 'audio';
  if (/\.(png|jpe?g|webp|svg)$/i.test(lower)) return 'image';
  return 'video';
}

export function createConsoleShotbox({ getState, sendCmd, setStatusBanner, promptRename, mediaUrlFor }) {
  const padGrid = document.getElementById('shotbox-grid');
  const shotboxPanel = padGrid?.closest('.shotbox-panel');
  let pgmWarnEl = shotboxPanel?.querySelector('.shotbox-pgm-warn');
  if (shotboxPanel && !pgmWarnEl) {
    pgmWarnEl = document.createElement('div');
    pgmWarnEl.className = 'shotbox-pgm-warn';
    setIconText(pgmWarnEl, 'alert-triangle', ' 直上模式：點擊立即輸出到舞台');
    pgmWarnEl.hidden = true;
    padGrid.parentElement.insertBefore(pgmWarnEl, padGrid);
  }
  const modePvwBtn = document.getElementById('btn-shotbox-mode-pvw');
  const modePgmBtn = document.getElementById('btn-shotbox-mode-pgm');
  const bgAudioBar = document.getElementById('shotbox-bg-audio');
  const bgAudioTitle = document.getElementById('shotbox-bg-title');
  const bgAudioStopBtn = document.getElementById('btn-bg-audio-stop');

  const libFilterRow = document.getElementById('lib-filter-row');
  const libSearchInput = document.getElementById('inp-lib-search');
  const libGrid = document.getElementById('library-grid');
  const btnLibImport = document.getElementById('btn-lib-import');

  let activeCat = 'all';
  let searchQuery = '';

  function renderFilterPills() {
    if (!libFilterRow) return;
    libFilterRow.innerHTML = '';
    for (const cat of LIBRARY_CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn btn-sm pill-btn ${activeCat === cat.id ? 'btn-dark' : ''}`;
      setIconText(btn, MEDIA_ICON_NAME[cat.id] || 'layout-grid', stripLeadingEmoji(cat.label));
      btn.onclick = () => {
        activeCat = cat.id;
        renderFilterPills();
        renderLibraryList(getState());
      };
      libFilterRow.appendChild(btn);
    }
  }

  function renderShotboxPads(state) {
    if (!padGrid || !state) return;
    const cfg = state.shotbox || { triggerMode: 'pvw', pads: {} };
    const isDirectPgm = cfg.triggerMode === 'pgm';
    modePvwBtn?.classList.toggle('btn-active-green', !isDirectPgm);
    modePgmBtn?.classList.toggle('btn-active-red', isDirectPgm);
    shotboxPanel?.classList.toggle('is-direct-pgm', isDirectPgm);
    if (pgmWarnEl) pgmWarnEl.hidden = !isDirectPgm;

    if (bgAudioBar) {
      const playing = Boolean(state.bgAudio?.playing);
      bgAudioBar.hidden = !playing;
      if (bgAudioTitle) setIconText(bgAudioTitle, 'music', `背景音: ${state.bgAudio?.title || ''}`);
    }

    padGrid.innerHTML = '';
    for (const padId of SHOTBOX_VISUAL_PAD_ORDER) {
      const slot = cfg.pads?.[padId] || cfg.pads?.[String(padId)] || null;
      const item = resolveShotboxSlotItem(slot, state.library);
      const status = computeShotboxPadStatus({ item, state });
      const badge = item ? getLibraryTypeBadge(item.type) : null;

      const btn = document.createElement('div');
      btn.className = `shot-pad status-${status}`;
      btn.dataset.padId = String(padId);
      btn.setAttribute('role', 'button');
      btn.setAttribute('tabindex', '0');
      btn.title = item ? `${item.title}（點擊觸發；右鍵或按 × 移除；拖入可覆蓋）` : '直接從流程或素材庫拖曳項目至此格';

      const topRow = document.createElement('div');
      topRow.className = 'pad-top';

      if (item) {
        const padOps = document.createElement('span');
        padOps.className = 'pad-ops';

        const ren = document.createElement('button');
        ren.type = 'button';
        ren.className = 'pad-rename';
        setIconText(ren, 'pencil', '', { ariaLabel: `修改常用格 ${padId} 名稱` });
        ren.title = '修改此格常用短名（留空恢復原名，不動原檔名）';
        ren.onclick = async (ev) => {
          ev.stopPropagation();
          const current = slot.customLabel || item.title;
          const nextLabel = await promptRename?.({
            heading: `修改常用格 ${padId} 名稱`,
            value: current,
            hint: '僅修改此常用格顯示短名（留空恢復原名，不動原始檔名）',
            allowEmpty: true
          });
          if (nextLabel === null) return;
          const res = await sendCmd({ cmd: 'SHOTBOX_RENAME', padId, customLabel: nextLabel });
          if (res?.ok) {
            setStatusBanner?.(nextLabel ? `常用格 ${padId} 已改名為「${nextLabel}」` : `常用格 ${padId} 已恢復原名`);
          }
        };

        const clr = document.createElement('button');
        clr.type = 'button';
        clr.className = 'pad-clear';
        setIconText(clr, 'x', '', { ariaLabel: `移除常用格 ${padId}` });
        clr.title = '移除此格常用';
        clr.onclick = (ev) => {
          ev.stopPropagation();
          sendCmd({ cmd: 'SHOTBOX_ASSIGN', padId, libraryId: '' });
          setStatusBanner?.(`已移除常用格 ${padId}`);
        };
        padOps.append(ren, clr);
        topRow.appendChild(padOps);
      }

      const body = document.createElement('div');
      if (item) {
        body.className = 'pad-label';
        setIconText(body, MEDIA_ICON_NAME[item.type] || 'layers', slot.customLabel || item.title);
      } else {
        body.className = 'pad-empty-wrap';
        body.append(svgIcon('plus'), Object.assign(document.createElement('span'), { className: 'pad-empty-idx', textContent: String(padId) }));
      }

      if (item) {
        btn.append(topRow, body);
      } else {
        btn.append(body);
      }
      btn.onclick = () => {
        if (item) sendCmd({ cmd: 'SHOTBOX_TRIGGER', padId });
      };
      btn.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        if (!item) return;
        sendCmd({ cmd: 'SHOTBOX_ASSIGN', padId, libraryId: '' });
        setStatusBanner?.(`🗑️ 已移除常用格 ${padId}`);
      });

      btn.addEventListener('dragover', (ev) => {
        const dt = ev.dataTransfer;
        if (hasDragType(dt, MIME_PANEL)) return;
        if (!hasDragType(dt, MIME_CUE) && !hasDragType(dt, MIME_LIB) && !isOsFileDrag(dt)) return;
        ev.preventDefault();
        if (dt) dt.dropEffect = 'copy';
        btn.classList.add('is-drop-over');
      });
      btn.addEventListener('dragleave', (ev) => {
        if (!btn.contains(ev.relatedTarget)) btn.classList.remove('is-drop-over');
      });
      btn.addEventListener('drop', async (ev) => {
        btn.classList.remove('is-drop-over');
        const dt = ev.dataTransfer;
        if (hasDragType(dt, MIME_PANEL)) return;
        if (!hasDragType(dt, MIME_CUE) && !hasDragType(dt, MIME_LIB) && !isOsFileDrag(dt)) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (hasDragType(dt, MIME_CUE)) {
          const cueId = dt.getData(MIME_CUE);
          if (!cueId) return;
          const cue = (getState()?.rundown || []).find((c) => c.id === cueId);
          const res = await sendCmd({ cmd: 'SHOTBOX_ASSIGN', padId, cueId });
          if (res?.ok && cue) setStatusBanner?.(`⭐ 已將流程「${cue.title}」放入常用格 ${padId}`);
          return;
        }
        if (hasDragType(dt, MIME_LIB)) {
          const libraryId = dt.getData(MIME_LIB);
          if (!libraryId) return;
          const lib = (getState()?.library || []).find((it) => it.id === libraryId);
          const res = await sendCmd({ cmd: 'SHOTBOX_ASSIGN', padId, libraryId });
          if (res?.ok && lib) setStatusBanner?.(`⭐ 已將素材「${lib.title}」放入常用格 ${padId}`);
          return;
        }
        const files = Array.from(dt?.files || []);
        if (files.length > 0) {
          const f = files[0];
          const fp = String(window.onestage?.getPathForFile?.(f) || f?.path || '').trim();
          if (!fp) return;
          const title = f.name || fp.split(/[\\/]/).pop() || '未命名素材';
          const addRes = await sendCmd({ cmd: 'LIBRARY_ADD', type: inferTypeByPath(fp), title, source: fp });
          const newLibId = addRes?.result?.item?.id;
          if (newLibId) {
            await sendCmd({ cmd: 'SHOTBOX_ASSIGN', padId, libraryId: newLibId });
            setStatusBanner?.(`⭐ 已匯入「${title}」並放入常用格 ${padId}`);
          }
        }
      });

      padGrid.appendChild(btn);
    }
  }

  function renderLibraryList(state) {
    if (!libGrid || !state) return;
    const filtered = filterLibraryItems(state.library || [], activeCat, searchQuery);
    libGrid.innerHTML = '';
    const hasCloudPending = (state.cloudLibrary || []).some((c) => !c.downloaded);

    if (filtered.length === 0 && !hasCloudPending) {
      const empty = document.createElement('div');
      empty.className = 'lib-empty';
      empty.textContent = '尚無符合條件的永久素材，可點擊右側「＋ 匯入」或「＋ 網址」加入常用素材。';
      libGrid.appendChild(empty);
      return;
    }

    for (const item of filtered) {
      const badge = getLibraryTypeBadge(item.type);
      const status = computeShotboxPadStatus({ item, state });

      const card = document.createElement('div');
      card.className = `lib-card status-${status}`;
      card.draggable = true;
      card.dataset.libraryId = item.id;
      card.title = '可拖曳至「常用」、「課程流程」或 PVW/PGM 監視器';
      card.addEventListener('dragstart', (ev) => {
        if (ev.dataTransfer) {
          ev.dataTransfer.effectAllowed = 'copy';
          ev.dataTransfer.setData('application/x-onestage-lib', item.id);
          ev.dataTransfer.setData('text/plain', item.id);
        }
      });

      const cardRow = document.createElement('div');
      cardRow.className = 'lib-card-row';

      const thumb = document.createElement('div');
      thumb.className = 'lib-thumb';
      if (item.type === 'image' && mediaUrlFor && item.source) {
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.alt = '';
        img.src = mediaUrlFor(item.source);
        img.onerror = () => { thumb.replaceChildren(svgIcon(MEDIA_ICON_NAME[item.type] || 'image')); };
        thumb.appendChild(img);
      } else {
        thumb.appendChild(svgIcon(MEDIA_ICON_NAME[item.type] || 'file-text'));
      }

      const metaCol = document.createElement('div');
      metaCol.className = 'lib-meta-col';

      const info = document.createElement('div');
      info.className = 'lib-info';
      const tag = document.createElement('span');
      tag.className = 'cue-type';
      tag.dataset.type = item.type;
      tag.textContent = badge.short;

      const name = document.createElement('span');
      name.className = 'lib-title';
      name.textContent = item.title;
      name.title = item.fileName || item.source;
      info.append(tag, name);

      const ops = document.createElement('div');
      ops.className = 'lib-ops';

      if (item.type === 'audio') {
        const bPlay = document.createElement('button');
        bPlay.type = 'button';
        bPlay.className = `btn btn-sm ${status === 'bg-audio-on' ? 'btn-active-green' : 'btn-dark'}`;
        setIconText(bPlay, status === 'bg-audio-on' ? 'square' : 'music', status === 'bg-audio-on' ? '停止背景音' : '純播背景音');
        bPlay.onclick = () => sendCmd({ cmd: 'LIBRARY_LOAD', libraryId: item.id, slot: 'pgm' });
        ops.appendChild(bPlay);
      } else {
        const bPvw = document.createElement('button');
        bPvw.type = 'button';
        bPvw.className = 'btn btn-sm btn-lib-pvw';
        bPvw.textContent = '預監';
        bPvw.onclick = () => sendCmd({ cmd: 'LIBRARY_LOAD', libraryId: item.id, slot: 'pvw' });

        const bPgm = document.createElement('button');
        bPgm.type = 'button';
        bPgm.className = 'btn btn-sm btn-dark';
        bPgm.textContent = '播出';
        bPgm.onclick = () => sendCmd({ cmd: 'LIBRARY_LOAD', libraryId: item.id, slot: 'pgm' });
        ops.append(bPvw, bPgm);
      }

      const bRen = document.createElement('button');
      bRen.type = 'button';
      bRen.className = 'btn btn-sm btn-prep-only';
      setIconText(bRen, 'pencil', '', { ariaLabel: '修改素材顯示名稱' });
      bRen.title = '修改顯示名稱（不動電腦原始檔名）';
      bRen.onclick = async () => {
        const nextTitle = await promptRename?.({ heading: '修改素材顯示名稱', value: item.title });
        if (nextTitle === null || nextTitle === item.title) return;
        const res = await sendCmd({ cmd: 'LIBRARY_RENAME', libraryId: item.id, title: nextTitle });
        if (res?.ok) setStatusBanner?.(`素材已改名為「${nextTitle}」（原檔名不變）`);
      };

      const bDel = document.createElement('button');
      bDel.type = 'button';
      bDel.className = 'btn btn-sm btn-prep-only';
      setIconText(bDel, 'trash', '', { ariaLabel: '從永久素材庫移除' });
      bDel.title = '從永久素材庫移除';
      bDel.onclick = () => sendCmd({ cmd: 'LIBRARY_REMOVE', libraryId: item.id });

      ops.append(bRen, bDel);
      appendLibraryExtraOps({ item, ops, sendCmd, setStatusBanner });
      metaCol.append(info, ops);
      cardRow.append(thumb, metaCol);
      card.append(cardRow);
      libGrid.appendChild(card);
    }
    renderCloudLibraryCards({ state, libGrid, activeFilter: activeCat, searchQuery, sendCmd, setStatusBanner });
  }

  modePvwBtn && (modePvwBtn.onclick = () => sendCmd({ cmd: 'SHOTBOX_MODE', triggerMode: 'pvw' }));
  modePgmBtn && (modePgmBtn.onclick = () => sendCmd({ cmd: 'SHOTBOX_MODE', triggerMode: 'pgm' }));
  bgAudioStopBtn && (bgAudioStopBtn.onclick = () => sendCmd({ cmd: 'BG_AUDIO_STOP' }));

  libSearchInput?.addEventListener('input', () => {
    searchQuery = libSearchInput.value;
    renderLibraryList(getState());
  });

  btnLibImport &&
    (btnLibImport.onclick = async () => {
      const fp = await window.onestage.pickFile('library', 'library');
      if (!fp) return;
      const name = fp.split(/[\\/]/).pop() || '未命名素材';
      await sendCmd({ cmd: 'LIBRARY_ADD', type: inferTypeByPath(fp), title: name, source: fp });
    });

  window.addEventListener('keydown', (ev) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const padId = resolvePadShortcutFromKeyEvent(ev);
    if (!padId) return;
    const st = getState();
    const slot = st?.shotbox?.pads?.[padId] || st?.shotbox?.pads?.[String(padId)];
    if (resolveShotboxSlotItem(slot, st?.library)) {
      ev.preventDefault();
      sendCmd({ cmd: 'SHOTBOX_TRIGGER', padId });
    }
  });

  renderFilterPills();
  initLibraryToolbarExtras({ sendCmd, setStatusBanner, onAdminChanged: () => renderLibraryList(getState()) });

  return {
    render(state) {
      renderShotboxPads(state);
      renderLibraryList(state);
    }
  };
}
