/**
 * OneStage (壹舞台) — 大慈恩手抄稿 1:1 舊版調校淨化、字級、捲動高亮與區間引擎腳本產生器
 * 忠實移植自 ppt-stage-deck/src/core/amrtf-native-controller.mjs 實戰調校成果。
 */

import { normalizeAmrtfPrefs } from '../core/study-prefs-logic.mjs';

const THEME_PALETTES = Object.freeze({
  dark: { bg: '#2d2a25', fg: '#dddddd', quoteBg: '#38342e', accent: '#60a5fa' },
  warm: { bg: '#f4efe5', fg: '#0f0f0f', quoteBg: '#eae2d3', accent: '#8c3d1f' },
  light: { bg: '#ffffff', fg: '#0f0f0f', quoteBg: '#f4f4f5', accent: '#0284c7' }
});

function buildAmrtfCss(p, t) {
  const fontVw = ((Math.round(28 * p.fontScale) / 1920) * 100).toFixed(4);
  const videoCss = p.showVideoFrame
    ? `html,body{overflow:hidden!important;background:#000!important;cursor:none!important}
      #main_player,#main-course-video-container,#main-course-video-wrapper{position:fixed!important;inset:0!important;top:0!important;left:0!important;width:100vw!important;height:100vh!important;max-width:100vw!important;max-height:100vh!important;margin:0!important;padding:0!important;background:#000!important;z-index:2147483640!important;display:block!important;opacity:1!important;pointer-events:none!important;cursor:none!important}
      #main-course-video,#main-course-video iframe,#main_player iframe{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:100vw!important;max-height:100vh!important;border:0!important;margin:0!important;padding:0!important;background:#000!important;z-index:2147483645!important;display:block!important;pointer-events:none!important;cursor:none!important}
      #main-course-video-navigation,#main-course-video-bottom,#main_player_resizer,[id*="player_resizer"],.gutter,.gutter-horizontal,.split-resizer,[class*="resizer"]{display:none!important}`
    : `html,body,#outer-wrap,#wrap,#main,#content-wrap{margin-left:0!important;margin-right:0!important;padding-left:0!important;padding-right:0!important;left:0!important;right:auto!important;width:100%!important;max-width:100%!important;transform:none!important}
      #main_player,#main-course-video-container,#main-course-video-wrapper,#main-course-video{position:fixed!important;left:-200vw!important;top:0!important;width:100vw!important;height:100vh!important;min-width:100vw!important;max-width:100vw!important;min-height:100vh!important;max-height:100vh!important;opacity:0.01!important;pointer-events:none!important;overflow:hidden!important;z-index:-1!important;margin:0!important;padding:0!important;transform:none!important}
      #main-course-video-navigation,#main-course-video-bottom,#main_player_resizer,[id*="player_resizer"],#course-feedback-qa-section,.no-print.elementor-row,.gutter,.gutter-horizontal,.split-resizer,[class*="resizer"]{display:none!important;width:0!important;height:0!important}
      body .elementor-widget-wrap{display:block!important}
      body .elementor-widget-oew-tabs,body .oew-tabs,body .elementor-widget-wrap>.elementor-element:not(#main_player){width:100%!important;max-width:100%!important;flex:0 0 100%!important;margin-left:0!important;margin-right:0!important;left:0!important;float:none!important}`;

  const hlCss = p.speechMode
    ? ''
    : `html body .lrc.active,html body .lrc.highlight,html body .lrc.current,html body .lrc.playing,html body .lrc-highlight,html body span.lrc-highlight,html body .entry-content .lrc-highlight,html body .entry-content span.lrc-highlight,html body .note-highlight,html body span.lrc[style*="background"]{background:transparent!important}`;

  return `
    html,body{background:${t.bg}!important;color:${t.fg}!important;overflow-x:hidden!important;display:block!important;width:100%!important;max-width:100%!important;margin:0!important;padding:0!important;scrollbar-width:none!important;-ms-overflow-style:none!important}
    html::-webkit-scrollbar,body::-webkit-scrollbar{display:none!important;width:0!important}
    header,footer,nav,aside,#secondary,.sidebar,.widget-area,.site-header,.site-footer,.breadcrumb,.breadcrumbs,.elementor-location-header,.elementor-location-footer,.post-navigation,#comments,.sharedaddy,.wp-block-navigation,#cookie-notice,.cookie-notice-container,#cookie-law-info-bar,.cky-consent-container,.cli-bar-container,.cmplz-cookiebanner,#moove_gdpr_cookie_info_bar,.ctcc-inner,#omw-announcement,.omw-announcement-btn,.fixed-notice,.announcement-badge,.site-notice,#bottom_toolbar_wrapper,#popmake-general,.popmake-general,.elementor-popup-modal,.dialog-widget,.scroll-to-top,#back-to-top,.ast-scroll-top-icon,.floating-buttons,#scroll-top,#scroll-top-link,.scroll-top,.go-top,#go-top,a[href="#top"],#btn_switch_to_video,.btn_switch_to_video,.switch-to-video-btn,.video-float-btn,[id*="play-this-video"],[class*="play-this-video"],[class*="floating-video"],a[href*="#main_player"],button[onclick*="show_video"],.entry-content a[style*="fixed"],body>div:not(#outer-wrap):not(#wrap):not(#main_player)[style*="position: fixed"][style*="right"],body>div:not(#outer-wrap):not(#wrap):not(#main_player)[style*="position:fixed"][style*="right"],body>a[style*="position: fixed"],body>a[style*="position:fixed"]{display:none!important;opacity:0!important;pointer-events:none!important}
    #audio-player-container,.mejs-container{position:fixed!important;top:-9999px!important;left:-9999px!important;opacity:0!important;pointer-events:none!important;height:0!important;overflow:hidden!important}
    body #page,body #content,body .site-content,body .ast-container,body .container,body .container-fluid,body .content-area,body #primary,body .row,body [class*="col-"],body .tab-content,body .tab-pane,body .elementor-section,body .elementor-section.elementor-section-boxed>.elementor-container,body .elementor-container,body .elementor-row,body .elementor-column,body .elementor-column-wrap,body .elementor-widget-wrap,body .elementor-widget-container,body .e-con,body .e-con-inner,body .oew-tabs,body .oew-tabs-content-wrap,body .oew-tab-content,body .amrtf-amec,body .wp-block-group,body .reading-content{max-width:100%!important;width:100%!important;flex:0 0 100%!important;margin-left:0!important;margin-right:0!important;padding-left:0!important;padding-right:0!important;box-sizing:border-box!important}
    body main,body article,body .entry-content,body .elementor-widget-theme-post-content{max-width:100%!important;width:100%!important;margin:0 auto!important;background:transparent!important;color:${t.fg}!important;font-size:${fontVw}vw!important;line-height:1.75!important;box-sizing:border-box!important}
    body .entry-content,body .elementor-widget-theme-post-content{padding:18px 3.5vw 120px 3.5vw!important}
    html body.single-post.content-max-width .entry-content p,html body.single-post.content-max-width .entry-content div,html body.single-post.content-max-width .entry-content blockquote,html body.single-post.content-max-width .entry-content h1,html body.single-post.content-max-width .entry-content h2,html body.single-post.content-max-width .entry-content h3,html body.single-post.content-max-width .entry-content ul,html body.single-post.content-max-width .entry-content ol,body .entry-content p,body .entry-content p.no-indent,body .entry-content li,body .entry-content div,body .amrtf-amec p{font-size:inherit!important;max-width:100%!important;width:100%!important;margin-left:0!important;margin-right:0!important}
    body .entry-content span{font-size:inherit!important}
    blockquote,.wp-block-quote{max-width:100%!important;width:100%!important;box-sizing:border-box!important;background:${t.quoteBg}!important;border-left:5px solid ${t.accent}!important;padding:14px 22px!important;border-radius:8px!important;margin:14px 0!important}
    body .entry-content [style*="background-color:#f"],body .entry-content [style*="background-color: #f"],body .entry-content [style*="background:#f"],body .entry-content [style*="background: #f"],body .entry-content [style*="background-color: rgb(2"]{background:${t.quoteBg}!important}
    ${hlCss}
    ${videoCss}
  `.trim();
}

export function buildAmrtfApplyScript(rawPrefs) {
  const p = normalizeAmrtfPrefs(rawPrefs);
  const t = THEME_PALETTES[p.theme] || THEME_PALETTES.warm;
  const css = buildAmrtfCss(p, t);

  return `(() => {
    try {
      if (!window.__osAlertPatched) { window.__osAlertPatched = true; window.alert = () => {}; }
      try {
        if (!window.__amrtfResizerLocked) {
          window.__amrtfResizerLocked = true;
          Object.defineProperty(window, 'refresh_main_player_resizer', {
            configurable: true, enumerable: true, get() { return () => {}; }, set() {}
          });
        }
      } catch {}

      window.__amrtfFreezeScroll = () => {
        try { if (window.jQuery) window.jQuery('html, body').stop(true, false); } catch {}
        const a = document.querySelector('audio');
        const playing = Boolean(a && !a.paused && !a.ended && !window.__amrtfIsIntervalStoppedJustNow);
        const keys = playing ? ['stepScrollTimer', 'autoScrollTimer'] : ['stepScrollTimer', 'lrcTimer', 'lrcNextTimer', 'autoScrollTimer', 'speechTimer'];
        for (const k of keys) { try { if (window[k]) { clearTimeout(window[k]); clearInterval(window[k]); window[k] = null; } } catch {} }
      };

      if (!window.__amrtfIntervalConfig) window.__amrtfIntervalConfig = { enabled: false, start: 0, end: 0 };
      if (window.__amrtfIsIntervalStoppedJustNow === undefined) window.__amrtfIsIntervalStoppedJustNow = false;
      window.__amrtfShowVideoFrame = ${JSON.stringify(Boolean(p.showVideoFrame))};

      window.__amrtfScrollMode = ${Number(p.scrollMode) || 0};
      window.__amrtfFindElAtTime = (sec) => {
        let best = null;
        for (const el of document.querySelectorAll('span.lrc[data-s], span.seek-to[data-time], a.mvt[data-time], a.mvt[data-t]')) {
          if (el.offsetParent === null && el.getClientRects().length === 0) continue;
          const t = parseFloat(el.getAttribute('data-s') || el.getAttribute('data-time') || el.getAttribute('data-t'));
          if (!Number.isNaN(t) && t <= sec + 0.25) best = el;
          else if (!Number.isNaN(t) && t > sec + 0.25) break;
        }
        return best;
      };
      window.__amrtfAlignScroll = (targetSec, opts = {}) => {
        if (window.__amrtfShowVideoFrame) return;
        const mode = Number(window.__amrtfScrollMode ?? 1);
        if (mode === 0 && !opts.force) return;
        let el = (targetSec === undefined || targetSec === null) ? document.querySelector('.lrc-highlight, span.lrc.active, span.lrc.current') : null;
        if (!el) {
          let cur = Number(targetSec);
          if (!Number.isFinite(cur)) { const a = document.querySelector('audio'); cur = a ? (Number(a.currentTime) || 0) : 0; }
          if (cur > 0) el = window.__amrtfFindElAtTime(cur);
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
      if (window.__osLrcFollowTimer) clearInterval(window.__osLrcFollowTimer);
      window.__osLrcFollowTimer = setInterval(() => {
        if (window.__amrtfShowVideoFrame || window.__amrtfIsIntervalStoppedJustNow) return;
        const a = document.querySelector('audio');
        const yt = window.player && typeof window.player.getPlayerState === 'function' ? window.player : null;
        if (!((yt && yt.getPlayerState() === 1) || (a && !a.paused && !a.ended))) return;
        const cur = yt ? (Number(yt.getCurrentTime()) || 0) : (Number(a.currentTime) || 0);
        const sp = document.getElementById('bottom_toolbar_speechmode');
        if ((!sp || sp.checked) && typeof window.startLrcHighlight === 'function') {
          const hl = document.querySelector('.lrc-highlight, span.lrc.active');
          const he = hl ? parseFloat(hl.getAttribute('data-e') || '0') : 0;
          const hs = hl ? parseFloat(hl.getAttribute('data-s') || '0') : 0;
          if (!hl || (he > 0 && cur > he + 0.15) || (hs > 0 && cur < hs - 0.35)) { try { window.startLrcHighlight(cur); } catch {} }
        }
        if (Number(window.__amrtfScrollMode ?? 1) !== 0) window.__amrtfAlignScroll(undefined, { instant: false });
      }, 250);
      if (!window.__amrtfAutoScrollGuarded) {
        window.__amrtfAutoScrollGuarded = true;
        let internalStart = window.startAutoScroll;
        try {
          Object.defineProperty(window, 'startAutoScroll', {
            configurable: true, enumerable: true,
            get() {
              return function(t, play) {
                const a = document.querySelector('audio'); const ic = window.__amrtfIntervalConfig;
                if (window.__amrtfShowVideoFrame || (a && (a.paused || a.ended)) || (ic && !ic.enabled && window.__amrtfIsIntervalStoppedJustNow)) {
                  window.__amrtfFreezeScroll(); return;
                }
                if (play && typeof window.__amrtfAlignScroll === 'function') { window.__amrtfAlignScroll(t, { instant: false }); return; }
                if (typeof internalStart === 'function') return internalStart.call(this, t, play);
              };
            },
            set(fn) { internalStart = fn; }
          });
        } catch {}
      }

      const fmtClock = (sec) => {
        const n = Math.max(0, Math.floor(Number(sec) || 0));
        return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
      };
      window.__amrtfGetParagraphMarkers = (durationSec = 0) => {
        const markers = [{ time: 0, label: '00:00 (起點)' }];
        const seen = new Set([0]);
        const els = document.querySelectorAll('a.mvt[data-time], a.mvt-seekto[data-time], span.seek-to[data-time], a.mvt[data-t]');
        for (const el of els) {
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
            markers.push({ time: k, label: fmtClock(k) + ' (段落)' });
          }
        }
        markers.sort((a, b) => a.time - b.time);
        const dur = Math.floor(Number(durationSec) || 0);
        if (dur > 0) {
          const last = markers[markers.length - 1]?.time || 0;
          if (dur - last >= 3 && !seen.has(dur)) markers.push({ time: dur, label: fmtClock(dur) + ' (終點)' });
        }
        return markers;
      };

      const bindAudio = () => {
        const audio = document.querySelector('audio');
        if (!audio || audio.__amrtfBridgeBound) return;
        audio.__amrtfBridgeBound = true;
        audio.addEventListener('play', () => {
          try {
            const chk = document.querySelector('input[name="bottom_toolbar_autoscroll"]:checked');
            if (chk && (chk.value === '1' || chk.value === '2') && typeof window.startAutoScroll === 'function') {
              window.startAutoScroll(audio.currentTime, true);
            }
          } catch {}
        });
        audio.addEventListener('pause', () => {
          window.__amrtfFreezeScroll();
          setTimeout(window.__amrtfFreezeScroll, 60);
          setTimeout(window.__amrtfFreezeScroll, 180);
        });
        audio.addEventListener('seeked', () => {
          if (audio.paused || audio.ended) {
            window.__amrtfFreezeScroll();
            setTimeout(window.__amrtfFreezeScroll, 50);
            setTimeout(window.__amrtfFreezeScroll, 160);
          }
        });
      };
      bindAudio();

      const mpEl = document.getElementById('main_player');
      if (mpEl) {
        mpEl.classList.remove('landscape50', 'pinned');
        mpEl.style.removeProperty('width');
        mpEl.style.removeProperty('height');
        mpEl.style.removeProperty('top');
      }
      if (window.__amrtfShowVideoFrame) window.__amrtfFreezeScroll();

      if (document.body) {
        document.body.classList.toggle('amec_theme', ${JSON.stringify(p.theme !== 'dark')});
      }
      let st = document.getElementById('stage-deck-amrtf-clean-style');
      if (!st) {
        st = document.createElement('style');
        st.id = 'stage-deck-amrtf-clean-style';
        (document.head || document.documentElement).appendChild(st);
      }
      st.textContent = ${JSON.stringify(css)};

      const desiredScroll = ${JSON.stringify(String(p.scrollMode))};
      const desiredSpeech = ${JSON.stringify(Boolean(p.speechMode))};
      try { localStorage.setItem('amrtf_autoscroll', JSON.stringify(desiredScroll)); } catch {}

      const syncNative = () => {
        bindAudio();
        const audio = document.querySelector('audio');
        const spChk = document.getElementById('bottom_toolbar_speechmode');
        let spOk = true;
        if (spChk) {
          if (Boolean(spChk.checked) !== desiredSpeech) {
            try { spChk.click(); spChk.dispatchEvent(new Event('change', { bubbles: true })); } catch {}
          }
          spOk = Boolean(spChk.checked) === desiredSpeech;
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
          const nowChk = document.querySelector('input[name="bottom_toolbar_autoscroll"]:checked');
          scOk = Boolean(nowChk && String(nowChk.value) === desiredScroll);
        }
        const yt = window.player && typeof window.player.getCurrentTime === 'function' ? window.player : null;
        const ytPlay = Boolean(yt && yt.getPlayerState && yt.getPlayerState() === 1);
        const auPlay = Boolean(audio && !audio.paused && !audio.ended);
        if (!window.__amrtfShowVideoFrame && (ytPlay || auPlay)) {
          const cur = ytPlay ? (Number(yt.getCurrentTime()) || 0) : (Number(audio.currentTime) || 0);
          window.__amrtfFreezeScroll();
          if (desiredScroll !== '0' && typeof window.__amrtfAlignScroll === 'function') {
            window.__amrtfAlignScroll(cur > 0 ? cur : undefined, { instant: true });
          }
          if (desiredSpeech && typeof window.startLrcHighlight === 'function') {
            try { window.startLrcHighlight(cur); } catch {}
          }
        } else {
          window.__amrtfFreezeScroll();
          if (desiredScroll !== '0' && typeof window.__amrtfAlignScroll === 'function') {
            const cur = yt ? (Number(yt.getCurrentTime()) || 0) : (audio ? (Number(audio.currentTime) || 0) : 0);
            if (cur > 0) window.__amrtfAlignScroll(cur, { instant: true });
          }
          if (!desiredSpeech && typeof window.stopLrcHighlight === 'function') {
            try { window.stopLrcHighlight(true); } catch {}
          }
        }
        return spOk && scOk;
      };

      if (window.__osSyncRetryTimer) { clearInterval(window.__osSyncRetryTimer); window.__osSyncRetryTimer = null; }
      if (!syncNative()) {
        let tries = 0;
        window.__osSyncRetryTimer = setInterval(() => {
          tries += 1;
          if (syncNative() || tries >= 40) {
            clearInterval(window.__osSyncRetryTimer);
            window.__osSyncRetryTimer = null;
          }
        }, 150);
      }

      const yt = window.player && typeof window.player.setPlaybackRate === 'function' ? window.player : null;
      if (yt) { try { yt.setPlaybackRate(${p.playbackRate}); } catch {} }
      else {
        const a = document.querySelector('audio');
        if (a) { try { a.playbackRate = ${p.playbackRate}; } catch {} }
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  })();`;
}

export function buildAmrtfIntervalScript({ action = 'stop', startSec = 0, endSec = 0, loop = false } = {}) {
  const s = Math.max(0, Number(startSec) || 0);
  const e = Math.max(0, Number(endSec) || 0);
  const isLoop = Boolean(loop);
  return `(() => {
    try {
      if (${JSON.stringify(action)} === 'set_loop') {
        if (window.__amrtfIntervalConfig) window.__amrtfIntervalConfig.loop = ${JSON.stringify(isLoop)};
        if (window.__osInterval) window.__osInterval.loop = ${JSON.stringify(isLoop)};
        return { ok: true, interval: window.__osInterval || { active: false, startSec: 0, endSec: 0, loop: ${JSON.stringify(isLoop)} } };
      }
      if (window.__osIntvTimer) { clearInterval(window.__osIntvTimer); window.__osIntvTimer = null; }
      const freeze = () => {
        if (typeof window.__amrtfFreezeScroll === 'function') { window.__amrtfFreezeScroll(); return; }
        try { if (window.jQuery) window.jQuery('html, body').stop(true, false); } catch {}
      };
      const resyncScroll = (t) => {
        if (window.__amrtfShowVideoFrame) return;
        const checked = document.querySelector('input[name="bottom_toolbar_autoscroll"]:checked');
        const mode = checked ? Number(checked.value) : Number(window.__amrtfScrollMode ?? 1);
        if (mode !== 0 && typeof window.__amrtfAlignScroll === 'function') window.__amrtfAlignScroll(t, { instant: true, force: true });
        const sp = document.getElementById('bottom_toolbar_speechmode');
        if ((!sp || sp.checked) && typeof window.startLrcHighlight === 'function') { try { window.startLrcHighlight(t); } catch {} }
      };
      const clickParagraphAt = (sec) => {
        for (const el of document.querySelectorAll('span.seek-to[data-time], a.mvt[data-time], a.mvt-seekto[data-time], span.lrc[data-s]')) {
          const t = parseFloat(el.getAttribute('data-time') || el.getAttribute('data-s'));
          if (!Number.isNaN(t) && Math.abs(t - sec) < 0.5) { try { el.click(); break; } catch {} }
        }
      };
      const pauseAll = (snapEnd) => {
        window.__amrtfIsIntervalStoppedJustNow = true;
        const yt = window.player && typeof window.player.pauseVideo === 'function' ? window.player : null;
        if (yt) { try { yt.pauseVideo(); } catch {} }
        for (const m of document.querySelectorAll('audio, video')) {
          try { m.pause(); } catch {}
          if (snapEnd !== undefined) { try { m.currentTime = snapEnd; } catch {} }
        }
        if (window.mejs?.players) for (const k of Object.keys(window.mejs.players)) { try { window.mejs.players[k].pause(); } catch {} }
        freeze(); setTimeout(freeze, 50); setTimeout(freeze, 150); setTimeout(freeze, 300);
        setTimeout(() => { window.__amrtfIsIntervalStoppedJustNow = false; }, 800);
      };
      if (${JSON.stringify(action)} !== 'start' || ${e} <= ${s}) {
        window.__amrtfIntervalConfig = { enabled: false, start: 0, end: 0, loop: false };
        window.__osInterval = { active: false, startSec: 0, endSec: 0, loop: false };
        pauseAll(); return { ok: true, interval: window.__osInterval };
      }
      window.__amrtfIsIntervalStoppedJustNow = false;
      window.__amrtfIntervalConfig = { enabled: true, start: ${s}, end: ${e}, loop: ${JSON.stringify(isLoop)} };
      window.__osInterval = { active: true, startSec: ${s}, endSec: ${e}, loop: ${JSON.stringify(isLoop)} };
      const yt = window.player && typeof window.player.seekTo === 'function' ? window.player : null;
      clickParagraphAt(${s});
      if (yt) { yt.seekTo(${s}, true); yt.playVideo(); }
      else {
        const a = document.querySelector('audio, video');
        if (a) { try { a.currentTime = ${s}; } catch {} }
        const playBtn = document.querySelector('button[aria-label="播放"], .mejs-play button');
        if (playBtn) { try { playBtn.click(); } catch {} }
        if (window.mejs?.players) for (const k of Object.keys(window.mejs.players)) { try { window.mejs.players[k].play(); } catch {} }
        if (a) a.play().catch(() => {});
      }
      resyncScroll(${s});
      const threshold = Math.max(${s} + 0.5, ${e} - 0.25);
      let lastLoopAt = 0;
      window.__osIntvTimer = setInterval(() => {
        if (!window.__osInterval?.active) { clearInterval(window.__osIntvTimer); window.__osIntvTimer = null; return; }
        let cur = 0;
        if (yt && typeof yt.getCurrentTime === 'function') cur = Number(yt.getCurrentTime()) || 0;
        else { const a = document.querySelector('audio, video'); cur = a ? (Number(a.currentTime) || 0) : 0; }
        if (cur >= threshold) {
          if (window.__amrtfIntervalConfig?.loop) {
            if (Date.now() - lastLoopAt < 650) return;
            lastLoopAt = Date.now();
            if (yt) { try { yt.seekTo(${s}, true); yt.playVideo(); } catch {} }
            else {
              const a = document.querySelector('audio, video');
              if (a) { try { a.currentTime = ${s}; a.play().catch(() => {}); } catch {} }
            }
            resyncScroll(${s});
            return;
          }
          window.__amrtfIntervalConfig = { enabled: false, start: ${s}, end: ${e}, loop: false };
          window.__osInterval = { active: false, startSec: ${s}, endSec: ${e}, loop: false };
          clearInterval(window.__osIntvTimer); window.__osIntvTimer = null;
          pauseAll(${e});
        }
      }, 20);
      return { ok: true, interval: window.__osInterval };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  })();`;
}
