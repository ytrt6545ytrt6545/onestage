/**
 * OneStage (壹舞台) — Console 顯示拓撲狀態燈號與虛擬螢幕控制（T-06）
 * 純狀態投影：燈號／按鈕文字全來自 state.displayTopology（由 virtual-display-logic 推導）；
 * 所有動作都送 DISPLAY_* 指令，與 AI 同源。
 */

import { setIconText } from './console-icons.js';

const TARGET_LABEL = { auto: '輸出: 自動', secondary: '輸出: 副螢幕', primary: '輸出: 主螢幕PiP' };

function initDisplayUi() {
  const pill = document.getElementById('display-pill');
  const btnVirtual = document.getElementById('btn-display-virtual');
  const btnTarget = document.getElementById('btn-display-target');
  if (!pill || !btnVirtual || !btnTarget || !window.onestage) return;
  const btnExtend = document.getElementById('btn-display-extend');
  const btnRetract = document.getElementById('btn-display-retract');
  const hintBox = document.getElementById('display-hint');
  let topo = null;
  let busy = false;
  let busyMode = '';
  let localError = '';

  function render(t) {
    if (!t || !t.mode) return;
    topo = t;
    const isInstalling = busy && busyMode === 'install';
    const errMsg = localError || t.lastError?.error || '';
    pill.textContent = t.pillText;
    pill.dataset.tone = t.pillTone;
    pill.dataset.mode = t.mode;
    pill.title = errMsg ? `${t.tooltip}\n${errMsg}` : t.tooltip;
    btnVirtual.hidden = !t.buttonVisible;
    setIconText(btnVirtual, isInstalling || busy ? 'refresh' : 'monitor', isInstalling ? '下載安裝中…' : (busy ? '處理中…' : t.buttonLabel));
    btnVirtual.disabled = busy || t.buttonDisabled;
    btnVirtual.classList.toggle('btn-active-green', Boolean(t.buttonActive));
    btnVirtual.title = t.tooltip;
    setIconText(btnTarget, 'crosshair', TARGET_LABEL[t.targetMode] || TARGET_LABEL.auto);
    if (btnExtend) {
      btnExtend.hidden = !t.canExtend;
      btnExtend.disabled = busy;
      setIconText(btnExtend, busy ? 'refresh' : 'monitor', busy ? '處理中…' : '延伸螢幕');
    }
    if (btnRetract) {
      btnRetract.hidden = !(t.isVirtualActive && !t.hasPhysicalSecondary);
      btnRetract.disabled = busy;
      setIconText(btnRetract, busy ? 'refresh' : 'rotate-ccw', busy ? '處理中…' : '收回延伸');
    }
    if (hintBox) {
      if (isInstalling) {
        hintBox.hidden = false;
        hintBox.dataset.tone = 'info';
        hintBox.textContent = '⏳ 正在下載並安裝開源虛擬螢幕驅動，請在彈出的管理員視窗按「是」…';
      } else if (errMsg) {
        hintBox.hidden = false;
        hintBox.dataset.tone = 'error';
        hintBox.textContent = `⚠️ ${errMsg}`;
      } else if (t.hint) {
        hintBox.hidden = false;
        hintBox.dataset.tone = 'hint';
        hintBox.textContent = t.hint;
      } else {
        hintBox.hidden = true;
        hintBox.dataset.tone = '';
        hintBox.textContent = '';
      }
    }
    const trigger = document.getElementById('btn-topbar-display-menu');
    if (trigger) trigger.dataset.hint = (isInstalling || errMsg || t.hint) ? '1' : '0';
  }

  async function run(cmd, mode = 'default') {
    if (busy) return;
    busy = true;
    busyMode = mode;
    localError = '';
    render(topo);
    try {
      const res = await window.onestage.dispatch(cmd);
      if (res?.ok === false) {
        localError = res.error || res.code || '顯示操作失敗';
        pill.title = `⚠ ${localError}`;
      } else {
        localError = '';
      }
    } catch (err) {
      localError = err?.message || '顯示操作發生錯誤';
    } finally {
      busy = false;
      busyMode = '';
      render(topo);
    }
  }

  btnVirtual.addEventListener('click', () => {
    if (topo?.isVirtualActive) run({ cmd: 'DISPLAY_VIRTUAL_DISABLE' });
    else if (topo?.needsSetup) run({ cmd: 'DISPLAY_VIRTUAL_INSTALL' }, 'install');
    else run({ cmd: 'DISPLAY_VIRTUAL_ENABLE' });
  });
  btnExtend?.addEventListener('click', () => run({ cmd: 'DISPLAY_EXTEND' }));
  btnRetract?.addEventListener('click', () => run({ cmd: 'DISPLAY_RETRACT' }));
  btnTarget.addEventListener('click', () => {
    run({ cmd: 'DISPLAY_SET_TARGET', mode: topo?.targetMode === 'primary' ? 'auto' : 'primary' });
  });

  window.onestage.getBootContext().then((ctx) => render(ctx?.state?.displayTopology)).catch(() => {});
  window.onestage.onStateChange((snap) => render(snap?.displayTopology));
}

initDisplayUi();
