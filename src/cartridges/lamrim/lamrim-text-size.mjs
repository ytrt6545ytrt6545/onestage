/**
 * OneStage (壹舞台) 卡匣 1B — 廣論字級控制（L-02）
 * 涵蓋 lamrimlink（含 edition-player）「放大／縮小文字」按鈕與 lamrim.xyz「小／中／大」按鈕。
 * lamrimlink 字級基準點 cur = 0；DOM 未就緒時最多重試 12 次。字級狀態存於單例 S.textLevel，不污染 globalThis。
 */

/** 於頁面內序列化執行（須自包含，不得引用模組變數） */
export function installTextSize(S) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const labelOf = (b) => b.getAttribute('aria-label') || b.title || b.textContent || '';

  S.applyTextSize = async (prefs) => {
    S.stats.textApplies += 1;
    try {
      if (/youtube\.com|youtu\.be/i.test(location.hostname || '')) return { ok: true, skipped: true };
      const { textSize, textStep, targetLevel } = prefs;
      for (let attempt = 0; attempt < 12; attempt++) {
        const btns = Array.from(document.querySelectorAll('button'));
        const inc = btns.find((b) => /放大文字/.test(labelOf(b)));
        const dec = btns.find((b) => /縮小文字/.test(labelOf(b)));
        if (inc && dec) {
          const hasRun = Boolean(document.querySelector('.official-reading-run, .reader-body, main'));
          if (!hasRun && attempt < 8) { await sleep(300); continue; }
          const cur = Number.isFinite(S.textLevel) ? S.textLevel : 0;
          const diff = targetLevel - cur;
          const btn = diff > 0 ? inc : dec;
          for (let i = 0; i < Math.abs(diff); i++) { btn.click(); await sleep(60); }
          S.textLevel = targetLevel;
          return { ok: true, level: targetLevel, site: 'lamrimlink' };
        }
        const map = { small: '小', medium: '中', large: '大' };
        const sizeBtn = btns.find((b) => (b.textContent || '').trim() === (map[textSize] || '大'));
        if (sizeBtn) {
          sizeBtn.click();
          await sleep(60);
          if (textStep !== 0) {
            const rowBtns = sizeBtn.parentElement ? Array.from(sizeBtn.parentElement.querySelectorAll('button')) : [];
            const stepBtn = textStep > 0 ? rowBtns[rowBtns.length - 1] : rowBtns[0];
            if (stepBtn && stepBtn !== sizeBtn) {
              for (let i = 0; i < Math.abs(textStep); i++) { stepBtn.click(); await sleep(60); }
            }
          }
          return { ok: true, textSize, site: 'lamrim.xyz' };
        }
        await sleep(300);
      }
      return { ok: false, reason: 'NO_BUTTONS' };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  };
}
