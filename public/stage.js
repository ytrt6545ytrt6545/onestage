/**
 * OneStage (壹舞台) — 唯一合成舞台畫布驅動器
 * - WGC 60fps 視訊流綁定雙槽 PowerPoint (deckA / deckB)
 * - HTTP 206 本地影音、圖片、文字速投與內嵌 <webview> 無縫疊化切換
 * - 頂層純 Web DSK 零閃爍更新 + 60 秒 (< 5MB) MediaRecorder 環形黑盒子自動餵入
 */

import { mountDskElements, updateDskElements } from './shared-dsk.js';
import { renderTextDeck } from './text-deck-renderer.js';
import { renderDocToCanvas, clearDocCanvas } from './doc-renderer.js';
import { createStageAudioMixer } from './stage-audio-mixer.js';
import { resolveVideoEndedDispatch } from '/core/stage-media-logic.mjs';

const audioMixer = createStageAudioMixer();

const layerIdle = document.getElementById('layer-idle');
const layerKeyVisual = document.getElementById('layer-key-visual');
const pptVideos = {
  deckA: document.getElementById('ppt-deckA'),
  deckB: document.getElementById('ppt-deckB')
};
const webVideos = {
  webA: document.getElementById('web-webA'),
  webB: document.getElementById('web-webB')
};
const layerVideo = document.getElementById('layer-video');
const layerImage = document.getElementById('layer-image');
const layerText = document.getElementById('layer-text');
const layerWeb = document.getElementById('layer-web');
const layerDoc = document.getElementById('layer-doc');
const stageDocCanvas = document.getElementById('stage-doc-canvas');
const layerBgAudio = document.getElementById('layer-bg-audio');
const layerBlackout = document.getElementById('layer-blackout');
const stageLaserDot = document.getElementById('stage-laser-dot');

function renderStageLaser(pos) {
  if (!stageLaserDot) return;
  const show = Boolean(pos?.enabled !== false && pos?.active);
  stageLaserDot.hidden = !show;
  if (show) {
    const x = Math.max(0, Math.min(1, Number(pos.x) || 0.5));
    const y = Math.max(0, Math.min(1, Number(pos.y) || 0.5));
    stageLaserDot.style.left = `${(x * 100).toFixed(3)}%`;
    stageLaserDot.style.top = `${(y * 100).toFixed(3)}%`;
  }
}
const dskRefs = mountDskElements(document.getElementById('dsk-root'));

const boundHwnds = { deckA: 0, deckB: 0 };
const bindingPromises = { deckA: null, deckB: null };
let currentState = null;
let aiPort = 8892;
let lastVideoSrc = '';
let lastSeekSeq = -1;
let lastWebUrl = '';
let lastBgAudioSrc = '';

layerWeb.addEventListener('load', () => {
  layerWeb.dataset.loaded = '1';
});

layerVideo.addEventListener('ended', () => {
  if (currentState?.pgm?.type !== 'video') return;
  const cmd = resolveVideoEndedDispatch(currentState.stageMedia);
  if (cmd) window.onestage?.dispatch?.(cmd);
});

async function bindWgcStream(videoEl, hwnd) {
  for (let retry = 0; retry < 4; retry++) {
    try {
      const mediaSourceId = await window.onestage.acquireWindowStreamId(hwnd);
      if (!mediaSourceId) {
        await new Promise((r) => setTimeout(r, 120));
        continue;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: mediaSourceId,
            minWidth: 1280,
            maxWidth: 1920,
            minHeight: 720,
            maxHeight: 1080,
            maxFrameRate: 60
          }
        }
      });
      const old = videoEl.srcObject;
      videoEl.srcObject = stream;
      await videoEl.play().catch(() => {});
      if (old && typeof old.getTracks === 'function') {
        old.getTracks().forEach((t) => t.stop());
      }
      return true;
    } catch (err) {
      console.warn('[Stage WGC] Retry bind desktop stream:', hwnd, retry, err);
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  return false;
}

function setActiveLayer(activeEl, transitionMs = 180) {
  const all = [layerIdle, layerKeyVisual, pptVideos.deckA, pptVideos.deckB, webVideos.webA, webVideos.webB, layerVideo, layerImage, layerText, layerWeb, layerDoc];
  const dur = `${Math.max(0, transitionMs)}ms`;
  for (const el of all) {
    el.style.transitionDuration = dur;
    if (el === activeEl) {
      el.classList.add('active');
    } else {
      el.classList.remove('active');
    }
  }
}

function mediaUrlFor(filePath) {
  if (!filePath) return '';
  if (/^https?:\/\//i.test(filePath)) return filePath;
  return `http://127.0.0.1:${aiPort}/media?path=${encodeURIComponent(filePath)}`;
}

async function applyState(state) {
  currentState = state;
  layerBlackout.hidden = !state.blackout;
  if (state.laser) renderStageLaser(state.laser);

  // 1. 確保雙槽 PowerPoint 與雙槽網頁引擎 WGC 視訊流隨 hwnd 就緒即自癒綁定
  const wgcTargets = [
    ['deckA', pptVideos.deckA, state.pptDecks?.deckA?.hwnd || 0],
    ['deckB', pptVideos.deckB, state.pptDecks?.deckB?.hwnd || 0],
    ['webA', webVideos.webA, state.webDecks?.webA?.hwnd || 0],
    ['webB', webVideos.webB, state.webDecks?.webB?.hwnd || 0]
  ];
  for (const [key, vidEl, hwnd] of wgcTargets) {
    const streamActive = Boolean(vidEl?.srcObject && vidEl.srcObject.active);
    if (hwnd && (boundHwnds[key] !== hwnd || !streamActive) && !bindingPromises[key]) {
      bindingPromises[key] = bindWgcStream(vidEl, hwnd)
        .then((ok) => {
          if (ok) boundHwnds[key] = hwnd;
        })
        .finally(() => {
          bindingPromises[key] = null;
        });
      await bindingPromises[key];
    }
  }

  // 2. 切換舞台主節目圖層 (PGM)
  const sm = state.stageMedia || {};
  const kvUrl = sm.keyVisualSource ? mediaUrlFor(sm.keyVisualSource) : '';
  if (layerKeyVisual) {
    if (kvUrl) {
      if (layerKeyVisual.src !== kvUrl) layerKeyVisual.src = kvUrl;
      layerKeyVisual.hidden = false;
    } else {
      layerKeyVisual.hidden = true;
      layerKeyVisual.removeAttribute('src');
    }
  }
  layerVideo.loop = sm.videoEndAction === 'loop';
  const pgm = state.pgm || { type: 'idle' };
  const pgmVideoShouldPlay = pgm.type === 'video' && Boolean(pgm.playing);

  if (pgm.type === 'ppt' && pgm.pptDeckKey && pptVideos[pgm.pptDeckKey]) {
    setActiveLayer(pptVideos[pgm.pptDeckKey], state.transitionMs);
  } else if (pgm.type === 'video') {
    const url = mediaUrlFor(pgm.source);
    if (lastVideoSrc !== url) {
      lastVideoSrc = url;
      layerVideo.src = url;
    }
    if (pgm.seekSeq !== lastSeekSeq && typeof pgm.seekTime === 'number' && pgm.seekSeq > 0) {
      lastSeekSeq = pgm.seekSeq;
      try {
        layerVideo.currentTime = pgm.seekTime;
      } catch {}
    }
    setActiveLayer(layerVideo, state.transitionMs);
  } else if (pgm.type === 'image') {
    const url = mediaUrlFor(pgm.source);
    if (layerImage.src !== url) layerImage.src = url;
    setActiveLayer(layerImage, state.transitionMs);
  } else if (pgm.type === 'text') {
    if (pgm.textDeck) renderTextDeck(layerText, pgm.textDeck, { mediaUrlFor });
    setActiveLayer(layerText, state.transitionMs);
  } else if (pgm.type === 'web') {
    const webHwnd = pgm.webDeckKey ? state.webDecks?.[pgm.webDeckKey]?.hwnd : 0;
    if (webHwnd && webVideos[pgm.webDeckKey]) {
      setActiveLayer(webVideos[pgm.webDeckKey], state.transitionMs);
    } else {
      if (pgm.source && lastWebUrl !== pgm.source) {
        lastWebUrl = pgm.source;
        layerWeb.dataset.loaded = '0';
        layerWeb.src = pgm.source;
      }
      const z = pgm.zoomFactor || 1;
      layerWeb.style.width = `${100 / z}%`;
      layerWeb.style.height = `${100 / z}%`;
      layerWeb.style.transformOrigin = '0 0';
      layerWeb.style.transform = `scale(${z})`;
      setActiveLayer(layerWeb, state.transitionMs);
    }
  } else if (pgm.type === 'pdf' || pgm.type === 'word') {
    const pdfPath = pgm.docPdfPath || (pgm.type === 'pdf' ? pgm.source : '');
    if (pdfPath) {
      setActiveLayer(layerDoc, state.transitionMs);
      renderDocToCanvas({
        canvas: stageDocCanvas,
        container: layerDoc,
        slotState: pgm,
        pdfUrl: mediaUrlFor(pdfPath),
        onMetaDiscovered: (meta) => {
          window.onestage?.dispatch?.({ cmd: 'DOC_SYNC_META', slot: 'pgm', ...meta });
        }
      }).catch((err) => console.warn('[Stage Doc] Render failed:', err));
    }
  } else {
    clearDocCanvas(stageDocCanvas);
    setActiveLayer(kvUrl && layerKeyVisual ? layerKeyVisual : layerIdle, state.transitionMs);
  }

  // 2.5 背景純音訊獨立放音控制（不蓋掉舞台畫面）與 150ms 平滑混音安全艙
  const bg = state.bgAudio || { playing: false };
  const bgShouldPlay = Boolean(bg.playing && bg.source);
  if (bgShouldPlay) {
    const audioUrl = mediaUrlFor(bg.source);
    if (lastBgAudioSrc !== audioUrl) {
      lastBgAudioSrc = audioUrl;
      layerBgAudio.src = audioUrl;
      layerBgAudio.loop = true;
    }
  }
  audioMixer.syncMedia({
    layerVideo,
    layerBgAudio,
    stageAudio: state.stageAudio,
    pgmShouldPlay: pgmVideoShouldPlay,
    bgShouldPlay
  });

  // 3. 更新頂層 DSK 疊加層（不重建 DOM，0 閃爍）
  updateDskElements(dskRefs, state.dsk);
}

// 每 250ms 推進一次時鐘與倒數秒數文字
setInterval(() => {
  if (currentState?.dsk) {
    updateDskElements(dskRefs, currentState.dsk, Date.now());
  }
}, 250);

/**
 * 啟動 60 秒環形黑盒子低功耗畫面錄製 (2 fps, 180 kbps, 5 秒 × 12 段 = 60 秒進主進程記憶體環，抓問題時即時 Flush 最後一秒)
 */
async function startBlackboxRingRecorder(stageHwnd) {
  if (!stageHwnd) return;
  try {
    const stageMediaSourceId = await window.onestage.acquireWindowStreamId(stageHwnd);
    if (!stageMediaSourceId) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: stageMediaSourceId,
          maxWidth: 854,
          maxHeight: 480,
          maxFrameRate: 2
        }
      }
    });

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ? 'video/webm;codecs=vp8'
      : 'video/webm';

    let activeRecorder = null;
    let activeTimer = null;

    function recordNextSegment() {
      if (!stream.active) return;
      const chunks = [];
      const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 180_000 });
      activeRecorder = rec;
      const t0 = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = async () => {
        if (activeTimer) {
          clearTimeout(activeTimer);
          activeTimer = null;
        }
        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: mimeType });
          const ab = await blob.arrayBuffer();
          window.onestage?.pushBlackboxSegment(ab, { durationMs: Date.now() - t0, mimeType });
        }
        if (stream.active) {
          recordNextSegment();
        }
      };
      rec.start();
      activeTimer = setTimeout(() => {
        if (rec.state === 'recording') rec.stop();
      }, 5_000);
    }

    window.onestage?.onFlushBlackbox?.(() => {
      if (activeRecorder && activeRecorder.state === 'recording') {
        activeRecorder.stop();
      }
    });

    recordNextSegment();
  } catch (err) {
    console.warn('[Blackbox Recorder] Skipped:', err);
  }
}

async function boot() {
  if (!window.onestage) return;
  window.onestage.onLaserMove?.((pos) => renderStageLaser(pos));
  const init = await window.onestage.getBootContext();
  if (init?.aiPort) aiPort = init.aiPort;
  if (init?.state) await applyState(init.state);
  if (init?.stageHwnd) {
    startBlackboxRingRecorder(init.stageHwnd);
  }
  window.onestage.onStateChange((nextState) => {
    applyState(nextState);
  });
}

boot();
