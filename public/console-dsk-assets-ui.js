/**
 * OneStage (壹舞台) — Console DSK「自訂素材」面板（T-05）
 * 純狀態投影：清單來自 state.dsk.assets；所有動作都送 DSK_ASSET_* 指令（與 AI 同源）。
 */

import { setIconText } from './console-icons.js';

export function createDskAssetsUi({ getState, sendCmd, selects }) {
  const btnImage = document.getElementById('btn-asset-image');
  const btnFont = document.getElementById('btn-asset-font');
  const listEl = document.getElementById('dsk-assets-list');
  const msgEl = document.getElementById('dsk-asset-msg');
  let lastSig = '';

  const say = (txt) => { if (msgEl) msgEl.textContent = txt; };

  async function importWith(kind, cmd) {
    const filePath = await window.onestage?.pickFile?.(kind);
    if (!filePath) return;
    say('匯入中…');
    const res = await sendCmd({ cmd, filePath });
    say(res?.ok === false ? `失敗：${res.error || res.code}` : '已匯入');
  }

  // 自訂字型／背景圖併入既有下拉（optgroup「自訂」），選取值由 console-dsk-ui 的 render 設回
  function syncSelects(assets) {
    const fontSels = [selects.font, selects.cardFont];
    for (const sel of fontSels) {
      if (!sel) continue;
      sel.querySelector('optgroup[data-user]')?.remove();
      if (!assets.fonts.length) continue;
      const g = document.createElement('optgroup');
      g.label = '自訂字型';
      g.dataset.user = '1';
      for (const f of assets.fonts) g.appendChild(new Option(`自訂·${f.label}`, f.id));
      sel.appendChild(g);
    }
    const bd = selects.backdrop;
    if (bd) {
      bd.querySelector('optgroup[data-user]')?.remove();
      if (assets.backdrops.length) {
        const g = document.createElement('optgroup');
        g.label = '自訂背景圖';
        g.dataset.user = '1';
        for (const b of assets.backdrops) g.appendChild(new Option(b.label, b.id));
        bd.appendChild(g);
      }
    }
  }

  function renderList(assets) {
    if (!listEl) return;
    listEl.innerHTML = '';
    const rows = [
      ...assets.backdrops.map((b) => ({ kind: 'img', ...b })),
      ...assets.fonts.map((f) => ({ kind: 'font', ...f }))
    ];
    if (!rows.length) {
      listEl.textContent = '尚無自訂素材';
      return;
    }
    for (const r of rows) {
      const row = document.createElement('div');
      row.className = 'dsk-asset-item';
      row.dataset.assetId = r.id;
      if (r.kind === 'img') {
        const im = document.createElement('img');
        im.src = r.url;
        im.alt = '';
        row.appendChild(im);
      } else {
        const tag = document.createElement('span');
        tag.textContent = '字';
        row.appendChild(tag);
      }
      const name = document.createElement('span');
      name.className = 'asset-name';
      name.textContent = r.label;
      name.title = r.id;
      row.appendChild(name);
      const mk = (txt, title, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-xs';
        b.textContent = txt;
        b.title = title;
        b.onclick = fn;
        row.appendChild(b);
      };
      mk('時鐘', '套用到時鐘', () => sendCmd({ cmd: 'DSK_ASSET_APPLY', assetId: r.id, target: 'clock', visible: true }));
      mk('倒數', '套用到倒數', () => sendCmd({ cmd: 'DSK_ASSET_APPLY', assetId: r.id, target: 'countdown', visible: true }));
      if (r.kind === 'font') mk('字卡', '套用到字卡', () => sendCmd({ cmd: 'DSK_ASSET_APPLY', assetId: r.id, target: 'card' }));
      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      favBtn.className = 'btn btn-xs';
      setIconText(favBtn, 'star', '', { ariaLabel: '套用到倒數並存入倒數最愛格 4' });
      favBtn.title = '套用到倒數並存入倒數最愛格 4';
      favBtn.onclick = () => sendCmd({ cmd: 'DSK_ASSET_APPLY', assetId: r.id, target: 'countdown', favoriteSlot: 3 });
      row.appendChild(favBtn);
      mk('✕', '刪除素材', () => sendCmd({ cmd: 'DSK_ASSET_REMOVE', assetId: r.id }));
      listEl.appendChild(row);
    }
  }

  btnImage && (btnImage.onclick = () => importWith('dskImage', 'DSK_ASSET_IMPORT_IMAGE'));
  btnFont && (btnFont.onclick = () => importWith('dskFont', 'DSK_ASSET_IMPORT_FONT'));

  return {
    render(state) {
      const assets = state?.dsk?.assets || { fonts: [], backdrops: [] };
      const sig = JSON.stringify([assets.fonts.map((f) => f.id), assets.backdrops.map((b) => b.id)]);
      if (sig === lastSig) return;
      lastSig = sig;
      syncSelects(assets);
      renderList(assets);
    }
  };
}
