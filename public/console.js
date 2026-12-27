/**
 * OneStage (壹舞台) — 導播主控台純狀態投影前端 (UI = f(State))
 * - 整合雙監視器 WGC、PDF/Word 向量縮放、6-Pad Shotbox、永久素材庫與 DSK 疊加
 */

import { mountDskElements, updateDskElements, buildPvwDskPreviewState } from './shared-dsk.js';
import { createConsoleDocUi } from './console-doc-ui.js';
import { createConsoleShotbox } from './console-shotbox.js';
import { createConsoleStudyUi } from './console-study-ui.js';
import { createConsoleTextUi } from './console-text-ui.js';
import { renderTextDeck } from './text-deck-renderer.js';
import { createConsoleDskUi } from './console-dsk-ui.js';
import { createDskCanvasController } from './console-dsk-canvas.js';
import { createConsoleVoiceUi } from './console-voice-ui.js';
import { createConsoleRundownUi, promptRename } from './console-rundown-ui.js';
import { createConsoleMonitorInteract } from './console-monitor-interact.js';
import { createConsolePptHelper } from './console-ppt-helper.js';
import { createConsoleLayoutDock } from './console-layout-dock.js';
import { createConsoleWorkspaceUi } from './console-workspace-ui.js';
import { setIconText } from './console-icons.js';
import { createConsoleDskMinibar } from './console-dsk-minibar.js';
import { createConsoleContextBar } from './console-context-bar.js';
import { createConsoleDragDrop } from './console-drag-drop.js';
import { createLoadingFeedback, renderAiFeatureCatalog } from './console-ui-scale.js';
import { updateTransportBars, bindPgmStepKeys } from './console-transport-keys.js';
import { createVideoEndBarUi } from './console-video-bar.js';
import { createStatusNotifier } from './console-status-toast.js';

const hudRam = document.getElementById('hud-ram');
const hudProcs = document.getElementById('hud-procs');
const hudBb = document.getElementById('hud-bb');
const hudBbChunks = document.getElementById('hud-bb-chunks');
const hudAiPort = document.getElementById('hud-ai-port');
const statusBanner = document.getElementById('status-banner');
const aiInfoBox = document.getElementById('ai-info-box');

const btnBlackout = document.getElementById('btn-blackout');
const btnBlackbox = document.getElementById('btn-blackbox');
const btnCut = document.getElementById('btn-cut');

const pvwDskRefs = mountDskElements(document.getElementById('pvw-dsk-preview'));
const pgmDskRefs = mountDskElements(document.getElementById('pgm-dsk-preview'));
const pgmBlackoutTag = document.getElementById('pgm-blackout-tag');
const quickModal = document.getElementById('quick-modal');
const modalForm = document.getElementById('modal-form');
const modalHeading = document.getElementById('modal-heading');
const modalTitle = document.getElementById('modal-title');
const modalSrcLabel = document.getElementById('modal-src-label');
const modalSource = document.getElementById('modal-source');

let appState = null;
let aiPort = 8892;
let modalType = 'web';
const wgcStreamCache = new Map();

const setStatusBanner = createStatusNotifier({ statusBanner });
const voiceUi = createConsoleVoiceUi({
  getAiPort: () => aiPort,
  setStatusBanner
});

function mediaUrlFor(filePath) {
  if (!filePath) return '';
  if (/^https?:\/\//i.test(filePath)) return filePath;
  return `http://127.0.0.1:${aiPort}/media?path=${encodeURIComponent(filePath)}`;
}

const loadingFeedback = createLoadingFeedback({ getState: () => appState, statusBanner });

async function sendCmd(cmdObj) {
  if (cmdObj?.cmd !== 'VOICE_CONTROL') {
    const intercepted = await voiceUi.handleInterceptedCommand(cmdObj);
    if (intercepted?.intercepted && intercepted.safeOnly) {
      return { ok: true, intercepted: true, cmd: cmdObj.cmd };
    }
  }
  const endLoading = loadingFeedback.begin(cmdObj);
  try {
    const res = await window.onestage.dispatch(cmdObj);
    if (!res.ok) {
      setStatusBanner(`⚠️ 操作未完成：${res.error}`);
    } else {
      statusBanner.textContent = `✓ 已完成`;
    }
    return res;
  } finally {
    endLoading();
  }
}

const docUi = createConsoleDocUi({
  getState: () => appState,
  sendCmd,
  mediaUrlFor
});

const shotboxUi = createConsoleShotbox({
  getState: () => appState,
  sendCmd,
  setStatusBanner,
  promptRename,
  mediaUrlFor
});

const studyUi = createConsoleStudyUi({
  getState: () => appState,
  sendCmd,
  setStatusBanner
});

const textUi = createConsoleTextUi({ getState: () => appState, sendCmd, setStatusBanner });

const dskUi = createConsoleDskUi({ getState: () => appState, sendCmd, mediaUrlFor });
const dskCanvas = createDskCanvasController({ getState: () => appState, sendCmd });

const rundownUi = createConsoleRundownUi({
  sendCmd,
  setStatusBanner,
  promptRename
});

const monitorInteractUi = createConsoleMonitorInteract({
  getState: () => appState,
  sendCmd,
  setStatusBanner
});

const pptHelperUi = createConsolePptHelper({
  getState: () => appState,
  sendCmd,
  mediaUrlFor,
  setStatusBanner
});

const layoutDockUi = createConsoleLayoutDock({
  sendCmd,
  setStatusBanner
});

let hiddenPanelsCache = [];
const workspaceUi = createConsoleWorkspaceUi({
  getState: () => appState,
  sendCmd,
  setStatusBanner,
  onHiddenPanels: (ids) => { hiddenPanelsCache = Array.isArray(ids) ? ids : []; }
});
const dskMinibar = createConsoleDskMinibar({ getState: () => appState, sendCmd });
const contextBar = createConsoleContextBar();
const videoEndBarUi = createVideoEndBarUi({
  getState: () => appState,
  sendCmd,
  setStatusBanner
});

createConsoleDragDrop({
  getState: () => appState,
  sendCmd,
  setStatusBanner
});

async function getSharedWgcStream(hwnd) {
  if (!hwnd) return null;
  const existing = wgcStreamCache.get(hwnd);
  if (existing) {
    const s = await existing;
    if (s && s.active) return s;
    wgcStreamCache.delete(hwnd);
  }
  const pending = (async () => {
    for (let retry = 0; retry < 4; retry++) {
      try {
        const freshSid = await window.onestage.acquireWindowStreamId(hwnd);
        if (!freshSid) {
          await new Promise((r) => setTimeout(r, 120));
          continue;
        }
        return await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: freshSid,
              minWidth: 1280,
              maxWidth: 1280,
              minHeight: 720,
              maxHeight: 720,
              maxFrameRate: 30
            }
          }
        });
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    return null;
  })();
  wgcStreamCache.set(hwnd, pending);
  return pending;
}

const POPOUT_PANEL = new URLSearchParams(window.location.search).get('panel');

async function renderMonitor(slotName, slotState, state) {
  if (POPOUT_PANEL && POPOUT_PANEL !== 'monitors') return;
  const titleEl = document.getElementById(`${slotName}-title`);
  if (!titleEl) return;
  const metaEl = document.getElementById(`${slotName}-progress`);
  const phEl = document.getElementById(`${slotName}-placeholder`);
  const vidEl = document.getElementById(`${slotName}-video`);
  const imgEl = document.getElementById(`${slotName}-img`);
  const txtEl = document.getElementById(`${slotName}-text`);
  const webEl = document.getElementById(`${slotName}-web-badge`);

  const showPgmKeyVisual = slotName === 'pgm' && slotState.type === 'idle' && Boolean(state.stageMedia?.keyVisualSource);
  titleEl.textContent = showPgmKeyVisual
    ? `🖼️ 主視覺：${state.stageMedia.keyVisualTitle || '待機畫面'}`
    : (slotState.title || '空槽待命');
  if (showPgmKeyVisual) {
    metaEl.textContent = '待機主視覺';
  } else if (slotState.type === 'ppt') {
    metaEl.textContent = `第 ${slotState.slideIndex}/${slotState.slideCount} 頁 · 動畫 ${slotState.clickIndex}/${slotState.clickCount}`;
  } else if (slotState.type === 'pdf' || slotState.type === 'word') {
    metaEl.textContent = `第 ${slotState.slideIndex}/${Math.max(1, slotState.slideCount)} 頁 · ${Math.round((slotState.zoom || 1) * 100)}%`;
  } else if (slotState.type === 'web') {
    const isAmrtf = /^https?:\/\/(?:www\.)?amrtf\.org\b/i.test(slotState.source || '');
    const pct = isAmrtf
      ? Math.round((slotState.meta?.amrtfPrefs?.fontScale ?? state.studyPrefs?.amrtfDefaultStyle?.fontScale ?? 1) * 100)
      : Math.round((slotState.zoomFactor || 1.25) * 100);
    metaEl.textContent = `字級 ${pct}%`;
  } else if (slotState.type === 'text') {
    metaEl.textContent = `第 ${slotState.slideIndex}/${Math.max(1, slotState.slideCount)} 頁 · 字卡`;
  } else {
    metaEl.textContent = slotState.type === 'idle' ? '' : slotState.type.toUpperCase();
  }

  const webHwnd = slotState.type === 'web' && slotState.webDeckKey ? (state.webDecks?.[slotState.webDeckKey]?.hwnd || 0) : 0;
  phEl.hidden = slotState.type !== 'idle' || showPgmKeyVisual;
  vidEl.hidden = !(slotState.type === 'ppt' || slotState.type === 'video' || Boolean(webHwnd));
  imgEl.hidden = !(slotState.type === 'image' || showPgmKeyVisual);
  txtEl.hidden = slotState.type !== 'text';
  webEl.hidden = !(slotState.type === 'web' && !webHwnd);

  await docUi.renderSlotDoc(slotName, slotState);

  if (slotState.type === 'ppt' && slotState.pptDeckKey) {
    const hwnd = state.pptDecks?.[slotState.pptDeckKey]?.hwnd || 0;
    const stream = await getSharedWgcStream(hwnd);
    if (stream && vidEl.srcObject !== stream) {
      vidEl.removeAttribute('src');
      vidEl.srcObject = stream;
      vidEl.play().catch(() => {});
    }
  } else if (slotState.type === 'web' && webHwnd) {
    const stream = await getSharedWgcStream(webHwnd);
    if (stream && vidEl.srcObject !== stream) {
      vidEl.removeAttribute('src');
      vidEl.srcObject = stream;
      vidEl.play().catch(() => {});
    }
  } else if (slotState.type === 'video') {
    if (vidEl.srcObject) vidEl.srcObject = null;
    vidEl.loop = state.stageMedia?.videoEndAction === 'loop';
    const url = mediaUrlFor(slotState.source);
    if (vidEl.dataset.boundUrl !== url) {
      vidEl.dataset.boundUrl = url;
      vidEl.src = url;
    }
    if (slotState.playing) vidEl.play().catch(() => {});
    else vidEl.pause();
  } else if (slotState.type === 'image') {
    imgEl.src = mediaUrlFor(slotState.source);
  } else if (showPgmKeyVisual) {
    const kv = mediaUrlFor(state.stageMedia.keyVisualSource);
    if (imgEl.src !== kv) imgEl.src = kv;
  } else if (slotState.type === 'text') {
    if (slotState.textDeck) renderTextDeck(txtEl, slotState.textDeck, { mediaUrlFor });
  } else if (slotState.type === 'web') {
    webEl.textContent = `🌐 內嵌網頁舞台已就緒\n${slotState.title}\n${slotState.source}`;
  }
}

async function renderAll(state) {
  appState = state;
  const tel = state.telemetry || {};
  hudRam.textContent = `${tel.totalMemoryMB || 0} MB`;
  hudProcs.textContent = `(${tel.processCount || 1} 進程)`;
  hudBb.textContent = `${((tel.blackboxBytes || 0) / (1024 * 1024)).toFixed(2)} MB`;
  hudBbChunks.textContent = `(${tel.blackboxChunks || 0}/12 段)`;
  hudAiPort.textContent = `:${aiPort}`;

  btnBlackout.classList.toggle('is-on', Boolean(state.blackout));
  setIconText(btnBlackout, 'square', state.blackout ? '解除黑屏' : '黑屏救場');
  pgmBlackoutTag.hidden = !state.blackout;
  dskUi.render(state);
  dskCanvas.render(state);
  voiceUi.syncFromState(state.voice);

  if (aiInfoBox) {
    renderAiFeatureCatalog(aiInfoBox, { aiPort, stateRev: state.stateRev });
  }

  rundownUi.render(state);
  shotboxUi.render(state);
  studyUi.render(state);
  textUi.render(state);
  workspaceUi.render(state);
  dskMinibar.render(state);
  contextBar.render(state);
  layoutDockUi.render(state.layout, state.popouts, hiddenPanelsCache);
  updateTransportBars(state);
  videoEndBarUi.render(state);
  await Promise.all([renderMonitor('pvw', state.pvw, state), renderMonitor('pgm', state.pgm, state)]);
  monitorInteractUi.render(state);
  pptHelperUi.render(state);
  updateDskElements(pvwDskRefs, buildPvwDskPreviewState(state.dsk));
  updateDskElements(pgmDskRefs, state.dsk);
}

// 底部頁籤切換
document.querySelectorAll('.dock-tab-btn').forEach((btn) => {
  btn.onclick = () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.dock-tab-btn').forEach((b) => b.classList.toggle('btn-dark', b === btn));
    ['library', 'ppt', 'study', 'text', 'dsk', 'ai'].forEach((name) => {
      const pane = document.getElementById(`tab-${name}`);
      if (pane) pane.hidden = name !== tab;
    });
    if (tab === 'ppt') pptHelperUi.onTabActivated();
    if (tab === 'dsk') dskUi.onTabActivated?.();
  };
});

btnCut.onclick = () => sendCmd({ cmd: 'DECK_CUT', transitionMs: 180 });
btnBlackout.onclick = () => sendCmd({ cmd: 'DECK_BLACKOUT', active: !appState?.blackout });
btnBlackbox.onclick = async () => {
  statusBanner.textContent = '🩺 正在打包最近 60 秒舞台畫面與 5 分鐘紀錄...';
  const res = await sendCmd({ cmd: 'BLACKBOX_CAPTURE', reason: '主控台手動點擊抓問題' });
  if (res.ok && res.result?.zipPath) {
    statusBanner.textContent = `✅ 黑盒子已打包 (${(res.result.bytes / 1024).toFixed(1)} KB): ${res.result.zipPath}`;
  }
};

const stepCmdFor = (t) => (t === 'pdf' || t === 'word' ? 'DOC_STEP' : t === 'text' ? 'TEXT_PAGE' : 'PPT_STEP');
bindPgmStepKeys({ getState: () => appState, sendCmd });

for (const slot of ['pvw', 'pgm']) {
  document.getElementById(`btn-${slot}-prev`).onclick = () => sendCmd({ cmd: stepCmdFor(appState?.[slot]?.type), slot, dir: 'prev' });
  document.getElementById(`btn-${slot}-next`).onclick = () => sendCmd({ cmd: stepCmdFor(appState?.[slot]?.type), slot, dir: 'next' });
  document.getElementById(`btn-${slot}-play`).onclick = () => sendCmd({ cmd: 'MEDIA_CONTROL', slot, action: 'toggle' });
  document.getElementById(`btn-${slot}-zoom-out`).onclick = () => {
    const s = appState?.[slot];
    if (s?.type === 'web' && /^https?:\/\/(?:www\.)?amrtf\.org\b/i.test(s.source || '')) {
      sendCmd({ cmd: 'AMRTF_SET_PREFS', slot, fontDelta: -0.1 });
      return;
    }
    const cur = s?.zoomFactor || 1.25;
    sendCmd({ cmd: 'WEB_ZOOM', slot, zoomFactor: Number((cur - 0.15).toFixed(2)) });
  };
  document.getElementById(`btn-${slot}-zoom-in`).onclick = () => {
    const s = appState?.[slot];
    if (s?.type === 'web' && /^https?:\/\/(?:www\.)?amrtf\.org\b/i.test(s.source || '')) {
      sendCmd({ cmd: 'AMRTF_SET_PREFS', slot, fontDelta: 0.1 });
      return;
    }
    const cur = s?.zoomFactor || 1.25;
    sendCmd({ cmd: 'WEB_ZOOM', slot, zoomFactor: Number((cur + 0.15).toFixed(2)) });
  };
}

document.getElementById('modal-cancel').onclick = () => quickModal.close();
modalForm.onsubmit = async (ev) => {
  ev.preventDefault();
  quickModal.close();
  await sendCmd({ cmd: 'RUNDOWN_ADD', type: modalType, title: modalTitle.value.trim(), source: modalSource.value.trim() });
};

setInterval(() => {
  if (!appState?.dsk) return;
  const t = Date.now();
  updateDskElements(pvwDskRefs, buildPvwDskPreviewState(appState.dsk), t);
  updateDskElements(pgmDskRefs, appState.dsk, t);
  dskCanvas.tick(appState);
  dskMinibar.tick(appState);
  dskUi.tick?.(appState);
}, 250);

async function boot() {
  const ctx = await window.onestage.getBootContext();
  if (ctx?.aiPort) aiPort = ctx.aiPort;
  if (ctx?.state) await renderAll(ctx.state);
  window.onestage.onStateChange((next) => renderAll(next));
}

boot();
