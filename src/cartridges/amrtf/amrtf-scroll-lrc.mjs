/**
 * OneStage (壹舞台) 卡匣 1A — 大慈恩「音訊 × 高亮字幕 × 自動捲動」不卡死引擎
 * 1:1 移植 amrtf-native-controller L868–L1100 / amrtf-runtime.js L13–L120；落實規格書第三節 6 大狀態轉移矩陣。
 * installScrollLrc 為無閉包純函式，僅於常駐單例初始化時呼叫一次。
 */
export function installScrollLrc(S) {
  const audioEl = () => document.querySelector('audio');
  const ytPlayer = () => (window.player && typeof window.player.getPlayerState === 'function' ? window.player : null);

  S.curTime = () => {
    const yt = ytPlayer();
    if (yt) return Number(yt.getCurrentTime()) || 0;
    const a = document.querySelector('audio, video');
    return a ? Number(a.currentTime) || 0 : 0;
  };
  S.isPlaying = () => {
    const yt = ytPlayer();
    if (yt) return yt.getPlayerState() === 1;
    const a = audioEl();
    return Boolean(a && !a.paused && !a.ended);
  };

  // 矩陣 2/3：播放中絕不清除 lrcTimer / lrcNextTimer / speechTimer，避免「暫停→續播」字幕卡死
  S.freezeScroll = () => {
    try { if (window.jQuery) window.jQuery('html, body').stop(true, false); } catch {}
    const playing = S.isPlaying() && !S.stoppedJustNow;
    const keys = playing
      ? ['stepScrollTimer', 'autoScrollTimer']
      : ['stepScrollTimer', 'lrcTimer', 'lrcNextTimer', 'autoScrollTimer', 'speechTimer'];
    for (const k of keys) {
      try {
        if (window[k]) { clearTimeout(window[k]); clearInterval(window[k]); window[k] = null; }
      } catch {}
    }
  };

  S.findElAtTime = (sec) => {
    let best = null;
    for (const el of document.querySelectorAll('span.lrc[data-s], span.seek-to[data-time], a.mvt[data-time], a.mvt[data-t]')) {
      if (el.offsetParent === null && el.getClientRects().length === 0) continue;
      const t = parseFloat(el.getAttribute('data-s') || el.getAttribute('data-time') || el.getAttribute('data-t'));
      if (Number.isNaN(t)) continue;
      if (t <= sec + 0.25) best = el;
      else break;
    }
    return best;
  };

  // 以當前 .lrc-highlight（無則 <= curTime+0.25s 最近句）為錨點：模式1 錨點42%/安全區28~58%，模式2 錨點20%/安全區12~82%
  S.alignScroll = (targetSec, opts = {}) => {
    if (S.prefs.showVideoFrame) return;
    const mode = Number(S.prefs.scrollMode);
    if (mode === 0 && !opts.force) return;
    const noTarget = targetSec === undefined || targetSec === null;
    let el = noTarget ? document.querySelector('.lrc-highlight, span.lrc.active, span.lrc.current') : null;
    if (!el) {
      const cur = Number.isFinite(Number(targetSec)) && !noTarget ? Number(targetSec) : S.curTime();
      if (cur > 0) el = S.findElAtTime(cur);
    }
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return;
    const vh = window.innerHeight || 720;
    if (!opts.instant && !opts.force) {
      if (mode === 1 && rect.top >= vh * 0.28 && rect.top <= vh * 0.58) return;
      if (mode === 2 && rect.top >= vh * 0.12 && rect.bottom <= vh * 0.82) return;
    }
    try { if (window.jQuery) window.jQuery('html, body').stop(true, false); } catch {}
    const top = Math.max(0, window.scrollY + rect.top - vh * (mode === 2 ? 0.20 : 0.42));
    window.scrollTo({ top, behavior: opts.instant ? 'auto' : 'smooth' });
  };

  // 矩陣 1/5：起播與區間循環回起點時，清殘留高亮 → 立即點亮 sec 句 → instant 對齊捲動
  S.resyncScrollAndLrc = (sec, opts = {}) => {
    if (S.prefs.showVideoFrame) return;
    if (opts.clearHighlight) {
      for (const el of document.querySelectorAll('.lrc-highlight')) el.classList.remove('lrc-highlight');
    }
    if (Number(S.prefs.scrollMode) !== 0) S.alignScroll(sec, { instant: true, force: true });
    const sp = document.getElementById('bottom_toolbar_speechmode');
    const speechOn = sp ? sp.checked : S.prefs.speechMode;
    if (speechOn && typeof window.startLrcHighlight === 'function') {
      try { window.startLrcHighlight(sec); } catch {}
    }
  };

  // 官網 startAutoScroll 劫持：暫停／區間急煞中不捲動；播放中改以高亮句錨點平滑跟隨（避免 3.0 字級線性內插偏移）
  let internalStart = window.startAutoScroll;
  try {
    Object.defineProperty(window, 'startAutoScroll', {
      configurable: true,
      enumerable: true,
      get() {
        return function (t, play) {
          const a = audioEl();
          const ic = S.intervalCfg;
          const stopped = ic && !ic.enabled && S.stoppedJustNow;
          if (S.prefs.showVideoFrame || (a && (a.paused || a.ended)) || stopped) {
            S.freezeScroll();
            return undefined;
          }
          if (play) { S.alignScroll(t, { instant: false }); return undefined; }
          if (typeof internalStart === 'function') return internalStart.call(this, t, play);
          return undefined;
        };
      },
      set(fn) { internalStart = fn; }
    });
  } catch {}

  // 單例 audio 綁定：以元素旗標 + stats.audioBinds 保證同一 <audio> 永不重複綁定（A 類驗收：調字級 10 次不重綁）
  S.bindAudio = () => {
    const audio = audioEl();
    if (!audio || audio.__osAmrtfBound) return;
    audio.__osAmrtfBound = true;
    S.stats.audioBinds += 1;
    audio.addEventListener('play', () => {
      try {
        const chk = document.querySelector('input[name="bottom_toolbar_autoscroll"]:checked');
        if (chk && (chk.value === '1' || chk.value === '2') && typeof window.startAutoScroll === 'function') {
          window.startAutoScroll(audio.currentTime, true);
        }
      } catch {}
    });
    // 嚴禁於 pause/seeked 無條件清除已恢復播放的字幕計時器：freezeScroll 內已判斷 playing（矩陣 3）
    audio.addEventListener('pause', () => {
      S.freezeScroll();
      setTimeout(S.freezeScroll, 60);
      setTimeout(S.freezeScroll, 180);
    });
    audio.addEventListener('seeked', () => {
      if (!audio.paused && !audio.ended) return;
      S.freezeScroll();
      setTimeout(S.freezeScroll, 50);
      setTimeout(S.freezeScroll, 160);
    });
  };

  // 250ms 巡檢哨兵：官網高亮接力鏈斷裂（無高亮 / 已過期 / 倒退）時自動 startLrcHighlight(cur) 續點亮並捲動
  S.startFollowSentinel = () => {
    if (S.timers.follow) return;
    S.timers.follow = setInterval(() => {
      S.bindAudio();
      if (S.prefs.showVideoFrame || S.stoppedJustNow || !S.isPlaying()) return;
      const cur = S.curTime();
      const sp = document.getElementById('bottom_toolbar_speechmode');
      const speechOn = sp ? sp.checked : S.prefs.speechMode;
      if (speechOn && typeof window.startLrcHighlight === 'function') {
        const hl = document.querySelector('.lrc-highlight, span.lrc.active');
        const he = hl ? parseFloat(hl.getAttribute('data-e') || '0') : 0;
        const hs = hl ? parseFloat(hl.getAttribute('data-s') || '0') : 0;
        if (!hl || (he > 0 && cur > he + 0.15) || (hs > 0 && cur < hs - 0.35)) {
          try { window.startLrcHighlight(cur); } catch {}
        }
      }
      if (Number(S.prefs.scrollMode) !== 0) S.alignScroll(undefined, { instant: false });
    }, 250);
  };

  // A-05 黃金段落：僅 span.seek-to / a.mvt / a.mvt-seekto / a.mvt[data-t]（排除逐句 span.lrc），整數秒去重
  S.getMarkers = (durationSec = 0) => {
    const fmt = (sec) => {
      const n = Math.max(0, Math.floor(Number(sec) || 0));
      return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
    };
    const markers = [{ time: 0, label: '00:00 (起點)' }];
    const seen = new Set([0]);
    for (const el of document.querySelectorAll('a.mvt[data-time], a.mvt-seekto[data-time], span.seek-to[data-time], a.mvt[data-t]')) {
      const raw = el.getAttribute('data-time') || el.getAttribute('data-t') || '';
      let sec = parseFloat(raw);
      if (!Number.isFinite(sec) && raw.includes(':')) {
        const parts = raw.split(':').map(Number);
        sec = parts.length === 2 ? parts[0] * 60 + parts[1] : parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : NaN;
      }
      const k = Math.round(sec);
      const txt = (el.textContent || '').trim();
      if (k > 0 && txt && !seen.has(k) && !seen.has(k - 1)) {
        seen.add(k);
        markers.push({ time: k, label: fmt(k) + ' (段落)' });
      }
    }
    markers.sort((a, b) => a.time - b.time);
    const dur = Math.floor(Number(durationSec) || 0);
    const last = markers[markers.length - 1].time;
    if (dur > 0 && dur - last >= 3 && !seen.has(dur)) markers.push({ time: dur, label: fmt(dur) + ' (終點)' });
    return markers;
  };
}
