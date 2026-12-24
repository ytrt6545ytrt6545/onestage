/**
 * OneStage (壹舞台) — 「🔤 字卡」頁籤：長文字多頁字卡建立／翻頁／樣式／SRT·LRC 匯入／存預設
 * 純投影與送指令：所有動作皆走 CommandBus（TEXT_LOAD / TEXT_PAGE / TEXT_STYLE / TEXT_IMPORT / TEXT_SAVE_DEFAULT），AI 同源對等。
 */

import { TEXT_THEMES } from '/core/text-deck-style.mjs';

const THEME_OPTIONS = Object.entries(TEXT_THEMES)
  .map(([id, t]) => `<option value="${id}">${t.label || id}</option>`)
  .join('');

const TEXT_TAB_HTML = `
<div class="text-tab-shell">
  <div class="study-row">
    <div class="mode-switch">
      <button id="btn-tx-slot-pvw" class="btn btn-xs btn-active-green" type="button">PVW</button>
      <button id="btn-tx-slot-pgm" class="btn btn-xs" type="button">PGM</button>
    </div>
    <input id="inp-tx-title" class="input-ctl" type="text" placeholder="字卡標題（可留空）" />
    <button id="btn-tx-load" class="btn btn-xs btn-dark" type="button" title="以下方文字建立多頁字卡並載入目標槽位">▶ 建立字卡</button>
    <button id="btn-tx-import" class="btn btn-xs" type="button" title="匯入 .srt / .lrc 字幕">📂 匯入 SRT/LRC</button>
    <input id="file-tx-import" type="file" accept=".srt,.lrc,.txt" hidden />
  </div>
  <textarea id="txt-tx-body" class="input-ctl text-body-inp" placeholder="貼上長文字，系統依 1920×1080 自動分頁…"></textarea>
  <div class="study-row">
    <button id="btn-tx-prev" class="btn btn-xs" type="button">◀ 上頁</button>
    <span id="lbl-tx-page" class="unit-txt">— / —</span>
    <button id="btn-tx-next" class="btn btn-xs" type="button">下頁 ▶</button>
    <select id="sel-tx-theme" class="input-ctl st-mini-sel" title="主題">${THEME_OPTIONS}</select>
    <span class="unit-txt">字級</span><input id="rng-tx-font" class="text-range" type="range" min="24" max="120" step="2" value="56" />
    <span class="unit-txt">版寬</span><input id="rng-tx-width" class="text-range" type="range" min="45" max="96" step="1" value="84" />
  </div>
  <div class="study-row">
    <div class="mode-switch">
      <button id="btn-tx-left" class="btn btn-xs btn-dark" type="button">靠左</button>
      <button id="btn-tx-center" class="btn btn-xs" type="button">置中</button>
    </div>
    <select id="sel-tx-split" class="input-ctl st-mini-sel" title="斷句方式"><option value="punctuation">標點斷句</option><option value="newline">換行斷句</option></select>
    <select id="sel-tx-bg-img" class="input-ctl st-mini-sel" title="從素材庫選擇字卡背景圖片"><option value="">無背景圖（純色）</option></select>
    <label class="dsk-chk" title="使用背景圖片時加上暗化遮罩，提升文字對比"><input id="chk-tx-bg-dim" type="checkbox" checked /> 暗化遮罩</label>
    <button id="btn-tx-save-def" class="btn btn-xs" type="button" title="將目前樣式存為永久預設">📌 設為預設</button>
  </div>
</div>`;

export function createConsoleTextUi({ getState, sendCmd, setStatusBanner }) {
  const root = document.getElementById('tab-text');
  if (!root) return { render() {} };
  root.innerHTML = TEXT_TAB_HTML;
  const $ = (id) => root.querySelector(`#${id}`);
  const els = {
    slotPvw: $('btn-tx-slot-pvw'), slotPgm: $('btn-tx-slot-pgm'), title: $('inp-tx-title'), body: $('txt-tx-body'),
    load: $('btn-tx-load'), importBtn: $('btn-tx-import'), file: $('file-tx-import'), prev: $('btn-tx-prev'),
    next: $('btn-tx-next'), page: $('lbl-tx-page'), theme: $('sel-tx-theme'), font: $('rng-tx-font'),
    width: $('rng-tx-width'), left: $('btn-tx-left'), center: $('btn-tx-center'), split: $('sel-tx-split'),
    bgImg: $('sel-tx-bg-img'), bgDim: $('chk-tx-bg-dim'),
    saveDef: $('btn-tx-save-def')
  };
  let slot = 'pvw';
  const targetDeck = () => {
    const s = getState()?.[slot];
    return s?.type === 'text' ? s.textDeck : null;
  };
  const styleFromControls = () => ({
    theme: els.theme.value,
    fontSize: Number(els.font.value),
    contentWidthPct: Number(els.width.value),
    align: els.center.classList.contains('btn-dark') ? 'center' : 'left',
    splitMode: els.split.value,
    bgImageId: els.bgImg.value || 'none',
    bgDim: Boolean(els.bgDim.checked)
  });
  const say = (txt) => setStatusBanner?.(txt);

  const pickSlot = (name) => {
    slot = name;
    els.slotPvw.classList.toggle('btn-active-green', name === 'pvw');
    els.slotPgm.classList.toggle('btn-active-green', name === 'pgm');
    syncControls(true);
  };
  els.slotPvw.onclick = () => pickSlot('pvw');
  els.slotPgm.onclick = () => pickSlot('pgm');

  els.load.onclick = async () => {
    const text = els.body.value;
    if (!text.trim()) { say('⚠️ 請先貼上要建立字卡的文字'); return; }
    const res = await sendCmd({ cmd: 'TEXT_LOAD', slot, text, title: els.title.value.trim() || undefined, ...styleFromControls() });
    say(res.ok ? `✅ 字卡已載入 ${slot.toUpperCase()}（共 ${res.result.totalPages} 頁）` : `❌ ${res.error}`);
  };

  els.importBtn.onclick = () => els.file.click();
  els.file.onchange = async () => {
    const file = els.file.files?.[0];
    els.file.value = '';
    if (!file) return;
    const content = await file.text();
    const res = await sendCmd({ cmd: 'TEXT_IMPORT', slot, content, title: file.name.replace(/\.[^.]+$/, '') });
    say(res.ok ? `✅ 已匯入 ${file.name}（${res.result.sentences} 句 / ${res.result.totalPages} 頁）` : `❌ ${res.error}`);
  };

  els.prev.onclick = () => sendCmd({ cmd: 'TEXT_PAGE', slot, dir: 'prev' });
  els.next.onclick = () => sendCmd({ cmd: 'TEXT_PAGE', slot, dir: 'next' });
  els.saveDef.onclick = async () => {
    const res = await sendCmd({ cmd: 'TEXT_SAVE_DEFAULT', slot });
    say(res.ok ? '📌 字卡樣式已存為永久預設' : `❌ ${res.error}`);
  };

  const pushStyle = (patch) => {
    if (targetDeck()) sendCmd({ cmd: 'TEXT_STYLE', slot, ...patch });
  };
  els.theme.onchange = () => pushStyle({ theme: els.theme.value });
  els.font.onchange = () => pushStyle({ fontSize: Number(els.font.value) });
  els.width.onchange = () => pushStyle({ contentWidthPct: Number(els.width.value) });
  els.split.onchange = () => pushStyle({ splitMode: els.split.value });
  els.bgImg.onchange = () => pushStyle({ bgImageId: els.bgImg.value || 'none', bgDim: Boolean(els.bgDim.checked) });
  els.bgDim.onchange = () => pushStyle({ bgDim: Boolean(els.bgDim.checked) });
  els.left.onclick = () => { setAlign('left'); pushStyle({ align: 'left' }); };
  els.center.onclick = () => { setAlign('center'); pushStyle({ align: 'center' }); };

  function setAlign(a) {
    els.left.classList.toggle('btn-dark', a === 'left');
    els.center.classList.toggle('btn-dark', a === 'center');
  }

  function syncBgOptions() {
    const imgs = (getState()?.library || []).filter((it) => it && it.type === 'image');
    const sig = imgs.map((i) => `${i.id}:${i.title}`).join('|');
    if (els.bgImg.dataset.sig === sig) return;
    const prev = els.bgImg.value;
    els.bgImg.dataset.sig = sig;
    els.bgImg.replaceChildren();
    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = '無背景圖（純色）';
    els.bgImg.appendChild(noneOpt);
    for (const img of imgs) {
      const opt = document.createElement('option');
      opt.value = img.id;
      opt.textContent = `🖼️ ${img.title}`;
      els.bgImg.appendChild(opt);
    }
    if (prev && imgs.some((i) => i.id === prev)) els.bgImg.value = prev;
  }

  function syncControls(force) {
    syncBgOptions();
    const deck = targetDeck();
    els.page.textContent = deck ? `${deck.currentPage + 1} / ${deck.totalPages}` : '— / —';
    if (!deck) return;
    const editing = root.contains(document.activeElement) && !force;
    if (editing && document.activeElement !== els.prev && document.activeElement !== els.next) return;
    els.theme.value = deck.theme;
    els.font.value = deck.fontSize;
    els.width.value = deck.contentWidthPct;
    els.split.value = deck.splitMode;
    els.bgImg.value = deck.bgImageId || '';
    els.bgDim.checked = deck.bgDim !== false;
    setAlign(deck.align);
  }

  return { render: () => syncControls(false) };
}
