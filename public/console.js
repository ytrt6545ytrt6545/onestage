/**
 * OneStage (壹舞台) — 導播主控台純狀態投影前端 (UI = f(State))
 * - 整合雙監視器 WGC、PDF/Word 向量縮放、6-Pad Shotbox、永久素材庫與 DSK 疊加
 */

import { mountDskElements, updateDskElements } from './shared-dsk.js';
import { getLibraryTypeBadge } from '/core/shotbox-logic.mjs';
import { createConsoleDocUi } from './console-doc-ui.js';
import { createConsoleShotbox } from './console-shotbox.js';
import { createConsoleStudyUi } from './console-study-ui.js';

const hudRam = document.getElementById('hud-ram');
const hudProcs = document.getElementById('hud-procs');
const hudBb = document.getElementById('hud-bb');
const hudBbChunks = document.getElementById('hud-bb-chunks');
const hudAiPort = document.getElementById('hud-ai-port');
const statusBanner = document.getElementById('status-banner');
const rundownCount = document.getElementById('rundown-count');
const rundownList = document.getElementById('rundown-list');
const aiInfoBox = document.getElementById('ai-info-box');

const btnBlackout = document.getElementById('btn-blackout');
const btnBlackbox = document.getElementById('btn-blackbox');
const btnCut = document.getElementById('btn-cut');
const btnDskClock = document.getElementById('btn-dsk-clock');
const selClockPos = document.getElementById('sel-clock-pos');
const btnDskCd = document.getElementById('btn-dsk-cd');
const inpCdLabel = document.getElementById('inp-cd-label');
const inpCdSec = document.getElementById('inp-cd-sec');
const btnDskCard = document.getElementById('btn-dsk-card');
const inpCardTitle = document.getElementById('inp-card-title');
const inpCardSub = document.getElementById('inp-card-sub');
const selCardTheme = document.getElementById('sel-card-theme');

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

function mediaUrlFor(filePath) {
  if (!filePath) return '';
  if (/^https?:\/\//i.test(filePath)) return filePath;
  return `http://127.0.0.1:${aiPort}/media?path=${encodeURIComponent(filePath)}`;
}

async function sendCmd(cmdObj) {
  const res = await window.onestage.dispatch(cmdObj);
  if (!res.ok) {
    statusBanner.textContent = `⚠️ 指令拒絕 [${res.code}]: ${res.error}`;
  } else {
    statusBanner.textContent = `✅ 已執行 ${res.cmd} · StateRev #${res.stateRev}`;
  }
  return res;
}

const docUi = createConsoleDocUi({
  getState: () => appState,
  sendCmd,
  mediaUrlFor
});

const shotboxUi = createConsoleShotbox({
  getState: () => appState,
  sendCmd
});

createConsoleStudyUi({
  sendCmd,
  setStatusBanner: (txt) => { statusBanner.textContent = txt; }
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

async function renderMonitor(slotName, slotState, state) {
  const titleEl = document.getElementById(`${slotName}-title`);
  const metaEl = document.getElementById(`${slotName}-progress`);
  const phEl = document.getElementById(`${slotName}-placeholder`);
  const vidEl = document.getElementById(`${slotName}-video`);
  const imgEl = document.getElementById(`${slotName}-img`);
  const txtEl = document.getElementById(`${slotName}-text`);
  const webEl = document.getElementById(`${slotName}-web-badge`);

  titleEl.textContent = slotState.title || '空槽待命';
  if (slotState.type === 'ppt') {
    metaEl.textContent = `第 ${slotState.slideIndex}/${slotState.slideCount} 頁 · 動畫 ${slotState.clickIndex}/${slotState.clickCount}`;
  } else if (slotState.type === 'pdf' || slotState.type === 'word') {
    metaEl.textContent = `第 ${slotState.slideIndex}/${Math.max(1, slotState.slideCount)} 頁 · ${Math.round((slotState.zoom || 1) * 100)}%`;
  } else if (slotState.type === 'web') {
    metaEl.textContent = `字級 ${Math.round((slotState.zoomFactor || 1.25) * 100)}%`;
  } else {
    metaEl.textContent = slotState.type === 'idle' ? '' : slotState.type.toUpperCase();
  }

  phEl.hidden = slotState.type !== 'idle';
  vidEl.hidden = !(slotState.type === 'ppt' || slotState.type === 'video');
  imgEl.hidden = slotState.type !== 'image';
  txtEl.hidden = slotState.type !== 'text';
  webEl.hidden = slotState.type !== 'web';

  await docUi.renderSlotDoc(slotName, slotState);

  if (slotState.type === 'ppt' && slotState.pptDeckKey) {
    const hwnd = state.pptDecks?.[slotState.pptDeckKey]?.hwnd || 0;
    const stream = await getSharedWgcStream(hwnd);
    if (stream && vidEl.srcObject !== stream) {
      vidEl.removeAttribute('src');
      vidEl.srcObject = stream;
      vidEl.play().catch(() => {});
    }
  } else if (slotState.type === 'video') {
    if (vidEl.srcObject) vidEl.srcObject = null;
    const url = mediaUrlFor(slotState.source);
    if (vidEl.dataset.boundUrl !== url) {
      vidEl.dataset.boundUrl = url;
      vidEl.src = url;
    }
    if (slotState.playing) vidEl.play().catch(() => {});
    else vidEl.pause();
  } else if (slotState.type === 'image') {
    imgEl.src = mediaUrlFor(slotState.source);
  } else if (slotState.type === 'text') {
    txtEl.textContent = slotState.source;
  } else if (slotState.type === 'web') {
    webEl.textContent = `🌐 內嵌網頁舞台已就緒\n${slotState.title}\n${slotState.source}`;
  }
}

function renderRundown(state) {
  rundownCount.textContent = String(state.rundown.length);
  rundownList.innerHTML = '';

  for (const cue of state.rundown) {
    const card = document.createElement('div');
    card.className = 'cue-item';
    if (state.pvw.cueId === cue.id) card.classList.add('is-pvw');
    if (state.pgm.cueId === cue.id) card.classList.add('is-pgm');

    const top = document.createElement('div');
    top.className = 'cue-top';
    const badge = document.createElement('span');
    badge.className = 'cue-type';
    badge.dataset.type = cue.type;
    badge.textContent = getLibraryTypeBadge(cue.type).short;

    const title = document.createElement('span');
    title.className = 'cue-title';
    title.textContent = cue.title;
    top.append(badge, title);

    const actions = document.createElement('div');
    actions.className = 'cue-actions';
    const bPvw = document.createElement('button');
    bPvw.className = 'btn btn-xs';
    bPvw.type = 'button';
    bPvw.textContent = '送預監 PVW';
    bPvw.onclick = () => sendCmd({ cmd: 'DECK_LOAD_SLOT', slot: 'pvw', cueId: cue.id });

    const bPgm = document.createElement('button');
    bPgm.className = 'btn btn-xs btn-dark';
    bPgm.type = 'button';
    bPgm.textContent = '直上 PGM';
    bPgm.onclick = () => sendCmd({ cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: cue.id });

    actions.append(bPvw, bPgm);
    card.append(top, actions);
    rundownList.appendChild(card);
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
  btnBlackout.textContent = state.blackout ? '🟥 解除黑屏' : '⬛ 黑屏救場';
  pgmBlackoutTag.hidden = !state.blackout;

  btnDskClock.classList.toggle('btn-active-green', Boolean(state.dsk.clock.visible));
  btnDskClock.textContent = state.dsk.clock.visible ? '撤下時間' : '開啟時間';
  btnDskCd.classList.toggle('btn-active-green', Boolean(state.dsk.countdown.visible));
  btnDskCd.textContent = state.dsk.countdown.visible ? '撤下倒數' : '啟動倒數';
  btnDskCard.classList.toggle('btn-active-red', Boolean(state.dsk.card.visible));
  btnDskCard.textContent = state.dsk.card.visible ? '撤下字卡' : '上字卡';

  if (aiInfoBox) {
    aiInfoBox.textContent =
      `AI-Native 本機控制端點: http://127.0.0.1:${aiPort}\n` +
      `• GET  /api/ai/schema   (取得強型別指令手冊，含 PPT / PDF / Word / Shotbox / DSK)\n` +
      `• GET  /api/ai/state    (讀取單一 JSON 狀態樹, 當前 StateRev #${state.stateRev})\n` +
      `• POST /api/ai/dispatch (執行指令，與操作員按鈕 100% 同源)\n` +
      `• GET  /api/ai/screenshot?target=stage|console  • POST /api/ai/blackbox`;
  }

  renderRundown(state);
  shotboxUi.render(state);
  await Promise.all([renderMonitor('pvw', state.pvw, state), renderMonitor('pgm', state.pgm, state)]);
  updateDskElements(pgmDskRefs, state.dsk);
}

// 底部頁籤切換
document.querySelectorAll('.dock-tab-btn').forEach((btn) => {
  btn.onclick = () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.dock-tab-btn').forEach((b) => b.classList.toggle('btn-dark', b === btn));
    ['library', 'study', 'dsk', 'ai'].forEach((name) => {
      const pane = document.getElementById(`tab-${name}`);
      if (pane) pane.hidden = name !== tab;
    });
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

for (const slot of ['pvw', 'pgm']) {
  document.getElementById(`btn-${slot}-prev`).onclick = () => {
    const t = appState?.[slot]?.type;
    sendCmd({ cmd: t === 'pdf' || t === 'word' ? 'DOC_STEP' : 'PPT_STEP', slot, dir: 'prev' });
  };
  document.getElementById(`btn-${slot}-next`).onclick = () => {
    const t = appState?.[slot]?.type;
    sendCmd({ cmd: t === 'pdf' || t === 'word' ? 'DOC_STEP' : 'PPT_STEP', slot, dir: 'next' });
  };
  document.getElementById(`btn-${slot}-play`).onclick = () => sendCmd({ cmd: 'MEDIA_CONTROL', slot, action: 'toggle' });
  document.getElementById(`btn-${slot}-zoom-out`).onclick = () => {
    const cur = appState?.[slot]?.zoomFactor || 1.25;
    sendCmd({ cmd: 'WEB_ZOOM', slot, zoomFactor: Number((cur - 0.15).toFixed(2)) });
  };
  document.getElementById(`btn-${slot}-zoom-in`).onclick = () => {
    const cur = appState?.[slot]?.zoomFactor || 1.25;
    sendCmd({ cmd: 'WEB_ZOOM', slot, zoomFactor: Number((cur + 0.15).toFixed(2)) });
  };
}

btnDskClock.onclick = () =>
  sendCmd({ cmd: 'DSK_SET_CLOCK', visible: !appState?.dsk?.clock?.visible, position: selClockPos.value });
btnDskCd.onclick = () =>
  sendCmd({
    cmd: 'DSK_SET_COUNTDOWN',
    visible: !appState?.dsk?.countdown?.visible,
    seconds: Number(inpCdSec.value) || 300,
    label: inpCdLabel.value.trim() || '倒數計時'
  });
btnDskCard.onclick = () =>
  sendCmd({
    cmd: 'DSK_SET_CARD',
    visible: !appState?.dsk?.card?.visible,
    title: inpCardTitle.value,
    subtitle: inpCardSub.value,
    theme: selCardTheme.value
  });

document.getElementById('btn-add-ppt').onclick = async () => {
  const fp = await window.onestage.pickFile('ppt');
  if (fp) await sendCmd({ cmd: 'RUNDOWN_ADD', type: 'ppt', title: fp.split(/[\\/]/).pop(), source: fp });
};
document.getElementById('btn-add-doc').onclick = async () => {
  const fp = await window.onestage.pickFile('doc');
  if (!fp) return;
  const type = /\.pdf$/i.test(fp) ? 'pdf' : 'word';
  await sendCmd({ cmd: 'RUNDOWN_ADD', type, title: fp.split(/[\\/]/).pop(), source: fp });
};
document.getElementById('btn-add-media').onclick = async () => {
  const fp = await window.onestage.pickFile('media');
  if (!fp) return;
  const isImg = /\.(png|jpe?g|webp|svg)$/i.test(fp);
  await sendCmd({ cmd: 'RUNDOWN_ADD', type: isImg ? 'image' : 'video', title: fp.split(/[\\/]/).pop(), source: fp });
};
document.getElementById('btn-add-web').onclick = () => {
  modalType = 'web';
  modalHeading.textContent = '新增廣論／大慈恩／外部網頁';
  modalTitle.value = '廣論時時聽合併範圍播放';
  modalSrcLabel.textContent = '目標網址 (URL)';
  modalSource.value = 'https://lamrimlink.com/merged-player#gl1/12A,747~12B,0,240';
  quickModal.showModal();
};
document.getElementById('btn-add-text').onclick = () => {
  modalType = 'text';
  modalHeading.textContent = '新增舞台速投字卡';
  modalTitle.value = '中場休息公告';
  modalSrcLabel.textContent = '舞台全屏文字內容';
  modalSource.value = '中場休息 15 分鐘\n請準時回座';
  quickModal.showModal();
};

document.getElementById('modal-cancel').onclick = () => quickModal.close();
modalForm.onsubmit = async (ev) => {
  ev.preventDefault();
  quickModal.close();
  await sendCmd({ cmd: 'RUNDOWN_ADD', type: modalType, title: modalTitle.value.trim(), source: modalSource.value.trim() });
};

setInterval(() => {
  if (appState?.dsk) updateDskElements(pgmDskRefs, appState.dsk, Date.now());
}, 250);

async function boot() {
  const ctx = await window.onestage.getBootContext();
  if (ctx?.aiPort) aiPort = ctx.aiPort;
  if (ctx?.state) await renderAll(ctx.state);
  window.onestage.onStateChange((next) => renderAll(next));
}

boot();
