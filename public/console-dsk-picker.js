/**
 * OneStage (壹舞台) — DSK「更換 ×」視覺挑選彈窗（對齊舊專案 overlay-picker.js 體驗）
 * 支援：內建版型 / 我的版型 / 自訂背景圖 / 內建字型 / 網路開源字型 / 自訂字型 / 本機字型。
 */

import {
  OVERLAY_FONTS,
  OVERLAY_TEMPLATES,
  resolveFontCssFamily
} from '/core/overlay-design.mjs';

export function createDskPicker({ getState, sendCmd, onDraftPick }) {
  let dialog = document.getElementById('dsk-picker-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'dsk-picker-dialog';
    dialog.className = 'quick-modal cat-dialog dsk-picker-dlg';
    dialog.innerHTML = `
      <div class="study-head">
        <h3 id="dsk-picker-title">挑選素材</h3>
        <button id="btn-dsk-picker-close" class="btn btn-xs" type="button">關閉</button>
      </div>
      <div id="dsk-picker-tabs" class="dsk-ch-tabs" style="margin-top:8px"></div>
      <div id="dsk-picker-msg" class="unit-txt" style="margin-top:4px"></div>
      <div id="dsk-picker-grid" class="dsk-picker-grid"></div>
    `;
    document.body.appendChild(dialog);
  }

  const titleEl = dialog.querySelector('#dsk-picker-title');
  const tabsEl = dialog.querySelector('#dsk-picker-tabs');
  const msgEl = dialog.querySelector('#dsk-picker-msg');
  const gridEl = dialog.querySelector('#dsk-picker-grid');
  dialog.querySelector('#btn-dsk-picker-close').onclick = () => dialog.close();

  let ctx = { kind: 'font', channel: 'tmr', slotIndex: 0, tab: 'builtin' };
  const say = (t) => { if (msgEl) msgEl.textContent = t || ''; };

  const tabsForKind = (kind) => (kind === 'template'
    ? [['builtin', '內建版型'], ['custom', '我的版型'], ['backdrop', '自訂背景圖']]
    : [['builtin', '內建字型'], ['webfont', '網路開源字型'], ['user', '已匯入字型'], ['local', '本機字型']]);

  function open({ kind, channel, slotIndex = 0, tab }) {
    ctx = { kind, channel, slotIndex, tab: tab || (kind === 'template' ? 'builtin' : 'builtin') };
    if (titleEl) titleEl.textContent = kind === 'template'
      ? `更換版型（格 ${slotIndex + 1}）`
      : `更換字型（格 ${slotIndex + 1}）`;
    say('');
    renderTabs();
    renderTabContent();
    if (!dialog.open) dialog.showModal();
  }

  function renderTabs() {
    tabsEl.replaceChildren();
    for (const [id, label] of tabsForKind(ctx.kind)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `dsk-ch-tab ${ctx.tab === id ? 'is-active' : ''}`;
      b.textContent = label;
      b.onclick = () => { ctx.tab = id; renderTabs(); renderTabContent(); };
      tabsEl.appendChild(b);
    }
  }

  const addCard = (html, onPick) => {
    const c = document.createElement('button');
    c.type = 'button';
    c.className = 'dsk-visual-card';
    c.innerHTML = html;
    c.onclick = onPick;
    gridEl.appendChild(c);
  };

  async function renderTabContent() {
    gridEl.replaceChildren();
    const st = getState() || {};
    const assets = st.dsk?.assets || { fonts: [], backdrops: [] };
    const favCh = ctx.channel === 'clk' ? 'clk' : ctx.channel === 'tmr' ? 'tmr' : 'card';
    const targetName = ctx.channel === 'clk' ? 'clock' : 'countdown';

    if (ctx.kind === 'template') {
      if (ctx.tab === 'builtin' || ctx.tab === 'custom') {
        const list = ctx.tab === 'builtin' ? OVERLAY_TEMPLATES : (st.dskFavorites?.templates || []);
        if (!list.length) { say('尚無自訂版型，可先在左欄調整後按存入鈕儲存'); return; }
        say('');
        for (const tpl of list) {
          addCard(`<div class="dsk-tpl-thumb" data-preview="${tpl.theme === 'warm-light' ? 'paper' : 'gold'}"><span>12:34</span></div><span class="dsk-card-name">${tpl.label}</span>`, async () => {
            await sendCmd({ cmd: 'DSK_SAVE_FAVORITE', channel: favCh, kind: 'template', slotIndex: ctx.slotIndex, value: tpl.id });
            if (onDraftPick) onDraftPick({ kind: 'template', channel: ctx.channel, tpl });
            else await sendCmd({ cmd: 'DSK_APPLY_TEMPLATE', target: targetName, templateId: tpl.id, visible: true });
            dialog.close();
          });
        }
      } else {
        if (!assets.backdrops.length) { say('尚無匯入的背景圖，請先點「匯入背景圖」'); return; }
        say('');
        for (const b of assets.backdrops) {
          addCard(`<img src="${b.url}" alt="" class="dsk-tpl-thumb" style="object-fit:cover" /><span class="dsk-card-name">${b.label}</span>`, async () => {
            if (onDraftPick) onDraftPick({ kind: 'backdrop', channel: ctx.channel, asset: b });
            else await sendCmd({ cmd: 'DSK_ASSET_APPLY', assetId: b.id, target: targetName, visible: true });
            dialog.close();
          });
        }
      }
      return;
    }

    // Font picker
    if (ctx.tab === 'builtin') {
      say('');
      for (const f of OVERLAY_FONTS) {
        addCard(`<span class="dsk-font-sample" style="font-family:${resolveFontCssFamily(f.id, true)}">法會 12:34</span><span class="dsk-card-name">${f.label}</span>`, async () => {
          await sendCmd({ cmd: 'DSK_SAVE_FAVORITE', channel: favCh, kind: 'font', slotIndex: ctx.slotIndex, value: f.id });
          if (onDraftPick) onDraftPick({ kind: 'font', channel: ctx.channel, value: f.id });
          else if (ctx.channel === 'dsk1' || ctx.channel === 'dsk2') await sendCmd({ cmd: 'DSK_SET_CARD', channel: ctx.channel, visible: Boolean(st.dsk?.[ctx.channel === 'dsk1' ? 'card' : 'badge']?.visible), fontId: f.id });
          else await sendCmd({ cmd: ctx.channel === 'clk' ? 'DSK_SET_CLOCK' : 'DSK_SET_COUNTDOWN', visible: Boolean(st.dsk?.[targetName]?.visible), fontId: f.id });
          dialog.close();
        });
      }
    } else if (ctx.tab === 'user') {
      if (!assets.fonts.length) { say('尚無已匯入字型'); return; }
      say('');
      for (const f of assets.fonts) {
        addCard(`<span class="dsk-font-sample">法會 12:34</span><span class="dsk-card-name">${f.label}</span>`, async () => {
          const tgt = (ctx.channel === 'dsk1' || ctx.channel === 'dsk2') ? 'card' : targetName;
          if (onDraftPick) onDraftPick({ kind: 'font', channel: ctx.channel, value: f.id });
          else await sendCmd({ cmd: 'DSK_ASSET_APPLY', assetId: f.id, target: tgt, visible: true });
          dialog.close();
        });
      }
    } else if (ctx.tab === 'webfont') {
      say('載入開源字型目錄中…');
      const res = await sendCmd({ cmd: 'DSK_ASSET_CATALOG' });
      const items = res?.result?.catalog || res?.catalog || [];
      say(items.length ? '點擊立即下載並套用' : '離線或無可用目錄');
      for (const item of items) {
        addCard(`<span class="dsk-font-sample">字型下載</span><span class="dsk-card-name">${item.label || item.id}</span>`, async () => {
          say(`正在下載 ${item.label || item.id}…`);
          const dl = await sendCmd({ cmd: 'DSK_ASSET_WEBFONT', catalogId: item.id });
          if (dl?.ok === false) { say(`下載失敗：${dl.error || dl.code}`); return; }
          const newId = dl?.result?.asset?.id;
          if (newId) {
            await sendCmd({ cmd: 'DSK_SAVE_FAVORITE', channel: favCh, kind: 'font', slotIndex: ctx.slotIndex, value: newId });
            if (onDraftPick) onDraftPick({ kind: 'font', channel: ctx.channel, value: newId });
            else {
              const tgt = (ctx.channel === 'dsk1' || ctx.channel === 'dsk2') ? 'card' : targetName;
              await sendCmd({ cmd: 'DSK_ASSET_APPLY', assetId: newId, target: tgt, visible: true });
            }
          }
          dialog.close();
        });
      }
    } else if (ctx.tab === 'local') {
      say('掃描本機已安裝字型中…');
      const res = await sendCmd({ cmd: 'DSK_ASSET_LOCAL_FONTS' });
      const items = (res?.result?.fonts || res?.fonts || []).slice(0, 60);
      say(items.length ? `找到 ${items.length} 款本機字型（點擊匯入套用）` : '未找到可用本機字型');
      for (const f of items) {
        addCard(`<span class="dsk-font-sample">Ab 123</span><span class="dsk-card-name">${f.label || f.fileName || f.name}</span>`, async () => {
          if (!f.path) return;
          const imp = await sendCmd({ cmd: 'DSK_ASSET_IMPORT_FONT', filePath: f.path });
          const newId = imp?.result?.asset?.id;
          if (newId) {
            if (onDraftPick) onDraftPick({ kind: 'font', channel: ctx.channel, value: newId });
            else {
              const tgt = (ctx.channel === 'dsk1' || ctx.channel === 'dsk2') ? 'card' : targetName;
              await sendCmd({ cmd: 'DSK_ASSET_APPLY', assetId: newId, target: tgt, visible: true });
            }
          }
          dialog.close();
        });
      }
    }
  }

  return { open };
}
