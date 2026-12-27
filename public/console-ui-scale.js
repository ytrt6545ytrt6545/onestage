import { COMMAND_SPECS } from '/core/command-schema.mjs';
import { setIconText } from './console-icons.js';

const SCALE_KEY = 'onestage.consoleUiScaleV4';
const MIN_SCALE = 0.65;
const MAX_SCALE = 2.0;
const STEP_SCALE = 0.1;
const POPOUT_PANEL_ID = new URLSearchParams(window.location.search).get('panel') || '';
const IS_POPOUT = Boolean(POPOUT_PANEL_ID);
const STORAGE_KEY = POPOUT_PANEL_ID ? `${SCALE_KEY}.popout.${POPOUT_PANEL_ID}` : SCALE_KEY;

function getBaseZoom() {
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 720;
  if (IS_POPOUT) {
    const fit = Math.min(1, w / 360, h / 260);
    return Math.max(0.55, Math.round(0.85 * fit * 1000) / 1000);
  }
  // 以原 90% 視覺大小作為新的 100% 基準 (0.76*0.9=0.684, 0.85*0.9=0.765)
  const stdBase = w <= 1360 ? 0.684 : 0.765;
  // 僅在真的縮成迷你小窗 (< 680x420) 時才額外平滑縮小，正常／最大化絕不打折
  const fit = Math.min(1, w / 680, h / 420);
  return Math.max(0.45, Math.round(stdBase * fit * 1000) / 1000);
}

function syncCompactWinClass() {
  if (IS_POPOUT) return;
  document.body?.classList.toggle('is-compact-win', (window.innerWidth || 1280) < 680);
}

function clampScale(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 1;
  return Math.round(Math.min(MAX_SCALE, Math.max(MIN_SCALE, num)) * 100) / 100;
}

function loadSavedScale() {
  try {
    return clampScale(localStorage.getItem(STORAGE_KEY) || 1);
  } catch {
    return 1;
  }
}

function applyUiScale(scale) {
  syncCompactWinClass();
  const next = clampScale(scale);
  document.documentElement.style.zoom = String(Math.round(next * getBaseZoom() * 1000) / 1000);
  const pct = `${Math.round(next * 100)}%`;
  const targets = document.querySelectorAll('#lbl-ui-scale, #btn-ui-scale-reset, #popout-ui-scale-reset, .ui-scale-lbl');
  for (const el of targets) el.textContent = pct;
  try {
    localStorage.setItem(STORAGE_KEY, String(next));
  } catch {
    // 忽略隱私模式或儲存配額限制
  }
  return next;
}

let currentScale = applyUiScale(loadSavedScale());

export function getUiScale() {
  return currentScale;
}

export function stepUiScale(delta) {
  currentScale = applyUiScale(currentScale + Number(delta || 0));
  return currentScale;
}

export function resetUiScale() {
  currentScale = applyUiScale(1);
  return currentScale;
}

document.getElementById('btn-ui-scale-down')?.addEventListener('click', () => {
  stepUiScale(-STEP_SCALE);
});

document.getElementById('btn-ui-scale-up')?.addEventListener('click', () => {
  stepUiScale(STEP_SCALE);
});

document.getElementById('btn-ui-scale-reset')?.addEventListener('click', () => {
  resetUiScale();
});

window.addEventListener('resize', () => applyUiScale(currentScale));
window.addEventListener('load', () => applyUiScale(currentScale));

const btnStageWindow = document.getElementById('btn-stage-window');
let stageWindowVisible = false;

function renderStageWindowBtn(sw) {
  if (!btnStageWindow || !sw) return;
  stageWindowVisible = Boolean(sw.visible);
  setIconText(btnStageWindow, 'tv', stageWindowVisible ? '舞台: 開' : '舞台: 關');
  btnStageWindow.classList.toggle('btn-active-green', stageWindowVisible);
}

btnStageWindow?.addEventListener('click', () => {
  window.onestage?.dispatch?.({ cmd: 'STAGE_WINDOW', visible: !stageWindowVisible });
});

if (window.onestage?.getBootContext && window.onestage?.onStateChange) {
  window.onestage.getBootContext().then((ctx) => renderStageWindowBtn(ctx?.state?.stageWindow)).catch(() => {});
  window.onestage.onStateChange((snap) => renderStageWindowBtn(snap?.stageWindow));
}

export function createLoadingFeedback({ getState, statusBanner }) {
  const counts = { total: 0, pvw: 0, pgm: 0 };

  function resolveNotice(cmdObj) {
    const c = cmdObj?.cmd;
    const st = getState?.();
    if (c === 'DECK_LOAD_SLOT') {
      const cue = (st?.rundown || []).find((x) => x.id === cmdObj.cueId);
      return { slot: cmdObj.slot, text: `⏳ 正在開啟「${cue?.title || '檔案'}」...` };
    }
    if (c === 'LIBRARY_LOAD') {
      const it = (st?.library || []).find((x) => x.id === cmdObj.libraryId);
      return { slot: it?.type === 'audio' ? null : cmdObj.slot, text: `⏳ 正在開啟「${it?.title || '素材'}」...` };
    }
    if (c === 'SHOTBOX_TRIGGER') {
      const pad = st?.shotbox?.pads?.[cmdObj.padId] || st?.shotbox?.pads?.[String(cmdObj.padId)];
      const it = pad?.libraryId ? (st?.library || []).find((x) => x.id === pad.libraryId) : pad?.item;
      const slot = it?.type === 'audio' ? null : (st?.shotbox?.triggerMode === 'pgm' ? 'pgm' : 'pvw');
      return { slot, text: `⏳ 正在開啟「${pad?.customLabel || it?.title || '常用項目'}」...` };
    }
    if (c === 'RUNDOWN_ADD' || c === 'LIBRARY_ADD') return { slot: null, text: `⏳ 正在加入「${cmdObj.title || '檔案'}」...` };
    if (c === 'AMRTF_ADD' || c === 'WEB_PARSE_ADD') return { slot: cmdObj.slot && cmdObj.slot !== 'none' ? cmdObj.slot : null, text: '⏳ 正在載入網頁內容...' };
    if (c === 'PPT_OPEN_NATIVE') return { slot: cmdObj.slot || null, text: '⏳ 正在開啟原生 PowerPoint...' };
    return null;
  }

  function setActive(notice, active) {
    if (!notice) return;
    const delta = active ? 1 : -1;
    counts.total = Math.max(0, counts.total + delta);
    document.body.classList.toggle('is-busy', counts.total > 0);
    statusBanner?.classList.toggle('is-loading', counts.total > 0);
    if (active && statusBanner) statusBanner.textContent = notice.text;
    if (notice.slot === 'pvw' || notice.slot === 'pgm') {
      counts[notice.slot] = Math.max(0, counts[notice.slot] + delta);
      const ov = document.getElementById(`${notice.slot}-loading`);
      const tx = document.getElementById(`${notice.slot}-loading-text`);
      if (tx && active) tx.textContent = notice.text;
      if (ov) ov.hidden = counts[notice.slot] === 0;
    }
  }

  return {
    begin(cmdObj) {
      const notice = resolveNotice(cmdObj);
      setActive(notice, true);
      return () => setActive(notice, false);
    }
  };
}

const FEATURE_GROUPS = [
  { key: 'deck', title: '🎬 舞台與播放控制', match: /^(DECK_|MEDIA_|LASER_|STAGE_WINDOW)/ },
  { key: 'flow', title: '📋 流程、素材庫與常用 6 格', match: /^(RUNDOWN_|LIBRARY_|SHOTBOX_|BG_AUDIO_)/ },
  { key: 'ppt', title: '📑 PPT 播控與現場改字助手', match: /^PPT_/ },
  { key: 'doc', title: '📄 PDF / Word 向量閱讀', match: /^DOC_/ },
  { key: 'study', title: '📖 大慈恩手抄稿、廣論與網頁', match: /^(AMRTF_|WEB_)/ },
  { key: 'dsk', title: '🎨 頂層疊加 DSK（時鐘／倒數／字卡）', match: /^DSK_/ },
  { key: 'layout', title: '🧩 視窗排版與獨立彈出', match: /^(UI_LAYOUT_|PANEL_POPOUT)/ },
  { key: 'sys', title: '🎙️ 語音控場與黑盒子', match: /^(VOICE_|BLACKBOX_)/ }
];

export function renderAiFeatureCatalog(container, { aiPort = 8892, stateRev = 1 } = {}) {
  if (!container) return;
  const revEl = container.querySelector('.ai-rev-badge');
  if (revEl) {
    revEl.textContent = `http://127.0.0.1:${aiPort}/api/ai/schema · StateRev #${stateRev}`;
    return;
  }

  const entries = Object.entries(COMMAND_SPECS);
  const buckets = new Map(FEATURE_GROUPS.map((g) => [g.key, { title: g.title, items: [] }]));
  const other = { title: '📦 其他指令', items: [] };
  for (const [cmd, spec] of entries) {
    const grp = FEATURE_GROUPS.find((g) => g.match.test(cmd));
    (grp ? buckets.get(grp.key) : other).items.push({ cmd, desc: spec.description || '' });
  }

  container.innerHTML = '';
  const summary = document.createElement('div');
  summary.className = 'feat-summary';
  summary.innerHTML = `<strong>📋 系統自動盤點：共 ${entries.length} 項原生同源功能（人類 UI 與 AI 皆可控）</strong>`;
  const rev = document.createElement('span');
  rev.className = 'ai-rev-badge';
  rev.textContent = `http://127.0.0.1:${aiPort}/api/ai/schema · StateRev #${stateRev}`;
  summary.appendChild(rev);
  container.appendChild(summary);

  const grid = document.createElement('div');
  grid.className = 'feat-grid';
  for (const grp of [...buckets.values(), other]) {
    if (grp.items.length === 0) continue;
    const card = document.createElement('div');
    card.className = 'feat-group';
    const head = document.createElement('div');
    head.className = 'feat-head';
    head.textContent = `${grp.title} (${grp.items.length})`;
    card.appendChild(head);
    for (const it of grp.items) {
      const row = document.createElement('div');
      row.className = 'feat-item';
      row.innerHTML = `<code>${it.cmd}</code><span>${it.desc}</span>`;
      card.appendChild(row);
    }
    grid.appendChild(card);
  }
  container.appendChild(grid);
}
