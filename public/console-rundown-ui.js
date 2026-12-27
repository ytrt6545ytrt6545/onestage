/**
 * OneStage (壹舞台) — 課程流程控制與渲染模組
 * 支援：一鍵選檔自動判斷類型、拖曳排序、雙擊直上 PGM、純音檔背景放音、⭐存永久素材庫、🗑️移出流程。
 */

import { getLibraryTypeBadge } from '/core/shotbox-logic.mjs';
import { inferCueTypeFromPath } from '/core/rundown-logic.mjs';
import { resolveWorkspaceVisibility } from '/core/workspace-profile-logic.mjs';
import { setIconText } from './console-icons.js';

export function promptRename({ heading = '修改顯示名稱', value = '', hint = '僅修改顯示名稱，不會更改電腦原始檔名', allowEmpty = false } = {}) {
  const modal = document.getElementById('rename-modal');
  const form = document.getElementById('rename-form');
  const input = document.getElementById('rename-input');
  if (!modal || !form || !input) return Promise.resolve(null);
  const headingEl = document.getElementById('rename-heading');
  const hintEl = document.getElementById('rename-hint');
  const cancelBtn = document.getElementById('rename-cancel');
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (settled) return;
      settled = true;
      form.onsubmit = null;
      if (cancelBtn) cancelBtn.onclick = null;
      modal.oncancel = null;
      if (modal.open) modal.close();
      resolve(val);
    };
    if (headingEl) headingEl.textContent = heading;
    if (hintEl) hintEl.textContent = hint;
    input.value = value || '';
    input.required = !allowEmpty;
    form.onsubmit = (ev) => {
      ev.preventDefault();
      const nextVal = input.value.trim();
      if (!allowEmpty && !nextVal) return;
      done(nextVal);
    };
    if (cancelBtn) cancelBtn.onclick = () => done(null);
    modal.oncancel = (ev) => { ev.preventDefault(); done(null); };
    modal.showModal();
    input.focus();
    input.select();
  });
}

export function createConsoleRundownUi({ sendCmd, setStatusBanner, promptRename }) {
  const countEl = document.getElementById('rundown-count');
  const listEl = document.getElementById('rundown-list');
  const btnAdd = document.getElementById('btn-add-rundown');
  const btnClear = document.getElementById('btn-clear-rundown');
  let dragCueId = null;
  let lastCount = 0;

  btnAdd?.addEventListener('click', async () => {
    const fp = await window.onestage?.pickFile?.('library', 'rundown');
    if (!fp) return;
    const type = inferCueTypeFromPath(fp);
    const title = fp.split(/[\\/]/).pop() || '未命名素材';
    await sendCmd({ cmd: 'RUNDOWN_ADD', type, title, source: fp });
  });

  btnClear?.addEventListener('click', async () => {
    if (lastCount <= 0) return;
    if (!window.confirm(`確定要清空目前全部 ${lastCount} 項課程流程嗎？（不會刪除電腦裡的原始檔案）`)) return;
    await sendCmd({ cmd: 'RUNDOWN_CLEAR' });
  });

  function render(state) {
    if (!listEl || !countEl) return;
    const items = Array.isArray(state?.rundown) ? state.rundown : [];
    const vis = resolveWorkspaceVisibility(state?.workspace);
    const isLive = vis.workMode === 'live';
    const isDual = vis.dualDeck;
    const curPgmIdx = state?.pgm?.cueId ? items.findIndex((c) => c.id === state.pgm.cueId) : -1;
    const nextIdx = items.length > 0 && curPgmIdx < items.length - 1 ? (curPgmIdx < 0 ? 0 : curPgmIdx + 1) : -1;
    lastCount = items.length;
    countEl.textContent = String(items.length);
    if (btnClear) btnClear.disabled = items.length === 0;
    listEl.innerHTML = '';

    items.forEach((cue, idx) => {
      const card = document.createElement('div');
      card.className = 'cue-item';
      card.draggable = !isLive;
      card.dataset.cueId = cue.id;
      const isBgPlaying = Boolean(state?.bgAudio?.playing && state.bgAudio.source === cue.source);
      if (state?.pvw?.cueId === cue.id) card.classList.add('is-pvw');
      if (state?.pgm?.cueId === cue.id) card.classList.add('is-pgm');
      if (idx === nextIdx && state?.pgm?.cueId !== cue.id) card.classList.add('is-next');
      if (isBgPlaying) card.classList.add('is-audio-playing');

      const top = document.createElement('div');
      top.className = 'cue-top';

      const dragHandle = document.createElement('span');
      dragHandle.className = 'cue-drag';
      dragHandle.textContent = '⋮⋮';
      dragHandle.title = '按住上下拖曳排序，或拖入「常用」、素材庫與 PVW/PGM';

      const seq = document.createElement('span');
      seq.className = 'cue-seq';
      seq.textContent = `#${String(idx + 1).padStart(2, '0')}`;

      const badge = document.createElement('span');
      badge.className = 'cue-type';
      badge.dataset.type = cue.type;
      badge.textContent = getLibraryTypeBadge(cue.type).short;

      const title = document.createElement('span');
      title.className = 'cue-title';
      title.textContent = cue.title;
      title.title = cue.title;
      top.append(dragHandle, seq, badge, title);
      if (idx === nextIdx && state?.pgm?.cueId !== cue.id) {
        const nb = document.createElement('span');
        nb.className = 'cue-next-badge';
        nb.textContent = 'NEXT';
        top.appendChild(nb);
      }

      const actions = document.createElement('div');
      actions.className = 'cue-actions';

      if (cue.type === 'audio') {
        const bAudio = document.createElement('button');
        bAudio.className = `btn btn-xs ${isBgPlaying ? 'btn-active-green' : ''}`;
        bAudio.type = 'button';
        setIconText(bAudio, isBgPlaying ? 'pause' : 'volume-2', isBgPlaying ? '停' : '放音');
        bAudio.title = isBgPlaying ? '停止背景放音' : '直接背景播放音訊（不影響舞台畫面）';
        bAudio.onclick = () => {
          sendCmd(isBgPlaying ? { cmd: 'BG_AUDIO_STOP' } : { cmd: 'BG_AUDIO_PLAY', cueId: cue.id });
        };
        actions.appendChild(bAudio);
      }

      const bPvw = document.createElement('button');
      bPvw.className = 'btn btn-xs';
      bPvw.type = 'button';
      bPvw.textContent = '預監';
      bPvw.title = '送至左窗預監 (PVW)';
      bPvw.onclick = () => sendCmd({ cmd: 'DECK_LOAD_SLOT', slot: 'pvw', cueId: cue.id });

      const bPgm = document.createElement('button');
      bPgm.className = 'btn btn-xs btn-dark';
      bPgm.type = 'button';
      bPgm.textContent = '播出';
      bPgm.title = '直接切上舞台播出 (PGM)';
      bPgm.onclick = () => sendCmd({ cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: cue.id });

      const bSave = document.createElement('button');
      bSave.className = 'btn btn-xs btn-prep-only';
      bSave.type = 'button';
      setIconText(bSave, 'star', '', { ariaLabel: '複製存入永久素材庫' });
      bSave.title = '複製存入「永久素材庫」長期保存';
      bSave.onclick = async () => {
        const res = await sendCmd({
          cmd: 'LIBRARY_ADD',
          type: cue.type,
          title: cue.title,
          source: cue.source,
          meta: cue.meta || {}
        });
        if (res?.ok && setStatusBanner) {
          setStatusBanner(`已複製「${cue.title}」至永久素材庫`);
        }
      };

      const bRename = document.createElement('button');
      bRename.className = 'btn btn-xs btn-prep-only';
      bRename.type = 'button';
      setIconText(bRename, 'pencil', '', { ariaLabel: '修改顯示名稱' });
      bRename.title = '修改顯示名稱（不動電腦原始檔名）';
      bRename.onclick = async () => {
        const nextTitle = await promptRename?.({ heading: '修改流程顯示名稱', value: cue.title });
        if (nextTitle === null || nextTitle === cue.title) return;
        const res = await sendCmd({ cmd: 'RUNDOWN_RENAME', cueId: cue.id, title: nextTitle });
        if (res?.ok) setStatusBanner?.(`已改名為「${nextTitle}」（原檔名不變）`);
      };

      const bDel = document.createElement('button');
      bDel.className = 'btn btn-xs btn-prep-only';
      bDel.type = 'button';
      setIconText(bDel, 'trash', '', { ariaLabel: '從課程流程移除' });
      bDel.title = '從課程流程移除（不會刪除原始檔案）';
      bDel.onclick = () => sendCmd({ cmd: 'RUNDOWN_REMOVE', cueId: cue.id });

      actions.append(bPvw, bPgm, bSave, bRename, bDel);
      card.append(top, actions);

      card.addEventListener('click', (ev) => {
        if (!isLive || ev.target.closest('button')) return;
        if (cue.type === 'audio') {
          sendCmd(isBgPlaying ? { cmd: 'BG_AUDIO_STOP' } : { cmd: 'BG_AUDIO_PLAY', cueId: cue.id });
          return;
        }
        sendCmd({ cmd: 'DECK_LOAD_SLOT', slot: isDual ? 'pvw' : 'pgm', cueId: cue.id });
      });

      card.addEventListener('dblclick', (ev) => {
        if (isLive || ev.target.closest('button')) return;
        sendCmd({ cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: cue.id });
      });

      card.addEventListener('dragstart', (ev) => {
        dragCueId = cue.id;
        card.classList.add('is-dragging');
        if (ev.dataTransfer) {
          ev.dataTransfer.effectAllowed = 'copyMove';
          ev.dataTransfer.setData('application/x-onestage-cue', cue.id);
          ev.dataTransfer.setData('text/plain', cue.id);
        }
      });

      card.addEventListener('dragend', () => {
        dragCueId = null;
        card.classList.remove('is-dragging');
        listEl.querySelectorAll('.is-drag-over').forEach((el) => el.classList.remove('is-drag-over'));
      });

      card.addEventListener('dragover', (ev) => {
        if (!dragCueId || dragCueId === cue.id) return;
        ev.preventDefault();
        card.classList.add('is-drag-over');
      });

      card.addEventListener('dragleave', () => {
        card.classList.remove('is-drag-over');
      });

      card.addEventListener('drop', (ev) => {
        ev.preventDefault();
        card.classList.remove('is-drag-over');
        const fromId = dragCueId || ev.dataTransfer?.getData('text/plain');
        if (!fromId || fromId === cue.id) return;
        sendCmd({ cmd: 'RUNDOWN_REORDER', cueId: fromId, toIndex: idx });
      });

      listEl.appendChild(card);
    });
  }

  return { render };
}
