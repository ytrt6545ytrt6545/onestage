/**
 * OneStage (壹舞台) 卡匣 1A — 大慈恩常駐單例入口 window.__OS_AMRTF__
 * dom-ready 僅注入一次 bootstrap；其後調字級／主題／區間／循環皆只呼叫單例方法（呼叫腳本僅一行 JSON），
 * 不重綁事件、不重建計時器。取代舊 amrtf-scripts-builder.mjs 的整包字串重複注入模式。
 */
import { normalizeAmrtfPrefs } from '../../core/study-prefs-logic.mjs';
import { THEME_PALETTES, buildCss, installCleanStyle } from './amrtf-clean-style.mjs';
import { installScrollLrc } from './amrtf-scroll-lrc.mjs';
import { installInterval } from './amrtf-interval.mjs';

export { THEME_PALETTES, buildCss };

/** 單例原生控制同步：對接官網 #bottom_toolbar_speechmode 與 #bottom_toolbar_autoscroll-* */
export function installRuntime(S) {
  const nativeSync = () => {
    const p = S.prefs;
    S.bindAudio();
    const audio = document.querySelector('audio');
    const desiredScroll = String(p.scrollMode);
    const spChk = document.getElementById('bottom_toolbar_speechmode');
    let spOk = true;
    if (spChk) {
      if (Boolean(spChk.checked) !== p.speechMode) {
        try { spChk.click(); spChk.dispatchEvent(new Event('change', { bubbles: true })); } catch {}
      }
      spOk = Boolean(spChk.checked) === p.speechMode;
    }
    const isReady = window.playerReady === true || !audio || audio.readyState >= 1 || (Number.isFinite(audio.duration) && audio.duration > 0);
    const tRadio = document.getElementById('bottom_toolbar_autoscroll-' + desiredScroll);
    const tLabel = document.querySelector('label[for="bottom_toolbar_autoscroll-' + desiredScroll + '"]');
    const checked = document.querySelector('input[name="bottom_toolbar_autoscroll"]:checked');
    let scOk = Boolean(checked && String(checked.value) === desiredScroll);
    if (!scOk && (tLabel || tRadio) && (desiredScroll === '0' || isReady)) {
      try {
        if (tLabel) tLabel.click();
        else { tRadio.click(); tRadio.dispatchEvent(new Event('change', { bubbles: true })); }
      } catch {}
      const now = document.querySelector('input[name="bottom_toolbar_autoscroll"]:checked');
      scOk = Boolean(now && String(now.value) === desiredScroll);
    }
    S.freezeScroll();
    const cur = S.curTime();
    const playing = S.isPlaying();
    if (!p.showVideoFrame && playing) {
      // 矩陣 4：字級／主題變更當幀以 instant 將當前句置中；播放中同步補點亮
      if (desiredScroll !== '0') S.alignScroll(cur > 0 ? cur : undefined, { instant: true });
      if (p.speechMode && typeof window.startLrcHighlight === 'function') {
        try { window.startLrcHighlight(cur); } catch {}
      }
    } else {
      if (desiredScroll !== '0' && cur > 0) S.alignScroll(cur, { instant: true });
      if (!p.speechMode && typeof window.stopLrcHighlight === 'function') {
        try { window.stopLrcHighlight(true); } catch {}
      }
    }
    return spOk && scOk;
  };

  S.apply = (prefs) => {
    S.prefs = prefs;
    S.stats.applies += 1;
    S.applyStyle(prefs);
    try { localStorage.setItem('amrtf_autoscroll', JSON.stringify(String(prefs.scrollMode))); } catch {}
    if (prefs.showVideoFrame) S.freezeScroll();
    if (S.timers.syncRetry) { clearInterval(S.timers.syncRetry); S.timers.syncRetry = null; }
    if (!nativeSync()) {
      let tries = 0;
      S.timers.syncRetry = setInterval(() => {
        tries += 1;
        if (nativeSync() || tries >= 40) { clearInterval(S.timers.syncRetry); S.timers.syncRetry = null; }
      }, 150);
    }
    const yt = window.player && typeof window.player.setPlaybackRate === 'function' ? window.player : null;
    const a = document.querySelector('audio');
    try {
      if (yt) yt.setPlaybackRate(prefs.playbackRate);
      else if (a) a.playbackRate = prefs.playbackRate;
    } catch {}
    return { ok: true, stats: { ...S.stats } };
  };
}

/** 單例組裝：把各卡匣模組以 toString 序列化進同一個閉包，僅初始化一次 */
export function buildAmrtfBootstrapScript(rawPrefs) {
  const prefs = normalizeAmrtfPrefs(rawPrefs);
  return `(() => {
    if (window.__OS_AMRTF__) return { ok: true, reused: true };
    try {
      // A-03：暫態 alert 靜默吸收、鎖死 refresh_main_player_resizer 防縮放抖動
      const origAlert = window.alert;
      window.alert = (m) => {
        if (/準備中|首播期間|無播稿/.test(String(m || ''))) return;
        if (origAlert) origAlert.call(window, m);
      };
      try {
        Object.defineProperty(window, 'refresh_main_player_resizer', {
          configurable: true, enumerable: true, get() { return () => {}; }, set() {}
        });
      } catch {}
      const S = {
        palettes: ${JSON.stringify(THEME_PALETTES)},
        prefs: ${JSON.stringify(prefs)},
        stoppedJustNow: false,
        timers: {},
        stats: { inits: 1, applies: 0, audioBinds: 0, styleWrites: 0 }
      };
      const buildCss = ${buildCss.toString()};
      (${installCleanStyle.toString()})(S);
      (${installInterval.toString()})(S);
      (${installScrollLrc.toString()})(S);
      (${installRuntime.toString()})(S);
      S.startFollowSentinel();
      window.__OS_AMRTF__ = {
        version: 1,
        apply: (p) => S.apply(p),
        interval: (o) => S.intervalControl(o),
        getInterval: () => S.interval,
        getMarkers: (d) => S.getMarkers(d),
        freezeScroll: () => S.freezeScroll(),
        dispose: () => { for (const k of Object.keys(S.timers)) clearInterval(S.timers[k]); S.timers = {}; },
        alignScroll: (t, o) => S.alignScroll(t, o),
        showVideoFrame: () => Boolean(S.prefs.showVideoFrame),
        state: () => ({ prefs: S.prefs, interval: S.interval, stats: { ...S.stats }, stoppedJustNow: S.stoppedJustNow })
      };
      return { ok: true, reused: false };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  })();`;
}

export const AMRTF_SINGLETON_CHECK_SCRIPT = '(() => Boolean(window.__OS_AMRTF__))();';

/** 常駐單例方法呼叫（payload 僅為小型 JSON，不含任何邏輯腳本） */
export function buildAmrtfCallScript(method, payload) {
  const arg = payload === undefined ? '' : JSON.stringify(payload);
  return `(() => {
    try {
      const o = window.__OS_AMRTF__;
      if (!o) return { ok: false, error: 'not-initialized' };
      return o[${JSON.stringify(String(method))}](${arg});
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  })();`;
}

export function buildAmrtfApplyCall(rawPrefs) {
  return buildAmrtfCallScript('apply', normalizeAmrtfPrefs(rawPrefs));
}

export function buildAmrtfIntervalCall(eff = {}) {
  const { action = 'stop', startSec = 0, endSec = 0, loop = false } = eff;
  return buildAmrtfCallScript('interval', { action, startSec, endSec, loop });
}
