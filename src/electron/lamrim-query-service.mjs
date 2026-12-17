/**
 * OneStage (壹舞台) — 零外部 Chrome 廣論範圍查播服務
 * 直接共用 Electron 內建單一隱藏 BrowserWindow({ show: false })，0 外部 chrome.exe 進程。
 */

import { BrowserWindow } from 'electron';
import { validateLamrimQueryInput } from '../core/lamrim-courses.mjs';

export function createLamrimQueryService({
  helperUrl = process.env.ONESTAGE_LAMRIM_HELPER_URL || 'https://lamrim-study-helper.pages.dev/',
  mockMode = process.env.ONESTAGE_LAMRIM_MOCK === '1'
} = {}) {
  let queryWin = null;
  let currentCourse = '';
  let queue = Promise.resolve();

  function enqueue(fn) {
    const next = queue.then(fn, fn);
    queue = next.catch(() => {});
    return next;
  }

  async function ensureWindowReady() {
    if (queryWin && !queryWin.isDestroyed()) return queryWin;
    queryWin = new BrowserWindow({
      show: false,
      width: 1024,
      height: 768,
      backgroundColor: '#ffffff',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    });
    queryWin.on('closed', () => {
      queryWin = null;
      currentCourse = '';
    });

    await queryWin.loadURL(helperUrl);
    for (let i = 0; i < 30; i++) {
      const ready = await queryWin.webContents.executeJavaScript('Boolean(document.getElementById("course"))').catch(() => false);
      if (ready) {
        await new Promise((r) => setTimeout(r, 200));
        return queryWin;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error('無法載入廣論查播工具頁面 (#course 未就緒)');
  }

  async function executeQuery(params = {}) {
    const check = validateLamrimQueryInput(params);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }
    const { course, tab } = check;

    if (mockMode) {
      if (tab === 'page') {
        const p1 = String(params.p1).trim();
        const l1 = String(params.l1).trim();
        const p2 = String(params.p2 || p1).trim();
        const l2 = String(params.l2 || l1).trim();
        const url = course === 'fengshan'
          ? 'https://lamrim-study-helper.pages.dev/edition-player#edition=fengshan&v1=10&st=3329&et=3600'
          : 'https://lamrimlink.com/merged-player#gl1/12A,747~12B,0,240';
        return { ok: true, course, tab, url, title: `廣論 P${p1}L${l1}-P${p2}L${l2}`, summary: `${check.rule.label} · 模擬查播結果` };
      }
      if (tab === 'text') {
        return {
          ok: true,
          course,
          tab,
          url: 'https://lamrimlink.com/merged-player#gl1/12A,747~12B,0,240',
          title: `廣論「${String(params.startText).slice(0, 8)}」`,
          summary: '模擬原文查播結果'
        };
      }
      const from = String(params.audioFrom || '12A').trim().toUpperCase();
      return {
        ok: true,
        course,
        tab,
        url: `https://lamrimlink.com/merged-player#gl1/${from},0`,
        title: `音檔 ${from}`,
        summary: '模擬音檔範圍結果'
      };
    }

    const win = await ensureWindowReady();
    const wc = win.webContents;

    if (currentCourse !== course) {
      await wc.executeJavaScript(`(() => {
        const single = document.getElementById('mode-single');
        if (single) single.click();
        const sel = document.getElementById('course');
        if (sel && sel.value !== ${JSON.stringify(course)}) {
          sel.value = ${JSON.stringify(course)};
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()`);
      for (let w = 0; w < 24; w++) {
        await new Promise((r) => setTimeout(r, 180));
        const loaded = await wc.executeJavaScript('Boolean(document.getElementById("search") && !document.getElementById("search").disabled)').catch(() => false);
        if (loaded) break;
      }
      currentCourse = course;
    }

    const prevUrl = await wc.executeJavaScript(`(() => {
      for (const cid of ['result', 'audio-range-result', 'nv-result', 'teacher-result']) {
        const box = document.getElementById(cid);
        if (!box) continue;
        const a = box.querySelector('a[href*="/merged-player"], a[href*="lamrim.xyz/player2/"], a[href*="/edition-player"], a[href*="amrtf.org"]');
        if (a) { a.dataset.prevScanned = '1'; return a.href; }
      }
      return '';
    })()`).catch(() => '');

    const payloadJson = JSON.stringify({
      tab,
      p1: String(params.p1 ?? '').trim(),
      l1: String(params.l1 ?? '').trim(),
      p2: String(params.p2 ?? '').trim(),
      l2: String(params.l2 ?? '').trim(),
      startText: String(params.startText ?? '').trim(),
      endText: String(params.endText ?? '').trim(),
      audioFrom: String(params.audioFrom ?? '').trim(),
      startMode: params.startMode === 'time' ? 'time' : 'head',
      startMinutes: String(params.startMinutes ?? '00').trim(),
      startSeconds: String(params.startSeconds ?? '00.0').trim(),
      endFile: String(params.endFile ?? '0').trim(),
      endMode: params.endMode === 'time' ? 'time' : 'tail',
      endMinutes: String(params.endMinutes ?? '10').trim(),
      endSeconds: String(params.endSeconds ?? '00.0').trim()
    });

    await wc.executeJavaScript(`(async () => {
      const p = ${payloadJson};
      const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const tabBtn = document.getElementById(p.tab === 'text' ? 'text-tab' : p.tab === 'audio' ? 'audio-tab' : 'page-tab');
      if (tabBtn) tabBtn.click();
      await new Promise((r) => setTimeout(r, 120));

      if (p.tab === 'page') {
        setVal('p1', p.p1); setVal('l1', p.l1);
        setVal('p2', p.p2 || p.p1); setVal('l2', p.l2 || p.l1);
        document.getElementById('search')?.click();
      } else if (p.tab === 'text') {
        setVal('start-text', p.startText); setVal('end-text', p.endText);
        document.getElementById('search')?.click();
        await new Promise((r) => setTimeout(r, 450));
        const sChoice = document.getElementById('start-choice');
        const eChoice = document.getElementById('end-choice');
        if (sChoice && eChoice && sChoice.options.length > 0 && eChoice.options.length > 0) {
          const getPage = (opt) => {
            const txt = opt?.textContent || '';
            const m = /第\s*(\d+)\s*頁/.exec(txt) || /P?(\d+)/i.exec(txt);
            return m ? Number(m[1]) : 0;
          };
          const sp = getPage(sChoice.options[sChoice.selectedIndex]);
          for (let i = 0; i < eChoice.options.length; i++) {
            if (getPage(eChoice.options[i]) >= sp) { eChoice.selectedIndex = i; break; }
          }
          eChoice.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const confirmBtn = document.getElementById('confirm');
        if (confirmBtn && confirmBtn.offsetParent !== null) confirmBtn.click();
      } else {
        setVal('audio-from', p.audioFrom);
        setVal('audio-start-mode', p.startMode);
        if (p.startMode === 'time') { setVal('audio-start-minutes', p.startMinutes); setVal('audio-start-seconds', p.startSeconds); }
        setVal('audio-end-file', p.endFile);
        setVal('audio-end-mode', p.endMode);
        if (p.endMode === 'time') { setVal('audio-end-minutes', p.endMinutes); setVal('audio-end-seconds', p.endSeconds); }
        Array.from(document.querySelectorAll('button')).find((b) => b.offsetParent !== null && (b.textContent || '').includes('產生播放連結'))?.click();
      }
    })()`);

    for (let attempt = 0; attempt < 25; attempt++) {
      await new Promise((r) => setTimeout(r, 180));
      const extracted = await wc.executeJavaScript(`(() => {
        const cids = ${JSON.stringify(tab === 'audio' ? ['audio-range-result', 'result'] : ['result', 'nv-result', 'teacher-result'])};
        for (const cid of cids) {
          const box = document.getElementById(cid);
          if (!box || box.hidden) continue;
          const links = Array.from(box.querySelectorAll('a[href]'))
            .filter((a) => !a.dataset.prevScanned)
            .map((a) => ({ href: a.href, text: (a.textContent || '').trim() }))
            .filter((a) => a.href.includes('/merged-player') || a.href.includes('lamrim.xyz/player2/') || a.href.includes('/edition-player') || a.href.includes('amrtf.org') || a.href.includes('bwmonastery'));
          if (links.length > 0) {
            const best = links.find((l) => l.href.includes('/merged-player')) || links[0];
            return { found: true, url: best.href, summary: (box.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 200) };
          }
        }
        if (${attempt} >= 3 && ${JSON.stringify(prevUrl)}) {
          return { found: true, url: ${JSON.stringify(prevUrl)}, summary: '同區間查詢結果' };
        }
        const err = Array.from(document.querySelectorAll('.error, [role="alert"]')).find((el) => el.offsetParent !== null && (el.textContent || '').trim().length > 4);
        return err ? { found: false, error: err.textContent.trim().slice(0, 160) } : { found: false };
      })()`);

      if (extracted?.found && extracted.url) {
        let title = '廣論範圍播放';
        if (tab === 'page') title = `P${params.p1}L${params.l1}-P${params.p2 || params.p1}L${params.l2 || params.l1}`;
        else if (tab === 'text') title = `「${String(params.startText).slice(0, 8)}」`;
        else title = `音檔 ${String(params.audioFrom).trim().toUpperCase()}`;
        return { ok: true, course, tab, url: extracted.url, title, summary: extracted.summary || '' };
      }
      if (extracted?.error && attempt >= 4) return { ok: false, error: extracted.error };
    }
    return { ok: false, error: '查無對應講解或連線逾時，請檢查輸入內容' };
  }

  return {
    query: (params) => enqueue(() => executeQuery(params)),
    stop() {
      if (queryWin && !queryWin.isDestroyed()) {
        try { queryWin.destroy(); } catch {}
      }
      queryWin = null;
      currentCourse = '';
    }
  };
}
