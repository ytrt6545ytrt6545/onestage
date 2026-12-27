/**
 * OneStage (壹舞台) — 舊版雙欄 DSK 疊加素材工作台 ＋ ATEM 4 軌獨立通道控台
 * 支援獨立雙層：DSK 1 · 字幕 (state.dsk.card) 與 DSK 2 · 角標 (state.dsk.badge) 可同時獨立開關。
 * 所有動作全走 CommandBus（AI 100% 同源對等）。
 */

import {
  OVERLAY_FONTS,
  OVERLAY_LAYOUTS,
  OVERLAY_THEMES,
  OVERLAY_BACKDROPS,
  OVERLAY_TEMPLATES,
  resolveFontCssFamily
} from '/core/overlay-design.mjs';
import { createDskAssetsUi } from './console-dsk-assets-ui.js';
import { createDskPicker } from './console-dsk-picker.js';
import { DSK_STUDIO_HTML } from './console-dsk-studio-html.js';
import { hydrateStaticIcons, setIconText } from './console-icons.js';

const TPL_PREVIEW = {
  capsule: { kind: 'capsule', text: '12:34' },
  dharma: { kind: 'gold', text: '12:34' },
  course: { kind: 'paper', text: '12:34' },
  'hero-night': { kind: 'dark', text: '12:34' },
  'hero-lotus': { kind: 'gold', text: '12:34' },
  'hero-paper': { kind: 'paper', text: '12:34' },
  ring: { kind: 'ring', text: '12:34' },
  digital: { kind: 'digital', text: '12:34' }
};

function fmtClock(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function fmtRemain(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

export function createConsoleDskUi({ getState, sendCmd }) {
  const tabRoot = document.getElementById('tab-dsk');
  if (tabRoot) { tabRoot.innerHTML = DSK_STUDIO_HTML; hydrateStaticIcons(tabRoot); }
  const $ = (id) => document.getElementById(id);

  const els = {
    tabs: { dsk1: $('btn-dsk-tab-dsk1'), dsk2: $('btn-dsk-tab-dsk2'), clk: $('btn-dsk-ch-clk'), tmr: $('btn-dsk-ch-tmr') },
    paneCard: $('dsk-pane-card'), paneClk: $('dsk-pane-clk'), paneTmr: $('dsk-pane-tmr'),
    tplWrap: $('dsk-tpl-row-wrap'), tplRow: $('dsk-template-row'),
    fontCards: $('dsk-font-cards'), layoutWrap: $('dsk-layout-pills-wrap'), layoutPills: $('dsk-layout-pills'),
    themePills: $('dsk-theme-pills'), favRow: $('dsk-fav-row'), coordPill: $('dsk-coord-pill'),
    btnSaveFav: $('btn-dsk-save-fav'), btnReset: $('btn-dsk-reset'), btnApplyCur: $('btn-dsk-apply-cur'),
    btnWebfont: $('btn-dsk-webfont'), btnAllOff: $('btn-dsk-all-off'),
    inpCardTitle: $('inp-card-title'), inpCardSub: $('inp-card-sub'), selCardAlign: $('sel-card-align'),
    chkCardClearCut: $('chk-card-clearcut'), selCardKey: $('sel-card-key'), btnCardPick: $('btn-card-pick-src'),
    lblCardSrc: $('lbl-card-src'), cardTextRow: $('dsk-card-text-row'),
    btnAddRundown: $('btn-dsk-add-rundown'), btnSaveLib: $('btn-dsk-save-lib'), selClockPos: $('sel-clock-pos'), inpClkHeading: $('inp-clk-heading'),
    inpCdLabel: $('inp-cd-label'), inpCdSec: $('inp-cd-sec'), inpCdMin: $('inp-cd-min'), inpCdSecPart: $('inp-cd-sec-part'),
    selCdMode: $('sel-cd-mode'), inpCdExpired: $('inp-cd-expired'), inpCdTime: $('inp-cd-time'), chkCdAutoHide: $('chk-cd-autohide'),
    selClockFmt: $('sel-clock-fmt'), chkClockDate: $('chk-clock-date'), atemCoordTmr: $('atem-coord-tmr'),
    selLayout: $('sel-dsk-layout'), selFont: $('sel-dsk-font'), selTheme: $('sel-dsk-theme'),
    selBackdrop: $('sel-dsk-backdrop'), selCardTheme: $('sel-card-theme'), selCardFont: $('sel-card-font'),
    btnClock: $('btn-dsk-clock'), btnCd: $('btn-dsk-cd'), btnCard: $('btn-dsk-card'),
    btnTmrSub: $('btn-tmr-sub1m'), btnTmrAdd: $('btn-tmr-add1m'), btnTmrPause: $('btn-tmr-pause'), btnTmrReset: $('btn-tmr-reset')
  };

  let activeCh = 'tmr'; // 'dsk1' | 'dsk2' | 'clk' | 'tmr'
  const assetsUi = createDskAssetsUi({
    getState, sendCmd,
    selects: { font: els.selFont, cardFont: els.selCardFont, backdrop: els.selBackdrop }
  });
  const picker = createDskPicker({ getState, sendCmd });

  function populateHiddenSelects() {
    if (els.selLayout) {
      els.selLayout.innerHTML = Object.values(OVERLAY_LAYOUTS).map((l) => `<option value="${l.id}">${l.label}</option>`).join('');
    }
    for (const sel of [els.selFont, els.selCardFont]) {
      if (sel) sel.innerHTML = OVERLAY_FONTS.map((f) => `<option value="${f.id}">${f.category}·${f.label}</option>`).join('');
    }
    for (const sel of [els.selTheme, els.selCardTheme]) {
      if (sel) sel.innerHTML = OVERLAY_THEMES.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');
    }
    if (els.selBackdrop) {
      els.selBackdrop.innerHTML = OVERLAY_BACKDROPS.map((b) => `<option value="${b.id}">${b.label}</option>`).join('');
    }
  }

  const getLayerState = (st, ch = activeCh) => {
    if (!st?.dsk) return {};
    return ch === 'dsk1' ? st.dsk.card : ch === 'dsk2' ? st.dsk.badge : ch === 'clk' ? st.dsk.clock : st.dsk.countdown;
  };

  function sendChannelPatch(ch, patch, keepVisible = true) {
    const cur = getLayerState(getState(), ch);
    const visible = keepVisible ? Boolean(cur.visible) : patch.visible;
    if (ch === 'dsk1' || ch === 'dsk2') {
      return sendCmd({ cmd: 'DSK_SET_CARD', channel: ch, visible, ...patch });
    }
    if (ch === 'clk') return sendCmd({ cmd: 'DSK_SET_CLOCK', visible, ...patch });
    return sendCmd({ cmd: 'DSK_SET_COUNTDOWN', visible, ...patch });
  }

  function renderDesignArea(state) {
    const isCard = activeCh === 'dsk1' || activeCh === 'dsk2';
    Object.entries(els.tabs).forEach(([k, btn]) => btn?.classList.toggle('is-active', k === activeCh));
    document.querySelectorAll('.dsk-atem-row').forEach((r) => r.classList.toggle('is-selected', r.dataset.atemCh === activeCh));
    if (els.paneCard) els.paneCard.hidden = !isCard;
    if (els.paneClk) els.paneClk.hidden = activeCh !== 'clk';
    if (els.paneTmr) els.paneTmr.hidden = activeCh !== 'tmr';
    if (els.tplWrap) els.tplWrap.hidden = isCard;
    if (els.layoutWrap) els.layoutWrap.hidden = isCard;

    const layer = getLayerState(state, activeCh);
    if (els.coordPill) {
      const lbl = activeCh.toUpperCase();
      els.coordPill.textContent = `${lbl} · X ${Math.round(layer.posX ?? 50)}% · Y ${Math.round(layer.posY ?? (activeCh === 'dsk1' ? 86 : 10))}% · ${Math.round((layer.scale ?? 1) * 100)}%`;
    }
    if (els.selClockFmt && activeCh === 'clk') els.selClockFmt.value = layer.clockFormat || 'HH:mm';
    if (els.chkClockDate && activeCh === 'clk') els.chkClockDate.checked = Boolean(layer.showDate);
    if (els.selCdMode) {
      const isTarget = (els.selCdMode.value || layer.timerMode) === 'targetTime';
      if (els.inpCdMin) els.inpCdMin.hidden = isTarget;
      if (els.inpCdSecPart) els.inpCdSecPart.hidden = isTarget;
      if (els.inpCdTime) els.inpCdTime.hidden = !isTarget;
    }

    if (els.tplRow && !isCard) {
      els.tplRow.innerHTML = '';
      const defaults = activeCh === 'clk' ? ['capsule', 'digital', 'dharma', 'hero-lotus'] : ['dharma', 'course', 'hero-lotus', 'ring'];
      const favSlots = state.dskFavorites?.channels?.[activeCh]?.template || [];
      const allTpls = [...OVERLAY_TEMPLATES, ...(state.dskFavorites?.templates || [])];
      const targetName = activeCh === 'clk' ? 'clock' : 'countdown';
      defaults.forEach((defId, idx) => {
        const id = favSlots[idx] || defId;
        const tpl = allTpls.find((t) => t.id === id) || OVERLAY_TEMPLATES.find((t) => t.id === defId);
        if (!tpl) return;
        const pv = TPL_PREVIEW[tpl.id] || { kind: tpl.theme === 'warm-light' ? 'paper' : 'gold', text: '12:34' };
        const wrap = document.createElement('div');
        wrap.className = 'dsk-card-slot-wrap';
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `dsk-visual-card ${layer.layout === tpl.layout && layer.backdrop === tpl.backdrop && layer.theme === tpl.theme ? 'is-selected' : ''}`;
        card.innerHTML = `<div class="dsk-tpl-thumb" data-preview="${pv.kind}"><span>${pv.text}</span></div><span class="dsk-card-name">${tpl.label}</span>`;
        card.onclick = () => sendCmd({ cmd: 'DSK_APPLY_TEMPLATE', target: targetName, templateId: tpl.id, visible: true });
        const acts = document.createElement('div');
        acts.className = 'dsk-card-actions';
        const bRep = document.createElement('button'); bRep.type = 'button'; bRep.className = 'dsk-card-act-btn'; bRep.textContent = '更換';
        bRep.onclick = () => picker.open({ kind: 'template', channel: activeCh, slotIndex: idx });
        const bClr = document.createElement('button'); bClr.type = 'button'; bClr.className = 'dsk-card-act-btn'; bClr.textContent = '×';
        bClr.onclick = () => sendCmd({ cmd: 'DSK_SAVE_FAVORITE', channel: activeCh, kind: 'template', slotIndex: idx, value: '' });
        acts.append(bRep, bClr);
        wrap.append(card, acts);
        els.tplRow.appendChild(wrap);
      });
    }

    if (els.fontCards) {
      els.fontCards.innerHTML = '';
      const defFonts = isCard ? ['sans', 'serif', 'kai', 'round'] : ['serif', 'kai', 'bebas', 'digital'];
      const favCh = isCard ? 'card' : activeCh;
      const favFonts = state.dskFavorites?.channels?.[favCh]?.font || [];
      const userFonts = state.dsk?.assets?.fonts || [];
      defFonts.forEach((defId, idx) => {
        const fId = favFonts[idx] || defId;
        const f = OVERLAY_FONTS.find((x) => x.id === fId) || userFonts.find((x) => x.id === fId) || OVERLAY_FONTS.find((x) => x.id === defId);
        if (!f) return;
        const wrap = document.createElement('div');
        wrap.className = 'dsk-card-slot-wrap';
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `dsk-visual-card ${layer.fontId === f.id ? 'is-selected' : ''}`;
        const sample = (fId === 'bebas' || fId === 'digital') ? '12:34' : '法會 12:34';
        card.innerHTML = `<span class="dsk-font-sample" style="font-family:${resolveFontCssFamily(f.id, true)}">${sample}</span><span class="dsk-card-name">${f.label}</span>`;
        card.onclick = () => sendChannelPatch(activeCh, { fontId: f.id });
        const acts = document.createElement('div');
        acts.className = 'dsk-card-actions';
        const bRep = document.createElement('button'); bRep.type = 'button'; bRep.className = 'dsk-card-act-btn'; bRep.textContent = '更換';
        bRep.onclick = () => picker.open({ kind: 'font', channel: activeCh, slotIndex: idx });
        const bClr = document.createElement('button'); bClr.type = 'button'; bClr.className = 'dsk-card-act-btn'; bClr.textContent = '×';
        bClr.onclick = () => sendCmd({ cmd: 'DSK_SAVE_FAVORITE', channel: favCh, kind: 'font', slotIndex: idx, value: '' });
        acts.append(bRep, bClr);
        wrap.append(card, acts);
        els.fontCards.appendChild(wrap);
      });
    }

    if (els.layoutPills && !isCard) {
      els.layoutPills.innerHTML = '';
      for (const l of Object.values(OVERLAY_LAYOUTS)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `dsk-pill-btn ${layer.layout === l.id ? 'is-active' : ''}`;
        b.textContent = l.label;
        b.onclick = () => sendChannelPatch(activeCh, { layout: l.id });
        els.layoutPills.appendChild(b);
      }
    }

    if (els.themePills) {
      els.themePills.innerHTML = '';
      for (const t of OVERLAY_THEMES) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `dsk-pill-btn ${layer.theme === t.id ? 'is-active' : ''}`;
        b.textContent = t.label;
        b.onclick = () => sendChannelPatch(activeCh, { theme: t.id });
        els.themePills.appendChild(b);
      }
    }

    if (els.favRow) {
      els.favRow.innerHTML = '';
      const favKey = isCard ? 'card' : activeCh;
      const allTpls = [...OVERLAY_TEMPLATES, ...(state.dskFavorites?.templates || [])];
      const picks = state.dskFavorites?.channels?.[favKey]?.template || [];
      for (let i = 0; i < 4; i++) {
        const tpl = allTpls.find((t) => t.id === picks[i]);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-xs fav-slot-btn';
        setIconText(b, 'star', tpl ? `${i + 1} ${tpl.label}` : `${i + 1}`);
        b.onclick = () => {
          if (tpl && !isCard) sendCmd({ cmd: 'DSK_APPLY_TEMPLATE', target: activeCh === 'clk' ? 'clock' : 'countdown', templateId: tpl.id, visible: true });
        };
        els.favRow.appendChild(b);
      }
    }

    if (els.selLayout && !isCard) els.selLayout.value = layer.layout || 'box';
    if (els.selFont && !isCard) els.selFont.value = layer.fontId || 'sans';
    if (els.selTheme && !isCard) els.selTheme.value = layer.theme || 'dark-glass';
    if (els.selBackdrop && !isCard) els.selBackdrop.value = layer.backdrop || '';
    if (els.selCardAlign && isCard) els.selCardAlign.value = layer.align || (activeCh === 'dsk2' ? 'left' : 'center');
    if (els.chkCardClearCut && isCard) els.chkCardClearCut.checked = Boolean(layer.clearOnCut);
    if (isCard) {
      const srcType = layer.sourceType || 'text';
      const isMedia = srcType === 'image' || srcType === 'ppt';
      document.querySelectorAll('[data-card-src]').forEach((b) => b.classList.toggle('is-active', b.dataset.cardSrc === srcType));
      if (els.selCardKey) { els.selCardKey.hidden = !isMedia; els.selCardKey.value = layer.keyMode || 'alpha'; }
      if (els.btnCardPick) els.btnCardPick.hidden = !isMedia;
      if (els.lblCardSrc) { els.lblCardSrc.hidden = !isMedia; els.lblCardSrc.textContent = layer.sourcePath ? layer.sourcePath.split(/[\\/]/).pop() : '尚未選檔'; }
      if (els.cardTextRow) els.cardTextRow.hidden = isMedia;
    }
  }

  function renderAtemConsole(state) {
    const dsk = state.dsk || {};
    const nowMs = Date.now();
    const bindRow = (ch, layer, valText, isEmpty) => {
      const valEl = $(`atem-val-${ch}`);
      const tieEl = $(`atem-tie-${ch}`);
      const onEl = $(`atem-on-${ch}`);
      if (valEl) { valEl.textContent = valText; valEl.classList.toggle('is-empty', Boolean(isEmpty)); }
      tieEl?.classList.toggle('is-tie', Boolean(layer?.tie));
      onEl?.classList.toggle('is-onair', Boolean(layer?.visible));
    };
    bindRow('dsk1', dsk.card, dsk.card?.title || '(字幕未裝填)', !dsk.card?.title);
    bindRow('dsk2', dsk.badge, dsk.badge?.title || '(角標未裝填)', !dsk.badge?.title);
    bindRow('clk', dsk.clock, fmtClock(nowMs), false);
    const cd = dsk.countdown || {};
    const rem = cd.paused ? (cd.pausedRemainMs || 0) : Math.max(0, (cd.endAtMs || 0) - nowMs);
    bindRow('tmr', cd, cd.visible || cd.paused ? fmtRemain(rem) : fmtRemain((cd.durationSec || 300) * 1000), false);
    if (els.btnTmrPause) setIconText(els.btnTmrPause, cd.paused ? 'play' : 'pause', cd.paused ? '繼續' : '暫停');
    if (els.atemCoordTmr) els.atemCoordTmr.textContent = `X ${Math.round(cd.posX ?? 50)}% · Y ${Math.round(cd.posY ?? 10)}%`;
  }

  function switchTab(ch) {
    activeCh = ch;
    const st = getState();
    if (st) {
      if (ch === 'dsk1' || ch === 'dsk2') {
        const layer = getLayerState(st, ch);
        if (els.inpCardTitle) els.inpCardTitle.value = layer.title || '';
        if (els.inpCardSub) els.inpCardSub.value = layer.subtitle || '';
      }
      renderDesignArea(st);
    }
  }

  Object.entries(els.tabs).forEach(([k, btn]) => btn && (btn.onclick = () => switchTab(k)));
  document.querySelectorAll('.dsk-atem-row').forEach((row) => {
    row.addEventListener('click', (ev) => {
      if (ev.target.closest('button')) return;
      switchTab(row.dataset.atemCh);
    });
  });

  // ATEM 右側 4 軌按鈕（ON AIR=硬切 0ms、AUTO=450ms 平滑淡入淡出、TIE=跟隨 DECK_CUT）
  const fireAtemToggle = (ch, fadeMs) => {
    const layer = getLayerState(getState(), ch);
    const next = !layer?.visible;
    if (ch === 'dsk1' || ch === 'dsk2') {
      const patch = { visible: next, fadeMs };
      if (next && !layer?.title && activeCh === ch && els.inpCardTitle?.value.trim()) {
        patch.title = els.inpCardTitle.value.trim();
        patch.subtitle = els.inpCardSub?.value.trim() || '';
      }
      sendCmd({ cmd: 'DSK_SET_CARD', channel: ch, ...patch });
    } else if (ch === 'clk') {
      sendCmd({ cmd: 'DSK_SET_CLOCK', visible: next, fadeMs, position: els.selClockPos?.value || 'top-right' });
    } else {
      sendCmd({ ...buildCdPayload(next), fadeMs });
    }
  };
  for (const ch of ['dsk1', 'dsk2', 'clk', 'tmr']) {
    $(`atem-on-${ch}`)?.addEventListener('click', () => fireAtemToggle(ch, 0));
    $(`atem-auto-${ch}`)?.addEventListener('click', () => fireAtemToggle(ch, 450));
    $(`atem-tie-${ch}`)?.addEventListener('click', () => {
      const cur = getLayerState(getState(), ch);
      const nextTie = !cur?.tie;
      if (ch === 'dsk1' || ch === 'dsk2') {
        const patch = { visible: Boolean(cur.visible), tie: nextTie };
        if (nextTie && !cur.title && activeCh === ch && els.inpCardTitle?.value.trim()) {
          patch.title = els.inpCardTitle.value.trim();
          patch.subtitle = els.inpCardSub?.value.trim() || '';
        }
        sendCmd({ cmd: 'DSK_SET_CARD', channel: ch, ...patch });
      } else if (ch === 'clk') sendCmd({ cmd: 'DSK_SET_CLOCK', visible: Boolean(cur.visible), tie: nextTie });
      else sendCmd({ cmd: 'DSK_SET_COUNTDOWN', visible: Boolean(cur.visible), tie: nextTie });
    });
  }

  els.btnAllOff && (els.btnAllOff.onclick = () => sendCmd({ cmd: 'DSK_ALL_OFF' }));
  els.btnTmrSub && (els.btnTmrSub.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', deltaSec: -60 }));
  els.btnTmrAdd && (els.btnTmrAdd.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', deltaSec: 60 }));
  els.btnTmrPause && (els.btnTmrPause.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', togglePause: true }));
  els.btnTmrReset && (els.btnTmrReset.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', reset: true }));

  const buildCdPayload = (visible) => {
    const mode = els.selCdMode?.value || 'duration';
    const secs = Math.max(1, (Number(els.inpCdMin?.value || 0) * 60) + Number(els.inpCdSecPart?.value || 0));
    if (els.inpCdSec) els.inpCdSec.value = String(secs);
    return {
      cmd: 'DSK_SET_COUNTDOWN', visible, timerMode: mode, seconds: secs,
      label: els.inpCdLabel?.value.trim() || '距離開講',
      expiredText: els.inpCdExpired?.value.trim() || '時間到',
      targetTime: mode === 'targetTime' ? (els.inpCdTime?.value.trim() || '') : '',
      autoHideOnExpire: Boolean(els.chkCdAutoHide?.checked)
    };
  };

  els.btnApplyCur && (els.btnApplyCur.onclick = () => {
    if (activeCh === 'dsk1' || activeCh === 'dsk2') {
      sendCmd({ cmd: 'DSK_SET_CARD', channel: activeCh, visible: true, title: els.inpCardTitle?.value.trim() || '', subtitle: els.inpCardSub?.value.trim() || '', align: els.selCardAlign?.value || 'center', clearOnCut: Boolean(els.chkCardClearCut?.checked) });
    } else if (activeCh === 'clk') {
      sendCmd({ cmd: 'DSK_SET_CLOCK', visible: true, position: els.selClockPos?.value || 'top-right', clockFormat: els.selClockFmt?.value || 'HH:mm', showDate: Boolean(els.chkClockDate?.checked), heading: els.inpClkHeading?.value.trim() || '' });
    } else {
      sendCmd(buildCdPayload(true));
    }
  });

  els.btnReset && (els.btnReset.onclick = () => {
    const pos = activeCh === 'dsk1' ? { posX: 50, posY: 86 } : activeCh === 'dsk2' ? { posX: 12, posY: 8 } : activeCh === 'clk' ? { posX: 88, posY: 8 } : { posX: 50, posY: 10 };
    sendCmd({ cmd: 'DSK_SET_TRANSFORM', channel: activeCh, ...pos, scale: 1 });
    sendChannelPatch(activeCh, { theme: 'dark-glass', fontId: activeCh === 'clk' ? 'round' : 'sans' });
  });
  els.selCdMode?.addEventListener('change', () => { const st = getState(); if (st) renderDesignArea(st); });
  els.selClockFmt?.addEventListener('change', () => sendChannelPatch('clk', { clockFormat: els.selClockFmt.value }));
  els.chkClockDate?.addEventListener('change', () => sendChannelPatch('clk', { showDate: Boolean(els.chkClockDate.checked) }));
  els.btnSaveFav && (els.btnSaveFav.onclick = () => sendCmd({ cmd: 'DSK_SAVE_FAVORITE', channel: activeCh === 'clk' ? 'clk' : activeCh === 'tmr' ? 'tmr' : 'card', slotIndex: 0, saveAsTemplateLabel: '我的版型' }));
  els.selBackdrop?.addEventListener('change', () => sendChannelPatch(activeCh, { backdrop: els.selBackdrop.value }));
  els.selClockPos?.addEventListener('change', () => sendCmd({ cmd: 'DSK_SET_CLOCK', visible: Boolean(getState()?.dsk?.clock?.visible), position: els.selClockPos.value }));
  els.selCardAlign?.addEventListener('change', () => sendChannelPatch(activeCh, { align: els.selCardAlign.value }));
  els.chkCardClearCut?.addEventListener('change', () => sendChannelPatch(activeCh, { clearOnCut: Boolean(els.chkCardClearCut.checked) }));
  els.selCardKey?.addEventListener('change', () => sendChannelPatch(activeCh, { keyMode: els.selCardKey.value }));
  document.querySelectorAll('[data-card-src]').forEach((b) => {
    b.onclick = () => sendChannelPatch(activeCh, { sourceType: b.dataset.cardSrc });
  });
  els.btnCardPick?.addEventListener('click', async () => {
    const srcType = getLayerState(getState(), activeCh)?.sourceType || 'image';
    const fp = await window.onestage?.pickFile?.(srcType === 'ppt' ? 'library' : 'dskImage', 'dskKeySource');
    if (fp) sendChannelPatch(activeCh, { sourceType: srcType, sourcePath: fp }, false);
  });
  const saveDskAsCue = (cmd) => {
    const layer = getLayerState(getState(), activeCh) || {};
    const title = (activeCh === 'dsk1' || activeCh === 'dsk2') ? (layer.title || `DSK ${activeCh.toUpperCase()}`) : (activeCh === 'clk' ? '現在時間 DSK' : (layer.label || '倒數計時 DSK'));
    sendCmd({ cmd, type: 'dsk', title, source: `dsk://${activeCh}`, meta: { dsk: { channel: activeCh, snapshot: structuredClone(layer) } } });
  };
  els.btnAddRundown && (els.btnAddRundown.onclick = () => saveDskAsCue('RUNDOWN_ADD'));
  els.btnSaveLib && (els.btnSaveLib.onclick = () => saveDskAsCue('LIBRARY_ADD'));
  els.btnWebfont && (els.btnWebfont.onclick = () => picker.open({ kind: 'font', channel: activeCh, slotIndex: 0, tab: 'webfont' }));

  populateHiddenSelects();

  return {
    render(state) {
      if (!state?.dsk) return;
      assetsUi.render(state);
      renderDesignArea(state);
      renderAtemConsole(state);
    }
  };
}
