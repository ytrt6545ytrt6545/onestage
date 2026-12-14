/**
 * OneStage (壹舞台) — 主控台 6-Pad Shotbox 快捷盤 ＋ 永久素材庫渲染與 Ctrl+1~6 快捷鍵控制器
 */

import {
  SHOTBOX_PAD_IDS,
  SHOTBOX_VISUAL_PAD_ORDER,
  LIBRARY_CATEGORIES,
  getPadShortcutLabel,
  resolvePadShortcutFromKeyEvent,
  filterLibraryItems,
  getLibraryTypeBadge,
  computeShotboxPadStatus
} from '/core/shotbox-logic.mjs';

function inferTypeByPath(filePath) {
  const lower = String(filePath || '').toLowerCase();
  if (/\.(pptx?|pptm|ppsx)$/i.test(lower)) return 'ppt';
  if (/\.pdf$/i.test(lower)) return 'pdf';
  if (/\.(docx?)$/i.test(lower)) return 'word';
  if (/\.(mp3|wav|m4a|ogg)$/i.test(lower)) return 'audio';
  if (/\.(png|jpe?g|webp|svg)$/i.test(lower)) return 'image';
  return 'video';
}

export function createConsoleShotbox({ getState, sendCmd }) {
  const padGrid = document.getElementById('shotbox-grid');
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
      btn.textContent = cat.label;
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
    modePvwBtn?.classList.toggle('btn-active-green', cfg.triggerMode !== 'pgm');
    modePgmBtn?.classList.toggle('btn-active-red', cfg.triggerMode === 'pgm');

    if (bgAudioBar) {
      const playing = Boolean(state.bgAudio?.playing);
      bgAudioBar.hidden = !playing;
      if (bgAudioTitle) bgAudioTitle.textContent = `🎵 背景音: ${state.bgAudio?.title || ''}`;
    }

    padGrid.innerHTML = '';
    for (const padId of SHOTBOX_VISUAL_PAD_ORDER) {
      const slot = cfg.pads?.[padId] || cfg.pads?.[String(padId)] || null;
      const item = slot ? (state.library || []).find((it) => it.id === slot.libraryId) || null : null;
      const status = computeShotboxPadStatus({ item, state });
      const badge = item ? getLibraryTypeBadge(item.type) : null;

      const btn = document.createElement('div');
      btn.className = `shot-pad status-${status}`;
      btn.dataset.padId = String(padId);
      btn.setAttribute('role', 'button');
      btn.setAttribute('tabindex', '0');

      const topRow = document.createElement('div');
      topRow.className = 'pad-top';

      const keyTag = document.createElement('span');
      keyTag.className = 'pad-hotkey';
      keyTag.textContent = getPadShortcutLabel(padId);
      topRow.appendChild(keyTag);

      if (item) {
        const clr = document.createElement('button');
        clr.type = 'button';
        clr.className = 'pad-clear';
        clr.textContent = '×';
        clr.title = '清除此格綁定';
        clr.onclick = (ev) => {
          ev.stopPropagation();
          sendCmd({ cmd: 'SHOTBOX_ASSIGN', padId, libraryId: '' });
        };
        topRow.appendChild(clr);
      }

      const body = document.createElement('div');
      body.className = 'pad-label';
      body.textContent = item
        ? `${badge?.icon || ''} ${slot.customLabel || item.title}`
        : '未綁定素材';

      btn.append(topRow, body);
      btn.onclick = () => {
        if (item) sendCmd({ cmd: 'SHOTBOX_TRIGGER', padId });
      };
      padGrid.appendChild(btn);
    }
  }

  function renderLibraryList(state) {
    if (!libGrid || !state) return;
    const filtered = filterLibraryItems(state.library || [], activeCat, searchQuery);
    libGrid.innerHTML = '';

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'lib-empty';
      empty.textContent = '尚無符合條件的永久素材，可點擊右側「＋ 匯入永久素材」加入常用圖卡、音檔或講義。';
      libGrid.appendChild(empty);
      return;
    }

    for (const item of filtered) {
      const badge = getLibraryTypeBadge(item.type);
      const status = computeShotboxPadStatus({ item, state });

      const card = document.createElement('div');
      card.className = `lib-card status-${status}`;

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
        bPlay.textContent = status === 'bg-audio-on' ? '■ 停止背景音' : '🎵 純播背景音';
        bPlay.onclick = () => sendCmd({ cmd: 'LIBRARY_LOAD', libraryId: item.id, slot: 'pgm' });
        ops.appendChild(bPlay);
      } else {
        const bPvw = document.createElement('button');
        bPvw.type = 'button';
        bPvw.className = 'btn btn-sm';
        bPvw.textContent = '預監';
        bPvw.onclick = () => sendCmd({ cmd: 'LIBRARY_LOAD', libraryId: item.id, slot: 'pvw' });

        const bPgm = document.createElement('button');
        bPgm.type = 'button';
        bPgm.className = 'btn btn-sm btn-dark';
        bPgm.textContent = '播出';
        bPgm.onclick = () => sendCmd({ cmd: 'LIBRARY_LOAD', libraryId: item.id, slot: 'pgm' });
        ops.append(bPvw, bPgm);
      }

      const sel = document.createElement('select');
      sel.className = 'input-ctl pad-bind-sel';
      sel.innerHTML = '<option value="">綁 Pad ▾</option>';
      for (const pid of SHOTBOX_PAD_IDS) {
        const opt = document.createElement('option');
        opt.value = String(pid);
        opt.textContent = `Pad ${pid}`;
        if (state.shotbox?.pads?.[pid]?.libraryId === item.id) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.onchange = () => {
        const pid = Number(sel.value);
        if (pid >= 1 && pid <= 6) {
          sendCmd({ cmd: 'SHOTBOX_ASSIGN', padId: pid, libraryId: item.id });
        }
      };

      const bDel = document.createElement('button');
      bDel.type = 'button';
      bDel.className = 'btn btn-sm';
      bDel.textContent = '🗑️';
      bDel.title = '從永久素材庫移除';
      bDel.onclick = () => sendCmd({ cmd: 'LIBRARY_REMOVE', libraryId: item.id });

      ops.append(sel, bDel);
      card.append(info, ops);
      libGrid.appendChild(card);
    }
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
      const fp = await window.onestage.pickFile('library');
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
    if (st?.shotbox?.pads?.[padId]?.libraryId) {
      ev.preventDefault();
      sendCmd({ cmd: 'SHOTBOX_TRIGGER', padId });
    }
  });

  renderFilterPills();

  return {
    render(state) {
      renderShotboxPads(state);
      renderLibraryList(state);
    }
  };
}
