/**
 * OneStage (壹舞台) — DSK 2.0「自訂外觀」彈窗控制器（iPhone / 剪映式）
 * - 上方：16:9 即時預覽（邊點邊看，不盲調）。
 * - 下方：3 個單純分頁「樣式｜字型｜背景」，全面消滅「更換 ×」與獨立資產文字盒。
 * - 所有內建＋已匯入字型／背景直接攤成視覺縮圖格，最後一格為「＋」匯入／下載行動卡。
 */

import {
  OVERLAY_FONTS,
  OVERLAY_LAYOUTS,
  OVERLAY_THEMES,
  OVERLAY_SHADOWS,
  OVERLAY_BACKDROPS,
  resolveFontCssFamily
} from '/core/overlay-design.mjs';
import { buildPreviewDskState } from '/core/dsk-draft-logic.mjs';
import { resolveSlotTemplate } from './console-dsk-renderers.js';
import { mountDskElements, updateDskElements } from './shared-dsk.js';

const THEME_SWATCHES = Object.freeze({
  'dark-glass': { short: '黑玻', bg: '#161a24', border: 'rgba(255,255,255,0.32)', fg: '#fafafa' },
  'warm-light': { short: '暖白', bg: '#f4f0e6', border: 'rgba(24,24,27,0.22)', fg: '#18181b' },
  'gold-classic': { short: '黑金', bg: '#1a140c', border: '#d9b362', fg: '#fde68a' },
  'text-shadow': { short: '純字', bg: 'repeating-conic-gradient(#334155 0% 25%, #1e293b 0% 50%) 50% / 12px 12px', border: 'rgba(255,255,255,0.45)', fg: '#ffffff' },
  'broadcast-red': { short: '亮紅', bg: '#201016', border: '#e11d48', fg: '#fda4af' }
});

const BACKDROP_THUMBS = Object.freeze({
  '': { label: '無背景', bg: '#111827' },
  night: { label: '靜夜藍', bg: 'radial-gradient(circle at 50% 35%, #1e3a8a 0%, #0f172a 60%, #020617 100%)' },
  lotus: { label: '墨金蓮華', bg: 'radial-gradient(circle at 50% 50%, #78350f 0%, #1c140d 62%, #0c0905 100%)' },
  paper: { label: '米紙祥雲', bg: 'linear-gradient(135deg, #fbf6ea 0%, #e9dec4 100%)', light: true },
  'frame-gold': { label: '金框蓮華', bg: 'linear-gradient(135deg, #1b150e 0%, #2d2213 100%)', ring: '#d9b362' },
  'frame-paper': { label: '素雅紙卡', bg: 'linear-gradient(135deg, #faf5e8 0%, #efe6d0 100%)', light: true, ring: '#a8926a' }
});

const LAYOUT_SHORT = Object.freeze({
  bare: { icon: 'Aa', label: '無' },
  box: { icon: '▭', label: '小膠囊' },
  plaque: { icon: '▤', label: '牌匾' },
  ring: { icon: '◯', label: '環形進度' },
  hero: { icon: '⬜', label: '全螢幕' }
});

export function createDskCustomizeDialog({
  getState,
  getActiveCh,
  getDraft,
  onDraftPatch,
  onResetStyle,
  onOpenPicker,
  sendCmd
}) {
  const dlg = document.getElementById('dsk-customize-dialog');
  if (!dlg) return { open() {}, render() {}, tick() {}, isOpen: () => false };

  const btnClose = document.getElementById('btn-dsk-customize-close');
  const btnBgTab = document.getElementById('btn-dlg-tab-backdrop');
  const previewLayer = document.getElementById('dsk-dlg-preview-layer');
  const previewRefs = previewLayer ? mountDskElements(previewLayer) : null;
  const layoutWrap = document.getElementById('dsk-layout-pills-wrap');
  const layoutGrid = document.getElementById('dsk-layout-pills');
  const swatchGrid = document.getElementById('dsk-theme-pills');
  const shadowGrid = document.getElementById('dsk-shadow-pills');
  const shadowCustomBar = document.getElementById('dsk-shadow-custom-bar');
  const inpShadowColor = document.getElementById('inp-dsk-shadow-color');
  const rngShadowBlur = document.getElementById('rng-dsk-shadow-blur');
  const lblShadowBlur = document.getElementById('lbl-dsk-shadow-blur');
  const rngShadowOffset = document.getElementById('rng-dsk-shadow-offset');
  const lblShadowOffset = document.getElementById('lbl-dsk-shadow-offset');
  const fontGrid = document.getElementById('dsk-font-cards');
  const inpTextColor = document.getElementById('inp-dsk-text-color');
  const btnColorAuto = document.getElementById('btn-dsk-text-color-auto');
  const bgGrid = document.getElementById('dsk-backdrop-grid');
  const bgHint = document.getElementById('dsk-backdrop-box-hint');
  const msgEl = document.getElementById('dsk-asset-msg');
  const btnReset = document.getElementById('btn-dsk-reset');
  const btnSaveFav = document.getElementById('btn-dsk-save-fav');
  const selSaveSlot = document.getElementById('sel-dsk-save-slot');
  const inpSaveName = document.getElementById('inp-dsk-save-name');
  const syncSaveName = () => {
    if (inpSaveName && document.activeElement !== inpSaveName) {
      inpSaveName.value = resolveSlotTemplate(getState(), getActiveCh(), Number(selSaveSlot?.value || 0))?.label || '';
    }
  };

  let activeTab = 'style';
  let saveFeedbackTimer = null;
  const say = (t) => { if (msgEl) msgEl.textContent = t || ''; };

  function syncPreview(state, nowMs = Date.now()) {
    if (!dlg.open || !previewRefs || !state?.dsk) return;
    const ch = getActiveCh();
    const draft = getDraft();
    if (!draft) return;
    const previewState = buildPreviewDskState(state.dsk, ch, draft, nowMs);
    updateDskElements(previewRefs, previewState, nowMs);
    previewLayer.querySelectorAll('[data-dsk-ch]').forEach((el) => {
      el.hidden = el.dataset.dskCh !== ch || !previewState?.[ch === 'dsk1' ? 'card' : ch === 'dsk2' ? 'badge' : ch === 'clk' ? 'clock' : 'countdown']?.visible;
      el.style.pointerEvents = 'none';
    });
  }

  function applyTabVisibility() {
    const ch = getActiveCh();
    const isCard = ch === 'dsk1' || ch === 'dsk2';
    if (btnBgTab) btnBgTab.hidden = isCard;
    if (isCard && activeTab === 'backdrop') activeTab = 'style';
    dlg.querySelectorAll('[data-dlg-tab]').forEach((b) => {
      const on = b.dataset.dlgTab === activeTab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    const panes = {
      style: document.getElementById('dsk-dlg-pane-style'),
      font: document.getElementById('dsk-dlg-pane-font'),
      backdrop: document.getElementById('dsk-dlg-pane-backdrop')
    };
    Object.entries(panes).forEach(([k, el]) => { if (el) el.hidden = k !== activeTab; });
  }

  function makeDeleteBtn(label, onClick) {
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'dsk-tile-del';
    del.textContent = '×';
    del.title = `刪除 ${label}`;
    del.setAttribute('aria-label', `刪除 ${label}`);
    del.onclick = (ev) => {
      ev.stopPropagation();
      onClick();
    };
    return del;
  }

  async function importAsset(kind, cmd) {
    const filePath = await window.onestage?.pickFile?.(kind);
    if (!filePath) return;
    say('匯入中…');
    const res = await sendCmd({ cmd, filePath });
    if (res?.ok === false) {
      say(`失敗：${res.error || res.code}`);
      return;
    }
    say('已匯入並套用至預覽');
    const id = res?.result?.asset?.id;
    if (!id) return;
    if (kind === 'dskFont') {
      onDraftPatch({ fontId: id });
    } else {
      const cur = getDraft();
      const nextLayout = cur?.layout === 'box' || cur?.layout === 'bare' ? 'plaque' : cur?.layout;
      onDraftPatch({ backdrop: id, layout: nextLayout });
    }
  }

  function renderStylePane(draft, isCard) {
    if (layoutWrap) layoutWrap.hidden = isCard;
    if (layoutGrid && !isCard) {
      layoutGrid.replaceChildren();
      for (const l of Object.values(OVERLAY_LAYOUTS)) {
        const meta = LAYOUT_SHORT[l.id] || { icon: '▭', label: l.label };
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `dsk-layout-tile ${draft.layout === l.id ? 'is-selected' : ''}`;
        b.innerHTML = `<span class="dsk-layout-icon">${meta.icon}</span><span class="dsk-card-name">${l.label}</span>`;
        b.onclick = () => onDraftPatch({ layout: l.id });
        layoutGrid.appendChild(b);
      }
    }
    if (swatchGrid) {
      swatchGrid.replaceChildren();
      for (const t of OVERLAY_THEMES) {
        const sw = THEME_SWATCHES[t.id] || { short: t.label, bg: '#18181b', border: '#52525b', fg: '#fff' };
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `dsk-swatch-btn ${draft.theme === t.id ? 'is-selected' : ''}`;
        b.title = t.label;
        const dot = document.createElement('span');
        dot.className = 'dsk-swatch-dot';
        dot.style.background = sw.bg;
        dot.style.borderColor = sw.border;
        dot.style.color = sw.fg;
        dot.textContent = 'Aa';
        const lbl = document.createElement('span');
        lbl.className = 'dsk-card-name';
        lbl.textContent = sw.short;
        b.append(dot, lbl);
        b.onclick = () => onDraftPatch({ theme: t.id });
        swatchGrid.appendChild(b);
      }
    }
    if (shadowGrid) {
      shadowGrid.replaceChildren();
      const curShadow = draft.shadowStyle === 'glow' ? 'custom' : (draft.shadowStyle || 'soft');
      for (const s of OVERLAY_SHADOWS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `dsk-shadow-btn ${curShadow === s.id ? 'is-selected' : ''}`;
        const aa = s.id === 'custom' ? '⚙' : 'Aa';
        b.innerHTML = `<span class="dsk-shadow-aa" data-shadow-preview="${s.id}">${aa}</span><span class="dsk-card-name">${s.label}</span>`;
        b.onclick = () => onDraftPatch({ shadowStyle: s.id });
        shadowGrid.appendChild(b);
      }
      const isCustom = curShadow === 'custom';
      if (shadowCustomBar) shadowCustomBar.hidden = !isCustom;
      if (inpShadowColor) inpShadowColor.value = /^#[0-9a-f]{6}$/i.test(draft.shadowColor || '') ? draft.shadowColor : '#000000';
      const blurV = typeof draft.shadowBlur === 'number' ? draft.shadowBlur : 50;
      const offV = typeof draft.shadowOffset === 'number' ? draft.shadowOffset : 25;
      if (rngShadowBlur) rngShadowBlur.value = String(blurV);
      if (lblShadowBlur) lblShadowBlur.textContent = `${blurV}%`;
      if (rngShadowOffset) rngShadowOffset.value = String(offV);
      if (lblShadowOffset) lblShadowOffset.textContent = `${offV}%`;
    }
  }

  function renderFontPane(state, draft, ch) {
    if (!fontGrid) return;
    fontGrid.replaceChildren();
    const userFonts = state.dsk?.assets?.fonts || [];

    for (const f of OVERLAY_FONTS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `dsk-visual-card ${draft.fontId === f.id ? 'is-selected' : ''}`;
      const sample = f.digitsOnly ? '12:34' : '法會 12';
      card.innerHTML = `<span class="dsk-font-sample" style="font-family:${resolveFontCssFamily(f.id, true)}">${sample}</span><span class="dsk-card-name">${f.label}</span>`;
      card.onclick = () => onDraftPatch({ fontId: f.id });
      fontGrid.appendChild(card);
    }

    for (const f of userFonts) {
      const wrap = document.createElement('div');
      wrap.className = 'dsk-tile-wrap dsk-asset-item';
      wrap.dataset.assetId = f.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `dsk-visual-card ${draft.fontId === f.id ? 'is-selected' : ''}`;
      card.innerHTML = `<span class="dsk-font-sample" style="font-family:${resolveFontCssFamily(f.id, true)}">法會 12</span><span class="dsk-card-name">${f.label}</span>`;
      card.onclick = () => onDraftPatch({ fontId: f.id });
      wrap.append(card, makeDeleteBtn(f.label, () => sendCmd({ cmd: 'DSK_ASSET_REMOVE', assetId: f.id })));
      fontGrid.appendChild(wrap);
    }

    const addActions = [
      { id: 'btn-dsk-webfont', icon: '＋', label: '開源字型', fn: () => onOpenPicker({ kind: 'font', channel: ch, slotIndex: 0, tab: 'webfont' }) },
      { id: 'btn-dsk-local-font', icon: '＋', label: '本機字型', fn: () => onOpenPicker({ kind: 'font', channel: ch, slotIndex: 0, tab: 'local' }) },
      { id: 'btn-asset-font', icon: '＋', label: '匯入字型', fn: () => importAsset('dskFont', 'DSK_ASSET_IMPORT_FONT') }
    ];
    for (const act of addActions) {
      const b = document.createElement('button');
      b.id = act.id;
      b.type = 'button';
      b.className = 'dsk-add-tile';
      b.innerHTML = `<span class="dsk-add-plus">${act.icon}</span><span class="dsk-card-name">${act.label}</span>`;
      b.onclick = act.fn;
      fontGrid.appendChild(b);
    }

    const curColor = String(draft.textColor || '').toLowerCase();
    if (inpTextColor) inpTextColor.value = /^#[0-9a-f]{6}$/i.test(curColor) ? curColor : '#ffffff';
    dlg.querySelectorAll('[data-text-color]').forEach((b) => {
      b.classList.toggle('is-selected', b.dataset.textColor.toLowerCase() === curColor);
    });
    btnColorAuto?.classList.toggle('is-active', !curColor);
  }

  function renderBackdropPane(state, draft) {
    if (!bgGrid) return;
    bgGrid.replaceChildren();
    if (bgHint) bgHint.hidden = draft.layout !== 'box' && draft.layout !== 'bare';

    const applyBg = (id) => {
      if (!id) {
        onDraftPatch({ backdrop: '' });
        return;
      }
      const noBd = draft.layout === 'box' || draft.layout === 'bare';
      onDraftPatch({ backdrop: id, layout: noBd ? 'plaque' : draft.layout });
    };

    for (const b of OVERLAY_BACKDROPS) {
      const meta = BACKDROP_THUMBS[b.id] || { label: b.label, bg: '#1e293b' };
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `dsk-visual-card ${(draft.backdrop || '') === b.id ? 'is-selected' : ''}`;
      const borderStyle = meta.ring ? `box-shadow: inset 0 0 0 2px ${meta.ring};` : '';
      const txtStyle = meta.light ? 'color:#1f2937;' : 'color:#f8fafc;';
      card.innerHTML = `<div class="dsk-bg-thumb" style="background:${meta.bg};${borderStyle}${txtStyle}">${b.id ? '' : '無'}</div><span class="dsk-card-name">${meta.label}</span>`;
      card.onclick = () => applyBg(b.id);
      bgGrid.appendChild(card);
    }

    for (const img of state.dsk?.assets?.backdrops || []) {
      const wrap = document.createElement('div');
      wrap.className = 'dsk-tile-wrap dsk-asset-item';
      wrap.dataset.assetId = img.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `dsk-visual-card ${draft.backdrop === img.id ? 'is-selected' : ''}`;
      card.innerHTML = `<img class="dsk-bg-thumb" src="${img.url}" alt="${img.label}" /><span class="dsk-card-name">${img.label}</span>`;
      card.onclick = () => applyBg(img.id);
      wrap.append(card, makeDeleteBtn(img.label, () => sendCmd({ cmd: 'DSK_ASSET_REMOVE', assetId: img.id })));
      bgGrid.appendChild(wrap);
    }

    const addImg = document.createElement('button');
    addImg.id = 'btn-asset-image';
    addImg.type = 'button';
    addImg.className = 'dsk-add-tile';
    addImg.innerHTML = `<span class="dsk-add-plus">＋</span><span class="dsk-card-name">匯入背景圖</span>`;
    addImg.onclick = () => importAsset('dskImage', 'DSK_ASSET_IMPORT_IMAGE');
    bgGrid.appendChild(addImg);
  }

  function render(state) {
    if (!state?.dsk) return;
    const ch = getActiveCh();
    const draft = getDraft();
    if (!draft) return;
    applyTabVisibility();
    const isCard = ch === 'dsk1' || ch === 'dsk2';
    renderStylePane(draft, isCard);
    renderFontPane(state, draft, ch);
    if (!isCard) renderBackdropPane(state, draft);
    syncPreview(state);
  }

  dlg.querySelectorAll('[data-dlg-tab]').forEach((b) => {
    b.onclick = () => {
      activeTab = b.dataset.dlgTab;
      applyTabVisibility();
      const st = getState();
      if (st) render(st);
    };
  });

  btnClose && (btnClose.onclick = () => dlg.close());
  btnReset && (btnReset.onclick = () => { onResetStyle?.(); say('已還原預設樣式'); });
  inpTextColor?.addEventListener('input', () => onDraftPatch({ textColor: inpTextColor.value.toLowerCase() }));
  inpShadowColor?.addEventListener('input', () => onDraftPatch({ shadowStyle: 'custom', shadowColor: inpShadowColor.value.toLowerCase() }));
  rngShadowBlur?.addEventListener('input', () => onDraftPatch({ shadowStyle: 'custom', shadowBlur: Number(rngShadowBlur.value) }));
  rngShadowOffset?.addEventListener('input', () => onDraftPatch({ shadowStyle: 'custom', shadowOffset: Number(rngShadowOffset.value) }));
  btnColorAuto?.addEventListener('click', () => onDraftPatch({ textColor: '' }));
  dlg.querySelectorAll('[data-text-color]').forEach((b) => {
    b.onclick = () => onDraftPatch({ textColor: b.dataset.textColor.toLowerCase() });
  });
  selSaveSlot?.addEventListener('change', () => { if (inpSaveName) inpSaveName.value = resolveSlotTemplate(getState(), getActiveCh(), Number(selSaveSlot.value || 0))?.label || ''; });
  btnSaveFav && (btnSaveFav.onclick = async () => {
    const ch = getActiveCh();
    const draft = getDraft();
    if (!draft) return;
    const slotIndex = Number(selSaveSlot?.value || 0);
    const favCh = ch === 'clk' ? 'clk' : ch === 'tmr' ? 'tmr' : 'card';
    const label = inpSaveName?.value.trim() || `我的套裝 ${slotIndex + 1}`;
    const res = await sendCmd({
      cmd: 'DSK_SAVE_FAVORITE',
      channel: favCh,
      slotIndex,
      saveAsTemplateLabel: label,
      layout: draft.layout,
      fontId: draft.fontId,
      theme: draft.theme,
      textColor: draft.textColor || '',
      shadowStyle: draft.shadowStyle || 'soft',
      shadowColor: draft.shadowColor || '#000000',
      shadowBlur: typeof draft.shadowBlur === 'number' ? draft.shadowBlur : 50,
      shadowOffset: typeof draft.shadowOffset === 'number' ? draft.shadowOffset : 25,
      backdrop: draft.backdrop || '',
      heading: draft.heading || draft.label || ''
    });
    if (res?.ok !== false) {
      btnSaveFav.textContent = `✓ 已存至套裝 ${slotIndex + 1}`;
      clearTimeout(saveFeedbackTimer);
      saveFeedbackTimer = setTimeout(() => { btnSaveFav.textContent = '★ 存入'; }, 1800);
    }
  });

  return {
    open(initialTab = 'style') {
      activeTab = initialTab;
      say('');
      if (!dlg.open) dlg.showModal();
      syncSaveName();
      const st = getState();
      if (st) render(st);
    },
    render,
    tick(state) {
      if (dlg.open) syncPreview(state, Date.now());
    },
    isOpen: () => Boolean(dlg.open)
  };
}
