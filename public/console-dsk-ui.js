/**
 * OneStage (壹舞台) — DSK 2.0 控場工作台控制器
 * - 主次分明：預設「⏱ 倒數」＋「🕐 時間」，「字幕 / 角標」退居更多。
 * - 草稿安全閥：所有編輯與預覽框拖拉只改草稿；未上屏按「顯示到大螢幕」、播出中按「更新上屏」才推送。
 * - 外觀自訂：委託 console-dsk-customize.js（頂部即時預覽 ＋ 樣式｜字型｜背景 3 分頁）。
 */

import {
  applyAnchorToDraft,
  applyTemplateToDraft,
  buildCommitCommands,
  channelStateKey,
  extractChannelDraft,
  isDraftDirty
} from '/core/dsk-draft-logic.mjs';
import { createDskAssetsUi } from './console-dsk-assets-ui.js';
import { createDskCustomizeDialog } from './console-dsk-customize.js';
import { createDskDraftSync } from './console-dsk-draft-sync.js';
import { createDskPicker } from './console-dsk-picker.js';
import { createDskPreviewController } from './console-dsk-preview.js';
import {
  populateDskHiddenSelects,
  queryDskEls,
  renderDskTemplateCards,
  syncDskInputsFromDraft
} from './console-dsk-renderers.js';
import { DSK_STUDIO_HTML } from './console-dsk-studio-html.js';
import { promptRename } from './console-rundown-ui.js';
import { hydrateStaticIcons, setIconText } from './console-icons.js';

function fmtRemain(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

export function createConsoleDskUi({ getState, sendCmd, mediaUrlFor }) {
  const tabRoot = document.getElementById('tab-dsk');
  if (tabRoot) {
    tabRoot.innerHTML = DSK_STUDIO_HTML;
    hydrateStaticIcons(tabRoot);
  }
  const els = queryDskEls((id) => document.getElementById(id));

  let activeCh = 'tmr';
  let lastLiveSig = '';
  const getLiveLayer = (st, ch = activeCh) => st?.dsk?.[channelStateKey(ch)] || {};

  const sync = createDskDraftSync({
    getState,
    sendCmd,
    onLocalChange: () => {
      const st = getState();
      if (st) renderAllUi(st);
    }
  });
  const ensureDraft = (st, ch) => sync.ensureDraft(st, ch);

  const assetsUi = createDskAssetsUi({
    selects: { font: els.selFont, cardFont: els.selCardFont, backdrop: els.selBackdrop }
  });

  const picker = createDskPicker({
    getState,
    sendCmd,
    onDraftPick: ({ kind, channel, value, tpl, asset }) => {
      const ch = channel || activeCh;
      const cur = ensureDraft(getState(), ch);
      if (kind === 'template' && tpl) {
        sync.pushPatch(ch, { templateId: tpl.id }, { immediate: true, localUpdate: (d) => applyTemplateToDraft(d, tpl, ch) });
      } else if (kind === 'backdrop' && asset) {
        const patch = { backdrop: asset.id };
        if (cur.layout === 'box' || cur.layout === 'bare') patch.layout = 'plaque';
        sync.pushPatch(ch, patch, { immediate: true });
      } else if (kind === 'font' && value) {
        sync.pushPatch(ch, { fontId: value }, { immediate: true });
      }
    }
  });

  const preview = createDskPreviewController({
    getState,
    mediaUrlFor,
    onTransformChange: ({ posX, posY, scale, final }) => {
      sync.pushPatch(activeCh, { posX, posY, scale }, { immediate: Boolean(final) });
    }
  });

  const customize = createDskCustomizeDialog({
    getState,
    getActiveCh: () => activeCh,
    getDraft: () => ensureDraft(getState(), activeCh),
    onDraftPatch: (patch) => sync.pushPatch(activeCh, patch, { immediate: !sync.isContinuousPatch(patch) }),
    onResetStyle: async () => {
      sync.cancel(activeCh);
      const def = extractChannelDraft({}, activeCh);
      sync.setLocalDraft(activeCh, def);
      const st = getState();
      if (st) { sync.refreshDirty(st, activeCh); renderAllUi(st); }
      await sendCmd({ cmd: 'DSK_DRAFT_REVERT', channel: activeCh, resetStyle: true });
    },
    onOpenPicker: (opts) => picker.open(opts),
    sendCmd
  });

  function renderCommitStatus(st, draft) {
    const live = getLiveLayer(st, activeCh);
    const isLive = Boolean(live.visible);
    const dirty = isDraftDirty(draft, live, activeCh).dirty;
    sync.setDirty(activeCh, dirty);
    preview.setDirtyVisual(isLive && dirty);

    if (els.draftBadge) {
      if (isLive && dirty) {
        els.draftBadge.textContent = '⚠ 已修改，尚未更新';
        els.draftBadge.className = 'dsk-draft-badge is-dirty';
      } else if (isLive) {
        els.draftBadge.textContent = '● 大螢幕播出中';
        els.draftBadge.className = 'dsk-draft-badge is-live';
      } else {
        els.draftBadge.textContent = '待命預覽（未上屏）';
        els.draftBadge.className = 'dsk-draft-badge is-standby';
      }
    }
    if (els.btnCommit) {
      if (!isLive) {
        els.btnCommit.hidden = false;
        els.btnCommit.textContent = '▶ 顯示到大螢幕';
        els.btnCommit.className = 'btn btn-sm dsk-commit-btn';
      } else if (dirty) {
        els.btnCommit.hidden = false;
        els.btnCommit.textContent = '🔄 更新上屏';
        els.btnCommit.className = 'btn btn-sm dsk-commit-btn is-update';
      } else {
        els.btnCommit.hidden = true;
      }
    }
    if (els.btnRevert) els.btnRevert.hidden = !(isLive && dirty);
    if (els.btnTakeOff) els.btnTakeOff.hidden = !isLive;
    if (els.coordPill) {
      els.coordPill.textContent = draft.layout === 'hero' ? '全螢幕' : `${Math.round((draft.scale ?? 1) * 100)}%`;
    }
  }

  function renderLiveDots(st) {
    let anyLive = false;
    for (const ch of sync.ALL_CHS) {
      const on = Boolean(st?.dsk?.[channelStateKey(ch)]?.visible);
      if (on) anyLive = true;
      els.tabs[ch]?.classList.toggle('is-active', ch === activeCh);
      els.tabs[ch]?.classList.toggle('is-live', on);
      document.querySelector(`[data-dot="${ch}"]`)?.classList.toggle('is-on', on);
    }
    els.btnAllOff?.classList.toggle('is-active', anyLive);
    const cd = st?.dsk?.countdown || {};
    if (els.btnTmrPause) setIconText(els.btnTmrPause, cd.paused ? 'play' : 'pause', cd.paused ? '繼續' : '暫停');
    if (els.tmrLiveVal) {
      const rem = cd.paused ? (cd.pausedRemainMs || 0) : Math.max(0, (cd.endAtMs || 0) - Date.now());
      els.tmrLiveVal.textContent = cd.visible ? `線上 ${fmtRemain(rem)}` : '待命';
      els.tmrLiveVal.classList.toggle('is-on', Boolean(cd.visible));
    }
  }

  function renderAllUi(st) {
    const isCard = activeCh === 'dsk1' || activeCh === 'dsk2';
    const draft = ensureDraft(st, activeCh);
    if (els.paneCard) els.paneCard.hidden = !isCard;
    if (els.paneClk) els.paneClk.hidden = activeCh !== 'clk';
    if (els.paneTmr) els.paneTmr.hidden = activeCh !== 'tmr';
    if (els.tplWrap) els.tplWrap.hidden = isCard;
    syncDskInputsFromDraft(els, activeCh, draft);
    renderDskTemplateCards({
      els,
      state: st,
      activeCh,
      draft,
      onPickTemplate: (tpl) => {
        sync.pushPatch(activeCh, { templateId: tpl.id }, { immediate: true, localUpdate: (d) => applyTemplateToDraft(d, tpl, activeCh) });
      },
      onRenameTemplate: async (slotIndex, tpl) => {
        const next = await promptRename({
          heading: '修改套裝名稱',
          value: tpl.label || '',
          hint: '為此常用套裝設定好記的名稱（最多 20 字）'
        });
        const label = next?.trim().slice(0, 20);
        if (!label) return;
        await sendCmd({
          cmd: 'DSK_SAVE_FAVORITE',
          channel: activeCh === 'clk' ? 'clk' : activeCh === 'tmr' ? 'tmr' : 'card',
          slotIndex,
          saveAsTemplateLabel: label,
          layout: tpl.layout,
          fontId: tpl.fontId,
          theme: tpl.theme,
          textColor: tpl.textColor || '',
          shadowStyle: tpl.shadowStyle || 'soft',
          shadowColor: tpl.shadowColor || '#000000',
          shadowBlur: typeof tpl.shadowBlur === 'number' ? tpl.shadowBlur : 50,
          shadowOffset: typeof tpl.shadowOffset === 'number' ? tpl.shadowOffset : 25,
          backdrop: tpl.backdrop || '',
          heading: tpl.heading || ''
        });
      }
    });
    renderCommitStatus(st, draft);
    renderLiveDots(st);
    preview.syncBackdrop(st);
    preview.renderDraft(st.dsk, activeCh, draft, Date.now());
    if (customize.isOpen()) customize.render(st);
  }

  Object.entries(els.tabs).forEach(([k, btn]) => {
    if (!btn) return;
    btn.onclick = () => {
      activeCh = k;
      const st = getState();
      if (st) renderAllUi(st);
      sync.selectChannel(k);
    };
  });
  els.btnAllOff && (els.btnAllOff.onclick = () => sendCmd({ cmd: 'DSK_ALL_OFF' }));
  els.btnTmrSub && (els.btnTmrSub.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', deltaSec: -60 }));
  els.btnTmrAdd && (els.btnTmrAdd.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', deltaSec: 60 }));
  els.btnTmrPause && (els.btnTmrPause.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', togglePause: true }));
  els.btnTmrReset && (els.btnTmrReset.onclick = () => sendCmd({ cmd: 'DSK_TIMER_ADJUST', reset: true }));

  els.btnCommit && (els.btnCommit.onclick = async () => {
    await sync.flush(activeCh);
    await sendCmd({ cmd: 'DSK_DRAFT_COMMIT', channel: activeCh, fadeMs: 450 });
    const next = getState();
    if (next) { sync.syncAfterCommit(next, activeCh); renderAllUi(next); }
  });
  els.btnTakeOff && (els.btnTakeOff.onclick = () => {
    const st = getState();
    buildCommitCommands(activeCh, ensureDraft(st, activeCh), getLiveLayer(st, activeCh), { targetVisible: false, fadeMs: 450 })
      .forEach((c) => sendCmd(c));
  });
  els.btnRevert && (els.btnRevert.onclick = async () => {
    sync.cancel(activeCh);
    const st = getState();
    if (st) {
      sync.setLocalDraft(activeCh, extractChannelDraft(st.dsk, activeCh));
      sync.setDirty(activeCh, false);
      renderAllUi(st);
    }
    await sendCmd({ cmd: 'DSK_DRAFT_REVERT', channel: activeCh });
  });

  document.querySelectorAll('[data-cd-preset]').forEach((b) => {
    b.onclick = () => sync.pushPatch('tmr', { timerMode: 'duration', durationSec: Number(b.dataset.cdPreset) }, { immediate: true });
  });
  const syncDur = () => sync.pushPatch('tmr', {
    durationSec: Math.max(1, Number(els.inpCdMin?.value || 0) * 60 + Number(els.inpCdSecPart?.value || 0))
  });
  els.selCdMode?.addEventListener('change', () => sync.pushPatch('tmr', { timerMode: els.selCdMode.value }, { immediate: true }));
  els.inpCdMin?.addEventListener('input', syncDur);
  els.inpCdSecPart?.addEventListener('input', syncDur);
  els.inpCdTime?.addEventListener('input', () => sync.pushPatch('tmr', { targetTime: els.inpCdTime.value.trim() }));
  els.inpCdLabel?.addEventListener('input', () => sync.pushPatch('tmr', { label: els.inpCdLabel.value, heading: els.inpCdLabel.value }));
  els.inpCdExpired?.addEventListener('input', () => sync.pushPatch('tmr', { expiredText: els.inpCdExpired.value }));
  els.chkCdAutoHide?.addEventListener('change', () => sync.pushPatch('tmr', { autoHideOnExpire: Boolean(els.chkCdAutoHide.checked) }, { immediate: true }));

  els.selClockFmt?.addEventListener('change', () => sync.pushPatch('clk', { clockFormat: els.selClockFmt.value }, { immediate: true }));
  els.chkClockDate?.addEventListener('change', () => sync.pushPatch('clk', { showDate: Boolean(els.chkClockDate.checked) }, { immediate: true }));
  els.inpClkHeading?.addEventListener('input', () => sync.pushPatch('clk', { heading: els.inpClkHeading.value }));

  els.inpCardTitle?.addEventListener('input', () => sync.pushPatch(activeCh, { title: els.inpCardTitle.value }));
  els.inpCardSub?.addEventListener('input', () => sync.pushPatch(activeCh, { subtitle: els.inpCardSub.value }));
  els.selCardAlign?.addEventListener('change', () => sync.pushPatch(activeCh, { align: els.selCardAlign.value }, { immediate: true }));
  els.chkCardClearCut?.addEventListener('change', () => sync.pushPatch(activeCh, { clearOnCut: Boolean(els.chkCardClearCut.checked) }, { immediate: true }));
  els.selCardKey?.addEventListener('change', () => sync.pushPatch(activeCh, { keyMode: els.selCardKey.value }, { immediate: true }));
  document.querySelectorAll('[data-card-src]').forEach((b) => {
    b.onclick = () => sync.pushPatch(activeCh, { sourceType: b.dataset.cardSrc }, { immediate: true });
  });
  els.btnCardPick?.addEventListener('click', async () => {
    const srcType = ensureDraft(getState(), activeCh).sourceType || 'image';
    const fp = await window.onestage?.pickFile?.(srcType === 'ppt' ? 'library' : 'dskImage', 'dskKeySource');
    if (fp) sync.pushPatch(activeCh, { sourceType: srcType, sourcePath: fp }, { immediate: true });
  });

  document.querySelectorAll('[data-dsk-anchor]').forEach((b) => {
    b.onclick = () => {
      const anchor = b.dataset.dskAnchor;
      sync.pushPatch(activeCh, { anchor }, { immediate: true, localUpdate: (d) => applyAnchorToDraft(d, anchor, activeCh) });
    };
  });
  els.btnPosReset && (els.btnPosReset.onclick = () => {
    const def = extractChannelDraft({}, activeCh);
    sync.pushPatch(activeCh, { posX: def.posX, posY: def.posY, scale: 1 }, { immediate: true });
  });
  els.btnScaleDown && (els.btnScaleDown.onclick = () => {
    const scale = Math.round(Math.max(0.5, (ensureDraft(getState(), activeCh).scale ?? 1) - 0.1) * 100) / 100;
    sync.pushPatch(activeCh, { scale }, { immediate: true });
  });
  els.btnScaleUp && (els.btnScaleUp.onclick = () => {
    const scale = Math.round(Math.min(2.5, (ensureDraft(getState(), activeCh).scale ?? 1) + 0.1) * 100) / 100;
    sync.pushPatch(activeCh, { scale }, { immediate: true });
  });

  els.btnCustomize && (els.btnCustomize.onclick = () => customize.open('style'));

  const saveDskAsCue = (cmd) => {
    const d = ensureDraft(getState(), activeCh);
    const title = (activeCh === 'dsk1' || activeCh === 'dsk2')
      ? (d.title || `DSK ${activeCh.toUpperCase()}`)
      : (activeCh === 'clk' ? '現在時間 DSK' : (d.label || '倒數計時 DSK'));
    sendCmd({ cmd, type: 'dsk', title, source: `dsk://${activeCh}`, meta: { dsk: { channel: activeCh, snapshot: structuredClone(d) } } });
  };
  els.btnAddRundown && (els.btnAddRundown.onclick = () => saveDskAsCue('RUNDOWN_ADD'));
  els.btnSaveLib && (els.btnSaveLib.onclick = () => saveDskAsCue('LIBRARY_ADD'));

  populateDskHiddenSelects(els);

  return {
    render(state) {
      if (!state?.dsk) return;
      const sig = JSON.stringify([state.dsk.assets?.fonts?.map((f) => f.id), state.dsk.assets?.backdrops?.map((b) => b.id)]);
      if (sig !== lastLiveSig) lastLiveSig = sig;
      assetsUi.render(state);
      activeCh = sync.applyServerState(state, activeCh, (nextCh) => { activeCh = nextCh; });
      renderAllUi(state);
    },
    tick(state) {
      if (!state?.dsk) return;
      renderLiveDots(state);
      const pane = document.getElementById('tab-dsk');
      if (pane && !pane.hidden) {
        preview.syncBackdrop(state);
        preview.renderDraft(state.dsk, activeCh, ensureDraft(state, activeCh), Date.now());
      }
      customize.tick(state);
    },
    onTabActivated() {
      const st = getState();
      if (st) renderAllUi(st);
    }
  };
}
