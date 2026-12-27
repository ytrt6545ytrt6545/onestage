/**
 * OneStage (壹舞台) — 常駐 DSK 迷你控台（精簡版：主打倒數＋時間，字幕／角標僅上屏時浮現）
 * 已修正舊版指令欄位錯誤：channel / seconds / deltaSec / togglePause。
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
  return `${String(Math.floor(totalSec / 60)).padStart(2, '0')}:${String(totalSec % 60).padStart(2, '0')}`;
}

export function createConsoleDskMinibar({ getState, sendCmd }) {
  const bar = document.getElementById('dsk-minibar');
  if (!bar) return { render() {}, tick() {} };

  bar.innerHTML = '';
  const lbl = document.createElement('span');
  lbl.className = 'dsk-mini-label';
  lbl.textContent = 'DSK';

  function makeTrackBtn(ch, text) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dsk-mini-chip';
    b.dataset.ch = ch;
    const dot = document.createElement('span');
    dot.className = 'dsk-mini-dot';
    const span = document.createElement('span');
    span.textContent = text;
    b.append(dot, span);
    return { btn: b, span };
  }

  const timerTrack = makeTrackBtn('tmr', '倒數 05:00');
  const clockTrack = makeTrackBtn('clk', '時間');
  const cardTrack = makeTrackBtn('dsk1', '字幕');
  const badgeTrack = makeTrackBtn('dsk2', '角標');
  cardTrack.btn.hidden = true;
  badgeTrack.btn.hidden = true;

  const timerOps = document.createElement('span');
  timerOps.className = 'dsk-mini-timer-ops';
  const btnMinus = document.createElement('button');
  btnMinus.type = 'button'; btnMinus.className = 'btn btn-xs'; btnMinus.textContent = '-1m'; btnMinus.title = '倒數減 1 分鐘';
  const btnPlus = document.createElement('button');
  btnPlus.type = 'button'; btnPlus.className = 'btn btn-xs'; btnPlus.textContent = '+1m'; btnPlus.title = '倒數加 1 分鐘';
  const btnPause = document.createElement('button');
  btnPause.type = 'button'; btnPause.className = 'btn btn-xs';
  setIconText(btnPause, 'pause', '', { ariaLabel: '暫停或繼續倒數' });
  btnPause.title = '暫停／繼續倒數';
  timerOps.append(btnMinus, btnPlus, btnPause);

  const spacer = document.createElement('span');
  spacer.className = 'dsk-mini-spacer';

  const btnAllOff = document.createElement('button');
  btnAllOff.type = 'button';
  btnAllOff.className = 'btn btn-xs';
  setIconText(btnAllOff, 'square', '全部收回');

  const btnEdit = document.createElement('button');
  btnEdit.type = 'button';
  btnEdit.className = 'btn btn-xs';
  setIconText(btnEdit, 'sliders', '編輯');
  btnEdit.title = '展開 DSK 編輯與 16:9 預覽';

  bar.append(lbl, timerTrack.btn, timerOps, clockTrack.btn, cardTrack.btn, badgeTrack.btn, spacer, btnAllOff, btnEdit);

  timerTrack.btn.onclick = () => {
    const cd = getState()?.dsk?.countdown;
    if (!cd?.visible) sendCmd({ cmd: 'DSK_SET_COUNTDOWN', visible: true, seconds: cd?.durationSec || 300 });
    else sendCmd({ cmd: 'DSK_SET_COUNTDOWN', visible: false });
  };
  clockTrack.btn.onclick = () => sendCmd({ cmd: 'DSK_SET_CLOCK', visible: !getState()?.dsk?.clock?.visible });
  cardTrack.btn.onclick = () => sendCmd({ cmd: 'DSK_SET_CARD', channel: 'dsk1', visible: !getState()?.dsk?.card?.visible });
  badgeTrack.btn.onclick = () => sendCmd({ cmd: 'DSK_SET_CARD', channel: 'dsk2', visible: !getState()?.dsk?.badge?.visible });
  btnMinus.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', deltaSec: -60 });
  btnPlus.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', deltaSec: 60 });
  btnPause.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', togglePause: true });
  btnAllOff.onclick = () => sendCmd({ cmd: 'DSK_ALL_OFF' });
  btnEdit.onclick = () => document.querySelector('.dock-tab-btn[data-tab="dsk"]')?.click();

  function tick(state) {
    if (bar.hidden || !state?.dsk) return;
    timerTrack.span.textContent = `倒數 ${formatRemain(state.dsk.countdown, Date.now())}`;
  }

  function render(state) {
    if (!state) return;
    const vis = resolveWorkspaceVisibility(state.workspace);
    bar.hidden = !vis.modules.dskOverlay;
    if (bar.hidden) return;
    const dsk = state.dsk || {};
    const cardOn = Boolean(dsk.card?.visible);
    const badgeOn = Boolean(dsk.badge?.visible);
    const clkOn = Boolean(dsk.clock?.visible);
    const tmrOn = Boolean(dsk.countdown?.visible);
    cardTrack.btn.hidden = !cardOn;
    badgeTrack.btn.hidden = !badgeOn;
    cardTrack.btn.classList.toggle('is-on-air', cardOn);
    badgeTrack.btn.classList.toggle('is-on-air', badgeOn);
    clockTrack.btn.classList.toggle('is-on-air', clkOn);
    timerTrack.btn.classList.toggle('is-on-air', tmrOn);
    btnAllOff.classList.toggle('btn-active-red', cardOn || badgeOn || clkOn || tmrOn);
    setIconText(btnPause, dsk.countdown?.paused ? 'play' : 'pause', '', {
      ariaLabel: dsk.countdown?.paused ? '繼續倒數' : '暫停倒數'
    });
    btnPause.disabled = !tmrOn;
    btnMinus.disabled = !tmrOn;
    btnPlus.disabled = !tmrOn;
    tick(state);
  }

  return { render, tick };
}
