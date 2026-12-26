/**
 * OneStage (壹舞台) — 常駐 DSK 4 軌迷你控台
 * 讓視聽人員免切進大 DSK 工作台，就能即時看倒數秒數、操作 -1m / +1m / 暫停 / ON AIR / 全滅。
 */

import { resolveWorkspaceVisibility } from '/core/workspace-profile-logic.mjs';
import { setIconText } from './console-icons.js';

function formatRemain(cd, nowMs) {
  if (!cd) return '00:00';
  let ms = 0;
  if (cd.visible) {
    ms = cd.paused ? (cd.pausedRemainMs || 0) : Math.max(0, (cd.endAtMs || 0) - nowMs);
  } else if (cd.pausedRemainMs > 0) {
    ms = cd.pausedRemainMs;
  } else {
    ms = Math.max(0, Number(cd.durationSec || 0) * 1000);
  }
  const totalSec = Math.ceil(ms / 1000);
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function createConsoleDskMinibar({ getState, sendCmd }) {
  const bar = document.getElementById('dsk-minibar');
  if (!bar) return { render() {}, tick() {} };

  bar.innerHTML = '';
  const lbl = document.createElement('span');
  lbl.className = 'dsk-mini-label';
  lbl.textContent = 'DSK 軌';

  function makeTrackBtn(text) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dsk-mini-chip';
    const dot = document.createElement('span');
    dot.className = 'dsk-mini-dot';
    const span = document.createElement('span');
    span.textContent = text;
    b.append(dot, span);
    return { btn: b, span };
  }

  const cardTrack = makeTrackBtn('DSK1 字幕');
  const badgeTrack = makeTrackBtn('DSK2 角標');
  const clockTrack = makeTrackBtn('CLK 時間');
  const timerTrack = makeTrackBtn('TMR 05:00');

  const timerOps = document.createElement('span');
  timerOps.className = 'dsk-mini-timer-ops';
  const btnMinus = document.createElement('button');
  btnMinus.type = 'button';
  btnMinus.className = 'btn btn-xs';
  btnMinus.textContent = '-1m';
  btnMinus.title = '倒數減 1 分鐘';
  const btnPlus = document.createElement('button');
  btnPlus.type = 'button';
  btnPlus.className = 'btn btn-xs';
  btnPlus.textContent = '+1m';
  btnPlus.title = '倒數加 1 分鐘';
  const btnPause = document.createElement('button');
  btnPause.type = 'button';
  btnPause.className = 'btn btn-xs';
  setIconText(btnPause, 'pause', '', { ariaLabel: '暫停或繼續倒數' });
  btnPause.title = '暫停／繼續倒數';
  timerOps.append(btnMinus, btnPlus, btnPause);

  const spacer = document.createElement('span');
  spacer.className = 'dsk-mini-spacer';

  const btnAllOff = document.createElement('button');
  btnAllOff.type = 'button';
  btnAllOff.className = 'btn btn-xs btn-active-red';
  setIconText(btnAllOff, 'square', 'DSK 全滅');

  const btnEdit = document.createElement('button');
  btnEdit.type = 'button';
  btnEdit.className = 'btn btn-xs';
  setIconText(btnEdit, 'sliders', '編輯');
  btnEdit.title = '展開完整 DSK 編輯工作台';

  bar.append(lbl, cardTrack.btn, badgeTrack.btn, clockTrack.btn, timerTrack.btn, timerOps, spacer, btnAllOff, btnEdit);

  cardTrack.btn.onclick = () => {
    const cur = Boolean(getState()?.dsk?.card?.visible);
    sendCmd({ cmd: 'DSK_SET_CARD', layer: 'card', visible: !cur });
  };
  badgeTrack.btn.onclick = () => {
    const cur = Boolean(getState()?.dsk?.badge?.visible);
    sendCmd({ cmd: 'DSK_SET_CARD', layer: 'badge', visible: !cur });
  };
  clockTrack.btn.onclick = () => {
    const cur = Boolean(getState()?.dsk?.clock?.visible);
    sendCmd({ cmd: 'DSK_SET_CLOCK', visible: !cur });
  };
  timerTrack.btn.onclick = () => {
    const cd = getState()?.dsk?.countdown;
    const cur = Boolean(cd?.visible);
    if (!cur) {
      sendCmd({ cmd: 'DSK_SET_COUNTDOWN', visible: true, durationSec: cd?.durationSec || 300 });
    } else {
      sendCmd({ cmd: 'DSK_SET_COUNTDOWN', visible: false });
    }
  };
  btnMinus.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', action: 'delta', deltaSec: -60 });
  btnPlus.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', action: 'delta', deltaSec: 60 });
  btnPause.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', action: getState()?.dsk?.countdown?.paused ? 'resume' : 'pause' });
  btnAllOff.onclick = () => sendCmd({ cmd: 'DSK_ALL_OFF' });
  btnEdit.onclick = () => {
    const tabBtn = document.querySelector('.dock-tab-btn[data-tab="dsk"]');
    tabBtn?.click();
  };

  function tick(state) {
    if (bar.hidden || !state?.dsk) return;
    const cd = state.dsk.countdown;
    timerTrack.span.textContent = `TMR ${formatRemain(cd, Date.now())}`;
  }

  function render(state) {
    if (!state) return;
    const vis = resolveWorkspaceVisibility(state.workspace);
    bar.hidden = !vis.modules.dskOverlay;
    if (bar.hidden) return;
    const dsk = state.dsk || {};
    cardTrack.btn.classList.toggle('is-on-air', Boolean(dsk.card?.visible));
    badgeTrack.btn.classList.toggle('is-on-air', Boolean(dsk.badge?.visible));
    clockTrack.btn.classList.toggle('is-on-air', Boolean(dsk.clock?.visible));
    timerTrack.btn.classList.toggle('is-on-air', Boolean(dsk.countdown?.visible));
    setIconText(btnPause, dsk.countdown?.paused ? 'play' : 'pause', '', {
      ariaLabel: dsk.countdown?.paused ? '繼續倒數' : '暫停倒數'
    });
    btnPause.disabled = !dsk.countdown?.visible;
    btnMinus.disabled = !dsk.countdown?.visible;
    btnPlus.disabled = !dsk.countdown?.visible;
    tick(state);
  }

  return { render, tick };
}
