/**
 * OneStage (壹舞台) — 大慈恩 4 合 1 官網目錄清單控制器
 * 支援：前往講次跳卷黃底高光、關鍵字搜尋 (60 筆)、最新 10 講快選 Chips、全部卷冊摺疊手風琴。
 */

import { getAmrtfSeries } from '/core/amrtf-series-catalog.mjs';
import { setIconText } from './console-icons.js';
import {
  lessonLabel,
  inputToLessonNumber,
  pickRecentLessons,
  groupLessonsByVolume,
  searchLessons
} from '/core/amrtf-lesson-logic.mjs';

export function createAmrtfCatalogDialog({ getSeriesId, getSeriesInfo, onRefresh, onPickLesson }) {
  const dialog = document.getElementById('amrtf-catalog-dialog');
  const heading = document.getElementById('amrtf-catalog-heading');
  const gotoInp = document.getElementById('inp-amrtf-cat-goto');
  const searchInp = document.getElementById('inp-amrtf-cat-search');
  const recentRow = document.getElementById('amrtf-cat-recent');
  const listEl = document.getElementById('amrtf-catalog-list');
  const closeBtn = document.getElementById('btn-amrtf-cat-close');
  const refreshBtn = document.getElementById('btn-amrtf-cat-refresh');

  let openVolumeName = '';
  let highlightLessonN = null;

  function pickAndClose(codeOrLabel) {
    onPickLesson?.(codeOrLabel);
    if (dialog?.open) dialog.close();
  }

  function render() {
    if (!listEl) return;
    const sid = getSeriesId();
    const series = getAmrtfSeries(sid);
    const info = getSeriesInfo(sid) || {};
    if (heading) setIconText(heading, 'book-open', ` ${series.fullLabel} — 官網清單 (${info.total || 0} 筆)`);
    if (recentRow) recentRow.innerHTML = '';
    listEl.innerHTML = '';

    if (series.mode === 'slug') {
      const works = info.works || [];
      for (const w of works) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-xs cat-lesson-btn';
        btn.textContent = `${w.code} · ${w.title}`;
        btn.onclick = () => pickAndClose(w.code);
        listEl.appendChild(btn);
      }
      return;
    }

    const lessons = info.lessons || [];
    if (!lessons.length) {
      const msg = document.createElement('div');
      msg.className = 'lib-empty';
      msg.textContent = '尚未載入完整目錄，請點擊「更新」向大慈恩官網取得最新講次清單。';
      listEl.appendChild(msg);
      return;
    }

    // 1. 最新 10 講快選 Chips
    if (recentRow) {
      const recent = pickRecentLessons(lessons, 10);
      const tag = document.createElement('span');
      tag.className = 'cat-recent-lbl';
      tag.textContent = '最新 10 講：';
      recentRow.appendChild(tag);
      for (const item of recent) {
        const lbl = lessonLabel(series, item.n);
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'btn btn-xs cat-chip';
        chip.textContent = lbl;
        chip.title = item.title || lbl;
        chip.onclick = () => pickAndClose(lbl);
        recentRow.appendChild(chip);
      }
    }

    // 2. 關鍵字搜尋（上限 60 筆）
    const kw = (searchInp?.value || '').trim();
    if (kw) {
      const hits = searchLessons(series, lessons, kw, 60);
      const hdr = document.createElement('div');
      hdr.className = 'cat-vol-title';
      setIconText(hdr, 'search', ` 搜尋「${kw}」共 ${hits.length} 筆（上限 60 筆）`);
      listEl.appendChild(hdr);
      for (const item of hits) {
        const lbl = lessonLabel(series, item.n);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-xs cat-lesson-btn';
        btn.textContent = item.title ? `${lbl} · ${item.title}` : lbl;
        btn.onclick = () => pickAndClose(lbl);
        listEl.appendChild(btn);
      }
      return;
    }

    // 3. 全部卷冊折疊手風琴（一次僅展開一卷）
    const groups = groupLessonsByVolume(lessons);
    if (!openVolumeName || !groups.some((g) => g.name === openVolumeName)) {
      openVolumeName = groups[groups.length - 1]?.name || '';
    }

    let hitBtnEl = null;
    for (const grp of groups) {
      const isOpen = grp.name === openVolumeName;
      const accHead = document.createElement('button');
      accHead.type = 'button';
      accHead.className = `cat-acc-head ${isOpen ? 'is-open' : ''}`;
      accHead.textContent = `${isOpen ? '▾' : '▸'} ${grp.name} (${grp.items.length} 講)`;
      accHead.onclick = () => {
        openVolumeName = isOpen ? '' : grp.name;
        highlightLessonN = null;
        render();
      };
      listEl.appendChild(accHead);

      if (isOpen) {
        const body = document.createElement('div');
        body.className = 'cat-acc-body';
        for (const item of grp.items) {
          const lbl = lessonLabel(series, item.n);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `btn btn-xs cat-lesson-btn ${highlightLessonN === item.n ? 'is-goto-hit' : ''}`;
          btn.textContent = item.title ? `${lbl} · ${item.title}` : lbl;
          btn.onclick = () => pickAndClose(lbl);
          if (highlightLessonN === item.n) hitBtnEl = btn;
          body.appendChild(btn);
        }
        listEl.appendChild(body);
      }
    }

    if (hitBtnEl) {
      requestAnimationFrame(() => hitBtnEl.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    }
  }

  function handleGoto() {
    const sid = getSeriesId();
    const series = getAmrtfSeries(sid);
    const info = getSeriesInfo(sid) || {};
    const lessons = info.lessons || [];
    const targetN = inputToLessonNumber(series, gotoInp?.value || '');
    if (targetN === null || !lessons.length) return;
    if (searchInp) searchInp.value = '';
    const groups = groupLessonsByVolume(lessons);
    const foundGrp = groups.find((g) => g.items.some((it) => it.n === targetN));
    if (foundGrp) {
      openVolumeName = foundGrp.name;
      highlightLessonN = targetN;
      render();
    }
  }

  gotoInp?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); handleGoto(); }
  });
  searchInp?.addEventListener('input', () => { highlightLessonN = null; render(); });
  closeBtn?.addEventListener('click', () => dialog?.close());
  refreshBtn?.addEventListener('click', async () => {
    await onRefresh?.();
    render();
  });

  return {
    open() {
      highlightLessonN = null;
      render();
      dialog?.showModal();
      gotoInp?.focus();
    },
    render
  };
}
