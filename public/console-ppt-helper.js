/**
 * OneStage (壹舞台) — 底部「📑 文件預覽助手」模組
 * 對應舊版 StageDeck 工作流：
 * 1. 🟢 看預覽 (PVW) / 🔴 看現場 (PGM) 切換＋各頁縮圖一鍵跳頁 (PPT_GOTO)
 * 2. ✏️ 改 PPT 物件：下拉選取當前頁所有文字框 ➔ 改字（如倒數分鐘數／研討題目）➔ 💾 寫回即時刷新
 * 3. 🖥️ 開 PPT 原生編輯備援
 */

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function summarizeText(text, maxLen = 24) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!flat) return '(空白)';
  return flat.length > maxLen ? `${flat.slice(0, maxLen)}…` : flat;
}

export function createConsolePptHelper({ getState, sendCmd, mediaUrlFor, setStatusBanner }) {
  const root = document.getElementById('tab-ppt');
  if (!root) return { render() {}, onTabActivated() {} };

  let activeSlot = 'pvw';
  let editorOpen = true;
  let lastThumbKey = '';
  let lastTextKey = '';
  let cachedThumbs = [];
  let cachedTexts = [];
  let selectedShapeIndex = 0;
  let thumbBust = Date.now();
  let loadingThumbs = false;
  let loadingTexts = false;

  root.innerHTML = `
    <div class="ppt-helper-shell">
      <div class="ppt-helper-bar">
        <button id="btn-ppth-pvw" class="btn btn-xs btn-active-green" type="button">🟢 看預覽 (PVW)</button>
        <button id="btn-ppth-pgm" class="btn btn-xs" type="button">🔴 看現場 (PGM)</button>
        <span id="ppth-deck-lbl" class="ppt-helper-deck-lbl">尚未載入 PPT</span>
        <span class="ppt-helper-spacer"></span>
        <button id="btn-ppth-edit-toggle" class="btn btn-xs btn-dark" type="button">✏️ 改 PPT 物件</button>
        <button id="btn-ppth-refresh" class="btn btn-xs" type="button" title="重新匯出目前簡報各頁縮圖">↻ 縮圖</button>
        <button id="btn-ppth-native" class="btn btn-xs" type="button" title="在系統原生 PowerPoint 中開啟本頁編輯">🖥️ 原生編輯</button>
      </div>
      <div id="ppth-body" class="ppt-helper-body has-editor">
        <div id="ppth-thumb-grid" class="ppt-thumb-grid">
          <div class="ppt-thumb-empty">請先將 PPT / PPTM 簡報載入 PVW 或 PGM 槽位</div>
        </div>
        <div id="ppth-editor-pane" class="ppt-editor-pane">
          <div class="ppt-editor-head">
            <span id="ppth-editor-title">✏️ 修改本頁文字物件</span>
            <button id="btn-ppth-reload-txt" class="btn btn-xs" type="button">↻ 重讀</button>
          </div>
          <select id="sel-ppth-shape" class="input-ctl ppt-editor-select"></select>
          <textarea id="txt-ppth-value" class="input-ctl ppt-editor-textarea" placeholder="選取文字框後於此修改文字（如倒數分鐘數或研討問題）..."></textarea>
          <div class="ppt-editor-actions">
            <span id="ppth-editor-hint" class="ppt-editor-hint">改完按「寫回」即刻更新放映畫面</span>
            <button id="btn-ppth-save-txt" class="btn btn-xs btn-dark" type="button">💾 寫回</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const btnPvw = root.querySelector('#btn-ppth-pvw');
  const btnPgm = root.querySelector('#btn-ppth-pgm');
  const deckLbl = root.querySelector('#ppth-deck-lbl');
  const btnEditToggle = root.querySelector('#btn-ppth-edit-toggle');
  const btnRefresh = root.querySelector('#btn-ppth-refresh');
  const btnNative = root.querySelector('#btn-ppth-native');
  const bodyEl = root.querySelector('#ppth-body');
  const thumbGrid = root.querySelector('#ppth-thumb-grid');
  const editorPane = root.querySelector('#ppth-editor-pane');
  const editorTitle = root.querySelector('#ppth-editor-title');
  const btnReloadTxt = root.querySelector('#btn-ppth-reload-txt');
  const selShape = root.querySelector('#sel-ppth-shape');
  const txtValue = root.querySelector('#txt-ppth-value');
  const editorHint = root.querySelector('#ppth-editor-hint');
  const btnSaveTxt = root.querySelector('#btn-ppth-save-txt');

  function getActivePptSlot(state) {
    const st = state || getState?.();
    if (!st) return null;
    if (st[activeSlot]?.type === 'ppt') return st[activeSlot];
    const other = activeSlot === 'pvw' ? 'pgm' : 'pvw';
    if (st[other]?.type === 'ppt') {
      activeSlot = other;
      return st[other];
    }
    return null;
  }

  function renderHeader(slotObj) {
    btnPvw.classList.toggle('btn-active-green', activeSlot === 'pvw');
    btnPgm.classList.toggle('btn-active-red', activeSlot === 'pgm');
    btnEditToggle.classList.toggle('btn-dark', editorOpen);
    bodyEl.classList.toggle('has-editor', editorOpen);
    editorPane.hidden = !editorOpen;
    if (!slotObj) {
      deckLbl.textContent = '尚未載入 PPT';
      editorTitle.textContent = '✏️ 修改本頁文字物件';
      return;
    }
    const tag = activeSlot === 'pgm' ? '播出 PGM' : '預監 PVW';
    deckLbl.textContent = `[${tag}] ${slotObj.title} · 第 ${slotObj.slideIndex || 1}/${slotObj.slideCount || 1} 頁`;
    editorTitle.textContent = `✏️ 第 ${slotObj.slideIndex || 1} 頁文字物件`;
  }

  function renderThumbs(slotObj) {
    if (!slotObj) {
      thumbGrid.innerHTML = '<div class="ppt-thumb-empty">請先將 PPT / PPTM 簡報載入 PVW 或 PGM 槽位</div>';
      return;
    }
    if (loadingThumbs && cachedThumbs.length === 0) {
      thumbGrid.innerHTML = '<div class="ppt-thumb-empty">⏳ 正在匯出簡報各頁縮圖...</div>';
      return;
    }
    if (cachedThumbs.length === 0) {
      thumbGrid.innerHTML = '<div class="ppt-thumb-empty">尚無縮圖，請點擊右上角「↻ 縮圖」</div>';
      return;
    }
    const activeClass = activeSlot === 'pgm' ? 'is-active-pgm' : 'is-active-pvw';
    const curSlide = Number(slotObj.slideIndex || 1);
    thumbGrid.innerHTML = cachedThumbs
      .map((t) => {
        const src = t.path ? `${mediaUrlFor(t.path)}&t=${thumbBust}` : '';
        const cls = t.slide === curSlide ? `ppt-thumb-card ${activeClass}` : 'ppt-thumb-card';
        return `<button class="${cls}" type="button" data-slide="${t.slide}" title="跳至第 ${t.slide} 頁">` +
          (src ? `<img src="${escapeHtml(src)}" alt="Slide ${t.slide}" loading="lazy" />` : '') +
          `<span class="ppt-thumb-num">${t.slide}</span></button>`;
      })
      .join('');
  }

  function renderTextEditor() {
    if (loadingTexts) {
      selShape.innerHTML = '<option value="">⏳ 讀取文字框中...</option>';
      return;
    }
    if (!cachedTexts.length) {
      selShape.innerHTML = '<option value="">（本頁無可編輯文字框）</option>';
      txtValue.value = '';
      selectedShapeIndex = 0;
      return;
    }
    if (!cachedTexts.some((it) => it.shapeIndex === selectedShapeIndex)) {
      selectedShapeIndex = cachedTexts[0].shapeIndex;
    }
    selShape.innerHTML = cachedTexts
      .map((it, idx) => {
        const sel = it.shapeIndex === selectedShapeIndex ? ' selected' : '';
        return `<option value="${it.shapeIndex}"${sel}>文字框 #${idx + 1}: ${escapeHtml(summarizeText(it.text))}</option>`;
      })
      .join('');
    const curItem = cachedTexts.find((it) => it.shapeIndex === selectedShapeIndex) || cachedTexts[0];
    txtValue.value = curItem ? curItem.text : '';
  }

  async function loadThumbs(force = false) {
    const slotObj = getActivePptSlot();
    if (!slotObj) return;
    loadingThumbs = true;
    renderThumbs(slotObj);
    const res = await sendCmd({ cmd: 'PPT_GET_THUMBS', slot: activeSlot, force });
    loadingThumbs = false;
    if (res?.ok && Array.isArray(res.result?.thumbs)) {
      cachedThumbs = res.result.thumbs;
      thumbBust = Date.now();
    }
    renderThumbs(getActivePptSlot());
  }

  async function loadTexts() {
    const slotObj = getActivePptSlot();
    if (!slotObj) {
      cachedTexts = [];
      renderTextEditor();
      return;
    }
    loadingTexts = true;
    renderTextEditor();
    const res = await sendCmd({ cmd: 'PPT_GET_TEXTS', slot: activeSlot, slide: slotObj.slideIndex || 1 });
    loadingTexts = false;
    cachedTexts = res?.ok && Array.isArray(res.result?.items) ? res.result.items : [];
    renderTextEditor();
  }

  btnPvw.onclick = () => { activeSlot = 'pvw'; lastThumbKey = ''; lastTextKey = ''; render(getState?.(), true); };
  btnPgm.onclick = () => { activeSlot = 'pgm'; lastThumbKey = ''; lastTextKey = ''; render(getState?.(), true); };
  btnEditToggle.onclick = () => {
    editorOpen = !editorOpen;
    renderHeader(getActivePptSlot());
    if (editorOpen) loadTexts();
  };
  btnRefresh.onclick = () => loadThumbs(true);
  btnReloadTxt.onclick = () => loadTexts();
  btnNative.onclick = async () => {
    const slotObj = getActivePptSlot();
    if (!slotObj) return;
    await sendCmd({ cmd: 'PPT_OPEN_NATIVE', slot: activeSlot, slide: slotObj.slideIndex || 1 });
  };

  thumbGrid.addEventListener('click', async (ev) => {
    const card = ev.target.closest('.ppt-thumb-card');
    if (!card) return;
    const slide = Number(card.dataset.slide || 0);
    if (slide >= 1) {
      await sendCmd({ cmd: 'PPT_GOTO', slot: activeSlot, slide });
    }
  });

  selShape.addEventListener('change', () => {
    selectedShapeIndex = Number(selShape.value || 0);
    const cur = cachedTexts.find((it) => it.shapeIndex === selectedShapeIndex);
    txtValue.value = cur ? cur.text : '';
  });

  btnSaveTxt.onclick = async () => {
    const slotObj = getActivePptSlot();
    if (!slotObj || !selectedShapeIndex) return;
    const nextText = txtValue.value;
    btnSaveTxt.disabled = true;
    editorHint.textContent = '⏳ 寫回中...';
    const res = await sendCmd({
      cmd: 'PPT_SET_TEXT',
      slot: activeSlot,
      slide: slotObj.slideIndex || 1,
      shapeIndex: selectedShapeIndex,
      text: nextText
    });
    btnSaveTxt.disabled = false;
    if (res?.ok && res.result?.updated) {
      thumbBust = Date.now();
      editorHint.textContent = `✅ 已寫回第 ${slotObj.slideIndex || 1} 頁並刷新放映畫面`;
      setStatusBanner?.(`💾 已更新 PPT 文字並刷新 ${activeSlot.toUpperCase()} 畫面`);
      await loadTexts();
      renderThumbs(getActivePptSlot());
    } else {
      editorHint.textContent = '⚠️ 寫回失敗，請重試';
    }
  };

  function render(state, forceFetch = false) {
    const slotObj = getActivePptSlot(state);
    renderHeader(slotObj);
    if (!slotObj) {
      cachedThumbs = [];
      cachedTexts = [];
      lastThumbKey = '';
      lastTextKey = '';
      renderThumbs(null);
      renderTextEditor();
      return;
    }
    renderThumbs(slotObj);
    const tabVisible = !root.hidden;
    if (!tabVisible && !forceFetch) return;

    const thumbKey = `${activeSlot}|${slotObj.pptDeckKey}|${slotObj.source}`;
    if (forceFetch || thumbKey !== lastThumbKey) {
      lastThumbKey = thumbKey;
      loadThumbs(false);
    }
    const textKey = `${thumbKey}|${slotObj.slideIndex || 1}`;
    if (editorOpen && (forceFetch || textKey !== lastTextKey)) {
      lastTextKey = textKey;
      loadTexts();
    }
  }

  function onTabActivated() {
    render(getState?.(), true);
  }

  return { render, onTabActivated };
}
