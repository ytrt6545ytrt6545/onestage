/**
 * OneStage (壹舞台) 卡匣 1B — 通用網頁／廣論／YouTube 播控、PVW 預熱防偷播護欄（L-04）、遙測、固定定位播放鈕點火（L-05）
 * 皆為常駐單例方法：事件監聽只綁一次，其後僅以小型 JSON 呼叫驅動。
 */

/** 於頁面內序列化執行（須自包含，不得引用模組變數） */
export function installMedia(S) {
  const allMedias = () => Array.from(document.querySelectorAll('audio, video'));
  // 大慈恩頁面為 window.player（IFrame API）；獨立 YouTube 嵌入頁（純淨去控制列後按鈕不可見）改用 #movie_player 原生 API
  const ytPlayer = (fn) => {
    if (window.player && typeof window.player[fn] === 'function') return window.player;
    const mp = typeof document.getElementById === 'function' ? document.getElementById('movie_player') : null;
    return mp && typeof mp[fn] === 'function' ? mp : null;
  };
  const amrtf = () => window.__OS_AMRTF__ || null;
  // L-05：.mejs-container 為 position:fixed 時 offsetParent 為 null，改以 getClientRects 判斷可見，避免誤判隱藏而跳過點火
  const isVisibleBtn = (b) => b.offsetParent !== null || b.getClientRects().length > 0;
  const labelOf = (b) => (b.getAttribute('aria-label') || b.title || b.textContent || '').trim();

  S.warmGuard = (enable) => {
    S.guarded = Boolean(enable);
    window.__osPvwWarmGuarded = S.guarded;
    if (!S.warmBound) {
      S.warmBound = true;
      S.stats.warmBinds += 1;
      document.addEventListener('play', (ev) => {
        if (S.guarded && ev.target && typeof ev.target.pause === 'function') {
          try { ev.target.pause(); } catch {}
        }
      }, true);
    }
    if (S.guarded) for (const m of allMedias()) { if (!m.paused) { try { m.pause(); } catch {} } }
    return { ok: true, guarded: S.guarded };
  };

  const clickAmrtfPlay = () => {
    for (const b of document.querySelectorAll('button[aria-label="播放"], .mejs-play button, .mejs-playpause-button button')) {
      if (/暫停|pause/i.test(labelOf(b))) continue;
      try { b.click(); return true; } catch {}
    }
    return false;
  };

  const clickLamrimBtn = (wantPlay, wantPause) => {
    for (const s of ['.reader-primary-play', 'button[aria-label*="播放"]', 'button[aria-label*="暫停"]', '.ytp-play-button']) {
      const b = document.querySelector(s);
      if (!b || !isVisibleBtn(b)) continue;
      const lbl = labelOf(b);
      if (wantPause && /播放|play/i.test(lbl) && !/暫停|pause/i.test(lbl)) continue;
      if (wantPlay && /暫停|pause/i.test(lbl)) continue;
      b.click();
      return true;
    }
    return false;
  };

  const mejsEach = (fn) => {
    if (window.mejs && window.mejs.players) for (const k of Object.keys(window.mejs.players)) { try { fn(window.mejs.players[k]); } catch {} }
  };

  const controlYoutube = (yt, action, val, rate, isAmrtf) => {
    const playing = (typeof yt.getPlayerState === 'function' ? yt.getPlayerState() : -1) === 1;
    const cur = typeof yt.getCurrentTime === 'function' ? (Number(yt.getCurrentTime()) || 0) : 0;
    const dur = typeof yt.getDuration === 'function' ? (Number(yt.getDuration()) || 0) : 0;
    if (action === 'play') yt.playVideo();
    else if (action === 'pause') yt.pauseVideo();
    else if (action === 'toggle') (playing ? yt.pauseVideo() : yt.playVideo());
    else if (action === 'seek' || action === 'seekRelative') {
      const raw = action === 'seek' ? val : cur + val;
      const target = Math.max(0, dur > 0 ? Math.min(dur, raw) : raw);
      yt.seekTo(target, true);
      if (!playing) {
        yt.pauseVideo();
        if (amrtf()) amrtf().freezeScroll();
        setTimeout(() => { try { yt.pauseVideo(); } catch {} }, 220);
      } else if (isAmrtf && !(amrtf() && amrtf().showVideoFrame()) && typeof window.startAutoScroll === 'function') {
        try { window.startAutoScroll(target, true); } catch {}
      }
    } else if (action === 'setRate' && typeof yt.setPlaybackRate === 'function') {
      yt.setPlaybackRate(rate);
    }
    return { ok: true, engineType: 'youtube' };
  };

  S.control = ({ action = 'toggle', time = 0, rate = 1, isAmrtf = false } = {}) => {
    try {
      S.stats.controls += 1;
      if (action === 'play' || action === 'toggle') { S.guarded = false; window.__osPvwWarmGuarded = false; }
      const yt = ytPlayer('playVideo');
      if (yt) return controlYoutube(yt, action, time, rate, isAmrtf);
      const medias = allMedias();
      const primary = medias.find((m) => m.currentSrc || m.src) || medias[0] || null;
      const isPlaying = Boolean(primary && !primary.paused && !primary.ended);
      const wantPlay = action === 'play' || (action === 'toggle' && !isPlaying);
      const wantPause = action === 'pause' || (action === 'toggle' && isPlaying);
      if (wantPlay) {
        if (isAmrtf) {
          const clicked = clickAmrtfPlay();
          mejsEach((p) => p.play());
          if (!clicked && primary) primary.play().catch(() => {});
        } else if (!clickLamrimBtn(true, false) && primary) primary.play().catch(() => {});
      } else if (wantPause) {
        if (!isAmrtf) clickLamrimBtn(false, true);
        for (const m of medias) { try { m.pause(); } catch {} }
        mejsEach((p) => p.pause());
        if (amrtf()) amrtf().freezeScroll();
      } else if ((action === 'seek' || action === 'seekRelative') && primary) {
        const dur = Number.isFinite(primary.duration) ? primary.duration : 0;
        const cur = Number.isFinite(primary.currentTime) ? primary.currentTime : 0;
        const target = Math.max(0, dur > 0 ? Math.min(dur, action === 'seek' ? time : cur + time) : (action === 'seek' ? time : cur + time));
        primary.currentTime = target;
        if (isAmrtf) {
          if (isPlaying && !(amrtf() && amrtf().showVideoFrame()) && typeof window.startAutoScroll === 'function') {
            try { window.startAutoScroll(target, true); } catch {}
          } else if (amrtf()) amrtf().freezeScroll();
        }
      } else if (action === 'setRate' && primary) {
        primary.playbackRate = rate;
      }
      return { ok: true, engineType: primary ? primary.tagName.toLowerCase() : 'web' };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  };

  const fmt = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  const genericMarkers = (dur) => {
    const out = [{ time: 0, label: '00:00 (起點)' }];
    const seen = new Set([0]);
    for (const el of document.querySelectorAll('a.mvt[data-time], a.mvt-seekto[data-time], span.seek-to[data-time], a.mvt[data-t]')) {
      const k = Math.round(parseFloat(el.getAttribute('data-time') || el.getAttribute('data-t') || ''));
      if (Number.isFinite(k) && k > 0 && (el.textContent || '').trim() && !seen.has(k) && !seen.has(k - 1)) {
        seen.add(k);
        out.push({ time: k, label: fmt(k) + ' (段落)' });
      }
    }
    out.sort((a, b) => a.time - b.time);
    const d = Math.floor(Number(dur) || 0);
    if (d > 0 && d - (out[out.length - 1].time || 0) >= 3 && !seen.has(d)) out.push({ time: d, label: fmt(d) + ' (終點)' });
    return out.length > 1 ? out : [];
  };

  S.telemetry = () => {
    try {
      const markers = (dur) => (amrtf() ? amrtf().getMarkers(dur) : genericMarkers(dur));
      const interval = (amrtf() ? amrtf().getInterval() : null) || { active: false, startSec: 0, endSec: 0 };
      const yt = ytPlayer('getCurrentTime');
      if (yt) {
        const dur = Math.max(0, Number(yt.getDuration && yt.getDuration()) || 0);
        return {
          engineType: 'youtube',
          isPlaying: (typeof yt.getPlayerState === 'function' ? yt.getPlayerState() : -1) === 1,
          currentTime: Math.max(0, Number(yt.getCurrentTime()) || 0),
          duration: dur,
          playbackRate: Number(yt.getPlaybackRate && yt.getPlaybackRate()) || 1,
          markers: markers(dur),
          interval
        };
      }
      const medias = allMedias();
      const m = medias.find((x) => !x.paused && x.currentTime > 0) || medias.find((x) => x.currentSrc || x.src) || medias[0];
      if (m) {
        const dur = Number.isFinite(m.duration) ? Math.max(0, m.duration) : 0;
        return {
          engineType: m.tagName.toLowerCase(),
          isPlaying: Boolean(!m.paused && !m.ended),
          currentTime: Number.isFinite(m.currentTime) ? Math.max(0, m.currentTime) : 0,
          duration: dur,
          playbackRate: Number(m.playbackRate) || 1,
          markers: markers(dur),
          interval
        };
      }
      return { engineType: 'web', isPlaying: false, currentTime: 0, duration: 0, playbackRate: 1, markers: markers(0), interval };
    } catch {
      return null;
    }
  };
}
