/**
 * OneStage (壹舞台) 卡匣 1A — A-B 區間精準急煞與無縫循環（A-07）
 * 1:1 移植 amrtf-native-controller L1018–L1056 / L2270–L2318：20ms 輪詢、門檻 max(start+0.5, end-0.25)、
 * loop 650ms 防抖鎖、單次抵達門檻 800ms 防回彈鎖；audio 暫態 pause 事件絕不清除輪詢計時器。
 */
export function installInterval(S) {
  S.intervalCfg = { enabled: false, start: 0, end: 0, loop: false };
  S.interval = { active: false, startSec: 0, endSec: 0, loop: false };

  const syncView = () => {
    const c = S.intervalCfg;
    S.interval = { active: c.enabled, startSec: c.start, endSec: c.end, loop: c.loop };
  };

  const mediaEls = () => Array.from(document.querySelectorAll('audio, video'));
  const ytPlayer = () => (window.player && typeof window.player.seekTo === 'function' ? window.player : null);

  const pauseAll = (snapEnd) => {
    S.stoppedJustNow = true;
    const yt = ytPlayer();
    if (yt && typeof yt.pauseVideo === 'function') { try { yt.pauseVideo(); } catch {} }
    for (const m of mediaEls()) {
      try { m.pause(); } catch {}
      if (snapEnd !== undefined) { try { m.currentTime = snapEnd; } catch {} }
    }
    if (window.mejs && window.mejs.players) {
      for (const k of Object.keys(window.mejs.players)) { try { window.mejs.players[k].pause(); } catch {} }
    }
    S.freezeScroll();
    for (const ms of [50, 150, 300]) setTimeout(S.freezeScroll, ms);
    setTimeout(() => { S.stoppedJustNow = false; }, 800);
  };

  const clickParagraphAt = (sec) => {
    for (const el of document.querySelectorAll('span.seek-to[data-time], a.mvt[data-time], a.mvt-seekto[data-time], span.lrc[data-s]')) {
      const t = parseFloat(el.getAttribute('data-time') || el.getAttribute('data-s'));
      if (!Number.isNaN(t) && Math.abs(t - sec) < 0.5) {
        try { el.click(); } catch {}
        return;
      }
    }
  };

  const seekAndPlay = (sec) => {
    const yt = ytPlayer();
    if (yt) { try { yt.seekTo(sec, true); yt.playVideo(); } catch {} return; }
    const a = document.querySelector('audio, video');
    if (a) {
      try { a.currentTime = sec; } catch {}
      a.play().catch(() => {});
    }
  };

  const clearTimer = () => {
    if (S.timers.interval) { clearInterval(S.timers.interval); S.timers.interval = null; }
  };

  const tick = () => {
    const c = S.intervalCfg;
    if (!c.enabled) { clearTimer(); return; }
    const threshold = Math.max(c.start + 0.5, c.end - 0.25);
    if (S.curTime() < threshold) return;
    if (c.loop) {
      const now = Date.now();
      if (now - S.lastLoopAt < 650) return;
      S.lastLoopAt = now;
      seekAndPlay(c.start);
      S.resyncScrollAndLrc(c.start, { clearHighlight: true });
      return;
    }
    S.intervalCfg = { enabled: false, start: c.start, end: c.end, loop: false };
    syncView();
    clearTimer();
    pauseAll(c.end);
  };

  S.lastLoopAt = 0;

  S.intervalControl = ({ action = 'stop', startSec = 0, endSec = 0, loop = false } = {}) => {
    const s = Math.max(0, Number(startSec) || 0);
    const e = Math.max(0, Number(endSec) || 0);
    if (action === 'set_loop') {
      S.intervalCfg.loop = Boolean(loop);
      syncView();
      return { ok: true, interval: S.interval };
    }
    clearTimer();
    if (action !== 'start' || e <= s) {
      S.intervalCfg = { enabled: false, start: 0, end: 0, loop: false };
      syncView();
      pauseAll();
      return { ok: true, interval: S.interval };
    }
    S.stoppedJustNow = false;
    S.intervalCfg = { enabled: true, start: s, end: e, loop: Boolean(loop) };
    syncView();
    clickParagraphAt(s);
    const yt = ytPlayer();
    if (yt) {
      yt.seekTo(s, true);
      yt.playVideo();
    } else {
      const a = document.querySelector('audio, video');
      if (a) { try { a.currentTime = s; } catch {} }
      const playBtn = document.querySelector('button[aria-label="播放"], .mejs-play button');
      if (playBtn) { try { playBtn.click(); } catch {} }
      if (window.mejs && window.mejs.players) {
        for (const k of Object.keys(window.mejs.players)) { try { window.mejs.players[k].play(); } catch {} }
      }
      if (a) a.play().catch(() => {});
    }
    S.resyncScrollAndLrc(s, { clearHighlight: true });
    S.lastLoopAt = 0;
    S.timers.interval = setInterval(tick, 20);
    return { ok: true, interval: S.interval };
  };
}
