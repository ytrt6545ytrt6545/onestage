/**
 * OneStage (壹舞台) — 4 大區磁吸格線互換 ＋ 3 條拖拉分隔線控制器
 * 人類拖曳／拉分隔線／重設按鈕，與 AI POST /api/ai/dispatch (UI_LAYOUT_SET) 100% 同源同步。
 */

import { LAYOUT_SLOT_KEYS, normalizeUiLayout } from '/core/layout-dock-logic.mjs';
import { stepUiScale, resetUiScale, getUiScale } from './console-ui-scale.js';

export function createConsoleLayoutDock({ sendCmd, setStatusBanner }) {
  const workspace = document.querySelector('.workspace-grid');
  if (!workspace) return { render() {} };

  const panels = {
    rundown: workspace.querySelector('[data-layout-panel="rundown"]'),
    shotbox: workspace.querySelector('[data-layout-panel="shotbox"]'),
    monitors: workspace.querySelector('[data-layout-panel="monitors"]'),
    dock: workspace.querySelector('[data-layout-panel="dock"]')
  };
  if (!panels.rundown || !panels.shotbox || !panels.monitors || !panels.dock) {
    return { render() {} };
  }

  const popoutPanelId = new URLSearchParams(window.location.search).get('panel');
  if (popoutPanelId && panels[popoutPanelId]) {
    document.body.classList.add('is-popout-mode');
    const targetPanel = panels[popoutPanelId];
    // 保留其他 3 區於隱藏容器內，避免 console.js 的 DOM 狀態投影引用為 null 導致渲染中斷
    const hiddenBin = document.createElement('div');
    hiddenBin.hidden = true;
    for (const [id, el] of Object.entries(panels)) {
      if (id !== popoutPanelId) hiddenBin.appendChild(el);
    }
    workspace.innerHTML = '';
    workspace.classList.add('is-popout-workspace');

    const popoutTitles = {
      rundown: '📋 課程流程',
      shotbox: '⭐ 常用 6 格',
      monitors: '🎬 雙監視器',
      dock: '🗂️ 素材與功能塢'
    };
    const topbar = document.createElement('div');
    topbar.className = 'popout-topbar';

    const titleEl = document.createElement('span');
    titleEl.className = 'popout-topbar-title';
    titleEl.textContent = popoutTitles[popoutPanelId] || popoutPanelId;

    const bar = document.createElement('span');
    bar.className = 'popout-ctl-group';

    const scaleDownBtn = document.createElement('button');
    scaleDownBtn.type = 'button';
    scaleDownBtn.className = 'layout-popout-btn popout-scale-btn';
    scaleDownBtn.textContent = '字-';
    scaleDownBtn.title = '縮小此分離視窗文字（65% ~ 200%，與主控台獨立）';
    scaleDownBtn.onclick = () => stepUiScale(-0.1);

    const scaleResetBtn = document.createElement('button');
    scaleResetBtn.id = 'popout-ui-scale-reset';
    scaleResetBtn.type = 'button';
    scaleResetBtn.className = 'layout-popout-btn ui-scale-lbl popout-scale-lbl';
    scaleResetBtn.textContent = `${Math.round(getUiScale() * 100)}%`;
    scaleResetBtn.title = '點擊重設此分離視窗文字大小為 100%';
    scaleResetBtn.onclick = () => resetUiScale();

    const scaleUpBtn = document.createElement('button');
    scaleUpBtn.type = 'button';
    scaleUpBtn.className = 'layout-popout-btn popout-scale-btn';
    scaleUpBtn.textContent = '字+';
    scaleUpBtn.title = '放大此分離視窗文字（65% ~ 200%，與主控台獨立）';
    scaleUpBtn.onclick = () => stepUiScale(0.1);

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'layout-popout-btn';
    pinBtn.textContent = '📌';
    pinBtn.title = '切換視窗最上層置頂（人類與 AI 同源）';
    pinBtn.onclick = () => sendCmd({ cmd: 'PANEL_POPOUT', action: 'pin', panelId: popoutPanelId });

    const dockBtn = document.createElement('button');
    dockBtn.type = 'button';
    dockBtn.className = 'layout-popout-btn';
    dockBtn.textContent = '↙';
    dockBtn.title = '收合回主控台';
    dockBtn.onclick = () => sendCmd({ cmd: 'PANEL_POPOUT', action: 'close', panelId: popoutPanelId });

    bar.append(scaleDownBtn, scaleResetBtn, scaleUpBtn, pinBtn, dockBtn);
    topbar.append(titleEl, bar);
    workspace.append(topbar, targetPanel, hiddenBin);

    return {
      render(_layoutState, popoutsState) {
        if (pinBtn && popoutsState?.[popoutPanelId]) {
          pinBtn.classList.toggle('is-pinned', Boolean(popoutsState[popoutPanelId].pinned));
        }
      }
    };
  }

  // 建立雙欄四格 ＋ 3 條可拖拉分隔線骨架
  const colLeft = document.createElement('div');
  colLeft.className = 'dock-col dock-col-left';
  const slotLeftTop = document.createElement('div');
  slotLeftTop.className = 'dock-slot dock-slot-top-left';
  slotLeftTop.dataset.slotKey = 'leftTop';
  const splitLeftH = document.createElement('div');
  splitLeftH.className = 'dock-splitter dock-splitter-h';
  splitLeftH.title = '上下拖拉調整左欄高度比例';
  const slotLeftBottom = document.createElement('div');
  slotLeftBottom.className = 'dock-slot dock-slot-bottom';
  slotLeftBottom.dataset.slotKey = 'leftBottom';
  colLeft.append(slotLeftTop, splitLeftH, slotLeftBottom);

  const splitCenterV = document.createElement('div');
  splitCenterV.className = 'dock-splitter dock-splitter-v';
  splitCenterV.title = '左右拖拉調整左右欄寬度比例';

  const colRight = document.createElement('div');
  colRight.className = 'dock-col dock-col-right';
  const slotRightTop = document.createElement('div');
  slotRightTop.className = 'dock-slot dock-slot-top-right';
  slotRightTop.dataset.slotKey = 'rightTop';
  const splitRightH = document.createElement('div');
  splitRightH.className = 'dock-splitter dock-splitter-h';
  splitRightH.title = '上下拖拉調整右欄高度比例';
  const slotRightBottom = document.createElement('div');
  slotRightBottom.className = 'dock-slot dock-slot-bottom';
  slotRightBottom.dataset.slotKey = 'rightBottom';
  colRight.append(slotRightTop, splitRightH, slotRightBottom);

  const slotEls = {
    leftTop: slotLeftTop,
    leftBottom: slotLeftBottom,
    rightTop: slotRightTop,
    rightBottom: slotRightBottom
  };

  workspace.innerHTML = '';
  workspace.classList.add('is-dock-managed');
  workspace.append(colLeft, splitCenterV, colRight);

  let currentLayout = normalizeUiLayout(null);
  let poppedPanels = new Set();
  let hiddenPanels = new Set();
  let draggingPanel = null;
  let isResizing = false;

  function attachGrip(panelId, targetParent, label = '⠿', extraClass = '') {
    if (!targetParent) return;
    const wrap = document.createElement('span');
    wrap.className = 'layout-ctrl-group';

    const grip = document.createElement('span');
    grip.className = `layout-drag-grip ${extraClass}`.trim();
    grip.draggable = true;
    grip.textContent = label;
    grip.title = '按住拖曳至其他大區即可互換位置';
    grip.addEventListener('dragstart', (ev) => {
      draggingPanel = panelId;
      ev.dataTransfer?.setData('application/x-onestage-panel', panelId);
      ev.dataTransfer?.setData('text/plain', panelId);
      if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
    });
    grip.addEventListener('dragend', () => {
      draggingPanel = null;
      Object.values(slotEls).forEach((el) => el.classList.remove('is-layout-drop-target'));
    });

    const popBtn = document.createElement('button');
    popBtn.type = 'button';
    popBtn.className = 'layout-popout-btn';
    popBtn.textContent = '↗';
    popBtn.title = '獨立彈出此區塊為視窗（關閉自動歸位）';
    popBtn.onclick = () => sendCmd({ cmd: 'PANEL_POPOUT', action: 'open', panelId });

    wrap.append(grip, popBtn);
    targetParent.prepend(wrap);
  }

  attachGrip('rundown', panels.rundown.querySelector('.panel-head'));
  attachGrip('shotbox', panels.shotbox.querySelector('.panel-head'));
  attachGrip('dock', panels.dock.querySelector('.dock-tabs-bar'));
  attachGrip('monitors', panels.monitors.querySelector('.cut-column'), '⠿ 移位', 'layout-drag-grip-monitors');

  for (const slotKey of LAYOUT_SLOT_KEYS) {
    const slotEl = slotEls[slotKey];
    slotEl.addEventListener('dragover', (ev) => {
      if (!draggingPanel) return;
      const targetPanel = currentLayout.slots[slotKey];
      if (!targetPanel || targetPanel === draggingPanel) return;
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
      slotEl.classList.add('is-layout-drop-target');
    });
    slotEl.addEventListener('dragleave', (ev) => {
      if (!slotEl.contains(ev.relatedTarget)) {
        slotEl.classList.remove('is-layout-drop-target');
      }
    });
    slotEl.addEventListener('drop', async (ev) => {
      slotEl.classList.remove('is-layout-drop-target');
      const sourcePanel = draggingPanel || ev.dataTransfer?.getData('application/x-onestage-panel');
      const targetPanel = currentLayout.slots[slotKey];
      draggingPanel = null;
      if (!sourcePanel || !targetPanel || sourcePanel === targetPanel) return;
      ev.preventDefault();
      await sendCmd({ cmd: 'UI_LAYOUT_SET', swapA: sourcePanel, swapB: targetPanel });
      setStatusBanner?.('🧩 已互換大區位置並同步至系統排版狀態');
    });
  }

  function applySizes(layout) {
    workspace.style.setProperty('--layout-left-w', `${layout.leftWidthPct}%`);
    workspace.style.setProperty('--layout-left-split', `${layout.leftSplitPct}%`);
    workspace.style.setProperty('--layout-right-split', `${layout.rightSplitPct}%`);
  }

  function bindSplitter(splitterEl, axis, containerEl, field, minPct, maxPct) {
    splitterEl.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      isResizing = true;
      splitterEl.classList.add('is-resizing');
      splitterEl.setPointerCapture?.(ev.pointerId);
      let latestPct = currentLayout[field];

      const onMove = (moveEv) => {
        const rect = containerEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const ratio = axis === 'x'
          ? ((moveEv.clientX - rect.left) / rect.width) * 100
          : ((moveEv.clientY - rect.top) / rect.height) * 100;
        latestPct = Math.round(Math.max(minPct, Math.min(maxPct, ratio)) * 10) / 10;
        currentLayout = { ...currentLayout, [field]: latestPct };
        applySizes(currentLayout);
      };

      const onUp = async () => {
        isResizing = false;
        splitterEl.classList.remove('is-resizing');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        await sendCmd({ cmd: 'UI_LAYOUT_SET', [field]: latestPct });
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  bindSplitter(splitCenterV, 'x', workspace, 'leftWidthPct', 18, 65);
  bindSplitter(splitLeftH, 'y', colLeft, 'leftSplitPct', 20, 80);
  bindSplitter(splitRightH, 'y', colRight, 'rightSplitPct', 20, 80);

  document.getElementById('btn-layout-reset')?.addEventListener('click', async () => {
    await sendCmd({ cmd: 'PANEL_POPOUT', action: 'closeAll' });
    await sendCmd({ cmd: 'UI_LAYOUT_SET', reset: true });
    setStatusBanner?.('↺ 已收回彈出視窗並還原 4 大區預設排版');
  });

  function syncPopoutVisibility() {
    const vis = (slotKey) => {
      const p = currentLayout.slots[slotKey];
      return !poppedPanels.has(p) && !hiddenPanels.has(p);
    };
    const lt = vis('leftTop');
    const lb = vis('leftBottom');
    const rt = vis('rightTop');
    const rb = vis('rightBottom');

    slotLeftTop.hidden = !lt;
    slotLeftBottom.hidden = !lb;
    splitLeftH.hidden = !(lt && lb);
    slotLeftTop.classList.toggle('is-slot-solo', lt && !lb);

    slotRightTop.hidden = !rt;
    slotRightBottom.hidden = !rb;
    splitRightH.hidden = !(rt && rb);
    slotRightTop.classList.toggle('is-slot-solo', rt && !rb);

    const hasLeft = lt || lb;
    const hasRight = rt || rb;
    colLeft.hidden = !hasLeft;
    colRight.hidden = !hasRight;
    splitCenterV.hidden = !(hasLeft && hasRight);
    colLeft.classList.toggle('is-col-solo', hasLeft && !hasRight);
  }

  window.onestage?.onPopoutState?.((ids) => {
    poppedPanels = new Set(Array.isArray(ids) ? ids : []);
    syncPopoutVisibility();
  });
  window.onestage?.popoutList?.().then((ids) => {
    poppedPanels = new Set(Array.isArray(ids) ? ids : []);
    syncPopoutVisibility();
  }).catch(() => {});

  function render(layoutState, popoutsState, nextHiddenPanels) {
    if (isResizing) return;
    currentLayout = normalizeUiLayout(layoutState);
    applySizes(currentLayout);
    if (popoutsState && typeof popoutsState === 'object') {
      poppedPanels = new Set(Object.entries(popoutsState).filter(([, v]) => v?.open).map(([k]) => k));
    }
    if (Array.isArray(nextHiddenPanels)) {
      hiddenPanels = new Set(nextHiddenPanels);
    }
    for (const slotKey of LAYOUT_SLOT_KEYS) {
      const panelId = currentLayout.slots[slotKey];
      const panelEl = panels[panelId];
      const slotEl = slotEls[slotKey];
      if (panelEl && slotEl && panelEl.parentElement !== slotEl) {
        slotEl.appendChild(panelEl);
      }
    }
    syncPopoutVisibility();
  }

  render(currentLayout);
  return { render };
}
