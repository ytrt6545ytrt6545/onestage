/**
 * OneStage (壹舞台) — Console DSK 自訂素材隱藏下拉同步器（T-05）
 * 視覺縮圖格與匯入／刪除按鈕已整合至 console-dsk-customize.js（字型／背景分頁）。
 */

export function createDskAssetsUi({ selects }) {
  let lastSig = '';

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

  return {
    render(state) {
      const assets = state?.dsk?.assets || { fonts: [], backdrops: [] };
      const sig = JSON.stringify([assets.fonts.map((f) => f.id), assets.backdrops.map((b) => b.id)]);
      if (sig === lastSig) return;
      lastSig = sig;
      syncSelects(assets);
    }
  };
}
