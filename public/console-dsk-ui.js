/**
 * OneStage (壹舞台) — Console「🎨 DSK 字卡與時鐘」設計與 4 格收藏面板控制器
 */

import {
  OVERLAY_FONTS,
  OVERLAY_LAYOUTS,
  OVERLAY_THEMES,
  OVERLAY_BACKDROPS,
  OVERLAY_TEMPLATES
} from '/core/overlay-design.mjs';
import { createDskAssetsUi } from './console-dsk-assets-ui.js';

export function createConsoleDskUi({ getState, sendCmd }) {
  const chClkBtn = document.getElementById('btn-dsk-ch-clk');
  const chTmrBtn = document.getElementById('btn-dsk-ch-tmr');
  const tplRow = document.getElementById('dsk-template-row');
  const favRow = document.getElementById('dsk-fav-row');
  const selLayout = document.getElementById('sel-dsk-layout');
  const selFont = document.getElementById('sel-dsk-font');
  const selTheme = document.getElementById('sel-dsk-theme');
  const selBackdrop = document.getElementById('sel-dsk-backdrop');
  const selClockPos = document.getElementById('sel-clock-pos');

  const btnDskClock = document.getElementById('btn-dsk-clock');
  const btnDskCd = document.getElementById('btn-dsk-cd');
  const inpCdLabel = document.getElementById('inp-cd-label');
  const inpCdSec = document.getElementById('inp-cd-sec');
  const inpCdTime = document.getElementById('inp-cd-time');
  const chkCdAutoHide = document.getElementById('chk-cd-autohide');

  const btnDskCard = document.getElementById('btn-dsk-card');
  const inpCardTitle = document.getElementById('inp-card-title');
  const inpCardSub = document.getElementById('inp-card-sub');
  const selCardTheme = document.getElementById('sel-card-theme');
  const selCardFont = document.getElementById('sel-card-font');
  const chkCardClearCut = document.getElementById('chk-card-clearcut');
  const btnSaveFav = document.getElementById('btn-dsk-save-fav');

  let activeChannel = 'tmr'; // 'clk' | 'tmr'
  const assetsUi = createDskAssetsUi({ getState, sendCmd, selects: { font: selFont, cardFont: selCardFont, backdrop: selBackdrop } });

  function populateSelects() {
    if (selLayout) {
      selLayout.innerHTML = '';
      for (const l of Object.values(OVERLAY_LAYOUTS)) {
        const o = document.createElement('option');
        o.value = l.id;
        o.textContent = l.label;
        selLayout.appendChild(o);
      }
    }
    for (const sel of [selFont, selCardFont]) {
      if (!sel) continue;
      sel.innerHTML = '';
      for (const f of OVERLAY_FONTS) {
        const o = document.createElement('option');
        o.value = f.id;
        o.textContent = `${f.category}·${f.label}`;
        sel.appendChild(o);
      }
    }
    for (const sel of [selTheme, selCardTheme]) {
      if (!sel) continue;
      sel.innerHTML = '';
      for (const t of OVERLAY_THEMES) {
        const o = document.createElement('option');
        o.value = t.id;
        o.textContent = t.label;
        sel.appendChild(o);
      }
    }
    if (selBackdrop) {
      selBackdrop.innerHTML = '';
      for (const b of OVERLAY_BACKDROPS) {
        const o = document.createElement('option');
        o.value = b.id;
        o.textContent = b.label;
        selBackdrop.appendChild(o);
      }
    }
  }

  function renderTemplatesAndFavorites(state) {
    const chState = activeChannel === 'clk' ? state.dsk.clock : state.dsk.countdown;
    const targetName = activeChannel === 'clk' ? 'clock' : 'countdown';
    chClkBtn?.classList.toggle('btn-dark', activeChannel === 'clk');
    chTmrBtn?.classList.toggle('btn-dark', activeChannel === 'tmr');

    if (selLayout) selLayout.value = chState.layout || 'box';
    if (selFont) selFont.value = chState.fontId || 'sans';
    if (selTheme) selTheme.value = chState.theme || 'dark-glass';
    if (selBackdrop) selBackdrop.value = chState.backdrop || '';

    const customTpls = state.dskFavorites?.templates || [];
    const allTpls = [...OVERLAY_TEMPLATES, ...customTpls];

    if (tplRow) {
      tplRow.innerHTML = '';
      for (const tpl of OVERLAY_TEMPLATES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn btn-xs ${chState.layout === tpl.layout && chState.fontId === tpl.fontId && chState.backdrop === tpl.backdrop ? 'btn-dark' : ''}`;
        btn.textContent = tpl.label;
        btn.onclick = () => sendCmd({ cmd: 'DSK_APPLY_TEMPLATE', target: targetName, templateId: tpl.id, visible: true });
        tplRow.appendChild(btn);
      }
    }

    if (favRow) {
      favRow.innerHTML = '';
      const picks = state.dskFavorites?.channels?.[activeChannel]?.template || [];
      for (let i = 0; i < 4; i++) {
        const id = picks[i];
        const tpl = allTpls.find((t) => t.id === id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-xs fav-slot-btn';
        btn.textContent = tpl ? `⭐${i + 1} ${tpl.label}` : `⭐${i + 1} 空`;
        btn.title = tpl ? `套用最愛格 ${i + 1}: ${tpl.label}` : '尚未設定';
        btn.onclick = () => {
          if (tpl) sendCmd({ cmd: 'DSK_APPLY_TEMPLATE', target: targetName, templateId: tpl.id, visible: true });
        };
        favRow.appendChild(btn);
      }
    }
  }

  function applyDesignChange() {
    const isClk = activeChannel === 'clk';
    const cur = getState()?.dsk?.[isClk ? 'clock' : 'countdown'] || {};
    const cmd = isClk ? 'DSK_SET_CLOCK' : 'DSK_SET_COUNTDOWN';
    sendCmd({
      cmd,
      visible: Boolean(cur.visible),
      layout: selLayout?.value || 'box',
      fontId: selFont?.value || 'sans',
      theme: selTheme?.value || 'dark-glass',
      backdrop: selBackdrop?.value || ''
    });
  }

  populateSelects();

  chClkBtn && (chClkBtn.onclick = () => { activeChannel = 'clk'; if (getState()) renderTemplatesAndFavorites(getState()); });
  chTmrBtn && (chTmrBtn.onclick = () => { activeChannel = 'tmr'; if (getState()) renderTemplatesAndFavorites(getState()); });

  [selLayout, selFont, selTheme, selBackdrop].forEach((el) => el?.addEventListener('change', applyDesignChange));

  btnDskClock &&
    (btnDskClock.onclick = () => {
      const c = getState()?.dsk?.clock || {};
      sendCmd({
        cmd: 'DSK_SET_CLOCK',
        visible: !c.visible,
        position: selClockPos?.value || 'top-right',
        layout: selLayout?.value || c.layout,
        fontId: selFont?.value || c.fontId,
        theme: selTheme?.value || c.theme,
        backdrop: selBackdrop?.value ?? c.backdrop
      });
    });

  btnDskCd &&
    (btnDskCd.onclick = () => {
      const cd = getState()?.dsk?.countdown || {};
      sendCmd({
        cmd: 'DSK_SET_COUNTDOWN',
        visible: !cd.visible,
        seconds: Number(inpCdSec?.value) || 300,
        targetTime: (inpCdTime?.value || '').trim(),
        label: (inpCdLabel?.value || '').trim() || '距離開講',
        heading: (inpCdLabel?.value || '').trim() || '距離開講',
        autoHideOnExpire: Boolean(chkCdAutoHide?.checked),
        layout: selLayout?.value || cd.layout,
        fontId: selFont?.value || cd.fontId,
        theme: selTheme?.value || cd.theme,
        backdrop: selBackdrop?.value ?? cd.backdrop
      });
    });

  btnDskCard &&
    (btnDskCard.onclick = () => {
      const card = getState()?.dsk?.card || {};
      sendCmd({
        cmd: 'DSK_SET_CARD',
        visible: !card.visible,
        title: inpCardTitle?.value || '',
        subtitle: inpCardSub?.value || '',
        theme: selCardTheme?.value || 'dark-glass',
        fontId: selCardFont?.value || 'sans',
        clearOnCut: Boolean(chkCardClearCut?.checked)
      });
    });

  btnSaveFav &&
    (btnSaveFav.onclick = () => {
      const isClk = activeChannel === 'clk';
      const src = getState()?.dsk?.[isClk ? 'clock' : 'countdown'] || {};
      const label = `${OVERLAY_LAYOUTS[src.layout || 'box']?.label || '自訂'}`;
      sendCmd({ cmd: 'DSK_SAVE_FAVORITE', channel: activeChannel, slotIndex: 0, saveAsTemplateLabel: label });
    });

  return {
    render(state) {
      if (!state?.dsk) return;
      btnDskClock?.classList.toggle('btn-active-green', Boolean(state.dsk.clock.visible));
      if (btnDskClock) btnDskClock.textContent = state.dsk.clock.visible ? '撤下時間' : '開啟時間';
      btnDskCd?.classList.toggle('btn-active-green', Boolean(state.dsk.countdown.visible));
      if (btnDskCd) btnDskCd.textContent = state.dsk.countdown.visible ? '撤下倒數' : '啟動倒數';
      btnDskCard?.classList.toggle('btn-active-red', Boolean(state.dsk.card.visible));
      if (btnDskCard) btnDskCard.textContent = state.dsk.card.visible ? '撤下字卡' : '上字卡';
      assetsUi.render(state);
      renderTemplatesAndFavorites(state);
      if (selCardFont) selCardFont.value = state.dsk.card.fontId || 'sans';
    }
  };
}
