/**
 * OneStage (壹舞台) — 網頁雙引擎播控、YouTube 無痕去控制列、廣論字級與 PVW 防偷跑腳本產生器
 * 忠實移植自 ppt-stage-deck 實戰調校成果。
 */

import { clampWebTextPrefs, isAmrtfUrl, isLamrimUrl } from '../core/study-prefs-logic.mjs';
import { buildAmrtfApplyScript, buildAmrtfIntervalScript } from './amrtf-scripts-builder.mjs';

export { isAmrtfUrl, isLamrimUrl, buildAmrtfApplyScript, buildAmrtfIntervalScript };

export function isYoutubeEmbedUrl(url) {
  return /^https?:\/\/(?:www\.)?(?:youtube\.com|youtube-nocookie\.com)\/embed\//i.test(String(url || ''));
}

export function buildYoutubePureInjectScript() {
  return `(() => {
    const host = String((location && location.hostname) || '').toLowerCase();
    if (!host.includes('youtube') && !host.includes('youtu.be')) return false;
    const styleId = 'stage-deck-yt-pure-style';
    const cssText = [
      'html, body, #player, .html5-video-player { cursor: none !important; user-select: none !important; overflow: hidden !important; background: #000 !important; }',
      'body > *:not(#player):not(#player-controls), #global-loader, #bottom-sheet-wrapper,',
      '#player-controls > *:not(ytm-custom-control), ytm-custom-control > *:not(ytm-watch-player-controls),',
      'ytm-watch-player-controls > *:not(video-cover), video-cover button,',
      'cued-overlay, .ytmCuedOverlayHost, .ytmCuedOverlayGradient, .ytmCuedOverlayPlayButton,',
      '#player-controls-a11y-toggle, .ytmA11yStylesHiddenButton, #player-control-overlay, .player-controls-content,',
      '.html5-video-player > *:not(.html5-video-container):not(.ytp-cued-thumbnail-overlay):not(.ytp-caption-window-container),',
      '.ytp-chrome-top, .ytp-chrome-top-buttons, .ytp-chrome-bottom, .ytp-chrome-controls,',
      '.ytp-progress-bar-container, .ytp-title, .ytp-title-channel, .ytp-title-text, .ytp-title-beacon,',
      '.ytp-share-button, .ytp-watch-later-button, .ytp-copylink-button, .ytp-cards-button, .ytp-cards-teaser,',
      '.ytp-overflow-button, .ytp-fullscreen-quick-actions, .ytp-quick-actions,',
      '.ytp-right-controls, .ytp-left-controls, .ytp-time-display, .ytp-chapter-container,',
      '.ytp-youtube-button, .ytp-fullscreen-button, .ytp-miniplayer-button, .ytp-size-button,',
      '.ytp-subtitles-button, .ytp-settings-button, .ytp-mute-button, .ytp-unmute,',
      '.ytp-gradient-top, .ytp-gradient-bottom, .ytp-watermark, a.ytp-watermark, .iv-branding, .branding-img-container,',
      '.ytp-paid-content-overlay, .ytp-impression-link, .ytp-clip-attribution,',
      '.ytp-pause-overlay, .ytp-pause-overlay-container, .ytp-expand-pause-overlay, .ytp-scroll-min,',
      '.ytp-ce-element, .ytp-ce-covering-overlay, .ytp-ce-element-show,',
      '.ytp-endscreen-content, .ytp-endscreen-paginate, .ytp-videowall-still, .ytp-suggestion-set,',
      '.ytp-popup, .ytp-settings-menu, .ytp-panel, .ytp-tooltip, .ytp-doubletap-ui, .ytp-doubletap-ui-legacy,',
      '.ytp-bezel, .ytp-bezel-text-wrapper, .ytp-bezel-text-hide, .ytp-bezel-icon,',
      '.ytp-large-play-button, .ytp-large-play-button-bg, .ytp-cued-thumbnail-overlay button,',
      '.ytp-spinner, .ytp-spinner-container, .ytp-spinner-rotator, .ytp-spinner-message {',
      '  display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important;',
      '}',
      '#player-controls, ytm-custom-control, ytm-watch-player-controls, video-cover { pointer-events: none !important; }'
    ].join('\\n');
    const ensureStyle = () => {
      let el = document.getElementById(styleId);
      if (!el) {
        const parent = document.head || document.documentElement;
        if (!parent) return false;
        el = document.createElement('style');
        el.id = styleId;
        el.textContent = cssText;
        parent.appendChild(el);
      } else if (el.textContent !== cssText) {
        el.textContent = cssText;
      }
      return true;
    };
    const applied = ensureStyle();
    if (!window.__stageDeckYtPureGuard) {
      window.__stageDeckYtPureGuard = true;
      const attach = () => {
        ensureStyle();
        const target = document.head || document.documentElement;
        if (target && typeof MutationObserver === 'function') {
          new MutationObserver(() => ensureStyle()).observe(target, { childList: true });
        }
      };
      if (document.head || document.documentElement) attach();
      else window.addEventListener('DOMContentLoaded', attach, { once: true });
    }
    return applied;
  })();`;
}

export function buildWebMediaControlScript({ action = 'toggle', time = 0, rate = 1.0, isAmrtf = false } = {}) {
  const safeAction = String(action || 'toggle');
  const safeTime = Number.isFinite(Number(time)) ? Number(time) : 0;
  const safeRate = Number.isFinite(Number(rate)) ? Math.max(0.5, Math.min(2.0, Number(rate))) : 1.0;

  return `(() => {
    try {
      const action = ${JSON.stringify(safeAction)};
      const val = ${safeTime};
      const rate = ${safeRate};
      const isAmrtf = ${JSON.stringify(Boolean(isAmrtf))};
      if (action === 'play' || action === 'toggle') window.__osPvwWarmGuarded = false;

      const yt = window.player && typeof window.player.playVideo === 'function' ? window.player : null;
      if (yt) {
        const st = typeof yt.getPlayerState === 'function' ? yt.getPlayerState() : -1;
        const playing = st === 1;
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
            if (typeof window.__amrtfFreezeScroll === 'function') window.__amrtfFreezeScroll();
            setTimeout(() => { try { yt.pauseVideo(); } catch {} }, 220);
          } else if (isAmrtf && !window.__amrtfShowVideoFrame && typeof window.startAutoScroll === 'function') {
            try { window.startAutoScroll(target, true); } catch {}
          }
        } else if (action === 'setRate' && typeof yt.setPlaybackRate === 'function') {
          yt.setPlaybackRate(rate);
        }
        return { ok: true, engineType: 'youtube' };
      }

      const medias = Array.from(document.querySelectorAll('audio, video'));
      const primary = medias.find((m) => m.currentSrc || m.src) || medias[0] || null;
      const isPlaying = Boolean(primary && !primary.paused && !primary.ended);
      const wantPlay = action === 'play' || (action === 'toggle' && !isPlaying);
      const wantPause = action === 'pause' || (action === 'toggle' && isPlaying);

      const clickAmrtfPlay = () => {
        const btns = document.querySelectorAll('button[aria-label="播放"], .mejs-play button, .mejs-playpause-button button');
        for (const b of btns) {
          const lbl = (b.getAttribute('aria-label') || b.title || b.textContent || '').trim();
          if (/暫停|pause/i.test(lbl)) continue;
          try { b.click(); return true; } catch {}
        }
        return false;
      };

      const clickLamrimBtn = () => {
        const direct = ['.reader-primary-play', 'button[aria-label*="播放"]', 'button[aria-label*="暫停"]', '.ytp-play-button'];
        for (const s of direct) {
          const b = document.querySelector(s);
          if (!b || b.offsetParent === null) continue;
          const lbl = (b.getAttribute('aria-label') || b.title || b.textContent || '').trim();
          if (wantPause && /播放|play/i.test(lbl) && !/暫停|pause/i.test(lbl)) continue;
          if (wantPlay && /暫停|pause/i.test(lbl)) continue;
          b.click();
          return true;
        }
        return false;
      };

      if (wantPlay) {
        if (isAmrtf) {
          const clicked = clickAmrtfPlay();
          if (window.mejs?.players) {
            for (const k of Object.keys(window.mejs.players)) { try { window.mejs.players[k].play(); } catch {} }
          }
          if (!clicked && primary) primary.play().catch(() => {});
        } else {
          if (!clickLamrimBtn() && primary) primary.play().catch(() => {});
        }
      } else if (wantPause) {
        if (!isAmrtf) clickLamrimBtn();
        for (const m of medias) { try { m.pause(); } catch {} }
        if (window.mejs?.players) {
          for (const k of Object.keys(window.mejs.players)) { try { window.mejs.players[k].pause(); } catch {} }
        }
        if (typeof window.__amrtfFreezeScroll === 'function') window.__amrtfFreezeScroll();
      } else if ((action === 'seek' || action === 'seekRelative') && primary) {
        const dur = Number.isFinite(primary.duration) ? primary.duration : 0;
        const cur = Number.isFinite(primary.currentTime) ? primary.currentTime : 0;
        const rawNext = action === 'seek' ? val : cur + val;
        const target = Math.max(0, dur > 0 ? Math.min(dur, rawNext) : rawNext);
        primary.currentTime = target;
        if (isAmrtf) {
          if (isPlaying && !window.__amrtfShowVideoFrame && typeof window.startAutoScroll === 'function') {
            try { window.startAutoScroll(target, true); } catch {}
          } else if (typeof window.__amrtfFreezeScroll === 'function') {
            window.__amrtfFreezeScroll();
          }
        }
      } else if (action === 'setRate' && primary) {
        primary.playbackRate = rate;
      }
      return { ok: true, engineType: primary ? primary.tagName.toLowerCase() : 'web' };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  })();`;
}

export function buildPvwWarmGuardScript(enableGuard = true) {
  return `(() => {
    try {
      window.__osPvwWarmGuarded = ${JSON.stringify(Boolean(enableGuard))};
      const pauseIfGuarded = () => {
        if (!window.__osPvwWarmGuarded) return;
        for (const m of document.querySelectorAll('audio, video')) {
          if (!m.paused) { try { m.pause(); } catch {} }
        }
      };
      if (!window.__osPvwWarmListenerBound) {
        window.__osPvwWarmListenerBound = true;
        document.addEventListener('play', (ev) => {
          if (window.__osPvwWarmGuarded && ev.target && typeof ev.target.pause === 'function') {
            try { ev.target.pause(); } catch {}
          }
        }, true);
      }
      if (window.__osPvwWarmGuarded) pauseIfGuarded();
      return { ok: true };
    } catch { return { ok: false }; }
  })();`;
}

export function buildWebTelemetryScript() {
  return `(() => {
    try {
      const getMarkers = (dur) => {
        if (typeof window.__amrtfGetParagraphMarkers === 'function') {
          return window.__amrtfGetParagraphMarkers(dur);
        }
        const fmt = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
        const out = [{ time: 0, label: '00:00 (起點)' }];
        const seen = new Set([0]);
        for (const el of document.querySelectorAll('a.mvt[data-time], a.mvt-seekto[data-time], span.seek-to[data-time], a.mvt[data-t]')) {
          const raw = el.getAttribute('data-time') || el.getAttribute('data-t') || '';
          const k = Math.round(parseFloat(raw));
          const txt = (el.textContent || '').trim();
          if (Number.isFinite(k) && k > 0 && txt && !seen.has(k) && !seen.has(k - 1)) {
            seen.add(k);
            out.push({ time: k, label: fmt(k) + ' (段落)' });
          }
        }
        out.sort((a, b) => a.time - b.time);
        const d = Math.floor(Number(dur) || 0);
        if (d > 0 && d - (out[out.length - 1]?.time || 0) >= 3 && !seen.has(d)) {
          out.push({ time: d, label: fmt(d) + ' (終點)' });
        }
        return out.length > 1 ? out : [];
      };

      const interval = window.__osInterval || { active: false, startSec: 0, endSec: 0 };
      const yt = window.player && typeof window.player.getCurrentTime === 'function' ? window.player : null;
      if (yt) {
        const st = typeof yt.getPlayerState === 'function' ? yt.getPlayerState() : -1;
        const dur = Math.max(0, Number(yt.getDuration?.()) || 0);
        return {
          engineType: 'youtube',
          isPlaying: st === 1,
          currentTime: Math.max(0, Number(yt.getCurrentTime()) || 0),
          duration: dur,
          playbackRate: Number(yt.getPlaybackRate?.()) || 1,
          markers: getMarkers(dur),
          interval
        };
      }
      const medias = Array.from(document.querySelectorAll('audio, video'));
      const m = medias.find((x) => !x.paused && x.currentTime > 0) || medias.find((x) => x.currentSrc || x.src) || medias[0];
      if (m) {
        const dur = Number.isFinite(m.duration) ? Math.max(0, m.duration) : 0;
        return {
          engineType: m.tagName.toLowerCase(),
          isPlaying: Boolean(!m.paused && !m.ended),
          currentTime: Number.isFinite(m.currentTime) ? Math.max(0, m.currentTime) : 0,
          duration: dur,
          playbackRate: Number(m.playbackRate) || 1,
          markers: getMarkers(dur),
          interval
        };
      }
      return { engineType: 'web', isPlaying: false, currentTime: 0, duration: 0, playbackRate: 1, markers: getMarkers(0), interval };
    } catch {
      return null;
    }
  })();`;
}

export function buildLamrimTextSizeScript(rawPrefs) {
  const { textSize, textStep, targetLevel } = clampWebTextPrefs(rawPrefs);
  return `(async () => {
    try {
      const host = location.hostname || '';
      if (/youtube\\.com|youtu\\.be/i.test(host)) return { ok: true, skipped: true };
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const findIncDec = () => {
        const btns = Array.from(document.querySelectorAll('button'));
        const inc = btns.find((b) => /放大文字/.test(b.getAttribute('aria-label') || b.title || b.textContent || ''));
        const dec = btns.find((b) => /縮小文字/.test(b.getAttribute('aria-label') || b.title || b.textContent || ''));
        return { btns, inc, dec };
      };
      for (let attempt = 0; attempt < 12; attempt++) {
        const { btns, inc, dec } = findIncDec();
        if (inc && dec) {
          const hasRun = Boolean(document.querySelector('.official-reading-run, .reader-body, main'));
          if (!hasRun && attempt < 8) { await sleep(300); continue; }
          const cur = Number.isFinite(globalThis.__osTextLvl) ? globalThis.__osTextLvl : 0;
          const diff = ${targetLevel} - cur;
          const btn = diff > 0 ? inc : dec;
          for (let i = 0; i < Math.abs(diff); i++) {
            btn.click();
            await sleep(60);
          }
          globalThis.__osTextLvl = ${targetLevel};
          return { ok: true, level: ${targetLevel} };
        }
        const map = { small: '小', medium: '中', large: '大' };
        const targetTxt = map[${JSON.stringify(textSize)}] || '大';
        const sizeBtn = btns.find((b) => (b.textContent || '').trim() === targetTxt);
        if (sizeBtn) {
          sizeBtn.click();
          await sleep(60);
          const step = ${textStep};
          if (step !== 0) {
            const row = sizeBtn.parentElement;
            const rowBtns = row ? Array.from(row.querySelectorAll('button')) : [];
            const stepBtn = step > 0 ? rowBtns[rowBtns.length - 1] : rowBtns[0];
            if (stepBtn && stepBtn !== sizeBtn) {
              for (let i = 0; i < Math.abs(step); i++) { stepBtn.click(); await sleep(60); }
            }
          }
          return { ok: true, textSize: ${JSON.stringify(textSize)} };
        }
        await sleep(300);
      }
      return { ok: false, reason: 'NO_BUTTONS' };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  })();`;
}
