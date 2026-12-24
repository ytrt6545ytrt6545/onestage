/**
 * OneStage (壹舞台) — 監視器情境播控條 (Context-Aware Transport Bar)
 * 依當下槽位媒體類型顯示最相關控制項，隱藏無效按鈕並提供一鍵展開對應工作分頁捷徑。
 */

import { resolveWorkspaceVisibility } from '/core/workspace-profile-logic.mjs';

function openTabIfAllowed(tabName) {
  const btn = document.querySelector(`.dock-tab-btn[data-tab="${tabName}"]`);
  if (btn && !btn.hidden) btn.click();
}

export function createConsoleContextBar() {
  const refs = {};

  for (const slot of ['pvw', 'pgm']) {
    const prev = document.getElementById(`btn-${slot}-prev`);
    const next = document.getElementById(`btn-${slot}-next`);
    const play = document.getElementById(`btn-${slot}-play`);
    const zOut = document.getElementById(`btn-${slot}-zoom-out`);
    const zIn = document.getElementById(`btn-${slot}-zoom-in`);
    const bar = prev?.parentElement;
    if (!bar) continue;

    const tip = document.createElement('span');
    tip.className = 'context-tip-pill';
    tip.hidden = true;

    const shortcut = document.createElement('button');
    shortcut.type = 'button';
    shortcut.className = 'btn btn-sm btn-ctx-shortcut';
    shortcut.hidden = true;

    bar.append(tip, shortcut);
    refs[slot] = { bar, prev, next, play, zOut, zIn, tip, shortcut };
  }

  function renderSlot(slot, slotState, vis) {
    const r = refs[slot];
    if (!r) return;
    const t = slotState?.type || 'idle';
    const isStep = t === 'ppt' || t === 'pdf' || t === 'word' || t === 'text';
    const isPlayable = t === 'video' || t === 'web';
    const isZoomable = t === 'web';
    const interactBtn = document.getElementById(`btn-${slot}-interact`);
    if (interactBtn) interactBtn.hidden = !(t === 'ppt' || t === 'web' || t === 'video');

    r.prev.hidden = !isStep;
    r.next.hidden = !isStep;
    r.play.hidden = !isPlayable;
    r.zOut.hidden = !isZoomable;
    r.zIn.hidden = !isZoomable;

    if (t === 'ppt') {
      r.prev.textContent = '◀ 上一動';
      r.next.textContent = '下一動 ▶';
    } else if (t === 'pdf' || t === 'word' || t === 'text') {
      r.prev.textContent = '◀ 上一頁';
      r.next.textContent = '下一頁 ▶';
    }

    if (t === 'idle') {
      r.tip.hidden = false;
      r.tip.textContent = '待命中 — 點選左側流程或素材即可播出';
      r.shortcut.hidden = true;
    } else if (t === 'image') {
      r.tip.hidden = false;
      r.tip.textContent = '🖼️ 靜態圖卡';
      r.shortcut.hidden = true;
    } else if (t === 'ppt' && vis.modules.pptHelper) {
      r.tip.hidden = true;
      r.shortcut.hidden = false;
      r.shortcut.textContent = '📑 縮圖／改字';
      r.shortcut.onclick = () => openTabIfAllowed('ppt');
    } else if (t === 'web' && vis.modules.studyDeck) {
      r.tip.hidden = true;
      r.shortcut.hidden = false;
      r.shortcut.textContent = '📖 查播／A-B';
      r.shortcut.onclick = () => openTabIfAllowed('study');
    } else if (t === 'text' && vis.modules.textDeck) {
      r.tip.hidden = true;
      r.shortcut.hidden = false;
      r.shortcut.textContent = '🔤 編輯字卡';
      r.shortcut.onclick = () => openTabIfAllowed('text');
    } else {
      r.tip.hidden = true;
      r.shortcut.hidden = true;
    }
  }

  function render(state) {
    if (!state) return;
    const vis = resolveWorkspaceVisibility(state.workspace);
    renderSlot('pvw', state.pvw, vis);
    renderSlot('pgm', state.pgm, vis);
  }

  return { render };
}
