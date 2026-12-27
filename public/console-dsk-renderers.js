/**
 * OneStage (壹舞台) — DSK 2.0 主面板元素查詢與常用套裝卡渲染器
 * 自訂外觀彈窗（樣式／字型／背景 3 分頁）已獨立至 console-dsk-customize.js。
 */

import {
  OVERLAY_FONTS,
  OVERLAY_LAYOUTS,
  OVERLAY_THEMES,
  OVERLAY_BACKDROPS,
  OVERLAY_TEMPLATES
} from '/core/overlay-design.mjs';

export function queryDskEls($) {
  return {
    tabs: {
      tmr: $('btn-dsk-ch-tmr'),
      clk: $('btn-dsk-ch-clk'),
      dsk1: $('btn-dsk-tab-dsk1'),
      dsk2: $('btn-dsk-tab-dsk2')
    },
    paneCard: $('dsk-pane-card'), paneClk: $('dsk-pane-clk'), paneTmr: $('dsk-pane-tmr'),
    tplWrap: $('dsk-tpl-row-wrap'), tplRow: $('dsk-template-row'), coordPill: $('dsk-coord-pill'),
    btnCustomize: $('btn-dsk-customize'), btnPosReset: $('btn-dsk-pos-reset'), btnAllOff: $('btn-dsk-all-off'),
    btnCommit: $('btn-dsk-commit'), btnRevert: $('btn-dsk-revert'), btnTakeOff: $('btn-dsk-take-off'),
    draftBadge: $('dsk-draft-badge'), btnScaleDown: $('btn-dsk-scale-down'), btnScaleUp: $('btn-dsk-scale-up'),
    inpCardTitle: $('inp-card-title'), inpCardSub: $('inp-card-sub'), selCardAlign: $('sel-card-align'),
    chkCardClearCut: $('chk-card-clearcut'), selCardKey: $('sel-card-key'), btnCardPick: $('btn-card-pick-src'),
    lblCardSrc: $('lbl-card-src'), cardTextRow: $('dsk-card-text-row'),
    btnAddRundown: $('btn-dsk-add-rundown'), btnSaveLib: $('btn-dsk-save-lib'),
    selClockPos: $('sel-clock-pos'), inpClkHeading: $('inp-clk-heading'), selClockFmt: $('sel-clock-fmt'), chkClockDate: $('chk-clock-date'),
    inpCdLabel: $('inp-cd-label'), inpCdSec: $('inp-cd-sec'), inpCdMin: $('inp-cd-min'), inpCdSecPart: $('inp-cd-sec-part'),
    cdDurWrap: $('dsk-cd-dur-wrap'), selCdMode: $('sel-cd-mode'), inpCdExpired: $('inp-cd-expired'),
    inpCdTime: $('inp-cd-time'), chkCdAutoHide: $('chk-cd-autohide'), tmrLiveVal: $('dsk-tmr-live-val'),
    selLayout: $('sel-dsk-layout'), selFont: $('sel-dsk-font'), selTheme: $('sel-dsk-theme'),
    selBackdrop: $('sel-dsk-backdrop'), selCardTheme: $('sel-card-theme'), selCardFont: $('sel-card-font'),
    btnTmrSub: $('btn-tmr-sub1m'), btnTmrAdd: $('btn-tmr-add1m'), btnTmrPause: $('btn-tmr-pause'), btnTmrReset: $('btn-tmr-reset')
  };
}

export function populateDskHiddenSelects(els) {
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

const TPL_PREVIEW = {
  'fresh-bare': { kind: 'dark', text: '12:34' },
  'minimal-bare': { kind: 'dark', text: '12:34' },
  capsule: { kind: 'capsule', text: '12:34' },
  dharma: { kind: 'gold', text: '12:34' },
  course: { kind: 'paper', text: '12:34' },
  'hero-night': { kind: 'dark', text: '12:34' },
  'hero-lotus': { kind: 'gold', text: '12:34' },
  'hero-paper': { kind: 'paper', text: '12:34' },
  ring: { kind: 'ring', text: '12:34' },
  digital: { kind: 'digital', text: '12:34' }
};

export function syncDskInputsFromDraft(els, ch, draft) {
  if (ch === 'tmr') {
    const isTarget = draft.timerMode === 'targetTime';
    if (els.selCdMode) els.selCdMode.value = draft.timerMode;
    if (els.cdDurWrap) els.cdDurWrap.hidden = isTarget;
    if (els.inpCdTime) {
      els.inpCdTime.hidden = !isTarget;
      if (document.activeElement !== els.inpCdTime) els.inpCdTime.value = draft.targetTime || '';
    }
    const total = Math.max(1, Number(draft.durationSec || 300));
    if (els.inpCdMin && document.activeElement !== els.inpCdMin) els.inpCdMin.value = String(Math.floor(total / 60));
    if (els.inpCdSecPart && document.activeElement !== els.inpCdSecPart) els.inpCdSecPart.value = String(total % 60);
    if (els.inpCdSec) els.inpCdSec.value = String(total);
    if (els.inpCdLabel && document.activeElement !== els.inpCdLabel) els.inpCdLabel.value = draft.label || '';
    if (els.inpCdExpired && document.activeElement !== els.inpCdExpired) els.inpCdExpired.value = draft.expiredText || '';
    if (els.chkCdAutoHide) els.chkCdAutoHide.checked = Boolean(draft.autoHideOnExpire);
    document.querySelectorAll('[data-cd-preset]').forEach((b) => {
      b.classList.toggle('is-active', !isTarget && Number(b.dataset.cdPreset) === total);
    });
    return;
  }

  if (ch === 'clk') {
    if (els.selClockFmt) els.selClockFmt.value = draft.clockFormat || 'HH:mm';
    if (els.chkClockDate) els.chkClockDate.checked = Boolean(draft.showDate);
    if (els.inpClkHeading && document.activeElement !== els.inpClkHeading) els.inpClkHeading.value = draft.heading || '';
    return;
  }

  const isMedia = draft.sourceType === 'image' || draft.sourceType === 'ppt';
  document.querySelectorAll('[data-card-src]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.cardSrc === (draft.sourceType || 'text'));
  });
  if (els.selCardKey) { els.selCardKey.hidden = !isMedia; els.selCardKey.value = draft.keyMode || 'alpha'; }
  if (els.btnCardPick) els.btnCardPick.hidden = !isMedia;
  if (els.lblCardSrc) {
    els.lblCardSrc.hidden = !isMedia;
    els.lblCardSrc.textContent = draft.sourcePath ? draft.sourcePath.split(/[\\/]/).pop() : '尚未選檔';
  }
  if (els.cardTextRow) els.cardTextRow.hidden = isMedia;
  if (els.inpCardTitle && document.activeElement !== els.inpCardTitle) els.inpCardTitle.value = draft.title || '';
  if (els.inpCardSub && document.activeElement !== els.inpCardSub) els.inpCardSub.value = draft.subtitle || '';
  if (els.selCardAlign) els.selCardAlign.value = draft.align || (ch === 'dsk2' ? 'left' : 'center');
  if (els.chkCardClearCut) els.chkCardClearCut.checked = Boolean(draft.clearOnCut);
}

export function resolveSlotTemplate(state, ch, slotIndex) {
  const allTpls = [...OVERLAY_TEMPLATES, ...(state?.dskFavorites?.templates || [])];
  const defaults = ch === 'clk'
    ? ['minimal-bare', 'capsule', 'digital', 'dharma']
    : ['fresh-bare', 'dharma', 'course', 'ring'];
  const favSlots = state?.dskFavorites?.channels?.[ch]?.template || [];
  const defId = defaults[slotIndex] || defaults[0];
  return allTpls.find((t) => t.id === (favSlots[slotIndex] || defId))
    || OVERLAY_TEMPLATES.find((t) => t.id === defId)
    || null;
}

export function renderDskTemplateCards({ els, state, activeCh, draft, onPickTemplate, onRenameTemplate }) {
  const isCard = activeCh === 'dsk1' || activeCh === 'dsk2';
  if (!els.tplRow || isCard) return;

  els.tplRow.replaceChildren();
  for (let idx = 0; idx < 4; idx++) {
    const tpl = resolveSlotTemplate(state, activeCh, idx);
    if (!tpl) continue;
    const pv = TPL_PREVIEW[tpl.id] || { kind: tpl.theme === 'warm-light' ? 'paper' : 'gold', text: '12:34' };
    const slot = document.createElement('div');
    slot.className = 'dsk-tpl-slot';
    const card = document.createElement('button');
    card.type = 'button';
    const selected = draft.layout === tpl.layout && draft.backdrop === tpl.backdrop && draft.theme === tpl.theme;
    card.className = `dsk-visual-card ${selected ? 'is-selected' : ''}`;
    card.title = '點擊套用（右鍵或點右上角 ✎ 改名）';
    card.innerHTML = `<div class="dsk-tpl-thumb" data-preview="${pv.kind}"><span>${pv.text}</span></div><span class="dsk-card-name">${tpl.label}</span>`;
    card.onclick = () => onPickTemplate(tpl);
    card.oncontextmenu = (ev) => { ev.preventDefault(); onRenameTemplate?.(idx, tpl); };
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'dsk-tpl-rename-btn';
    editBtn.textContent = '✎';
    editBtn.title = '修改套裝名稱';
    editBtn.setAttribute('aria-label', `修改 ${tpl.label} 名稱`);
    editBtn.onclick = (ev) => { ev.stopPropagation(); onRenameTemplate?.(idx, tpl); };
    slot.append(card, editBtn);
    els.tplRow.appendChild(slot);
  }
}
