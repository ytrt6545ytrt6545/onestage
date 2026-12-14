/**
 * OneStage (壹舞台) — Console「📖 手抄稿 / 廣論」頁籤控制器
 * - 左側：大慈恩 12 系列目錄、最新講次驗證、目錄瀏覽對話框與一鍵加入流程/PVW/PGM/素材庫
 * - 右側：7 大廣論／備覽課程查播（頁行 / 原文 / 音檔）＋ 萬用網址智慧解析貼上
 */

import { AMRTF_SERIES_CATALOG, getAmrtfSeries } from '/core/amrtf-series-catalog.mjs';
import {
  lessonLabel,
  validateLessonInput,
  pickRecentLessons,
  groupLessonsByVolume,
  searchLessons
} from '/core/amrtf-lesson-logic.mjs';
import { LAMRIM_COURSES, getLamrimCourseRule } from '/core/lamrim-courses.mjs';

export function createConsoleStudyUi({ sendCmd, setStatusBanner }) {
  const selSeries = document.getElementById('sel-amrtf-series');
  const inpLesson = document.getElementById('inp-amrtf-lesson');
  const amrtfHint = document.getElementById('amrtf-hint');
  const btnRefresh = document.getElementById('btn-amrtf-refresh');
  const btnBrowse = document.getElementById('btn-amrtf-browse');
  const catalogDialog = document.getElementById('amrtf-catalog-dialog');
  const catalogHeading = document.getElementById('amrtf-catalog-heading');
  const catalogSearch = document.getElementById('inp-amrtf-cat-search');
  const catalogList = document.getElementById('amrtf-catalog-list');

  const selCourse = document.getElementById('sel-lamrim-course');
  const lamrimHint = document.getElementById('lamrim-hint');
  const inpWebPaste = document.getElementById('inp-web-paste');

  const seriesCache = new Map();
  let lamrimMode = 'page';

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

  async function fetchSeriesInfo(seriesId, { refresh = false, lessons = false } = {}) {
    const qs = `?lessons=${lessons ? '1' : '0'}&refresh=${refresh ? '1' : '0'}`;
    const res = await fetch(`/api/amrtf/series/${encodeURIComponent(seriesId)}${qs}`);
    const data = await res.json();
    if (data.ok) {
      const prev = seriesCache.get(seriesId) || {};
      seriesCache.set(seriesId, { ...prev, ...data });
    }
    return data;
  }

  function updateAmrtfValidationUi() {
    const sid = selSeries?.value || 'ggl';
    const series = getAmrtfSeries(sid);
    if (inpLesson) inpLesson.placeholder = series.placeholder;

    const info = seriesCache.get(sid) || null;
    const lessonNumbers = Array.isArray(info?.lessons) ? info.lessons.map((l) => l.n) : undefined;
    const res = validateLessonInput(series, inpLesson?.value || '', info ? { ...info, lessonNumbers } : null);

    if (amrtfHint) {
      amrtfHint.dataset.level = res.level;
      if (res.message) {
        amrtfHint.textContent = res.message;
      } else if (info?.latestN) {
        amrtfHint.textContent = `系列最新記錄：${info.fresh ? '已同步' : '種子快取'} (總計 ${info.total || info.latestN} 筆)`;
        amrtfHint.dataset.level = info.fresh ? 'ok' : 'warn';
      } else {
        amrtfHint.textContent = `請輸入講次（${series.placeholder}）或貼上 amrtf.org 網址`;
        amrtfHint.dataset.level = 'none';
      }
    }
    return res;
  }

  async function submitAmrtf(slot = 'pvw', saveToLibrary = false) {
    const sid = selSeries?.value || 'ggl';
    const raw = (inpLesson?.value || '').trim();
    const check = updateAmrtfValidationUi();
    if (raw && !check.allowSend) {
      setStatusBanner?.(`⚠️ ${check.message}`);
      return;
    }
    await sendCmd({ cmd: 'AMRTF_ADD', seriesId: sid, lessonInput: raw, slot, saveToLibrary });
  }

  function renderCatalogModalContent() {
    if (!catalogList) return;
    const sid = selSeries?.value || 'ggl';
    const series = getAmrtfSeries(sid);
    const info = seriesCache.get(sid) || {};
    catalogHeading.textContent = `📖 ${series.fullLabel} — 官網目錄 (${info.total || 0} 筆)`;
    catalogList.innerHTML = '';

    if (series.mode === 'slug') {
      const works = info.works || [];
      for (const w of works) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-xs cat-lesson-btn';
        btn.textContent = `${w.code} · ${w.title}`;
        btn.onclick = () => {
          if (inpLesson) inpLesson.value = w.code;
          updateAmrtfValidationUi();
          catalogDialog.close();
        };
        catalogList.appendChild(btn);
      }
      return;
    }

    const lessons = info.lessons || [];
    const kw = (catalogSearch?.value || '').trim();
    if (!lessons.length) {
      const msg = document.createElement('div');
      msg.className = 'lib-empty';
      msg.textContent = '尚未載入完整目錄，請點擊「↻」向大慈恩官網取得最新講次清單。';
      catalogList.appendChild(msg);
      return;
    }

    const listToShow = kw ? searchLessons(series, lessons, kw, 60) : pickRecentLessons(lessons, 24);
    const groups = kw ? [{ name: `搜尋「${kw}」(${listToShow.length} 筆)`, items: listToShow }] : groupLessonsByVolume(listToShow);
    for (const grp of groups) {
      const hdr = document.createElement('div');
      hdr.className = 'cat-vol-title';
      hdr.textContent = grp.name;
      catalogList.appendChild(hdr);
      for (const item of grp.items) {
        const lbl = lessonLabel(series, item.n);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-xs cat-lesson-btn';
        btn.textContent = item.title ? `${lbl} · ${item.title}` : lbl;
        btn.onclick = () => {
          if (inpLesson) inpLesson.value = lbl;
          updateAmrtfValidationUi();
          catalogDialog.close();
        };
        catalogList.appendChild(btn);
      }
    }
  }

  function applyLamrimCourseUi() {
    const course = selCourse?.value || 'gl1';
    const rule = getLamrimCourseRule(course);
    document.querySelectorAll('.lamrim-mode-btn').forEach((btn) => {
      const m = btn.dataset.lmode;
      if (m === 'page' || m === 'text') btn.style.display = rule.pageQuery ? '' : 'none';
      btn.classList.toggle('btn-dark', m === lamrimMode);
    });
    if (!rule.pageQuery && (lamrimMode === 'page' || lamrimMode === 'text')) {
      lamrimMode = 'audio';
    }
    ['page', 'text', 'audio', 'paste'].forEach((m) => {
      const box = document.getElementById(`lamrim-pane-${m}`);
      if (box) box.hidden = m !== lamrimMode;
    });
    if (lamrimHint) {
      lamrimHint.dataset.level = 'none';
      lamrimHint.textContent = rule.hint || (rule.pageQuery ? `支援 P1~P${rule.maxPage} 頁行查播（查完自動進 PVW）` : '本系列請依音檔編號或貼上網址');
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
      audioFrom: document.getElementById('inp-laudio-from')?.value || ''
    };

    if (lamrimHint) {
      lamrimHint.dataset.level = 'warn';
      lamrimHint.textContent = '⏳ 正在透過隱藏共用核心查詢範圍連結...';
    }
    try {
      const res = await fetch('/api/lamrim/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const out = await res.json();
      if (!out.ok) {
        if (lamrimHint) {
          lamrimHint.dataset.level = 'error';
          lamrimHint.textContent = `⚠️ ${out.error}`;
        }
        return;
      }
      if (lamrimHint) {
        lamrimHint.dataset.level = 'ok';
        lamrimHint.textContent = `✅ 已取得 ${out.title}（${out.summary || out.url}）`;
      }
      await sendCmd({ cmd: 'WEB_PARSE_ADD', rawText: `${out.title}\n${out.url}`, slot });
    } catch (err) {
      if (lamrimHint) {
        lamrimHint.dataset.level = 'error';
        lamrimHint.textContent = `⚠️ 查詢失敗: ${err.message}`;
      }
    }
  }

  initSelects();
  applyLamrimCourseUi();

  selSeries?.addEventListener('change', async () => {
    await fetchSeriesInfo(selSeries.value, { lessons: false }).catch(() => {});
    updateAmrtfValidationUi();
  });
  inpLesson?.addEventListener('input', updateAmrtfValidationUi);

  btnRefresh &&
    (btnRefresh.onclick = async () => {
      if (amrtfHint) amrtfHint.textContent = '⏳ 正在向大慈恩官網更新最新講次...';
      await fetchSeriesInfo(selSeries?.value || 'ggl', { refresh: true, lessons: true }).catch(() => {});
      updateAmrtfValidationUi();
    });

  btnBrowse &&
    (btnBrowse.onclick = async () => {
      await fetchSeriesInfo(selSeries?.value || 'ggl', { lessons: true }).catch(() => {});
      renderCatalogModalContent();
      catalogDialog?.showModal();
    });
  catalogSearch?.addEventListener('input', renderCatalogModalContent);
  document.getElementById('btn-amrtf-cat-close')?.addEventListener('click', () => catalogDialog?.close());

  document.getElementById('btn-amrtf-add')?.addEventListener('click', () => submitAmrtf('none', false));
  document.getElementById('btn-amrtf-pvw')?.addEventListener('click', () => submitAmrtf('pvw', false));
  document.getElementById('btn-amrtf-pgm')?.addEventListener('click', () => submitAmrtf('pgm', false));
  document.getElementById('btn-amrtf-lib')?.addEventListener('click', () => submitAmrtf('none', true));

  selCourse?.addEventListener('change', applyLamrimCourseUi);
  document.querySelectorAll('.lamrim-mode-btn').forEach((btn) => {
    btn.onclick = () => {
      lamrimMode = btn.dataset.lmode || 'page';
      applyLamrimCourseUi();
    };
  });
  document.getElementById('btn-lamrim-query-pvw')?.addEventListener('click', () => runLamrimQuery('pvw'));
  document.getElementById('btn-lamrim-query-add')?.addEventListener('click', () => runLamrimQuery('none'));
  document.getElementById('btn-web-parse-pvw')?.addEventListener('click', () => runLamrimQuery('pvw'));

  // 啟動時預先讀取預設系列快取資訊
  fetchSeriesInfo(selSeries?.value || 'ggl', { lessons: false }).then(updateAmrtfValidationUi).catch(() => {});

  return { refreshCurrentSeries: () => fetchSeriesInfo(selSeries?.value || 'ggl', { lessons: false }).then(updateAmrtfValidationUi) };
}
