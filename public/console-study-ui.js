/**
 * OneStage (壹舞台) — 第一性原則「📖 手抄/廣論」頁籤主控制器
 * - 上方：現場播控與閱讀偏好列 (console-study-controls.js)
 * - 下方：子切換 [📖 大慈恩 12 系列] | [🔍 廣論查播 / 貼網址]
 *   - 大慈恩支援：4合1清單、功德花海作品下拉、兩階段自動背景刷新
 *   - 廣論支援：頁行 / 原文 / 音檔(含起訖時間與跨檔) / 貼網址
 */

import { AMRTF_SERIES_CATALOG, getAmrtfSeries } from '/core/amrtf-series-catalog.mjs';
import { validateLessonInput } from '/core/amrtf-lesson-logic.mjs';
import { LAMRIM_COURSES, getLamrimCourseRule } from '/core/lamrim-courses.mjs';
import { createAmrtfCatalogDialog } from './console-study-catalog.js';
import { createConsoleStudyControls } from './console-study-controls.js';
import { hydrateStaticIcons } from './console-icons.js';

const STUDY_TAB_HTML = `
<div class="study-v2-shell">
  <div class="study-live-bar">
    <div class="study-row">
      <div class="mode-switch">
        <button id="btn-st-slot-pvw" class="btn btn-xs btn-active-green" type="button">PVW</button>
        <button id="btn-st-slot-pgm" class="btn btn-xs" type="button">PGM</button>
      </div>
      <span id="st-target-title" class="study-target-lbl">（目前槽位非網頁）</span>
      <button id="btn-st-rew" class="btn btn-xs" type="button" data-icon="rewind">-5s</button>
      <button id="btn-st-play" class="btn btn-xs btn-dark" type="button" data-icon="play">播放</button>
      <button id="btn-st-fwd" class="btn btn-xs" type="button" data-icon-after="fast-forward">+5s</button>
      <input id="rng-st-seek" class="st-seek-range" type="range" min="0" max="1" value="0" disabled />
      <span id="st-time-lbl" class="st-time-lbl">00:00 / 00:00</span>
      <select id="sel-st-rate" class="input-ctl st-mini-sel" title="播放倍速">
        <option value="0.75">0.75x</option><option value="1" selected>1.0x</option><option value="1.25">1.25x</option><option value="1.5">1.5x</option>
      </select>
    </div>
    <div id="st-amrtf-tools" class="study-row" hidden>
      <div class="mode-switch"><button class="btn btn-xs st-theme-btn" type="button" data-theme="warm">護眼</button><button class="btn btn-xs st-theme-btn" type="button" data-theme="light">白底</button><button class="btn btn-xs st-theme-btn" type="button" data-theme="dark">深色</button></div>
      <button id="btn-st-font-down" class="btn btn-xs" type="button">字−</button><button id="btn-st-font-up" class="btn btn-xs" type="button">字＋</button>
      <select id="sel-st-scroll" class="input-ctl st-mini-sel" title="自動捲動模式"><option value="2">捲動:區段</option><option value="1">捲動:持續</option><option value="0">捲動:關</option></select>
      <label class="dsk-chk"><input id="chk-st-speech" type="checkbox" checked /> 高亮</label>
      <button id="btn-st-video-mode" class="btn btn-xs" type="button" title="切換全文字(藏影片)或全影像" data-icon="book-open">全文字</button>
      <span id="st-intv-wrap" class="study-inline-tight" hidden><select id="sel-st-intv-a" class="input-ctl st-mini-sel" title="黃金段落起點 A"></select><span class="unit-txt">~</span><select id="sel-st-intv-b" class="input-ctl st-mini-sel" title="黃金段落訖點 B"></select><label class="dsk-chk"><input id="chk-st-intv-loop" type="checkbox" /> 循環</label><button id="btn-st-intv-run" class="btn btn-xs" type="button" title="播放選定區間並提早 0.25s 急煞" data-icon="play">區間</button></span>
      <button id="btn-st-save-def" class="btn btn-xs" type="button" title="將目前外觀存為新講次預設值" data-icon="pin">設為預設</button>
    </div>
    <div id="st-lamrim-tools" class="study-row">
      <span class="unit-txt">字級</span><button class="btn btn-xs st-wtext-btn" type="button" data-wdelta="-1">−</button><button class="btn btn-xs st-wtext-btn" type="button" data-wsize="small">小</button><button class="btn btn-xs st-wtext-btn btn-dark" type="button" data-wsize="medium">中</button><button class="btn btn-xs st-wtext-btn" type="button" data-wsize="large">大</button><button class="btn btn-xs st-wtext-btn" type="button" data-wdelta="1">＋</button>
      <label class="dsk-chk"><input id="chk-st-autocut" type="checkbox" /> CUT自播</label>
      <button id="btn-st-open-orig" class="btn btn-xs" type="button" title="獨立小窗開啟廣論查播原站" data-icon="external-link">原站</button>
    </div>
  </div>
  <div class="study-finder-box">
    <div class="study-row">
      <div class="mode-switch">
        <button class="btn btn-xs study-subtab-btn btn-dark" type="button" data-subtab="amrtf" data-icon="book-open">大慈恩 12 系列</button>
        <button class="btn btn-xs study-subtab-btn" type="button" data-subtab="lamrim" data-icon="search">廣論查播 / 貼網址</button>
      </div>
    </div>
    <div id="study-sub-amrtf" class="study-sub-pane">
      <div class="study-row">
        <select id="sel-amrtf-series" class="input-ctl"></select>
        <select id="sel-amrtf-work" class="input-ctl" hidden></select>
        <button id="btn-amrtf-browse" class="btn btn-xs" type="button" data-icon="list">清單</button>
        <button id="btn-amrtf-refresh" class="btn btn-xs" type="button" aria-label="向官網更新最新講次" title="向官網更新最新講次" data-icon="refresh"></button>
        <input id="inp-amrtf-lesson" class="input-ctl study-lesson-inp" type="text" placeholder="如 0566 / 12A" />
        <button id="btn-amrtf-add" class="btn btn-xs" type="button">＋ 入列</button>
        <button id="btn-amrtf-pvw" class="btn btn-xs btn-active-green" type="button">送 PVW</button>
        <button id="btn-amrtf-pgm" class="btn btn-xs btn-dark" type="button">直上 PGM</button>
        <button id="btn-amrtf-lib" class="btn btn-xs" type="button" aria-label="存至永久素材庫" title="存至永久素材庫" data-icon="star"></button>
      </div>
      <div id="amrtf-hint" class="study-hint">載入系列最新記錄...</div>
    </div>
    <div id="study-sub-lamrim" class="study-sub-pane" hidden>
      <div class="study-row">
        <select id="sel-lamrim-course" class="input-ctl st-course-sel"></select>
        <div class="mode-switch">
          <button class="btn btn-xs lamrim-mode-btn btn-dark" type="button" data-lmode="page">頁行</button>
          <button class="btn btn-xs lamrim-mode-btn" type="button" data-lmode="text">原文</button>
          <button class="btn btn-xs lamrim-mode-btn" type="button" data-lmode="audio">音檔</button>
          <button class="btn btn-xs lamrim-mode-btn" type="button" data-lmode="paste">貼網址</button>
        </div>
        <button id="btn-lamrim-query-pvw" class="btn btn-xs btn-dark" type="button" data-icon="search">查播→PVW</button>
        <button id="btn-lamrim-query-add" class="btn btn-xs" type="button">入列</button>
      </div>
      <div class="study-row">
        <div id="lamrim-pane-page" class="study-inline">
          <span class="unit-txt">起頁</span><input id="inp-lp1" class="input-ctl input-mini" type="number" min="1" value="20" />
          <span class="unit-txt">行</span><input id="inp-ll1" class="input-ctl input-mini" type="text" value="1" />
          <span class="unit-txt">～ 迄頁</span><input id="inp-lp2" class="input-ctl input-mini" type="number" min="1" value="20" />
          <span class="unit-txt">行</span><input id="inp-ll2" class="input-ctl input-mini" type="text" value="7" />
        </div>
        <div id="lamrim-pane-text" class="study-inline" hidden>
          <input id="inp-ltext-s" class="input-ctl" type="text" placeholder="起始原文 (≥2字)" />
          <input id="inp-ltext-e" class="input-ctl" type="text" placeholder="結束原文" />
        </div>
        <div id="lamrim-pane-audio" class="study-inline" hidden>
          <input id="inp-laudio-from" class="input-ctl st-aud-inp" type="text" placeholder="編號 如 12A" />
          <select id="sel-laudio-smode" class="input-ctl st-mini-sel"><option value="head">起:開頭</option><option value="time">起:指定</option></select>
          <span id="laudio-stime-box" class="study-inline-tight" hidden><input id="inp-laudio-smin" class="input-ctl input-xs" type="number" min="0" value="0" />:<input id="inp-laudio-ssec" class="input-ctl input-xs" type="number" min="0" max="59" value="0" /></span>
          <select id="sel-laudio-efile" class="input-ctl st-mini-sel"><option value="0">同檔</option><option value="1">+1檔</option><option value="2">+2檔</option></select>
          <select id="sel-laudio-emode" class="input-ctl st-mini-sel"><option value="tail">迄:結尾</option><option value="time">迄:指定</option></select>
          <span id="laudio-etime-box" class="study-inline-tight" hidden><input id="inp-laudio-emin" class="input-ctl input-xs" type="number" min="0" value="0" />:<input id="inp-laudio-esec" class="input-ctl input-xs" type="number" min="0" max="59" value="0" /></span>
        </div>
        <div id="lamrim-pane-paste" class="study-inline" hidden>
          <input id="inp-web-paste" class="input-ctl" type="text" placeholder="貼 lamrimlink / lamrim.xyz / YouTube 網址（支援多行）" />
          <button id="btn-web-parse-pvw" class="btn btn-xs btn-dark" type="button">解析→PVW</button>
        </div>
      </div>
      <div id="lamrim-hint" class="study-hint">支援頁行、原文、音檔起訖與整批網址貼上</div>
    </div>
  </div>
</div>`;

export function createConsoleStudyUi({ getState, sendCmd, setStatusBanner }) {
  const host = document.getElementById('tab-study');
  if (host && !host.children.length) { host.innerHTML = STUDY_TAB_HTML; hydrateStaticIcons(host); }
  const selSeries = document.getElementById('sel-amrtf-series');
  const selWork = document.getElementById('sel-amrtf-work');
  const inpLesson = document.getElementById('inp-amrtf-lesson');
  const amrtfHint = document.getElementById('amrtf-hint');
  const btnRefresh = document.getElementById('btn-amrtf-refresh');
  const btnBrowse = document.getElementById('btn-amrtf-browse');

  const selCourse = document.getElementById('sel-lamrim-course');
  const lamrimHint = document.getElementById('lamrim-hint');
  const inpWebPaste = document.getElementById('inp-web-paste');
  const selStartMode = document.getElementById('sel-laudio-smode');
  const selEndMode = document.getElementById('sel-laudio-emode');
  const boxStartTime = document.getElementById('laudio-stime-box');
  const boxEndTime = document.getElementById('laudio-etime-box');

  const seriesCache = new Map();
  let subTab = 'amrtf';
  let lamrimMode = 'page';

  const controls = createConsoleStudyControls({ getState, sendCmd, setStatusBanner });

  function initSelects() {
    if (selSeries) {
      selSeries.innerHTML = '';
      for (const s of AMRTF_SERIES_CATALOG) {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = s.fullLabel;
        selSeries.appendChild(opt);
      }
    }
    if (selCourse) {
      selCourse.innerHTML = '';
      for (const c of LAMRIM_COURSES) {
        const opt = document.createElement('option');
        opt.value = c.value;
        opt.textContent = c.label;
        selCourse.appendChild(opt);
      }
    }
  }

  async function fetchSeriesInfo(seriesId, { refresh = false, lessons = true } = {}) {
    const qs = `?lessons=${lessons ? '1' : '0'}&refresh=${refresh ? '1' : '0'}`;
    const res = await fetch(`/api/amrtf/series/${encodeURIComponent(seriesId)}${qs}`);
    const data = await res.json();
    if (data.ok) {
      const prev = seriesCache.get(seriesId) || {};
      seriesCache.set(seriesId, { ...prev, ...data });
    }
    return data;
  }

  function syncSlugWorkSelect(series, info) {
    const isSlug = series.mode === 'slug';
    if (selWork) selWork.hidden = !isSlug;
    if (btnBrowse) btnBrowse.hidden = isSlug;
    if (inpLesson) inpLesson.hidden = isSlug;
    if (isSlug && selWork) {
      const works = info?.works || [];
      selWork.innerHTML = '<option value="">選擇作品 ▾</option>';
      for (const w of works) {
        const opt = document.createElement('option');
        opt.value = w.code;
        opt.textContent = `${w.code} · ${w.title}`;
        selWork.appendChild(opt);
      }
    }
  }

  function updateAmrtfValidationUi() {
    const sid = selSeries?.value || 'ggl';
    const series = getAmrtfSeries(sid);
    const info = seriesCache.get(sid) || null;
    syncSlugWorkSelect(series, info);
    if (inpLesson) inpLesson.placeholder = series.placeholder;

    const rawVal = series.mode === 'slug' ? (selWork?.value || '') : (inpLesson?.value || '');
    const lessonNumbers = Array.isArray(info?.lessons) ? info.lessons.map((l) => l.n) : undefined;
    const res = validateLessonInput(series, rawVal, info ? { ...info, lessonNumbers } : null);

    if (amrtfHint) {
      amrtfHint.dataset.level = res.level;
      if (res.message) {
        amrtfHint.textContent = res.message;
      } else if (info?.latestN || info?.total) {
        amrtfHint.textContent = `系列最新：${info.fresh ? '已同步官網' : '快取（背景更新中）'} · 共 ${info.total || info.latestN} 筆`;
        amrtfHint.dataset.level = info.fresh ? 'ok' : 'warn';
      } else {
        amrtfHint.textContent = `請輸入講次（${series.placeholder}）或開啟「清單」瀏覽`;
        amrtfHint.dataset.level = 'none';
      }
    }
    return res;
  }

  const catalogDialog = createAmrtfCatalogDialog({
    getSeriesId: () => selSeries?.value || 'ggl',
    getSeriesInfo: (sid) => seriesCache.get(sid),
    onRefresh: async () => {
      const sid = selSeries?.value || 'ggl';
      await fetchSeriesInfo(sid, { refresh: true, lessons: true });
      updateAmrtfValidationUi();
    },
    onPickLesson: (lbl) => {
      if (inpLesson) {
        inpLesson.value = lbl;
        inpLesson.focus();
      }
      updateAmrtfValidationUi();
    }
  });

  async function loadSeriesWithBgRefresh(sid) {
    const cached = await fetchSeriesInfo(sid, { refresh: false, lessons: true });
    updateAmrtfValidationUi();
    if (cached.ok && !cached.fresh) {
      fetchSeriesInfo(sid, { refresh: true, lessons: true })
        .then(() => {
          if ((selSeries?.value || 'ggl') === sid) {
            updateAmrtfValidationUi();
            catalogDialog.render();
          }
        })
        .catch(() => {});
    }
  }

  async function submitAmrtf(slot = 'pvw', saveToLibrary = false) {
    const sid = selSeries?.value || 'ggl';
    const series = getAmrtfSeries(sid);
    const raw = (series.mode === 'slug' ? selWork?.value : inpLesson?.value || '').trim();
    const check = updateAmrtfValidationUi();
    if (raw && !check.allowSend) {
      setStatusBanner?.(`無法送出：${check.message}`);
      return;
    }
    if (raw) {
      try {
        const res = await fetch(`/api/amrtf/check?seriesId=${encodeURIComponent(sid)}&lessonInput=${encodeURIComponent(raw)}`);
        const out = await res.json();
        if (out.status === 'not_found') {
          if (amrtfHint) { amrtfHint.dataset.level = 'error'; amrtfHint.textContent = '官網查無此講次頁面 (404)，已攔截送出'; }
          setStatusBanner?.('官網查無此講次 (404)');
          return;
        }
      } catch {}
    }
    await sendCmd({ cmd: 'AMRTF_ADD', seriesId: sid, lessonInput: raw, slot, saveToLibrary });
  }

  function applySubTabUi() {
    document.querySelectorAll('.study-subtab-btn').forEach((b) => {
      b.classList.toggle('btn-dark', b.dataset.subtab === subTab);
    });
    const pAmrtf = document.getElementById('study-sub-amrtf');
    const pLamrim = document.getElementById('study-sub-lamrim');
    if (pAmrtf) pAmrtf.hidden = subTab !== 'amrtf';
    if (pLamrim) pLamrim.hidden = subTab !== 'lamrim';
  }

  function applyLamrimCourseUi() {
    const course = selCourse?.value || 'gl1';
    const rule = getLamrimCourseRule(course);
    document.querySelectorAll('.lamrim-mode-btn').forEach((btn) => {
      const m = btn.dataset.lmode;
      if (m === 'page' || m === 'text') btn.style.display = rule.pageQuery ? '' : 'none';
      btn.classList.toggle('btn-dark', m === lamrimMode);
    });
    if (!rule.pageQuery && (lamrimMode === 'page' || lamrimMode === 'text')) lamrimMode = 'audio';
    ['page', 'text', 'audio', 'paste'].forEach((m) => {
      const box = document.getElementById(`lamrim-pane-${m}`);
      if (box) box.hidden = m !== lamrimMode;
    });
    if (boxStartTime) boxStartTime.hidden = selStartMode?.value !== 'time';
    if (boxEndTime) boxEndTime.hidden = selEndMode?.value !== 'time';
    if (lamrimHint) {
      lamrimHint.dataset.level = 'none';
      lamrimHint.textContent = rule.hint || (rule.pageQuery ? `支援 P1~P${rule.maxPage} 頁行查播` : '請依音檔編號或貼上網址');
    }
  }

  async function runLamrimQuery(slot = 'pvw') {
    if (lamrimMode === 'paste') {
      const rawText = (inpWebPaste?.value || '').trim();
      if (!rawText) return;
      await sendCmd({ cmd: 'WEB_PARSE_ADD', rawText, slot });
      return;
    }
    const payload = {
      course: selCourse?.value || 'gl1',
      tab: lamrimMode,
      p1: document.getElementById('inp-lp1')?.value || '',
      l1: document.getElementById('inp-ll1')?.value || '',
      p2: document.getElementById('inp-lp2')?.value || '',
      l2: document.getElementById('inp-ll2')?.value || '',
      startText: document.getElementById('inp-ltext-s')?.value || '',
      endText: document.getElementById('inp-ltext-e')?.value || '',
      audioFrom: document.getElementById('inp-laudio-from')?.value || '',
      startMode: selStartMode?.value || 'head',
      startMinutes: document.getElementById('inp-laudio-smin')?.value || '0',
      startSeconds: document.getElementById('inp-laudio-ssec')?.value || '0',
      endFile: document.getElementById('sel-laudio-efile')?.value || '0',
      endMode: selEndMode?.value || 'tail',
      endMinutes: document.getElementById('inp-laudio-emin')?.value || '0',
      endSeconds: document.getElementById('inp-laudio-esec')?.value || '0'
    };
    if (lamrimHint) {
      lamrimHint.dataset.level = 'warn';
      lamrimHint.textContent = '正在查詢範圍連結...';
    }
    try {
      const res = await fetch('/api/lamrim/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const out = await res.json();
      if (!out.ok) {
        if (lamrimHint) { lamrimHint.dataset.level = 'error'; lamrimHint.textContent = `查詢失敗：${out.error}`; }
        return;
      }
      if (lamrimHint) { lamrimHint.dataset.level = 'ok'; lamrimHint.textContent = `已查得：${out.title}`; }
      await sendCmd({ cmd: 'WEB_PARSE_ADD', rawText: `${out.title}\n${out.url}`, slot });
    } catch (err) {
      if (lamrimHint) { lamrimHint.dataset.level = 'error'; lamrimHint.textContent = `查詢失敗：${err.message}`; }
    }
  }

  initSelects();
  applySubTabUi();
  applyLamrimCourseUi();

  document.querySelectorAll('.study-subtab-btn').forEach((b) => {
    b.onclick = () => { subTab = b.dataset.subtab; applySubTabUi(); };
  });
  selSeries?.addEventListener('change', () => {
    if (inpLesson) inpLesson.value = '';
    loadSeriesWithBgRefresh(selSeries.value);
  });
  inpLesson?.addEventListener('input', updateAmrtfValidationUi);
  inpLesson?.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); submitAmrtf('pvw', false); } });
  btnRefresh?.addEventListener('click', async () => {
    const sid = selSeries?.value || 'ggl';
    if (amrtfHint) { amrtfHint.dataset.level = 'warn'; amrtfHint.textContent = '正在向大慈恩官網更新目錄...'; }
    await fetchSeriesInfo(sid, { refresh: true, lessons: true });
    updateAmrtfValidationUi();
  });
  btnBrowse?.addEventListener('click', async () => {
    const sid = selSeries?.value || 'ggl';
    if (!seriesCache.get(sid)?.lessons?.length) await fetchSeriesInfo(sid, { refresh: false, lessons: true });
    catalogDialog.open();
  });

  document.getElementById('btn-amrtf-add')?.addEventListener('click', () => submitAmrtf('none', false));
  document.getElementById('btn-amrtf-pvw')?.addEventListener('click', () => submitAmrtf('pvw', false));
  document.getElementById('btn-amrtf-pgm')?.addEventListener('click', () => submitAmrtf('pgm', false));
  document.getElementById('btn-amrtf-lib')?.addEventListener('click', () => submitAmrtf('none', true));

  selCourse?.addEventListener('change', applyLamrimCourseUi);
  selStartMode?.addEventListener('change', applyLamrimCourseUi);
  selEndMode?.addEventListener('change', applyLamrimCourseUi);
  document.querySelectorAll('.lamrim-mode-btn').forEach((btn) => {
    btn.onclick = () => { lamrimMode = btn.dataset.lmode; applyLamrimCourseUi(); };
  });
  document.getElementById('btn-lamrim-query-pvw')?.addEventListener('click', () => runLamrimQuery('pvw'));
  document.getElementById('btn-lamrim-query-add')?.addEventListener('click', () => runLamrimQuery('none'));
  document.getElementById('btn-web-parse-pvw')?.addEventListener('click', () => runLamrimQuery('pvw'));

  loadSeriesWithBgRefresh(selSeries?.value || 'ggl');

  return { render: controls.render };
}
