/**
 * OneStage (壹舞台) — Console 顯示拓撲狀態燈號與虛擬螢幕控制（T-06）
 * 純狀態投影：燈號／按鈕文字全來自 state.displayTopology（由 virtual-display-logic 推導）；
 * 所有動作都送 DISPLAY_* 指令，與 AI 同源。
 */

const TARGET_LABEL = { auto: '🎯 輸出: 自動', secondary: '🎯 輸出: 副螢幕', primary: '🎯 輸出: 主螢幕PiP' };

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

  function render(t) {
    if (!t || !t.mode) return;
    topo = t;
    pill.textContent = `🖥️ ${t.pillText}`;
    pill.dataset.tone = t.pillTone;
    pill.dataset.mode = t.mode;
    pill.title = t.lastError ? `${t.tooltip}\n⚠ ${t.lastError.error}` : t.tooltip;
    btnVirtual.hidden = !t.buttonVisible;
    btnVirtual.textContent = busy ? '⏳ 處理中…' : t.buttonLabel;
    btnVirtual.disabled = busy || t.buttonDisabled;
    btnVirtual.classList.toggle('btn-active-green', Boolean(t.buttonActive));
    btnVirtual.title = t.tooltip;
    btnTarget.textContent = TARGET_LABEL[t.targetMode] || TARGET_LABEL.auto;
    if (btnExtend) {
      btnExtend.hidden = !t.canExtend;
      btnExtend.disabled = busy;
      btnExtend.textContent = busy ? '⏳ 處理中…' : '🖥️ 延伸螢幕';
    }
    if (btnRetract) {
      btnRetract.hidden = !(t.isVirtualActive && !t.hasPhysicalSecondary);
      btnRetract.disabled = busy;
      btnRetract.textContent = busy ? '⏳ 處理中…' : '↩️ 收回延伸（Ctrl+Alt+F12）';
    }
    if (hintBox) {
      hintBox.hidden = !t.hint;
      hintBox.textContent = t.hint || '';
    }
    const trigger = document.getElementById('btn-topbar-display-menu');
    if (trigger) trigger.dataset.hint = t.hint ? '1' : '0';
  }

  async function run(cmd) {
    if (busy) return;
    busy = true;
    render(topo);
    try {
      const res = await window.onestage.dispatch(cmd);
      if (res?.ok === false) pill.title = `⚠ ${res.error || res.code}`;
    } finally {
      busy = false;
      render(topo);
    }
  }

  btnVirtual.addEventListener('click', () => {
    run({ cmd: topo?.isVirtualActive ? 'DISPLAY_VIRTUAL_DISABLE' : 'DISPLAY_VIRTUAL_ENABLE' });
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
