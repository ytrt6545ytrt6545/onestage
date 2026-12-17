/**
 * OneStage (壹舞台) — 背景網頁雙引擎媒體橋接與閱讀偏好注入器
 * - 大慈恩雙引擎 (HTML5 <audio> + YouTube window.player) 播控與 1:1 舊版淨化排版
 * - 廣論播放器播控與多站字級 (lamrimlink / lamrim.xyz / edition-player)
 * - 450ms 遙測輪詢回寫 StageStore、PVW 防偷跑護欄、以及任何切離 PGM 時防背景漏音
 */

import { isAmrtfUrl, isLamrimUrl } from '../core/study-prefs-logic.mjs';
import {
  isYoutubeEmbedUrl,
  buildYoutubePureInjectScript,
  LAMRIM_SINGLETON_CHECK_SCRIPT,
  LAMRIM_TELEMETRY_CALL,
  buildLamrimBootstrapScript,
  buildLamrimControlCall,
  buildLamrimTextSizeCall,
  buildLamrimWarmGuardCall
} from '../cartridges/lamrim/lamrim-runtime-entry.mjs';
import {
  AMRTF_SINGLETON_CHECK_SCRIPT,
  buildAmrtfBootstrapScript,
  buildAmrtfApplyCall,
  buildAmrtfIntervalCall
} from '../cartridges/amrtf/amrtf-runtime-entry.mjs';

export function createWebDeckMediaBridge({ webDeckDriver, store, libraryStore }) {
  const deckMetaCache = new Map(); // deckKey -> { amrtfPrefs, webTextPrefs }
  let pollTimer = null;

  async function execOnDeck(deckKey, script) {
    const entry = webDeckDriver?.getDeckEntry?.(deckKey);
    if (!entry || !entry.win || entry.win.isDestroyed()) return null;
    try {
      return await entry.win.webContents.executeJavaScript(script, true);
    } catch {
      return null;
    }
  }

  // 常駐單例：頁面內尚無 window.__OS_AMRTF__ 才注入一次 bootstrap（每次導航僅一次），其後只送小型 JSON 呼叫
  async function ensureAmrtfSingleton(deckKey, prefs) {
    if ((await execOnDeck(deckKey, AMRTF_SINGLETON_CHECK_SCRIPT)) === true) return true;
    const res = await execOnDeck(deckKey, buildAmrtfBootstrapScript(prefs));
    return Boolean(res && res.ok);
  }

  async function callAmrtfApply(deckKey, prefs) {
    if (!(await ensureAmrtfSingleton(deckKey, prefs))) return null;
    return execOnDeck(deckKey, buildAmrtfApplyCall(prefs));
  }

  // 廣論／通用網頁常駐單例：每次導航僅注入一次 bootstrap，其後皆為單行 JSON 呼叫
  async function ensureLamrimSingleton(deckKey) {
    if ((await execOnDeck(deckKey, LAMRIM_SINGLETON_CHECK_SCRIPT)) === true) return true;
    const res = await execOnDeck(deckKey, buildLamrimBootstrapScript());
    return Boolean(res && res.ok);
  }

  async function callLamrim(deckKey, callScript) {
    if (!(await ensureLamrimSingleton(deckKey))) return null;
    return execOnDeck(deckKey, callScript);
  }

  async function injectYoutubePureFrames(deckKey) {
    const entry = webDeckDriver?.getDeckEntry?.(deckKey);
    if (!entry || !entry.win || entry.win.isDestroyed()) return;
    const frames = entry.win.webContents.mainFrame?.framesInSubtree || [];
    const script = buildYoutubePureInjectScript();
    for (const f of frames) {
      if (isYoutubeEmbedUrl(f.url)) {
        try { await f.executeJavaScript(script, true); } catch {}
      }
    }
  }

  function isDeckOnPgm(deckKey) {
    const st = store.getState();
    return st.pgm?.type === 'web' && st.pgm.webDeckKey === deckKey;
  }

  async function applyDeckVisuals(deckKey) {
    const entry = webDeckDriver?.getDeckEntry?.(deckKey);
    if (!entry || !entry.url) return;
    const cached = deckMetaCache.get(deckKey) || {};
    const onPgm = isDeckOnPgm(deckKey);
    if (isAmrtfUrl(entry.url)) {
      const prefs = cached.amrtfPrefs || store.getState().studyPrefs?.amrtfDefaultStyle;
      await callAmrtfApply(deckKey, prefs);
      await injectYoutubePureFrames(deckKey);
    } else if (isLamrimUrl(entry.url)) {
      const wPrefs = cached.webTextPrefs || { textSize: 'large', textStep: 0 };
      await callLamrim(deckKey, buildLamrimTextSizeCall(wPrefs));
    }
    await callLamrim(deckKey, buildLamrimWarmGuardCall(!onPgm));
  }

  function bindDeckAutoInject(deckKey) {
    const entry = webDeckDriver?.getDeckEntry?.(deckKey);
    if (!entry || !entry.win || entry.win.isDestroyed() || entry.__mediaBridgeBound) return;
    entry.__mediaBridgeBound = true;
    entry.win.webContents.on('dom-ready', () => {
      applyDeckVisuals(deckKey).catch(() => {});
    });
    entry.win.webContents.on('did-finish-load', () => {
      applyDeckVisuals(deckKey).catch(() => {});
      setTimeout(() => applyDeckVisuals(deckKey).catch(() => {}), 900);
    });
    entry.win.webContents.on('did-frame-finish-load', () => {
      injectYoutubePureFrames(deckKey).catch(() => {});
    });
  }

  async function controlMedia(deckKey, { action, time, rate } = {}) {
    const entry = webDeckDriver?.getDeckEntry?.(deckKey);
    if (!entry) return null;
    const amrtf = isAmrtfUrl(entry.url);
    if (amrtf) await injectYoutubePureFrames(deckKey);
    return callLamrim(deckKey, buildLamrimControlCall({ action, time, rate, isAmrtf: amrtf }));
  }

  async function syncActiveAudioGuard() {
    const st = store.getState();
    const pgmWeb = st.pgm?.type === 'web' ? st.pgm.webDeckKey : null;
    for (const k of ['webA', 'webB']) {
      const isLive = k === pgmWeb;
      webDeckDriver?.setMuted?.(k, !isLive);
      const entry = webDeckDriver?.getDeckEntry?.(k);
      if (entry && !isLive) {
        await callLamrim(k, buildLamrimWarmGuardCall(true));
        await controlMedia(k, { action: 'pause' });
      }
    }
  }

  async function syncOnOpen(deckKey, itemMeta = {}) {
    bindDeckAutoInject(deckKey);
    deckMetaCache.set(deckKey, {
      amrtfPrefs: itemMeta.amrtfPrefs || null,
      webTextPrefs: itemMeta.webTextPrefs || null
    });
    await applyDeckVisuals(deckKey);
    await syncActiveAudioGuard();
  }

  async function handleCutEffect({ pgm }) {
    const pgmWeb = pgm?.type === 'web' ? pgm.webDeckKey : null;
    await syncActiveAudioGuard();
    if (pgmWeb) {
      await callLamrim(pgmWeb, buildLamrimWarmGuardCall(false));
      if (store.getState().studyPrefs?.webAutoPlayOnCut) {
        await controlMedia(pgmWeb, { action: 'play' });
      }
    }
  }

  async function pollOnce() {
    const st = store.getState();
    const activeKeys = new Set();
    if (st.pvw?.type === 'web' && st.pvw.webDeckKey) activeKeys.add(st.pvw.webDeckKey);
    if (st.pgm?.type === 'web' && st.pgm.webDeckKey) activeKeys.add(st.pgm.webDeckKey);
    if (activeKeys.size === 0) return;

    for (const key of activeKeys) {
      const tel = await callLamrim(key, LAMRIM_TELEMETRY_CALL);
      if (!tel || tel.error) continue;
      const prev = st.webDecks?.[key] || {};
      const changed =
        prev.isPlaying !== tel.isPlaying ||
        prev.engineType !== tel.engineType ||
        Math.abs((prev.currentTime || 0) - tel.currentTime) >= 0.4 ||
        Math.abs((prev.duration || 0) - tel.duration) >= 0.5 ||
        prev.playbackRate !== tel.playbackRate ||
        (prev.markers?.length || 0) !== (tel.markers?.length || 0) ||
        Boolean(prev.interval?.active) !== Boolean(tel.interval?.active);
      if (changed) {
        store.updateWebDeckMeta(key, tel);
      }
    }
  }

  let lastPgmWebKey = null;
  store?.subscribe?.((snap) => {
    const cur = snap?.pgm?.type === 'web' ? snap.pgm.webDeckKey : null;
    if (cur !== lastPgmWebKey) {
      lastPgmWebKey = cur;
      syncActiveAudioGuard().catch(() => {});
    }
  });

  function startTelemetry() {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
      pollOnce().catch(() => {});
    }, 450);
  }

  function stop() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function handleEffect(eff) {
    if (eff.type === 'WEB_MEDIA_CONTROL') {
      const dk = eff.deckKey || store.getState()[eff.slot]?.webDeckKey;
      if (dk) return controlMedia(dk, { action: eff.action, time: eff.time, rate: eff.rate });
      return null;
    }
    if (eff.type === 'AMRTF_APPLY_PREFS') {
      const prev = deckMetaCache.get(eff.deckKey) || {};
      deckMetaCache.set(eff.deckKey, { ...prev, amrtfPrefs: eff.prefs });
      const res = await callAmrtfApply(eff.deckKey, eff.prefs);
      await injectYoutubePureFrames(eff.deckKey);
      return res;
    }
    if (eff.type === 'WEB_APPLY_TEXT_SIZE') {
      const prev = deckMetaCache.get(eff.deckKey) || {};
      deckMetaCache.set(eff.deckKey, { ...prev, webTextPrefs: eff.webTextPrefs });
      return callLamrim(eff.deckKey, buildLamrimTextSizeCall(eff.webTextPrefs));
    }
    if (eff.type === 'AMRTF_INTERVAL_APPLY') {
      const prefs = deckMetaCache.get(eff.deckKey)?.amrtfPrefs || store.getState().studyPrefs?.amrtfDefaultStyle;
      if (!(await ensureAmrtfSingleton(eff.deckKey, prefs))) return null;
      return execOnDeck(eff.deckKey, buildAmrtfIntervalCall(eff));
    }
    if (eff.type === 'STUDY_PREFS_PERSIST') {
      libraryStore?.saveStudyPrefs?.(eff.studyPrefs);
      return null;
    }
    return undefined;
  }

  return {
    syncOnOpen,
    syncActiveAudioGuard,
    handleCutEffect,
    handleEffect,
    startTelemetry,
    stop
  };
}
