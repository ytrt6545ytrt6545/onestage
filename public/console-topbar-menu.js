/**
 * OneStage (壹舞台) — 頂欄狀態膠囊與 Popover 選單互動控制（方案 A）
 * 純 UI 狀態投影與展開／收合管理：不承載業務邏輯，所有既有按鈕 ID 與事件保持 100% 原生掛勾。
 */

import { setIconText } from './console-icons.js';

function initTopbarPopovers() {
  const triggers = Array.from(document.querySelectorAll('[data-popover-trigger]'));
  const panels = new Map();
  for (const btn of triggers) {
    const key = btn.dataset.popoverTrigger;
    const panel = document.querySelector(`[data-popover-panel="${key}"]`);
    if (panel) panels.set(key, { btn, panel });
  }
  if (!panels.size) return;

  function closeAll(exceptKey = null) {
    for (const [key, { btn, panel }] of panels) {
      if (key === exceptKey) continue;
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
  }

  for (const [key, { btn, panel }] of panels) {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const willOpen = panel.hidden;
      closeAll(key);
      panel.hidden = !willOpen;
      btn.setAttribute('aria-expanded', String(willOpen));
    });
  }

  document.addEventListener('click', (ev) => {
    if (!ev.target.closest?.('.topbar-popover-wrap')) closeAll();
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') closeAll();
  });

  // 觸發後應立即露出主畫面操作區的按鈕：點擊後自動收合 Popover
  for (const id of ['btn-voice-record', 'btn-voice-list', 'btn-blackbox', 'btn-layout-reset']) {
    document.getElementById(id)?.addEventListener('click', () => closeAll());
  }

  syncDisplayCapsule();
  syncVoiceCapsule();
  syncSystemDot();
}

function syncDisplayCapsule() {
  const trigger = document.getElementById('btn-topbar-display-menu');
  const pill = document.getElementById('display-pill');
  const target = document.getElementById('btn-display-target');
  if (!trigger || !pill || !target) return;

  const update = () => {
    const rawPill = (pill.textContent || '').replace(/^🖥️\s*/, '').trim();
    const cleaned = rawPill.replace(/\s*\([^)]*\)/g, '').replace(/模式$/, '').replace(/啟用中$/, '').trim();
    const shortMode = cleaned || '螢幕';
    const rawTarget = (target.textContent || '').replace(/^🎯\s*/, '').replace(/^輸出:\s*/, '').trim();
    const shortTarget = rawTarget.replace(/^主螢幕/, '') || '自動';
    setIconText(trigger, 'monitor', `${shortMode} · ${shortTarget}`, { suffixIcon: 'chevron-down' });
    if (pill.dataset.tone) trigger.dataset.tone = pill.dataset.tone;
  };

  const obs = new MutationObserver(update);
  obs.observe(pill, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['data-tone'] });
  obs.observe(target, { childList: true, characterData: true, subtree: true });
  update();
}

function syncVoiceCapsule() {
  const trigger = document.getElementById('btn-topbar-voice-menu');
  const recBtn = document.getElementById('btn-voice-record');
  const listBtn = document.getElementById('btn-voice-list');
  if (!trigger || !recBtn || !listBtn) return;

  const update = () => {
    const isRed = recBtn.classList.contains('voice-red');
    const isGreen = recBtn.classList.contains('voice-green');
    trigger.classList.toggle('voice-red', isRed);
    trigger.classList.toggle('voice-green', isGreen);
    if (isRed || isGreen) {
      setIconText(trigger, 'circle-dot', (recBtn.textContent || '').trim(), { suffixIcon: 'chevron-down' });
    } else {
      const m = (listBtn.textContent || '').match(/\d+/);
      const cnt = m && m[0] !== '0' ? ` ${m[0]}` : '';
      setIconText(trigger, 'circle-dot', `錄動作${cnt}`, { suffixIcon: 'chevron-down' });
    }
  };

  const obs = new MutationObserver(update);
  obs.observe(recBtn, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  obs.observe(listBtn, { childList: true, characterData: true, subtree: true });
  update();
}

function syncSystemDot() {
  const dot = document.getElementById('topbar-sys-dot');
  const updater = document.getElementById('btn-updater');
  if (!dot || !updater) return;

  const update = () => {
    const tone = updater.dataset.tone || 'idle';
    dot.hidden = tone !== 'available' && tone !== 'done';
  };

  const obs = new MutationObserver(update);
  obs.observe(updater, { attributes: true, attributeFilter: ['data-tone'] });
  update();
}

initTopbarPopovers();
